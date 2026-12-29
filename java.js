(function(){const $=id=>document.getElementById(id);function show(screen){["authScreen","plansScreen","checkoutScreen","studioScreen"].forEach(id=>$(id).hidden=id!==screen);window.scrollTo({top:0,behavior:"smooth"});}function msg(id,text,type=""){const el=$(id);if(!el)return;el.textContent=text;el.className="message"+(type?" "+type:"");}function busy(button,on,label){if(!button)return;if(on){button.disabled=true;button.dataset.old=button.innerHTML;button.textContent=label||"Tekshirilmoqda…";}else{button.disabled=false;if(button.dataset.old){button.innerHTML=button.dataset.old;delete button.dataset.old;}}}const pendingKey="studio_pending_promo";
$("prePromoForm").addEventListener("submit",event=>{
 event.preventDefault();
 const code=$("prePromoInput").value.trim().toUpperCase();
 if(!code){msg("prePromoMessage","Promo kodni kiriting.","error");return;}
 sessionStorage.setItem(pendingKey,code);
 msg("prePromoMessage","Kod saqlandi. Uni hisobingizga qo‘shish uchun Google yoki email orqali kiring.","success");
});
async function redeemPending(){
 const code=sessionStorage.getItem(pendingKey);
 if(!code)return;
 try{
  const result=await StudioAPI.request("/api/promo/redeem",{method:"POST",body:JSON.stringify({code})});
  sessionStorage.removeItem(pendingKey);
  await refreshCredits();
  msg("accountMessage",result.message||"Kreditlar qo‘shildi.","success");
  msg("videoMessage",result.message||"Kreditlar qo‘shildi.","success");
 }catch(error){
  show("plansScreen");$("promoInput").value=code;
  msg("promoMessage",error.message||"Promo kodni tekshirib qayta urinib ko‘ring.","error");
 }
}
let currentBalance=null;function cost(){return ($("videoDuration")?.value==="10"?120:60)*($("videoMode")?.value==="pro"?2:1);}function updateCost(){const el=$("videoCost");if(el)el.textContent=cost()+" kredit";if(currentBalance!==null&&currentBalance<cost()&&!$("studioScreen").hidden&&!$("welcomeScreen").open)window.StudioCreditWarning?.();}async function refreshCredits(){const result=await StudioAPI.request("/api/credits/status"),balance=Number(result.balance||0);currentBalance=balance;$("walletBalance").textContent=balance.toLocaleString("uz-UZ");$("studioBalance").textContent=balance.toLocaleString("uz-UZ");if(result.welcome_granted){show("studioScreen");if(!$("welcomeScreen").open)$("welcomeScreen").showModal();}else if(balance<=0){window.StudioCreditWarning?.();}return balance;}async function applyPromo(event){event.preventDefault();const code=$("promoInput").value.trim().toUpperCase(),button=$("promoForm").querySelector("button");if(!code){msg("promoMessage","Promo kodni kiriting.","error");return;}busy(button,true,"Faollashtirilmoqda…");msg("promoMessage","Kod xavfsiz tekshirilmoqda…");try{const result=await StudioAPI.request("/api/promo/redeem",{method:"POST",body:JSON.stringify({code})});await refreshCredits();$("promoInput").value="";msg("promoMessage",result.message||Number(result.credits)+" kredit hisobingizga qo‘shildi!","success");show("studioScreen");}catch(error){msg("promoMessage",error.message||"Promo kod faollashtirilmadi.","error");if(error.status===401){show("authScreen");msg("authMessage","Sessiya tasdiqlanmadi. Qayta kiring.","error");}}finally{busy(button,false);}}$("promoForm").addEventListener("submit",applyPromo);$("welcomeContinue").addEventListener("click",()=>{$("welcomeScreen").close();show("studioScreen");});$("logoutButton").addEventListener("click",logout);$("studioLogout").addEventListener("click",logout);async function logout(){currentBalance=null;try{if(window.StudioAuth?.configured)await StudioAuth.signOut();show("authScreen");}catch(error){alert(error.message||"Chiqish amalga oshmadi.");}}$("videoDuration").addEventListener("change",updateCost);$("videoMode").addEventListener("change",updateCost);updateCost();let checkedUserId=null,checkingUserId=null;document.addEventListener("studio:auth-change",async event=>{const session=event.detail?.session;if(!session){checkedUserId=null;checkingUserId=null;$("accountButton").hidden=true;show("authScreen");return;}const user=event.detail.user||session.user,userId=user?.id;if(!userId||checkedUserId===userId||checkingUserId===userId)return;checkingUserId=userId;msg("accountMessage","Hisobingiz tekshirilmoqda…");try{StudioAPI.request("/api/audit/login",{method:"POST",body:JSON.stringify({provider:user?.app_metadata?.provider||"unknown"})}).catch(()=>{});await refreshCredits();checkedUserId=userId;$("accountButton").hidden=false;show("studioScreen");msg("accountMessage","Promo kod kiriting yoki mavjud kreditlaringizdan foydalaning.");await redeemPending();}catch(error){show("authScreen");msg("authMessage",error.message||"Serverga ulanib bo‘lmadi.","error");}finally{checkingUserId=null;}});$("openWallet").addEventListener("click",()=>show("plansScreen"));
$("dialogPromo").addEventListener("click",()=>{$("creditDialog").close();show("plansScreen");});
window.StudioCreditWarning=()=>{if(!$("creditDialog").open)$("creditDialog").showModal();};
$("accountButton").addEventListener("click",async()=>{
 const session=await StudioAPI.currentSession();
 $("accountEmail").textContent=session?.user?.email||"Account";
 $("accountCredits").textContent="Balans: "+(currentBalance??0)+" kredit";
 if(!$("accountDialog").open)$("accountDialog").showModal();
});
$("accountWallet").addEventListener("click",()=>{$("accountDialog").close();show("plansScreen");});
$("accountSignout").addEventListener("click",()=>{$("accountDialog").close();logout();});
window.StudioShowScreen=show;window.StudioRefreshCredits=refreshCredits;window.StudioCreditCost=cost;})();