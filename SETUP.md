# VIDEO STUDIO — to‘liq ulash va ishga tushirish

## Muhim eslatma

Bu loyiha GitHub Pages (frontend), Supabase (akkaunt), Cloudflare Worker + D1 (server va ma’lumotlar bazasi), Kling API (video) va Payme Embedded (to‘lov) bilan ishlaydi. Kod tayyorlanadi, lekin tashqi xizmat hisoblari, API kalitlari va Merchant ruxsatlarini faqat egasi o‘z kabinetida kiritishi mumkin. Kalitlarni GitHub fayliga yoki ChatGPT chatiga yozmang.

**100% uzluksiz ishlashni hech kim kafolatlay olmaydi.** Internet, GitHub Pages, Cloudflare, Supabase, Payme yoki Kling xizmatlarida tashqi uzilish bo‘lishi mumkin. Shu sababli kodda xatolarni aniq ko‘rsatish, vaqtinchalik so‘rovlarni qayta urinish va serverda to‘lov/tarifni tekshirish qo‘shilgan.

## 1. Supabase — akkaunt va login

1. https://supabase.com/dashboard saytida yangi Project yarating.
2. Project Settings → API bo‘limidan **Project URL** va **anon/publishable key** ni oling.
3. Project URL va anon/publishable key ni keyin `config.js` faylining tegishli bo‘sh joylariga qo‘ying. `service_role` kalitini hech qachon brauzerga yoki `config.js` ga qo‘ymang.
4. Authentication → URL Configuration:
   - Site URL: `https://olloyarovamohinur-cmd.github.io/CHESS-PLAYERS/`
   - Redirect URLs ichiga ham aynan shu URL ni qo‘shing.
5. Authentication → Providers → Google ni yoqing.
6. Google Cloud Console: https://console.cloud.google.com/ ga kiring, OAuth consent screen sozlang, so‘ng OAuth Client ID → Web application yarating:
   - Authorized JavaScript origin: `https://olloyarovamohinur-cmd.github.io`
   - Authorized redirect URI: Supabase Google provider oynasida ko‘rsatilgan **Callback URL** (odatda `https://PROJECT_REF.supabase.co/auth/v1/callback`).
   - Client ID va Client Secret’ni Supabase → Authentication → Providers → Google ga kiriting.
   - Google OAuth consent screen “Testing” rejimida bo‘lsa, sinov foydalanuvchilarini qo‘shing.
7. GitHub login kerak bo‘lsa: https://github.com/settings/developers da OAuth App yarating:
   - Homepage URL: `https://olloyarovamohinur-cmd.github.io/CHESS-PLAYERS/`
   - Authorization callback URL: Supabase GitHub provider oynasida ko‘rsatilgan Callback URL.
   - Client ID/Secret’ni Supabase → Authentication → Providers → GitHub ga kiriting.
8. Email OTP uchun Authentication → Email Templates dagi xat matnida `{{ .Token }}` ishlatilganini tekshiring. Ishlab chiqarishda o‘zingizning SMTP provayderingizni ulang; standart email yuborish kvotasi cheklangan bo‘lishi mumkin.

## 2. Cloudflare — Worker va D1 baza

1. https://dash.cloudflare.com/ ga kiring.
2. Workers & Pages bo‘limida Worker yarating: `video-studio-api`.
3. D1 → Create Database orqali `video-studio-db` nomli baza yarating.
4. D1 Database ID ni nusxalang. Repozitoriydagi `wrangler.toml` faylida `database_id` o‘rniga o‘zingizning ID ni yozing.
5. Wrangler CLI orqali (Node.js o‘rnatilgan kompyuterda):
   - `npm install -g wrangler`
   - `wrangler login`
   - loyiha repozitoriysi papkasida `wrangler d1 execute video-studio-db --remote --file=./schema.sql`
   - `wrangler deploy`
   Agar Dashboard orqali deploy qilsangiz, Worker ichiga GitHub’dagi `worker.js` ning to‘liq kodini joylang va Settings → Bindings da D1 binding qo‘shing: Variable name `DB`, Database `video-studio-db`.
6. Worker Variables:
   - `ALLOWED_ORIGINS` = `https://olloyarovamohinur-cmd.github.io`
   - `SUPABASE_URL` = Supabase Project URL
   - `SUPABASE_ANON_KEY` = Supabase anon/publishable key
   - `PAYME_MERCHANT_ID` = Payme Merchant ID
7. Worker Secrets:
   - `KLING_API_KEY` = Kling Developer API Key
   - `PAYME_MERCHANT_SECRET` = Payme payment secret (order token signature uchun)
   - `PAYME_CALLBACK_PASSWORD` = Payme callback uchun parol
   - `PROMO_CODES_JSON` = promo kodlar JSON xaritasi, masalan `{"YANGIKOD":75,"IKKINCHIKOD":25}` (chegirma 100% bo‘lmasin). Eski, ommaviy repo tarixida ko‘ringan promo-kodlarni qayta ishlatmang; yangilarini yarating.
   - `GOOGLE_SHEETS_WEBHOOK_URL` va `GOOGLE_SHEETS_WEBHOOK_SECRET` = Google Sheets jurnalini yoqsangiz, quyidagi bo‘limga qarang.
8. Worker manzilini tekshiring: `https://YOUR-WORKER.workers.dev/api/health`. Javobda `"ok": true`, `"database": "connected"` chiqishi kerak. Boshqa flaglar credential bor-yo‘qligini bildiradi, qiymatlarni oshkor qilmaydi.

## 3. config.js — frontend ulanishi

