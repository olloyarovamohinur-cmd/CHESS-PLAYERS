// Video Studio browser controller.
// No promo-code list or payment secret is stored in this public file.
const $ = id => document.getElementById(id);
const API_BASE = String(window.VIDEO_STUDIO_API_BASE || "").replace(/\/$/, "");
const PLANS = [
 {id:"12h",name:"12 soat",price:15000},
 {id:"1d",name:"1 kun",price:25000},
 {id:"7d",name:"1 hafta",price:99000},
 {id:"30d",name:"1 oy",price:299000}
];
let selectedPlan = null;
let appliedPromo = null;
let promptWorker = null;
let lastVideoUrl = null;
let videoBusy = false;

const money = amount => Math.round(amount).toLocaleString("uz-UZ") + " so‘m";
function showScreen(screen) {
 $("plansScreen").hidden = screen !== "plans";
 $("checkoutScreen").hidden = screen !== "checkout";
 $("studioScreen").hidden = screen !== "studio";
 window.scrollTo({top:0,behavior:"smooth"});
}
async function apiRequest(path, options={}) {
 if (!API_BASE) throw new Error("Server API hali ulanmagan. Promo-kod tekshiruvi va to‘lov uchun server manzili sozlanishi kerak.");
 const response = await fetch(API_BASE + path, {
  ...options,
  headers:{"Content-Type":"application/json",...(options.headers||{})}
 });
 const data = await response.json().catch(()=>({}));
 if (!response.ok) throw new Error(data.error || "Server so‘rovni bajara olmadi ("+response.status+").");
 return data;
}
function renderPlans() {
 const container = $("cards");
 container.replaceChildren();
 PLANS.forEach(plan => {
  const card = document.createElement("article");
  card.className = "card tariff";
  const name = document.createElement("div");
  name.className = "period";
  name.textContent = plan.name;
  const desc = document.createElement("p");
  desc.className = "muted";
  desc.textContent = "Video studiyasidan " + plan.name + " foydalanish";
  const price = document.createElement("div");
  price.className = "price";
  price.textContent = money(plan.price);
  const pay = document.createElement("button");
  pay.className = "paybtn";
  pay.type = "button";
  pay.textContent = "To‘lash";
  pay.addEventListener("click",()=>openCheckout(plan));
  card.append(name,desc,price,pay);
  container.append(card);
 });
}
function openCheckout(plan) {
 selectedPlan = plan;
 appliedPromo = null;
 $("chosenPlan").textContent = plan.name + " tarifi uchun to‘lov.";
 $("promoCode").value = "";
 $("promoMessage").textContent = "";
 $("promoMessage").className = "";
 $("paymentMessage").textContent = "";
 updateAmount(plan.price,0);
 showScreen("checkout");
}
function updateAmount(base,percent) {
 const finalAmount = Math.round(base*(100-percent)/100);
 $("basePrice").textContent = money(base);
 $("discountValue").textContent = percent + "%";
 $("finalPrice").textContent = money(finalAmount);
}
async function validatePromo() {
 if (!selectedPlan) return;
 const code = $("promoCode").value.trim().toUpperCase();
 appliedPromo = null;
 if (!code) {
  $("promoMessage").textContent = "Promo-kodni kiriting.";
  $("promoMessage").className = "error";
  updateAmount(selectedPlan.price,0);
  return;
 }
 $("applyPromo").disabled = true;
 $("promoMessage").textContent = "Promo-kod tekshirilmoqda…";
 $("promoMessage").className = "";
 try {
  const result = await apiRequest("/api/promo/validate",{
   method:"POST",body:JSON.stringify({code,plan_id:selectedPlan.id})
  });
  if (!result.valid || !Number.isFinite(Number(result.discount_percent))) throw new Error("Promo-kod yaroqsiz.");
  const percent = Math.max(0,Math.min(100,Number(result.discount_percent)));
  appliedPromo = {code,percent};
  updateAmount(selectedPlan.price,percent);
  $("promoMessage").textContent = "Promo-kod qabul qilindi. Chegirma: "+percent+"%.";
  $("promoMessage").className = "success";
 } catch(error) {
  appliedPromo = null;
  updateAmount(selectedPlan.price,0);
  $("promoMessage").textContent = error.message;
  $("promoMessage").className = "error";
 } finally {
  $("applyPromo").disabled = false;
 }
}
$("applyPromo").addEventListener("click",validatePromo);
$("promoCode").addEventListener("keydown",event=>{
 if(event.key==="Enter"){event.preventDefault();validatePromo();}
});
$("promoCode").addEventListener("input",()=>{
 const current=$("promoCode").value.trim().toUpperCase();
 if(appliedPromo && current!==appliedPromo.code) {
  appliedPromo=null;
  if(selectedPlan) updateAmount(selectedPlan.price,0);
  $("promoMessage").textContent="Kod o‘zgardi. Chegirmani qo‘llash uchun qayta tekshiring.";
  $("promoMessage").className="";
 }
});
$("backToPlans").addEventListener("click",()=>showScreen("plans"));

