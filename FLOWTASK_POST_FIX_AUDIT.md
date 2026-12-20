# FlowTask — tuzatishlardan keyingi audit

**Sana:** 2026-12-21. **Versiya:** 0.0.2 (chiqarilmagan). **Muhit:** faqat lokal, lokal dev sayt (Frappe 16.60.1, Python 3.14, Node 24).

**Bu hisobotda nima yo'q:** prod (prod sayti) ga hech narsa o'tkazilmadi, commit va push qilinmadi, haqiqiy xodimlarga bildirishnoma yoki email yuborilmadi. FT-00001 va FT-00002 vaqt yozuvlari bilan joyida.

**Bog'liq fayllar:**
- [FLOWTASK_FINAL_AUDIT.md](FLOWTASK_FINAL_AUDIT.md) — tuzatishlardan oldingi audit, o'zgartirilmagan.
- [FLOWTASK_FIX_TRACKER.md](FLOWTASK_FIX_TRACKER.md) — har bir muammo: sabab, yechim, fayllar, test, dalil, holat.
- Dalillar (repoda emas): `~/flowtask-audit/2026-12-21/shots/` (151 ta skrinshot) va `~/flowtask-audit/2026-12-21/results/` (brauzer natijalari, benchmark, 735 qatorli matritsa `matrix_post.json`).

---

## 1. Qisqa xulosa

Auditdagi hamma tasdiqlangan muammo (A-01…A-21), backend ilovasi (B-01…B-35), frontend ro'yxati (F-01…F-52), ishlamaydigan 17 ta boshqaruv va hujjatdagi 12 ta farq birma-bir ko'rib chiqildi. Tuzatish paytida yana 15 ta muammo topildi (N-01…N-15), ulardan ikkitasi haqiqiy foydalanuvchi xatosi edi:
- vazifa ochiq turganda ro'yxat yangilansa, nazorat ro'yxatiga qo'shilgan bandlar yo'qolardi (N-02);
- dasturchining kichik vazifasi xodim so'rovidek umumiy Kiruvchi'ga tushardi (N-03).

Ikkalasi ham 5 ta test foydalanuvchi bilan 32 qadamli brauzer sinovida topildi va tuzatildi.

**Raqamlarda:**

| | Oldin | Keyin |
|---|---|---|
| Spetsifikatsiya talablari PASS (735 tadan) | 455 | **716** |
| Tasdiqlangan bajarilish (PASS / qo'llanadigan 730) | 62.3% | **98.1%** |
| Backend testlari | 22 | **128** (hammasi o'tdi) |
| Frontend testlari | 22 | **232**, 39 fayl (hammasi o'tdi) |
| Tarjima (uz / ru) | 473 / 473 | 656 / 656 |
| Birinchi ekrandagi API so'rovlar | 6 | 1 |
| Doskadagi API so'rovlar | 7 | 2 |

**Hukm: 🟡 READY AFTER REQUIRED FIXES.** Kodda production'ni to'sadigan ma'lum xato qolmadi. Qolgan to'siqlar deploy bilan bog'liq va kodga tegmaydi: commit va push (A-01), toza saytga o'rnatish sinovi, prodda rollarni qo'lda berish (12-bo'lim).

---

## 2. Talablar matritsasi: oldin va keyin

735 ta talab (original spetsifikatsiyaning 35 bo'limi va keyingi so'rovlar) har biri yangi dalil bilan qayta baholandi. Talab o'zgartirilmadi va olib tashlanmadi.

| Holat | Oldin | Keyin |
|---|---|---|
| ✅ PASS | 455 | **716** |
| 🟡 PARTIAL | 74 | **12** |
| ❌ MISSING | 6 | **0** |
| 🔴 BROKEN | 13 | **0** |
| ⚪ UNVERIFIED | 182 | **2** |
| ⚫ N/A | 5 | 5 |
| **Jami** | 735 | 735 |

Bajarilish foizi = PASS / (735 − N/A) = 716 / 730 = **98.1%** (oldin 455 / 730 = 62.3%).

**O'tishlar:** UNVERIFIED → PASS 180, PARTIAL → PASS 65, BROKEN → PASS 11, MISSING → PASS 5, BROKEN → PARTIAL 2, MISSING → PARTIAL 1. Oldingi 455 ta PASS'dan hech biri pastga tushmadi.

**PASS bo'lmagan 19 ta qator:**

| ID | Talab | Keyin | Nima yetishmaydi |
|---|---|---|---|
| S02-02 | Mustaqil o'rnatiladi va o'chiriladi | 🟡 | Commit qilinmagan; toza saytga o'rnatish sinalmagan (MariaDB root kerak) |
| S02-04 | Eskirgan Frappe API yo'q | ⚪ | To'liq skaner yo'q. Qilingani: `get_list`/`get_all` AST skaneri (0), backend `-W always` (FlowTask'dan 0 ogohlantirish) |
| S06-29 | Header: filtr tugmasi | 🟡 | Filtr ro'yxat sahifalarida, header'ning o'zida emas (dizayn qarori) |
| S06-30 | Header: saralash tugmasi | 🟡 | Xuddi shunday |
| S06-31 | Header: ko'rinish almashtirgich | 🟡 | Doska faqat All Tasks va loyihada (dizayn qarori) |
| S07-32 | Rahbar faqat o'z doirasini ko'radi | 🟡 | Bo'lim/jamoa bo'yicha rahbar doirasi yo'q; rahbar hammasini ko'radi (hujjatda yozilgan) |
| S26-27 | Tabiiy, professional o'zbek tili | ⚪ | Ona tili egasi tekshirmagan (masalan, "Biriktirishlar" tayinlash ma'nosida fayl bilan adashishi mumkin) |
| S27-16 | 10 000 vazifa / 100 foydalanuvchi | 🟡 | 100 ta bir vaqtdagi foydalanuvchi production serverda sinalmagan |
| S27-17 | Benchmark | 🟡 | Faqat dev server va jarayon ichida |
| S30-05 | Mobil moslashuv testlari | 🟡 | Telefon kengligidagi brauzer skriptlari repoda emas |
| S30-06 | Integratsiya testlari | 🟡 | HTTP va brauzer E2E skriptlari repoda emas |
| S33-21 | Hujjat va kod repoda | 🟡 | Commit qilinmagan |
| S34-14 | Begona fayl o'zgarmagan | 🟡 | Commit qilinmaguncha remote eski |
| S34-16 | O'rnatish hujjati to'liq | 🟡 | Toza saytda sinalmagan; commit qilinmagan |
| S07-53, S17-12 | Eksport ruxsati / eksportda yo'q | ⚫ | Spetsifikatsiya eksport funksiyasini talab qilmaydi |
| S30-01 | 1–6 bosqichlar | ⚫ | Jarayon talabi |
| S35-01 | Yakuniy hisobot (13 band) | ⚫ | Oldingi bosqich natijasi |
| S36-10 | Cmd+V (macOS) | ⚫ | macOS yo'q; Ctrl+V brauzerda sinaldi |

