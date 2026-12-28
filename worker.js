// Local prompt composer, not a generative AI model.
self.onmessage=({data:d})=>{
 try{
 const brief=String(d.brief||"").trim().slice(0,4000);
 if(!brief) throw Error("Buyurtma tavsifini kiriting.");
 const style=d.style||"Kinematik ultra-realistik", camera=d.camera||"Silliq harakat", ratio=d.ratio||"16:9", duration=d.duration||"5 soniya";
 const image="Cinematic image, "+style+". Scene: "+brief+". Aspect ratio "+ratio+". Natural lighting, realistic textures, coherent composition, detailed environment, consistent character design.";
 const video="Animate the reference scene: "+brief+". Duration: "+duration+". Camera: "+camera+". Preserve character identity, clothing and background. Natural motion, consistent lighting, smooth temporal continuity. Aspect ratio "+ratio+".";
 self.postMessage({ok:true,output:"1. SAHNA REJASI\n"+brief+"\n\n2. RASM PROMPTI\n"+image+"\n\n3. VIDEO PROMPTI\n"+video+"\n\n4. SALBIY PROMPT\nDistortion, extra limbs, flicker, inconsistent faces, abrupt cuts, blurry details, unwanted text, watermark.\n\nMahalliy shablon. AI modeli ulanmagan."});
 }catch(e){self.postMessage({ok:false,error:e.message});}
};