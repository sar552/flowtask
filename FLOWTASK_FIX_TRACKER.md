# FlowTask — tuzatishlar jadvali

**Sana:** 2026-12-21. **Muhit:** faqat lokal (lokal dev sayt, Frappe 16.60.1). Prod (prod sayti) ga tegilmadi. Commit va push qilinmadi.

**Manba:** [FLOWTASK_FINAL_AUDIT.md](FLOWTASK_FINAL_AUDIT.md). Unda A-01…A-21 (tasdiqlangan xatolar), B ilova (backend, B-01…B-35), frontend ro'yxati (F-01…F-52), ishlamaydigan 17 ta boshqaruv va hujjat bilan kod orasidagi 12 ta qarama-qarshilik bor. Bu faylda har biri alohida yozilgan. Natijaning umumiy ko'rinishi [FLOWTASK_POST_FIX_AUDIT.md](FLOWTASK_POST_FIX_AUDIT.md) da.

**Holat belgilari:**

| Belgi | Ma'nosi |
|---|---|
| ✅ | Tuzatildi: sabab topildi, kod o'zgardi, test yozildi va tekshirildi |
| 📄 | Qaror: kod o'zgarmadi yoki ataylab shunday qoldirildi; qaror hujjatda yozilgan |
| 🟡 | Qisman: asosiy qismi tuzatildi, qolgani "Qolgan" qatorida |
| ⏳ | Lokal tayyor, foydalanuvchining commit'ini kutadi |

**Test nomlari:** `BE` — backend test (`flowtask/tests/`), `FE` — vitest (`frontend/src/__tests__/`), `BR` — haqiqiy brauzerda 5 ta test foydalanuvchi bilan ishlatilgan skript. BR skriptlari repoda yo'q; natija fayllari va skrinshotlar `~/flowtask-audit/2026-12-21/` da.

"Qizil → yashil" degani: test avval xato kodda yiqildi, tuzatishdan keyin o'tdi. "Mutatsiya" degani: tuzatish ataylab qaytarib olinganda test yiqildi, keyin fayl qayta tiklandi.

---

## 1. Umumiy jadval

| ID | Ust. | Muammo | Holat |
|---|---|---|---|
| A-01 | P0 | Git repodan ilovani o'rnatib bo'lmaydi | ⏳ |
| A-02 | P1 | Shaxsiy vazifaning kichik vazifasi hammaga ochiq | ✅ |
| A-03 | P1 | Ichki eslatma matni ochiq izoh oynasiga qaytadi | ✅ |
| A-04 | P1 | 24 soatdan uzun taymer to'xtamaydi | ✅ |
| A-05 | P1 | Xodim WEBP, HEIC, ZIP yuklay olmaydi | ✅ |
| A-06 | P1 | Yiqilgan yuklash faylni yo'qotadi, qayta urinish yo'q | ✅ |
| A-07 | P1 | System Manager avtomatik FlowTask rahbari | ✅ |
| A-08 | P1 | Tez ketma-ket saqlashda yolg'on ziddiyat | ✅ |
| A-09 | P1 | Xodim REST orqali himoyalangan maydonni o'zgartiradi | ✅ |
| A-10 | P2 | Xodim so'rovini Shaxsiy qilib yashirish | ✅ |
| A-11 | P2 | Boshqaning faylini iz qoldirmay o'chirish | ✅ |
| A-12 | P2 | Arxivlangan vazifalar filtrsiz ro'yxatda | ✅ |
| A-13 | P2 | Foydalanuvchiga xom texnik xato | ✅ |
| A-14 | P2 | Kiruvchidan muddat va loyiha qo'yib bo'lmaydi | ✅ |
| A-15 | P2 | Kelajak sanali vaqt yozuvi qabul qilinadi | ✅ |
| A-16 | P2 | "Chiqish" tugmasi yo'q | ✅ |
| A-17 | P2 | Telefonda boshqaruvlar kichik | ✅ |
| A-18 | P2 | Matn kontrasti past | ✅ |
| A-19 | P3 | "Umumiy vazifa" belgisi checkbox'ga o'xshaydi | ✅ |
| A-20 | P3 | Bekor qilishda sabab majburiy emas | ✅ |
| A-21 | P3 | Ortiqcha so'rovlar | ✅ |
| N-01 | P1 | Test ma'lumotlari lokal saytga yozilib qolgan | ✅ |
| N-02 | P1 | Ro'yxat yangilanganda nazorat ro'yxati bandlari yo'qoladi | ✅ |
| N-03 | P2 | Kichik vazifa umumiy Kiruvchi'ga tushadi | ✅ |
| N-04 | P3 | Frappe 17 olib tashlaydigan `limit_page_length` | ✅ |
| N-05 | P2 | Server rad etgan fayl uchun foydasiz "Qayta urinish" | ✅ |
| N-06 | P3 | Rad etilgan tur haqidagi o'zbekcha xabar noto'g'ri | ✅ |
| N-07 | P3 | Doskada klaviatura bilan surilgan karta fokusni yo'qotadi (testda) | ✅ |
| N-08 | P3 | Sahifa sarlavhasi 22 px emas | ✅ |
| N-09 | P2 | `?layout=board` My Tasks'da butun ish joyini ko'rsatadi | ✅ |
| N-10 | P2 | 148 ta matn tarjimasiz | ✅ |
| N-11 | P3 | Holat so'zlari (sariq, yashil) kontrasti past | ✅ |
| N-12 | P3 | Hujjat: o'chirish qoidasi koddan farq qiladi | ✅ |
| N-13 | P3 | Hujjat: Frappe'ning qaysi qismlari almashtirilgani yozilmagan | ✅ |
| N-14 | P3 | Uch tuzatishning testi yo'q edi (F-04, F-08, F-25) | ✅ |
| N-15 | P3 | Audit qoldig'i: 5 ta Contact, 40 ta Deleted Document | ✅ |
| B-01 … B-35 | | Backend ilovasi, 3-bo'lim | 30 ✅, 3 🟡 (B-20, B-31, B-34), 2 📄 (B-25, B-33) |
| F-01 … F-52 | | Frontend ro'yxati, 4-bo'lim | 51 ✅, 1 🟡 (F-44) |
| C-01 … C-17 | | Ishlamaydigan 17 ta boshqaruv, 5-bo'lim | 17 ✅ (C-05 da "Bekor qilindi" ataylab yo'q, 📄) |
| D-01 … D-12 | | Hujjat va kod orasidagi 12 ta farq, 6-bo'lim | 11 ✅, 1 ⏳ (D-11 = A-01) |

---

## 2. A va N bandlari (batafsil)

### A-01 · P0 · Git repodan ilovani o'rnatib bo'lmaydi — ⏳
- **Muammo:** asosiy kod (router, views, testlar, tarjimalar, hujjatlar, root `package.json`) commit qilinmagan edi. O'rniga `frontend/node_modules` (9 481 fayl) va 3 ta `.pyc` commit qilingan edi.
- **Root cause:** birinchi commit `.gitignore` bo'lmagan holda qilingan; keyingi fayllar git'ga qo'shilmagan.
- **Yechim:**
  - `git rm -r --cached frontend/node_modules` va 3 ta `.pyc`: git kuzatuvidan chiqarildi, diskda qoldi (135 ta papka joyida).
  - `.gitignore` tekshirildi: `node_modules`, `__pycache__`, `*.pyc`, yig'ilgan `public/frontend` va `www/flowtask.html` kiritilgan.
  - Yangi fayllar ro'yxat bo'yicha ko'rib chiqildi va nomi bilan qo'shildi (`git add -A` ishlatilmadi). Oldindan staged begona o'zgarish yo'q edi.
- **Fayllar:** `.gitignore`, root `package.json` (`postinstall` endi `--frozen-lockfile --production=false`), hamma yangi manba fayllar.
- **Tekshiruv:** staged holatdan alohida papkaga nusxa olindi (`git checkout-index -a`) va o'sha nusxadan: `yarn install --frozen-lockfile` → build → `vue-tsc` (0 xato) → vitest → `i18n:check` (656/656) → `compileall` → 15 ta DocType JSON. Hammasi o'tdi (2026-12-21, F-04/F-08/F-25 testlari qo'shilishidan oldin; ular keyin ham to'liq to'plamda o'tdi).
- **Holat:** lokal tayyor. **Remote repo commit va push qilinmaguncha eski holatda.** Buyruqlar POST_FIX_AUDIT'da.

### A-02 · P1 · Shaxsiy vazifaning kichik vazifasi hammaga ochiq — ✅
- **Root cause:** `_validate_parent` ota vazifaning `visibility` sini o'tkazmasdi; `Subtasks.vue` uni yubormasdi, DocType default'i `Standard`.
- **Yechim:** `flowtask_task.py`: Private otaning kichik vazifasi ham Private va o'sha egada; ota Private bo'lsa, kichik vazifalari ham Private bo'ladi; boshqalarning kichik vazifasi bor otani Private qilib bo'lmaydi; o'qib bo'lmaydigan vazifa ostiga kichik vazifa ilib bo'lmaydi.
- **Fayllar:** `flowtask/flowtask/doctype/flowtask_task/flowtask_task.py`, `frontend/src/components/task/Subtasks.vue`.
- **Regression test:** BE `TestPrivacy.test_subtask_of_personal_task_is_private`, `test_making_parent_private_makes_subtasks_private`, `test_private_parent_with_other_peoples_subtasks_cannot_go_private`, `test_cannot_hang_subtask_under_unreadable_task`.
- **Dalil:** BR `perm_post`: shaxsiy vazifani faqat egasi qidiruvda topadi (dev.b va rahbar topmaydi).