**Bo'limlar bo'yicha PASS / qo'llanadigan talablar** (N/A hisobga kirmaydi): S01 12/12, S02 4/6, S03 7/7, S04 20/20, S05 23/23, S06 32/35, S07 53/54, S08 32/32, S09 9/9, S10 17/17, S11 5/5, S12 28/28, S13 34/34, S14 31/31, S15 19/19, S16 27/27, S17 21/21, S18 13/13, S19 23/23, S20 20/20, S21 17/17, S22 11/11, S23 24/24, S24 18/18, S25 27/27, S26 27/28, S27 16/18, S28 25/25, S29 14/14, S30 9/11, S31 11/11, S32 22/22, S33 21/22, S34 15/17, S35 — (yagona qatori N/A), S36 29/29.

---

## 3. A-01…A-21 natijalari

Batafsil: FIX_TRACKER, 2-bo'lim.

| ID | Ust. | Muammo | Natija | Asosiy dalil |
|---|---|---|---|---|
| A-01 | P0 | Git repodan o'rnatib bo'lmaydi | ⏳ lokal tayyor | Staged nusxadan toza build, 9-bo'lim |
| A-02 | P1 | Shaxsiy vazifaning kichik vazifasi ochiq | ✅ | BE `TestPrivacy` (4); BR `perm_post` |
| A-03 | P1 | Ichki eslatma ochiq izohga qaytadi | ✅ | FE `uploads.test.ts` comment box (3); BR e2e3 27 |
| A-04 | P1 | 24 soatdan uzun taymer qulflaydi | ✅ | BE `TestTime` (5); FE `timer-review.test.ts` (6) |
| A-05 | P1 | WEBP, HEIC, ZIP yuklanmaydi | ✅ | BE `TestFiles` (5); BR `att_post` |
| A-06 | P1 | Yiqilgan yuklash faylni yo'qotadi | ✅ | FE `uploads.test.ts` (5); BR `att_dup` 4/4 |
| A-07 | P1 | System Manager = FlowTask rahbari | ✅ | BE `TestPrivacy` (3) |
| A-08 | P1 | Tez saqlashda yolg'on ziddiyat | ✅ | FE `saves.test.ts`, `uploads.test.ts` (4); BE `test_18` |
| A-09 | P1 | REST orqali himoyalangan maydon | ✅ | BE `TestPrivacy` (4) |
| A-10 | P2 | So'rovni Shaxsiy qilib yashirish | ✅ | BE (3); FE `matrixGaps.test.ts` (4) |
| A-11 | P2 | Boshqaning faylini iz qoldirmay o'chirish | ✅ | BE `TestFiles` (5); FE `viewer.test.ts` |
| A-12 | P2 | Arxiv filtrsiz ro'yxatda | ✅ | BE `test_archived_tasks_stay_out_of_every_list` |
| A-13 | P2 | Xom texnik xato | ✅ | BE (3); FE `matrixGaps.test.ts` |
| A-14 | P2 | Kiruvchidan muddat va loyiha yo'q | ✅ | FE `inbox.test.ts` (5); BR C-16 |
| A-15 | P2 | Kelajak sanali vaqt | ✅ | BE `TestTime` (2) |
| A-16 | P2 | "Chiqish" yo'q | ✅ | FE `account.test.ts`, `matrixGaps.test.ts` |
| A-17 | P2 | Telefonda kichik boshqaruvlar | ✅ | FE `touch.test.ts` (6); BR `hit` (360 px) |
| A-18 | P2 | Past kontrast | ✅ | FE `theme.test.ts` (14) |
| A-19 | P3 | "Umumiy vazifa" belgisi | ✅ | patch `general_task_icon`; FE `aria.test.ts` |
| A-20 | P3 | Sababsiz bekor qilish | ✅ | BE (2); FE `cancel.test.ts` (5) |
| A-21 | P3 | Ortiqcha so'rovlar | ✅ | BE (2); FE `startup.test.ts` (3); 6 → 1 so'rov |

## 4. B ilova, F ro'yxati, 17 boshqaruv, 12 hujjat

