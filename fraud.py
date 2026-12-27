"""Anonymous fraud triage. Scores are for historical replay, not automatic declines."""

from pathlib import Path
from budget_eval import compare_budget, compare_temporal_budget

import numpy as np
import pandas as pd
from sklearn.ensemble import HistGradientBoostingClassifier, IsolationForest
from sklearn.metrics import average_precision_score, precision_score, recall_score
from sklearn.neighbors import NearestNeighbors
from sklearn.preprocessing import StandardScaler

DATA = Path(__file__).parent / "data"


def train():
    d = (
        pd.read_csv(DATA / "cards.csv")
        .drop_duplicates()
        .sort_values("Time", kind="stable")
    )
    y = d.Class.to_numpy()
    x = d.drop(columns=["Time", "Class"]).to_numpy(copy=True)
    x[:, -1] = np.log1p(x[:, -1])
    times = d.Time.to_numpy()
    a, b = [int(np.searchsorted(times, np.quantile(times, q))) for q in (0.60, 0.80)]
    z = StandardScaler().fit(x[:a]).transform(x)
    iso = IsolationForest(n_estimators=60, random_state=83, n_jobs=2).fit(z[:a])
    model = HistGradientBoostingClassifier(
        max_iter=85,
        max_leaf_nodes=12,
        l2_regularization=3,
        learning_rate=0.09,
        early_stopping=False,
        random_state=72,
    )
    model.fit(z[:a], y[:a], sample_weight=np.where(y[:a], 30.0, 1.0))
    # Inductive graph. Validation and test connect only to the historical reference set.
    positive = np.where(y[:a] == 1)[0]
    negative = np.random.default_rng(12).choice(
        np.where(y[:a] == 0)[0], 6000, replace=False
    )
    nodes = np.r_[positive, negative]
    nn = NearestNeighbors(n_neighbors=7, algorithm="brute").fit(z[nodes])

    def scores(zz):
        distance, ix = nn.kneighbors(zz)
        hist = np.average(y[nodes[ix]], axis=1)
        return model.predict_proba(zz)[:, 1], -iso.score_samples(zz), hist

    prob, anomaly, graph = scores(z[a:])
    raw = prob + 0.05 * graph
    val = raw[: b - a]
    test = raw[b - a :]
    threshold = float(np.quantile(val, 0.998))
    hit = test >= threshold
    ap = lambda v: round(float(average_precision_score(y[b:], v)), 5)
    # Pre-existing 80-row operator queue, frozen for like-for-like historical evaluation.
    capacity = 80
    variants = {"combined": test, "tree": prob[b - a :],
                "anomaly": anomaly[b - a :], "graph": graph[b - a :]}
    equal_budget = compare_budget(variants, y[b:], capacity)
    # Frozen historical diagnostic, not a live policy or test-label model choice.
    temporal_budget = compare_temporal_budget(variants, y[b:], times[b:], capacity, 4)
    top = np.argsort(-test, kind="stable")[:capacity]
    idx = b + top
    metrics = dict(
        records=len(d),
        train=a,
        validation=b - a,
        test=len(test),
        positive=int(y[b:].sum()),
        base_rate=round(float(y[b:].mean()), 5),
        pr_auc=ap(test),
        tree_ap=ap(prob[b - a :]),
        anomaly_ap=ap(anomaly[b - a :]),
        graph_ap=ap(graph[b - a :]),
        precision=round(float(precision_score(y[b:], hit, zero_division=0)), 4),
        recall=round(float(recall_score(y[b:], hit)), 4),
        threshold=round(threshold, 6),
        reviewed=int(hit.sum()),
    )
    return dict(
        metrics=metrics,
        equal_budget=equal_budget,
        temporal_budget=temporal_budget,
        queue=[
            dict(
                rank=i + 1,
                second=int(times[j]),
                amount=round(float(d.Amount.iloc[j]), 2),
                score=round(float(test[j - b]), 4),
                anomaly=round(float(anomaly[j - a]), 3),
                neighbors=int(round(graph[j - a] * 7)),
                label=int(y[j]),
            )
            for i, j in enumerate(idx)
        ],
    )