$("payNow").addEventListener("click",async()=>{
 if(!selectedPlan)return;
 const selectedMethod = document.querySelector('input[name="payMethod"]:checked');
 const method = selectedMethod ? selectedMethod.value : "visa";
 $("payNow").disabled = true;
 $("paymentMessage").textContent = "To‘lov provayderiga ulanish…";
 $("paymentMessage").className = "";
 try {
  const result = await apiRequest("/api/checkout/create",{
   method:"POST",
   body:JSON.stringify({
    plan_id:selectedPlan.id,
    promo_code:appliedPromo ? appliedPromo.code : null,
    payment_method:method,
    success_url:window.location.origin+window.location.pathname+"?payment_return=1",
    cancel_url:window.location.href
   })
  });
  if(!result.checkout_url)throw new Error("Provayder xavfsiz to‘lov havolasini qaytarmadi.");
  const target = new URL(result.checkout_url);
  if(target.protocol!=="https:")throw new Error("To‘lov havolasi HTTPS bo‘lishi shart.");
  window.location.assign(target.href);
 } catch(error) {
  $("paymentMessage").textContent=error.message;
  $("paymentMessage").className="error";
  $("payNow").disabled=false;
 }
});

async function verifyReturnedPayment() {
 const params = new URLSearchParams(window.location.search);
 const sessionId = params.get("session_id");
 const returned = params.get("payment_return")==="1";
 if(!returned)return;
 if(!sessionId) {
  $("paymentMessage").textContent="To‘lov sessiyasi topilmadi. To‘lov holatini provayderdan tekshirish kerak.";
  $("paymentMessage").className="error";
  showScreen("plans");
  return;
 }
 showScreen("checkout");
 $("chosenPlan").textContent="To‘lov holati tekshirilmoqda…";
 try {
  const status = await apiRequest("/api/payment/status?session_id="+encodeURIComponent(sessionId),{method:"GET"});
  if(status.paid===true && status.plan_id) {
   const plan = PLANS.find(item=>item.id===status.plan_id);
   if(!plan)throw new Error("To‘lov tasdiqlandi, lekin tarif ma’lumoti topilmadi.");
   $("activePlan").textContent=plan.name+" tarifi — to‘lov server tomonidan tasdiqlandi.";
   showScreen("studio");
   history.replaceState({},document.title,window.location.pathname);
  } else {
   throw new Error("To‘lov hali tasdiqlanmadi. Tasdiq bo‘lmaguncha studiya yopiq.");
  }
 } catch(error) {
  $("chosenPlan").textContent="To‘lov tasdiqlanmadi.";
  $("paymentMessage").textContent=error.message;
  $("paymentMessage").className="error";
  showScreen("checkout");
 }
}

