# VIDEO STUDIO — ULAB ISHGA TUSHIRISH

> **Production holati:** Ushbu versiyani real pul va ommaviy foydalanuvchilar bilan ishga tushirmang. Hozirgi Worker video yaratish endpointida foydalanuvchining faol, to‘langan tarifi va uning tugash vaqtini server tomonida hali tekshirmaydi. Tarif huquqi va muddati uchun ishonchli server-side entitlement/billing yozuvlari qo‘shilib, Payme sinov muhitida to‘liq tekshirilmaguncha real to‘lovlarni yoqmang.

Saytning front-end fayllari:
- index.html — sahifalar va tugmalar
- style.css — dizayn va mobil ko‘rinish
- config.js — ommaviy Supabase sozlamalari va Worker URL
- api-client.js — Worker API bilan xavfsiz aloqa
- auth.js — Google, GitHub va email OTP
- java.js — tariflar, promo-kodlar va Payme Embedded
- video.js — Kling AI video yaratish va holatini tekshirish
- worker.js — Cloudflare serveri (Kling kaliti va Payme maxfiy ma’lumotlari faqat serverda)

## 1. Supabase akkaunt va login

1. https://supabase.com saytida loyiha yarating.
2. Project Settings → API bo‘limidan Project URL va anon/publishable key oling.
3. config.js ichiga quyidagilarni kiriting:
   - SUPABASE_URL = Project URL
   - SUPABASE_ANON_KEY = anon/publishable key
   - API_BASE = Cloudflare Worker URL (2-bo‘limdan keyin)
4. Supabase → Authentication → URL Configuration bo‘limida Site URL va Redirect URLs ga qo‘shing:
   https://olloyarovamohinur-cmd.github.io/CHESS-PLAYERS/
5. Authentication → Providers bo‘limida Google va GitHub ni yoqing. Har bir provider uchun OAuth Client ID/Secret yarating va Supabase ko‘rsatgan callback URL ni Google/GitHub developer console ichida Authorized redirect URI sifatida belgilang.
6. Email OTP ishlashi uchun Authentication → Email Templates dagi email shablonida tasdiqlash kodi o‘zgaruvchisi {{ .Token }} ishlatilganini tekshiring.

Eslatma: Hozirgi sayt versiyasida faqat Google, GitHub va email orqali kirish mavjud. Telefon/SMS orqali kirish olib tashlangan.

## 2. Cloudflare Worker

1. https://dash.cloudflare.com/ ga kiring.
2. Workers & Pages → Create → Worker orqali video-studio-api nomli Worker yarating.
3. GitHub dagi worker.js faylining to‘liq kodini Worker editoriga joylashtiring va Deploy qiling.
4. Storage & Databases → KV bo‘limida namespace yarating (masalan VIDEO_STUDIO_ORDERS).
5. Worker → Settings → Bindings → KV Namespace orqali binding qo‘shing:
   - Variable name: ORDERS
   - KV namespace: VIDEO_STUDIO_ORDERS
6. Worker → Settings → Variables and Secrets bo‘limida quyidagilarni belgilang.

### Variables
- SUPABASE_URL — Supabase project URL
- SUPABASE_ANON_KEY — Supabase anon/publishable key
- PAYME_MERCHANT_ID — Payme bergan merchant ID
- ALLOWED_ORIGINS — https://olloyarovamohinur-cmd.github.io

### Secrets
- KLING_API_KEY — yangi Kling API kaliti
- PROMO_CODES_JSON — promo kodlar va chegirma foizlari JSON ko‘rinishida
- PAYME_MERCHANT_SECRET — Payme merchant maxfiy kaliti
- PAYME_CALLBACK_PASSWORD — Payme callback paroli

Maxfiy kalitlarni GitHub fayllariga yoki brauzer JavaScript kodiga yozmang. KLING_API_KEY ni hech kimga chat orqali yubormang.

7. Worker manzilini ochib oxiriga /api/health qo‘shing. JSON javobda "ok": true chiqishi kerak.
8. Worker URL ni config.js dagi API_BASE qiymatiga kiriting va GitHub ga saqlang.

## 3. Kling AI

Kling developer hisobida API access faol, API kalit yaroqli va API balans yetarli bo‘lishi kerak. Worker KLING_API_KEY Secret orqali https://api-singapore.klingai.com ga murojaat qiladi.
Video yaratish narxi Kling tarifiga, modeliga, davomiyligi va rejimiga bog‘liq. Bu sayt video yaratilishini kafolatlay olmaydi: API krediti, limit, tarmoq, kontent tekshiruvi yoki Kling xatosi sabab vazifa rad etilishi mumkin.

## 4. Payme Embedded

Payme Merchant hisobini ochib, merchant ID, merchant secret va callback password oling. Ularni faqat Cloudflare Worker Variables/Secrets ga kiriting. KV namespace ORDERS buyurtma va to‘lov holatini saqlaydi.
Sayt Payme Embedded JavaScript checkout formasini shu sahifa ichida ko‘rsatadi. Karta raqami/CVV ushbu sayt serveriga yuborilmaydi. Bank tasdiqlash kodi bankning o‘zi orqali yuboriladi.

Payme rasmiy hujjatlari:
https://docs.payme.uz/uz/getting-started/embedded/
https://docs.payme.uz/uz/api/embedded-custom/

## 5. Sinov

- Supabase URL va kalitlar kiritilgach Google/GitHub tugmalari OAuth oqimini boshlaydi.
- Email orqali kod yuborish uchun Supabase Email provider va xat yuborish sozlamalari to‘g‘ri bo‘lishi kerak.
- Promo-kodlarni tekshirish uchun PROMO_CODES_JSON Secret to‘ldirilgan bo‘lishi kerak.
- Payme test Merchant ma’lumotlari bilan avval test to‘lovlarini bajaring; keyin real merchant credentials ga o‘ting.
- Kling API bilan avval qisqa, arzonroq test video yuboring. API xarajati foydalanuvchining Kling hisobidan olinadi.

GitHub Pages statik hostingdir. Login, to‘lov va video API funksiyalari Cloudflare Worker hamda tashqi provayderlarni sozlamasdan ishlamaydi.
