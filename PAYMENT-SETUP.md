# Video Studio — to‘lov va promo-kod serverini ulash

## Hozir nima tayyor
- Saytda tarif kartalarining har birida To‘lash tugmasi bor.
- To‘lov oynasida Visa/Mastercard, Humo, MIR va boshqa karta usullarini tanlash interfeysi bor.
- Promo-kod kiritish maydoni oynaning pastida joylashgan. Promo-kodlar ro‘yxati ochiq HTML/JavaScript ichida yo‘q.
- api-worker.js server tomonda promo-kodni tekshiradi va narxni qayta hisoblaydi.
- Video studiyasi faqat server to‘lov holatini tasdiqlaganidan keyin ochiladi.

## Muhim
GitHub Pages faqat statik sayt joylaydi. U maxfiy promo-kodlarni saqlay olmaydi yoki to‘lovni server tomonda tasdiqlay olmaydi. Shu sababli api-worker.js alohida Cloudflare Worker sifatida deploy qilinishi kerak.

## Cloudflare Worker sozlash
1. Cloudflare Dashboard → Workers & Pages → Create → Worker.
2. api-worker.js faylining kodini Worker editoriga joylashtirib deploy qiling.
3. Worker → Settings → Variables and Secrets bo‘limida quyidagilarni sozlang:
   - Secret PROMO_CODES_JSON: promo-kodlar va chegirma foizlari yozilgan JSON object. Qiymatni faqat Secret maydoniga kiriting; GitHub fayliga yozmang.
   - Variable PAYMENT_ADAPTER_URL: tanlangan to‘lov provayderiga mos adapter API manzili.
   - Secret PAYMENT_ADAPTER_SECRET: adapter bilan serverlararo maxfiy kalit.
   - Variable ALLOWED_ORIGINS: https://olloyarovamohinur-cmd.github.io va Google Sites domeningizni vergul bilan ajratib kiriting.
4. Deploy qiling. Worker manzilining oxiriga /api/health qo‘shib oching; javobda ok:true bo‘lishi kerak.
5. config.js faylidagi VIDEO_STUDIO_API_BASE qiymatiga Worker’ning HTTPS manzilini yozib, GitHub’ga saqlang.

Cloudflare Secrets rasmiy qo‘llanmasi:
https://developers.cloudflare.com/workers/configuration/secrets/

## To‘lov provayderi adapterining shartnomasi
Bank yoki to‘lov provayderi API formatlari bir xil emas. Shu sababli provayderga mos adapter tayyorlanishi shart. PAYMENT_ADAPTER_URL quyidagi JSON so‘rovlarni qabul qiladigan HTTPS endpoint bo‘lishi kerak. U Authorization: Bearer PAYMENT_ADAPTER_SECRET sarlavhasini tekshirishi shart.

### Checkout yaratish
So‘rovda action=create_checkout, buyurtma ID, tarif ID, server hisoblagan summa (amount), currency=UZS, tanlangan karta turi (visa, mastercard, humo, mir, russia yoki other), return_url va cancel_url keladi.

Adapter provayderda checkout yaratib, quyidagini qaytaradi:
- checkout_url: provayderning HTTPS-hosted checkout sahifasi.
- session_id: provayder yaratgan noyob to‘lov sessiyasi.

### To‘lov holatini tekshirish
So‘rovda action=get_payment_status va session_id keladi. Adapter provayder API yoki imzosi tekshirilgan webhook yozuvidan haqiqiy holatni tekshiradi. Faqat provayder tasdiqlagan to‘lov uchun paid=true va plan_id qiymati 12h, 1d, 7d yoki 30d bo‘lgan javob qaytaradi.

Adapter hech qachon faqat brauzer yuborgan success parametriga ishonmasligi kerak. Provayder imzosi/webhooki yoki autentifikatsiyalangan status API orqali tekshirish shart.

## Kartalar
Saytdagi Visa, Mastercard, Humo, MIR va boshqa karta tanlovlari faqat interfeys. Qaysi bank kartalari haqiqatan ishlashi provayder, ekvayring shartnomasi, mamlakat va bank cheklovlariga bog‘liq. Ayniqsa MIR yoki Rossiyada chiqarilgan kartalar uchun provayderdan oldindan tasdiq oling.

Karta raqami, amal qilish muddati, CVV yoki PIN ni o‘z saytingiz formalarida yig‘mang. Provayderning hosted checkout sahifasiga yo‘naltiring.
