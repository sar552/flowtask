# FlowTask — yakuniy audit va production'ga tayyorlik tekshiruvi

**Sana:** 2026-12-20
**Muhit:** faqat lokal lokal dev sayt (Frappe 16.60.1, Python 3.14, Node 24). Prod saytiga tegilmadi.
**Commit / push:** qilinmadi.
**Test ma'lumotlari:** 5 ta alohida test foydalanuvchi (`@audit.flowtask.invalid` domeni) va AUDIT nomli vazifalar. Audit oxirida ular o'chirildi (14-bo'lim oxiriga qarang).
**Haqiqiy xodimlarga:** bildirishnoma 0 ta, email 0 ta. Saytda `mute_emails=1` va `pause_scheduler=1`. Email Queue audit davomida 3 → 3.
**FT-00001 va FT-00002:** vaqt yozuvlari bilan birga o'zgarmagan (oxirgi o'zgarishi 18:54, audit 19:15 da boshlangan).

---

## 1. Qisqa xulosa

FlowTask'ning asosiy ish jarayoni haqiqatan ishlaydi. Xodim brauzerda xato haqida so'rov yubordi: skrinshot joyladi, PDF va Excel biriktirdi. Dasturchi so'rovni oldi, qo'shimcha ma'lumot so'radi, taymer yoqdi, ichki eslatma yozdi va vazifani bajardi. Xodim qayta ochishni so'radi, dasturchi qayta ochib yana bajardi, xodim tasdiqladi, rahbar hisobot va tarixni ko'rdi. 32 qadamning hammasi o'tdi. Ruxsatlar serverda ishlaydi: boshqa xodimning so'rovi, ichki eslatmalar va shaxsiy vazifalar ro'yxatda, qidiruvda, REST'da, fayllarda va bildirishnomalarda yopiq. 10 000 vazifada API javoblari 60 ms dan tez.

Lekin hozir production'ga chiqarib bo'lmaydi:

1. **P0 — git repodan ilovani o'rnatib bo'lmaydi.** Frontend manbalari, tarjimalar, testlar, hujjatlar va root `package.json` commit qilinmagan. O'rniga `frontend/node_modules` (9 481 fayl) va `.pyc` fayllar commit qilingan. Serverda `bench get-app` qilinsa, ilova build bo'lmaydi.
2. **9 ta P1 xato.** Ulardan 8 tasi brauzerda yoki API orqali takrorlanib tasdiqlandi, bittasi (System Manager) kod o'qib aniqlangan dizayn qarori:
   - shaxsiy vazifaning kichik vazifasi boshqa dasturchiga ochiq bo'lib qoladi;
   - ichki eslatma qoralamasi ochiq izoh oynasiga qaytib chiqadi;
   - 24 soatdan ortiq ishlagan taymer to'xtamaydi va foydalanuvchini qulflab qo'yadi;
   - xodim WEBP, ZIP, HEIC yuklay olmaydi, fayl esa jimgina yo'qoladi;
   - yuklash yiqilsa so'rov yaratiladi, lekin fayl yo'qoladi va qayta urinish yo'q;
   - har bir System Manager avtomatik FlowTask rahbari;
   - tez ketma-ket o'zgarishda yolg'on "boshqa kimdir o'zgartirdi" xatosi chiqadi va o'zgarish yo'qoladi;
   - xodim REST API orqali `department` maydonini o'zgartira oladi.

Avvalgi topshiriqda "fayl biriktirish tayyor" deyilgan, lekin "Yangi vazifa" oynasida u yo'q edi. Bu audit shunga o'xshash bo'shliqlarni qidirdi va topdi. Masalan, xodim telefondan WEBP rasm yubora olmaydi, yiqilgan fayl jimgina yo'qoladi, ilovada "Chiqish" tugmasi umuman yo'q.

**Raqamlarda:** 735 ta alohida talab tekshirildi. ✅ 455 tasi ishlatib tasdiqlandi, 🟡 74 tasi qisman, ❌ 6 tasi yo'q, 🔴 13 tasi buzuq, ⚪ 182 tasi kodda bor, lekin ishlatib ko'rilmadi. **Tasdiqlangan bajarilish: 62.3%.**

