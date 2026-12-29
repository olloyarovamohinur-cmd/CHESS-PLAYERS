(function(){
  const config=window.VIDEO_STUDIO_CONFIG||{};
  const base=String(config.API_BASE||"").replace(/\/$/,"");
  async function currentSession(){
    if(!window.studioSupabase)return null;
    const {data,error}=await window.studioSupabase.auth.getSession();
    if(error)throw error;
    return data?.session||null;
  }
  async function request(path,options={}){
    if(!base) throw new Error("Server hali ulanmagan. Cloudflare Worker manzili kiritilishi kerak.");
    const session=await currentSession();
    const headers=new Headers(options.headers||{});
    if(options.body && !(options.body instanceof FormData)) headers.set("Content-Type","application/json");
    if(session?.access_token) headers.set("Authorization","Bearer "+session.access_token);
    let response;
    try{
      response=await fetch(base+path,{...options,headers});
      if(response.status===401 && session && window.studioSupabase){
        const {data,error}=await window.studioSupabase.auth.refreshSession();
        if(!error && data.session?.access_token){
          headers.set("Authorization","Bearer "+data.session.access_token);
          response=await fetch(base+path,{...options,headers});
        }
      }
    }catch(error){
      const networkError=new Error("Serverga ulanib bo‘lmadi. Internet yoki Cloudflare Worker holatini tekshiring.");
      networkError.cause=error;throw networkError;
    }
    const data=await response.json().catch(()=>({}));
    if(!response.ok){
      const requestError=new Error(data.error||data.message||"Server so‘rovni bajara olmadi ("+response.status+").");
      requestError.status=response.status;throw requestError;
    }
    return data;
  }
  async function fileToBase64(file){
    if(!file) return null;
    if(!["image/png","image/jpeg"].includes(file.type)) throw new Error("Faqat PNG yoki JPG rasm yuklang.");
    if(file.size>10*1024*1024) throw new Error("Rasm 10 MB dan kichik bo‘lishi kerak.");
    const dataUrl=await new Promise((resolve,reject)=>{
      const reader=new FileReader();
      reader.onload=()=>resolve(String(reader.result));
      reader.onerror=()=>reject(new Error("Rasmni o‘qib bo‘lmadi."));
      reader.readAsDataURL(file);
    });
    return dataUrl;
  }
  function configured(){
    return Boolean(config.SUPABASE_URL&&config.SUPABASE_ANON_KEY);
  }
  window.StudioAPI={request,fileToBase64,currentSession,configured,get base(){return base;}};
})();