### A-03 · P1 · Ichki eslatma matni ochiq izoh oynasiga qaytadi — ✅
- **Root cause:** qoralama kaliti rejimga bog'liq edi; yuborilganda faqat joriy kalit tozalanardi; rejim almashganda matn ko'chmasdi.
- **Yechim:** `Composer.vue`: qoralama foydalanuvchi + vazifa + rejim bo'yicha; rejim almashsa matn yangi kalitga ko'chadi, eskisi o'chadi; yuborilganda ikkalasi tozalanadi.
- **Regression test:** FE `uploads.test.ts` → "an internal note never shows up in the public comment box", "switching a typed comment to internal takes the text along", "drafts belong to one user and one task".
- **Dalil:** BR e2e3 27-qadam: xodim ichki eslatmani ko'rmaydi.

### A-04 · P1 · 24 soatdan uzun taymer to'xtamaydi — ✅
- **Root cause:** `validate` 1440 daqiqadan uzun yozuvni rad etardi; `start_timer` avval eskisini to'xtatadi, shuning uchun u ham yiqilardi; to'xtatish vazifani o'qish huquqini talab qilardi.
- **Yechim:** `api/time.py` `_stop` yozuvni 24 soatda cheklaydi va `needs_review` belgisini qo'yadi, hech qachon rad etmaydi; vazifaga kirish yo'qolgan bo'lsa ham o'z taymerini to'xtatish mumkin. Yangi `TimerReview.vue`: "Taymer 26 soat ishladi va to'xtatildi" + vaqtni tuzatish, "To'g'ri edi", "O'chirish". Qo'lda kiritilgan vaqt ishlab turgan taymer bilan ustma-ust tushsa ogohlantiradi.
- **Fayllar:** `flowtask/api/time.py`, `flowtask_time_entry.py`/`.json`, `frontend/src/stores/timer.ts`, `components/layout/TimerReview.vue`, `components/task/TimeTracker.vue`.
- **Regression test:** BE `TestTime.test_timer_over_a_day_still_stops_and_is_flagged`, `test_starting_another_timer_is_not_blocked_by_a_forgotten_one`, `test_flagged_entry_can_be_corrected`, `test_timer_stops_after_losing_access_to_the_task`, `test_manual_time_next_to_a_running_timer_is_flagged`; FE `timer-review.test.ts` (6).
- **Dalil:** hamma testlar qizil → yashil.

### A-05 · P1 · Xodim WEBP, HEIC, ZIP yuklay olmaydi — ✅
- **Root cause:** faqat FlowTask Requester roli bor foydalanuvchi "Website User"; Frappe `handler.upload_file` unga qisqa MIME ro'yxatini beradi. Rad etilgan fayl ham jimgina yo'qolardi.
- **Yechim:** FlowTask'ning o'z yuklash endpointi (`flowtask/api/files.py`, `flowtask/files.py`): vazifa yoki izohga ruxsatni tekshiradi; ilovaning ro'yxati (PNG, JPG, JPEG, WEBP, GIF, HEIC, HEIF, PDF, TXT, CSV, LOG, JSON, XLSX, XLS, DOCX, DOC, PPTX, ZIP va boshqalar) sayt siyosati bilan kesishadi (System Settings `allowed_file_extensions`, `max_file_size`); Frappe'ning global cheklovlari o'chirilmagan. Brauzer cheklovlarni boot'dan oladi. Ruxsat etilmagan fayl ro'yxatda sababi bilan qoladi.
- **Fayllar:** `flowtask/api/files.py`, `flowtask/files.py`, `frontend/src/lib/useUploads.ts`, `components/task/PendingFiles.vue`, `RequestForm.vue`, `QuickCreate.vue`, `Attachments.vue`, `Composer.vue`.
- **Regression test:** BE `TestFiles.test_requester_uploads_phone_and_archive_formats`, `test_dangerous_types_are_refused_with_a_clear_message`, `test_site_extension_policy_still_applies`, `test_cannot_attach_to_a_task_you_cannot_see`, `test_browser_learns_the_upload_limits`; FE `uploads.test.ts` "picking files" (5).
- **Dalil:** BR `att_post`: xodim formasida 11 ta ruxsatli tur + buzuq PDF + bir xil nomli fayl + 2 ta yopishtirilgan skrinshot; `.exe` va 30 MB aniq xabar bilan rad etildi va ekranda qoldi; hamma fayl private, nomlar saqlandi (o'zbekcha, kirillcha, bo'sh joyli, takroriy); begona xodim va tizimdan chiqqan foydalanuvchi 403 oladi.

### A-06 · P1 · Yiqilgan yuklash faylni yo'qotadi — ✅
- **Root cause:** `usePendingFiles` vazifa yaratilgandan keyin yiqilgan faylni tashlab yuborardi, oyna yopilardi.
- **Yechim:** `useUploads.ts`: har fayl alohida holatda (navbatda, yuklanmoqda + progress, yuklandi, yiqildi, rad etildi); yiqilgan fayl "Qayta urinish" bilan qoladi va **o'sha** vazifaga yuklanadi (yangi vazifa yaratilmaydi); qolgan fayllar yuklanaveradi; yuklashni bekor qilish mumkin; xodimning matni xato bo'lsa ham saqlanadi; so'rov haqidagi xabar fayllar yuklangandan keyin yuboriladi.
- **Regression test:** FE `uploads.test.ts` → "one failed file stays with its error; the others are uploaded", "retry sends the failed file again to the same document only", "shows progress and can cancel an upload", "creates the task once, holds the announcement until the files are up", "keeps the text and the files when the request cannot be created"; BE `TestNotifications.test_request_with_files_is_announced_after_the_upload`, `test_forgotten_deferred_request_is_swept`.
- **Dalil:** BR `att_dup` 4/4: bitta yuklash uzildi → so'rov bir marta yaratildi, qolgan fayllar saqlandi, uzilgani "Qayta urinish" bilan kutdi; Retry ikkinchi so'rov yaratmadi; "yetim" File yozuvi 0.
- **Qo'shimcha (talab bo'yicha):** rasm ko'ruvchi `ImageViewer.vue`: to'liq ekran, zoom, oldingi/keyingi (tugma va strelka), asl faylni yuklab olish, Escape, ikki barmoqli zoom. FE `viewer.test.ts` (7). Izohdagi rasmlar thumbnail: BR `att_post` 3a/3b.

### A-07 · P1 · System Manager avtomatik FlowTask rahbari — ✅
- **Root cause:** `permissions.py` System Manager'ga "manager" darajasini berardi; `staff_users()`, `people()` va realtime auditoriyasi ham uni hisoblardi.
- **Yechim:** daraja faqat FlowTask rollaridan olinadi. Administrator framework darajasidagi huquqini saqlaydi. System Manager Desk'dagi DocPerm'larini saqlaydi, lekin FlowTask'da vazifa, eslatma, vaqt ko'rmaydi. Haqiqiy foydalanuvchilarning rollari o'zgartirilmadi.
- **Regression test:** BE `TestPrivacy.test_system_manager_without_flowtask_role_has_no_access`, `test_system_manager_is_not_staff_or_triaged`, `test_administrator_keeps_framework_access`.
- **Eslatma:** FlowTask'dan foydalanadigan System Manager'larga **FlowTask Manager** rolini qo'lda berish kerak (INSTALLATION.md, PERMISSIONS.md).

