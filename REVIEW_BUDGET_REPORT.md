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

## Validation quantile versus the actual operator capacity (2027-01-01 audit)

The original [tree exporter](https://github.com/abbosov1/FraudDetection/blob/231d0d357e62a7d5d48bd079bef386622a311981/export.py) and [local combined experiment](https://github.com/abbosov1/FraudDetection/blob/231d0d357e62a7d5d48bd079bef386622a311981/fraud.py) independently set their score cutoffs at the 0.998 quantile of the validation scores (nominal upper 0.2% of that distribution). A cutoff is not a fixed review budget: ties and a change in score distribution can affect the flagged fraction, and the actual validation flagged count is not retained. On the same previously examined 56,746-row test period (74 fraud labels), the two different cutoffs and aggregate results are recorded in the pinned [browser tree model](https://github.com/abbosov1/FraudDetection/blob/231d0d357e62a7d5d48bd079bef386622a311981/webapp/model.json) and [local report](https://github.com/abbosov1/FraudDetection/blob/231d0d357e62a7d5d48bd079bef386622a311981/webapp/report.json):

| Historical score route | Validation cutoff | Flagged above or at cutoff | True positives | False alarms | Missed positives |
| --- | ---: | ---: | ---: | ---: | ---: |
| Browser tree | 0.1994032322 | 132 / 56,746 (0.2326%) | 59 | 73 | 15 |
| Local combined | 0.212353 | 133 / 56,746 (0.2344%) | 59 | 74 | 15 |

For scale, 0.2% of 56,746 is 113.492 rows. The observed flagged volumes are about 16.3% and 17.2% larger than that nominal reference, respectively. This is a workload comparison to a nominal percentage, not proof of a specific form of drift or of the actual validation flagged count.

The browser [queue implementation](https://github.com/abbosov1/FraudDetection/blob/231d0d357e62a7d5d48bd079bef386622a311981/webapp/app.js) starts with a capacity of 25 and selects eligible rows via [triage](https://github.com/abbosov1/FraudDetection/blob/231d0d357e62a7d5d48bd079bef386622a311981/webapp/triage.mjs). The historical browser headline of 59/74 detected events describes all 132 rows above or at its stored cutoff, not the 25-row shortlist. With the same 74 positive labels, any shortlist of at most 25 rows can find at most 25 positives (recall at most 25/74 = 33.78%). This is a counting bound only, not observed precision@25 or recall@25. The saved fixed-80 and chronological-window diagnostics use different review capacities; they cannot establish the result at 25. The older report's cumulative `bins` entries do not specify a score variant and ranked-label provenance; its n=80 entry (57 positives) differs from the separately measured fixed-80 tree/combined result (56). Do not reassign those entries to the current browser model or derive precision@25 from them.

Before evaluating an operational review policy, freeze a new legal, representative future-time sample, allow labels to mature, explicitly define the decision horizon and actual capacity, use disjoint customer/transaction groups where identifiers permit, and select threshold/policy on separate validation data only. On the held-out period measure capacity-specific precision, recall, missed fraud, false alarms, unused capacity, delay and workload, then independently validate the financial and operational impact of any intervention. Neither these historical findings nor the scores establish calibrated fraud probabilities, payment-blocking effectiveness or savings. No fresh data, inference, tuning, code, reports in JSON, model weights or public demo changes were made in this documentation audit.
