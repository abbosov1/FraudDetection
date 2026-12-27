"""Aggregate offline review-budget comparison; no transaction rows are returned."""
from math import isfinite
from numbers import Integral


def budget_metrics(scores, labels, capacity):
    """Evaluate a predeclared capacity, using stable input order for score ties.

    Inputs must already be in a fixed chronological order. The labels never influence
    queue selection. The returned metrics are historical counts, not probabilities.
    """
    scores, labels = list(scores), list(labels)
    if len(scores) != len(labels) or not scores:
        raise ValueError("Expected equally sized nonempty scores and labels")
    if isinstance(capacity, bool) or not isinstance(capacity, Integral) or capacity < 1:
        raise ValueError("Expected positive integer review capacity")
    if any(not isfinite(s) for s in scores) or any(y not in (0, 1) for y in labels):
        raise ValueError("Expected finite scores and binary labels")
    selected = sorted(range(len(scores)), key=lambda i: (-scores[i], i))[:capacity]
    found = sum(int(labels[i]) for i in selected)
    positives = sum(int(y) for y in labels)
    boundary = scores[selected[-1]]
    tied = sum(int(s == boundary) for s in scores)
    selected_tied = sum(int(scores[i] == boundary) for i in selected)
    return dict(capacity=int(capacity), reviewed=len(selected), positives=positives,
                found=found, false_alarms=len(selected)-found, missed=positives-found,
                precision=found/len(selected), recall=found/positives if positives else None,
                tied_at_boundary=tied, reviewed_at_boundary=selected_tied)


def compare_budget(variants, labels, capacity):
    """Same test period, same capacity and same tie handling for each fixed variant."""
    labels = list(labels)
    return {name: budget_metrics(scores, labels, capacity) for name, scores in variants.items()}