**Hukm: 🟡 READY AFTER REQUIRED FIXES.** Ilova arxitekturasi va asosiy jarayonlari sog'lom. Lekin P0 va P1 lar tuzatilmaguncha production'ga chiqarilmasin (18-bo'lim).

---

## 2. Talablar matritsasi

**Qanday tekshirildi:**
1. Kod o'qish: alohida reviewer'lar backend (35 topilma) va frontend (52 topilma) kodini o'qib chiqdi.
2. Statik matritsa: asl master prompt 35 bo'limdan 705 ta alohida talabga bo'lindi, har biri kodda izlandi.
3. Ishlatib tekshirish: 5 rol bilan alohida brauzer sessiyalari (Chrome, CDP), API so'rovlari, bazani o'qish, server testlari, benchmark.

Statik "IMPLEMENTED" deb topilgan, lekin ishlatib ko'rilmagan talab ✅ emas, ⚪ UNVERIFIED deb belgilandi. Keyingi so'rovlar (fayl biriktirish) va audit topshirig'ining o'z tekshiruvlari 36-bo'limga qo'shildi.

**Dalil kodlari** (skriptlar va natijalar lokal, repoda emas):

| Kod | Nima |
|---|---|
| [E2E] | 32 qadamli biznes jarayoni brauzerda: emp.a → dev.a → mgr, vazifa FT-00003 |
| [E2E2] | E2E'ning 13, 21, 22, 24-qadamlarini qayta tekshirish (FT-00004) |
| [PERM] | 5 rol bilan ruxsat tekshiruvlari: 47 + 20 ta tekshiruv |
| [ATT] | Fayl biriktirish: 11 ta fayl turi, 6 ta joy |
| [BOARD] | Doska va taqvim: haqiqiy HTML5 drag, 2 sessiya |
| [TOUR] | 114 ta sahifa tekshiruvi: rol × sahifa × mavzu × til × kenglik |
| [MISC] | Tezkor tugmalar, o'lchamlar, XSS, vaqt validatsiyasi, REST, B-02/03/04/06 |
| [F02], [F03] | Frontend review'dagi F-02 va F-03 ni brauzerda takrorlash |
| [BT] | Backend testlari: 22/22 |
| [FT] | Frontend: typecheck, vitest 22/22, i18n:check, `yarn build` |
| [BENCH] | 10 000 vazifa, 100 foydalanuvchi, 30 o'lchov (transaction rollback) |
| [HTTP] | Dev serverda 1/5/10/20 parallel HTTP so'rov |
| [PERF] | Brauzerda sahifa yuklanishi va bosish vaqtlari |
| [RPT] | Hisobot raqamlarini mustaqil hisob bilan solishtirish |
| [DB] | Bazani to'g'ridan-to'g'ri o'qish |
| [GIT] | Repo holati |

| Ko'rsatkich | Soni | Ulushi (⚫ siz, 730 ta talabdan) |
|---|---|---|
| Jami talablar | 735 | — |
| ✅ PASS (ishlatib tasdiqlangan) | 455 | 62.3% |
| 🟡 PARTIAL | 74 | 10.1% |
| ❌ MISSING | 6 | 0.8% |
| 🔴 BROKEN | 13 | 1.8% |
| ⚪ UNVERIFIED (kod bor, ishlatib ko'rilmadi) | 182 | 24.9% |
| ⚫ NOT APPLICABLE | 5 | — |
| **Tasdiqlangan bajarilish foizi** (PASS ÷ qo'llaniladigan talablar) | **455** | **62.3%** |
| Kod bo'yicha bajarilganlik (PASS + UNVERIFIED) | 637 | 87.3% |

To'liq jadval (har bir talab alohida qatorda) hujjat oxirida, **A ilova**da.

---

## 3. Haqiqiy bajarilish foizi

- **Tasdiqlangan: 62.3%.** 730 ta qo'llaniladigan talabdan 455 tasi brauzer, API yoki baza orqali ishlatib ko'rildi.
- **Kodda bor, lekin tasdiqlanmagan: 182 ta.** Ko'pi kichik ko'rinish detallari: ro'yxat ustunlari, guruhlash variantlari, filtr turlari, sozlamalar sahifasi. Ular buzuq degani emas: bu audit ularni bosib ko'rmagan. Statik o'qishda ular "IMPLEMENTED" chiqqan.
- **Qisman, yo'q yoki buzuq: 74 + 6 + 13 ta.** Batafsili 4, 5, 6-bo'limlarda.

Avvalgi hisobotdagi "hammasi tayyor" degan baho to'g'ri emas edi. Kod bo'yicha qamrov katta (PASS + UNVERIFIED), lekin bu auditgacha brauzerda faqat Administrator nomidan tekshirilgan edi.

---

## 4. Yo'q funksiyalar (❌ MISSING)

| ID | Nima yo'q | Izoh |
|---|---|---|
| S06-33 | Header'da foydalanuvchi avatari | Avatar faqat sidebar pastida |
| S20-13 | Shift+X bilan oraliqni tanlash | Ilova yordamida yozilgan, lekin ishlamaydi |
| S30-05 | Avtomatik mobil testlar | Bu auditda skript bilan tekshirildi, repoda test yo'q |
| S36-15 | Yuklashni bekor qilish tugmasi | Asl specda yo'q, audit topshirig'i so'radi |
| S36-23 | To'liq ekranli rasm ko'rgich (zoom, oldingi/keyingi, Esc) | Asl specda yo'q: **tavsiya** |
| S36-29 | Ilovadan "Chiqish" (logout) | Xodimda Desk yo'q, demak umuman chiqa olmaydi |

---

## 5. Qisman bajarilganlar (🟡 PARTIAL)

Eng muhimlari, to'liq ro'yxat A ilovada:

- **Kiruvchidan tezkor ish (13-bo'lim):** qatordan muhimlik va mas'ulni qo'yish mumkin. Muddat va loyihani qatordan qo'yib bo'lmaydi: qiymat bo'sh bo'lsa tugma umuman chiqmaydi. "Qabul qilish" ham ularni yubormaydi.
- **Ma'lumot modeli (8-bo'lim):** jamoa, boshlanish sanasi va ota vazifa bazada bor, lekin UI yo'q. Ko'rinishni faqat yaratishda tanlash mumkin. Bo'lim faqat HRMS'dan olinadi.
- **Loyihalar (21-bo'lim):** belgi, egasi va boshlanish sanasi UI'da yo'q.
- **Header (6-bo'lim):** filtr, saralash va ko'rinish almashtirgich header'da emas, faqat ro'yxat sahifalarida. Sevimli saqlangan ko'rinishni olib tashlab bo'lmaydi.
- **Ruxsat doirasi (7-bo'lim):** jamoa chegarasi yo'q (dev.b dev.a vazifasini o'zgartira oldi). Rahbar hamma vazifani ko'radi. Xodimga kuzatuvchi sifatida ulashilgan vazifalar ro'yxatda chiqmaydi.
- **Bildirishnomalar:** qabul qilib boshqaga biriktirishda ikki xabar boradi (statik). Muddat o'zgarsa eslatma qayta yoqilmaydi (statik).
- **Mobil:** telefonda 23–77 ta boshqaruv 32 px dan kichik. Ko'p tanlash, "Bajarildi" va doskadagi "Ko'chirish" telefonda yo'q. Taqvimda sudrash faqat sichqoncha bilan ishlaydi.
- **Kontrast:** metadata rangi `#a1a1aa` oq fonda taxminan 2.6:1 (WCAG talabi 4.5:1).
- **Tezlik:** har sahifada 6 ta alohida boshlang'ich so'rov ketadi, doska ochilganda 7 ta `list_tasks`. Bazada bir nechta indeks yo'q.
- **Fayllar:** izoh oynasida sudrash va oldindan ko'rish yo'q. "Yangi so'rov" va "Yangi vazifa" oynalarida yuklash ko'rsatkichi yo'q.
- **Vaqt:** kelajak sanali qo'lda yozuv (2030-01-01) qabul qilinadi.
- **Bekor qilish:** sabab majburiy emas. FT-00017 "Tekshiruvda"dan sababsiz "Bekor qilindi"ga o'tdi.

---

## 6. Tasdiqlangan xatolar

Darajalar:
- **P0** — juda jiddiy, deploy to'xtatiladi;
- **P1** — production'dan oldin tuzatish shart;
- **P2** — oddiy funksional xato;
- **P3** — yaxshilash.

"Tasdiqlangan" degani: brauzerda yoki API orqali takrorlandi. Faqat kod o'qib topilganlari alohida, **B ilova**da.

### A-01 · P0 · Git repodan ilovani o'rnatib bo'lmaydi
- **Sahifa:** butun ilova, deploy.
- **Kutilgan:** `bench get-app <repo>` va `bench build` dan keyin ilova ishlaydi.
- **Haqiqiy:** commit qilinmagan: `frontend/src/main.ts`, `App.vue`, `router.ts`, `views/`, 8 ta layout/task komponenti, `lib/` dagi 3 ta fayl, `__tests__/`, `frontend/scripts/`, root `package.json`, `flowtask/locale/`, `flowtask/tests/`, `.gitignore` va 7 ta hujjatdan 6 tasi. Commit qilingan, lekin keraksiz: `frontend/node_modules` (9 481 fayl, eng kattasi 25 MB) va 3 ta `.pyc`. Root `package.json` bo'lmagani uchun `bench build` frontendni yig'maydi.
- **Takrorlash:** `git ls-files | wc -l` → 9 625; `git status --short | grep '^??'`.
- **Fayllar:** repo ildizi, `.gitignore`.
- **Yechim:** 13-bo'limdagi buyruqlar.

### A-02 · P1 · Shaxsiy vazifaning kichik vazifasi hammaga ochiq bo'lib qoladi
- **Sahifa:** vazifa paneli → "Kichik vazifalar".
- **Kutilgan:** shaxsiy vazifaning kichik vazifasi ham shaxsiy.
- **Haqiqiy:** FT-00007 (dev.a ning shaxsiy vazifasi) ichida yaratilgan FT-00014 `Standard` bo'lib saqlandi. dev.b uni ochdi (200) va ota vazifa nomini ko'rdi. FT-00014 Kiruvchi'da ham chiqdi.
- **Takrorlash:** dev.a shaxsiy vazifa yaratadi → kichik vazifa qo'shadi → dev.b `/flowtask/task/<kichik>` ni ochadi.
- **Fayllar:** `flowtask/api/tasks.py` (create_task, subtask), `flowtask_task.py` (validate).
- **Yechim:** ota vazifa `Private` bo'lsa, kichik vazifa ham `Private` bo'lsin va egasi bir xil bo'lsin. Buni serverda majburlash kerak.

### A-03 · P1 · Ichki eslatma matni ochiq izoh oynasiga qaytib chiqadi
- **Sahifa:** vazifa paneli → izoh yozish.
- **Kutilgan:** izoh va ichki eslatma qoralamalari alohida saqlanadi.
- **Haqiqiy:** izoh oynasiga "MAXFIY…" yozilib, "Ichki"ga o'tkazilib yuborildi. Sahifa yangilangach, shu matn **ochiq** izoh oynasida turibdi. Keyingi "Yuborish" bosilsa, ichki matn xodimga ketadi.
- **Takrorlash:** izoh yozing → "Ichki"ni tanlang → yuboring → sahifani yangilang.
- **Fayllar:** `frontend/src/components/task/Composer.vue` (qoralama kaliti).
- **Yechim:** qoralama kalitiga `internal` belgisini qo'shish. Yuborilgandan keyin ikkala qoralamani ham tozalash.

### A-04 · P1 · 24 soatdan ortiq ishlagan taymer to'xtamaydi va foydalanuvchini qulflaydi
- **Sahifa:** taymer (header chipi, vazifa paneli).
- **Kutilgan:** taymer har doim to'xtatilishi mumkin, haddan uzun bo'lsa chegaralanadi.
- **Haqiqiy:** dev.b taymerining boshlanish vaqti 25 soat oldinga surildi. `stop_timer` → 417 ValidationError, `start_timer` (boshqa vazifa) → 417. Taymer abadiy ishlab turadi, foydalanuvchi vaqt yoza olmaydi.
- **Takrorlash:** taymerni yoqib, ertasi kungacha qoldiring (yoki `started_at` ni 25 soat oldinga suring) → to'xtating.
- **Fayllar:** `flowtask/api/time.py` (`_stop`, 1440 daqiqa chegarasi), `flowtask_time_entry.py` (validate).
- **Yechim:** to'xtatishda daqiqani 1440 bilan chegaralash yoki yozuvni kunlarga bo'lish. Hech qachon to'xtatishni rad etmaslik.

### A-05 · P1 · Xodim WEBP, ZIP, HEIC yuklay olmaydi, fayl jimgina yo'qoladi
- **Sahifa:** xodim "Yangi so'rov", vazifa fayllari, izoh.
- **Kutilgan:** skrinshot va telefon rasmlari (WEBP, HEIC), arxivlar yuklanadi yoki aniq rad etiladi.
- **Haqiqiy:** faqat FlowTask Requester rolidagi foydalanuvchi "Website User" bo'ladi (rolda Desk ruxsati yo'q). Frappe `handler.py:218-221` bunday foydalanuvchiga faqat JPG, PNG, GIF, PDF, TXT, CSV va MS hujjatlarini ruxsat beradi. sxema.webp va arxiv.zip rad etildi. So'rov baribir yaratildi, fayllar yo'qoldi.
- **Takrorlash:** emp.a sifatida "Yangi so'rov"ga .webp biriktirib yuboring.
- **Fayllar:** `flowtask/install.py` (rol `desk_access`), `frontend/src/lib/api.ts` (upload), `usePendingFiles.ts`.
- **Yechim:** FlowTask'ning o'z yuklash endpointi. U vazifaga ruxsatni tekshiradi, kengaytmalarning oq ro'yxati bilan ishlaydi va `frappe.handler.upload_file` cheklovisiz saqlaydi. Yoki ruxsat etilgan turlarni oldindan ko'rsatib, rad etilgan faylni oynada qoldirish.

### A-06 · P1 · Yuklash yiqilsa so'rov yaratiladi, lekin fayl yo'qoladi va qayta urinish yo'q
- **Sahifa:** "Yangi so'rov", "Yangi vazifa".
- **Kutilgan:** yiqilgan fayl oynada qoladi, "Qayta urinish" tugmasi chiqadi.
- **Haqiqiy:** yuklash ataylab yiqitildi: vazifa yaratildi, oyna yopildi, fayl yo'qoldi, toastda server matni chiqdi. "Yetim" File yozuvi qolmadi (43 → 43).
- **Fayllar:** `frontend/src/lib/usePendingFiles.ts:57-60`, `RequestForm.vue`, `QuickCreate.vue`.
- **Yechim:** vazifa yaratilgach, yiqilgan fayllarni yangi vazifa paneliga "yuklanmadi — qayta urinish" holatida o'tkazish.

### A-07 · P1 · Har bir System Manager avtomatik FlowTask rahbari
- **Sahifa:** butun ilova, ruxsatlar.
- **Kutilgan:** FlowTask'ga faqat FlowTask rollari kirish beradi (eng kam imtiyoz).
- **Haqiqiy (kod):** `permissions.py:36-38` System Manager'ga "manager" darajasini beradi. Natijada u:
  - hamma bo'limdagi xodim so'rovlarini va ichki eslatmalarni ko'radi;
  - hammaning vaqt yozuvlarini va hisobotlarni ko'radi;
  - sozlamalarni o'zgartira oladi;
  - har bir vazifa hodisasini realtime'da oladi;
  - tayinlash ro'yxatida chiqadi.
- **Takrorlash:** FlowTask roli yo'q System Manager bilan `/flowtask` ni oching.
- **Fayllar:** `flowtask/permissions.py`, `flowtask/notify.py:205-208`, `flowtask/api/workspace.py:173-185`.
- **Yechim:** 8-bo'limdagi eng kam imtiyoz jadvali.

### A-08 · P1 · Tez ketma-ket o'zgarishda yolg'on ziddiyat va o'zgarish yo'qolishi
- **Sahifa:** vazifa paneli (nazorat ro'yxati, maydonlar).
- **Kutilgan:** bir foydalanuvchining ketma-ket bosishlari saqlanadi.
- **Haqiqiy:** 300 ms tarmoq kechikishida ikki belgi tez bosildi. Ikkinchisi 417 qaytardi, "Bu vazifani boshqa kimdir o'zgartirdi" chiqdi va o'zgarish orqaga qaytdi. Lokal tezlikda takrorlanmadi, lekin real tarmoqda (Wi-Fi, mobil) bo'ladi.
- **Fayllar:** `frontend/src/stores/tasks.ts` (optimistik yangilash), `flowtask/api/tasks.py` (`modified` tekshiruvi).
- **Yechim:** bitta vazifaga so'rovlarni navbat bilan yuborish va har javobdan keyingi `modified` ni keyingi so'rovga qo'yish.

### A-09 · P1 · Xodim REST API orqali himoyalangan maydonni o'zgartiradi
- **Sahifa:** API (`/api/resource/FlowTask Task`).
- **Kutilgan:** xodim faqat o'z so'rovining sarlavha va tavsifini o'zgartiradi.
- **Haqiqiy:** emp.a `PUT /api/resource/FlowTask%20Task/FT-00013` bilan `department="HACK"` yozdi (200). Shu qiymat rahbar hisobotida ko'rindi. `priority` va `estimated_minutes` o'zgarmadi, `owner` ni o'zgartirish rad etildi.
- **Fayllar:** `flowtask_task.py` (validate), `flowtask/api/tasks.py` (update_task allow-list).
- **Yechim:** allow-list'ni controller'ning `validate` ichiga ko'chirish: xodim hujjatni qayerdan saqlasa ham, faqat ruxsatli maydonlar o'zgarsin.

### A-10 · P2 · Mas'ul xodim so'rovini "Shaxsiy" qilib, rahbardan yashira oladi
- **Kutilgan:** xodim so'rovi doim rahbarga ko'rinadi.
- **Haqiqiy:** dev.a FT-00004 ga `visibility=Private` qo'ydi (200). Rahbar endi 403 oladi, xodim hali ko'radi. Audit oxirida qaytarildi.
- **Fayllar:** `flowtask_task.py`, `flowtask/api/tasks.py`.
- **Yechim:** `requested_by` bor vazifani Private qilishni taqiqlash.

### A-11 · P2 · Dasturchi boshqalarning faylini iz qoldirmay o'chira oladi
- **Haqiqiy:** dev.b emp.a ning "haqiqiy 12MB.pdf" faylini FT-00013 dan o'chirdi (200). Vazifa tarixida (FlowTask faolligi) yozuv yo'q. Faqat Frappe'ning ichki Comment jadvalida "Attachment Removed" qoladi, uni ilovada hech kim ko'rmaydi.
- **Fayllar:** `flowtask/api/tasks.py` (remove_attachment).
- **Yechim:** faqat yuklagan odam va rahbar o'chira olsin. O'chirish faollikka yozilsin.

### A-12 · P2 · Arxivlangan vazifalar filtrsiz ro'yxatlarda chiqadi
- **Haqiqiy:** FT-00011 arxivlandi. U "Barcha vazifalar"da filtrsiz ko'rindi, istalgan filtr qo'yilganda yo'qoldi. Shaxsiy, loyiha va so'rovlar ro'yxatida ham shunday (F-15).
- **Fayllar:** `flowtask/api/tasks.py` (list_tasks, standart filtr).
- **Yechim:** `archived=0` ni har doim qo'llash, faqat "Arxiv" filtrida olib tashlash.

### A-13 · P2 · Foydalanuvchiga xom texnik xatolar chiqadi
- **Haqiqiy:** buzuq PDF yuklanganda server 500 `PdfStreamError` qaytardi, toastda xom matn chiqdi. `bulk_update` ham `str(e)` ni qaytaradi.
- **Fayllar:** `frontend/src/lib/api.ts`, `flowtask/api/tasks.py:575`.
- **Yechim:** serverda tushunarli xabarga aylantirish ("Fayl buzilgan, boshqasini tanlang"), xom matnni faqat logga yozish.

### A-14 · P2 · Kiruvchidan muddat va loyihani qo'yib bo'lmaydi
- **Haqiqiy:** AUDIT-7 qatoridagi tugmalar: Tanlash, Holat, O'zimga olish, Qabul qilish, Boshqa amallar, Muhimlik, Mas'ul. Muddat va loyiha yo'q. Hujjatlar (CHANGELOG, QOLLANMA) "Qabul qilishda muddat va loyiha qo'yiladi" deydi.
- **Fayllar:** `DuePicker.vue:31`, `ProjectPicker.vue:30`, `TaskRow.vue:107-108`, `InboxActions.vue`.
- **Yechim:** bo'sh qiymatda ham tugma ko'rsatish (`show-empty`). Kiruvchi'ning standart ustunlariga muddat va loyihani qo'shish.

### A-15 · P2 · Kelajak sanali vaqt yozuvi qabul qilinadi
- **Haqiqiy:** `add_entry(minutes=10, date=2030-01-01)` → 200.
- **Fayllar:** `flowtask/api/time.py:74`.
- **Yechim:** bugundan keyingi sanani rad etish.

### A-16 · P2 · Ilovada "Chiqish" yo'q
- **Haqiqiy:** avatar va ism faqat Sozlamalarga olib boradi. Xodimda Desk yo'q, demak umumiy kompyuterda (ombor, sex) hisobdan chiqa olmaydi.
- **Fayllar:** `Sidebar.vue`, `MobileNav.vue`.
- **Yechim:** profil menyusiga "Chiqish" (`/api/method/logout`, keyin `/login`).

### A-17 · P2 · Telefonda boshqaruvlar juda kichik
- **Haqiqiy:** 360 px da 32 px dan kichik boshqaruvlar: Kiruvchi 23 ta, vazifa paneli 43 ta, doska 18 ta.
- **Yechim:** telefonda kamida 40–44 px bosish maydoni (F-20).

### A-18 · P2 · Matn kontrasti past
- **Haqiqiy:** `--text-3: #a1a1aa` (ID, hisoblagich, vaqt) oq fonda ≈2.6:1.
- **Yechim:** `#71717a` ga yaqin rang (≈4.8:1).

### A-19 · P3 · "Umumiy vazifa" belgisi checkbox'ga o'xshaydi
- **Haqiqiy:** ro'yxatda holat doirasi va tur belgisi (bo'sh doira) yonma-yon turadi. Xodim ikkita belgilash katagi deb o'ylaydi (skrinshot `tour-emp.a-360-_requests.png`).
- **Yechim:** "Umumiy vazifa" uchun boshqa belgi yoki standart turda belgini ko'rsatmaslik.

### A-20 · P3 · Bekor qilishda sabab majburiy emas
- **Haqiqiy:** FT-00017: In Review → Cancelled, sababsiz, 200.
- **Yechim:** serverda Cancelled uchun sabab talab qilish (B-17).

### A-21 · P3 · Ortiqcha so'rovlar
- **Haqiqiy:** har sahifada boshlang'ich 6 ta alohida so'rov ketadi (counts, saved_views, unread_count, list_projects, get_timer va ro'yxat). Doskada 7 ta `list_tasks`.
- **Yechim:** bitta `bootstrap` so'rovi; doska uchun bitta guruhlangan so'rov.

---

## 7. Tekshirilmagan funksiyalar (⚪)

Bular kodda bor, lekin bu auditda ishlatib ko'rilmadi:

- **Email bildirishnomalari:** mail capture muhiti yo'q, `mute_emails=1`. "Tashqi yetkazish bilan sinalgan" emas.
- **Muddat eslatmalari va muddati o'tganlik joblari:** `pause_scheduler=1`. Joblar kodda bor, worker ishlaydi, lekin ishga tushirib ko'rilmadi.
- **Toza saytga o'rnatish:** MariaDB root paroli yo'q, shuning uchun yangi sayt yaratilmadi (14-bo'lim).
- **Qayta migrate:** butun lokal saytga ta'sir qilgani uchun ishga tushirilmadi.
- **Faylni haqiqiy sudrab tashlash, Cmd+V (macOS), telefonda fayl tanlash.**
- **Ro'yxat:** ustunlarni sozlash, guruhlash va saralash variantlari, saqlangan ko'rinish yaratish, ommaviy amallarni bajarish (panel ochildi, amallar bosilmadi).
- **Sozlamalar:** jamoalar, vazifa turlari, bildirishnoma sozlamalari; mention.
- **Rejalashtirilgan, Muddati o'tgan sahifalari** (ma'lumot bilan).
- **Uzun sarlavha va 10 000 vazifani UI'da ko'zdan kechirish.**
- **Tizim mavzusi (System) va tablar orasida taymer.**

---

## 8. Ruxsat va maxfiylik

**Tasdiqlangan (✅):**
- **Boshqa xodimning so'rovi:** emp.b emp.a so'rovini hech qayerda ko'rmaydi: `get_task`, timeline, fayllar → 403; ro'yxat, qidiruv (matn va ID bo'yicha), `frappe.client.get_list`, `/api/resource` → bo'sh; to'g'ridan-to'g'ri URL → "Vazifa topilmadi".
- **Ichki eslatmalar:** emp.a ularni timeline, `get_task`, REST (403), bildirishnomalar, faollik va qidiruvda ko'rmaydi. Ichki eslatmaga biriktirilgan fayl ham yopiq: xodim 403, dasturchi 200.
- **Xodim qila olmaydigan ishlar:** muhimlik, mas'ul, so'rovchi, baho, holat va loyihani o'zgartirish (403); vaqt qo'shish, sozlamalar, ichki izoh, ommaviy o'zgartirish (403). Soxta `requested_by`, mas'ul va muhimlik e'tiborsiz qoldiriladi.
- **Shaxsiy vazifa (FT-00007):** dev.b, mgr va emp.a uchun 403. dev.b qidiruvida va mgr ro'yxatida yo'q.
- **Hisobotlar:** xodimga 403. Rahbar hisobotida shaxsiy vazifa hisobga kirmaydi.
- **Bildirishnomalar:** xodim boshqaning xabarini o'qilgan qila olmaydi. O'zi qilgan ish uchun o'ziga xabar bormaydi. Haqiqiy xodimlarga 0 ta xabar.
- **Rol olib tashlansa:** darhol 403 va "Ruxsat berilmagan" sahifasi. Rol qaytarilsa yana ishlaydi.
- **Bir vaqtda tahrir:** eski `modified` bilan saqlash rad etiladi (417).

**Muammolar:**
- 🔴 A-02: shaxsiy kichik vazifa ochiq.
- 🔴 A-03: ichki eslatma qoralamasi ochiq izoh oynasida.
- 🔴 A-09: REST orqali maydon o'zgartirish.
- 🟡 A-10: so'rovni rahbardan yashirish.
- 🟡 A-11: boshqaning faylini iz qoldirmay o'chirish.
- 🟡 B-05 (statik): realtime `list_update` hodisasi vazifa ID'lari va harakat qilgan odamning email'ini istalgan obunachiga yuborishi mumkin. Ishlatib tasdiqlanmadi.
- 🟡 B-07: jamoa chegarasi yo'q. Kuzatuvchi bo'lgan dasturchi boshqa jamoa vazifasini to'liq tahrirlay oladi.
- 🟡 F-52: xodim kuzatuvchi qo'shishda hamma FlowTask foydalanuvchilarini ko'radi va istalganini qo'shib, unga o'qish huquqini bera oladi.
- 🟡 Rahbar doirasi yo'q: FlowTask Manager hamma bo'limning hamma Standard vazifasini ko'radi.

### System Manager = FlowTask Manager qarori

Bu **kerak emas** va xavfli. Korxona saytlarida System Manager'lar odatda ko'p bo'ladi (buxgalteriya, IT, administratorlar). Hozirgi kod bilan ularning har biri FlowTask'ni ochib quyidagilarni ko'radi:
- hamma xodimlarning so'rovlarini;
- dasturchilarning ichki eslatmalarini;
- hammaning vaqt hisobini va hisobotlarni.

Ular sozlamalarni o'zgartira oladi, har vazifa hodisasini realtime'da oladi va tayinlash ro'yxatida chiqadi. Ya'ni ichki ishlarga aloqasi yo'q odamlarga ochiladi.

**Tavsiya etilgan eng kam imtiyoz:**

| Kim | FlowTask darajasi | Qanday |
|---|---|---|
| FlowTask Requester / Developer / Manager | o'z darajasi | o'zgarmaydi |
| FlowTask roli **yo'q** System Manager | **yo'q**: plitka yo'q, `/flowtask` yopiq, ro'yxatlarda va realtime'da yo'q | `access_level()`, `staff_users()`, `people()` dan `SYSTEM_MANAGER` ni olib tashlash |
| System Manager'ning administrator ishi | faqat Desk orqali sozlash | FlowTask Settings, Team, Task Type DocPerm'lari qoladi; rol berish mumkin |
| To'liq kirish kerak bo'lsa | aniq | FlowTask Manager rolini berish (Has Role'da iz qoladi) yoki Settings'da "System Manager'lar rahbar sifatida ishlaydi" belgisi, standart holatda **o'chiq** |
| Administrator | manager | qoladi; shaxsiy vazifalarni ko'rish masalasini hal qilish (B-25) |

Mavjud foydalanuvchilarning rollari audit davomida o'zgartirilmadi.

---

## 9. UI/UX bo'yicha xulosalar

**Umumiy taassurot:** interfeys sokin va aniq, Linear/Todoist ruhida, umumiy admin shabloniga o'xshamaydi:
- gradient, banner, ichma-ich kartochka yo'q;
- tipografiya izchil (Inter);
- o'lchamlar specdagidek: sidebar 232 px, header 56 px, qator 48 px, drawer 680 px;
- qorong'i mavzu ham tartibli.

Asosiy kamchiliklar: past kontrast, telefonda kichik boshqaruvlar, ikki doira chalkashligi, "Chiqish" yo'qligi.

**Harakatlar soni** (o'lchangan yoki skriptda bosib chiqilgan):

| Ish | Harakat | Izoh |
|---|---|---|
| Xodim so'rovi (faqat sarlavha) | 3: "Yangi so'rov" → sarlavha → Ctrl+Enter | Server 188 ms; 15 soniyadan ancha kam |
| Dasturchi vazifasi | 3: C → sarlavha → Enter | Oyna 15 ms da ochiladi |
| Vazifani o'ziga olish | 1: qatordagi "O'zimga olish" | — |
| Boshqa dasturchiga biriktirish | 2: qatordagi Mas'ul → ism | — |
| Muhimlikni o'zgartirish | 2: qatordagi belgi → daraja | — |
| Vazifani bajarish | 2–3: ochish → holat → Bajarildi | "Bajarildi" tugmasi Kiruvchi va telefonda yo'q |
| Skrinshot biriktirish | 1: Ctrl+V | Xodimda WEBP ishlamaydi (A-05) |
| Izohga javob | 3: ochish → yozish → Ctrl+Enter | — |
| Kiruvchida muddat qo'yish | 3+: vazifani ochish shart | A-14 |

**Oddiy xodim o'qitishsiz ishlata oladimi?** Ha. Xodim sahifasida bitta katta "Yangi so'rov" tugmasi, uchta yorliq va qidiruv bor, ortiqcha narsa yo'q. Ikkita to'siq bor: ikki doira chalkashligi va "Chiqish" yo'qligi.

**Ekranlar bahosi:**

| Ekran | Baho | Sabab |
|---|---|---|
| Xodim bosh sahifasi | 8/10 | Juda sodda va aniq; ikki doira chalkashligi, kontrast |
| Yangi so'rov oynasi | 7/10 | Tez, skrinshot joylash qulay; WEBP/HEIC rad etiladi, yiqilgan fayl yo'qoladi, yuklash ko'rsatkichi yo'q |
| Dasturchi Kiruvchi | 7/10 | Zich, qatorda tezkor amallar; muddat va loyiha yo'q, "Bajarildi" yo'q |
| Vazifa paneli (drawer) | 8/10 | Hammasi bitta joyda, Esc yopadi; ichki qoralama xatosi, "Boshqa amallar" header'da yo'q |
| Barcha vazifalar / ro'yxat | 7/10 | Filtr, saralash, ustunlar bor; arxiv aralashadi, ommaviy "tozalash" ishlamaydi |
| Kanban doska | 8/10 | Sudrash, tartib, jonli yangilanish ishlaydi; hisoblagich yuklanganlar sonini ko'rsatadi |
| Taqvim | 7/10 | Oy/hafta, sudrash, Bekor qilish; telefonda faqat nuqtalar, sudrash faqat sichqoncha bilan |
| Bugun | 8/10 | Aniq bo'limlar, tez qo'shish ishladi |
| Hisobotlar | 8/10 | Raqamlar to'g'ri, grafiklar vazmin; ruscha uzun yorliq siqiladi |
| Sozlamalar | 6/10 | Ochildi, lekin chuqur tekshirilmadi |
| Mobil (360–390 px) | 6/10 | Pastki menyu va + tugmasi yaxshi; kichik boshqaruvlar, ko'p tanlash yo'q |
| Qorong'i mavzu | 8/10 | Ranglar specdagidek, o'qiladi |

---

## 10. Mobil

- **Tekshirilgan kengliklar:** 360, 390, 768, 1280, 1440, 1920 px. Hech qaysida gorizontal siljish yo'q.
- **Telefonda bor:** pastki menyu (Kiruvchi, Vazifalarim, +, Bildirishnomalar, Yana), suzuvchi + tugmasi, to'liq ekranli vazifa paneli, soddalashtirilgan header. Xodim menyusi boshqacha.
- **Muammolar:**
  - kichik boshqaruvlar: 360 px da Kiruvchi 23, panel 43, doska 18 ta < 32 px;
  - ko'p tanlash, "Bajarildi" va "Saqlangan ko'rinish" telefonda yo'q;
  - doskada "Ko'chirish" faqat kursor bilan;
  - taqvimda vazifalar faqat nuqta, sudrash sichqoncha bilan;
  - to'liq sahifali vazifada "Orqaga" tugmasi yo'q;
  - 13–14 px input'lar iOS Safari'da kattalashtirishga sabab bo'lishi mumkin (haqiqiy qurilmada tekshirilmadi).

---

## 11. Ma'lumotlar bazasi

- **Model:** FlowTask Task asosiy jadval. Qo'shimcha jadvallar: izoh, ichki eslatma, faollik, vaqt yozuvi, checklist, kuzatuvchi, loyiha, jamoa, tur, saqlangan ko'rinish, sozlamalar. Fayllar va bildirishnomalar Frappe'niki.
- **10 000 vazifada barcha ro'yxatlar 60 ms dan tez** ([BENCH]).
- **Indeks yo'q** (permission shartlarida va saralashda ishlatiladi):
  - `owner` — permission doirasi, shaxsiy ko'rinish;
  - `completed_on` — Bugun bajarilgan, hisobotlar;
  - `visibility` — har permission sharti;
  - Follower · `user`, Project Member · `user`, Activity · `owner`;
  - `due_sort`, `priority_rank`, `rank` — saralash (10k da sezilmaydi).

  Matn qidiruvi `LIKE '%q%'`, ya'ni indeks ishlatmaydi. Kattaroq hajmda FULLTEXT kerak bo'ladi.
- **N+1 so'rovlar:** `list_projects` har loyiha uchun alohida a'zolar so'rovini yuboradi; `bulk_update` har vazifani alohida oladi (200 tagacha).
- **Yaxlitlik:**
  - eski `modified` bilan saqlash rad etiladi;
  - `bulk_update`, `reorder_day` va `set_tags` "oxirgi yozgan yutadi" tartibida ishlaydi;
  - `move_task` teng rank'da cheksiz rekursiyaga tushishi mumkin (B-11, statik; ishga tushirilmadi, chunki serverni to'xtatishi mumkin);
  - `activity_feed` ning `start` parametri cheklanmagan (B-12, statik).

---

## 12. Tezlik

**Avvalgi benchmark nimani o'lchagan edi:** `flowtask/tests/benchmark.py` jarayon ichida ishlaydi:
- 10 000 vazifa va 100 foydalanuvchi bitta transactionda yaratiladi, keyin rollback;
- har chaqiruvning 5 ta o'lchovidan median olinadi.

HTTP yo'q, parallellik yo'q, p95 yo'q, so'rovlar soni yo'q. **"100 foydalanuvchi" bu 100 ta foydalanuvchi yozuvi, 100 ta bir vaqtdagi foydalanuvchi emas.**

**Bu audit qo'shgan o'lchovlar:**

**[BENCH]** — 10 017 vazifa, 100 foydalanuvchi yozuvi, har chaqiruv 30 marta, jarayon ichida, millisekundda:

| Chaqiruv | Rol | p50 | p95 | max | SQL so'rovlar |
|---|---|---|---|---|---|
| Barcha vazifalar, 1-sahifa | dasturchi | 8 | 10 | 12 | 8 |
| Barcha vazifalar, 20-sahifa | dasturchi | 10 | 13 | 16 | 8 |
| Vazifalarim | dasturchi | 10 | 13 | 14 | 8 |
| Kiruvchi | dasturchi | 9 | 12 | 14 | 8 |
| Muddati o'tgan | dasturchi | 15 | 20 | 23 | 8 |
| Ro'yxat qidiruvi | dasturchi | 10 | 13 | 14 | 11 |
| Hisoblagichlar | dasturchi | 18 | 24 | 26 | 14 |
| Taqvim (oy) | dasturchi | 37 | 48 | 57 | 8 |
| Vazifa tafsiloti | dasturchi | 3 | 6 | 7 | 8 |
| Hisobot (oy) | dasturchi | 40 | 49 | 57 | 11 |
| Taqvim (oy) | rahbar | 36 | 45 | 49 | 8 |
| Hisobot (oy) | rahbar | 38 | 45 | 55 | 9 |
| Barcha vazifalar, 20-sahifa | xodim | 15 | 16 | 21 | 2 |
| Ro'yxat qidiruvi | xodim | 19 | 21 | 23 | 9 |

Xatolar: 0. Xodimga yopiq chaqiruvlar "denied" bo'ldi, bu kutilgan natija.

**[HTTP]** — dev server (`bench serve`, werkzeug, bitta jarayon), 5 ta haqiqiy sessiya, 4 xil endpoint, har ishchi 20 so'rov, millisekundda:

| Parallel | So'rovlar | Xato | p50 | p95 | max | so'rov/s |
|---|---|---|---|---|---|---|
| 1 | 20 | 0 | 23 | 35 | 35 | 45 |
| 5 | 100 | 0 | 89 | 118 | 149 | 56 |
| 10 | 200 | 0 | 171 | 229 | 289 | 57 |
| 20 | 400 | 0 | 341 | 476 | 610 | 56 |

Dev server taxminan 56 so'rov/s da to'yinadi, chunki so'rovlarni ketma-ket bajaradi. Bu production (gunicorn, bir nechta worker) natijasi **emas**. Production'da yuklama testi qilinmadi.

**[PERF]** — brauzer, lokal, sekinlashtirishsiz:
- birinchi ochilish: 488 KB yuklanadi, FCP 220 ms;
- keyingi ochilishlar: 8–30 KB, FCP 108–224 ms;
- vazifa paneli ochilishi: 37 ms; "Yangi vazifa" oynasi: 15 ms;
- bundle: 20 ta JS bo'lak, jami 512 KB (gzip 160 KB);
- har sahifada boshlang'ich 6 ta alohida API so'rov; doskada 7 ta.

**Xulosa:** backend 10 000 vazifada tez. Frontend yengil. Bir vaqtda 100 foydalanuvchi production serverda sinalmagan, shuning uchun bu ⚪.

---

## 13. Git repozitoriy

**Holat (`main`, 75c7ef9 "all"):**
- staged: 0 ta fayl;
- staged bo'lmagan, kuzatiladigan: 23 ta fayl (+9 753 / −183);
- kuzatilmagan (untracked):
  - `.gitignore`, `ARCHITECTURE.md`, `CHANGELOG.md`, `DEPLOYMENT.md`, `DEVELOPMENT.md`, `INSTALLATION.md`, `PERMISSIONS.md`, `QOLLANMA.md`, root `package.json`;
  - `flowtask/locale/`, `flowtask/tests/`;
  - `frontend/scripts/missing-translations.mjs`, `frontend/src/App.vue`, `main.ts`, `router.ts`, `views/`, `__tests__/`;
  - `components/layout/` dan 7 ta fayl, `components/task/` dan 2 ta, `components/ui/BarList.vue`;
  - `lib/activity.ts`, `lib/columns.ts`, `lib/usePendingFiles.ts`;
  - shu hisobot.

**Kuzatuvdan olib tashlanishi kerak** (fayllar diskda qoladi):
- `frontend/node_modules/` — 9 481 fayl, eng kattasi 25 MB (rolldown binary);
- `flowtask/__pycache__/*.pyc`, `flowtask/api/__pycache__/*.pyc` — 3 ta.

**`.gitignore`** to'g'ri: `node_modules`, `*.pyc`, `__pycache__`, `*.egg-info`, `flowtask/public/frontend` (build natijasi), `flowtask/www/flowtask.html` (build natijasi). `flowtask/public/node_modules` — bench yaratgan symlink, u ham e'tiborsiz qoldiriladi.

**Topilmadi:** maxfiy kalit, parol, token, `.env`, baza zaxirasi, log, skrinshot. Boshqa ilovalarga tegilmagan: frappe va hrms toza. erpnext'dagi `islands/yarn.lock` 2026-11-27 da o'zgargan, FlowTask'dan oldin. artglass'dagi o'zgarishlar boshqa ishga tegishli.

**Xavfsiz tozalash buyruqlari** (siz ishga tushirasiz; tarix qayta yozilmaydi, `node_modules` diskda qoladi):

```
cd ~/frappe-bench/apps/flowtask
git rm -r -q --cached frontend/node_modules
git rm -q --cached flowtask/__pycache__/*.pyc flowtask/api/__pycache__/*.pyc
git add -A
git status --short | grep -E "node_modules|\.pyc|public/frontend|www/flowtask.html"   # bo'sh chiqishi kerak
git status --short | wc -l
git commit -m "FlowTask: track frontend sources, locale, tests and docs; untrack node_modules and pyc"
```

Push'ni P1 tuzatishlardan keyin qilish tavsiya etiladi. Eski commitlarda `node_modules` tarixda qoladi: repo hajmi katta bo'lib qoladi, lekin xavfsizlikka ta'sir qilmaydi. Tarixni tozalash (`git filter-repo`) faqat siz xohlasangiz, alohida qaror.

---

## 14. O'rnatish

- **Toza saytga o'rnatish ⚪ UNVERIFIED:** yangi sayt yaratish uchun MariaDB root paroli kerak, u bu muhitda yo'q. Mavjud lokal saytdan ilova o'chirilmadi.
- **Repodan o'rnatish 🔴:** A-01 tufayli hozir ishlamaydi.
- **Lokal papkadan:** `yarn build` ishladi (2 417 modul, 763 ms). Statik fayllar `/assets/flowtask/frontend/` dan yuklanadi. Marshrutlar, login va birinchi vazifa yaratish ishladi.
- **Statik kamchiliklar (B-20):** uninstall paytida rollar va maxsus maydonlar tozalanishi, `after_migrate`'ning takroriy ishlashi to'liq tekshirilmagan.

Toza saytda tekshirish uchun buyruqlar (A-01 tuzatilgandan keyin; root parolni siz kiritasiz):

```
cd ~/frappe-bench
bench get-app https://github.com/sar552/flowtask.git --branch main   # yoki lokal papkadan nusxa
bench new-site flowtask.test --admin-password <parol> --mariadb-root-password <root-parol>
bench --site flowtask.test install-app flowtask
bench --site flowtask.test migrate
bench --site flowtask.test migrate        # ikkinchi marta: xatosiz o'tishi kerak
bench build --app flowtask
bench --site flowtask.test list-apps
# brauzerda: http://flowtask.test:8000/flowtask → kirish → birinchi so'rov
```

**Audit ma'lumotlarini tozalash:**
- o'chirildi: 5 ta test foydalanuvchi, FT-00003 … FT-00017 vazifalari, FTP-0001 loyihasi va ularning izohlari, eslatmalari, fayllari, faolligi, vaqt yozuvlari, bildirishnomalari, sozlamalari va sessiyalari;
- FT- seriyasi 2 ga qaytarildi;
- FT-00001, FT-00002 va ularning vaqt yozuvlari qoldi.

Natijaviy solishtiruv 16-bo'limda.

---

## 15. Skrinshotlar

Hammasi lokal: lokal skrinshot papkasi (repoda emas). Ulardagi ma'lumot faqat audit test ma'lumotlari.

| Fayl | Nima |
|---|---|
| `e2e-01-emp-home.png`, `tour-emp.a-360-_requests.png` | Xodim bosh sahifasi (kompyuter, telefon) |
| `e2e-06-emp-form-filled.png`, `e2e-07-emp-submitted.png` | Xodim so'rovi: skrinshot, PDF, Excel |
| `e2e-08-dev-inbox.png`, `tour-dev.a-768-_inbox.png` | Dasturchi Kiruvchi |
| `e2e-11-dev-drawer-files.png` | Vazifa paneli va fayllar |
| `e2e-15-emp-waiting.png` | Xodimga "javobingiz kutilmoqda" banneri |
| `e2e-20-dev-timer.png`, `e2e2-dev-checklist-time.png` | Taymer, nazorat ro'yxati, vaqt |
| `e2e-27-emp-done.png`, `e2e-31-emp-confirmed.png` | Bajarildi va tasdiqlandi |
| `e2e-32-mgr-reports.png`, `e2e-32-mgr-task-history.png` | Rahbar hisobotlari va tarix |
| `perm-empb-direct-url.png`, `perm-empb-no-role.png` | Ruxsatsiz kirish: "topilmadi", "Ruxsat berilmagan" |
| `att-emp-files-after-refresh.png` | Fayllar refresh'dan keyin |
| `board-dev.png`, `tour-dev.a-360-_tasks_layout_board.png` | Kanban (kompyuter, telefon) |
| `calendar-month.png`, `calendar-week.png`, `calendar-after-drag.png` | Taqvim |
| `tour-dev.a-360-_inbox.png`, `tour-dev.a-360-_inbox_task_FT_00003.png`, `tour-dev.a-360-_calendar.png` | Mobil |
| `tour-dev.a-dark-_inbox_task_FT_00003.png`, `tour-dev.a-dark-_tasks_layout_board.png` | Qorong'i mavzu |
| `tour-dev.a-en-_inbox.png`, `tour-dev.a-ru-_reports.png` | Inglizcha, ruscha |
| `tour-dev.a-1440-_today.png`, `tour-dev.a-1440-_settings.png`, `project-page.png` | Bugun, Sozlamalar, loyiha sahifasi |

---

## 16. Test natijalari

| To'plam | Soni | O'tdi | Yiqildi | O'tkazib yuborildi | Izoh |
|---|---|---|---|---|---|
| Backend (`flowtask/tests/run.py`) | 22 | 22 | 0 | 0 | 1.26 s, commit taqiqlangan, rollback |
| Frontend (vitest) | 22 | 22 | 0 | 0 | — |
| TypeScript (vue-tsc) | 1 | 1 | 0 | 0 | xatosiz |
| i18n:check | 2 | 2 | 0 | 0 | uz 473/473, ru 473/473 |
| Production build | 1 | 1 | 0 | 0 | 2 417 modul |
| Brauzer: biznes jarayoni [E2E] | 42 | 31 | 4 | 7 INFO | 4 FAIL — skript xatosi (noto'g'ri selektor, masalan "45" baho maydoniga yozildi); qadamlar [E2E2] da qayta o'tdi. Yakun: 32/32 qadam o'tdi |
| Brauzer: qayta tekshirish [E2E2] | 14 | 6 | 2 | 6 INFO | 2 FAIL — skriptdagi SyntaxError va noto'g'ri kutilgan qiymat; bazada natija to'g'ri (Manual 45, actual 45) |
| Brauzer/API: ruxsatlar [PERM] | 59 | 51 | 3 | 5 INFO | 3 FAIL — skript xatolari (qidiruv parametri `q`, reload'dan keyin yordamchi yo'qolgani); oddiy GET bilan qayta tekshirildi, hammasi o'tdi |
| Brauzer: fayllar [ATT] | 24 | 5 | 8 | 11 INFO | 6 FAIL — ilova xatolari (A-02, A-03, A-05 ×2, A-12, A-13); 2 tasi lokal tezlikda aniqlanmadi, 300 ms kechikish bilan qayta sinalib A-08 tasdiqlandi |
| Brauzer: doska/taqvim [BOARD] | 18 | 6 | 6 | 6 INFO | 6 FAIL — 1-urinishda skript xatosi (`scrollIntoView` doskani surib yuborgan, drag boshlanmagan); tuzatilgan skriptda sudrash, jonli yangilanish, reload, Shift+←, taqvim sudrash o'tdi |
| Brauzer: sahifalar [TOUR] | 114 | — | 0 | 114 o'lchov | Gorizontal siljish 0, xom matn 0, konsol xatosi 0, tarjima qoldig'i 0; tegish nishonlari va ruscha siqilgan yorliq qayd etildi |
| Brauzer/API: boshqalar [MISC] | 29 | 1 | 2 | 26 INFO | 2 FAIL — skript xatolari, tuzatilib qayta ishga tushirildi; INFO qiymatlari qo'lda baholandi: A-04, A-09, A-10, A-11, A-14, A-15 tasdiqlandi |
| Hisobot aniqligi [RPT] | 10 | 10 | 0 | 0 | — |

**Mavjud testlar haqiqiy xatti-harakatni tekshiradimi?**
- Backend testlarining 20 tasi master promptdagi 20 holatga mos va natijani tekshiradi: holat, ruxsat, bildirishnoma qabul qiluvchilari.
- Ayrimlari faqat `frappe.has_permission` ni tekshiradi, haqiqiy fayl yuklab olishni emas. Taymer testi "refresh"ni server API orqali taqlid qiladi.
- Bu auditda brauzer orqali qayta tasdiqlandi.

**Muhim yo'llar, test yo'q:**
- System Manager doirasi;
- 24 soatlik taymer;
- shaxsiy kichik vazifa;
- REST bilan maydon o'zgartirish;
- WEBP/ZIP xodim yuklashi;
- yiqilgan yuklash;
- `bulk_update` / `set_tags` / `reorder_day` ziddiyati;
- eslatma joblari;
- `move_task` teng rank;
- mobil.

**Regressiya testlari:** bu auditda qo'shilmadi. Topshiriq "avval audit, tuzatish keyin" deydi. Har P1 uchun test tuzatish bosqichida, tuzatishdan oldin yoziladi (yiqiladigan test → tuzatish).

**Baza holati, audit oldidan va keyin:** 14-bo'limdagi tozalashdan keyingi solishtiruv:

| Jadval | Audit oldidan | Tozalashdan oldin | Tozalashdan keyin |
|---|---|---|---|
| FlowTask Task | 2 | 17 | 2 |
| FlowTask Comment | 3 | 7 | 3 |
| FlowTask Project | 0 | 1 | 0 |
| FlowTask Activity | 6 | 52 | 6 |
| FlowTask Time Entry | 3 | 10 | 3 |
| FlowTask Internal Note | 0 | 4 | 0 |
| FlowTask Checklist Item | 0 | 3 | 0 |
| FlowTask User Preferences | 1 | 4 | 1 |
| File | 31 | 47 | 31 |
| Notification Log | 18 | 46 | 18 |
| Email Queue | 3 | 3 | 3 |
| Error Log | 445 | 445 | 445 |
| Activity Log | 397 | 467 | 399 ¹ |
| User | 124 | 129 | 124 |
| Has Role | 1266 | 1271 | 1266 |
| Version | 1216 | 1220 | 1216 |
| Sessions | 21 | 89 | 21 |
| Comment | 1024 | 1047 | 1024 ² |
| series | {"FT-": 2} | {"FT-": 17, "FTP-": 1} | {"FT-": 2} |
| FlowTask rol egalari | 0 | 5 | 0 |
| FlowTask Settings | o'zgarmagan | o‘zgarmagan | o‘zgarmagan |

¹ Qolgan 2 ta yozuv — Administrator'ning 19:33 dagi kirishi va 19:34 dagi chiqishi (127.0.0.1). Audit vaqtida bo'lgan, lekin kimniki ekani aniq emas, shuning uchun o'chirilmadi.
² Tozalash skriptining o'zi yaratgan 13 ta "Deleted" va "Attachment Removed" izohlari hamda 10 ta Deleted Document yozuvi ham o'chirildi.

Diskda 19:15 dan keyin yaratilgan fayl qolmadi. `@audit.flowtask.invalid` egasi bo'lgan yozuv hech bir jadvalda qolmadi.

---

## 17. Tavsiyalar

1. **Darhol:** A-01 git tozalash; A-02 … A-09 ni har biriga yiqiladigan test bilan tuzatish.
2. **Fayllar:**
   - FlowTask'ning o'z yuklash endpointi, kengaytmalar oq ro'yxati bilan (WEBP, HEIC, ZIP);
   - yiqilgan fayl uchun "Qayta urinish";
   - "Yangi so'rov" oynasida yuklash ko'rsatkichi;
   - izohlarda kichik rasm;
   - to'liq ekranli rasm ko'rgich (Esc, ←/→, zoom, asl faylni yuklab olish).
3. **Kiruvchi:** muddat va loyiha tugmalari; "Qabul qilish" oynasida muhimlik, muddat va loyiha.
4. **Ruxsatlar:**
   - System Manager eng kam imtiyoz;
   - jamoa doirasi;
   - xodim kuzatuvchi qo'shishini cheklash;
   - `requested_by` bor vazifani Private qilishni taqiqlash;
   - fayl o'chirishni cheklash va tarixga yozish.
5. **Mobil:** 40–44 px nishonlar; uzoq bosib tanlash; taqvimda "Sanaga ko'chirish"; to'liq sahifada "Orqaga".
6. **Kontrast va ARIA:** `--text-3` ni qoraytirish; drawer fokusi; `aria-expanded`; avatar ranglari.
7. **Tezlik:** `bootstrap` so'rovi; doska uchun bitta so'rov; `owner`, `completed_on`, Follower.user indekslari; `list_projects` N+1.
8. **Eslatmalar:** muddat o'zgarganda bayroqlarni tozalash; scheduler yoqilgan test saytda sinash; email'ni mail capture bilan sinash.
9. **Hujjatlar:** B ilova, 12 ta qarama-qarshilikni tuzatish; tushirib qoldirilgan funksiyalar ro'yxatini CHANGELOG'ga yozish.
10. **Testlar:** bu auditdagi brauzer skriptlarini (Playwright yoki CDP) repoga test sifatida qo'shish.

---

## 18. Production'ga chiqishni to'sayotganlar

| # | Daraja | Nima | Nega to'sadi |
|---|---|---|---|
| 1 | P0 | A-01 git repo | Serverga o'rnatib bo'lmaydi |
| 2 | P1 | A-02 shaxsiy kichik vazifa | Maxfiylik buziladi |
| 3 | P1 | A-03 ichki eslatma qoralamasi | Ichki matn xodimga ketishi mumkin |
| 4 | P1 | A-07 System Manager = rahbar | Saytdagi ko'p odamga ichki ishlar ochiladi |
| 5 | P1 | A-09 REST orqali maydon | Server himoyasini chetlab o'tadi |
| 6 | P1 | A-04 taymer qulfi | Dasturchi vaqt yoza olmay qoladi |
| 7 | P1 | A-05, A-06 fayllar | Asosiy kundalik ish (skrinshot yuborish) ishonchsiz |
| 8 | P1 | A-08 yolg'on ziddiyat | Real tarmoqda o'zgarishlar yo'qoladi |
| 9 | — | Toza saytga o'rnatish sinalmagan | A-01 dan keyin 14-bo'lim buyruqlari bilan tekshirish |

Prodga o'rnatishdan oldin bularni ham qilish kerak: prod zaxirasi; FlowTask rollarini kimga berishni hal qilish (avval kichik guruh); email va scheduler bilan eslatmalarni sinash.

---

## Yakuniy hukm

| Yo'nalish | Baho / 10 | Holat | Qolgan muammolar |
|---|---|---|---|
| Backend | 7 | 🟡 | A-04, A-09, A-10, A-15; B-11, B-12 (statik) |
| Frontend | 7 | 🟡 | A-03, A-08, A-12; 17 ta ishlamaydigan boshqaruv |
| UI/UX | 7 | 🟡 | Kontrast, ikki doira, "Chiqish" yo'q |
| Xodim tajribasi | 7 | 🟡 | A-05, A-06, A-16; ulashilgan vazifalar ro'yxati yo'q |
| Dasturchi tajribasi | 7 | 🟡 | A-14, ommaviy "tozalash", Shift+X, "/" faqat ayrim sahifada |
| Vazifa boshqaruvi | 7 | 🟡 | Jamoa, boshlanish sanasi, ota vazifa UI'si yo'q; arxiv aralashadi |
| Fayl biriktirish | 5 | 🔴 | A-05, A-06, A-13; izohda oldindan ko'rish yo'q; to'liq ekranli ko'rgich yo'q |
| Bildirishnomalar | 7 | 🟡 | Email va eslatmalar sinalmagan; ikki xabar (statik); eslatma qayta yoqilmaydi (statik) |
| Ruxsatlar | 6 | 🔴 | A-02, A-07, A-09, A-10, A-11; jamoa doirasi |
| Mobil moslashuv | 6 | 🟡 | Kichik nishonlar; ko'p tanlash va touch-drag yo'q |
| Ma'lumotlar bazasi | 8 | 🟡 | Bir nechta indeks yo'q; N+1; ziddiyat tekshiruvisiz yo'llar |
| Tezlik | 8 | 🟡 | Production'da yuklama testi yo'q; ortiqcha boshlang'ich so'rovlar |
| Kod sifati | 7 | 🟡 | Xatolar yutib yuboriladi; `str(e)` foydalanuvchiga chiqadi; testlar qamrovi |
| Hujjatlar | 6 | 🟡 | Repoda yo'q; 12 ta qarama-qarshilik |
| O'rnatish | 3 | 🔴 | A-01; toza sayt sinalmagan |
| Production'ga tayyorlik | 4 | 🔴 | 18-bo'limdagi 8 ta to'siq |

**Yakuniy hukm: 🟡 READY AFTER REQUIRED FIXES**

Asosiy jarayon, ruxsat yadrosi, tezlik va interfeys production darajasiga yaqin. Lekin P0 va 8 ta P1 tuzatilmaguncha deploy qilinmasin. Tuzatishlardan keyin toza saytga o'rnatib, shu auditning ruxsat va fayl qismlari qayta ishga tushirilsin.

---

## A ilova — to'liq talablar matritsasi

Holatlar: ✅ PASS — ishlatib tasdiqlangan; 🟡 PARTIAL — qisman; ❌ MISSING — yo'q; 🔴 BROKEN — buzuq; ⚪ UNVERIFIED — kod bor, ishlatib ko'rilmagan; ⚫ N/A — qo'llanilmaydi.

"kod:" bilan boshlangan dalil statik o'qishdan olingan fayl va qator (`ft/` = `flowtask/`, `api/` = `flowtask/api/`, `dt/` = `flowtask/flowtask/doctype/`, `TT` = task controller, `src/` = `frontend/src/`).

Talab matni asl master promptdan (inglizcha) olingan, baho va izohlar o'zbekcha.


#### 1 Umumiy

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S01-01 | App name FlowTask, Frappe app `flowtask` | ⚪ UNVERIFIED | kod: ft/hooks.py:1-2 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S01-02 | Module name FlowTask | ⚪ UNVERIFIED | kod: ft/modules.txt:1 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S01-03 | Frontend route /flowtask | ✅ PASS | [TOUR] har bir sahifa /flowtask/... manzilida ochildi, 3 rol | — | — |
| S01-04 | Built for Frappe v16 | ✅ PASS | Frappe 16.60.1 da ishlayapti; [BT] 22/22 | — | — |
| S01-05 | Support more developers and teams later | ⚪ UNVERIFIED | kod: ft/permissions.py:60-69,105-123; dt/flowtask_team | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S01-06 | Fast task creation | ✅ PASS | [E2E] faqat sarlavha bilan so'rov Ctrl+Enter, 188 ms | — | — |
| S01-07 | Clear task ownership | ✅ PASS | [E2E] drawerda Mas'ul va So'rovchi ko'rinadi | — | — |
| S01-08 | Transparent progress tracking | ✅ PASS | [E2E] xodim holatni va tarixni ko'radi, banner jonli yangilanadi | — | — |
| S01-09 | Excellent desktop and mobile experience | 🟡 PARTIAL | [TOUR] 360–1920 px da gorizontal siljish yo'q; kod: src/components/layout/MobileNav.vue:31; src/components/task/TaskDrawer.vue:30 | Telefonda 23–77 ta boshqaruv 32 px dan kichik; ko'p tanlash telefonda yo'q | F-20, F-43 ni tuzatish |
| S01-10 | Native Frappe integration | ✅ PASS | [E2E] Notification Log, File, realtime ishlatiladi | — | — |
| S01-11 | No paid third-party services | ⚪ UNVERIFIED | kod: app/frontend/package.json:14-20 (OSS deps only) | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S01-12 | Premium standalone SaaS feel | 🟡 PARTIAL | [TOUR] skrinshotlar; kod: lokal skrinshotlar (repoda emas) | Metadata kontrasti past (2.6:1); "Umumiy vazifa" belgisi bo'sh doira bo'lib, holat doirasi bilan yonma-yon ikkita "checkbox" kabi ko'rinadi | Kontrast va belgi tanlovini tuzatish |

#### 2 Muhit

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S02-01 | Do not modify Frappe core / ERPNext / other apps | ✅ PASS | [GIT] frappe, hrms toza; erpnext/islands/yarn.lock 2026-11-27 da o'zgargan (FlowTask'dan oldin); artglass o'zgarishlari alohida ish | — | — |
| S02-02 | Independently installable and uninstallable | 🔴 BROKEN | [GIT] repoda frontend manbalari, locale, tests, root package.json yo'q; node_modules (9 481 fayl) commit qilingan; kod: ft/hooks.py:23-25; ft/install.py:24-62 | Gitdan o'rnatib bo'lmaydi | A-01 dagi git buyruqlari |
| S02-03 | ERPNext not a mandatory dependency | ⚪ UNVERIFIED | kod: TT:248 (checks Employee DocType exists); app/pyproject.toml dependencies empty | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S02-04 | No deprecated Frappe APIs | ⚪ UNVERIFIED | kod: no deprecation scan possible statically | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S02-05 | Back up site before install/migrate | ⚪ UNVERIFIED | kod: app/README.md:45; app/INSTALLATION.md:21 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S02-06 | Use existing Frappe infrastructure | ⚪ UNVERIFIED | kod: ft/notify.py:124-162; src/lib/api.ts:122 (Frappe File upload) | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |

#### 3 Dizayn falsafasi

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S03-01 | Custom frontend, Desk not the primary UI | ✅ PASS | [TOUR] o'z SPA interfeysi, Desk ishlatilmaydi | — | — |
| S03-02 | Original identity, no copied assets | ✅ PASS | [TOUR] Lucide ikonlari, o'z ranglari, nusxa olingan asset yo'q | — | — |
| S03-03 | Avoid gradients, banners, heavy shadows, nested cards, generic admin look | ✅ PASS | [TOUR] gradient, banner, og'ir soya, ichma-ich kartochka yo'q | — | — |
| S03-04 | No emojis as icons | ✅ PASS | [TOUR] emoji ikon sifatida ishlatilmagan | — | — |
| S03-05 | No placeholder functionality | 🟡 PARTIAL | Frontend review: 17 ta ishlamaydigan boshqaruv (5-bo'lim jadvali); kod: src/components/layout/ShortcutHelp.vue:12; dt/flowtask_project/flowtask_project.json:33; dt/flowtask_user_preferences/flowtask_user_preferences.json:95 | Shift+X, "1–7" maslahatlari, ommaviy "tozalash" variantlari va boshqalar hech narsa qilmaydi | Ishlatish yoki olib tashlash |
| S03-06 | No unnecessary confirmation dialogs | ✅ PASS | [E2E] ortiqcha tasdiqlash oynasi yo'q; bekor qilishda sabab so'raladi | — | — |
| S03-07 | No fake statistics | ✅ PASS | [RPT] hisobot raqamlari mustaqil hisob bilan 10/10 mos | — | — |

#### 4 Texnologiya

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S04-01 | Vue 3 | ✅ PASS | package.json; [FT] build 2417 modul | — | — |
| S04-02 | Composition API | ✅ PASS | src/ <script setup>; [FT] typecheck toza | — | — |
| S04-03 | TypeScript | ✅ PASS | [FT] vue-tsc xatosiz | — | — |
| S04-04 | Frappe UI where compatible | 🟡 PARTIAL | package.json: frappe-ui yo'q; kod: app/ARCHITECTURE.md:122-124 | Ataylab ishlatilmagan (Tailwind 4); spec "where compatible" deydi, sabab hujjatlanmagan | Sababni ARCHITECTURE.md ga yozish |
| S04-05 | Tailwind CSS | ✅ PASS | [FT] build | — | — |
| S04-06 | Vite | ✅ PASS | [FT] vite build 763 ms | — | — |
| S04-07 | Vue Router | ✅ PASS | [TOUR] marshrutlar, Back/Forward drawerni yopadi | — | — |
| S04-08 | Lucide icons | ✅ PASS | [TOUR] Lucide ikonlari | — | — |
| S04-09 | Pinia | ✅ PASS | src/stores; [FT] | — | — |
| S04-10 | Frappe authentication | ✅ PASS | [PERM] 5 test foydalanuvchi Frappe login bilan kirdi | — | — |
| S04-11 | Frappe user management / role permissions | ✅ PASS | [PERM] rol olinganda darhol 403, qaytarilganda ishladi | — | — |
| S04-12 | Frappe file storage | ✅ PASS | [ATT] fayllar File DocType'da, private | — | — |
| S04-13 | Frappe background jobs | ⚪ UNVERIFIED | worker ishlayapti; site'da pause_scheduler=1; kod: ft/hooks.py:45-49; ft/notify.py:141,161 | Eslatma joblari ishga tushirib ko'rilmadi | Scheduler yoqilgan test saytda tekshirish |
| S04-14 | Frappe notifications | ✅ PASS | [E2E] Notification Log yozuvlari faqat ruxsatli foydalanuvchilarga | — | — |
| S04-15 | Frappe real-time events | ✅ PASS | [BOARD] ikkinchi sessiyada doska jonli yangilandi; [E2E] xodim qo'ng'irog'i jonli | — | — |
| S04-16 | Frappe email | ⚪ UNVERIFIED | mute_emails=1; Email Queue 3→3; kod: ft/notify.py:144-162 | Email ishlab chiqarilishi tekshirilmadi (mail capture yo'q) | MailHog kabi ushlagich bilan tekshirish |
| S04-17 | No separate backend/database | ✅ PASS | faqat Frappe backend | — | — |
| S04-18 | Locally bundled assets | ✅ PASS | [PERF] barcha resurslar /assets/flowtask/frontend dan; Inter shrifti bundlega kiritilgan | — | — |
| S04-19 | Refresh and direct navigation for all routes | ✅ PASS | [TOUR] har sahifa to'g'ridan-to'g'ri URL va refresh bilan ochildi; /flowtask/task/FT-00003 ishladi | — | — |
| S04-20 | Frappe app switcher integration | ✅ PASS | frappe.apps.get_apps: dev.a → [erpnext, flowtask], emp.a → [flowtask] | — | — |

#### 5 Dizayn tizimi

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S05-01 | Centralized CSS variables | ✅ PASS | [MISC] :root tokenlari brauzerda o'qildi | — | — |
| S05-02 | Reusable Vue components | ✅ PASS | src/components/ui | — | — |
| S05-03 | Light theme base colors exact | ✅ PASS | [MISC] --bg #fff, --sidebar #f8f9fb, --surface #f4f5f7, --text #18181b, --text-2 #71717a, --border #e4e4e7, --accent #5b5bd6, hover #4f46c7 | — | — |
| S05-04 | Light success/warning/danger/info exact | ✅ PASS | [MISC] success #16a34a, warning #d97706, danger #dc2626, info #2563eb | — | — |
| S05-05 | Dark theme colors exact | 🟡 PARTIAL | [TOUR] qorong'i fon rgb(17,17,19) = #111113; kod: src/styles/main.css:34-43 | Qolgan qorong'i tokenlar brauzerda o'lchanmadi | — |
| S05-06 | Light mode | ✅ PASS | [TOUR] | — | — |
| S05-07 | Dark mode | ✅ PASS | [TOUR] Dark: 5 sahifa | — | — |
| S05-08 | System preference | ⚪ UNVERIFIED | kod: src/stores/session.ts:17,22 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S05-09 | Persist selected theme | ✅ PASS | [TOUR] Dark tanlovi sahifalar orasida saqlandi (server prefs) | — | — |
| S05-10 | Inter/Geist with system fallback | ✅ PASS | [MISC] computed font "Inter Variable", tizim fallback bilan | — | — |
| S05-11 | Type scale 22/16/14/13/12 | ⚪ UNVERIFIED | kod: src/styles/main.css:77-86 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S05-12 | 4px spacing system | ⚪ UNVERIFIED | kod: Tailwind default spacing scale | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S05-13 | Border radius 6-10px | ⚪ UNVERIFIED | kod: src/styles/main.css:26-28 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S05-14 | Sidebar ~232px | ✅ PASS | [MISC] sidebar 232 px | — | — |
| S05-15 | Header ~56px | ✅ PASS | [MISC] header 56 px | — | — |
| S05-16 | Task row 44-52px | ✅ PASS | [MISC] qator 48 px | — | — |
| S05-17 | Icons 16-20px | ⚪ UNVERIFIED | kod: TaskRow.vue:71 (16px) | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S05-18 | Animations 120-180ms | ⚪ UNVERIFIED | kod: src/styles/main.css:29 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S05-19 | Visible focus states | ⚪ UNVERIFIED | kod: src/styles/main.css:113-118 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S05-20 | Accessible color contrast | 🟡 PARTIAL | --text-3 #a1a1aa oq fonda ≈2.6:1; kod: src/styles/main.css:12 (`--text-3` #a1a1aa); TaskRow.vue:72 (`text-faint` IDs) | ID, hisoblagich, metadata WCAG 4.5:1 dan past | Tokenni #71717a ga yaqinlashtirish |
| S05-21 | Keyboard navigation | ✅ PASS | [MISC] C, Ctrl+K, ?, X, Esc; [BOARD] Shift+← karta ko'chirdi | — | — |
| S05-22 | Reduced-motion support | ⚪ UNVERIFIED | kod: src/styles/main.css:177 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S05-23 | Touch-friendly targets | 🟡 PARTIAL | [TOUR] 360 px: Kiruvchi 23, drawer 43 ta boshqaruv 32 px dan kichik; kod: src/components/task/DuePicker.vue:34 (`py-0.5`, about 20px) | Barmoq bilan bosish qiyin | F-20 |

#### 6 Joylashuv

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S06-01 | Collapsible sidebar | ⚪ UNVERIFIED | kod: src/components/layout/Sidebar.vue:31,222 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S06-02 | FlowTask logo | ✅ PASS | [TOUR] | — | — |
| S06-03 | Workspace name | ⚪ UNVERIFIED | —; kod: Sidebar.vue:96 | Ish joyi nomi brauzerda alohida tekshirilmadi | — |
| S06-04 | + New Task primary action | ✅ PASS | [TOUR] | — | — |
| S06-05 | Nav: Inbox | ✅ PASS | [TOUR] | — | — |
| S06-06 | Nav: My Tasks | ✅ PASS | [TOUR] | — | — |
| S06-07 | Nav: Today | ✅ PASS | [TOUR] | — | — |
| S06-08 | Nav: Upcoming | ✅ PASS | [TOUR] | — | — |
| S06-09 | Nav: Overdue | ✅ PASS | [TOUR] | — | — |
| S06-10 | Nav: All Tasks | ✅ PASS | [TOUR] | — | — |
| S06-11 | Nav: Calendar | ✅ PASS | [TOUR] | — | — |
| S06-12 | Nav: Activity | ✅ PASS | [TOUR] | — | — |
| S06-13 | Dynamic project list | ✅ PASS | [TOUR] "AUDIT Logistika" sidebar'da paydo bo'ldi | — | — |
| S06-14 | Project color indicators | ✅ PASS | [TOUR] rang nuqtasi | — | — |
| S06-15 | Create project button | ✅ PASS | [E2E] rahbar loyiha yaratdi (FTP-0001) | — | — |
| S06-16 | Favorites: projects | ⚪ UNVERIFIED | kod: Sidebar.vue:152-156; src/stores/projects.ts:28 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S06-17 | Favorites: saved views | 🟡 PARTIAL | statik + frontend review F-09; kod: Sidebar.vue:158-163 vs 194-200 | Sevimli saqlangan ko'rinishni olib tashlab ham, o'chirib ham bo'lmaydi | F-09 |
| S06-18 | Bottom: Notifications | ✅ PASS | [TOUR] | — | — |
| S06-19 | Bottom: Settings | ✅ PASS | [TOUR] | — | — |
| S06-20 | Bottom: User profile | 🟡 PARTIAL | [TOUR] avatar va ism faqat /settings ga olib boradi; kod: Sidebar.vue:217-220 | Ilovada "Chiqish" (logout) yo'q; xodimda Desk yo'q, demak umuman chiqa olmaydi | Profil menyusiga "Chiqish" qo'shish |
| S06-21 | Bottom: Theme switcher | ✅ PASS | [TOUR] | — | — |
| S06-22 | Only items allowed for the user | ✅ PASS | [TOUR] xodim: Yangi so'rov, So'rovlarim, Faollik, Bildirishnomalar, Sozlamalar | — | — |
| S06-23 | Simpler sidebar for employees | ✅ PASS | [TOUR] xodim menyusi 5 ta, dasturchiniki 14 ta | — | — |
| S06-24 | Subtle counters | ✅ PASS | [TOUR] Kiruvchi 7, Vazifalarim 7 | — | — |
| S06-25 | No zero counters | ✅ PASS | [TOUR] "Bugun" da 0 ko'rsatilmaydi | — | — |
| S06-26 | Header: page title | ✅ PASS | [TOUR] | — | — |
| S06-27 | Header: breadcrumbs | ✅ PASS | [MISC] "Loyihalar / AUDIT Logistika" | — | — |
| S06-28 | Header: global search | ✅ PASS | [MISC] Ctrl+K paneli vazifani topdi | — | — |
| S06-29 | Header: filter button | 🟡 PARTIAL | statik; kod: src/components/task/FilterBar.vue:169 | Filtr faqat ro'yxat sahifalarida, header'da emas; Bugun, So'rovlar, Faollik'da yo'q | Mahsulot qarori |
| S06-30 | Header: sort button | 🟡 PARTIAL | statik; kod: FilterBar.vue:201-208 | Saralash ham shunday | Mahsulot qarori |
| S06-31 | Header: view switcher | 🟡 PARTIAL | statik; kod: FilterBar.vue:227-230; src/views/TaskListView.vue:39 | Ro'yxat/doska almashtirgich faqat Barcha vazifalar va loyiha sahifasida | Mahsulot qarori |
| S06-32 | Header: notification indicator | ✅ PASS | [E2E] | — | — |
| S06-33 | Header: user avatar | ❌ MISSING | [TOUR] header'da avatar yo'q; kod: PageHeader.vue:15-41 (searched for Avatar: none) | Spec talab qiladi | Header'ga avatar qo'shish |
| S06-34 | Compact header | ✅ PASS | [MISC] 56 px | — | — |
| S06-35 | View/edit task without leaving workspace | ✅ PASS | [E2E] drawer ro'yxat ustida ochiladi | — | — |

#### 7 Rollar va ruxsatlar

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S07-01 | Roles Requester/Developer/Manager created | ✅ PASS | [PERM] 3 rol mavjud va ishlaydi | — | — |
| S07-02 | Create tasks | ✅ PASS | [E2E] | — | — |
| S07-03 | View own submitted tasks | ✅ PASS | [E2E] | — | — |
| S07-04 | View tasks explicitly shared with them | 🟡 PARTIAL | statik; kod: ft/permissions.py:105-123 (followers can read); api/tasks.py:105-107; src/router.ts:15 | Xodimga ulashilgan (kuzatuvchi) vazifalar ro'yxatda yo'q; faqat havola orqali | "Menga ulashilganlar" bo'limi |
| S07-05 | Add comments | ✅ PASS | [E2E] 16-qadam | — | — |
| S07-06 | Upload attachments | 🟡 PARTIAL | [ATT] PNG/JPG/PDF/XLSX/DOCX ishlaydi; kod: RequestForm.vue:109; TaskDetail.vue:415; Composer.vue:108 | Xodim WEBP, ZIP, HEIC yuklay olmaydi (B-15) | A-05 |
| S07-07 | Track task status | ✅ PASS | [E2E] | — | — |
| S07-08 | Receive notifications | ✅ PASS | [E2E] | — | — |
| S07-09 | Confirm completed work | ✅ PASS | [E2E] 31-qadam, confirmed_on yozildi | — | — |
| S07-10 | Request reopening | ✅ PASS | [E2E] 28-qadam | — | — |
| S07-11 | Edit own unprocessed requests | ✅ PASS | [MISC] emp.a o'z Kiruvchi so'rovining tavsifini o'zgartirdi (200) | — | — |
| S07-12 | Cannot view unrelated private tasks | ✅ PASS | [PERM] emp.b: get_task 403, ro'yxat/qidiruv/REST bo'sh | — | — |
| S07-13 | Cannot access developer notes | ✅ PASS | [PERM] timeline, get_task, REST, bildirishnoma, faollik, qidiruvda ichki eslatma yo'q | — | — |
| S07-14 | Cannot assign to arbitrary users | ✅ PASS | [PERM] assigned_to → 403 | — | — |
| S07-15 | Cannot modify internal priority | ✅ PASS | [PERM] priority → 403 | — | — |
| S07-16 | Cannot change estimates | ✅ PASS | [PERM] estimate → 403; REST orqali ham o'zgarmadi | — | — |
| S07-17 | Cannot delete task history | ⚪ UNVERIFIED | kod: dt/flowtask_activity/flowtask_activity.py:10-17 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S07-18 | Cannot access admin settings | ✅ PASS | [PERM] sozlamalar → 403 | — | — |
| S07-19 | View authorized incoming requests | ✅ PASS | [E2E] 8-qadam | — | — |
| S07-20 | Manage assigned tasks | ✅ PASS | [E2E] | — | — |
| S07-21 | Accept tasks | ✅ PASS | [E2E] 12-qadam | — | — |
| S07-22 | Assign/reassign within permitted teams | 🟡 PARTIAL | [PERM] dev.b dev.a vazifasining muhimligini o'zgartirdi; kod: TT:218; api/workspace.py:173-174 | Jamoa chegarasi yo'q (B-07) | Jamoa doirasini serverda tekshirish |
| S07-23 | Change status | ✅ PASS | [E2E] | — | — |
| S07-24 | Set priority | ✅ PASS | [E2E] | — | — |
| S07-25 | Set due dates | ✅ PASS | [E2E2] FT-00004 | — | — |
| S07-26 | Create subtasks | ✅ PASS | [E2E2] 2 ta kichik vazifa | — | — |
| S07-27 | Add internal notes | ✅ PASS | [E2E] 23-qadam | — | — |
| S07-28 | Track time | ✅ PASS | [E2E] 18–24-qadamlar | — | — |
| S07-29 | Manage personal tasks | ✅ PASS | [PERM] FT-00007 boshqalar uchun 403 | — | — |
| S07-30 | Create/manage authorized projects | ✅ PASS | [E2E] FTP-0001 yaratildi | — | — |
| S07-31 | Complete and reopen | ✅ PASS | [E2E] 26, 29, 30-qadamlar | — | — |
| S07-32 | View tasks within authorized org scope | 🟡 PARTIAL | statik; kod: ft/permissions.py:105-123 | Rahbar hamma Standard vazifani ko'radi, doira (bo'lim/jamoa) yo'q | Kerak bo'lsa doira qo'shish |
| S07-33 | Assign tasks to developers | ✅ PASS | [E2E] | — | — |
| S07-34 | Manage teams | ⚪ UNVERIFIED | kod: api/workspace.py:102; SettingsView.vue:90-92,202-246 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S07-35 | Set priorities | ⚪ UNVERIFIED | kod: TJ:147 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S07-36 | Manage projects | ⚪ UNVERIFIED | kod: ft/permissions.py:209-222 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S07-37 | View reports and workload | ✅ PASS | [E2E] 32-qadam | — | — |
| S07-38 | Configure settings | ⚪ UNVERIFIED | kod: SettingsView.vue:182-196; api/workspace.py:151 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S07-39 | Archive tasks | ✅ PASS | [MISC] FT-00011 arxivlandi va tiklandi | — | — |
| S07-40 | Admin access via Frappe | ⚪ UNVERIFIED | kod: ft/permissions.py:26-45; TJ perms (delete) | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S07-41 | Server-side enforcement | ✅ PASS | [PERM] hamma rad etishlar serverdan 403 | — | — |
| S07-42 | Document-level perms and permission-aware queries | ✅ PASS | [PERM] | — | — |
| S07-43 | Auth on list endpoints | ✅ PASS | [PERM] | — | — |
| S07-44 | Auth on detail endpoints | ✅ PASS | [PERM] | — | — |
| S07-45 | Auth on search | ✅ PASS | [PERM] matn va ID bo'yicha qidiruv bo'sh | — | — |
| S07-46 | Auth on comments | ✅ PASS | [PERM] | — | — |
| S07-47 | Auth on internal notes | ✅ PASS | [PERM] ichki eslatma fayli: xodim 403 | — | — |
| S07-48 | Auth on attachments | ✅ PASS | [PERM] boshqa xodim fayli: 403 | — | — |
| S07-49 | Auth on notifications | ✅ PASS | [PERM] emp.a dev.a bildirishnomasini o'qilgan qila olmadi | — | — |
| S07-50 | Auth on reports | ✅ PASS | [PERM] xodim hisobotga 403 | — | — |
| S07-51 | Auth on real-time events | 🟡 PARTIAL | statik (B-05); kod: ft/notify.py:201-230 | list_update hamma vazifa ID va harakat qilgan email'ini obunachi xodimga yuborishi mumkin; ishlatib tasdiqlanmadi | Hodisani foydalanuvchiga cheklash |
| S07-52 | Auth on bulk actions | ✅ PASS | [PERM] xodim bulk_update → 403 | — | — |
| S07-53 | Auth on export | ⚫ N/A | Eksport funksiyasi yo'q; kod: TJ perms (export for Developer/Manager) + ft/hooks.py:36-43 | Spec eksportni talab qilmaydi, faqat uning ruxsatini | — |
| S07-54 | Private tasks never exposed | 🔴 BROKEN | [PERM] F-01: shaxsiy vazifaning kichik vazifasi FT-00014 Standard bo'lib yaratildi, dev.b ochdi (200) va ota vazifa nomini ko'rdi; kod: ft/permissions.py:105-123 | Shaxsiy ma'lumot sizib chiqadi | A-02 |
| S07-55 | No ignore_permissions in ordinary ops | ⚪ UNVERIFIED | kod: ft/install.py:39,59 only | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |

#### 8 Ma'lumot modeli

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S08-01 | DocType FlowTask Task, no name clash | ✅ PASS | [DB] | — | — |
| S08-02 | Human-readable ID FT-00001 | ✅ PASS | [DB] FT-00003 … FT-00017 | — | — |
| S08-03 | Title | ✅ PASS | [DB] | — | — |
| S08-04 | Description | ✅ PASS | [DB] | — | — |
| S08-05 | Task type | ✅ PASS | [DB] | — | — |
| S08-06 | Status | ✅ PASS | [DB] | — | — |
| S08-07 | Priority | ✅ PASS | [DB] | — | — |
| S08-08 | Requested urgency | ✅ PASS | [DB] | — | — |
| S08-09 | Created by | ✅ PASS | [DB] owner | — | — |
| S08-10 | Requested by | ✅ PASS | [DB] | — | — |
| S08-11 | Assigned to | ✅ PASS | [DB] | — | — |
| S08-12 | Project | ✅ PASS | [DB] | — | — |
| S08-13 | Team | 🟡 PARTIAL | statik; kod: TJ:159; TT:138-139 | Jamoani UI'da qo'yib/o'zgartirib bo'lmaydi | UI qo'shish |
| S08-14 | Department | 🟡 PARTIAL | statik; [MISC] REST orqali "HACK" yozildi; kod: TJ:97; TT:245-251 | Faqat HRMS Employee'dan olinadi; xodim REST orqali o'zgartira oladi (B-03) | A-09 |
| S08-15 | Start date | 🟡 PARTIAL | statik; kod: TJ:171; api/tasks.py:467-483 | Boshlanish sanasini UI ko'rsatmaydi | UI qo'shish |
| S08-16 | Due date | ✅ PASS | [DB] | — | — |
| S08-17 | Estimated time | ✅ PASS | [DB] 45 daq | — | — |
| S08-18 | Actual time | ✅ PASS | [E2E2] qo'lda vaqtdan keyin yangilandi | — | — |
| S08-19 | Completion date | ✅ PASS | [DB] completed_on | — | — |
| S08-20 | Tags | ⚪ UNVERIFIED | kod: api/tasks.py:701-718; TaskDetail.vue:368-375 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S08-21 | Attachments | ✅ PASS | [ATT] | — | — |
| S08-22 | Parent task | 🟡 PARTIAL | statik; kod: TJ:191; Subtasks.vue:25 | Mavjud vazifani ota vazifaga bog'lab/uzib bo'lmaydi | UI qo'shish |
| S08-23 | Checklist | ✅ PASS | [E2E2] 3 band | — | — |
| S08-24 | Followers | ⚪ UNVERIFIED | kod: TJ:223; TaskDetail.vue:358-367 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S08-25 | Visibility | 🟡 PARTIAL | statik; kod: TJ:104; QuickCreate.vue:118; TT:162-163 | Ko'rinishni faqat yaratishda tanlash mumkin | UI qo'shish |
| S08-26 | Archive flag | ✅ PASS | [DB] archived | — | — |
| S08-27 | Creation timestamp | ✅ PASS | [DB] | — | — |
| S08-28 | Last modification timestamp | ✅ PASS | [DB] | — | — |
| S08-29 | Frappe naming-series convention | ✅ PASS | [DB] FT-.##### | — | — |
| S08-30 | Supporting DocTypes where needed | ⚪ UNVERIFIED | kod: dt/ (15 DocTypes incl. Project, Team, Team Member, Checklist Item, Time Entry, Internal Note, Settings, User Preferences, Saved View) | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S08-31 | Reuse native comments/files/notifications/tags | ⚪ UNVERIFIED | kod: app/ARCHITECTURE.md:68-69 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S08-32 | Document data model | ✅ PASS | ARCHITECTURE.md mavjud | — | — |

#### 9 Vazifa turlari

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S09-01 | General Task | ✅ PASS | [DB] 7 ta tur | — | — |
| S09-02 | Bug | ✅ PASS | [DB] | — | — |
| S09-03 | Feature Request | ✅ PASS | [DB] | — | — |
| S09-04 | Improvement | ✅ PASS | [DB] | — | — |
| S09-05 | Support Request | ✅ PASS | [DB] | — | — |
| S09-06 | Research | ✅ PASS | [DB] | — | — |
| S09-07 | Personal Task | ✅ PASS | [DB] | — | — |
| S09-08 | Subtle consistent icon per type | 🟡 PARTIAL | [TOUR] Xato belgisi ko'rinadi; kod: src/components/task/TypeIcon.vue:8-11 | "Umumiy vazifa" belgisi bo'sh doira: holat doirasi bilan chalkashadi | Boshqa belgi tanlash |
| S09-09 | Configurable by manager | ⚪ UNVERIFIED | kod: api/workspace.py:128; SettingsView.vue:108-110,254-263 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |

#### 10 Holatlar

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S10-01 | Seven statuses Inbox..Cancelled | ✅ PASS | [E2E] barcha holatlar ishlatildi | — | — |
| S10-02 | Inbox: neutral gray | ✅ PASS | [TOUR] kulrang punktir doira | — | — |
| S10-03 | To Do: gray outlined circle | ✅ PASS | [BOARD] bo'sh doira | — | — |
| S10-04 | In Progress: blue progress | ✅ PASS | [BOARD] ko'k yarim doira | — | — |
| S10-05 | Waiting: amber pause | ✅ PASS | [BOARD] sariq pauza | — | — |
| S10-06 | In Review: purple | ⚪ UNVERIFIED | kod: StatusIcon.vue:28-31; main.css:23 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S10-07 | Done: green check circle | ✅ PASS | [TOUR] yashil belgi | — | — |
| S10-08 | Cancelled: muted crossed circle | ⚪ UNVERIFIED | kod: StatusIcon.vue:36-39 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S10-09 | Small icons, not large badges | ✅ PASS | [TOUR] | — | — |
| S10-10 | Server-side transitions | ✅ PASS | [MISC] Done → Inbox rad etildi (417) | — | — |
| S10-11 | Record previous status | ✅ PASS | [E2E] faollik jurnali | — | — |
| S10-12 | Record new status | ✅ PASS | [E2E] | — | — |
| S10-13 | Record changed by | ✅ PASS | [E2E] | — | — |
| S10-14 | Record changed at | ✅ PASS | [E2E] | — | — |
| S10-15 | Optional reason | ✅ PASS | [E2E] sabab yozildi | — | — |
| S10-16 | Authorized reopen | ✅ PASS | [E2E] 29-qadam | — | — |
| S10-17 | Keep completion history on reopen | ✅ PASS | [MISC] FT-00017: Completed va Reopened yozuvlari saqlanadi | — | — |

#### 11 Muhimlik

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S11-01 | Urgent/High/Medium/Low/No Priority | ✅ PASS | [E2E] | — | — |
| S11-02 | Signal-strength indicators | ✅ PASS | [TOUR] signal belgisi | — | — |
| S11-03 | Employees set requested urgency | ✅ PASS | [E2E] urgency High | — | — |
| S11-04 | Staff control final priority | ✅ PASS | [PERM] xodim → 403 | — | — |
| S11-05 | Urgency and priority separate | ✅ PASS | [DB] priority va requested_urgency alohida | — | — |

#### 12 Xodim tajribasi

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S12-01 | Understandable within seconds | ✅ PASS | [E2E] 3 ta harakat: tugma, sarlavha, Ctrl+Enter | — | — |
| S12-02 | Clear New Request button | ✅ PASS | [TOUR] | — | — |
| S12-03 | My Requests | ✅ PASS | [TOUR] | — | — |
| S12-04 | Active requests | ✅ PASS | [TOUR] "Faol" yorlig'i | — | — |
| S12-05 | Waiting for my response | ✅ PASS | [E2E] 15-qadam banner | — | — |
| S12-06 | Completed requests | ✅ PASS | [TOUR] "Bajarilgan" | — | — |
| S12-07 | Search | ✅ PASS | [TOUR] qidiruv maydoni; [BENCH] xodim qidiruvi | — | — |
| S12-08 | Simple status filters | ✅ PASS | [TOUR] Faol/Bajarilgan/Barchasi | — | — |
| S12-09 | No developer complexity | ⚪ UNVERIFIED | kod: TaskDetail.vue:303,311 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S12-10 | Title required | ✅ PASS | [E2E] | — | — |
| S12-11 | Description optional | ✅ PASS | [E2E] | — | — |
| S12-12 | Request type optional | ✅ PASS | [E2E] Bug | — | — |
| S12-13 | Requested urgency optional | ✅ PASS | [E2E] High | — | — |
| S12-14 | Attachment optional | ✅ PASS | [E2E] 3 fayl | — | — |
| S12-15 | Identity from session | ✅ PASS | [PERM] soxta requested_by e'tiborsiz qoldirildi | — | — |
| S12-16 | Drag-and-drop attachments | ⚪ UNVERIFIED | —; kod: RequestForm.vue:73 | Faylni sudrab tashlash brauzerda haqiqiy drag bilan sinalmadi | — |
| S12-17 | Clipboard screenshot paste | ✅ PASS | [E2E] 4-qadam | — | — |
| S12-18 | Image preview | ✅ PASS | [ATT] | — | — |
| S12-19 | Multiple file upload | ✅ PASS | [ATT] | — | — |
| S12-20 | Clear submission feedback | ✅ PASS | [E2E] toast | — | — |
| S12-21 | Draft preservation | ⚪ UNVERIFIED | kod: RequestForm.vue:22,32,39 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S12-22 | Private attachments | ✅ PASS | [ATT] is_private=1 | — | — |
| S12-23 | Auto task ID | ✅ PASS | [E2E] FT-00003 | — | — |
| S12-24 | Placed in Inbox | ✅ PASS | [E2E] | — | — |
| S12-25 | Notify configured developer/team | ✅ PASS | [E2E] mgr, dev.b, dev.a xabar oldi; haqiqiy xodimlarga 0 | — | — |
| S12-26 | Display created request | ✅ PASS | [E2E] | — | — |
| S12-27 | Employee can follow progress | ✅ PASS | [E2E] | — | — |
| S12-28 | No projects/teams/estimates exposed | ✅ PASS | [TOUR] xodim formasida loyiha/jamoa/baho yo'q | — | — |

#### 13 Dasturchi tajribasi

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S13-01 | Show incoming requests | ✅ PASS | [E2E] | — | — |
| S13-02 | Accept a request | ✅ PASS | [E2E] | — | — |
| S13-03 | Assign to themselves | ✅ PASS | [MISC] "O'zimga olish" tugmasi | — | — |
| S13-04 | Assign to another developer | ⚪ UNVERIFIED | kod: TaskRow.vue:110; TaskListView.vue:35 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S13-05 | Set priority | ✅ PASS | [MISC] qatorda muhimlik tugmasi | — | — |
| S13-06 | Set due date | 🟡 PARTIAL | [MISC] Kiruvchi qatorida "Muddat" tugmasi yo'q; kod: TaskRow.vue:108; DuePicker.vue:31; TaskDetail.vue:145; TT:317-319 | Muddatni faqat drawerda qo'yish mumkin; Qabul qilish due_date yubormaydi | A-14 |
| S13-07 | Select project | 🟡 PARTIAL | [MISC] "Loyiha" tugmasi yo'q; kod: TaskRow.vue:107; ProjectPicker.vue:30; InboxActions.vue:40-56 | Shunday | A-14 |
| S13-08 | Request more information | ✅ PASS | [E2E] 14-qadam | — | — |
| S13-09 | Mark duplicate | ⚪ UNVERIFIED | kod: InboxActions.vue:28-30; TT:332-338 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S13-10 | Reject/cancel with reason | 🟡 PARTIAL | [MISC] FT-00017 In Review → Cancelled sababsiz qabul qilindi; kod: InboxActions.vue:31-33; TT:339-343 | Sabab majburiy emas (B-17) | Serverda sabab talab qilish |
| S13-11 | Quick actions without opening task | ✅ PASS | [TOUR] qatorda tezkor amallar | — | — |
| S13-12 | Tasks assigned to current user | ✅ PASS | [TOUR] /my | — | — |
| S13-13 | Group: Overdue | ⚪ UNVERIFIED | kod: src/components/task/TaskList.vue:74 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S13-14 | Group: Today | ⚪ UNVERIFIED | kod: TaskList.vue:75 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S13-15 | Group: Tomorrow | ⚪ UNVERIFIED | kod: TaskList.vue:76 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S13-16 | Group: This Week | ⚪ UNVERIFIED | kod: TaskList.vue:77-78 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S13-17 | Group: Later | ⚪ UNVERIFIED | kod: TaskList.vue:79 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S13-18 | Group: No Due Date | ⚪ UNVERIFIED | kod: TaskList.vue:71 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S13-19 | Alt group: Status | ⚪ UNVERIFIED | kod: TaskList.vue:91; FilterBar.vue:24 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S13-20 | Alt group: Priority | ⚪ UNVERIFIED | kod: TaskList.vue:92 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S13-21 | Alt group: Project | ⚪ UNVERIFIED | kod: TaskList.vue:94-96 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S13-22 | Alt group: Task type | ⚪ UNVERIFIED | kod: TaskList.vue:93 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S13-23 | Current date | ✅ PASS | [MISC] sana ko'rsatildi | — | — |
| S13-24 | Today's tasks | ✅ PASS | [MISC] | — | — |
| S13-25 | Overdue tasks | ⚪ UNVERIFIED | —; kod: TodayView.vue:88-90 | Bugun sahifasida muddati o'tgan bo'lim ma'lumot bilan sinalmadi | — |
| S13-26 | Daily progress indicator | ✅ PASS | [MISC] 1/1 | — | — |
| S13-27 | Quick add | ✅ PASS | [MISC] FT-00016 bugungi sana bilan yaratildi | — | — |
| S13-28 | Completed today section | ✅ PASS | [MISC] "Bugun bajarilgan 1" | — | — |
| S13-29 | Manual daily order | ⚪ UNVERIFIED | kod: TodayView.vue:47-52,94; api/tasks.py:619-628 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S13-30 | Chronological future tasks | ⚪ UNVERIFIED | kod: api/tasks.py:101; TaskListView.vue:37 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S13-31 | Simple rescheduling | ⚪ UNVERIFIED | kod: TaskRow.vue:108 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S13-32 | Create private personal tasks | ✅ PASS | [PERM] | — | — |
| S13-33 | Private unless explicitly shared | 🔴 BROKEN | [PERM] F-01 (FT-00014); kod: ft/permissions.py:105-123; test_workflow.py:221 | Shaxsiy vazifaning kichik vazifasi ochiq | A-02 |
| S13-34 | Personal view | ✅ PASS | [TOUR] "Shaxsiy" | — | — |

#### 14 Ro'yxat

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S14-01 | Completion checkbox | 🟡 PARTIAL | statik; kod: TaskRow.vue:91-100 | Checkbox yo'q, faqat kursor olib kelinganda "Bajarildi" tugmasi, Kiruvchi va telefonda yo'q | — |
| S14-02 | Status icon | ✅ PASS | [TOUR] | — | — |
| S14-03 | Task ID | ✅ PASS | [TOUR] | — | — |
| S14-04 | Title | ✅ PASS | [TOUR] | — | — |
| S14-05 | Type icon | ⚪ UNVERIFIED | kod: TaskRow.vue:73 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S14-06 | Priority indicator | ✅ PASS | [TOUR] | — | — |
| S14-07 | Project | ⚪ UNVERIFIED | kod: TaskRow.vue:107 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S14-08 | Assignee avatar | ✅ PASS | [TOUR] | — | — |
| S14-09 | Due date | ⚪ UNVERIFIED | kod: TaskRow.vue:108 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S14-10 | Comment count | ⚪ UNVERIFIED | kod: TaskRow.vue:82 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S14-11 | Attachment indicator | ✅ PASS | [TOUR] 📎 3 | — | — |
| S14-12 | Subtask progress | ⚪ UNVERIFIED | kod: TaskRow.vue:80 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S14-13 | Configurable columns | ⚪ UNVERIFIED | kod: FilterBar.vue:209-218; src/lib/columns.ts:22,32 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S14-14 | Subtle hover quick actions | ✅ PASS | [TOUR] | — | — |
| S14-15 | Status | ⚪ UNVERIFIED | kod: TaskRow.vue:71 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S14-16 | Priority | ⚪ UNVERIFIED | kod: TaskRow.vue:109 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S14-17 | Assignee | ⚪ UNVERIFIED | kod: TaskRow.vue:110 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S14-18 | Due date | 🟡 PARTIAL | [MISC] muddat bo'sh bo'lsa tugma chiqmaydi; kod: TaskRow.vue:108; DuePicker.vue:31; src/components/ui/Popover.vue:84-86 | Faqat o'zgartirish mumkin, qo'shib bo'lmaydi | A-14 |
| S14-19 | Project | 🟡 PARTIAL | [MISC] shunday; kod: TaskRow.vue:107; ProjectPicker.vue:30 | Loyiha ham | A-14 |
| S14-20 | Multi-select | ✅ PASS | [MISC] X → "1 ta tanlandi" | — | — |
| S14-21 | Bulk status | ⚪ UNVERIFIED | kod: src/components/task/BulkBar.vue:39 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S14-22 | Bulk assignment | ⚪ UNVERIFIED | kod: BulkBar.vue:42 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S14-23 | Bulk scheduling | ⚪ UNVERIFIED | kod: BulkBar.vue:48 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S14-24 | Sorting | ⚪ UNVERIFIED | kod: FilterBar.vue:201-208; api/tasks.py:210 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S14-25 | Filtering | ⚪ UNVERIFIED | kod: FilterBar.vue:169-200; api/tasks.py:119-183 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S14-26 | Grouping | ⚪ UNVERIFIED | kod: FilterBar.vue:219-226; TaskList.vue:82-114 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S14-27 | Incremental loading | ⚪ UNVERIFIED | kod: TaskList.vue:152-157; src/lib/useTaskList.ts:1,63-72; api/tasks.py:236-261 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S14-28 | Collapsible groups | ⚪ UNVERIFIED | kod: TaskList.vue:42-57,192-205 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S14-29 | Saved views | ⚪ UNVERIFIED | kod: FilterBar.vue:143,231; api/account.py:121-157 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S14-30 | Optimistic updates | ✅ PASS | [BOARD] taqvimda sudrab ko'chirish + Bekor qilish | — | — |
| S14-31 | Rollback with clear error | 🟡 PARTIAL | [F03] xato toast ko'rsatildi; kod: src/stores/tasks.ts:89-93,128-139 | Xato yolg'on ("boshqa kimdir o'zgartirdi"), ikkinchi o'zgarish yo'qoldi | A-08 |

#### 15 Kanban

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S15-01 | Default columns Inbox..Done | ✅ PASS | [BOARD] | — | — |
| S15-02 | Task ID | ✅ PASS | [BOARD] | — | — |
| S15-03 | Title | ✅ PASS | [BOARD] | — | — |
| S15-04 | Priority | ✅ PASS | [BOARD] | — | — |
| S15-05 | Assignee | ✅ PASS | [BOARD] | — | — |
| S15-06 | Due date | ✅ PASS | [BOARD] "Ertaga" | — | — |
| S15-07 | Labels | ⚪ UNVERIFIED | kod: Board.vue:214-215 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S15-08 | Checklist progress | ✅ PASS | [BOARD] 2/3 | — | — |
| S15-09 | Comment count | ⚪ UNVERIFIED | kod: Board.vue:221 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S15-10 | Drag between columns | ✅ PASS | [BOARD] haqiqiy HTML5 drag, saqlandi | — | — |
| S15-11 | Drag ordering | ✅ PASS | [BOARD] ustun ichida tartib saqlandi | — | — |
| S15-12 | Quick create per column | ✅ PASS | [BOARD] Kutilmoqda'ga tez qo'shish | — | — |
| S15-13 | Column counters | 🟡 PARTIAL | statik; kod: Board.vue:48,177 | Hisoblagich yuklangan kartalar sonini ko'rsatadi (60 tagacha), haqiqiy jamini emas | Serverdan jami olish |
| S15-14 | Collapsible columns | ✅ PASS | [BOARD] | — | — |
| S15-15 | Horizontal scrolling | ⚪ UNVERIFIED | kod: Board.vue:165 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S15-16 | Keyboard move actions | ✅ PASS | [BOARD] Shift+← | — | — |
| S15-17 | Mobile-friendly interactions | ⚪ UNVERIFIED | kod: Board.vue:105-106,206 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S15-18 | Persist positions and status | ✅ PASS | [BOARD] reload'dan keyin saqlandi | — | — |
| S15-19 | Concurrent updates handled | ✅ PASS | [BOARD] ikkinchi sessiyada jonli; eski modified → 417 | — | — |

#### 16 Vazifa paneli

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S16-01 | Right-side drawer on click | ✅ PASS | [TOUR] | — | — |
| S16-02 | No navigation away | ✅ PASS | [TOUR] | — | — |
| S16-03 | Desktop width 560-720px | ✅ PASS | [MISC] 680 px | — | — |
| S16-04 | Mobile full screen | ✅ PASS | [TOUR] 360 px da to'liq ekran | — | — |
| S16-05 | Task ID | ✅ PASS | [TOUR] | — | — |
| S16-06 | Copy link | ✅ PASS | [TOUR] nusxa tugmasi | — | — |
| S16-07 | Open full page | ✅ PASS | [TOUR] | — | — |
| S16-08 | More actions | ⚪ UNVERIFIED | [TOUR] drawer header'ida faqat nusxa, to'liq sahifa, yopish; kod: TaskDetail.vue:130,238-241 | "Boshqa amallar" menyusi drawer header'ida ko'rinmadi | Tekshirish |
| S16-09 | Close | ✅ PASS | [TOUR] | — | — |
| S16-10 | Editable title | ✅ PASS | [TOUR] | — | — |
| S16-11 | Status | ✅ PASS | [TOUR] | — | — |
| S16-12 | Priority | ✅ PASS | [TOUR] | — | — |
| S16-13 | Assignee | ✅ PASS | [TOUR] | — | — |
| S16-14 | Project | ✅ PASS | [TOUR] | — | — |
| S16-15 | Requester | ✅ PASS | [TOUR] | — | — |
| S16-16 | Due date | ✅ PASS | [TOUR] | — | — |
| S16-17 | Description | ✅ PASS | [TOUR] | — | — |
| S16-18 | Checklist | ✅ PASS | [E2E2] | — | — |
| S16-19 | Subtasks | ✅ PASS | [E2E2] | — | — |
| S16-20 | Attachments | ✅ PASS | [ATT] | — | — |
| S16-21 | Comments | ✅ PASS | [E2E] | — | — |
| S16-22 | Activity history | ✅ PASS | [E2E] | — | — |
| S16-23 | Internal notes for authorized users | ✅ PASS | [E2E] | — | — |
| S16-24 | Comment input | ✅ PASS | [E2E] | — | — |
| S16-25 | Direct URL /flowtask/task/FT-00001 | ✅ PASS | [PERM] /flowtask/task/FT-00003 ochildi; emp.b uchun "Vazifa topilmadi" | — | — |
| S16-26 | Preserve list position on close | ⚪ UNVERIFIED | kod: AppShell.vue:84 (keyed by path; drawer is a query param) | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S16-27 | Escape closes | ✅ PASS | [MISC] Esc drawerni yopdi | — | — |

#### 17 Izohlar

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S17-01 | Public comments for participants | ✅ PASS | [E2E] | — | — |
| S17-02 | Internal developer notes | ✅ PASS | [E2E] | — | — |
| S17-03 | User mentions | ⚪ UNVERIFIED | kod: Composer.vue:23-85; api/comments.py:30-40 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S17-04 | Attachments on comments | ✅ PASS | [PERM] izoh skrinshoti: dev.a 200, emp.b 403 | — | — |
| S17-05 | Relative timestamps | ✅ PASS | [TOUR] | — | — |
| S17-06 | Author avatars | ✅ PASS | [TOUR] | — | — |
| S17-07 | Editing with permissions | ⚪ UNVERIFIED | kod: Timeline.vue:63; api/comments.py:75-85; dt/flowtask_comment/flowtask_comment.py:19 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S17-08 | Real-time comment updates | ⚪ UNVERIFIED | kod: src/stores/tasks.ts:148-150; Timeline.vue:42-44 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S17-09 | Notes clearly distinguished | 🔴 BROKEN | [F02] izoh oynasiga yozilgan matn "Ichki"ga o'tkazib yuborilgach, reload'dan keyin ochiq izoh oynasida qaytib chiqdi; kod: Timeline.vue:111; Composer.vue:125,135 | Ichki matn tasodifan xodimga yuborilishi mumkin | A-03 |
| S17-10 | Never in employee API responses | ✅ PASS | [PERM] | — | — |
| S17-11 | Never in employee notifications | ✅ PASS | [PERM] | — | — |
| S17-12 | Never in exports | ⚫ N/A | Eksport yo'q; kod: Requester has no perm on Internal Note; ft/install.py:7 | — | — |
| S17-13 | Never in search | ✅ PASS | [PERM] | — | — |
| S17-14 | Task creation | ✅ PASS | [E2E] | — | — |
| S17-15 | Status changes | ✅ PASS | [E2E] | — | — |
| S17-16 | Assignment changes | ✅ PASS | [E2E] | — | — |
| S17-17 | Priority changes | ✅ PASS | [E2E] | — | — |
| S17-18 | Due date changes | ✅ PASS | [E2E] | — | — |
| S17-19 | Comments | ✅ PASS | [E2E] | — | — |
| S17-20 | Completion | ✅ PASS | [E2E] | — | — |
| S17-21 | Reopening | ✅ PASS | [E2E] | — | — |
| S17-22 | No noisy DB changes | ✅ PASS | [E2E] | — | — |

#### 18 Taqvim

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S18-01 | Month view | ✅ PASS | [BOARD] | — | — |
| S18-02 | Week view | ✅ PASS | [BOARD] | — | — |
| S18-03 | Today button | ✅ PASS | [BOARD] | — | — |
| S18-04 | Previous/next | ✅ PASS | [BOARD] dekabr 2026 → yanvar 2027 | — | — |
| S18-05 | Drag-and-drop rescheduling | 🟡 PARTIAL | [BOARD] kompyuterda 21→23 ko'chdi, Bekor qilish bor; kod: CalendarView.vue:212-214,225,230 | Telefonda sudrash yo'q | F-49 |
| S18-06 | Overdue indicators | ⚪ UNVERIFIED | kod: CalendarView.vue:14 (isOverdue) | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S18-07 | Create by selecting a date | ⚪ UNVERIFIED | kod: CalendarView.vue:215,219 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S18-08 | Open tasks from calendar | ⚪ UNVERIFIED | kod: CalendarView.vue:223-232 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S18-09 | Filter by project | ⚪ UNVERIFIED | kod: CalendarView.vue:30,145-150 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S18-10 | Filter by assignee | ⚪ UNVERIFIED | kod: CalendarView.vue:31,151-154 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S18-11 | Respect user timezone (client) | ⚪ UNVERIFIED | kod: src/lib/dates.ts:8; ft/www/flowtask.py:71 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S18-12 | Server-side "today" in user timezone | 🟡 PARTIAL | statik; kod: api/tasks.py:87-88; ft/reminders.py:11 | Bugun/muddati o'tgan chegarasi sayt vaqtida | Foydalanuvchi vaqt zonasini ishlatish |
| S18-13 | Site timezone fallback | ⚪ UNVERIFIED | kod: ft/www/flowtask.py:71 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |

#### 19 Bildirishnomalar

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S19-01 | Frappe notifications and realtime | ✅ PASS | [E2E] | — | — |
| S19-02 | New task submitted | ✅ PASS | [E2E] | — | — |
| S19-03 | Task assigned | ⚪ UNVERIFIED | kod: TT:290-291 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S19-04 | Status changes | ✅ PASS | [E2E] emp.a "holatni o'zgartirdi" | — | — |
| S19-05 | Comment added | ✅ PASS | [E2E] dev.a "javob berdi" | — | — |
| S19-06 | User mentioned | ⚪ UNVERIFIED | kod: api/comments.py:38-40; ft/notify.py:28 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S19-07 | More info requested | ✅ PASS | [E2E] | — | — |
| S19-08 | Due date approaching | ⚪ UNVERIFIED | kod: ft/reminders.py:17-22 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S19-09 | Task overdue | ⚪ UNVERIFIED | kod: ft/reminders.py:24-29 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S19-10 | Task completed | ✅ PASS | [E2E] 27-qadam | — | — |
| S19-11 | Task reopened | ✅ PASS | [E2E] 28–29-qadamlar | — | — |
| S19-12 | Notification dropdown | ✅ PASS | [E2E] | — | — |
| S19-13 | Unread counter | ✅ PASS | [E2E] | — | — |
| S19-14 | Mark as read | ✅ PASS | [PERM] | — | — |
| S19-15 | Mark all as read | ✅ PASS | [PERM] | — | — |
| S19-16 | Preferences | ⚪ UNVERIFIED | kod: SettingsView.vue:52-55; ft/notify.py:16-31,91-93 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S19-17 | Direct navigation to task | ⚪ UNVERIFIED | kod: NotificationPanel.vue:26; ft/notify.py:133 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S19-18 | Avoid duplicate notifications | 🟡 PARTIAL | statik (B-08); kod: TT:290-300; ft/notify.py:99-103 | Qabul qilib boshqaga biriktirishda ikki xabar | Bitta xabarga birlashtirish |
| S19-19 | No notification for own actions | ✅ PASS | [MISC] FT-00003 da o'ziga xabar 0 | — | — |
| S19-20 | Background jobs for reminders | ⚪ UNVERIFIED | kod: ft/hooks.py:45-49 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S19-21 | Reminders fire again after reschedule/reopen | 🟡 PARTIAL | statik (B-09); kod: ft/reminders.py:19,26,36; TT:29-42 | Muddat o'zgarsa eslatma qayta yoqilmaydi | Bayroqlarni tozalash |
| S19-22 | Email optional | ⚪ UNVERIFIED | kod: ft/notify.py:144-150; dt/flowtask_settings/flowtask_settings.json:55 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S19-23 | Raven/Telegram-ready channels | ⚪ UNVERIFIED | kod: ft/notify.py:117-121; ft/hooks.py:52 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |

#### 20 Tezkor tugmalar

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S20-01 | Global Quick Create dialog | ✅ PASS | [PERF] C → 15 ms | — | — |
| S20-02 | Title-only creation | ✅ PASS | [E2E] | — | — |
| S20-03 | Compact controls for other fields | ✅ PASS | [ATT] | — | — |
| S20-04 | Attachments in New Task dialog | ✅ PASS | [ATT] FT-00010: skrinshot + WEBP | — | — |
| S20-05 | C create task | ✅ PASS | [PERF] | — | — |
| S20-06 | Ctrl/Cmd+K palette | ✅ PASS | [MISC] | — | — |
| S20-07 | / search | 🟡 PARTIAL | statik; kod: FilterBar.vue:43-44 | "/" faqat FilterBar bor sahifalarda | Global qilish |
| S20-08 | Escape closes dialog/drawer | ✅ PASS | [MISC] | — | — |
| S20-09 | Ctrl/Cmd+Enter submit | ✅ PASS | [E2E] | — | — |
| S20-10 | J/K navigate | ⚪ UNVERIFIED | [MISC] J bosilganda fokus o'zgarmadi, lekin X bitta vazifani tanladi; kod: TaskList.vue:136-139 | Ko'rinadigan belgilash aniq tekshirilmadi | — |
| S20-11 | X select | ✅ PASS | [MISC] | — | — |
| S20-12 | ? help | ✅ PASS | [MISC] "Tezkor tugmalar" oynasi | — | — |
| S20-13 | Shift+X range (advertised in app help) | ❌ MISSING | statik; kod: ShortcutHelp.vue:12; src/lib/shortcuts.ts:22-24; TaskList.vue:140-143 | Shift+X yordamda yozilgan, lekin ishlamaydi | Amalga oshirish yoki yordamdan olib tashlash |
| S20-14 | Off while typing | ✅ PASS | [MISC] maydonga yozishda tezkor tugmalar ishlamadi | — | — |
| S20-15 | Search tasks | ✅ PASS | [MISC] | — | — |
| S20-16 | Open projects | ⚪ UNVERIFIED | kod: CommandPalette.vue:86 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S20-17 | Create tasks | ⚪ UNVERIFIED | kod: CommandPalette.vue:74 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S20-18 | Switch views | ⚪ UNVERIFIED | kod: CommandPalette.vue:81-87 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S20-19 | Navigate settings | ⚪ UNVERIFIED | kod: CommandPalette.vue:82,84 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S20-20 | Switch theme | ⚪ UNVERIFIED | kod: CommandPalette.vue:88-89 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |

#### 21 Loyihalar

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S21-01 | Authorized users create projects | ✅ PASS | [E2E] | — | — |
| S21-02 | Name | ✅ PASS | [DB] | — | — |
| S21-03 | Description | ✅ PASS | [DB] | — | — |
| S21-04 | Icon | 🟡 PARTIAL | statik; kod: dt/flowtask_project/flowtask_project.json:33; ProjectDialog.vue:22 | Belgi maydoni bor, UI yo'q | UI qo'shish |
| S21-05 | Color | ✅ PASS | [TOUR] | — | — |
| S21-06 | Owner | 🟡 PARTIAL | statik; kod: api/workspace.py:73; ProjectDialog.vue:22 | Egasi ko'rsatilmaydi va o'zgartirilmaydi | UI qo'shish |
| S21-07 | Members | ⚪ UNVERIFIED | kod: ProjectDialog.vue:102-108 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S21-08 | Visibility | ⚪ UNVERIFIED | kod: ProjectDialog.vue:93 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S21-09 | Start date | 🟡 PARTIAL | statik; kod: flowtask_project.json:69; ProjectDialog.vue:22 | Boshlanish sanasi UI'da yo'q | UI qo'shish |
| S21-10 | Target completion date | ⚪ UNVERIFIED | kod: ProjectDialog.vue:89 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S21-11 | Progress | ✅ PASS | [MISC] "100% bajarildi" | — | — |
| S21-12 | Archive status | ⚪ UNVERIFIED | kod: ProjectView.vue:65-69,92 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S21-13 | List view | ✅ PASS | [MISC] | — | — |
| S21-14 | Board view | ⚪ UNVERIFIED | kod: ProjectView.vue:113 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S21-15 | Completed tasks | ✅ PASS | [MISC] Ochiq/Bajarilgan/Barchasi | — | — |
| S21-16 | Basic progress info | ✅ PASS | [MISC] | — | — |
| S21-17 | Project filters | ✅ PASS | [MISC] | — | — |

#### 22 Vaqt hisobi

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S22-01 | Start timer | ✅ PASS | [E2E] 18-qadam | — | — |
| S22-02 | Pause or stop | 🔴 BROKEN | [MISC] B-02: 25 soat ishlagan taymer to'xtatilmadi (417), boshqa taymer ham boshlanmadi; kod: timer.ts:47; api/time.py:65 | Foydalanuvchi butunlay qulflanadi | A-04 |
| S22-03 | Manual entries | 🟡 PARTIAL | [MISC] 0, −5, 2000 daq rad etildi; kod: src/components/task/TimeTracker.vue:34; api/time.py:74 | 2030-01-01 sanasi qabul qilindi | Kelajak sanani rad etish |
| S22-04 | Set estimate | ✅ PASS | [E2E] | — | — |
| S22-05 | Review actual time | ✅ PASS | [E2E2] | — | — |
| S22-06 | Daily work history | ✅ PASS | [TOUR] /time ochildi | — | — |
| S22-07 | Timer in header | ✅ PASS | [E2E] 0:10 | — | — |
| S22-08 | One timer per user | ✅ PASS | [E2E] yangi taymer eskisini to'xtatdi | — | — |
| S22-09 | Server-persisted timer | ✅ PASS | [E2E] 20-qadam | — | — |
| S22-10 | Elapsed from server timestamps | ✅ PASS | [E2E] | — | — |
| S22-11 | No per-second DB writes | ⚪ UNVERIFIED | kod: timer.ts:24 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |

#### 23 Qidiruv va filtr

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S23-01 | Fast permission-aware search | ✅ PASS | [PERM] | — | — |
| S23-02 | Task ID | ✅ PASS | [MISC] palette FT-00013 | — | — |
| S23-03 | Title | ✅ PASS | [MISC] | — | — |
| S23-04 | Description | ⚪ UNVERIFIED | kod: api/tasks.py:186-207 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S23-05 | Project | ⚪ UNVERIFIED | kod: api/tasks.py:186-207 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S23-06 | Requester | ⚪ UNVERIFIED | kod: api/tasks.py:186-207 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S23-07 | Assignee | ⚪ UNVERIFIED | kod: api/tasks.py:186-207 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S23-08 | Tags | ⚪ UNVERIFIED | kod: api/tasks.py:186-207 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S23-09 | Status | ⚪ UNVERIFIED | kod: FilterBar.vue:61 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S23-10 | Priority | ⚪ UNVERIFIED | kod: FilterBar.vue:62 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S23-11 | Project | ⚪ UNVERIFIED | kod: FilterBar.vue:64 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S23-12 | Task type | ⚪ UNVERIFIED | kod: FilterBar.vue:63 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S23-13 | Assignee | ⚪ UNVERIFIED | kod: FilterBar.vue:65 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S23-14 | Requested by | ⚪ UNVERIFIED | kod: FilterBar.vue:66 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S23-15 | Creation date | ⚪ UNVERIFIED | kod: FilterBar.vue:184-185 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S23-16 | Due date | ⚪ UNVERIFIED | kod: FilterBar.vue:186-187 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S23-17 | Overdue | ⚪ UNVERIFIED | kod: FilterBar.vue:182 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S23-18 | Completed | 🟡 PARTIAL | statik; kod: api/tasks.py:119-183; src/lib/useListState.ts:30; FilterBar.vue:123-124 vs 181-188 | "Bajarilgan" filtrini yoqadigan boshqaruv yo'q | F-18 |
| S23-19 | Unassigned | ⚪ UNVERIFIED | kod: FilterBar.vue:89 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S23-20 | Useful combinations | ⚪ UNVERIFIED | kod: api/tasks.py:119-183 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S23-21 | Saved views | ⚪ UNVERIFIED | kod: api/account.py:121-157 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S23-22 | URL-based persistence | ⚪ UNVERIFIED | kod: useListState.ts:17-35 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S23-23 | Debounced search | ⚪ UNVERIFIED | kod: useListState.ts:53; CommandPalette.vue:64; RequestsHome.vue:37 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S23-24 | Never load all tasks | ✅ PASS | [BENCH] 50 talik sahifalar | — | — |

#### 24 Hisobotlar

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S24-01 | Separate page for staff | ✅ PASS | [E2E] | — | — |
| S24-02 | Open tasks | ✅ PASS | [RPT] 15=15 | — | — |
| S24-03 | Completed tasks | ✅ PASS | [RPT] 5=5 | — | — |
| S24-04 | Overdue tasks | ✅ PASS | [RPT] 1=1 | — | — |
| S24-05 | By priority | ✅ PASS | [RPT] | — | — |
| S24-06 | By project | ⚪ UNVERIFIED | kod: ReportsView.vue:190 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S24-07 | By developer | ✅ PASS | [RPT] dev.a: ochiq 8, muddati o'tgan 1 | — | — |
| S24-08 | Average completion time | ✅ PASS | [RPT] 10.0 soat | — | — |
| S24-09 | Total tracked time | ✅ PASS | [RPT] 116 daq | — | — |
| S24-10 | Created vs completed | ✅ PASS | [RPT] 21 | — | — |
| S24-11 | Requests by department | ✅ PASS | [RPT] | — | — |
| S24-12 | Today | ⚪ UNVERIFIED | kod: ReportsView.vue:121-122 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S24-13 | This week | ✅ PASS | [RPT] 14–20-dekabr | — | — |
| S24-14 | This month | ⚪ UNVERIFIED | kod: ReportsView.vue:121-122 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S24-15 | Custom range | ⚪ UNVERIFIED | kod: ReportsView.vue:125 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S24-16 | Restrained charts and tables | ✅ PASS | [E2E] skrinshot | — | — |
| S24-17 | Permission-filtered data | ✅ PASS | [RPT] shaxsiy RPT-7 hisobga kirmadi; xodim 403 | — | — |
| S24-18 | Not the landing page | ✅ PASS | [TOUR] bosh sahifa Kiruvchi | — | — |

#### 25 Mobil

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S25-01 | Desktop | ✅ PASS | [TOUR] 1920 | — | — |
| S25-02 | Laptop | ✅ PASS | [TOUR] 1280/1440 | — | — |
| S25-03 | Tablet | ✅ PASS | [TOUR] 768 | — | — |
| S25-04 | Mobile browsers | 🟡 PARTIAL | [TOUR] 360/390 | Kichik tegish nishonlari, ko'p tanlash yo'q | F-20, F-43 |
| S25-05 | Collapsible sidebar | ⚪ UNVERIFIED | kod: Sidebar.vue:222 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S25-06 | Compact task list | ✅ PASS | [TOUR] | — | — |
| S25-07 | Right-side drawer | ✅ PASS | [TOUR] | — | — |
| S25-08 | Simplified header | ✅ PASS | [TOUR] | — | — |
| S25-09 | Bottom navigation | ✅ PASS | [TOUR] | — | — |
| S25-10 | Floating quick-create button | ✅ PASS | [TOUR] + tugmasi | — | — |
| S25-11 | Full-screen task details | ✅ PASS | [TOUR] | — | — |
| S25-12 | Touch-friendly controls | 🟡 PARTIAL | [TOUR]; kod: TaskRow.vue:64,94; Board.vue:206 | Ko'p tanlash, "Bajarildi", doskadagi "Ko'chirish" telefonda yo'q | F-13, F-43 |
| S25-13 | Compact rows | ✅ PASS | [TOUR] | — | — |
| S25-14 | Mobile-friendly filtering | ⚪ UNVERIFIED | kod: FilterBar.vue:169,231 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S25-15 | No horizontal scroll | ✅ PASS | [TOUR] 6 kenglikda gorizontal siljish yo'q | — | — |
| S25-16 | Inbox | ✅ PASS | [TOUR] | — | — |
| S25-17 | My Tasks | ✅ PASS | [TOUR] | — | — |
| S25-18 | Create | ✅ PASS | [TOUR] | — | — |
| S25-19 | Notifications | ✅ PASS | [TOUR] | — | — |
| S25-20 | More | ✅ PASS | [TOUR] | — | — |
| S25-21 | Role-adapted navigation | ✅ PASS | [TOUR] xodim pastki menyusi boshqacha | — | — |
| S25-22 | 360px | ✅ PASS | [TOUR] | — | — |
| S25-23 | 390px | ✅ PASS | [TOUR] | — | — |
| S25-24 | 768px | ✅ PASS | [TOUR] | — | — |
| S25-25 | 1280px | ✅ PASS | [TOUR] | — | — |
| S25-26 | 1440px | ✅ PASS | [TOUR] | — | — |
| S25-27 | 1920px | ✅ PASS | [TOUR] | — | — |

#### 26 Tillar

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S26-01 | Uzbek Latin | ✅ PASS | [TOUR] | — | — |
| S26-02 | English | ✅ PASS | [TOUR] en: o'zbekcha qoldiq yo'q | — | — |
| S26-03 | Russian | ✅ PASS | [TOUR] ru: qoldiq yo'q | — | — |
| S26-04 | Default Uzbek | ✅ PASS | [TOUR] | — | — |
| S26-05 | Frappe translation conventions | ✅ PASS | flowtask/locale/*.po | — | — |
| S26-06 | All strings translatable | ✅ PASS | [FT] i18n:check uz 473/473, ru 473/473 | — | — |
| S26-07 | New Task: Yangi vazifa | ⚪ UNVERIFIED | kod: ft/locale/uz.po:751 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-08 | My Tasks: Vazifalarim | ⚪ UNVERIFIED | kod: uz.po:742 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-09 | Today: Bugun | ⚪ UNVERIFIED | kod: uz.po:1554 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-10 | Upcoming: Rejalashtirilgan | ⚪ UNVERIFIED | kod: uz.po:1600 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-11 | Overdue: Muddati o'tgan | ⚪ UNVERIFIED | kod: uz.po:993 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-12 | All Tasks: Barcha vazifalar | ⚪ UNVERIFIED | kod: uz.po:101 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-13 | New Request: Yangi so'rov | ⚪ UNVERIFIED | kod: uz.po:748 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-14 | My Requests: So'rovlarim | ⚪ UNVERIFIED | kod: uz.po:739 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-15 | In Progress: Jarayonda | ⚪ UNVERIFIED | kod: uz.po:601 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-16 | Waiting: Kutilmoqda | ⚪ UNVERIFIED | kod: uz.po:1627 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-17 | In Review: Tekshiruvda | ⚪ UNVERIFIED | kod: uz.po:604 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-18 | Done: Bajarildi | ⚪ UNVERIFIED | kod: uz.po:392 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-19 | Cancelled: Bekor qilindi | ⚪ UNVERIFIED | kod: uz.po:201 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-20 | Priority: Muhimlik darajasi | ⚪ UNVERIFIED | kod: uz.po:1059 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-21 | Due Date: Muddat | ⚪ UNVERIFIED | kod: uz.po:410,419 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-22 | Assignee: Mas'ul | ⚪ UNVERIFIED | kod: uz.po:152 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-23 | Requester: So'rovchi | ⚪ UNVERIFIED | kod: uz.po:1195 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-24 | Comments: Izohlar | ⚪ UNVERIFIED | kod: uz.po:258 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-25 | Attachments: Fayllar | ⚪ UNVERIFIED | kod: uz.po:171 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-26 | Settings: Sozlamalar | ⚪ UNVERIFIED | kod: uz.po:1276 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-27 | Natural professional Uzbek | ⚪ UNVERIFIED | kod: uz.po | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S26-28 | Notifications in recipient's language | ⚪ UNVERIFIED | kod: ft/notify.py:60,67,108-109 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |

#### 27 Tezlik

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S27-01 | Server-side pagination | ✅ PASS | [BENCH] | — | — |
| S27-02 | Efficient permission-aware queries | ✅ PASS | [BENCH] 10 017 vazifada p95 ≤ 51 ms | — | — |
| S27-03 | Appropriate DB indexes | 🟡 PARTIAL | statik; kod: TJ:86,94,131,138,156,164,195,271 | owner, visibility, completed_on, saralash ustunlariga indeks yo'q | Indekslar qo'shish |
| S27-04 | Lazy loading | ✅ PASS | [PERF] 20 ta bo'lak, sahifa bo'yicha yuklanadi | — | — |
| S27-05 | Debounced search | ⚪ UNVERIFIED | kod: useListState.ts:53 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S27-06 | Batched requests | 🟡 PARTIAL | [PERF] har sahifada 6 ta alohida so'rov; doska 7 ta list_tasks; kod: api/tasks.py:294-337 | Birlashtirilmagan | Boot so'rovini birlashtirish |
| S27-07 | Optimized bundles | ✅ PASS | [PERF] jami 160 KB gzip | — | — |
| S27-08 | Route-level code splitting | ✅ PASS | [PERF] | — | — |
| S27-09 | Efficient real-time updates | ⚪ UNVERIFIED | kod: src/stores/tasks.ts:154-160; Timeline.vue:42-44; useTaskList.ts:83 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S27-10 | No N+1 queries | 🟡 PARTIAL | statik; kod: api/workspace.py:56-60; src/stores/tasks.ts:132 | list_projects va bulk_update da N+1 | Tuzatish |
| S27-11 | No loading all tasks at startup | ✅ PASS | [PERF] | — | — |
| S27-12 | No unnecessary saves | ⚪ UNVERIFIED | kod: api/tasks.py:627; flowtask_time_entry.py:45-52 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S27-13 | No excessive API requests | 🟡 PARTIAL | [PERF] doska ochilganda 7 ta list_tasks; kod: see S27-09, S27-10 | Ortiqcha so'rovlar | Bitta so'rovga birlashtirish |
| S27-14 | No full-page reloads | ✅ PASS | [TOUR] | — | — |
| S27-15 | No polling when realtime exists | ⚪ UNVERIFIED | kod: src/stores/counts.ts:19 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S27-16 | Designed for 10k tasks / 100 users | 🟡 PARTIAL | [BENCH] 10k vazifa jarayon ichida; [HTTP] 20 parallel so'rov dev serverda; kod: ft/tests/benchmark.py; app/ARCHITECTURE.md:155-178 | Haqiqiy 100 foydalanuvchi production serverda sinalmagan | Gunicorn'da yuklama testi |
| S27-17 | Benchmark representative workloads | 🟡 PARTIAL | [BENCH] [HTTP] [PERF]; kod: app/ARCHITECTURE.md:157-158 | Production muhitida emas | — |
| S27-18 | Report results honestly | ✅ PASS | Bu audit avvalgi benchmark cheklovlarini ochiq yozdi | — | — |

#### 28 Xavfsizlik

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S28-01 | Native auth/session | ✅ PASS | [PERM] | — | — |
| S28-02 | Role-based permissions | ✅ PASS | [PERM] | — | — |
| S28-03 | Document-level permissions | ✅ PASS | [PERM] | — | — |
| S28-04 | Server-side validation | 🔴 BROKEN | [MISC] B-03: xodim /api/resource orqali department="HACK" yozdi (200); kod: TT:70-86,131-189 | REST API update_task cheklovlarini chetlab o'tadi | A-09 |
| S28-05 | Permission-aware queries | ✅ PASS | [PERM] | — | — |
| S28-06 | Private file access checks | ✅ PASS | [PERM] 403 | — | — |
| S28-07 | Safe rich-text rendering | 🟡 PARTIAL | [MISC] saqlangan XSS tozalandi, ishlamadi; kod: src/lib/text.ts (escapes first); NotificationPanel.vue:36; src/lib/api.ts:47-50 | Statik: stripTags innerHTML ishlatadi (kichik xavf) | textContent ishlatish |
| S28-08 | Input validation | 🟡 PARTIAL | [MISC]; kod: flowtask_comment.py:14-16; flowtask_time_entry.py:30-36 | Kelajak sanali vaqt yozuvi qabul qilindi | — |
| S28-09 | CSRF protection | ✅ PASS | [PERM] CSRF'siz POST → 400 | — | — |
| S28-10 | Audit history | 🟡 PARTIAL | [MISC] B-06: fayl o'chirilgani vazifa tarixida ko'rinmaydi (faqat Frappe'ning ichki Comment jadvalida); kod: flowtask_activity.py:10-17 | Audit izi to'liq emas (B-13) | Faollikka yozish |
| S28-11 | Safe concurrent editing | 🟡 PARTIAL | [F03] [PERM]; kod: api/tasks.py:540,554,586 vs 560-576,619-628,701-718 | Tez ketma-ket o'zgarishda yolg'on ziddiyat; modified'siz yozuv oxirgi yozgan yutadi | A-08 |
| S28-12 | Controlled transitions | ✅ PASS | [MISC] | — | — |
| S28-13 | Requester identity | ✅ PASS | [PERM] | — | — |
| S28-14 | Task ownership | ✅ PASS | [MISC] REST orqali owner o'zgartirilmadi | — | — |
| S28-15 | Internal priority | ✅ PASS | [PERM] | — | — |
| S28-16 | Internal notes | ✅ PASS | [PERM] | — | — |
| S28-17 | Assignment | ✅ PASS | [PERM] | — | — |
| S28-18 | Time entries | ✅ PASS | [PERM] xodim vaqt qo'sha olmadi | — | — |
| S28-19 | Administrative settings | ✅ PASS | [PERM] | — | — |
| S28-20 | Don't trust client identity/role | ✅ PASS | [PERM] | — | — |
| S28-21 | No private data in realtime | 🟡 PARTIAL | statik (B-05); kod: ft/notify.py:219-230 | Realtime'da ortiqcha ma'lumot | — |
| S28-22 | No tokens in frontend source | ✅ PASS | [GIT] maxfiy kalit topilmadi | — | — |
| S28-23 | No hardcoded credentials | ✅ PASS | [GIT] | — | — |
| S28-24 | Requesters see only needed people data | 🟡 PARTIAL | statik (F-52); kod: api/workspace.py:163-199 | Xodim kuzatuvchi qo'shishda hamma FlowTask foydalanuvchilari ro'yxatini ko'radi va istalganini qo'sha oladi | Xodim uchun cheklash |
| S28-25 | Requester cannot delete developers' files | 🟡 PARTIAL | [MISC] B-06: dev.b emp.a faylini o'chirdi (200), vazifa tarixida iz yo'q; kod: api/tasks.py:722-728; app/PERMISSIONS.md:121-122; TaskDetail.vue:415 | Fayl o'chirish huquqi keng | A-11 |

#### 29 UX holatlari

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S29-01 | Loading skeletons | ⚪ UNVERIFIED | kod: src/components/ui/RowSkeleton.vue:7; Board.vue:187; ActivityView.vue:102 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S29-02 | Empty states | ✅ PASS | [MISC] "Bugungi vazifalar bajarildi.", "Bu loyihada hozircha vazifalar yo'q." | — | — |
| S29-03 | Error states | ⚪ UNVERIFIED | kod: TaskListView.vue:71-73 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S29-04 | Success feedback | ✅ PASS | [E2E] toast | — | — |
| S29-05 | Retry actions | 🟡 PARTIAL | [ATT]; kod: TaskListView.vue:73 | Yiqilgan yuklashni qayta urinish tugmasi yo'q | A-06 |
| S29-06 | Undo | ✅ PASS | [BOARD] taqvimda Bekor qilish | — | — |
| S29-07 | Offline/connection-lost indicator | ⚪ UNVERIFIED | kod: AppShell.vue:80-81 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S29-08 | Unsaved changes protection | 🟡 PARTIAL | statik (F-50); kod: TaskDetail.vue:211-216,389; QuickCreate.vue:66-68; Dialog.vue:10 | "Yangi vazifa" oynasi Esc yoki tashqariga bosish bilan yopilsa matn va fayllar so'rovsiz yo'qoladi | Qoralama saqlash yoki tasdiqlash |
| S29-09 | Duplicate submission prevention | ⚪ UNVERIFIED | kod: QuickCreate.vue:71; RequestForm.vue:46; TaskDetail.vue:146 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S29-10 | Inbox: Yangi so'rovlar yo'q. | ⚪ UNVERIFIED | kod: TaskListView.vue:35; uz.po:826-827 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S29-11 | Today: Bugungi vazifalar bajarildi. | ✅ PASS | [MISC] | — | — |
| S29-12 | My Requests: Hozircha so'rovlar mavjud emas. | ⚪ UNVERIFIED | kod: RequestsHome.vue:124; uz.po:850-851 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S29-13 | Concise helpful feedback | ⚪ UNVERIFIED | kod: | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S29-14 | No raw tracebacks | 🔴 BROKEN | [ATT] buzuq PDF → toastda "PdfStreamError" xom xatosi; yuklash xatosida server matni; kod: src/lib/api.ts:26-45,95-101; api/tasks.py:573-575 | Xom texnik xatolar foydalanuvchiga chiqadi | A-13 |

#### 30 Bosqichlar

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S30-01 | Incremental phases 1-6 | ⚫ N/A | Bosqichlar jarayon, natija emas; kod: process requirement | — | — |
| S30-02 | Backend automated tests | ✅ PASS | [BT] 22/22 | — | — |
| S30-03 | Frontend tests | 🟡 PARTIAL | [FT] vitest 22/22; kod: src/__tests__/ (attachments 3, lib 16, shell 3) | TaskList, Board, Calendar, FilterBar uchun test yo'q | — |
| S30-04 | Permission tests | ✅ PASS | [BT] 11, 12, 13, 14, 16 | — | — |
| S30-05 | Mobile responsiveness tests | ❌ MISSING | —; kod: searched for playwright/cypress/viewport tests: none | Avtomatik mobil test yo'q (bu auditda qo'lda/skript bilan tekshirildi) | — |
| S30-06 | Integration tests | 🟡 PARTIAL | Bu auditdagi brauzer skriptlari repoda emas; kod: test_workflow.py (API-level) | Repoda HTTP/brauzer E2E yo'q | Skriptlarni testga aylantirish |
| S30-07 | Performance review | 🟡 PARTIAL | Bu audit [BENCH] [HTTP] [PERF]; kod: ft/tests/benchmark.py | — | — |
| S30-08 | Accessibility review | 🟡 PARTIAL | [TOUR]; kod: no axe/Lighthouse artefacts | Kontrast, ARIA kamchiliklari (F-42), taymer tugmasida aria-label yo'q | — |
| S30-09 | Visual design review | ✅ PASS | Bu audit | — | — |
| S30-10 | Production build | ✅ PASS | [FT] build | — | — |
| S30-11 | Documentation | ✅ PASS | 7 ta hujjat bor | Repoda emas | A-01 |
| S30-12 | Explain features not implemented | 🟡 PARTIAL | statik; kod: grep "limitation" in *.md: none | Tushirib qoldirilganlar ro'yxati yo'q | — |

#### 31 Vizual QA

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S31-01 | Developer Inbox | ✅ PASS | flowtask-audit/tour-dev.a-*.png | — | — |
| S31-02 | Employee homepage | ✅ PASS | flowtask-audit/e2e-01-emp-home.png | — | — |
| S31-03 | Task list | ✅ PASS | flowtask-audit/board-dev.png | — | — |
| S31-04 | New Task dialog | ✅ PASS | [ATT] skrinshotlar | — | — |
| S31-05 | Task drawer | ✅ PASS | flowtask-audit/e2e-11-dev-drawer-files.png | — | — |
| S31-06 | Kanban | ✅ PASS | flowtask-audit/board-dev.png | — | — |
| S31-07 | Calendar | ✅ PASS | flowtask-audit/calendar-*.png | — | — |
| S31-08 | Mobile layout | ✅ PASS | flowtask-audit/tour-*-360-*.png | — | — |
| S31-09 | Light mode | ✅ PASS | [TOUR] | — | — |
| S31-10 | Dark mode | ✅ PASS | flowtask-audit/tour-dev.a-dark-*.png | — | — |
| S31-11 | Long titles / large data / hover / empty states reviewed | 🟡 PARTIAL | [TOUR]; kod: TaskRow.vue:76 (truncate) | Uzun sarlavha va 10k ma'lumot UI'da ko'zdan kechirilmadi | — |

#### 32 Majburiy test holatlari

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S32-01 | Employee creates task | ✅ PASS | [E2E] + [BT] | — | — |
| S32-02 | Developer receives task | ✅ PASS | [E2E] + [BT] | — | — |
| S32-03 | Developer accepts and assigns | ✅ PASS | [E2E] + [BT] | — | — |
| S32-04 | Developer changes priority | ✅ PASS | [E2E] + [BT] | — | — |
| S32-05 | Developer requests clarification | ✅ PASS | [E2E] + [BT] | — | — |
| S32-06 | Employee replies with attachment | ✅ PASS | [E2E] + [BT] | — | — |
| S32-07 | Developer completes | ✅ PASS | [E2E] + [BT] | — | — |
| S32-08 | Employee confirms | ✅ PASS | [E2E] + [BT] | — | — |
| S32-09 | Employee requests reopening | ✅ PASS | [E2E] + [BT] | — | — |
| S32-10 | Developer reopens | ✅ PASS | [E2E] + [BT] | — | — |
| S32-11 | No access to another employee's task | ✅ PASS | [PERM] + [BT] | — | — |
| S32-12 | No access to internal notes | ✅ PASS | [PERM] + [BT] | — | — |
| S32-13 | Unauthorized users cannot download private files | ✅ PASS | [PERM] haqiqiy yuklab olish so'rovi: 403 | — | — |
| S32-14 | Personal tasks stay private | ✅ PASS | [PERM] + [BT] | — | — |
| S32-15 | Status changes recorded | ✅ PASS | [E2E] + [BT] | — | — |
| S32-16 | Notifications only to authorized users | ✅ PASS | [E2E] haqiqiy xodimlarga 0 ta xabar | — | — |
| S32-17 | Timer survives browser refresh | ✅ PASS | [E2E] brauzer refresh'dan keyin taymer davom etdi | — | — |
| S32-18 | Simultaneous edits not overwritten | 🟡 PARTIAL | [PERM] eski modified → 417; kod: test_workflow.py:292-298 | Tez ketma-ket tahrirda yolg'on ziddiyat; modified'siz yozuv qabul qilinadi | A-08 |
| S32-19 | Kanban changes persist after reload | ✅ PASS | [BOARD] reload'dan keyin saqlandi | — | — |
| S32-20 | Direct task URLs work | ✅ PASS | [PERM] | — | — |
| S32-21 | Test data only in dev environment | ✅ PASS | Faqat lokal dev saytda, test foydalanuvchilar bilan | — | — |
| S32-22 | No demo tasks in production | ✅ PASS | Prodga hech narsa yozilmadi | — | — |

#### 33 Hujjatlar

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S33-01 | README.md | ✅ PASS | fayl bor | — | — |
| S33-02 | INSTALLATION.md | ✅ PASS | fayl bor | — | — |
| S33-03 | ARCHITECTURE.md | ✅ PASS | fayl bor | — | — |
| S33-04 | PERMISSIONS.md | ✅ PASS | fayl bor | — | — |
| S33-05 | DEVELOPMENT.md | ✅ PASS | fayl bor | — | — |
| S33-06 | DEPLOYMENT.md | ✅ PASS | fayl bor | — | — |
| S33-07 | CHANGELOG.md | ✅ PASS | fayl bor | — | — |
| S33-08 | Installation commands | ⚪ UNVERIFIED | kod: app/INSTALLATION.md:17-27 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S33-09 | Required dependencies | ⚪ UNVERIFIED | kod: app/INSTALLATION.md:3-15 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S33-10 | Supported Frappe versions | ⚪ UNVERIFIED | kod: app/INSTALLATION.md:7; README.md:11 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S33-11 | Frontend dev commands | ⚪ UNVERIFIED | kod: app/DEVELOPMENT.md:25-38 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S33-12 | Production build commands | ⚪ UNVERIFIED | kod: app/DEVELOPMENT.md:39-56 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S33-13 | Migration instructions | ⚪ UNVERIFIED | kod: app/DEPLOYMENT.md:60-74 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S33-14 | Role configuration | ⚪ UNVERIFIED | kod: app/INSTALLATION.md:34-47 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S33-15 | Default developer configuration | ⚪ UNVERIFIED | kod: app/INSTALLATION.md:48-64 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S33-16 | Background job requirements | ⚪ UNVERIFIED | kod: app/DEPLOYMENT.md:8-32 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S33-17 | Backup and recovery | ⚪ UNVERIFIED | kod: app/DEPLOYMENT.md:84-108 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S33-18 | Upgrade procedure | ⚪ UNVERIFIED | kod: app/DEPLOYMENT.md:60-83 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S33-19 | Uninstallation considerations | ⚪ UNVERIFIED | kod: app/INSTALLATION.md:75; DEPLOYMENT.md:109-121 | Kod bor, lekin bu auditda ishlatib tekshirilmadi | Brauzerda yoki serverda tekshirish |
| S33-20 | Short Uzbek guide for employees and developers | ✅ PASS | QOLLANMA.md | — | — |
| S33-21 | Docs and code actually in the app repository | 🔴 BROKEN | [GIT] 6/7 hujjat, locale, tests, frontend manbalari untracked; kod: `git status` (read-only) | Hujjatlar va kod repoda yo'q | A-01 |
| S33-22 | Docs match the code | 🟡 PARTIAL | statik: 12 ta qarama-qarshilik; kod: see "Docs vs code" below | Hujjat kodga to'liq mos emas | 11-bo'lim |

#### 34 Tayyorlik mezoni

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S34-01 | Custom app created | ✅ PASS | ilova bor | — | — |
| S34-02 | Frontend builds | ✅ PASS | [FT] yarn build: 2417 modul, 763 ms | — | — |
| S34-03 | Backend works on v16 | ✅ PASS | [BT] | — | — |
| S34-04 | Migrations succeed | ⚪ UNVERIFIED | DocTypelar bazada bor | Bu auditda migrate qayta ishga tushirilmadi (butun saytga ta'sir qiladi) | Toza saytda tekshirish |
| S34-05 | Authentication works | ✅ PASS | [PERM] | — | — |
| S34-06 | Role permissions enforced | ✅ PASS | [PERM] | — | — |
| S34-07 | Employees submit and track | ✅ PASS | [E2E] | — | — |
| S34-08 | Developers manage tasks | 🟡 PARTIAL | [E2E]; kod: see S13-06, S13-07, S14-18, S14-19 | Kiruvchida muddat/loyiha, jamoa, ommaviy tozalash yo'q | — |
| S34-09 | Core workflows end to end | ✅ PASS | [E2E] 32 qadam | — | — |
| S34-10 | Data persists after refresh | ✅ PASS | [E2E] [BOARD] | — | — |
| S34-11 | Mobile usable | 🟡 PARTIAL | [TOUR] | Telefonda kichik nishonlar | F-20 |
| S34-12 | Light and dark themes work | ✅ PASS | [TOUR] | — | — |
| S34-13 | No critical console errors | ✅ PASS | [E2E] [TOUR] konsolda xato yo'q (faqat kutilgan 417 loglar) | — | — |
| S34-14 | No unrelated files modified | 🟡 PARTIAL | [GIT] boshqa ilovalarga tegilmagan; kod: `git status`: frontend/node_modules/.yarn-integrity, flowtask/__pycache__/hooks.cpython-314.pyc modified and tracked | node_modules va .pyc repoda | A-01 |
| S34-15 | Tests executed and documented | ✅ PASS | Bu hujjat | — | — |
| S34-16 | Installation docs complete | 🟡 PARTIAL | INSTALLATION.md bor; kod: app/INSTALLATION.md | Ko'rsatmalar repoda yo'q fayllarga tayanadi | A-01 |
| S34-17 | No claims for untested/unimplemented behaviour | 🟡 PARTIAL | —; kod: see "Docs vs code" | Avvalgi hisobot fayl biriktirishni tayyor degan edi, xato bo'ldi; bu auditda yana 9 ta P1 topildi | — |

#### 35 Yakuniy hisobot

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S35-01 | Final delivery report (13 items) | ⚫ N/A | Ushbu hisobot; kod: chat deliverable, not code | — | — |

#### 36 Keyingi so'rovlar va audit talablari

| ID | Talab | Holat | Dalil | Muammo | Kerakli amal |
|---|---|---|---|---|---|
| S36-01 | Xodim "Yangi so'rov": PNG, JPG, PDF, XLSX, DOCX | ✅ PASS | [E2E] [ATT] | — | — |
| S36-02 | Xodim "Yangi so'rov": WEBP, ZIP, HEIC | 🔴 BROKEN | [ATT] server rad etdi: "faqat JPG, PNG, GIF, PDF, TXT, CSV yoki Microsoft hujjatlari"; so'rov baribir yaratildi, fayl yo'qoldi | Xodim telefon/WEBP rasmlarini yubora olmaydi | A-05 |
| S36-03 | Dasturchi "Yangi vazifa": skrinshot joylash va WEBP | ✅ PASS | [ATT] FT-00010 | — | — |
| S36-04 | Rahbar "Yangi vazifa": PDF | ✅ PASS | [ATT] FT-00011 | — | — |
| S36-05 | Mavjud vazifa (drawer va to'liq sahifa): fayl qo'shish, foiz ko'rsatkichi | ✅ PASS | [ATT] | — | — |
| S36-06 | Izohga fayl | 🟡 PARTIAL | [PERM] izohga skrinshot qo'shildi | Izoh oynasida sudrash yo'q, oldindan ko'rish yo'q (faqat nom), yiqilsa fayl yo'qoladi (F-12) | F-12 |
| S36-07 | Ichki eslatmaga fayl | ✅ PASS | [PERM] ichki-maxfiy.txt: xodim 403, dev.b 200 | — | — |
| S36-08 | Faylni sudrab tashlash | ⚪ UNVERIFIED | — | Haqiqiy fayl drag CDP bilan sinalmadi | Qo'lda tekshirish |
| S36-09 | Ctrl+V skrinshot | ✅ PASS | [E2E] [ATT] | — | — |
| S36-10 | Cmd+V (macOS) | ⚫ N/A | macOS muhiti yo'q | — | — |
| S36-11 | Bir nechta skrinshot va fayl | ✅ PASS | [ATT] | — | — |
| S36-12 | Unicode, o'zbekcha, ruscha, bo'shliqli nomlar | ✅ PASS | [ATT] "o'zbekcha rasm – yangi.png", "Отчёт за декабрь.xlsx"; yuklashda filename* to'g'ri | — | — |
| S36-13 | Bir xil nomli fayllar | ✅ PASS | [ATT] ikkalasi saqlandi | — | — |
| S36-14 | Yuborishdan oldin olib tashlash | ✅ PASS | [ATT] | — | — |
| S36-15 | Yuklashni bekor qilish | ❌ MISSING | — | Yuklash paytida bekor qilish tugmasi yo'q (asl specda talab qilinmagan) | Tavsiya |
| S36-16 | Yuklash yiqilsa: fayl saqlanib, qayta urinish | 🔴 BROKEN | [ATT] so'rov yaratildi, fayl jimgina yo'qoldi, oyna yopildi, qayta urinish yo'q | Fayl yo'qoladi | A-06 |
| S36-17 | Yiqilgan yuklashdan "yetim" File yozuvi qolmasligi | ✅ PASS | [ATT] File 43→43 | — | — |
| S36-18 | Hajm chegarasi 25 MB | ✅ PASS | [ATT] 30 MB rad etildi, toast; 12 MB haqiqiy PDF yuklandi | — | — |
| S36-19 | Yuklash jarayoni ko'rsatkichi | 🟡 PARTIAL | [ATT] Fayllar bo'limida bor | "Yangi so'rov"/"Yangi vazifa" oynalarida yo'q | Ko'rsatkich qo'shish |
| S36-20 | Refresh'dan keyin fayl saqlanishi | ✅ PASS | [ATT] | — | — |
| S36-21 | Faylni yuklab olish | ✅ PASS | [ATT] 200, to'g'ri nom | — | — |
| S36-22 | Rasmni oldindan ko'rish (kichik rasm) | ✅ PASS | [ATT] | — | — |
| S36-23 | To'liq ekranli rasm ko'rish (zoom, oldingi/keyingi, Esc) | ❌ MISSING | — | Yo'q: rasm yangi tabda ochiladi (asl specda yo'q, tavsiya) | F-33 |
| S36-24 | Telefonda fayl tanlash | ⚪ UNVERIFIED | — | Haqiqiy telefonda sinalmadi | — |
| S36-25 | Buzuq PDF | 🔴 BROKEN | [ATT] 500 PdfStreamError, xom xato | A-13 | A-13 |
| S36-26 | Arxivlangan vazifalar filtrsiz ro'yxatda ko'rinmasligi | 🔴 BROKEN | [MISC] F-15: FT-00011 "Barcha vazifalar"da chiqdi | Arxiv aralashib ketadi | A-12 |
| S36-27 | Nazorat ro'yxatini tez belgilash | 🔴 BROKEN | [F03] 300 ms tarmoq kechikishida 2-belgi 417 bilan yo'qoldi | Ish yo'qoladi | A-08 |
| S36-28 | System Manager avtomatik FlowTask Manager emas | 🟡 PARTIAL | statik B-01 | Har bir System Manager hamma so'rovni, ichki eslatmani, vaqtni ko'radi | A-07 |
| S36-29 | Bitta sahifada xodim tizimdan chiqa olishi | ❌ MISSING | [TOUR] | "Chiqish" yo'q | A-17 |
| S36-30 | Konsolda xato yo'qligi (5 rol) | ✅ PASS | [E2E] [TOUR] | — | — |

---

## B ilova — kod o'qib topilgan, ishlatib tasdiqlanmagan topilmalar

Bular reviewer'lar kodni o'qib topgan xatolar. Bu audit ularni takrorlamagan. Ular ehtimoliy, lekin dalil kodda.

| ID | Daraja | Qisqacha | Fayl |
|---|---|---|---|
| B-05 | P2 | Realtime `list_update` hamma vazifa/izoh ID'lari va harakat qilganning email'ini obunachi xodimga yuboradi | `flowtask/notify.py` |
| B-07 | P2 | Tayinlashda jamoa tekshirilmaydi; kuzatuvchi dasturchi boshqa jamoa vazifasini tahrirlaydi | `flowtask/permissions.py` |
| B-08 | P2 | Qabul qilib boshqaga biriktirishda yangi mas'ulga ikki xabar | `flowtask/notify.py` |
| B-09 | P2 | Muddat o'zgarsa eslatmalar qayta yoqilmaydi | `flowtask/reminders.py` |
| B-10 | P2 | Standart mas'ul o'chirilgan bo'lsa, yangi so'rov hech kimga bormaydi | `flowtask/notify.py` |
| B-11 | P2 | `move_task` teng rank'da cheksiz rekursiya | `flowtask/api/tasks.py` |
| B-12 | P2 | `activity_feed` `start` cheklanmagan | `flowtask/api/activity.py` |
| B-13 | P2 | Ko'p xavfsizlikka oid o'zgarishlar tarixga yozilmaydi | turli |
| B-14 | P2 | Ziddiyat tekshiruvi faqat ayrim yo'llarda | `flowtask/api/tasks.py` |
| F-04 | P2 | Tanlagich ichida Esc butun oynani yopib, kiritilganni yo'qotadi | `Dialog.vue`, `Popover.vue` |
| F-05 | P2 | Ro'yxat tezkor tugmalari popover/drawer/oynalarga sizib o'tadi | `TaskList.vue` |
| F-06 | P2 | Vazifani ochish/yopish ro'yxatni qayta yuklaydi va tanlovni tozalaydi | `useListState.ts` |
| F-07 | P2 | Qidiruv debounce qilinmagan, har filtr ikki marta so'raladi | `useListState.ts` |
| F-08 | P2 | Ommaviy amallar qiymatni tozalay olmaydi va "To Do" qo'ya olmaydi | `BulkBar.vue` |
| F-09 | P2 | Sevimli saqlangan ko'rinishni olib tashlab/o'chirib bo'lmaydi | `Sidebar.vue` |
| F-10, F-11 | P2 | Bir nechta sahifada xato holati va "Qayta urinish" yo'q; hisobot skeleti xatoda tugamaydi | `views/*` |
| F-12 | P2 | Izoh fayllari to'liq emas, yiqilsa yo'qoladi | `Composer.vue` |
| F-13 | P2 | O'chirish va ikkinchi darajali amallar touch va klaviaturada yo'q | `Attachments.vue`, `TaskRow.vue` |
| F-14 | P2 | Doskaning "Bajarildi" ustuniga tez qo'shish boshqa holat yaratadi | `Board.vue` |
| F-16 | P2 | Sessiya tugashi va eski CSRF token qayta ishlanmaydi | `lib/api.ts` |
| F-17 | P2 | Sozlama saqlash xatosi jim o'tadi | `stores/session.ts` |
| F-18 | P2 | Filtrda "Bajarilgan" va "Teglar" yo'q | `FilterBar.vue` |
| F-21 | P2 | Cheksiz aylantirish to'xtab qolishi mumkin, "Yana ko'rsatish" yo'q | `TaskList.vue` |
| F-22 … F-52 | P3 | 31 ta kichik kamchilik: drawer fokusi, kirill klaviaturasida tezkor tugmalar ishlamaydi (F-23), ko'plik shakllari, xom ISO sanalar, kirill/HEIC preview, doska robustligi, eskirgan "bugun", ARIA, xodim kuzatuvchi ro'yxati (F-52) va boshqalar | frontend |
| B-17 … B-35 | P3 | 19 ta kichik kamchilik: sababsiz bekor qilish, `bulk_update` savepoint'siz, o'chirish, install/uninstall bo'shliqlari, N+1, indekslar, realtime port mantig'i, build takrorlanuvchanligi va boshqalar | backend |

**Hech narsa qilmaydigan 17 ta boshqaruv:**
1. Ommaviy Holat → "Bajarilishi kerak";
2. Ommaviy Mas'ul → "Mas'ulsiz";
3. Ommaviy Loyiha → "Loyihasiz";
4. Ommaviy Muddat → tozalash;
5. Quick Create holati "Bajarildi/Bekor qilindi";
6. Doska "Bajarildi" ustunidagi +;
7. Holat tanlagichidagi "1–7" maslahatlari;
8. Shift+X;
9. "/" (FilterBar'siz sahifalarda);
10. Saqlangan ko'rinishni sevimlidan olib tashlash;
11. "Bajarilgan" va teg filtri chiplari;
12. Yiqilgandan keyin xuddi shu faylni qayta tanlash;
13. Tavsif/sarlavhaga skrinshot joylash;
14. Saqlash xatosida ham "saqlandi" ko'rinadigan sozlamalar;
15. Mobil "Vazifalarim" hisoblagichi (doim 0);
16. Kiruvchida "Qabul qilish" va "O'zimga olish" bir xil ish qiladi;
17. Belgilangan qatorda Enter fokusdagi tugmani emas, vazifani ochadi.

**Hujjat va kod orasidagi 12 ta qarama-qarshilik:**
1. "Qabul qilish muhimlik, muddat va loyihani qo'yadi": UI faqat mas'ulni yuboradi.
2. "Ro'yxatda muddat va loyihani tahrirlash": bo'sh qiymatda tugma yo'q.
3. "Loyiha belgisi, egasi, jamoasi, boshlanish sanasi": formada yo'q.
4. "Shaxsiy vazifa mas'ul qilingan odamga ko'rinadi": mas'ul faqat egasi bo'la oladi.
5. "Eslatmalar har kuni bir marta": aslida umrida bir marta.
6. "Eski versiya saqlanmaydi": `bulk_update`, `reorder_day`, `set_tags` da tekshiruv yo'q.
7. "/" qidiruvi: faqat FilterBar sahifalarida.
8. Shift+X: ishlamaydi.
9. "Drawer sanalarni ko'rsatadi": faqat muddat.
10. "Jamoa va sanalarni o'zgartirish": UI yo'q.
11. "Gitdan o'rnatish ishlaydi": A-01.
12. "Xodim holat filtrlari": faqat Faol/Bajarilgan/Barchasi.
