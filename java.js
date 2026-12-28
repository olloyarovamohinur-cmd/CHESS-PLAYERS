// Browser interface for the local prompt worker.
let promptWorker;
function preparePrompt(){
 const $=id=>document.getElementById(id);
 if(!$("brief").value.trim()){$("output").textContent="Avval buyurtma tavsifini yozing.";return;}
 try{
 if(!promptWorker){
 promptWorker=new Worker("./worker.js");
 promptWorker.onmessage=({data})=>{$("output").textContent=data.ok?data.output:data.error;$("copy").hidden=!data.ok;};
 promptWorker.onerror=()=>{$("output").textContent="Worker yuklanmadi. Saytni HTTPS orqali oching.";};
 }
 $("output").textContent="Prompt tayyorlanmoqda…";
 promptWorker.postMessage({brief:$("brief").value,style:$("style").value,camera:$("camera").value,ratio:$("ratio").value,duration:$("duration").value});
 }catch(e){$("output").textContent="Worker ishga tushmadi: "+e.message;}
}
document.getElementById("prepare").onclick=preparePrompt;
document.getElementById("copy").onclick=async()=>{try{await navigator.clipboard.writeText(document.getElementById("output").textContent);document.getElementById("copy").textContent="Nusxalandi";}catch(e){document.getElementById("copy").textContent="Matnni belgilab nusxalang";}};
let lastVideoUrl=null, busy=false;
document.getElementById("render").onclick=async()=>{
 const el=id=>document.getElementById(id), file=el("reference").files[0], out=el("output");
 if(busy)return;
 if(!file||!file.type.startsWith("image/")){out.textContent="Avval rasm faylini yuklang.";return;}
 if(!window.MediaRecorder||!HTMLCanvasElement.prototype.captureStream){out.textContent="Bu brauzer video yozishni qo‘llamaydi.";return;}
 const mime=["video/webm;codecs=vp9","video/webm;codecs=vp8","video/webm"].find(t=>MediaRecorder.isTypeSupported(t));
 if(!mime){out.textContent="WebM yozish qo‘llanmaydi. Chrome yoki Edge ishlating.";return;}
 busy=true;el("render").disabled=true;
 let imageUrl=URL.createObjectURL(file), stream;
 try{
 const img=new Image();img.src=imageUrl;await img.decode();
 const c=el("preview"), ratio=el("ratio").value.split(":").map(Number);
 c.width=1280;c.height=Math.round(1280*ratio[1]/ratio[0]);if(c.height>1280){c.height=1280;c.width=Math.round(1280*ratio[0]/ratio[1]);}
 const ctx=c.getContext("2d");c.hidden=false;
 const duration=parseInt(el("duration").value,10)||5;
 const draw=t=>{const scale=Math.max(c.width/img.width,c.height/img.height)*(1+0.10*t);const w=img.width*scale,h=img.height*scale;ctx.drawImage(img,(c.width-w)/2,(c.height-h)/2,w,h);};
 draw(0);stream=c.captureStream(30);const rec=new MediaRecorder(stream,{mimeType:mime});const chunks=[];
 rec.ondataavailable=e=>{if(e.data.size)chunks.push(e.data)};
 const done=new Promise((resolve,reject)=>{rec.onstop=resolve;rec.onerror=reject;});
 rec.start();out.textContent="Video yozilmoqda… "+duration+" soniya.";
 await new Promise(resolve=>{const start=performance.now();function frame(now){const t=Math.min(1,(now-start)/(duration*1000));draw(t);if(t<1)requestAnimationFrame(frame);else resolve();}requestAnimationFrame(frame);});
 rec.stop();await done;
 if(lastVideoUrl)URL.revokeObjectURL(lastVideoUrl);
 lastVideoUrl=URL.createObjectURL(new Blob(chunks,{type:"video/webm"}));
 el("resultVideo").src=lastVideoUrl;el("resultVideo").hidden=false;el("download").href=lastVideoUrl;el("download").hidden=false;out.textContent="Video tayyor. Bu rasmga kamera yaqinlashishi qo‘shilgan bepul video.";
 }catch(e){out.textContent="Video yaratilmadi: "+e.message;}
 finally{URL.revokeObjectURL(imageUrl);if(stream)stream.getTracks().forEach(t=>t.stop());busy=false;el("render").disabled=false;}
};
