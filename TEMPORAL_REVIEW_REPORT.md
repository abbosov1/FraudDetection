# Historical time-batch review capacity (2026-12-27)

The original global top-80 ranking can compare scores over the whole held-out period, which is retrospective and does not demonstrate a feasible future review queue. This diagnostic fixes four equal elapsed-time batches over the already-known historical observation horizon and divides the existing capacity of 80 into equal quotas. Ranking and stable ties are local to each batch, unused quota is not borrowed, and labels are used only after selection. Pooled counts and precision/recall are returned, not individual batch results, timestamps, scores, or transaction rows. Empty and no-positive window counts avoid misleading averages. The global baseline is retained; neither variant selection nor threshold adjustment uses test outcomes.

The horizon is known from the locked historical sample; this is a batch retrospective sensitivity analysis, not a simulated streaming policy, calibrated fraud probability or automatic decline system. Production review capacity, delayed labels and future traffic are unknown. A separate validation-only protocol and fresh time-disjoint test would be needed to evaluate a live system; customer-disjoint evaluation remains unavailable because this dataset has no group IDs.

The synthetic counterexample: a global queue of two can find two positives from the same batch, but two fixed one-slot batches find only one. Empty batches cannot lend their unused slots; equal timestamps stay together and stable tie order is independent of the labels. Regression also covers no-positive windows, malformed inputs and aggregate JSON-only output. Run `python -m unittest test_budget_eval` for tests and `OMP_NUM_THREADS=2 OPENBLAS_NUM_THREADS=2 python aggregate_eval.py` for the pinned CPU replay. It reuses the original [ULB/Worldline anonymized dataset](https://www.kaggle.com/mlg-ulb/creditcardfraud/) (Open Database and Database Contents licenses listed by originator), mirrored in the [TensorFlow tutorial](https://www.tensorflow.org/tutorials/structured_data/imbalanced_data), CSV byte count 150,828,752 and SHA-256 `76274b691b16a6c49d3f159c883398e03ccd6d1ee12d9d8ee38f4b4b98551a89`. No raw source rows or new weights are committed.

## Verified replay

The exact code commit `0e8a926785e4e3e036d7e1e58a4852e424f03cbd` was run on CPU after checksum verification of the cached public CSV. Aggregate CLI exited 0. Same frozen historical split: 283,726 deduplicated records, 170,235 train, 56,745 validation, 56,746 test, 74 test positives. All variants use all 80 review slots; zero unused slots, zero empty windows, zero windows with no positive examples.

| Variant | Global retrospective found | Equal-batch found | False alarms (batch) | Missed (batch) | Precision (batch) | Recall (batch) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Combined | 56 | 54 | 26 | 20 | 67.50% | 72.97% |
| Tree | 56 | 53 | 27 | 21 | 66.25% | 71.62% |
| Anomaly | 8 | 5 | 75 | 69 | 6.25% | 6.76% |
| Graph | 59 | 50 | 30 | 24 | 62.50% | 67.57% |

These two historical summaries produce different relative rankings at the same total review budget. This underlines sensitivity to the evaluation protocol, not evidence to change production models or thresholds. This is the same reused historical holdout, not an independent validation set; small positive count, unknown label delay and no customer group IDs constrain conclusions. Scores remain uncalibrated and are neither action eligibility nor a fraud probability. No live deployment changes.
