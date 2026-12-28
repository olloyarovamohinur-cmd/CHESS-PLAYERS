// Cloudflare Worker for Video Studio.
// Bind KV namespace as ORDERS. Configure all credentials as Worker secrets/variables.
// Secrets: KLING_API_KEY, PAYME_MERCHANT_SECRET, PAYME_CALLBACK_PASSWORD, PROMO_CODES_JSON.
// Variables: SUPABASE_URL, SUPABASE_ANON_KEY, PAYME_MERCHANT_ID, ALLOWED_ORIGINS.
const PLANS={
 "12h":{name:"12 soat",amount:15000},
 "1d":{name:"1 kun",amount:25000},
 "7d":{name:"1 hafta",amount:99000},
 "30d":{name:"1 oy",amount:299000}
};
const KLING_BASE="https://api-singapore.klingai.com";

function cors(request,env){
 const origin=request.headers.get("Origin")||"";
 const allow=String(env.ALLOWED_ORIGINS||"*").split(",").map(s=>s.trim()).filter(Boolean);
 const value=allow.includes("*")?"*":(allow.includes(origin)?origin:"null");
 return {"Access-Control-Allow-Origin":value,"Access-Control-Allow-Methods":"GET,POST,OPTIONS","Access-Control-Allow-Headers":"Content-Type,Authorization","Access-Control-Max-Age":"86400","Vary":"Origin"};
}
function reply(data,status=200,headers={}){
 return new Response(JSON.stringify(data),{status,headers:{"Content-Type":"application/json; charset=utf-8","Cache-Control":"no-store",...headers}});
}
function error(message,status=400){return reply({error:message},status);}
async function userFromRequest(request,env){
 const token=(request.headers.get("Authorization")||"").replace(/^Bearer\s+/i,"");
 if(!token||!env.SUPABASE_URL||!env.SUPABASE_ANON_KEY)return null;
 const response=await fetch(env.SUPABASE_URL.replace(/\/$/,"")+"/auth/v1/user",{
  headers:{apikey:env.SUPABASE_ANON_KEY,Authorization:"Bearer "+token}
 });
 if(!response.ok)return null;
 const user=await response.json().catch(()=>null);
 return user&&user.id?user:null;
}
function promoMap(env){
 try{const data=JSON.parse(env.PROMO_CODES_JSON||"{}");return data&&typeof data==="object"&&!Array.isArray(data)?data:{};}catch{return {};}
}
function promoDiscount(code,env){
 if(!code)return 0;
 const value=promoMap(env)[String(code).trim().toUpperCase()];
 const percent=Number(value);
 return Number.isFinite(percent)&&percent>=0&&percent<=100?percent:null;
}
async function sha1(text){
 const bytes=new TextEncoder().encode(text);
 const digest=await crypto.subtle.digest("SHA-1",bytes);
 return [...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
}
async function paymeSignature(params,secret){
 const parts=[secret,...Object.keys(params).filter(k=>k!=="signature"&&params[k]!==null&&params[k]!==undefined&&params[k]!=="").sort().map(k=>String(params[k]))];
 return sha1(parts.join("|"));
}
async function klingFetch(path,requestInit,env){
 if(!env.KLING_API_KEY)throw new Error("Kling API kaliti serverda sozlanmagan.");
 const response=await fetch(KLING_BASE+path,{
  ...requestInit,
  headers:{Authorization:"Bearer "+env.KLING_API_KEY,"Content-Type":"application/json",...(requestInit?.headers||{})}
 });
 const data=await response.json().catch(()=>({}));
 if(!response.ok||Number(data.code||0)!==0)throw new Error(data.message||data.msg||"Kling AI so‘rovni qabul qilmadi. Balans va API ruxsatlarini tekshiring.");
 return data;
}
function requireOrders(env){
 if(!env.ORDERS)throw new Error("Cloudflare KV binding ORDERS sozlanmagan.");
 return env.ORDERS;
}
async function createPaymeToken(body,user,request,env){
 if(!env.PAYME_MERCHANT_ID||!env.PAYME_MERCHANT_SECRET)throw new Error("Payme Merchant ID va maxfiy kalit Cloudflare’da sozlanmagan.");
 const kv=requireOrders(env);
 const plan=PLANS[String(body.plan_id||"")];
 if(!plan)throw new Error("Tarif topilmadi.");
 const code=String(body.promo_code||"").trim().toUpperCase();
 let percent=0;
 if(code){percent=promoDiscount(code,env);if(percent===null)throw new Error("Promo-kod noto‘g‘ri yoki faol emas.");}
 const amountUZS=Math.round(plan.amount*(100-percent)/100);
 const orderId=crypto.randomUUID();
 const callbackUrl=new URL("/api/payme/callback",request.url).href;
 const params={
  server_callback_url:callbackUrl,
  order_id:orderId,
  currency:"UZS",
  merchant_id:Number(env.PAYME_MERCHANT_ID),
  order_desc:"Video Studio — "+plan.name,
  amount:amountUZS*100
 };
 params.signature=await paymeSignature(params,env.PAYME_MERCHANT_SECRET);
 await kv.put("order:"+orderId,JSON.stringify({
  order_id:orderId,user_id:user.id,plan_id:body.plan_id,amount:params.amount,
  amount_uzs:amountUZS,status:"pending",created_at:Date.now(),discount_percent:percent
 }));
 const response=await fetch("https://pay.payme.uz/api/checkout/token",{
  method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({request:params})
 });
 const data=await response.json().catch(()=>({}));
 const token=data.response?.token||data.token;
 if(!response.ok||!token){
  await kv.delete("order:"+orderId);
  throw new Error(data.response?.error_message||data.response?.message||"Payme token yaratilmadi. Merchant sozlamalarini tekshiring.");
 }
 return {token,order_id:orderId,amount:amountUZS,plan_id:body.plan_id};
}
function rpcError(id,code,message){
 return {jsonrpc:"2.0",id,error:{code,message:{uz:message,ru:message,en:message}}};
}
function rpcResult(id,result){return {jsonrpc:"2.0",id,result};}
function decodeBasic(value){
 try{return atob(String(value||"").replace(/^Basic\s+/i,""));}catch{return "";}
}
async function paymeCallback(request,env){
 const body=await request.json().catch(()=>null);
 const id=body?.id??null;
 if(!env.PAYME_CALLBACK_PASSWORD)return reply(rpcError(id,-32504,"Payme callback password is not configured"));
 const auth=decodeBasic(request.headers.get("Authorization"));
 if(auth!=="Paycom:"+env.PAYME_CALLBACK_PASSWORD)return reply(rpcError(id,-32504,"Unauthorized"));
 try{
 const kv=requireOrders(env);
 if(!body||!body.method)return reply(rpcError(id,-32600,"Invalid request"));
 const method=body.method,params=body.params||{};
 const getOrder=async orderId=>{const raw=await kv.get("order:"+String(orderId));return raw?JSON.parse(raw):null;};
 const getTx=async txId=>{const raw=await kv.get("payme:tx:"+String(txId));return raw?JSON.parse(raw):null;};
 if(method==="CheckPerformTransaction"){
  const order=await getOrder(params.account?.order_id);
  if(!order||order.status!=="pending")return reply(rpcError(id,-31050,"Buyurtma topilmadi yoki faol emas."));
  if(Number(params.amount)!==Number(order.amount))return reply(rpcError(id,-31001,"To‘lov summasi noto‘g‘ri."));
  return reply(rpcResult(id,{allow:true}));
 }
 if(method==="CreateTransaction"){
  const order=await getOrder(params.account?.order_id);
  if(!order)return reply(rpcError(id,-31050,"Buyurtma topilmadi yoki faol emas."));
  if(Number(params.amount)!==Number(order.amount))return reply(rpcError(id,-31001,"To‘lov summasi noto‘g‘ri."));
  const existing=await getTx(params.id);
  if(existing){
   if(existing.order_id!==order.order_id||Number(existing.amount)!==Number(params.amount))return reply(rpcError(id,-31008,"Tranzaksiya identifikatori boshqa buyurtmaga bog‘langan."));
   return reply(rpcResult(id,{create_time:existing.create_time,transaction:String(params.id),state:existing.state}));
  }
  if(order.status!=="pending")return reply(rpcError(id,-31050,"Buyurtma topilmadi yoki faol emas."));
  const tx={id:String(params.id),order_id:order.order_id,amount:Number(params.amount),account:params.account||{order_id:order.order_id},create_time:Number(params.time)||Date.now(),perform_time:0,cancel_time:0,state:1,reason:null};
  await kv.put("payme:tx:"+tx.id,JSON.stringify(tx));
  order.status="processing";order.transaction_id=tx.id;await kv.put("order:"+order.order_id,JSON.stringify(order));
  return reply(rpcResult(id,{create_time:tx.create_time,transaction:tx.id,state:1}));
 }
 if(method==="PerformTransaction"){
  const tx=await getTx(params.id);
  if(!tx)return reply(rpcError(id,-31003,"Tranzaksiya topilmadi."));
  if(tx.state===2)return reply(rpcResult(id,{transaction:tx.id,perform_time:tx.perform_time,state:2}));
  if(tx.state!==1)return reply(rpcError(id,-31008,"Tranzaksiyani amalga oshirib bo‘lmaydi."));
  tx.perform_time=Date.now();tx.state=2;
  await kv.put("payme:tx:"+tx.id,JSON.stringify(tx));
  const order=await getOrder(tx.order_id);
  if(order){order.status="paid";order.paid_at=Date.now();await kv.put("order:"+order.order_id,JSON.stringify(order));}
  return reply(rpcResult(id,{transaction:tx.id,perform_time:tx.perform_time,state:2}));
 }
 if(method==="CancelTransaction"){
  const tx=await getTx(params.id);
  if(!tx)return reply(rpcError(id,-31003,"Tranzaksiya topilmadi."));
  if(tx.state===1){tx.state=-1;tx.cancel_time=Date.now();tx.reason=params.reason??null;}
  else if(tx.state===2){tx.state=-2;tx.cancel_time=Date.now();tx.reason=params.reason??null;}
  await kv.put("payme:tx:"+tx.id,JSON.stringify(tx));
  const order=await getOrder(tx.order_id);
  if(order){order.status=tx.state===-2?"refunded":"cancelled";await kv.put("order:"+order.order_id,JSON.stringify(order));}
  return reply(rpcResult(id,{transaction:tx.id,cancel_time:tx.cancel_time,state:tx.state}));
 }
 if(method==="CheckTransaction"){
  const tx=await getTx(params.id);
  if(!tx)return reply(rpcError(id,-31003,"Tranzaksiya topilmadi."));
  return reply(rpcResult(id,{create_time:tx.create_time,perform_time:tx.perform_time,cancel_time:tx.cancel_time,transaction:tx.id,state:tx.state,reason:tx.reason}));
 }
 if(method==="GetStatement"){
  const transactions=[];
  let cursor;
  do{
   const list=await kv.list({prefix:"payme:tx:",limit:1000,cursor});
   for(const key of list.keys){
    const tx=await getTx(key.name.slice("payme:tx:".length));
    if(tx&&tx.create_time>=Number(params.from||0)&&tx.create_time<=Number(params.to||Date.now()))transactions.push({
     id:tx.id,time:tx.create_time,amount:Number(tx.amount)||0,account:tx.account||{order_id:tx.order_id},create_time:tx.create_time,perform_time:tx.perform_time,cancel_time:tx.cancel_time,transaction:tx.id,state:tx.state,reason:tx.reason
    });
   }
   cursor=list.list_complete?undefined:list.cursor;
  }while(cursor);
  transactions.sort((a,b)=>a.time-b.time);
  return reply(rpcResult(id,{transactions}));
 }
 return reply(rpcError(id,-32601,"Method not found"));
 }catch(e){
  return reply(rpcError(id,-32400,e.message||"Internal server error"));
 }
}
async function handle(request,env){
 const url=new URL(request.url),path=url.pathname;
 if(path==="/api/health"&&request.method==="GET")return reply({ok:true,service:"video-studio-api"});
 if(path==="/api/payme/callback"&&request.method==="POST")return paymeCallback(request,env);
 if(path==="/api/promo/validate"&&request.method==="POST"){
  const user=await userFromRequest(request,env);if(!user)return error("Avval akkauntga kiring.",401);
  const body=await request.json().catch(()=>({})),code=String(body.code||"").trim().toUpperCase();
  if(!code)return error("Promo-kodni kiriting.");
  const percent=promoDiscount(code,env);
  if(percent===null)return reply({valid:false,error:"Promo-kod noto‘g‘ri yoki faol emas."});
  return reply({valid:true,discount_percent:percent});
 }
 if(path==="/api/payme/create"&&request.method==="POST"){
  const user=await userFromRequest(request,env);if(!user)return error("Avval akkauntga kiring.",401);
  try{return reply(await createPaymeToken(await request.json(),user,request,env));}
  catch(e){return error(e.message||"Payme buyurtmasini yaratib bo‘lmadi.",502);}
 }
 if(path==="/api/payme/status"&&request.method==="GET"){
  const user=await userFromRequest(request,env);if(!user)return error("Avval akkauntga kiring.",401);
  try{
   const kv=requireOrders(env),orderId=url.searchParams.get("order_id");
   if(!orderId)return error("order_id kerak.");
   const raw=await kv.get("order:"+orderId),order=raw?JSON.parse(raw):null;
   if(!order||order.user_id!==user.id)return error("Buyurtma topilmadi.",404);
   return reply({paid:order.status==="paid",status:order.status,plan_id:order.status==="paid"?order.plan_id:null});
  }catch(e){return error(e.message||"To‘lov holatini tekshirib bo‘lmadi.",503);}
 }
 if(path==="/api/video/create"&&request.method==="POST"){
  const user=await userFromRequest(request,env);if(!user)return error("Video yaratishdan oldin akkauntga kiring.",401);
  const body=await request.json().catch(()=>({}));
  const prompt=String(body.prompt||"").trim();
  if(!prompt||prompt.length>5000)return error("Video tavsifini kiriting (5000 belgigacha).");
  const duration=String(body.duration||"5");
  if(!["5","10"].includes(duration))return error("Kling bu sozlamada 5 yoki 10 soniyalik videoni qo‘llaydi.");
  const mode=body.mode==="pro"?"pro":"std";
  const imageData=typeof body.image_data==="string"?body.image_data:"";
  const negative_prompt="blurry, flicker, distorted face, extra limbs, inconsistent subject, unstable motion, watermark, unwanted text";
  let endpoint,taskType,payload;
  if(imageData){
   const match=imageData.match(/^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/);
   if(!match)return error("Rasm formati PNG, JPG yoki WebP bo‘lishi kerak.");
   endpoint="/v1/videos/image2video";taskType="image2video";
   payload={model_name:"kling-v2-6",image:match[2],prompt,negative_prompt,duration,mode,sound:"off"};
  }else{
   endpoint="/v1/videos/text2video";taskType="text2video";
   payload={model_name:"kling-v2-6",prompt,negative_prompt,duration,mode,sound:"off",aspect_ratio:String(body.aspect_ratio||"16:9")};
  }
  try{
   const result=await klingFetch(endpoint,{method:"POST",body:JSON.stringify(payload)},env);
   const data=result.data||{};
   if(!data.task_id)return error(result.message||"Kling task ID qaytarmadi.",502);
   return reply({task_id:data.task_id,task_type:taskType,task_status:data.task_status||"submitted",data});
  }catch(e){return error(e.message||"Kling video vazifasini yuborib bo‘lmadi.",502);}
 }
 if(path==="/api/video/status"&&request.method==="GET"){
  const user=await userFromRequest(request,env);if(!user)return error("Avval akkauntga kiring.",401);
  const taskId=url.searchParams.get("task_id"),type=url.searchParams.get("task_type");
  if(!taskId||!["text2video","image2video"].includes(type))return error("Video task ma’lumotlari noto‘g‘ri.");
  try{
   const result=await klingFetch("/v1/videos/"+type+"/"+encodeURIComponent(taskId),{method:"GET"},env);
   const data=result.data||{};
   const videos=data.task_result?.videos||[];
   return reply({data,video_url:videos[0]?.url||null});
  }catch(e){return error(e.message||"Video holatini tekshirib bo‘lmadi.",502);}
 }
 return error("API route topilmadi.",404);
}
export default {
 async fetch(request,env){
  const headers=cors(request,env);
  if(request.method==="OPTIONS")return new Response(null,{status:204,headers});
  try{
   const response=await handle(request,env);
   const out=new Response(response.body,response);
   for(const [k,v] of Object.entries(headers))out.headers.set(k,v);
   return out;
  }catch(e){return reply({error:e.message||"Server xatoligi."},500,headers);}
 }
};