function preparePrompt() {
 const brief=$("brief").value.trim();
 if(!brief){$("output").textContent="Avval video tavsifini yozing.";return;}
 try{
  if(!promptWorker){
   promptWorker=new Worker("./worker.js");
   promptWorker.onmessage=({data})=>{
    $("output").textContent=data.ok?data.output:data.error;
    $("copy").hidden=!data.ok;
   };
   promptWorker.onerror=()=>{$("output").textContent="Worker yuklanmadi. HTTPS orqali oching.";};
  }
  $("output").textContent="Prompt tayyorlanmoqda…";
  promptWorker.postMessage({brief,style:$("style").value,camera:$("camera").value,ratio:$("ratio").value,duration:$("duration").value});
 }catch(error){$("output").textContent="Worker ishga tushmadi: "+error.message;}
}
$("prepare").addEventListener("click",preparePrompt);
$("copy").addEventListener("click",async()=>{
 try{await navigator.clipboard.writeText($("output").textContent);$("copy").textContent="Nusxalandi";}
 catch(error){$("copy").textContent="Matnni belgilang va nusxalang";}
});

$("render").addEventListener("click",async()=>{
 const file=$("reference").files[0],out=$("output");
 if(videoBusy)return;
 if(!file||!file.type.startsWith("image/")){out.textContent="Avval rasm faylini yuklang.";return;}
 if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream){out.textContent="Brauzer video yozishni qo‘llamaydi. Chrome yoki Edge ishlating.";return;}
 const mime=["video/webm;codecs=vp9","video/webm;codecs=vp8","video/webm"].find(type=>MediaRecorder.isTypeSupported(type));
 if(!mime){out.textContent="WebM yozish qo‘llanmaydi.";return;}
 videoBusy=true;$("render").disabled=true;
 const imageUrl=URL.createObjectURL(file);let stream;
 try{
  const image=new Image();image.src=imageUrl;await image.decode();
  const canvas=$("preview"),dimensions=$("ratio").value.split(":").map(Number);
  canvas.width=1280;canvas.height=Math.round(1280*dimensions[1]/dimensions[0]);
  if(canvas.height>1280){canvas.height=1280;canvas.width=Math.round(1280*dimensions[0]/dimensions[1]);}
  const ctx=canvas.getContext("2d");canvas.hidden=false;
  const seconds=parseInt($("duration").value,10)||5;
  const draw=progress=>{
   const scale=Math.max(canvas.width/image.width,canvas.height/image.height)*(1+.10*progress);
   const width=image.width*scale,height=image.height*scale;
   ctx.clearRect(0,0,canvas.width,canvas.height);
   ctx.drawImage(image,(canvas.width-width)/2,(canvas.height-height)/2,width,height);
  };
  draw(0);stream=canvas.captureStream(30);
  const recorder=new MediaRecorder(stream,{mimeType:mime}),chunks=[];
  recorder.ondataavailable=event=>{if(event.data.size)chunks.push(event.data);};
  const finished=new Promise((resolve,reject)=>{recorder.onstop=resolve;recorder.onerror=()=>reject(new Error("Video yozishda xatolik."));});
  recorder.start();out.textContent="Video tayyorlanmoqda… "+seconds+" soniya.";
  await new Promise(resolve=>{
   const start=performance.now();
   function frame(now){const progress=Math.min(1,(now-start)/(seconds*1000));draw(progress);if(progress<1)requestAnimationFrame(frame);else resolve();}
   requestAnimationFrame(frame);
  });
  recorder.stop();await finished;
  if(lastVideoUrl)URL.revokeObjectURL(lastVideoUrl);
  lastVideoUrl=URL.createObjectURL(new Blob(chunks,{type:"video/webm"}));
  $("resultVideo").src=lastVideoUrl;$("resultVideo").hidden=false;
  $("download").href=lastVideoUrl;$("download").hidden=false;
  out.textContent="Video tayyor. Bu rasmga sekin kamera yaqinlashishi qo‘shilgan WebM video.";
 }catch(error){out.textContent="Video yaratilmadi: "+error.message;}
 finally{URL.revokeObjectURL(imageUrl);if(stream)stream.getTracks().forEach(track=>track.stop());videoBusy=false;$("render").disabled=false;}
});

renderPlans();
showScreen("plans");
verifyReturnedPayment();