GitHub’dagi `config.js` faylida:
- `API_BASE` = to‘liq Cloudflare Worker URL, masalan `https://video-studio-api.YOUR-SUBDOMAIN.workers.dev` (oxirida slash qo‘ymang).
- `SUPABASE_URL` = Project URL.
- `SUPABASE_ANON_KEY` = anon/publishable key.

Bu fayl ommaviy bo‘ladi. Unda faqat brauzerda ishlatish uchun mo‘ljallangan Supabase publishable/anon key bo‘lishi mumkin. Hech qanday secret, Kling key, Payme password, Google Sheets secret yozmang.

## 4. Kling AI — video yaratish

1. https://kling.ai/dev/api-key ga kiring, API Key yarating va nusxalang.
2. Cloudflare Worker Secrets da `KLING_API_KEY` nomi bilan saqlang.
3. Developer kabinetida video API resurs paketi/balans borligini tekshiring.
4. Hozirgi Worker rasmiy legacy API yo‘llaridan `/v1/videos/text2video`, `/v1/videos/image2video` hamda task status endpointlaridan foydalanadi. Model `kling-v2-6`; video 5 yoki 10 soniya. API sarfi Kling hisobingizdan olinadi.
5. Avval test akkaunt va qisqa test video bilan sinang. Ishlamasa Worker javobi `videoMessage` ichida ko‘rsatiladi.

Rasm uchun JPG yoki PNG, 10 MB gacha yuklang. WebP hozircha qabul qilinmaydi.

## 5. Payme Embedded — to‘lov

1. Payme Merchant hisobida test Merchant ID, payment secret va callback parolini oling.
2. `PAYME_MERCHANT_ID`, `PAYME_MERCHANT_SECRET` va `PAYME_CALLBACK_PASSWORD` qiymatlarini yuqoridagi joylariga kiriting.
3. Payme token server tomonda yaratiladi; checkout saytingiz ichida `checkout("#payme-checkout", { options, params: { token } })` bilan ochiladi. Karta raqami, CVV yoki bank SMS kodi Video Studio serveriga yuborilmaydi.
4. Payme callback manzili Worker’da avtomatik shakllantiriladi: `https://YOUR-WORKER.workers.dev/api/payme/callback`.
5. Avval Payme test Merchant ma’lumotlari bilan to‘lovni boshidan oxirigacha sinang. Test muvaffaqiyatli bo‘lmaguncha real Merchant kalitlariga o‘tmang.

To‘lov faqat Payme server callback’i `PerformTransaction` ni tasdiqlagandan keyin tarifni faollashtiradi. Tarif muddati D1 bazasida saqlanadi va har bir video yaratish so‘rovida server tomonda qayta tekshiriladi.

## 6. Google Sheets — hodisalar jurnali (ixtiyoriy)

Google Sheets integratsiyasi foydalanuvchi loginlari, buyurtmalar, to‘lov tasdiqlari va video task holatlarini o‘z jadvalingizga yozadi.

1. https://script.google.com/ da yangi Apps Script loyiha yarating.
2. Repozitoriydagi `google-sheets/Code.gs` kodini Apps Script muharririga joylang.
3. Project Settings → Script Properties ichida:
   - `SPREADSHEET_ID` = Google Sheets URL ichidagi spreadsheet ID
   - `WEBHOOK_SECRET` = o‘zingiz yaratgan uzun maxfiy tasodifiy matn
4. Apps Script → Deploy → New deployment → Web app:
   - Execute as: Me
   - Who has access: Anyone
   - Deploy qiling va `/exec` URL ni oling.
5. Cloudflare Worker Secrets ga:
   - `GOOGLE_SHEETS_WEBHOOK_URL` = Apps Script `/exec` URL
   - `GOOGLE_SHEETS_WEBHOOK_SECRET` = aynan Script Properties dagi secret.
6. Sheets jurnal yoqilganini Worker health javobidagi `googleSheetsConfigured: true` orqali tekshiring. Bu faqat sozlama borligini tekshiradi; jadvalga test hodisa yuborib tekshiring.

Google Sheets ishlamasa, asosiy login/to‘lov/video oqimi to‘xtamasligi uchun jurnal xatosi alohida ushlab qolinadi.

## 7. Ishga tushirishdan oldingi chek-list

- [ ] Supabase Google provider ishlaydi, OAuth callback to‘g‘ri.
- [ ] GitHub provider ishlaydi (kerak bo‘lsa).
- [ ] Email OTP xati keladi va kod bilan kirish ishlaydi.
- [ ] Worker `/api/health` da D1 ulangan.
- [ ] D1 ga `schema.sql` qo‘llangan.
- [ ] Payme test checkout saytda ochiladi.
- [ ] Test Payme callback orderni `paid` qiladi va `plan_grants` ga yozadi.
- [ ] Test foydalanuvchi tarif muddati ichida video yarata oladi.
- [ ] Tarif tugagach video yaratish server tomonidan rad etiladi.
- [ ] Foydalanuvchi boshqa userning task/order ma’lumotini o‘qiy olmaydi.
- [ ] Kling test videosi tayyor bo‘ladi va URL ko‘rinadi.
- [ ] Google Sheets yoqilgan bo‘lsa, event qatorlari yoziladi.
- [ ] GitHub Pages Actions muvaffaqiyatli tugaydi.

**Eslatma:** GitHub Pages deploy muvaffaqiyati faqat frontend fayllari joylanganini bildiradi. U Supabase, Cloudflare, Google, Payme yoki Kling tashqi hisoblari ishlashini avtomatik tasdiqlamaydi. Hech qaysi hosting 100% uptime va uzilishsiz ishlashni kafolatlamaydi.