| Guruh | Jami | ✅ | 🟡 | 📄 qaror | ⏳ |
|---|---|---|---|---|---|
| B-01…B-35 (backend) | 35 | 30 | 3 (B-20, B-31, B-34) | 2 (B-25, B-33) | — |
| F-01…F-52 (frontend) | 52 | 51 | 1 (F-44) | — | — |
| 17 ta boshqaruv | 17 | 17 | — | Quick Create'da "Bekor qilindi" ataylab yo'q | — |
| 12 ta hujjat farqi | 12 | 11 | — | — | 1 (D-11 = A-01) |
| Yangi topilganlar N-01…N-15 | 15 | 15 | — | — | — |

Avval birlashtirib yozilgan F-22…F-52 va B-17…B-35 FIX_TRACKER'da har biri alohida qatorda. Tasdiqlanmagan biror topilma PASS deb belgilanmadi.

**Tuzatilmagan yoki qisman qolganlar:**
- **B-20:** o'rnatish va o'chirish kodi tuzatildi, lekin toza saytda sinalmadi.
- **B-25 (qaror):** Administrator shaxsiy vazifalarni ham ko'radi (Frappe superfoydalanuvchisi; PERMISSIONS.md da yozilgan).
- **B-31:** `test_workflow.py` hali ketma-ket va umumiy holatga bog'liq.
- **B-33 (qaror):** followers, komment va tarix Frappe'nikidan alohida (maxfiylik uchun); Desk formasidagi "Assign To" va izohlar yashirilmagan, FlowTask'da ko'rinmaydi. ARCHITECTURE.md da yozilgan.
- **B-34:** rahbar hamma jamoani ko'radi (S07-32).
- **F-44:** header'da avatar menyusi bor; filtr, saralash va ko'rinish ro'yxat sahifalarida qoldi.
- **Quick Create "Bekor qilindi":** olib tashlandi, chunki yangi vazifa bekor qilingan holda tug'ilmaydi; bekor qilish mavjud vazifa va sabab bilan (spetsifikatsiya 10, 13-bo'lim). Avval bu variant jimgina "To Do" yaratardi.

---

## 5. Yangi regression testlar