### A-08 · P1 · Tez ketma-ket saqlashda yolg'on ziddiyat — ✅
- **Root cause:** ikkinchi so'rov birinchisining javobini kutmay eski `modified` bilan ketardi.
- **Yechim:** `stores/tasks.ts`: bitta vazifaga so'rovlar navbat bilan; har so'rov oldingi javobdagi `modified` ni oladi; rad etilgan o'zgarish faqat o'z maydonini qaytaradi. Haqiqiy parallel tahrir baribir rad etiladi. Ommaviy o'zgarish boshqa kishi o'zgartirgan vazifani o'tkazib yuboradi va aytadi; jamoa va loyiha saqlash ham `modified` yuboradi; teglar delta bilan o'zgaradi.
- **Regression test:** FE `saves.test.ts` (2, avval yo'q edi — audit uni "test bo'shlig'i" deb topdi), `uploads.test.ts` "saving one task quickly twice" (2); BE `test_18_simultaneous_edits_do_not_overwrite`, `TestLists.test_bulk_skips_rows_changed_by_someone_else`, `test_tags_change_by_delta_and_are_logged`, `TestMisc.test_team_save_refuses_a_stale_copy`, `test_project_save_refuses_a_stale_copy`.
- **Qolgan:** `modified` yubormaydigan to'g'ridan-to'g'ri API chaqiruvi oxirgi yozuv g'olib (ilova har doim yuboradi).

### A-09 · P1 · Xodim REST orqali himoyalangan maydonni o'zgartiradi — ✅
- **Root cause:** ruxsatli maydonlar ro'yxati faqat `update_task` API'da edi; `/api/resource` controller'dan o'tardi.
- **Yechim:** `FlowTaskTask.validate`: xodim har qanday yo'l bilan saqlasa ham (API, Desk, REST) faqat ruxsatli maydonlar o'zgaradi; `owner` va `creation` ni hech kim qayta yoza olmaydi; xodim yaratgan yozuvda faqat so'rov maydonlari qoladi; `department` har doim `requested_by` dan hisoblanadi.
- **Regression test:** BE `TestPrivacy.test_requester_cannot_change_department_through_rest_save`, `test_nobody_rewrites_owner_or_creation`, `test_requester_insert_keeps_only_request_fields`, `test_department_follows_requested_by`.
- **Eslatma:** `REQUESTER_FIELDS` (API, aniq xato qaytaradi) va `REQUESTER_EDITABLE` (controller, har qanday yo'l) — ataylab ikki qatlam.

### A-10 · P2 · Xodim so'rovini Shaxsiy qilib yashirish — ✅
- **Root cause:** faqat Private → Standard cheklangan edi.
- **Yechim:** ko'rinishni faqat o'z vazifasida, boshqa so'rovchi bo'lmasa o'zgartirish mumkin; har o'zgarish tarixga yoziladi. Panelda "Shaxsiy qilish / Jamoaga ko'rsatish" faqat ruxsat bo'lsa chiqadi.
- **Regression test:** BE `test_assignee_cannot_make_employee_request_private`, `test_visibility_change_is_logged`, `TestMatrixGaps.test_panel_says_who_may_make_a_task_personal`; FE `matrixGaps.test.ts` "task panel: visibility and parent after creation" (4).

### A-11 · P2 · Boshqaning faylini iz qoldirmay o'chirish — ✅
- **Root cause:** `remove_attachment` faqat vazifaga yozish huquqini tekshirardi; faollikka yozilmasdi.
- **Yechim:** faylni yuklagan odam yoki rahbar o'chiradi; xodim o'z faylini faqat triage'gacha (Inbox) o'chiradi; yuklash va o'chirish vazifa tarixida ko'rinadi. UI o'chirish tugmasini faqat server ruxsat bergan joyda ko'rsatadi.
- **Regression test:** BE `TestFiles.test_developer_cannot_delete_someone_elses_file`, `test_uploader_and_manager_can_delete`, `test_requester_removes_own_file_only_before_triage`, `test_upload_and_removal_are_in_the_task_history`, `test_task_files_say_which_are_pictures_and_who_may_delete`; FE `viewer.test.ts` "shows delete only where the server allows it".

### A-12 · P2 · Arxivlangan vazifalar filtrsiz ro'yxatda — ✅
- **Root cause:** `user_filters` filtr bo'sh bo'lsa erta qaytardi va `archived = 0` qoidasi o'tkazib yuborilardi.
- **Yechim:** arxiv qoidasi har doim qo'llanadi, faqat "Arxiv" filtrida olib tashlanadi.
- **Regression test:** BE `TestLists.test_archived_tasks_stay_out_of_every_list`.

### A-13 · P2 · Foydalanuvchiga xom texnik xato — ✅
- **Root cause:** buzuq PDF uchun server `PdfStreamError` ni 500 bilan qaytarardi; `bulk_update` `str(e)` ni qaytarardi.
- **Yechim:** fayl tekshiruvi tushunarli matn qaytaradi ("… ni o'qib bo'lmadi. U buzilgan bo'lishi mumkin"); ommaviy xatolar oddiy jumlalarga aylantiriladi (topilmadi va ruxsat yo'q bir xil so'z bilan, ID'larni taxmin qilib bo'lmasin); frontend server matnini sahifaga emas, alohida inert hujjatda matnga aylantiradi.
- **Regression test:** BE `TestFiles.test_broken_pdf_gets_a_readable_error`, `TestLists.test_bulk_errors_are_plain_words`, `test_bulk_reports_readable_errors_and_keeps_going`; FE `matrixGaps.test.ts` "server messages are read as text".

### A-14 · P2 · Kiruvchidan muddat va loyiha qo'yib bo'lmaydi — ✅
- **Root cause:** `DuePicker` va `ProjectPicker` bo'sh qiymatda tugma chiqarmasdi; Kiruvchi ustunlarida muddat va loyiha yo'q edi.
- **Yechim:** `show-empty`; `INBOX_COLUMNS` ga loyiha va muddat; "O'zimga olish" = qabul + menga tayinlash; "Qabul qilish…" formasi (mas'ul, muhimlik, muddat, loyiha).
- **Regression test:** FE `inbox.test.ts` (5).
- **Dalil:** BR `controls_post2`, skrinshot `ctl-16-accept-form.png`.

### A-15 · P2 · Kelajak sanali vaqt yozuvi — ✅
- **Yechim:** `api/time.py` bugundan keyingi sanani rad etadi (foydalanuvchi vaqt zonasida).
- **Regression test:** BE `TestTime.test_future_manual_entry_is_refused`, `test_manual_entry_still_limited_to_a_day`.

### A-16 · P2 · "Chiqish" yo'q — ✅
- **Yechim:** yon panel, telefon menyusi va header'dagi avatar menyusida "Chiqish" (`/api/method/logout`, keyin `/login`).
- **Regression test:** FE `account.test.ts` "every role has a Log out button that ends the session", `matrixGaps.test.ts` "shows the user avatar, with Settings and Log out behind it".
- **Dalil:** skrinshot `nf-account-menu.png`.

### A-17 · P2 · Telefonda boshqaruvlar kichik — ✅
- **Root cause:** 360 px da Kiruvchi'da 23 ta, panelda 43 ta, doskada 18 ta boshqaruv 32 px dan kichik; 4 tasi faqat sichqoncha bilan (hover) ko'rinardi.
- **Yechim:** `main.css` `@media (pointer: coarse)`: har tugma va havolaga kamida 44 px ko'rinmas bosish maydoni; menyu qatorlari 44 px; hover'ga bog'liq tugmalar faqat sichqonchali qurilmada yashiriladi.
- **Regression test:** FE `touch.test.ts` (6, qizil → yashil).
- **Dalil:** BR `hit` (360 px, touch emulyatsiyasi, `elementFromPoint` bilan bosish tekshiruvi).

### A-18 · P2 · Matn kontrasti past — ✅
- **Yechim:** `--text-3` yorug'da `#6e6e78`, qorong'ida `#8a8a93` (ikkalasi ≥ 4.5:1).
- **Regression test:** FE `theme.test.ts` (14 ta haqiqiy token juftligi; 6/14 yiqilardi; mutatsiya: eski rang qaytarilsa 3 ta yiqiladi).

### A-19 · P3 · "Umumiy vazifa" belgisi checkbox'ga o'xshaydi — ✅
- **Yechim:** belgi doira o'rniga clipboard; mavjud saytlar uchun patch `general_task_icon` (rahbar boshqa belgi tanlagan bo'lsa tegmaydi). Har tur belgisining o'qiladigan nomi bor.
- **Regression test:** FE `aria.test.ts` "every task type icon has a spoken name that is not its key".

### A-20 · P3 · Bekor qilishda sabab majburiy emas — ✅
- **Yechim:** vazifani boshqa kishi so'ragan bo'lsa, bekor qilishga sabab kerak: `update_task`, `move_task` (doska), `bulk_update` hammasida. Frontend sababni hamma joyda so'raydi (`lib/cancel.ts`); o'z vazifasida ixtiyoriy.
- **Regression test:** BE `TestLists.test_bulk_cancel_of_a_request_needs_a_reason`, `test_dragging_a_request_to_cancelled_needs_a_reason`; FE `cancel.test.ts` (5).

### A-21 · P3 · Ortiqcha so'rovlar — ✅
- **Root cause:** sahifa ochilganda 5 ta alohida so'rov; doskada har ustunga bitta `list_tasks`.
- **Yechim:** `www/flowtask.py` birinchi ekran ma'lumotini sahifa bilan birga yuboradi (boot); doska bitta `tasks.board` so'rovida (har ustun `list_tasks` bilan bir xil ruxsat qoidasida).
- **Regression test:** BE `TestLists.test_page_carries_the_first_screen_data`, `test_board_loads_every_column_in_one_request`; FE `startup.test.ts` (3).
- **Dalil:** birinchi ochilish 1 ta API so'rov (oldin 6); doska 2 ta (oldin 7). Ko'rsatkichlar POST_FIX_AUDIT'da.

### N-01 · P1 · Test ma'lumotlari lokal saytga yozilib qolgan — ✅
- **Topildi:** tuzatish bosqichida. Saytda FT-00003, 7 ta `fx-*@fix.flowtask.invalid` foydalanuvchi va `default_assignee` = test foydalanuvchi bor edi (yangi so'rovlar test foydalanuvchiga ketardi).
- **Root cause:** (1) bitta debug skript test sozlamasini runner'dan tashqarida ishga tushirdi, `reminders._remind` commit qildi; (2) Frappe `tabError Log` ni MyISAM'da saqlaydi, rollback uni o'chirmaydi; (3) audit brauzer so'rovlarining xatolari Redis'da kechiktirilgan va migrate paytida yozilgan.
- **Yechim:** tozalandi (zaxira 20261220_204236 dan `default_assignee` bo'sh qiymatga qaytarildi). `flowtask/tests/sandbox.py`: rollback, commit'ni rad etadi, test foydalanuvchilari oldindan bo'lsa ogohlantiradi, shu jarayon yozgan Error Log'larni aniq o'chiradi. `run.py` va `benchmark.py` undan foydalanadi.
- **Dalil:** har to'liq ishga tushirishda "removed the 3 row(s) this run wrote"; sayt: faqat FT-00001, FT-00002, seriya 2.

### N-02 · P1 · Ro'yxat yangilanganda nazorat ro'yxati bandlari yo'qoladi — ✅
- **Topildi:** 32 qadamli brauzer sinovida: 3 ta band yozildi, faqat oxirgisi saqlandi.
- **Root cause:** ro'yxat qayta yuklanganda keladigan sonlar (`checklist: [3, 1]`) ochiq paneldagi to'liq ro'yxatni ustidan yozardi; keyingi band shu buzilgan ro'yxat bilan saqlanardi.
- **Yechim:** `lib/counts.ts`: ro'yxat sonlari alohida maydonlarga (`checklist_counts`, `subtask_counts`, `file_count`); `stores/tasks.ts` ularni ajratadi; `TaskRow`, `Board`, `RequestsHome` yordamchi funksiyalardan o'qiydi.
- **Regression test:** FE `shapes.test.ts` (4; 3 tasi qizil → yashil).
- **Dalil:** BR e2e5: 3 band + 2 kichik vazifa Enter bilan yaratildi, belgilandi, qayta yuklangandan keyin ham joyida.

### N-03 · P2 · Kichik vazifa umumiy Kiruvchi'ga tushadi — ✅
- **Root cause:** `status` default'i `Inbox`, `Subtasks.vue` holat yubormaydi; dasturchining ish qadami xodim so'rovidek hamma dasturchining Kiruvchi'sida chiqardi.
- **Yechim:** `_validate_new`: kichik vazifa `To Do` bilan boshlanadi.
- **Regression test:** BE `TestCoverage.test_a_subtask_starts_as_planned_work_not_in_the_inbox` (qizil → yashil).
- **Qolgan:** boshqa saytlarda eski Inbox kichik vazifalar bo'lsa, patch kerak bo'ladi (lokalda yo'q).

### N-04 · P3 · `limit_page_length` (Frappe 17 olib tashlaydi) — ✅
- **Yechim:** `api/tasks.py` `tag_options` → `limit=2000`. AST skaneri boshqa `get_list`/`get_all` da eski argument topmadi. Backend `-W always` bilan ishga tushirildi: FlowTask'dan 0 ta deprecation ogohlantirishi.
- **Regression test:** BE `TestLists.test_tag_list_uses_no_paging_arguments_frappe_17_removes` (qizil → yashil).

### N-05 · P2 · Server rad etgan fayl uchun foydasiz "Qayta urinish" — ✅
- **Root cause:** "serverga yetmadi" va "server rad etdi" bitta holat edi.
- **Yechim:** yangi `rejected` holati (403/413/415/417): server sababi ko'rinadi, Retry yo'q, forma yopilmaydi.
- **Regression test:** FE `uploads.test.ts` "a file the server refuses keeps its reason without Retry".

### N-06 · P3 · Rad etilgan tur haqidagi xabar — ✅
- **Yechim:** "EXE fayllari ni biriktirib bo'lmaydi" → "EXE fayllari biriktirilmaydi. Ruxsat etilgan: …". BR `att_post` 1b.

### N-07 · P3 · Doskada karta fokusni yo'qotardi (test muhiti) — ✅
- **Root cause:** jsdom'da `CSS.escape` yo'q; `focusCard` xato berardi, test buni sezmasdi.
- **Yechim:** test yordamchisi `CSS.escape` ni beradi; test endi fokus kartada qolishini tekshiradi.

### N-08 · P3 · Sahifa sarlavhasi 22 px emas — ✅
- **Yechim:** kattaroq ekranda 22 px (telefonda 16 px). FE `matrixGaps.test.ts` (`sm:text-title`); skrinshot `ui-title-22.png`.

### N-09 · P2 · `?layout=board` boshqa sahifada butun ish joyini ko'rsatardi — ✅
- **Yechim:** doska faqat All Tasks va loyiha sahifasida. FE `matrixGaps.test.ts` "board layout from the URL" (2).

### N-10 · P2 · 148 ta matn tarjimasiz — ✅
- **Yechim:** uz/ru `.po` ga qo'shildi; tekshiruvchi `count()` shakllari va o'zgaruvchi orqali beriladigan yorliqlarni ham yig'adi; ruscha harakat so'zlari jinsdan qat'i nazar ("создал(а)").
- **Dalil:** `yarn i18n:check` → uz 656/656, ru 656/656.

### N-11 · P3 · Holat so'zlari kontrasti past — ✅
- **Yechim:** matn uchun `--warning-text` `#b45309`, `--success-text` `#15803d` (qorong'ida `#f59e0b`, `#22c55e`); belgilar palitra rangida qoldi.
- **Regression test:** FE `theme.test.ts` "status words" (5).

### N-12 · P3 · Hujjat: o'chirish qoidasi — ✅
- **Muammo:** PERMISSIONS.md va DEPLOYMENT.md "System Manager o'chiradi" derdi; kodda faqat Administrator (vazifa tarixi bilan birga) o'chiradi.
- **Yechim:** ikkala hujjat kodga moslandi. Kod: `permissions.py` (`ptype == "delete"`). Test: BE `TestNotifications.test_only_administrator_deletes_a_task_and_its_records`.

### N-13 · P3 · Hujjat: almashtirilgan Frappe qismlari — ✅
- **Yechim:** ARCHITECTURE.md ga: followers, `assigned_to`, FlowTask Comment/Note, Activity va bildirishnoma sozlamalari nima uchun Frappe'nikidan alohida, va Desk formasida qo'shilgan "Assign To" yoki izoh FlowTask'da ko'rinmasligi yozildi (B-33).

### N-14 · P3 · Uch tuzatishning testi yo'q edi — ✅
- **Muammo:** F-04 (dialog ichida Escape), F-08 (ommaviy tozalash), F-25 (1–7 raqamlari) brauzerda tekshirilgan, lekin avtomatik testi yo'q edi.
- **Yechim:** FE `dialogs.test.ts` (2), `controls.test.ts` (5). Mutatsiya: Dialog'dagi himoya, `AssigneePicker`/`DuePicker` dagi `bulk` sharti va `MenuList` raqam tugmasi olib tashlanganda tegishli testlar yiqildi; fayllar tiklandi.

### N-15 · P3 · Audit qoldig'i — ✅
- **Muammo:** audit foydalanuvchilari o'chirilgandan keyin 5 ta Contact (test ismlari) va ularning 40 ta "Deleted Document" nusxasi qolgan edi.
- **Yechim:** faqat `@audit.flowtask.invalid` domenidagi yozuvlar o'chirildi; boshqa jadvallarda bu domen bilan 0 ta yozuv.

---

## 3. B ilova (backend)

### B-01 · P1 · System Manager = FlowTask Manager — ✅
A-07 bilan bir xil.

### B-02 · P1 · 24 soatdan uzun taymer — ✅
A-04 bilan bir xil. Yo'qolgan kirishdan keyin to'xtatish: `test_timer_stops_after_losing_access_to_the_task`.

### B-03 · P2 · REST maydon ro'yxatini chetlab o'tadi — ✅
A-09 bilan bir xil. Qo'shimcha: xodim yaratgan yozuvda `parent_task` va `followers` tozalanadi (`test_requester_insert_keeps_only_request_fields`).

### B-04 · P2 · Mas'ul so'rovni Private qiladi — ✅
A-10 bilan bir xil.

### B-05 · P2 · Realtime `list_update` hamma ID'larni tarqatadi — ✅
- **Root cause:** Frappe `doctype:<DocType>` xonasiga `list_update` yuboradi; obuna faqat DocType darajasidagi o'qishni tekshiradi.
- **Yechim:** FlowTask Task, Comment, Activity, Internal Note va Time Entry controller'larida `notify_update` faqat hujjat bo'yicha tekshiriladigan hodisani yuboradi; ilova o'z hodisalarini har foydalanuvchining xonasiga yuboradi va ularda maxfiy ma'lumot yo'q (`flowtask/realtime.py`).
- **Regression test:** BE `TestLists.test_no_doctype_wide_realtime_for_comments_notes_activity_time`, `TestMisc.test_realtime_audience_matches_read_access`, `TestTime.test_timer_changes_reach_the_owners_other_tabs_only`.

### B-06 · P2 · Har kim istalgan faylni o'chiradi — ✅
A-11 bilan bir xil.

### B-07 · P2 · Jamoa doirasi tayinlashda yo'q; follower boshqa jamoa vazifasini o'zgartiradi — ✅
- **Yechim:** vazifaning jamoasi bo'lsa, mas'ul faqat shu jamoa a'zosi (yoki rahbar); tayinlash ro'yxati jamoa bo'yicha; follower dasturchi o'qiydi va izoh yozadi, lekin o'zgartira olmaydi.
- **Regression test:** BE `TestPrivacy.test_assignment_stays_inside_the_team`, `test_follower_developer_from_other_team_cannot_edit`.

### B-08 · P2 · Qabul + tayinlash ikki xabar beradi — ✅
- **Yechim:** shu saqlashda tayinlangan odam "holat o'zgardi" xabarini olmaydi.
- **Regression test:** BE `TestNotifications.test_accept_and_assign_tells_the_assignee_once`.

### B-09 · P2 · Muddat eslatmasi qayta qurollanmaydi — ✅
- **Yechim:** muddat o'zgarsa yoki vazifa qayta ochilsa, `due_soon_notified` va `overdue_notified` tozalanadi.
- **Regression test:** BE `TestNotifications.test_reminder_is_re_armed_when_the_due_date_moves`.

### B-10 · P2 · O'chirilgan default mas'ul — ✅
- **Yechim:** o'chirilgan yoki xodim bo'lmagan default o'tkazib yuboriladi (jamoa, keyin FlowTask rollari); `notify()` `enabled` ni tekshiradi.
- **Regression test:** BE `TestNotifications.test_departed_default_assignee_is_skipped`, `test_disabled_users_are_not_notified`.

### B-11 · P2 · `move_task` cheksiz rekursiya — ✅
- **Yechim:** qayta muvozanat ko'pi bilan bir marta; qo'shnilar boshqa vazifa, o'sha ustunda va o'qiladigan bo'lishi shart.
- **Regression test:** BE `TestLists.test_board_move_with_equal_neighbours_finishes`, `test_board_move_ignores_neighbours_from_another_column`.

### B-12 · P2 · `activity_feed` cheklanmagan `start` — ✅
- **Yechim:** sahifalash chegaralangan.
- **Regression test:** BE `TestLists.test_activity_feed_paging_is_bounded`.

### B-13 · P2 · Xavfsizlikka oid o'zgarishlar tarixga yozilmaydi — ✅
- **Yechim:** ko'rinish, teglar (delta bilan), fayl qo'shish va o'chirish, izohning birinchi matni saqlanadi; vazifa maydonlari (holat, mas'ul, muhimlik, muddat, loyiha, tur, sarlavha, jamoa, ota vazifa) tarixda.
- **Regression test:** BE `test_visibility_change_is_logged`, `test_tags_change_by_delta_and_are_logged`, `test_upload_and_removal_are_in_the_task_history`, `TestMisc.test_edited_comment_keeps_its_first_wording`.

### B-14 · P2 · Parallellik tekshiruvi to'liq emas — ✅
A-08 bilan bir xil (teglar delta, ommaviy, jamoa va loyiha saqlash).

### B-15 · P2 · Requester qisqa MIME ro'yxati — ✅
A-05 bilan bir xil.

### B-16 · P2 · Muhim yo'llarda backend test yo'q — ✅
- **Yechim:** auditdagi ro'yxatning har bandiga test: jamoa doirasi, REST, fayl o'chirish, haqiqiy yuklash endpointi, izohni muallif tahrirlaydi, saqlangan ko'rinish egasi, loyiha a'zolari, hisobot doirasi, `people()`, System Manager, 24 soatdan uzun taymer, qo'lda vaqt, email kanali, eslatmani qayta qurollash, realtime auditoriyasi, `bulk_update`, teglar, `reorder_day`, `activity_feed`, withdraw/reject/duplicate, Standard → Private, arxiv.
- **Regression test:** `TestCoverage` (2026-12-21): `test_only_the_author_edits_a_comment_or_a_note`, `test_saved_views_belong_to_their_owner`, `test_requester_withdraws_only_their_own_request_before_triage`, `test_reject_needs_a_reason_and_duplicate_needs_another_existing_task`, `test_reports_count_only_tasks_the_reader_may_see`, `test_a_subtask_starts_as_planned_work_not_in_the_inbox`; qolganlari yuqoridagi B va A bandlarida.
- **Dalil:** backend 22 → 128 test. Mutatsiya: hisobotda `get_list` → `get_all` qilinsa, hisobot testi yiqiladi. Izohni muallif tahrirlashi uch qatlamda himoyalangan (has_permission, DocPerm if_owner, controller), test faqat uchalasi olib tashlansa yiqiladi.

### B-17 · P3 · Sababsiz bekor qilish — ✅
A-20 bilan bir xil.

### B-18 · P3 · `bulk_update` savepoint'siz — ✅
- **Yechim:** har element `savepoint` ichida; xatoda shu elementgacha qaytariladi; faqat ValidationError va PermissionError ushlanadi.
- **Regression test:** BE `TestLists.test_bulk_reports_readable_errors_and_keeps_going`.

### B-19 · P3 · Vazifani o'chirib bo'lmaydi, hujjat esa o'chiring deydi — ✅
- **Yechim:** faqat Administrator o'chiradi; izohlar, eslatmalar, faollik, vaqt va fayllar birga o'chadi. Hujjatlar kodga moslandi (N-12).
- **Regression test:** BE `TestNotifications.test_only_administrator_deletes_a_task_and_its_records`.

### B-20 · P3 · O'rnatish, migrate va o'chirish kamchiliklari — 🟡
- **Yechim:** standart vazifa turlari faqat `after_install` da (rahbar o'chirgan "Research" migrate'da qaytmaydi); `before_uninstall` Tag Link va diskdagi private fayllarni ham tozalaydi; patch'lar: `backfill_task_flags`, `general_task_icon`, `add_indexes`.
- **Qolgan:** toza saytga o'rnatish va o'chirish sinalmadi (MariaDB root kerak, 7-bo'lim POST_FIX_AUDIT'da).

### B-21 · P3 · Bildirishnoma yetkazish tafsilotlari — ✅
- **Yechim:** qo'shimcha kanallar (Telegram, Raven) commit'dan keyin; email mavzusi oddiy matn; xodim nomidan yaratilgan so'rov haqida xodimga xabar ("… created a request on your behalf"); so'rov xabari fayllar yuklangandan keyin.
- **Regression test:** BE `test_email_subject_is_plain_text`, `test_request_with_files_is_announced_after_the_upload`, `test_only_the_author_announces_their_request`, `test_forgotten_deferred_request_is_swept`.

### B-22 · P3 · O'chirilgan jamoa kirish beradi — ✅
- **Regression test:** BE `TestPrivacy.test_disabled_team_grants_no_access`.

### B-23 · P3 · Vaqt yozuvi tekshiruvlari — ✅
- **Yechim:** kelajak sana rad etiladi; taymer bilan ustma-ust tushish ogohlantiriladi; yozuv boshqa vazifaga ko'chsa, ikkala vazifaning vaqti qayta hisoblanadi; rahbar boshqaning vaqtini o'zgartira olmaydi.
- **Regression test:** BE `test_future_manual_entry_is_refused`, `test_manual_time_next_to_a_running_timer_is_flagged`, `test_moving_an_entry_updates_both_tasks`, `test_manager_cannot_rewrite_someone_elses_time`.

### B-24 · P3 · Kichik ma'lumot chiqishi — ✅
- **Yechim:** xodimning odam qidiruvi so'rov matnini talab qiladi va follower qidiruvi bo'sh; Team va Settings'ni xodim REST orqali o'qimaydi (DocPerm faqat Developer, Manager, System Manager); faqat a'zolar uchun loyihaning nomi va rangi yashirin; "topilmadi" va "ruxsat yo'q" bir xil javob.
- **Regression test:** BE `test_requester_people_search_needs_a_query`, `test_members_only_project_info_is_hidden`, `test_not_found_and_forbidden_look_the_same`, `test_team_visible_project_is_limited_to_the_team`.

### B-25 · P3 · Administrator har kimning shaxsiy vazifasini o'qiydi — 📄
- **Qaror:** Administrator Frappe'ning superfoydalanuvchisi; uni cheklash Desk va qo'llab-quvvatlash ishlarini buzadi. PERMISSIONS.md jadvalida yozilgan ("Administrator | All | All"). Oddiy foydalanuvchilarga Administrator hisobi berilmasligi kerak.

### B-26 · P3 · N+1 so'rovlar — ✅ (asosiy qismi)
- **Yechim:** loyiha va jamoa a'zolari bitta so'rovda (`_members`); `mark_read` bitta UPDATE; hisobot ochiq ishlarni SQL GROUP BY bilan sanaydi (qator chegarasi kesmaydi); vaqt chizig'i yangidan eskiga, chegara + "yana bor" belgisi; odam qidiruvi chegaralangan; realtime auditoriyasi `can_read_task` qoidasiga mos.
- **Regression test:** BE `TestMisc.test_mark_all_read_touches_only_your_notifications`, `test_realtime_audience_matches_read_access`, `test_reports_count_only_tasks_the_reader_may_see`.
- **Qolgan:** `reorder_day` hali har vazifaga bitta `set_value` (≤ 300); hisoblagichlar har broadcast'dan keyin qayta so'raladi.

### B-27 · P3 · Indekslar yo'q — ✅
- **Yechim:** `on_doctype_update` va patch `add_indexes`: Task `owner`, `completed_on`, `(assigned_to, status, archived)`, `(requested_by, status)`; Follower `(user, parent)`; Project Member `user`; Time Entry `(user, started_at)`.
- **Dalil:** 10 036 vazifada p95 ≤ 64 ms. `EXPLAIN` bilan reja ko'rilmadi.

### B-28 · P3 · Kod sifati — ✅
- **Yechim:** `limit_page_length` (N-04); `__import__` va o'qilmaydigan `developer_mode` boot olib tashlandi; `app_email` bo'sh; `task_action` `reason`/`action` kalitlarini `values` dan chiqaradi (500 xato yo'q); `track_time` operator ustuvorligi tuzatildi (`staff and (…)`).
- **Qolgan (qaror):** `REQUESTER_FIELDS` va `REQUESTER_EDITABLE` ikki qatlam (A-09).

### B-29 · P3 · Realtime production'da dev port mantig'i — ✅
- **Yechim:** `lib/realtime.ts`: production'da `location.origin`; alohida port faqat boot `dev_server` ni belgilasa.
- **Dalil:** lokal dev serverda realtime ishladi (BR e2e3 15-qadam: xodim sahifani yangilamay o'zgarishni ko'rdi). Production (nginx, 443) da sinalmadi.

### B-30 · P3 · Build takrorlanuvchanligi — ✅
- **Yechim:** `postinstall` → `yarn install --check-files --frozen-lockfile --production=false`.
- **Dalil:** staged nusxadan `--frozen-lockfile` bilan toza build (A-01).

### B-31 · P3 · Test to'plami sifati — 🟡
- **Yechim:** `sandbox.py` (N-01); yangi testlar mustaqil sinflarda (`test_fixes.py`, 14 ta test sinfi + umumiy `FixBase`); haqiqiy yuklash endpointi testlanadi; `bench run-tests` o'rniga `tests/run.py` (rollback kafolati).
- **Qolgan:** `test_workflow.py` hali tartibga bog'liq va umumiy holatda (spetsifikatsiyadagi 20 ta stsenariy ketma-ket).

### B-32 · P3 · Eslatma ishining mustahkamligi — ✅
- **Yechim:** har vazifa alohida try/except + `log_error`; muddati o'tgan vazifa haqida topshirgan odamga ham xabar; Administrator'ga tayinlangan vazifalar ham eslatiladi.
- **Regression test:** BE `test_overdue_reaches_the_person_who_delegated`, `test_tasks_of_administrator_are_reminded_too`, `test_one_broken_task_does_not_stop_the_reminder_run`.

### B-33 · P3 · Frappe funksiyalarini takrorlash — 📄
- **Qaror:** maxfiylik uchun alohida saqlanadi (ichki eslatma xodimga hech qachon chiqmasligi kerak). ARCHITECTURE.md ga yozildi (N-13).
- **Qolgan:** Desk formasidagi "Assign To" va izohlar yashirilmagan; ular FlowTask'da ko'rinmaydi.

### B-34 · P3 · Ruxsat semantikasi spetsifikatsiyadan farq qiladi — 🟡
- **Tuzatildi:** "Team" ko'rinishidagi loyiha faqat o'sha jamoaga (`test_team_visible_project_is_limited_to_the_team`); xodim va dasturchi o'chirilgan vazifa turini yangi vazifaga tanlay olmaydi (`test_staff_cannot_pick_disabled_type_for_new_task`).
- **Qolgan:** rahbar hamma jamoani ko'radi; bo'lim yoki jamoa bo'yicha rahbar doirasi yo'q (PERMISSIONS.md da yozilgan; matritsada S07-32 🟡).

### B-35 · P3 · So'rovchi o'zgarsa bo'lim yangilanmaydi — ✅
- **Regression test:** BE `TestPrivacy.test_department_follows_requested_by`.

---

## 4. Frontend ro'yxati (F-01…F-52)

| ID | Ust. | Muammo | Root cause | Yechim (fayllar) | Regression test | Holat |
|---|---|---|---|---|---|---|
| F-01 | P1 | Shaxsiy vazifaning kichik vazifasi ochiq | = A-02 | = A-02 | = A-02 | ✅ |
| F-02 | P1 | Izoh va ichki eslatma qoralamasi aralashadi | = A-03 | = A-03 | = A-03 | ✅ |
| F-03 | P1 | Tez tahrirda yolg'on ziddiyat | = A-08 | = A-08 | = A-08 | ✅ |
| F-04 | P2 | Ro'yxat ichida Escape butun dialogni yopadi | Dialog va Popover ikkalasi window capture'da Escape tinglaydi | `Dialog.vue`: ochiq popover yoki rasm ko'ruvchi bo'lsa Escape'ni o'tkazib yuboradi | FE `dialogs.test.ts` (2, mutatsiya bilan) | ✅ |
| F-05 | P2 | Ro'yxat tugmalari popover, panel va dialogga o'tib ketadi | J/K/X/Enter window'da, `defaultPrevented` tekshirilmagan | `TaskList.vue`, `lib/shortcuts.ts`: boshqa boshqaruv ushlagan, menyu/dialog/panel ochiq bo'lsa ishlamaydi; fokusdagi tugmada Enter'ga tegmaydi | FE `list.test.ts` "list keyboard" (6) | ✅ |
| F-06 | P2 | Vazifa ochilsa/yopilsa ro'yxat qayta yuklanadi, tanlov o'chadi | `useListState` har `route.query` o'zgarishida yangi obyekt | faqat o'zgargan kalitlar; `?task=` hisobga olinmaydi | FE `list.test.ts` "does not reload the list when a task opens or closes" | ✅ |
| F-07 | P2 | Qidiruv debounce'siz, filtr ikki marta | qidiruv qiymati darhol so'rovga | 250 ms debounce; URL qaytishida takror so'rov yo'q | FE `list.test.ts` (2) | ✅ |
| F-08 | P2 | Ommaviy tozalash va "To Do" ishlamaydi | picker'lar "o'zgarmagan qiymat"ni yubormaydi | picker'larga `bulk` prop (`BulkBar.vue`, 4 ta picker) | FE `controls.test.ts` (4, mutatsiya bilan); BR `controls_post2` | ✅ |
| F-09 | P2 | Sevimli ko'rinishni olib tashlab, nomlab, o'chirib bo'lmaydi | sevimlilarda menyu yo'q | `Sidebar.vue` menyusi; xatoda qaytaradi | FE `account.test.ts` (2) | ✅ |
| F-10 | P2 | Ko'p sahifada xato holati va qayta urinish yo'q | loader'lar `error` bermasdi | umumiy `LoadError.vue` + har loader | FE `errors.test.ts` (12) | ✅ |
| F-11 | P2 | Hisobot skeleti abadiy | `v-if="!data"` | `ReportsView.vue` xato holati + qayta urinish | FE `errors.test.ts` "Reports" | ✅ |
| F-12 | P2 | Izoh fayllari: hajm tekshiruvi, drop, progress, retry yo'q | `Composer.vue` o'z yuklashi | `useUploads` + `PendingFiles`; izoh fayllar bilan, yiqilgani Retry bilan | FE `uploads.test.ts` "posts the note with its files"; `plurals.test.ts` (2) | ✅ |
| F-13 | P2 | O'chirish tugmalari touch va klaviaturada yo'q | `hidden group-hover:` | `[@media(hover:hover)]:` + fokusda ko'rinadi | FE `touch.test.ts` (4) | ✅ |
| F-14 | P2 | Done ustunida "+" va Quick Create'da Done/Cancelled boshqa holat beradi | server yangi vazifani ochiq holatga qo'yadi | Done'da yaratib darhol `complete`; Quick Create'da Cancelled yo'q | BR `controls_post2` (6, 5); C-05/C-06 | ✅ |
| F-15 | P2 | Arxiv vazifalar filtrsiz ro'yxatda | = A-12 | = A-12 | = A-12 | ✅ |
| F-16 | P2 | Sessiya tugashi va eski CSRF ishlanmaydi | faqat 401 / 403 CSRF | sessiya tekshiruvi, banner, qayta kirgach sahifa saqlanadi | FE `session.test.ts` (8); BE `TestSession` (2) | ✅ |
| F-17 | P2 | Sozlama saqlash xatosi jim | `.catch(() => undefined)` | toast + qaytarish; keyingi tanlov ustidan yozilmaydi | FE `account.test.ts` "preferences" (2) | ✅ |
| F-18 | P2 | "Bajarilgan" va "Teglar" filtri yo'q | facet yo'q | `FilterBar.vue`; xodimga teglar yo'q | FE `filters.test.ts` (4) | ✅ |
| F-19 | P2 | Metadata kontrasti | = A-18 | = A-18 | = A-18 | ✅ |
| F-20 | P2 | Touch nishonlari kichik | = A-17 | = A-17 | = A-17 | ✅ |
| F-21 | P2 | Cheksiz scroll to'xtab qoladi | IntersectionObserver root noto'g'ri | root = scroll konteyner, har sahifadan keyin qayta tekshirish, "Yana ko'rsatish" | FE `list.test.ts` "loading more rows" (3) | ✅ |
| F-22 | P3 | Panel fokusi | fokus ko'chmasdi | ochilganda panelga, yopilganda qatorga | FE `keyboard.test.ts` | ✅ |
| F-23 | P3 | Ruscha klaviaturada C/J/K/X, / ishlamaydi | `e.key` | `e.code` (jismoniy tugma); "." bilan "/" | FE `list.test.ts` "works on a Russian keyboard layout too", `lib.test.ts` | ✅ |
| F-24 | P3 | "/" faqat FilterBar sahifalarida; Shift+X yo'q | handler FilterBar'da | `AppShell` "/" sahifa qidiruviga yoki palitraga; Shift+X oraliq | FE `keyboard.test.ts` (2), `list.test.ts` "selects a range with Shift+X" | ✅ |
| F-25 | P3 | Holat menyusidagi 1–7 ishlamaydi | MenuList raqam tugmasini bilmasdi | `MenuList.vue` raqam ko'rsatilgan variantni tanlaydi | FE `controls.test.ts` (mutatsiya bilan); BR `controls_post2` | ✅ |
| F-26 | P3 | Ctrl+K dialog ustida | toggle har doim | dialog ochiq bo'lsa ochmaydi | FE `keyboard.test.ts` (2) | ✅ |
| F-27 | P3 | Ikkinchi `ui.ask` birinchisini osiltiradi | oldingi promise hal qilinmasdi | oldingisi `null` bilan yopiladi | FE `cancel.test.ts` "closes an older question" | ✅ |
| F-28 | P3 | Ko'plik shakli; "Attached N files" muallif tilida saqlanadi | `count()` ishlatilmagan | `count()`; faqat fayl bo'lgan izoh matnsiz, yorliq ko'rsatishda | FE `plurals.test.ts` (3); BE `TestFiles` (3) | ✅ |
| F-29 | P3 | Xom sanalar va yopishtirilgan satrlar | ISO sana, satr qo'shish | `formatDay`, butun jumlalar | FE `strings.test.ts` (3), `filters.test.ts` (sana chiplari) | ✅ |
| F-30 | P3 | Yuklashda `_lang` yo'q, 25 MB qattiq | — | til yuboriladi, chegara boot'dan (sayt sozlamasi) | BE `test_browser_learns_the_upload_limits`; FE `uploads.test.ts` "refuses a file over the site limit" | ✅ |
| F-31 | P3 | Bir xil faylni qayta tanlab bo'lmaydi; takroriy kalit | input tozalanmasdi; kalit = nom | input tozalanadi; noyob kalit va noyob skrinshot nomi | FE `uploads.test.ts` "names pasted screenshots uniquely"; BR `controls_post2` | ✅ |
| F-32 | P3 | Sarlavha yoki tavsifga skrinshot yopishtirish jim | — | maydonlardan ham faylga aylanadi | BR `controls_post2`; BR e2e3 4/16-qadam | ✅ |
| F-33 | P3 | Rasm ko'ruvchi yo'q | — | `ImageViewer.vue` (A-06) | FE `viewer.test.ts` (7) | ✅ |
| F-34 | P3 | Doska mustahkamligi | 4 ta sabab (tracker eslatmasi) | `Board.vue`: ustun bo'yicha yuklash, tinch yangilash, ikki Enter himoyasi, chegarada xabar, Shift+↑/↓ | FE `board.test.ts` (5) | ✅ |
| F-35 | P3 | Waiting vazifada "Bajarildi"ni bekor qilish ishlamaydi | server Done → Waiting'ga yo'l bermaydi | server `undo_complete` (10 daqiqa, o'sha foydalanuvchi) | BE `TestUndoDone` (5); FE `undo.test.ts` | ✅ |
| F-36 | P3 | Yarim tundan keyin "bugun" eski | bir marta hisoblanardi | `useToday()` | FE `midnight.test.ts` (3) | ✅ |
| F-37 | P3 | Sahifa yopilgandan keyin taymerlar | tozalanmasdi | `onScopeDispose` | FE `unmount.test.ts` (2) | ✅ |
| F-38 | P3 | Faollik va bildirishnoma sahifalash, fokus | `has_more` yo'q | "Yana ko'rsatish", fokus boshqaruvi | FE `notifications.test.ts` (2); BE `test_notification_list_pages_past_the_first_page` | ✅ |
| F-39 | P3 | Loyihalar: arxiv global ro'yxatni almashtiradi, yorliq URL'da emas, noma'lum loyiha bo'sh | — | alohida arxiv ro'yxati, `?tab=`, "Loyiha topilmadi" | FE `projects.test.ts` (3); BE `TestProjectsArchive` | ✅ |
| F-40 | P3 | Ustunlar faqat brauzerda; ko'rinishlarni yangilab, tartiblab bo'lmaydi | Prefs ishlatilmagan | serverdagi `list_columns`; "joriy filtrlar bilan yangilash", "yuqoriga/pastga" | FE `views.test.ts` (5); BE `TestPreferences` (2) | ✅ |
| F-41 | P3 | Jonli yangilash yozilayotgan sarlavhani almashtiradi; saqlanmagan tavsif yo'qoladi | — | fokusdagi maydonga tegmaydi; route guard | FE `detail-edits.test.ts` (4) | ✅ |
| F-42 | P3 | ARIA semantikasi | — | list/listitem, checkbox, activedescendant, aria-expanded, rang nomlari, avatar kontrasti | FE `aria.test.ts` (6) | ✅ |
| F-43 | P3 | Telefonda tanlash, "Ko'rinishni saqlash", Orqaga yo'q; iOS zoom | `hidden sm:flex`; 13–14 px input | uzoq bosish bilan tanlash, 16 px input, "Orqaga" | FE `mobile.test.ts` (7) | ✅ (iOS qurilmada sinalmagan) |
| F-44 | P3 | Header'da avatar, filtr, saralash, ko'rinish | dizayn | avatar menyusi qo'shildi; filtr/saralash/ko'rinish ro'yxat sahifalarida qoldi | FE `matrixGaps.test.ts` header | 🟡 (dizayn qarori, S06-29…31) |
| F-45 | P3 | Kiruvchi triage | = A-14 | = A-14 | FE `inbox.test.ts` (5) | ✅ |
| F-46 | P3 | Saqlangan ko'rinish belgisi kalit tartibiga bog'liq; telefon My Tasks soni 0 | `JSON.stringify` | tartibsiz solishtirish; `counts.c.my` | FE `views.test.ts`, `account.test.ts` | ✅ |
| F-47 | P3 | Boshqa tab/qurilmadagi taymer | push yo'q | egasining xonasiga `timer` hodisasi | FE `live.test.ts` (2); BE `test_timer_changes_reach_the_owners_other_tabs_only` | ✅ |
| F-48 | P3 | Realtime flush oxirgi hodisani hammaga beradi | — | har vazifaga o'z hodisasi | FE `live.test.ts` (2) | ✅ |
| F-49 | P3 | Taqvim: faqat HTML5 drag, "+" ko'rinmas | — | klaviatura (Shift+strelka), telefonda "Sanaga ko'chirish", Undo | FE `calendar.test.ts` (5) | ✅ |
| F-50 | P3 | Saqlanmagan kiritish yo'qoladi | — | Quick Create qoralamasi, izoh tahriri va loyiha dialogi so'raydi | FE `unsaved.test.ts` (4) | ✅ |
| F-51 | P3 | Ommaviy xato matni texnik | = A-13 | = A-13 | BE `test_bulk_errors_are_plain_words` | ✅ |
| F-52 | P1 | Xodim istalgan odamni follower qiladi | `followers` xodim maydonlarida | faqat xodim va rahbar follower qo'shadi; xodim ro'yxatni faqat ko'radi | BE `test_employee_cannot_share_a_request_with_other_people`; FE `mobile.test.ts` "followers" | ✅ |

---

## 5. Ishlamaydigan 17 ta boshqaruv

Hammasi haqiqiy brauzerda dev.a va emp.a sifatida bosib tekshirildi (`controls_post2`, 2026-12-20).

| ID | Boshqaruv | Natija | Dalil |
|---|---|---|---|
| C-01 | Ommaviy holat → "Bajarilishi kerak" (To Do) | ✅ | BR; FE `controls.test.ts` |
| C-02 | Ommaviy mas'ulni tozalash | ✅ | BR; FE `controls.test.ts` |
| C-03 | Ommaviy loyihani tozalash | ✅ | BR; FE `controls.test.ts` |
| C-04 | Ommaviy muddatni tozalash | ✅ | BR; FE `controls.test.ts` |
| C-05 | Quick Create holati "Bajarildi" / "Bekor qilindi" | ✅ / 📄 | BR: "Bajarildi" bilan yaratilgan vazifa Done bo'ldi; "Bekor qilindi" pastdagi qator |
| C-06 | Doska Done ustunida "+" | ✅ | BR, skrinshot `ctl-06-board-done.png` |
| C-07 | Holat menyusidagi 1–7 | ✅ | BR; FE `controls.test.ts` |
| C-08 | Shift+X | ✅ | BR; FE `list.test.ts` |
| C-09 | "/" har sahifada (taqvimda ham) | ✅ | BR; FE `keyboard.test.ts` |
| C-10 | Sevimli ko'rinishni olib tashlash | ✅ | BR; FE `account.test.ts` |
| C-11 | Filtr chiplari | ✅ | BR; FE `filters.test.ts` |
| C-12 | O'sha faylni qayta tanlash (Retry) | ✅ | BR |
| C-13 | Sarlavhaga skrinshot yopishtirish | ✅ | BR |
| C-14 | Saqlash xatosida "saqlandi" ko'rinmasin | ✅ | BR (ulanish ataylab uzildi: xato chiqdi, qiymat qaytdi); FE `account.test.ts` |
| C-15 | Telefonda My Tasks soni | ✅ | BR, skrinshot `ctl-15-phone-nav.png` |
| C-16 | Kiruvchi: O'zimga olish va Qabul qilish… | ✅ | BR, skrinshot `ctl-16-accept-form.png`; FE `inbox.test.ts` |
| C-17 | Fokusdagi qator tugmasida Enter | ✅ | BR; FE `list.test.ts` |
| — | Quick Create'da "Bekor qilindi" | 📄 | Ataylab olib tashlandi: yangi vazifa bekor qilingan holda tug'ilmaydi; bekor qilish uchun mavjud vazifa va sabab kerak (spetsifikatsiya 10, 13-bo'lim). Avval ro'yxatda turardi va jimgina To Do yaratardi |

Avvalgi `controls_post` dagi FAIL'lar skript xatolari edi (sahifa yuklangach API yordamchisi yo'qolgan, apostrofli selektor, noto'g'ri qator tugmasi); ilova xatosi emas.

---

## 6. Hujjat va kod orasidagi 12 ta farq

Har biri kodga qarab tekshirildi. Spetsifikatsiyadagi funksiya hujjatdan o'chirilmadi: 9 tasida kod hujjatga yetkazildi, 2 tasida hujjat kodga aniq moslandi (D-04, D-12; ikkalasi ham spetsifikatsiya talabini bajaradi), biri commit'ni kutadi (D-11).

| ID | Auditdagi farq (FINAL_AUDIT, 12-ro'yxat) | Nima qilindi | Dalil |
|---|---|---|---|
| D-01 | "Qabul qilish muhimlik, muddat va loyihani qo'yadi", UI faqat mas'ulni yuborardi | Kod yetkazildi: `AcceptForm.vue` (mas'ul, muhimlik, muddat, loyiha) | FE `inbox.test.ts`; BR `ctl-16-accept-form.png` |
| D-02 | "Ro'yxatda muddat va loyihani tahrirlash", bo'sh qiymatda tugma yo'q edi | Kod yetkazildi: `show-empty` picker'lar, Kiruvchi ustunlari | FE `inbox.test.ts` "show the deadline and project" |
| D-03 | "Loyiha belgisi, egasi, jamoasi, boshlanish sanasi", formada yo'q edi | Kod yetkazildi: `ProjectDialog.vue`, `ProjectIcon.vue` | FE `projectFields.test.ts` (3); BE `TestProjectFields` (3) |
| D-04 | "Shaxsiy vazifa mas'ulga ko'rinadi", mas'ul faqat egasi bo'la oladi | Hujjat aniqlandi: shaxsiy vazifani boshqaga tayinlab bo'lmaydi, egasi follower qo'shib ulashadi (PERMISSIONS.md) | BE `TestPrivacy`, `test_14_personal_tasks_stay_private` |
| D-05 | "Eslatmalar har kuni", aslida umrida bir marta edi | Kod tuzatildi (B-09): har muddatga bittadan, muddat o'zgarsa yoki qayta ochilsa yana keladi; ARCHITECTURE.md va DEPLOYMENT.md shuni aytadi | BE `test_reminder_is_re_armed_when_the_due_date_moves` |
| D-06 | "Eski versiya saqlanmaydi", `bulk_update`, `reorder_day`, `set_tags` da tekshiruv yo'q edi | Kod tuzatildi (B-14): ommaviy o'zgarish eski nusxani o'tkazib yuboradi, teglar delta bilan, `reorder_day` faqat o'z kunlik tartibini yozadi; ARCHITECTURE.md da yozilgan | BE `test_bulk_skips_rows_changed_by_someone_else`, `test_tags_change_by_delta_and_are_logged`, `test_reorder_day_touches_only_your_tasks` |
| D-07 | "/" qidiruvi faqat FilterBar sahifalarida | Kod yetkazildi (F-24) | FE `keyboard.test.ts`; BR taqvimda "/" |
| D-08 | Shift+X ishlamasdi | Kod yetkazildi (F-24) | FE `list.test.ts`; BR |
| D-09 | "Panel sanalarni ko'rsatadi", faqat muddat bor edi | Kod yetkazildi: panelda boshlanish sanasi (dasturchi uchun) | FE `detailPlanning.test.ts`; BE `TestTaskPlanning` (2) |
| D-10 | "Jamoa va sanalarni o'zgartirish", UI yo'q edi | Kod yetkazildi: `TeamPicker.vue` panelda; boshlanish muddatdan keyin bo'lsa rad etiladi | FE `detailPlanning.test.ts` (3); BR `fields-task-panel.png` |
| D-11 | "Gitdan o'rnatish ishlaydi" | A-01: lokal tayyor, staged nusxadan toza build o'tdi; commit qilinmaguncha remote eski | ⏳ |
| D-12 | "Xodim holat filtrlari", UI'da faqat Faol / Bajarilgan / Hammasi | Hujjat UI'ga moslandi (README, QOLLANMA): spetsifikatsiyadagi "oddiy holat filtrlari" shu uchta yorliq va qidiruv | `RequestsHome.vue`; BR `tour-emp.a-*` skrinshotlari |

Bundan tashqari bugun ikkita yangi farq topildi va tuzatildi: N-12 (o'chirish qoidasi) va N-13 (Frappe qismlarini almashtirish).

## 7. Release Candidate 0.0.2 (2026-12-21)

| ID | Ust. | Muammo | Root cause | Yechim | O'zgargan fayllar | Regression test | Dalil | Holat |
|---|---|---|---|---|---|---|---|---|
| RC-01 | P1 | `modified` yubormagan API yozuvi boshqaning yangi matnini o'chirib yuborardi | Tekshiruv faqat `modified` kelganda ishlardi; Frappe REST yo'llari umuman tekshirilmasdi | Sarlavha, tavsif, nazorat ro'yxati, kuzatuvchilar uchun ma'lum asos talab qilinadi (`modified` yoki FlowTask'da oxirgi o'qilgan versiya). Bo'sh maydonni to'ldirish ruxsat. Oddiy maydonlar oddiy "set" | `freshness.py`, `flowtask_task.py`, `api/tasks.py` | BE `TestUnversionedWrites` (8) | BR `api-freshness.spec.ts` | ✅ |
| RC-02 | P2 | Bugun sahifasida sudrash brauzerda tekshirilmagan edi | — | Haqiqiy Chrome'da tekshirildi | — | BR `today-dnd.spec.ts` | tartib qayta yuklashdan keyin ham saqlanadi | ✅ |
| RC-03 | P1 | Desk "Assign To": xodim ham vazifani biriktira olardi; tarix va bildirishnoma yo'q edi; olib tashlash istalgan nom bilan mas'ulni o'chirardi | Frappe faqat o'qish huquqini tekshiradi va `assigned_to` ni `db.set_value` bilan yozadi. `assigned_to` permlevel 1 bo'lgani uchun save xodimning o'zgarishini jim qaytaradi, keyin Desk baribir yozadi | ToDo `before_insert` vazifaning o'zi orqali saqlaydi va o'zgarish qolganini tekshiradi; `remove` / `close` / `remove_multiple` override; boshqa doctype'lar o'zgarmaydi | `desk.py`, `hooks.py` | BE `TestDeskAssignAndComments` (9) | BR `desk.spec.ts` | ✅ |
| RC-04 | P2 | Desk izohlari FlowTask'da ko'rinmasdi va bildirishnoma bermasdi | Frappe Comment jadvali, FlowTask o'z `FlowTask Comment` jadvalidan foydalanadi | Desk izohi FlowTask'ga havola bilan rad etiladi | `desk.py`, `hooks.py` | BE `test_desk_comment_is_refused_with_a_pointer_to_flowtask` | BR `desk.spec.ts` | ✅ |
| RC-05 | P1 | 0.0.1 saytlarida shaxsiy vazifaning kichik vazifalari jamoaga ko'rinadi; Inbox'da kichik vazifalar | 0.0.1 maxfiylikni meros qilmasdi va kichik vazifani Inbox'ga qo'yardi | Patch `subtasks_follow_parent` (idempotent, `modified` saqlanadi) | `patches/v0_1/subtasks_follow_parent.py`, `patches.txt` | BE `TestSubtaskPatch` | lokal saytda 0 qator | ✅ |
| RC-06 | P2 | Brauzer testlari repoda yo'q edi | Audit skriptlari scratchpad'da qolgan | Playwright: 19 ta test, 5 ta test foydalanuvchi, avtomatik tozalash | `frontend/e2e/`, `playwright.config.ts`, `tests/e2e_fixture.py`, DEVELOPMENT.md | — | 19/19 | ✅ |
| RC-07 | P2 | Hujjatlarda prod domeni, lokal sayt nomi, lokal yo'llar, testda haqiqiy ism | Audit paytida yozilgan | Olib tashlandi yoki umumiy so'zga almashtirildi | FLOWTASK_*.md, ARCHITECTURE.md, `tests/sandbox.py`, `lib.test.ts` | — | skaner toza | ✅ |
| RC-08 | P3 | Vazifa paneli tushunarsiz edi (foydalanuvchi so'rovi) | Ikki ustunli zig-zag, xom sana maydoni, "— min", tushuntirilmagan "Shoshilinchlik" | Bitta ustun, uch guruh; sana tugmasi; vaqt tayyor qiymatlari; "So'ralgan shoshilinchlik"; "+ Tanlash" | `TaskDetail.vue`, `EmptyValue.vue`, `EstimatePicker.vue`, pickerlar, `main.css` | FE `detailLayout.test.ts` (9) | BR `task-panel.spec.ts` | ✅ |
| RC-09 | P3 | FlowTask'dan asosiy tizimga qaytish yo'li yo'q edi (foydalanuvchi so'rovi) | — | Chap paneldagi o'q va avatar menyusidagi band (Desk huquqi borlarga) | `Sidebar.vue`, `PageHeader.vue` | FE `backToDesk.test.ts` (3) | skrinshot | ✅ |
| RC-10 | P3 | Playwright testlari tur tekshiruvisiz edi | `@types/node` yo'q edi, e2e fayllar hech qaysi tsconfig'da emas | `@types/node` 24.19.4 (dev), `tsconfig.e2e.json`, `yarn typecheck:e2e` | `frontend/package.json`, `frontend/yarn.lock`, `frontend/tsconfig.e2e.json` | — (tekshiruvning o'zi) | 15 fayl tekshiriladi, 0 xato; ataylab xato ushlandi | ✅ |
| RC-11 | P2 | Test tozalash bir marta `NameError: name 'flowtask' is not defined` bilan yiqildi | `bench execute` asl xatoni yashiradi. Asl xato: MariaDB 1020 ("Record has changed since last read"); setup yaratgan Contact joblari workerni band qilib, testning bildirishnoma joblari teardown vaqtida ishlagan va test foydalanuvchisiga yozuv commit qilgan | Teardown/setup sayt joblarini kutadi (60 s gacha), 1020/deadlock bo'lsa yangi tranzaksiyada qayta urinadi (5 marta), xato bo'lsa traceback chop etib 1 kodi bilan chiqadi. Contact, Email Queue, Error Log qoldiqlari ham o'chiriladi | `flowtask/tests/e2e_fixture.py` | BE `TestE2eFixture` (5) | ikki jarayonli takrorlash: tuzatishdan oldin 1020, keyin qayta urinish o'tdi; `bench execute` endi asl `TypeError` ni ko'rsatadi | ✅ |
| RC-12 | P3 | O'zbekcha muddat "Pay", "Sesh" kabi qisqa nom bilan chiqardi | Qisqa nomlar ro'yxati hamma joyda ishlatilardi | `nearDayName`: o'zbekchada to'liq nom; ingliz/rus qisqa qoladi; kalendar ustunlari qisqa | `src/lib/dates.ts`, `DuePicker.vue` | FE `uzbekDays.test.ts` (3) | telefon 360/390 skrinshotlari, yon aylantirish yo'q | ✅ |
