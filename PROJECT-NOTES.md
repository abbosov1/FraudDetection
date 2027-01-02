# Loyiha yangiliklari

## 2027-01-02 · Navbat chegarasida teng ballar

Sig‘im aynan teng ballar guruhini bo‘lsa, guruh hajmi va ajratilgan joylar ko‘rsatiladi, CSV eksportida ham qayd etiladi. Teng ballarda asl qator tartibi saqlanadi; Class ball yoki navbatga ta’sir qilmaydi. Yaxlitlangan ballar tengligi yetarli emas. Sun’iy sinovda ikkita bir xil model kirishiga qarama-qarshi Class belgilari qo‘yilgan: bir joyli navbatda tartib o‘zgarsa precision 0% dan 100% gacha o‘zgarishi mumkin, ballar esa o‘zgarmaydi. Ikki joyga ikkalasi sig‘adi. Bu model aniqligining o‘sishi yoki haqiqiy tarixiy tengliklar ulushi emas.

## 2026-12-26 · Tekshiruv navbatining haqiqiy qamrovi

Tarixiy CSV faylga `Class` ustuni qo‘shing. Tasdiqlangan holat uchun 1, qolganiga 0 yozing. Smena limitini 1 ga o‘zgartiring. Navbat bo‘yicha topilgan va o‘tkazib yuborilgan holatlar, xato signallar, precision va recall yangilanadi. `Class` modelga berilmaydi.

Tekshirish uchun `node --test test_triage.mjs` buyrug‘ini bajaring. Brauzer ballari ikki saqlangan Python misoli bilan tekshirildi. Belgisiz faylga aniqlik hisoblanmaydi. Tarixiy natija joriy tranzaksiyani bloklash uchun asos bo‘la olmaydi.

## 2026-12-22 · Amaliy sinov

Namuna CSV faylini yuklang. Smena limitini 1 ga qo‘ying. Ajratilgan va navbatga sig‘magan yozuvlar sonini ko‘ring. Tekshiruv ro‘yxatini CSV faylga saqlang.

Brauzerda 320, 390 va 1 300 px kengliklarda sinov o‘tdi. Model qayta o‘qitilmadi.
