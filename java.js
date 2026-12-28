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