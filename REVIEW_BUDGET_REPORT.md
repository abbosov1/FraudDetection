# Fixed review-budget diagnosis (2026-12-27)

Historical comparison now reports equal capacity (80, the existing review queue size) for the four fixed score variants. No variant or threshold is selected on the test labels. Preprocessing, deduplication and chronological 60/20/20 time split remain unchanged. The previous validation-quantile threshold results are retained separately. For equal scores, take the earlier row in stable chronological/input order, never the label; report how many scores tie at the capacity boundary and how many are included. The output has only aggregate metrics.

Synthetic regression: the same two-item budget can find one or two of the two positives depending on ranking; ties preserve the reference row order, and invalid labels/scores/budgets are rejected. No new model training or accuracy claim is implied by these tests.

Source: [ULB/Worldline anonymized 2013 dataset](https://www.kaggle.com/mlg-ulb/creditcardfraud/) (Open Database and Database Contents licenses listed by originator), mirrored in [TensorFlow's tutorial](https://www.tensorflow.org/tutorials/structured_data/imbalanced_data). PCA features, elapsed time, amount and binary class only; no customer identities; no group identifiers, so customer-disjoint validation cannot be established. Pinned SHA-256 and 150,828,752-byte CSV in sources.json. Historic test 56,746 rows/74 positives per existing report; not contemporary or production evidence. Run `python -m unittest test_budget_eval` and `python aggregate_eval.py` with NumPy/Pandas/scikit-learn installed. The latter verifies the pinned data and prints aggregate results only (no row export); do not publish raw input. Scores aren't calibrated probabilities, no payment blocking.

## Measured historical replay

The pinned CSV was verified against SHA-256 `76274b691b16a6c49d3f159c883398e03ccd6d1ee12d9d8ee38f4b4b98551a89` before running the existing training/evaluation pipeline on CPU. 283,726 deduplicated records: 170,235 train, 56,745 validation, 56,746 test, and 74 positive test examples. The initial aggregate-only CLI exposed a NumPy integer serialization defect in the tie counts; the count conversion is now explicit and the CLI has a synthetic NumPy regression test. The recorded historical values came from a read-only run converting those NumPy scalars to native types.

| Fixed 80-review replay variant | Positive cases found | False alarms | Missed positives | Precision | Recall |
| --- | ---: | ---: | ---: | ---: | ---: |
| Combined | 56 | 24 | 18 | 70.00% | 75.68% |
| Tree | 56 | 24 | 18 | 70.00% | 75.68% |
| Anomaly | 8 | 72 | 66 | 10.00% | 10.81% |
| Graph | 59 | 21 | 15 | 73.75% | 79.73% |

The graph's boundary had six tied scores; three were included by the predetermined stable ordering. No model is selected or promoted by these test-set results. With 74 positives, a single additional recovered case changes recall by 1.35 percentage points; this old, single-domain snapshot is not an independent contemporary evaluation, nor does it establish group-disjointness or real-world accuracy. A fresh labeled future-time sample and validation-only selection would be necessary before considering deployment changes. No raw transactions or production weights are included.
