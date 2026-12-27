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

def temporal_budget_metrics(scores, labels, times, capacity, windows):
    """Historical equal elapsed-time batches; no score comparisons between batches.

    All windows share the fixed benchmark's observation horizon. They are not a
    deployable live policy. No transaction timestamps, rows, or individual
    window results leave this aggregate routine.
    """
    scores, labels, times = list(scores), list(labels), list(times)
    if not times or len(times) != len(scores) or len(times) != len(labels):
        raise ValueError("Expected aligned nonempty scores, labels and times")
    if any(not isfinite(t) for t in times) or any(a > b for a, b in zip(times, times[1:])):
        raise ValueError("Expected finite, nondecreasing times")
    if any(not isfinite(s) for s in scores) or any(y not in (0, 1) for y in labels):
        raise ValueError("Expected finite scores and binary labels")
    if any(isinstance(n, bool) or not isinstance(n, Integral) or n < 1
           for n in (capacity, windows)) or windows > capacity:
        raise ValueError("Expected positive integer windows no greater than capacity")
    capacity, windows = int(capacity), int(windows)
    span = float(times[-1] - times[0])
    if not isfinite(span):
        raise ValueError("Observation span must be finite")
    blocks = [[] for _ in range(windows)]
    for i, t in enumerate(times):
        # Never divide equal timestamps across batches. The last edge is inclusive.
        slot = min(windows - 1, int((float(t - times[0]) / span) * windows)) if span else 0
        blocks[slot].append(i)

    totals = dict(reviewed=0, positives=0, found=0, false_alarms=0, missed=0)
    empty_windows = no_positive_windows = 0
    for i, indices in enumerate(blocks):
        quota = capacity // windows + int(i < capacity % windows)
        if not indices:
            empty_windows += 1
            no_positive_windows += 1
            continue
        result = budget_metrics([scores[j] for j in indices], [labels[j] for j in indices], quota)
        for key in totals:
            totals[key] += result[key]
        no_positive_windows += int(result["positives"] == 0)
    return dict(windows=windows, capacity=capacity, **totals,
                unused_capacity=capacity-totals["reviewed"],
                empty_windows=empty_windows, no_positive_windows=no_positive_windows,
                precision=totals["found"]/totals["reviewed"] if totals["reviewed"] else None,
                recall=totals["found"]/totals["positives"] if totals["positives"] else None)


def compare_temporal_budget(variants, labels, times, capacity, windows):
    """Same frozen historical elapsed-time horizon, capacity and windows for each variant."""
    labels, times = list(labels), list(times)
    return {name: temporal_budget_metrics(scores, labels, times, capacity, windows)
            for name, scores in variants.items()}
