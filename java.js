(function(){
 const $=id=>document.getElementById(id);
 const plans=[
  {id:"12h",name:"12 soat",price:15000,description:"12 soatlik kirish"},
  {id:"1d",name:"1 kun",price:25000,description:"Bir kunlik kirish"},
  {id:"7d",name:"1 hafta",price:99000,description:"7 kunlik kirish"},
  {id:"30d",name:"1 oy",price:299000,description:"30 kunlik kirish"}
 ];
 let appliedPromo=null,selectedPlan=null,paymentOrder=null,paymentPoll=null;
 const money=n=>Math.round(n).toLocaleString("uz-UZ")+" so‘m";
 const discount=()=>appliedPromo?appliedPromo.percent:0;
 const price=p=>Math.round(p*(100-discount())/100);
 function show(screen){
  ["authScreen","plansScreen","checkoutScreen","studioScreen"].forEach(id=>$(id).hidden=id!==screen);
  window.scrollTo({top:0,behavior:"smooth"});
 }
 function msg(id,text,type=""){
  const el=$(id);if(!el)return;
  el.textContent=text;el.className="message"+(type?" "+type:"");
 }
 function setBusy(button,busy,label){
  if(!button)return;
  button.disabled=busy;
  if(busy){button.dataset.oldText=button.innerHTML;button.innerHTML=label||"Please wait…";}
  else if(button.dataset.oldText){button.innerHTML=button.dataset.oldText;delete button.dataset.oldText;}
 }
 function renderPlans(){
  const holder=$("planCards");holder.replaceChildren();
  for(const plan of plans){
   const card=document.createElement("article");card.className="card plan-card";
   const name=document.createElement("div");name.className="plan-name";name.textContent=plan.name;
   const sub=document.createElement("div");sub.className="plan-sub";sub.textContent=plan.description;
   const amount=document.createElement("div");amount.className="plan-price";
   const button=document.createElement("button");button.type="button";button.className="plan-button";button.textContent="Choose plan →";
   button.addEventListener("click",()=>openCheckout(plan));
   card.append(name,sub,amount,button);card.dataset.planId=plan.id;holder.append(card);
  }
  updatePlanPrices();
 }
 function updatePlanPrices(){
  holderPrices();
 }
 function holderPrices(){
  document.querySelectorAll("[data-plan-id]").forEach(card=>{
   const plan=plans.find(x=>x.id===card.dataset.planId);if(!plan)return;
   const area=card.querySelector(".plan-price");area.replaceChildren();
   if(appliedPromo){
    const old=document.createElement("span");old.className="old-price";old.textContent=money(plan.price);
    const current=document.createElement("span");current.textContent=money(price(plan.price));
    area.append(old,current);
   }else area.textContent=money(plan.price);
  });
 }
 function openCheckout(plan){
  selectedPlan=plan;
  $("chosenPlan").textContent=plan.name+" tarifini tanladingiz.";
  $("summaryPlan").textContent=plan.name;
  $("basePrice").textContent=money(plan.price);
  $("discountValue").textContent=discount()+"%";
  $("finalPrice").textContent=money(price(plan.price));
  $("payme-checkout").replaceChildren();
  paymentOrder=null;
  msg("paymentMessage","");
  $("openPaymeButton").hidden=false;
  show("checkoutScreen");
 }
 async function applyPromo(event){
  event.preventDefault();
  const input=$("promoInput"),button=$("promoForm").querySelector("button"),code=input.value.trim().toUpperCase();
  if(!code){appliedPromo=null;updatePlanPrices();msg("promoMessage","Promo-kodni kiriting.","error");return;}
  setBusy(button,true,"Checking…");msg("promoMessage","Promo-kod tekshirilmoqda…");
  try{
   const result=await StudioAPI.request("/api/promo/validate",{method:"POST",body:JSON.stringify({code})});
   if(result.valid!==true||!Number.isFinite(Number(result.discount_percent)))throw new Error("Promo-kod noto‘g‘ri yoki faol emas.");
   const percent=Number(result.discount_percent);
   if(percent<0||percent>=100)throw new Error("Promo-kod noto‘g‘ri yoki chegirma chegaradan oshdi.");
   appliedPromo={code,percent};updatePlanPrices();
   msg("promoMessage","Promo-kod qabul qilindi — "+percent+"% chegirma barcha tariflarga qo‘llandi.","success");
  }catch(error){
   appliedPromo=null;updatePlanPrices();msg("promoMessage",error.message,"error");
  }finally{setBusy(button,false);}
 }
 $("promoForm").addEventListener("submit",applyPromo);
 $("promoInput").addEventListener("input",()=>{
  if(appliedPromo&&$("promoInput").value.trim().toUpperCase()!==appliedPromo.code){
   appliedPromo=null;updatePlanPrices();msg("promoMessage","Kod o‘zgardi. Chegirmani qayta tekshiring.");
  }
 });
 $("backToPlans").addEventListener("click",()=>show("plansScreen"));
 async function checkOrder(orderId){
  try{
   const result=await StudioAPI.request("/api/payme/status?order_id="+encodeURIComponent(orderId));
   if(result.paid===true){
    const entitlement=await StudioAPI.request("/api/subscription/status");
    if(!entitlement.active)throw new Error("To‘lov qabul qilindi, lekin tarif huquqi hali faollashmagan. Holatni qayta tekshiring.");
    clearInterval(paymentPoll);paymentPoll=null;
    window.StudioActivePlan=entitlement.plan_id;
    const p=plans.find(x=>x.id===entitlement.plan_id);
    $("activePlan").textContent=(p?p.name:"Tanlangan tarif")+" tarifi faol. Amal qilish muddati: "+new Date(entitlement.expires_at).toLocaleString("uz-UZ");
    show("studioScreen");msg("paymentMessage","To‘lov muvaffaqiyatli tasdiqlandi.","success");
   }else if(result.status==="cancelled"||result.status==="refunded"){
    clearInterval(paymentPoll);paymentPoll=null;
    msg("paymentMessage","To‘lov bekor qilingan yoki qaytarilgan. Yangi buyurtma yarating.","error");
   }
  }catch(error){msg("paymentMessage",error.message||"To‘lov holatini tekshirib bo‘lmadi. Qayta tekshirilmoqda…","error");}
 }
 function startPaymentPolling(orderId){
  if(paymentPoll)clearInterval(paymentPoll);
  paymentPoll=setInterval(()=>checkOrder(orderId),4000);
 }
 $("openPaymeButton").addEventListener("click",async()=>{
  if(!selectedPlan){msg("paymentMessage","Avval tarifni tanlang.","error");return;}
  const button=$("openPaymeButton");setBusy(button,true,"Securing order…");msg("paymentMessage","Payme xavfsiz to‘lov shakli tayyorlanmoqda…");
  try{
   const result=await StudioAPI.request("/api/payme/create",{method:"POST",body:JSON.stringify({
    plan_id:selectedPlan.id,promo_code:appliedPromo?appliedPromo.code:null
   })});
   if(!result.token||!result.order_id)throw new Error("Payme token qaytmadi. Merchant sozlamalarini tekshirish kerak.");
   if(typeof window.checkout!=="function")throw new Error("Payme formasi yuklanmadi. Sahifani yangilang va qayta urinib ko‘ring.");
   const opts={
    options:{
     methods:["card"],methods_disabled:[],card_icons:["visa","mastercard","humo","uzcard"],
     active_tab:"card",fields:false,title:"Video Studio",link:window.location.href,
     full_screen:false,button:true,email:true,
     theme:{type:"light",preset:"euphoric_pink"}
    },
    params:{token:result.token}
   };
   $("payme-checkout").replaceChildren();
   window.checkout("#payme-checkout",opts);
   paymentOrder=result.order_id;
   startPaymentPolling(paymentOrder);
   msg("paymentMessage","Karta ma’lumotlarini shu oynada xavfsiz kiriting. Bank tasdiqlashi talab qilinsa, bankingiz kod yuboradi.","success");
  }catch(error){msg("paymentMessage",error.message,"error");}
  finally{setBusy(button,false);}
 });
 async function logout(){
  try{
   if(window.StudioAuth?.configured)await StudioAuth.signOut();
   show("authScreen");
  }catch(error){alert(error.message||"Chiqish amalga oshmadi.");}
 }
 $("logoutButton").addEventListener("click",logout);
 $("studioLogout").addEventListener("click",logout);
 const extendPlanButton=$("extendPlanButton");
 if(extendPlanButton)extendPlanButton.addEventListener("click",()=>show("plansScreen"));
 let checkedUserId=null,checkingUserId=null;
 document.addEventListener("studio:auth-change",async event=>{
  const session=event.detail?.session;
  if(!session){
   checkedUserId=null;checkingUserId=null;
   show("authScreen");return;
  }
  const user=event.detail.user||session.user;
  const userId=user?.id;
  if(!userId)return;
  if(checkedUserId===userId||checkingUserId===userId)return;
  checkingUserId=userId;
  show("plansScreen");
  msg("accountMessage","Hisobingiz va tarifingiz tekshirilmoqda…");
  try{
   if(StudioAPI.base){
    StudioAPI.request("/api/audit/login",{method:"POST",body:JSON.stringify({provider:user?.app_metadata?.provider||"unknown"})}).catch(()=>{});
   }
   const entitlement=await StudioAPI.request("/api/subscription/status");
   if(entitlement.active){
    checkedUserId=userId;
    const p=plans.find(x=>x.id===entitlement.plan_id);
    $("activePlan").textContent=(p?p.name:"Tanlangan tarif")+" tarifi faol. Amal qilish muddati: "+new Date(entitlement.expires_at).toLocaleString("uz-UZ");
    show("studioScreen");
    msg("accountMessage","");
   }else{
    checkedUserId=userId;
    msg("accountMessage","Faol tarif topilmadi. Davom etish uchun tarifni tanlang.");
   }
  }catch(error){
   msg("accountMessage",error.message||"Serverga ulanib bo‘lmadi. Cloudflare sozlamalarini tekshiring.","error");
  }finally{
   checkingUserId=null;
  }
 });
 renderPlans();
 show("authScreen");
 window.StudioShowScreen=show;
 window.StudioPlanList=plans;
})();
