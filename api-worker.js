// Video Studio server API for Cloudflare Workers.
// Keep promo codes and payment credentials in Cloudflare Secrets, never in GitHub.
// Required secrets: PROMO_CODES_JSON, PAYMENT_ADAPTER_SECRET.
// Required variable: PAYMENT_ADAPTER_URL.
// PROMO_CODES_JSON is a JSON object of { "private-code": discountPercent } entries.
// The payment adapter must create hosted checkout sessions and verify provider status/webhooks.

const PLANS = {
 "12h": { name:"12 soat", amount:15000 },
 "1d":  { name:"1 kun", amount:25000 },
 "7d":  { name:"1 hafta", amount:99000 },
 "30d": { name:"1 oy", amount:299000 }
};
const METHODS = new Set(["visa","mastercard","humo","mir","russia","other"]);

function corsHeaders(request, env) {
 const origin = request.headers.get("Origin") || "";
 const configured = String(env.ALLOWED_ORIGINS || "*").split(",").map(x=>x.trim()).filter(Boolean);
 const allowed = configured.includes("*") ? "*" : (configured.includes(origin) ? origin : "null");
 return {
  "Access-Control-Allow-Origin": allowed,
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400",
  "Vary": "Origin"
 };
}
function json(data,status,headers={}) {
 return new Response(JSON.stringify(data),{
  status,
  headers:{"Content-Type":"application/json; charset=utf-8", "Cache-Control":"no-store", ...headers}
 });
}
function getPromoMap(env) {
 try {
  const parsed = JSON.parse(env.PROMO_CODES_JSON || "{}");
  return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
 } catch {
  return {};
 }
}
function getDiscount(code,env) {
 if(!code) return 0;
 const map = getPromoMap(env);
 const value = map[String(code).trim().toUpperCase()];
 const percent = Number(value);
 return Number.isFinite(percent) && percent>=0 && percent<=100 ? percent : null;
}
async function callPaymentAdapter(env,payload) {
 if(!env.PAYMENT_ADAPTER_URL || !env.PAYMENT_ADAPTER_SECRET) {
  throw new Error("To‘lov provayderi hali ulanmagan. Adapter URL va maxfiy kalit sozlanishi kerak.");
 }
 const response = await fetch(env.PAYMENT_ADAPTER_URL,{
  method:"POST",
  headers:{
   "Content-Type":"application/json",
   "Authorization":"Bearer "+env.PAYMENT_ADAPTER_SECRET
  },
  body:JSON.stringify(payload)
 });
 const data=await response.json().catch(()=>({}));
 if(!response.ok) throw new Error(data.error || "To‘lov adapteri xatolik qaytardi.");
 return data;
}

export default {
 async fetch(request,env) {
  const cors=corsHeaders(request,env);
  if(request.method==="OPTIONS") return new Response(null,{status:204,headers:cors});
  const url=new URL(request.url);
  try {
   if(url.pathname==="/api/health" && request.method==="GET") {
    return json({ok:true,service:"video-studio-api"},200,cors);
   }
   if(url.pathname==="/api/promo/validate" && request.method==="POST") {
    const body=await request.json();
    const code=String(body.code || "").trim().toUpperCase();
    const plan=PLANS[String(body.plan_id || "")];
    if(!plan) return json({error:"Tarif topilmadi."},400,cors);
    if(!code) return json({error:"Promo-kodni kiriting."},400,cors);
    const percent=getDiscount(code,env);
    if(percent===null) return json({valid:false,error:"Promo-kod noto‘g‘ri yoki faol emas."},200,cors);
    return json({valid:true,discount_percent:percent,amount:Math.round(plan.amount*(100-percent)/100)},200,cors);
   }
   if(url.pathname==="/api/checkout/create" && request.method==="POST") {
    const body=await request.json();
    const planId=String(body.plan_id || "");
    const plan=PLANS[planId];
    if(!plan) return json({error:"Tarif topilmadi."},400,cors);
    const method=String(body.payment_method || "");
    if(!METHODS.has(method)) return json({error:"To‘lov usuli tanlanmagan."},400,cors);
    const code=String(body.promo_code || "").trim().toUpperCase();
    let discount=0;
    if(code) {
     discount=getDiscount(code,env);
     if(discount===null) return json({error:"Promo-kod noto‘g‘ri yoki faol emas."},400,cors);
    }
    const amount=Math.round(plan.amount*(100-discount)/100);
    const orderId=crypto.randomUUID();
    const successUrl=String(body.success_url || "");
    const cancelUrl=String(body.cancel_url || "");
    if(!successUrl.startsWith("https://") || !cancelUrl.startsWith("https://")) {
     return json({error:"Qaytish manzili HTTPS bo‘lishi kerak."},400,cors);
    }
    const adapterResult=await callPaymentAdapter(env,{
     action:"create_checkout",order_id:orderId,plan_id:planId,plan_name:plan.name,
     amount,currency:"UZS",payment_method:method,discount_percent:discount,
     return_url:successUrl,cancel_url:cancelUrl
    });
    const checkoutUrl=String(adapterResult.checkout_url || "");
    const sessionId=String(adapterResult.session_id || "");
    if(!checkoutUrl.startsWith("https://") || !sessionId) {
     return json({error:"To‘lov adapteri HTTPS checkout havolasi yoki session ID qaytarmadi."},502,cors);
    }
    return json({checkout_url:checkoutUrl,session_id:sessionId,order_id:orderId},200,cors);
   }
   if(url.pathname==="/api/payment/status" && request.method==="GET") {
    const sessionId=url.searchParams.get("session_id") || "";
    if(!sessionId) return json({error:"Payment session ID kerak."},400,cors);
    const status=await callPaymentAdapter(env,{action:"get_payment_status",session_id:sessionId});
    const paid=status.paid===true && Boolean(PLANS[String(status.plan_id || "")]);
    return json({paid,plan_id:paid ? String(status.plan_id) : null},200,cors);
   }
   return json({error:"API endpoint topilmadi."},404,cors);
  } catch(error) {
   return json({error:error && error.message ? error.message : "Server xatoligi."},500,cors);
  }
 }
};
