(function(){
 const $=id=>document.getElementById(id);
 const cfg=window.VIDEO_STUDIO_CONFIG||{};
 const message=(text,type="")=>{
  const el=$("authMessage");if(!el)return;
  el.textContent=text;el.className="message"+(type?" "+type:"");
 };
 const supabaseLibraryReady=Boolean(window.supabase?.createClient);
 const credentialsReady=Boolean(cfg.SUPABASE_URL&&cfg.SUPABASE_ANON_KEY);
 const ready=Boolean(credentialsReady&&supabaseLibraryReady);
 const client=ready?window.supabase.createClient(cfg.SUPABASE_URL,cfg.SUPABASE_ANON_KEY,{
  auth:{persistSession:true,autoRefreshToken:true,detectSessionInUrl:true,flowType:"pkce"}
 }):null;
 window.studioSupabase=client;
 let email="";
 function openEmail(){
  $("authFormArea").hidden=false;
  $("sendCodeForm").hidden=false;
  $("verifyCodeForm").hidden=true;
  $("authContact").focus();
  message("");
 }
 async function runButton(button,action){
  if(!client){
   message(!credentialsReady
    ?"Google login ulanmagan: config.js ichida SUPABASE_URL va SUPABASE_ANON_KEY qiymatlari kiritilmagan."
    :"Supabase kutubxonasi yuklanmadi. Internet yoki CDN ulanishini tekshiring.","error");
   return;
  }
  button.disabled=true;button.classList.add("is-loading");
  try{await action();}
  catch(error){message(error.message||"Kirish amalga oshmadi. Qayta urinib ko‘ring.","error");}
  finally{button.disabled=false;button.classList.remove("is-loading");}
 }
 async function oauth(provider,button){
  await runButton(button,async()=>{
   message(provider==="google"?"Google orqali kirish ochilmoqda…":"GitHub orqali kirish ochilmoqda…");
   // Never send production sign-in back to a local development server.
   const currentHost=window.location.hostname;
   const isLocalHost=currentHost==="localhost"||currentHost==="127.0.0.1"||currentHost==="0.0.0.0";
   const productionReturnUrl="https://olloyarovamohinur-cmd.github.io/video-studio/";
   const redirectTo=isLocalHost?productionReturnUrl:(window.location.origin+window.location.pathname);
   const {error}=await client.auth.signInWithOAuth({
    provider,
    options:{redirectTo}
   });
   if(error)throw error;
  });
 }
 $("googleLogin").addEventListener("click",()=>oauth("google",$("googleLogin")));
 $("githubLogin").addEventListener("click",()=>oauth("github",$("githubLogin")));
 $("emailStart").addEventListener("click",openEmail);
 $("sendCodeForm").addEventListener("submit",async event=>{
  event.preventDefault();
  await runButton($("sendCodeButton"),async()=>{
   email=$("authContact").value.trim().toLowerCase();
   if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))throw new Error("Email manzilini to‘g‘ri kiriting.");
   const {error}=await client.auth.signInWithOtp({email,options:{shouldCreateUser:true}});
   if(error)throw error;
   $("sendCodeForm").hidden=true;
   $("verifyCodeForm").hidden=false;
   $("otpCode").value="";
   $("otpCode").focus();
   message("Tasdiqlash kodi emailingizga yuborildi. Spam papkasini ham tekshiring.","success");
  });
 });
 $("verifyCodeForm").addEventListener("submit",async event=>{
  event.preventDefault();
  await runButton($("verifyCodeButton"),async()=>{
   const token=$("otpCode").value.trim();
   if(!/^\d{6}$/.test(token))throw new Error("6 xonali kodni kiriting.");
   const {data,error}=await client.auth.verifyOtp({email,token,type:"email"});
   if(error)throw error;
   if(!data.session)throw new Error("Kod tasdiqlandi, lekin kirish sessiyasi ochilmadi.");
   message("Muvaffaqiyatli kirdingiz.","success");
   document.dispatchEvent(new CustomEvent("studio:auth-change",{detail:{session:data.session,user:data.user}}));
  });
 });
 $("changeContactButton").addEventListener("click",()=>{
  $("verifyCodeForm").hidden=true;$("sendCodeForm").hidden=false;
  $("authContact").value=email;message("");
 });
 if(client){
  client.auth.onAuthStateChange((event,session)=>{
   if(session)document.dispatchEvent(new CustomEvent("studio:auth-change",{detail:{session,user:session.user}}));
   else if(event==="SIGNED_OUT")document.dispatchEvent(new CustomEvent("studio:auth-change",{detail:{session:null,user:null}}));
  });
  client.auth.getSession().then(({data,error})=>{
   if(error){message(error.message,"error");return;}
   if(data?.session)document.dispatchEvent(new CustomEvent("studio:auth-change",{detail:{session:data.session,user:data.session.user}}));
  }).catch(error=>message(error.message||"Sessiyani tekshirib bo‘lmadi.","error"));
 }else{
  message(!credentialsReady
   ?"Google login uchun Supabase sozlanmagan: config.js ichidagi SUPABASE_URL va SUPABASE_ANON_KEY bo‘sh."
   :"Supabase kutubxonasi yuklanmadi. Internet/CDN ulanishini tekshiring.","error");
 }
 window.StudioAuth={
  get client(){return client;},
  get configured(){return Boolean(client);},
  signOut:async()=>{if(client){const {error}=await client.auth.signOut();if(error)throw error;}},
  openEmail
 };
})();
