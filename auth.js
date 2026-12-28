(function(){
 const $=id=>document.getElementById(id);
 const cfg=window.VIDEO_STUDIO_CONFIG||{};
 const message=(text,type="")=>{
  const el=$("authMessage"); if(!el)return;
  el.textContent=text;el.className="message"+(type?" "+type:"");
 };
 const clientReady=Boolean(cfg.SUPABASE_URL&&cfg.SUPABASE_ANON_KEY&&window.supabase?.createClient);
 const client=clientReady?window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY,{
  auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:"pkce"}
 }):null;
 window.studioSupabase=client;
 let method="email",contact="";
 function setMode(next){
  method=next;
  $("emailMode").classList.toggle("active",next==="email");
  $("phoneMode").classList.toggle("active",next==="phone");
  $("contactLabel").textContent=next==="email"?"Email address":"Phone number";
  const input=$("authContact");
  input.type=next==="email"?"email":"tel";
  input.inputMode=next==="email"?"email":"tel";
  input.autocomplete=next==="email"?"email":"tel";
  input.placeholder=next==="email"?"you@gmail.com":"+998 90 123 45 67";
  input.value="";
  input.required=true;
  $("verifyCodeForm").hidden=true;
  $("sendCodeForm").hidden=false;
  message("");
 }
 function openForm(next="email"){
  $("authFormArea").hidden=false;
  $("authFormArea").scrollIntoView({behavior:"smooth",block:"nearest"});
  setMode(next);
  $("authContact").focus();
 }
 async function runButton(button,action){
  if(!button)return;
  if(!client){message("Kirish tizimi hali ulanmagan. Supabase sozlamalari kerak.","error");return;}
  button.disabled=true;button.classList.add("is-loading");
  try{await action();}
  catch(error){message(error.message||"Kirish amalga oshmadi. Qayta urinib ko‘ring.","error");}
  finally{button.disabled=false;button.classList.remove("is-loading");}
 }
 async function oauth(provider){
  await runButton(provider==="google"?$("googleLogin"):$("githubLogin"),async()=>{
   message(provider==="google"?"Google sahifasi ochilmoqda…":"GitHub sahifasi ochilmoqda…");
   const {error}=await client.auth.signInWithOAuth({
    provider,
    options:{redirectTo:window.location.origin+window.location.pathname}
   });
   if(error)throw error;
  });
 }
 $("googleLogin").addEventListener("click",()=>oauth("google"));
 $("githubLogin").addEventListener("click",()=>oauth("github"));
 $("emailStart").addEventListener("click",()=>openForm("email"));
 $("emailMode").addEventListener("click",()=>setMode("email"));
 $("phoneMode").addEventListener("click",()=>setMode("phone"));
 $("sendCodeForm").addEventListener("submit",async event=>{
  event.preventDefault();
  const button=$("sendCodeButton");
  await runButton(button,async()=>{
   contact=$("authContact").value.trim();
   if(method==="email"){
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact))throw new Error("Email manzilini to‘g‘ri kiriting.");
    const {error}=await client.auth.signInWithOtp({email:contact,options:{shouldCreateUser:true}});
    if(error)throw error;
    $("otpDestination").textContent=contact+" manziliga 6 xonali kod yuborildi.";
   }else{
    const phone=contact.replace(/[\s()-]/g,"");
    if(!/^\+[1-9]\d{7,14}$/.test(phone))throw new Error("Telefonni xalqaro formatda kiriting. Masalan: +998901234567.");
    contact=phone;
    const {error}=await client.auth.signInWithOtp({phone:contact,options:{shouldCreateUser:true}});
    if(error)throw error;
    $("otpDestination").textContent=contact+" raqamiga SMS kod yuborildi.";
   }
   $("sendCodeForm").hidden=true;
   $("verifyCodeForm").hidden=false;
   $("otpCode").value="";
   $("otpCode").focus();
   message("Tasdiqlash kodi yuborildi. Pochtangizdagi Spam papkasini ham tekshiring.","success");
  });
 });
 $("verifyCodeForm").addEventListener("submit",async event=>{
  event.preventDefault();
  const button=$("verifyCodeButton");
  await runButton(button,async()=>{
   const token=$("otpCode").value.trim();
   if(!/^\d{6}$/.test(token))throw new Error("6 xonali kodni kiriting.");
   const payload=method==="email"?{email:contact,token,type:"email"}:{phone:contact,token,type:"sms"};
   const {data,error}=await client.auth.verifyOtp(payload);
   if(error)throw error;
   if(!data.session)throw new Error("Tasdiqlandi, lekin sessiya ochilmadi. Qayta urinib ko‘ring.");
   message("Muvaffaqiyatli kirdingiz.","success");
   document.dispatchEvent(new CustomEvent("studio:auth-change",{detail:{session:data.session,user:data.user}}));
  });
 });
 $("changeContactButton").addEventListener("click",()=>{
  $("verifyCodeForm").hidden=true;$("sendCodeForm").hidden=false;
  $("authContact").value=contact;message("");
 });
 if(client){
  client.auth.onAuthStateChange((event,session)=>{
   if(session)document.dispatchEvent(new CustomEvent("studio:auth-change",{detail:{session,user:session.user}}));
   else if(event==="SIGNED_OUT")document.dispatchEvent(new CustomEvent("studio:auth-change",{detail:{session:null,user:null}}));
  });
  client.auth.getSession().then(({data,error})=>{
   if(error){message(error.message,"error");return;}
   if(data.session)document.dispatchEvent(new CustomEvent("studio:auth-change",{detail:{session:data.session,user:data.session.user}}));
  });
 }else{
  message("Davom etish uchun avval kirish xizmatini sozlash kerak.","error");
 }
 window.StudioAuth={
  get client(){return client;},
  get configured(){return Boolean(client);},
  signOut:async()=>{if(client){const {error}=await client.auth.signOut();if(error)throw error;}},
  openEmail:()=>openForm("email"),
  openPhone:()=>openForm("phone")
 };
})();
