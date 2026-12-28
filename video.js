(function(){
 const $=id=>document.getElementById(id);
 let activeTask=null,cancelPoll=false;
 function setMessage(text,type=""){
  const el=$("videoMessage");el.textContent=text;el.className="message"+(type?" "+type:"");
 }
 function progress(show,title="Generating video",detail="Waiting for Kling AI…"){
  $("videoProgress").hidden=!show;
  $("videoPlaceholder").hidden=show;
  $("videoStatusTitle").textContent=title;
  $("videoStatusText").textContent=detail;
 }
 function buttonBusy(value){
  const button=$("generateVideoButton");
  button.disabled=value;
  button.innerHTML=value?"<span class='button-spinner'></span> Generating…":"Generate AI video <span>✦</span>";
 }
 function wait(ms){return new Promise(resolve=>setTimeout(resolve,ms));}
 const referenceImageInput=$("referenceImage");
 const ratioInput=$("videoRatio");
 function syncRatioAvailability(){
  const hasImage=Boolean(referenceImageInput.files&&referenceImageInput.files.length);
  ratioInput.disabled=hasImage;
  ratioInput.title=hasImage?"Rasmli video nisbati yuklangan rasmga moslanadi.":"";
 }
 referenceImageInput.addEventListener("change",syncRatioAvailability);
 syncRatioAvailability();
 async function pollTask(taskId,taskType){
  const maxWait=20*60*1000,start=Date.now();
  let transientErrors=0;
  while(Date.now()-start<maxWait&&!cancelPoll){
   await wait(5000);
   let status;
   try{
    status=await StudioAPI.request("/api/video/status?task_id="+encodeURIComponent(taskId)+"&task_type="+encodeURIComponent(taskType));
    transientErrors=0;
   }catch(error){
    const retryable=!error.status||error.status===408||error.status===429||error.status>=500;
    if(!retryable||++transientErrors>6)throw error;
    progress(true,"Ulanish qayta tiklanmoqda","Kling serveri vaqtincha javob bermadi. Qayta urinilmoqda ("+transientErrors+"/6).");
    continue;
   }
   const data=status.data||status;
   const state=String(data.task_status||data.status||"").toLowerCase();
   const note=data.task_status_msg||"Video render qilinmoqda…";
   if(state==="succeed"||state==="success"||state==="completed"){
    const videos=data.task_result?.videos||data.videos||[];
    const url=status.video_url||videos[0]?.url||videos[0]?.video_url;
    if(!url)throw new Error("Kling video tayyorligini bildirdi, lekin video havolasi qaytmadi. Task ID: "+taskId);
    $("generatedVideo").src=url;
    $("generatedVideo").hidden=false;
    $("downloadVideo").href=url;
    $("downloadVideo").hidden=false;
    progress(false);
    setMessage("Video muvaffaqiyatli yaratildi. Uni ko‘rishingiz va yuklab olishingiz mumkin.","success");
    return;
   }
   if(state==="failed"||state==="error"){
    throw new Error(note||"Kling video yaratish topshirig‘ini bajara olmadi.");
   }
   progress(true,"Video tayyorlanmoqda",note+" Holat: "+(state||"processing"));
  }
  if(cancelPoll)throw new Error("Video yaratish bekor qilindi.");
  throw new Error("Video uzoq vaqt tayyorlanmoqda. Sahifani yopmang; keyinroq task holatini tekshirish mumkin.");
 }
 $("videoForm").addEventListener("submit",async event=>{
  event.preventDefault();
  cancelPoll=false;
  const prompt=$("videoPrompt").value.trim();
  if(!prompt){setMessage("Video tavsifini kiriting.","error");$("videoPrompt").focus();return;}
  buttonBusy(true);setMessage("AI video yaratish xizmati bilan bog‘lanilmoqda…");
  try{
   const session=await StudioAPI.currentSession();
   if(!session){
    progress(false);setMessage("Video yaratishdan oldin akkauntga kiring.","error");
    window.StudioShowScreen?.("authScreen");return;
   }
   progress(true,"Topshiriq yuborilmoqda","Kling AI API bilan xavfsiz ulanish.");
   const imageFile=$("referenceImage").files[0];
   const imageData=imageFile?await StudioAPI.fileToBase64(imageFile):null;
   const payload={
    prompt,
    duration:$("videoDuration").value,
    aspect_ratio:$("videoRatio").value,
    mode:$("videoMode").value,
    image_data:imageData
   };
   const created=await StudioAPI.request("/api/video/create",{method:"POST",body:JSON.stringify(payload)});
   const task=created.data||created;
   const taskId=task.task_id||task.id;
   if(!taskId)throw new Error("Kling AI task ID qaytarmadi.");
   activeTask={id:taskId,type:imageData?"image2video":"text2video"};
   progress(true,"Video render navbatida","Kling AI vazifani qabul qildi. Task: "+taskId);
   setMessage("Video yaratish boshlandi. Natija tayyor bo‘lishi bilan shu yerda chiqadi.","success");
   await pollTask(taskId,activeTask.type);
  }catch(error){
   progress(false);
   setMessage(error.message||"Video yaratishda xatolik yuz berdi.","error");
  }finally{buttonBusy(false);}
 });
})();