| To'plam | Oldin | Keyin | Qo'shildi |
|---|---|---|---|
| Backend | 22 (`test_workflow.py`) | 128 | +106, hammasi yangi `test_fixes.py` da, 14 ta test sinfi: TestPrivacy 22, TestLists 16, TestFiles 15, TestNotifications 13, TestTime 10, TestCoverage 6, TestMisc 5, TestUndoDone 5, TestMatrixGaps 4, TestProjectFields 3, TestSession 2, TestTaskPlanning 2, TestPreferences 2, TestProjectsArchive 1 |
| Frontend | 22 (3 fayl) | 232 (39 fayl) | +210 |
| Brauzer | — | e2e3, e2e5, att_post, att_dup, perm_post, controls_post2, hit, tour | skriptlar repoda emas (11-bo'lim, 6-band); natijalari `~/flowtask-audit/2026-12-21/results/` da |

**Testlar haqiqiy xatti-harakatni tekshiradi:** ko'pchiligi avval xato kodda yiqildi (qizil → yashil). Bir nechtasi mutatsiya bilan qo'shimcha tekshirildi: tuzatish ataylab qaytarib olinganda test yiqildi, keyin fayl qayta tiklandi:
- kontrast tokeni;
- hisobot ruxsati;
- izoh muallifi;
- dialog ichidagi Escape;
- ommaviy tozalash;
- 1–7 raqamlari.

**Oxirgi ishga tushirish (2026-12-21):**

| Tekshiruv | Natija |
|---|---|
| Backend (`../env/bin/python -W always ../apps/flowtask/flowtask/tests/run.py <site>`) | 128 / 128 OK, 12.8 s; sandbox o'zi yozgan 3 ta Error Log'ni o'chirdi |
| Frontend vitest | 39 fayl, 232 / 232 |
| vue-tsc | 0 xato |
| Production build | OK; 20 ta JS bo'lak, 527 KB (gzip 179 KB), CSS 53 KB |
| `yarn i18n:check` | uz 656/656, ru 656/656 |
| Staged nusxadan toza build | OK (`--frozen-lockfile`, build, tsc, vitest, i18n, compileall, 15 JSON) |
| O'tkazib yuborilgan test | 0 |

---

## 6. 32 qadamli biznes jarayoni (5 ta alohida foydalanuvchi)

Foydalanuvchilar: emp.a, emp.b (Requester), dev.a, dev.b (Developer), mgr (Manager). Domeni `@audit.flowtask.invalid`, har biri alohida brauzer sessiyasida. Skriptlar: `e2e3` (hamma qadam) va `e2e5` (21, 22, 33-qadamlarni tuzatishdan keyin qayta). Sinovdan keyin hamma test yozuvlari o'chirildi.

| # | Qadam | Natija |
|---|---|---|
| 0 | Rahbar loyiha yaratadi | ✅ |
| 1–3 | Xodim kiradi, "So'rovlarim"ga tushadi, Bug turi, sarlavha va tavsif | ✅ |
| 4 | Skrinshot Ctrl+V bilan yopishtiriladi, thumbnail chiqadi | ✅ |
| 5 | PDF va XLSX yuborishdan oldin ro'yxatda | ✅ |
| 6–7 | Muhimlik "Yuqori"; so'rov yuborildi (Inbox, so'rovchi, 3 fayl); konsolda xato yo'q | ✅ |
| 8–9 | Dasturchi Kiruvchi'da ko'radi, ilova ichidagi bildirishnoma keldi | ✅ |
| 10–11 | Panelda ochadi, rasmlarni ko'radi, hamma faylni yuklab oladi (200) | ✅ |
| 12 | Qabul qiladi (o'ziga, To Do) | ✅ |
| 13 | Loyiha, muhimlik High, muddat "ertaga" | ✅ ilova 2026-12-22 ni saqladi (Toshkent vaqtida ertaga). Skript "ertaga" ni UTC'da hisoblab 21 ni kutgan, ilova xatosi emas |
| 14–15 | Qo'shimcha ma'lumot so'raydi (Waiting); xodimga bildirishnoma va sahifani yangilamay jonli yangilanish | ✅ |
| 16 | Xodim matn va yangi skrinshot bilan javob beradi, vazifa davom etadi | ✅ |
| 17–20 | In Progress; taymer; sahifa yangilanadi; taymer o'sha yozuv bilan davom etadi | ✅ |
| 21 | Nazorat ro'yxati (3) va kichik vazifalar (2) | ✅ e2e5 da (e2e3 dagi FAIL apostrofli selektor tufayli; qayta sinovda haqiqiy N-02 xatosi topildi va tuzatildi) |
| 22 | Nazorat ro'yxati bajarildi, qayta yuklangandan keyin ham joyida | ✅ e2e5 |
| 23 | Ichki eslatma | ✅ |
| 24 | Taymer to'xtadi + 45 daqiqa qo'lda; haqiqiy vaqt 46 daqiqa | ✅ |
| 25–26 | In Review; Done | ✅ |
| 27 | Xodimga "bajarildi" xabari va tasdiqlash banneri; xodim ichki eslatmani **ko'rmaydi** | ✅ |
| 28–30 | Xodim qayta ochishni so'raydi; dasturchi qayta ochadi (tarix saqlanadi); yana hal qiladi | ✅ |
| 31 | Xodim tasdiqlaydi | ✅ |
| 32 | Rahbar hisobot va to'liq tarixni ko'radi (ichki eslatma bilan) | ✅ |
| 33 | emp.b emp.a so'rovini ocholmaydi (sahifa va API 404) | ✅ |
| 33 | Jamoasiz dev.b so'rovni va ichki eslatmani ko'radi | ✅ e2e5 (e2e3 da skript textarea'dagi sarlavhani `innerText` da qidirgan) |
| 99 | Konsol xatolari (emp, dev, mgr) | ✅ yo'q. emp.b da kutilgan 404 (ruxsatsiz vazifa) brauzer konsoliga yoziladi |
| 99 | Email navbati | ✅ 0 qator (`mute_emails`) |

Brauzer skriptidagi FAIL'larning hammasi tahlil qilindi: N-02 dan boshqasi skript xatosi (UTC sana, apostrofli selektor, `innerText` textarea'ni o'z ichiga olmaydi, noto'g'ri raqam maydoni). Noto'g'ri yozilgan matn hech narsani o'zgartirmagani tekshirildi (faollik toza, ortiqcha vazifa yo'q).

---

## 7. Ruxsatlar, fayllar, bildirishnoma va rejalashtiruvchi

**Ruxsatlar va maxfiylik** (BR `perm_post`, haqiqiy sessiyalar):
- emp.b emp.a so'rovini matn, ID, raqam va ism bo'yicha topmaydi;
- ichki eslatma matni hech kimning qidiruvida chiqmaydi;
- shaxsiy vazifani faqat egasi topadi;
- emp.b bildirishnomalarida emp.a haqida hech narsa yo'q;
- FlowTask roli olib tashlansa, keyingi so'rovdayoq kirish yopiladi (API 403, sahifa "Ruxsat berilmagan").

Hammasi o'tdi; rol qaytarildi.

**Fayllar** (BR `att_post`, `att_dup`; Chrome):
- **Turlar:** PNG, JPG, WEBP, HEIC, PDF, XLSX, DOCX, CSV, TXT, ZIP yuklandi. O'zbekcha, kirillcha, bo'sh joyli va takroriy nomlar saqlandi.
- **Rad etish:** `.exe` va 30 MB aniq sabab bilan rad etildi va ekranda qoldi.
- **Yuborishdan oldin:** faylni olib tashlash ishlaydi; progress ko'rinadi.
- **Uzilgan yuklash:** so'rov bir marta yaratildi; Retry ikkinchi so'rov yaratmadi; "yetim" File yozuvi 0.
- **Rasm ko'ruvchi:** zoom, oldingi/keyingi, asl faylni yuklab olish; Esc faqat ko'ruvchini yopadi.
- **Izohdagi rasmlar:** thumbnail.
- **Yangi vazifa oynasi:** dasturchida skrinshot + WEBP, rahbarda PDF biriktirildi.
- **Private fayl:** egasi, dasturchi va rahbar 200; begona xodim va tizimdan chiqqan foydalanuvchi 403.
- **Telefon kengligi:** ko'p faylli tanlagich bor.

**Email** (izolyatsiyalangan): email kanali backend sandbox'da tekshirildi: `frappe.sendmail` test ichida ushlab olinadi, bazaga yozilmaydi, rollback qilinadi. Email yaratiladi va mavzusi oddiy matn (`test_email_subject_is_plain_text`). Saytda `mute_emails = 1`. Tashqi yetkazish **sinalmagan**.

**Rejalashtiruvchi:** `hooks.py` da `0 8 * * *` (muddat eslatmalari) va `*/5 * * * *` (yarim yuklangan so'rovlarni e'lon qilish). Funksiyalar testlarda to'g'ridan-to'g'ri chaqirildi: qayta qurollash, topshirgan odam, Administrator vazifalari, bitta buzuq vazifa ishni to'xtatmasligi, unutilgan so'rov. Lokal saytda `pause_scheduler = 1`, haqiqiy scheduler jarayoni bilan **sinalmagan**.

| | Holat |
|---|---|
| In-app bildirishnoma | amalga oshirilgan, sozlangan, lokal brauzerda sinalgan |
| Realtime | lokal brauzerda sinalgan (dev server porti); production (nginx) da sinalmagan |
| Email | amalga oshirilgan; sandbox'da ushlab sinalgan; tashqi yetkazish sinalmagan |
| Telegram / Raven | faqat ulanish nuqtasi (`flowtask_notification_channels`), kanal yozilmagan |
| Scheduler | sozlangan; funksiyalar testda sinalgan; haqiqiy scheduler'da sinalmagan |

**Toza saytga o'rnatish:** qilinmadi. Yangi sayt yaratish MariaDB root parolini talab qiladi, u esa foydalanuvchining ishi. lokal dev sayt dan ilova o'chirilmadi (talab bo'yicha).

---

## 8. Tezlik: oldin va keyin

**Jarayon ichida, 100 foydalanuvchi yozuvi, har chaqiruv 30 marta (ms).** Vazifalar: oldin 10 017, keyin 10 036. Test ma'lumotlari o'lchovdan keyin rollback qilindi (`tasks FTB- 0 users 0`).

| Chaqiruv | Rol | p50 oldin | p50 keyin | p95 oldin | p95 keyin | SQL |
|---|---|---|---|---|---|---|
| Barcha vazifalar, 1-sahifa | dasturchi | 8 | 11 | 10 | 12 | 8 |
| Barcha vazifalar, 20-sahifa | dasturchi | 10 | 13 | 13 | 15 | 8 |
| Vazifalarim | dasturchi | 10 | 13 | 13 | 15 | 8 |
| Kiruvchi | dasturchi | 9 | 12 | 12 | 14 | 8 |
| Muddati o'tgan | dasturchi | 15 | 24 | 20 | 26 | 8 |
| Ro'yxat qidiruvi | dasturchi | 10 | 15 | 13 | 17 | 11 |
| Hisoblagichlar | dasturchi | 18 | 19 | 24 | 28 | 14 |
| Taqvim (oy) | dasturchi | 37 | 51 | 48 | 64 | 8 |
| Vazifa tafsiloti | dasturchi | 3 | 3 | 6 | 5 | 8 |
| Hisobot (oy) | dasturchi | 40 | 52 | 49 | 61 | 11 → 13 |
| Taqvim (oy) | rahbar | 36 | 48 | 45 | 60 | 8 |
| Hisobot (oy) | rahbar | 38 | 48 | 45 | 53 | 9 → 11 |
| Barcha vazifalar, 20-sahifa | xodim | 15 | 20 | 16 | 25 | 2 |
| Ro'yxat qidiruvi | xodim | 19 | 29 | 21 | 38 | 9 |

Xatolar 0, eng sekin chaqiruv max 67 ms. **Halol natija:** ko'p chaqiruv 3–14 ms sekinlashdi. Ehtimoliy sabablar (profil qilinmagan):
- "bugun" endi foydalanuvchi vaqt zonasida hisoblanadi;
- hisobot ochiq ishlarni 20 000 qator chegarasisiz sanaydi;
- ruxsat qoidasi kengaydi (jamoa doirasi, ulashilgan so'rovlar);
- o'lchovlar orasidagi tebranish.

**HTTP, dev server (`bench serve`, bitta jarayon), 5 ta haqiqiy sessiya, ms:**

| Parallel | So'rovlar | Xato | p50 oldin → keyin | p95 oldin → keyin | max keyin | so'rov/s oldin → keyin |
|---|---|---|---|---|---|---|
| 1 | 20 | 0 | 23 → 25 | 35 → 36 | 36 | 45 → 37 |
| 5 | 100 | 0 | 89 → 98 | 118 → 131 | 141 | 56 → 50 |
| 10 | 200 | 0 | 171 → 201 | 229 → 263 | 298 | 57 → 49 |
| 20 | 400 | 0 | 341 → 400 | 476 → 518 | 656 | 56 → 49 |

Bu bir jarayonli dev server; production (gunicorn, bir nechta worker) natijasi **emas**. "100 foydalanuvchi" — 100 ta yozuv, 100 ta bir vaqtdagi foydalanuvchi emas.

**Brauzer (lokal, sekinlashtirishsiz):**

| | Oldin | Keyin |
|---|---|---|
| Birinchi ochilish | FCP 220 ms, 488 KB | FCP 424 ms, 543 KB, TTFB 236 ms; API so'rov 1 ta |
| Keyingi ochilishlar | FCP 108–224 ms | FCP 140–204 ms (Kiruvchi 148, All Tasks 140, doska 148, taqvim 204, hisobot 140) |
| Boshlang'ich API so'rovlar | 6 | 1 |
| Doska so'rovlari | 7 | 2 |
| "Yangi vazifa" oynasi | 15 ms | 12 ms |
| Vazifa paneli ochilishi | 37 ms | o'lchanmadi: skript tugmani topolmadi (`TypeError`), ilova xatosi emas |
| Bundle | 20 bo'lak, 512 KB (gzip 160) | 20 bo'lak, 527 KB (gzip 179) |

Birinchi ochilish sekinroq: server endi birinchi ekran ma'lumotini HTML bilan birga yuboradi (5 ta so'rov o'rniga bitta javob), shuning uchun HTML kechroq keladi. Keyin brauzer qo'shimcha so'rovsiz chizadi.

---

## 9. Git holati

**Staged (commit qilinmagan, RC holati):** 132 qo'shilgan, 78 o'zgargan, 9 483 o'chirilgan (9 480 ta `frontend/node_modules` fayli + 3 ta `.pyc`; diskdan emas, faqat git kuzatuvidan), 1 qayta nomlangan. `node_modules` siz: 214 fayl, +27 151 / −970 qator. **Unstaged: 0, untracked: 0.** Commit'dan keyin repoda 274 fayl bo'ladi (89 ts, 69 vue, 67 py, 18 json, 11 md va boshqalar), hammasi manba, test, tarjima yoki hujjat.

- `frontend/node_modules` va 3 ta `.pyc` git kuzatuvidan chiqarildi, diskda qoldi.
- `.gitignore`: `node_modules`, `__pycache__`, `*.pyc`, `flowtask/public/frontend`, `flowtask/www/flowtask.html`, Playwright'ning `frontend/e2e/.state/`, `.results/`, `.report/`.
- Fayllar nomi bilan ko'rib chiqilib staged qilindi; `git add -A` ishlatilmadi; oldindan staged begona o'zgarish yo'q edi.
- Maxfiy ma'lumot skaneri: test domenlari faqat `.invalid` (`audit.`, `fix.`, `test.`, `e2e.flowtask.invalid`). Parol, token, kalit, zaxira, sayt nomi, server manzili yoki shaxsiy yo'l yo'q (RC-07).
- Skrinshotlar va brauzer natijalari repoga qo'shilmadi.

**Commit va push uchun buyruqlar** (foydalanuvchi o'zi ishga tushiradi):

```bash
cd ~/frappe-bench/apps/flowtask
git status --short -- . ':(exclude)frontend/node_modules'   # ko'rib chiqish
git diff --cached --stat -- . ':(exclude)frontend/node_modules' | tail -3
git commit -m "FlowTask 0.0.2: fix phase and release candidate"
git push origin main
```

Remote repo (`origin`, `main`) push qilinmaguncha eski holatda qoladi: u yerda hali `node_modules` bor va yangi kod yo'q.

---

## 10. Skrinshotlar

Hammasi `~/flowtask-audit/2026-12-21/shots/` da (151 ta). Ichida faqat test foydalanuvchilar va test vazifalari bor.

| Nima | Fayl |
|---|---|
| Xodim bosh sahifasi (360 / 390 / 768 / 1280 / 1440 / 1920 px) | `tour-emp.a-<kenglik>-_requests.png` |
| Xodim vazifa paneli | `tour-emp.a-<kenglik>-_requests_task_FT_00003.png` |
| Dasturchi Kiruvchi | `tour-dev.a-<kenglik>-_inbox.png`, `e2e3-08-dev-inbox.png` |
| Vazifa paneli, fayllar | `e2e3-11-dev-drawer-files.png`, `tour-dev.a-1440-_inbox_task_FT_00003.png` |
| Doska | `tour-dev.a-<kenglik>-_tasks_layout_board.png`, `nf-board-totals.png`, `ctl-06-board-done.png` |
| Taqvim | `tour-dev.a-<kenglik>-_calendar.png`, `tour-mgr-1440-_calendar.png` |
| Hisobotlar | `e2e3-32-mgr-reports.png`, `reports-ru-1440.png` |
| Yangi so'rov, fayllar, Retry | `att-01-emp-pending.png`, `att-02-emp-one-failed.png`, `att-02b-emp-after-retry.png`, `att-05-phone-request.png` |
| Rasm ko'ruvchi, izoh thumbnail | `att-03-dev-viewer.png`, `att-04-emp-comment-thumbs.png` |
| Qorong'i mavzu | `tour-dev.a-dark-*.png`, `tour-emp.a-dark-*.png` |
| Ingliz / rus tili | `tour-*-en-*.png`, `tour-*-ru-*.png` |
| Uzun sarlavha (kompyuter / telefon) | `nf-long-title-desktop.png`, `nf-long-title-phone.png` |
| Avatar menyusi, "Boshqa amallar" | `nf-account-menu.png`, `nf-more-actions.png` |
| Ruxsatsiz to'g'ridan-to'g'ri URL | `perm-empb-direct-url.png`, `e2e3-33-empb-denied.png` |
| Nazorat ro'yxati va kichik vazifalar (tuzatishdan keyin) | `e2e5-21-checklist-subtasks.png` |

---

## 11. Qolgan cheklovlar

1. **Commit va push yo'q:** remote eski; `bench get-app` hozir eski kodni oladi.
2. **Toza saytga o'rnatish sinalmagan:** MariaDB root kerak.
3. **Haqiqiy qurilma yo'q:** iPhone/Android'da sinalmagan, faqat Chrome emulyatsiyasi (touch, 360–390 px). iOS input zoom va HEIC preview haqiqiy iPhone'da tekshirilmagan.
4. **Production yuklama testi yo'q:** faqat dev server; 100 ta bir vaqtdagi foydalanuvchi sinalmagan.
5. **Email va scheduler:** tashqi email yetkazish va haqiqiy scheduler jarayoni sinalmagan.
6. ~~Brauzer skriptlari repoda emas~~ — RC'da yopildi: `frontend/e2e/` (Playwright, 19 ta test, 14-bo'lim).
7. **O'zbek tili:** ona tili egasi ko'rib chiqmagan (S26-27).
8. **Rahbar doirasi:** rahbar butun ish joyini ko'radi (B-34, hujjatda).
9. **Header:** filtr, saralash va ko'rinish faqat ro'yxat sahifalarida (F-44, dizayn qarori).
10. ~~API: `modified` yubormaydigan chaqiruv oxirgi yozuv g'olib~~ — RC'da yopildi (`freshness.py`, 14-bo'lim).
11. **Doska va hisoblagichlar:**
    - All Tasks doskasi bitta qo'shimcha hisoblagich so'rovi yuboradi;
    - My Tasks guruh sarlavhasi yuklangan qatorlarni sanaydi ("50+").
12. ~~Bugun sahifasida sudrash brauzerda bosilmagan~~ — RC'da brauzerda tekshirildi (`today-dnd.spec.ts`).
13. ~~Desk: "Assign To" va izohlar FlowTask qoidalarini chetlab o'tadi~~ — RC'da yopildi (`desk.py`, 14-bo'lim). Desk'dagi "Share" hali ham o'qish huquqini beradi, lekin uni faqat Administrator qila oladi (PERMISSIONS.md).
14. **developer_mode shovqini:** bu rejimda Frappe ruxsatsiz vazifa uchun DoesNotExist'ni Error Log'ga yozadi (production'da developer_mode o'chiq).
15. ~~Patch kerak~~ — RC'da qo'shildi: `subtasks_follow_parent` (14-bo'lim).
16. **Brauzer konsoli:** emp.b ruxsatsiz vazifani ochganda kutilgan 404 konsolga yoziladi.

---

## 12. Production to'siqlari

| # | To'siq | Ust. | Kim |
|---|---|---|---|
| 1 | Commit va push (A-01) | P0 | Foydalanuvchi |
| 2 | Toza saytga o'rnatish sinovi: `bench new-site` → `install-app flowtask` → `migrate` ikki marta → kirish → birinchi so'rov | P1 | Foydalanuvchi (MariaDB root), keyin tekshirish |
| 3 | Prodda zaxira, so'ng `get-app` / `migrate` / `build` (DEPLOYMENT.md) | P1 | Foydalanuvchi ruxsati bilan |
| 4 | FlowTask rollarini qo'lda berish: System Manager endi avtomatik rahbar emas; kerakli odamlarga FlowTask Manager / Developer / Requester | P1 | Administrator |
| 5 | Prodda realtime (nginx orqasidagi socket.io) va scheduler yoqilganini tekshirish | P2 | Deploy paytida |

Kod tomonidan ma'lum P0 yoki P1 xato qolmadi.

---

## 13. Yakuniy baholar

| Yo'nalish | Oldin | Keyin | Holat | Qolgan muammolar |
|---|---|---|---|---|
| Backend | 7 | 9 | 🟢 | B-26 qoldig'i (`reorder_day`), rahbar doirasi |
| Frontend | 7 | 9 | 🟢 | Brauzer skriptlari repoda emas |
| UI/UX | 7 | 8 | 🟢 | Header'da filtr/saralash yo'q; o'zbek tili ona tili egasi ko'rmagan |
| Xodim tajribasi | 7 | 9 | 🟢 | Haqiqiy telefonda sinalmagan |
| Dasturchi tajribasi | 7 | 9 | 🟢 | Bugun sahifasida sudrash brauzerda bosilmagan |
| Vazifa boshqaruvi | 7 | 9 | 🟢 | — |
| Fayl biriktirish | 5 | 9 | 🟢 | HEIC preview va iOS haqiqiy qurilmada sinalmagan |
| Bildirishnomalar | 7 | 8 | 🟡 | Tashqi email va haqiqiy scheduler sinalmagan |
| Ruxsatlar | 6 | 9 | 🟢 | Rahbar doirasi butun ish joyi; Administrator shaxsiy vazifani ko'radi (qaror) |
| Mobil moslashuv | 6 | 8 | 🟡 | Faqat emulyatsiya |
| Ma'lumotlar bazasi | 8 | 9 | 🟢 | `EXPLAIN` bilan reja ko'rilmagan |
| Tezlik | 8 | 8 | 🟡 | Ba'zi chaqiruvlar 3–14 ms sekinroq; production yuklama testi yo'q |
| Kod sifati | 7 | 9 | 🟢 | `test_workflow.py` ketma-ket |
| Hujjatlar | 6 | 9 | 🟢 | Commit qilinmagan |
| O'rnatish | 3 | 5 | 🔴 | Commit yo'q; toza sayt sinalmagan |
| Production'ga tayyorlik | 4 | 7 | 🟡 | 12-bo'limdagi to'siqlar |

**Umumiy baho: 8.4 / 10** (16 yo'nalish o'rtachasi; oldin 6.4).

**Yakuniy hukm: 🟡 READY AFTER REQUIRED FIXES**

Ilova kodi production darajasida: auditdagi hamma P0/P1/P2/P3 topilma tuzatildi yoki qaror sifatida hujjatlashtirildi, 360 ta test o'tadi, 5 ta foydalanuvchi bilan to'liq biznes jarayoni brauzerda ishladi. 🟢 bo'lishi uchun ikki narsa yetishmaydi:
1. Kod repoga commit va push qilinishi kerak.
2. Toza saytga o'rnatish sinab ko'rilishi kerak.

Prodga o'tkazishdan oldin zaxira olinsin va FlowTask rollari qo'lda berilsin.

---

## 14. Release Candidate 0.0.2 (2026-12-21)

Yangi katta funksiya qo'shilmadi, dizayn o'zgartirilmadi. Ikki istisno foydalanuvchining o'zi so'ragani: vazifa panelidagi maydonlar (bitta ustun, uch guruh) va "Asosiy tizimga qaytish" tugmasi.

**Texnik ishlar:**

| # | Ish | Natija | Dalil |
|---|---|---|---|
| RC-01 | `modified` yubormagan API yozuvi yangi o'zgarishni o'chirmasin | Oddiy maydonlar oddiy "set" bo'lib qoldi. Sarlavha, tavsif, nazorat ro'yxati va kuzatuvchilar uchun ma'lum asos kerak (`modified` yoki foydalanuvchi FlowTask'da oxirgi o'qigan versiya). Bo'sh maydonni to'ldirishga asos kerak emas, shuning uchun eski klientlar ishlayveradi. `/api/resource`, `/api/v2/document`, `frappe.client.set_value` / `bulk_update` yo'llari ham qamrab olindi. | BE `TestUnversionedWrites` (8); BR `api-freshness.spec.ts` |
| RC-02 | Bugun sahifasida sudrash | Haqiqiy brauzerda: tartib saqlanadi va qayta yuklashdan keyin ham qoladi | BR `today-dnd.spec.ts` |
| RC-03 | Desk'dagi Assign To va izohlar | Topilgan teshik: Frappe faqat o'qish huquqini tekshiradi va `assigned_to` ni bazaga to'g'ridan-to'g'ri yozadi. Natijada xodim ham vazifani istalgan odamga biriktira olardi. Biriktirishni olib tashlash esa kimning nomi berilganidan qat'i nazar mas'ulni o'chirardi. Endi ikkalasi vazifaning o'zi orqali saqlanadi: FlowTask qoidalari, tarix va bildirishnoma ishlaydi. Desk izohi FlowTask'ga havola bilan rad etiladi. Boshqa doctype'larda Desk avvalgidek ishlaydi. | BE `TestDeskAssignAndComments` (9); BR `desk.spec.ts` |
| RC-04 | Eski kichik vazifalar uchun patch | Kerak: 0.0.1 shaxsiy vazifaning kichik vazifalarini maxfiy qilmasdi. `subtasks_follow_parent` ularni maxfiy qiladi (mas'ul saqlanadi, ota vazifa egasi va kuzatuvchilari kuzatuvchi bo'ladi). Inbox'dagi kichik vazifalar To Do ga o'tadi. Qayta ishga tushirsa bo'ladi, `modified` o'zgarmaydi. Lokal saytda 0 ta qator. | BE `TestSubtaskPatch` (ikki marta ishga tushirish bilan) |
| RC-05 | Brauzer testlari repoda | `frontend/e2e/`: 19 ta test (business flow 32 qadam, xodim, dasturchi doskasi, fayllar, rollar, Desk, telefon 360/390 px). 5 ta test foydalanuvchisi `e2e.flowtask.invalid` domenida, parollari tasodifiy; ishdan keyin hammasi o'chiriladi. | DEVELOPMENT.md, "Browser tests" |
| RC-06 | Toza manba build | Staging'dan alohida nusxa (274 fayl, node_modules va build natijasisiz): `yarn install --frozen-lockfile`, build, vue-tsc, vitest, i18n, Python compileall — hammasi o'tdi. Bench yo'li (ildizdan `yarn install` / `yarn build`) ham o'tdi. | 9-bo'lim yangilandi |
| RC-07 | Maxfiy ma'lumot tekshiruvi | Prod domeni, lokal sayt nomi, korxona ichki tuzilishi haqidagi gap, lokal yo'llar va testdagi haqiqiy ism olib tashlandi. Parol, token, kalit, zaxira, haqiqiy email yo'q. | — |
| RC-08 | Versiya | `flowtask/__init__.py` va `frontend/package.json` 0.0.2 | — |

**Commitdan oldingi oxirgi uch ish:**

| # | Ish | Natija | Dalil |
|---|---|---|---|
| RC-10 | Playwright testlarining tur tekshiruvi | `@types/node` 24.19.4 (dev), `tsconfig.e2e.json`, `yarn typecheck:e2e`. Ilova va Playwright alohida tekshiriladi, ikkalasi 0 xato; ataylab kiritilgan xatoni ushlaydi | `yarn typecheck`, `yarn typecheck:e2e` |
| RC-11 | Test tozalashdagi `NameError` | Sabab topildi: `bench execute` funksiya ichidagi har qanday xatoni `eval` bilan qayta urinib, faqat `NameError` ni ko'rsatadi. Asl xato MariaDB 11.8 ning 1020-xatosi ("Record has changed since last read", `innodb_snapshot_isolation`): testlar qoldirgan bildirishnoma jobi teardown o'qigandan keyin test foydalanuvchisiga yozuv commit qilgan, teardown uni o'chira olmagan. Ikki jarayon bilan aynan takrorlandi. Endi teardown joblarni kutadi, rad etilsa qayta urinadi, asl xatoni chop etib 1 kodi bilan chiqadi. Qo'shimcha topilgan qoldiqlar (test foydalanuvchilarining Contact, Email Queue, Error Log yozuvlari) ham tozalanadi | BE `TestE2eFixture` (5); takrorlash skripti; teardown natijasi: 0 qoldiq |
| RC-12 | O'zbekcha hafta kunlari | Yaqin 7 kun ichidagi muddat to'liq nom bilan: "Payshanba" ("Pay" emas). Vazifa qatori, doska, panel va muddat menyusida. Kalendar ustunlari qisqa nomda qoldi. Telefon 360/390 px da yon tomonga aylantirish yo'q | FE `uzbekDays.test.ts` (3); skrinshotlar |

**Testlar (RC oxirida):**

| To'plam | Natija |
|---|---|
| Backend (`run.py <site>`) | 151 / 151 OK |
| Frontend (vitest) | 247 / 247, 42 fayl |
| TypeScript: ilova (`yarn typecheck`) | 0 xato |
| TypeScript: Playwright (`yarn typecheck:e2e`) | 0 xato |
| Tarjima (`yarn i18n:check`) | uz 669/669, ru 669/669 |
| Production build | o'tdi |
| Brauzer (Playwright, Chrome) | 19 / 19, 1.5 daqiqa; test foydalanuvchilari va ma'lumotlari o'chirildi |
| Toza manba build (staged nusxa) | o'tdi |

**Qolgan cheklovlar (RC):** toza saytga o'rnatish sinalmagan (MariaDB root kerak); haqiqiy telefon yo'q; Desk "Share" o'qish huquqini beradi (faqat Administrator qila oladi); Frappe Assignment Rule FlowTask Task uchun qo'llab-quvvatlanmaydi.
