# Fraud Detection · web

[Online demo](https://abbosov-fraud-detection.static.hf.space/) · [ML Studio](https://abbosov-ml-portfolio.static.hf.space/lab.html#fraud) · [GitHub](https://github.com/abbosov1/FraudDetection)

Anonim tranzaksiyalarni CSV orqali tekshiring. Xavf chegarasini o‘zgartiring va operator uchun navbatni yuklab oling.

Rank anonymous transactions from CSV, tune the review threshold and export a queue for manual review.

The single-transaction score and feature contributions are cleared as soon as any numeric field changes. Invalid values are not scored; press the calculate button for a valid edited transaction, or select a synthetic example to restore a scored example. The independent uploaded CSV queue and its exports remain available when applicable. Scores are not calibrated fraud probabilities or financial decisions.

The default/restored active cutoff is the exact stored historical validation threshold. The custom slider is rounded to its 0.001 step and is inactive until moved or expressly applied with its button. Both displayed decisions and risk/queue exports use the displayed active cutoff, not the inactive slider value.

In `risk.csv`, the legacy `review` field still means score at or above the active cutoff, not actual selection. `queued`, `queue_priority` and `queue_capacity` record the current capacity-limited selection; priority is blank for nonselected rows. Invalid capacity leaves those three fields blank and disables the queue export. `queue.csv` records the same capacity with the selected row priority. Scores, ranking, cutoff, historical metrics and original logical CSV row numbers are unchanged.

If capacity splits a group of **exactly equal** eligible scores, the UI reports group size and available slots. Original logical CSV record order is the deterministic tie-breaker, never `Class`; equal rounded display values are not a tie. Both exports append the queue-wide `queue_boundary_tied` flag, `queue_boundary_score`, `queue_boundary_candidates`, and `queue_boundary_slots`. A valid queue without a split has `false` and blank details; invalid capacity leaves all four blank. These fields describe the current queue, not verified fraud outcomes or an uncertainty estimate. Reordering otherwise identical tied records can change historical precision/recall at a fixed capacity without changing model scores.

## Run the web app

Python 3.11+ and curl are sufficient. Run from the repository root.

```bash
./start-web.sh
```

Open http://127.0.0.1:8916/ in a recent browser. Ctrl+C stops this server. To change the port use `PORT=9000 ./start-web.sh`. Windows users can run `python serve_web.py`.

Large browser assets live outside Git. The launcher retrieves missing assets on demand from [the manifest](web-assets.json) and checks SHA-256. `./start-web.sh --prepare` downloads and verifies the declared files in advance. Third-party models, maps and voice services loaded directly by browser code can still require an internet connection. The server listens on loopback only. The demo processes inputs in the browser. Optional browser speech recognition can use the platform's voice service.

See [webapp/README.md](webapp/README.md) for deployment notes and credits.
