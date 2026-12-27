// Local boot sequence. Reveal measurements only after their worker reports them.
function createBriefing(root,send){
 'use strict';
 const find=s=>root.querySelector(s);
 const surface=find('canvas'),ctx=surface.getContext('2d');
 const less=matchMedia('(prefers-reduced-motion: reduce)');
 const tau=Math.PI*2;
 const smooth=(a,b,x)=>{const f=Math.min(1,Math.max(0,(x-a)/(b-a)));return f*f*(3-2*f)};
 let state={},open=false,frame=0,start=0,last=0,readyAt=0,askedAt=0,voice=false,volume=0,amplitude=0;
 let indexShown=false,previous=null,finishTimer=0;
 const stardust=Array.from({length:1170},(_,i)=>{
   const r=k=>{const x=Math.sin((i+1)*k)*37451.235;return x-Math.floor(x)};
   return [r(1.1)*tau,r(4),r(9),r(19)]
 });
 function render(t){
   const w=surface.clientWidth,h=surface.clientHeight,px=Math.min(2,devicePixelRatio,2180/w);
   if(w<=0||h<=0)return;
   if(surface.width!==Math.round(w*px)||surface.height!==Math.round(h*px)){
     surface.width=Math.round(w*px);surface.height=Math.round(h*px)
   }
   ctx.setTransform(px,0,0,px,0,0);ctx.clearRect(0,0,w,h);
   ctx.translate(w*.5,h*.43);
   const radius=Math.min(w*.159,h*.254);
   const intro=less.matches?1:smooth(0,1.17,t);
   const turn=less.matches?0:t;
   const focus=less.matches?0:amplitude;
   const r=radius*(.67+.33*intro+focus*.032);
   const a0=-.53+Math.sin(turn*.47)*.12;
   const cos=Math.cos,sin=Math.sin;
   ctx.globalCompositeOperation='lighter';
   function glow(x,y,size,color,alpha){
     const g=ctx.createRadialGradient(x,y,0,x,y,size);
     g.addColorStop(0,color);g.addColorStop(1,color+'00');
     ctx.fillStyle=g;ctx.globalAlpha=alpha;ctx.fillRect(x-size,y-size,size*2,size*2)
   }
   glow(-r*.31,r*.14,r*1.89,'#065fab',.17*intro);
   glow(r*.46,-r*.25,r*1.3,'#5135de',.12*intro);
   ctx.lineWidth=.75;
   // Fine graduations stay registered as the two sides resolve.
   for(let i=0;i<128;i++){
     const a=i*tau/128;
     const lit=i/128<(state.ready ? 1 : state.stats?.groups ? .5 : 0);
     const d=r*1.225,outer=d+(i%8?2.6:7);
     ctx.globalAlpha=intro*(i%8?.27:.79)*(lit?1:.35);
     ctx.strokeStyle='#8abfff';ctx.beginPath();ctx.moveTo(d*cos(a),d*sin(a));ctx.lineTo(outer*cos(a),outer*sin(a));ctx.stroke()
   }
   for(const side of [-1,1]){
     const end=w*.228,begin=r*1.31;
     const p=less.matches?1:smooth(.55,1.26,t);
     ctx.strokeStyle='#79aeff';ctx.globalAlpha=.32*p;
     ctx.beginPath();ctx.moveTo(side*begin,0);ctx.lineTo(side*(begin+(end-begin)*p),0);ctx.stroke();
     ctx.fillStyle='#cfeeff';ctx.globalAlpha=p;
     ctx.fillRect(side*begin-1.5,-1.5,3,3);
   }
   // Interwoven paths on a tilted torus. Colour and transverse displacement
   // are coupled to the live speech envelope, including a replay.
   ctx.save();ctx.rotate(a0);
   const tilt=.3+.16*sin(turn*.75);
   for(let j=0;j<106;j++){
     const a0=tau*j/106+turn*.31;
     ctx.beginPath();
     for(let i=0;i<=224;i++){
       const a=tau*i/224,phi=a*2+a0+turn*.34;
       const width=.107+.046*cos(a*3-turn*.71)+focus*.046;
       const ring=r*(.936+width*cos(phi)+.051*sin(a+turn*.62+a0*.07));
       const x=ring*cos(a),y=ring*sin(a),z=width*r*sin(phi);
       const f=4*r/(4*r-y*sin(tilt)-z*cos(tilt));
       const yy=(y*cos(tilt)-z*sin(tilt))*f;
       if(!i)ctx.moveTo(x*f,yy);else ctx.lineTo(x*f,yy)
     }
     ctx.lineWidth=j%11?.69:1.09;
     ctx.strokeStyle=j%5===0?'#9a7aff':j%3===0?'#96c8ff':'#448eff';
     ctx.globalAlpha=intro*(.037+.046*cos(3*a0)**2+focus*.022);ctx.stroke()
   }
   for(const [angle,k,m,n] of stardust){
     const a=angle+turn*(.09+.15*n);
     const d=r*(.93+(m-.5)*(.27+.7*n**4)+(1-intro)*2.7*k);
     const x=d*cos(a),y=d*sin(a)*.928+sin(2*a+turn*.7+n*9)*r*.062;
     const size=.55+1.15*k**3;
     ctx.globalAlpha=(.1+.67*k)*(1-.54*n)*intro;
     ctx.fillStyle=m>.8?'#c6a2ff':'#a4d9ff';ctx.fillRect(x,y,size,size)
   }
   for(let i=0;i<2;i++){
     const a=turn*.65+Math.PI*i+.37,x=cos(a)*r,y=sin(a)*r*.96;
     glow(x,y,r*.21,i?'#564aff':'#247aff',.61*intro);
     glow(x,y,r*.05,'#c9f5ff',.94*intro)
   }
   ctx.restore();
   ctx.globalCompositeOperation='source-over';ctx.globalAlpha=1
 }
 function update(data){
   state=data;
   if(!open)return;
   const s=data.stats||{},g=s.groups;
   find('.boot-name').textContent=s.name||(g?'本机用户':'读取中');
   find('.boot-alias').textContent=s.byline&&s.byline!==s.name?'署名　'+s.byline:'';
   find('.boot-role').textContent=s.role||(s.card?'已读取个人资料卡':s.name?'已读取本机称呼':g?'未设置个人资料':'');
   find('.boot-count').textContent=g?String(s.count):'···';
   find('.boot-source').textContent=g?(s.passages+' 段正文　/　'+(g['视频']||0)+' 条视频'):'正在读取本机索引';
   const marks=find('.boot-bars');marks.replaceChildren();
   for(const [label,n] of Object.entries(g||{})){
     if(!n)continue;
     const bar=document.createElement('i');bar.style.flex=String(n);bar.title=label+' '+n;marks.append(bar)
   }
   const channels=[
     [data.ready?s.model?'本机就绪':'仅本地指令':'正在载入',!!s.model],
     [s.semantic?'语义与全文':data.ready?'全文检索':g?'索引已读取':'正在读取',!!g],
     [!data.speak?'朗读已关':data.tts?'本机合成':data.ready?'系统朗读':'正在载入',data.speak&&data.tts],
     [({on:'正在待命',off:'已暂停',denied:'未授权',waiting:'等待授权',error:'未连接'})[data.mic]||'正在连接',data.mic==='on'],
     [data.travel?'入口就绪':'缺少资源',data.travel],
     [data.studio?'入口就绪':'缺少资源',data.studio]
   ];
   find('.boot-modules').querySelectorAll('span').forEach((line,i)=>{
     line.classList.toggle('online',!!channels[i][1]);line.querySelector('small').textContent=channels[i][0]
   });
   find('.boot-line').textContent=data.ready?(s.model?'零一已就绪':'已进入本地指令模式'):data.error||'正在连接本机引擎'
 }
 function tick(now){
   frame=0;if(!open)return;
   const t=(now-start)*.001;
   const summary=!!state.stats?.groups;
   if(!indexShown&&summary&&t>.8){indexShown=true;root.classList.add('indexed');send('briefCue',{cue:'index'})}
   if(!readyAt&&state.ready&&t>1.7){readyAt=t;root.classList.add('resolved');send('briefCue',{cue:'ready'})}
   if(readyAt&&!askedAt&&t>readyAt+.39&&(state.tts||!state.speak||!state.bootVoice||t>readyAt+2.4)){
     askedAt=t;send('greet')
   }
   if((askedAt&&t>Math.max(4.65,askedAt+1.2)&&!voice)||t>16){skip();return}
   if(now-last>(less.matches?125:25)){
     amplitude+=(volume-amplitude)*.52;volume*=.78;
     render(t);last=now
   }
   frame=requestAnimationFrame(tick)
 }
 function begin(){
   cancelAnimationFrame(frame);clearTimeout(finishTimer);
   if(!open)previous=document.activeElement;
   open=true;root.hidden=false;root.className='';
   start=performance.now();last=readyAt=askedAt=volume=amplitude=0;voice=false;indexShown=false;
   find('time').textContent=new Date().toLocaleString('zh-CN',{month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',hour12:false});
   document.body.classList.add('booting');
   update(state);find('button').focus({preventScroll:true});frame=requestAnimationFrame(tick)
 }
 function end(){
   if(!open)return;
   open=false;cancelAnimationFrame(frame);
   root.classList.add('leaving');document.body.classList.remove('booting');
   if(root.contains(document.activeElement)){find('button').blur();previous?.focus?.({preventScroll:true})}
   finishTimer=setTimeout(()=>{if(!open){root.hidden=true;surface.width=surface.height=1}},260)
 }
 function skip(){if(open){end();send('briefEnd')}}
 find('button').onclick=skip;
 return {update,begin,end,skip,phase(v){voice=v==='speaking'},energy(v){volume=Math.max(v,volume)},get active(){return open}}
}
