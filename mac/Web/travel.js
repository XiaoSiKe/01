// Offline standalone player: same shaders and timing as the assistant, no mic or profile.
(() => {
 const surface=document.querySelector('#scene');
 const audio=new Map(),view=create01Journey(surface,route);
 let enabled=true, serial=0, world=null, landed=false;
 function silence(){
   for(const clip of audio.values()){clip.pause();clip.currentTime=0}
 }
 function play(key){
   if(!enabled||document.hidden)return;
   if(!audio.has(key)){
     const clip=new Audio('../Sounds/'+key+'.wav');
     clip.loop=['snow','sky','wind'].includes(key);clip.volume=clip.loop?.30:.60;audio.set(key,clip)
   }
   const clip=audio.get(key);
   clip.currentTime=0;clip.play().catch(()=>{})
 }
 function launch(next){
   const ask=next==='offer', transition=ask?'offer':world?'jump':view.active?'depart':'full';
   silence();landed=false;
   if(!view.active)play('sense');
   const n=document.querySelector('#days').valueAsNumber;
   world=ask?null:next;
   document.body.classList.add('on-trip');
   view.start({serial:++serial,world,transition,seed:crypto.getRandomValues(new Uint32Array(1))[0],
    days:Number.isInteger(n)&&n>=0&&n<=99999?n:null,basis:'本次填写'})
 }
 function route(cmd,{world:target,action,cue,serial:id}){
   if(cmd==='trip')launch(target);
   if(cmd==='tripControl'){
     if(action==='audio'){
       enabled=!enabled;view.displayAudio(enabled);
       if(!enabled)silence();else if(landed)play(world==='harbor'?'wind':world)
     }else if(action==='repeat')launch(world);
     else if(action!=='failed'){
       silence();play('return');world=null;landed=false;
       document.body.classList.remove('on-trip');view.stop()
     }
   }
   if(cmd==='tripCue'&&id===serial){
     play(cue);if(cue==='arrive'){landed=true;play(world==='harbor'?'wind':world)}
   }
 }
 view.displayAudio(enabled);
 for(const button of document.querySelectorAll('[data-pick]'))button.onclick=()=>launch(button.dataset.pick);
 document.addEventListener('visibilitychange',()=>{if(document.hidden)silence();else if(landed)play(world==='harbor'?'wind':world)})
})();
