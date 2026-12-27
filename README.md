# Fraud Detection

[Intervyu sahifasi](https://abbosov-ml-portfolio.static.hf.space/lab.html#fraud) · [Web ilova](https://abbosov-fraud-detection.static.hf.space/) · [Kod](fraud.py)

Tarixiy kartalar operatsiyalarini vaqt bo‘yicha o‘rgatish, chegara tanlash va tekshirishga ajratadi. HistGradientBoosting, Isolation Forest va avvalgi misollar bilan o‘xshashlik grafigi ishlatiladi. Grafiga faqat trening tugunlari kiritiladi. Sinovdagi 74 ta firibgarlikdan 59 tasi 133 ta signal ichida topilgan. Operator uchun saralash vositasi. Real to‘lov tizimi bilan integratsiya yo‘q.

## 2026-yil 22-dekabr

| Ko‘rsatkich | Qiymat |
|---|---:|
| records | 283726 |
| train | 170235 |
| validation | 56745 |
| test | 56746 |
| positive | 74 |
| base_rate | 0.0013 |
| pr_auc | 0.78579 |
| tree_ap | 0.7825 |
| anomaly_ap | 0.06503 |
| graph_ap | 0.63902 |
| precision | 0.4436 |
| recall | 0.7973 |
| threshold | 0.21235 |
| reviewed | 133 |

## Ishga tushirish

[Web demo](https://abbosov-fraud-detection.static.hf.space/) · [Terminal qo‘llanmasi](WEB.md) · [Model va datasetlar](sources.json)

Rank anonymous transactions from CSV, tune the review threshold and export a queue for manual review.

```bash
./start-web.sh
```

## Python tajribasi

Linux va Python 3.12. Katta fayllar birinchi ishga tushishda yuklanadi. Natija `runs/report.json` ichiga yoziladi.

```bash
python3.12 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python experiment.py
```

## Manbalar

- [data/cards.csv](https://storage.googleapis.com/download.tensorflow.org/data/creditcard.csv)

## Tekshiruv navbatining haqiqiy qamrovi

Tarixiy CSV faylga `Class` ustuni qo‘shing. Tasdiqlangan holat uchun 1, qolganiga 0 yozing. Smena limitini 1 ga o‘zgartiring. Navbat bo‘yicha topilgan va o‘tkazib yuborilgan holatlar, xato signallar, precision va recall yangilanadi. `Class` modelga berilmaydi.

CSV jadvali, `risk.csv` va `queue.csv` dagi `row` — sarlavhadan keyingi asl mantiqiy yozuv raqami. Bo‘sh yozuv ham sanaladi, qo‘shtirnoq ichidagi yangi qator alohida yozuv sanalmaydi. Fayl yangidan tanlansa, eski natijalar eksport qilinmaydi; oldingi kechikkan yuklash natijasi yangi faylni almashtirmaydi. Noto‘g‘ri qator aniqlansa, butun batch tekshirilmaydi.

Brauzer ballari ikki saqlangan Python misoli bilan tekshirildi. Belgisiz faylga aniqlik hisoblanmaydi. Tarixiy natija joriy tranzaksiyani bloklash uchun asos bo‘la olmaydi.

```bash
node --test test_triage.mjs test_csv_provenance.mjs
```
