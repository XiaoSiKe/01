/* 01 / Elsewhere. The timeline advances only when visible. All timing in seconds.
   Field, portal, procedural destination and sound cues share a single clock. */
(() => {
 'use strict';
 const TAU=Math.PI*2, clamp=(x,a=0,b=1)=>Math.max(a,Math.min(b,x));
 const smooth=(a,b,x)=>{const v=clamp((x-a)/(b-a));return v*v*(3-2*v)};
 const lerp=(a,b,u)=>a+(b-a)*u;
 const worlds={
   harbor:['蓝湾','B L U E  /  I N L E T','河口的灯刚刚亮起来。'],
   snow:['雪岭','S N O W  /  V A L L E Y','沿着雪线，去山的另一侧。'],
   sky:['云港','S K Y  /  H A R B O U R','在云层之上，慢一点。']
 };
 const icons={
   sound:'<path d="M4 10h3l5-4v12l-5-4H4zm12-1q3 3 0 6m3-9q6 6 0 12"/>',
   mute:'<path d="M4 10h3l5-4v12l-5-4H4zm12 0 5 5m0-5-5 5"/>',
   repeat:'<path d="M20 9a8 8 0 1 0 0 6m0-11v5h-5"/>',
   leave:'<path d="M21 12H4m7-7-7 7 7 7"/>',
   close:'<path d="M6 6l12 12M6 18 18 6"/>'
 };
 const icon=kind=>'<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[kind]+'</svg>';
 const picks=Object.entries(worlds).map(([key,[title]],i)=>'<button data-world="'+key+'"><span>0'+(i+1)+'</span>'+title+'</button>').join('');
 const markup='<canvas class="trip-space" aria-label="虚拟城市"></canvas><canvas class="trip-stars" aria-hidden="true"></canvas>'+
   '<div class="trip-index"><div class="trip-kicker"></div><strong></strong><small></small></div>'+
   '<div class="trip-request"><p>要不要出去走走？</p><div>'+picks+'<button data-do="cancel">先不去</button></div></div>'+
   '<div class="trip-place"><small></small><h2></h2><p></p></div>'+
   '<div class="trip-top"><span class="trip-code"></span><span class="trip-meter" aria-hidden="true"></span><span class="trip-mode"></span></div>'+
   '<div class="trip-bottom"><div class="trip-hint">拖动转向　WASD 移动　Q / E 升降　空格 巡航　F 烟花　H 隐藏</div>'+
   '<div class="trip-bar"><button data-do="back" title="退出漫游 · Esc">'+icon('leave')+'返回</button>'+
   '<div class="trip-divider"></div>'+picks+
   '<button data-do="repeat" title="生成同一主题的新城区">'+icon('repeat')+'新城区</button>'+
   '<div class="trip-divider"></div><button data-do="pilot"></button><button data-do="audio" aria-label="切换环境声"></button>'+
   (window.webkit?.messageHandlers?.lingyi ? '<button data-do="chat" title="旅途中对话 · T">对话</button>' : '')+
   '</div></div><div class="trip-dialogue"><output aria-live="polite"></output>'+
   '<form hidden><input aria-label="旅途中对话" maxlength="1800" autocomplete="off" placeholder="边走边聊，或说「下一站」"><button>发送</button></form></div>'+
   '<div class="trip-error" hidden>无法载入城市。请打开支持 WebGL 2 的浏览器。<button data-do="back">返回</button></div>';
 const motion=matchMedia('(prefers-reduced-motion:reduce)').matches;
 function create01Journey(root,send) {
   root.innerHTML=markup;
   const find=k=>root.querySelector(k), sky=find('.trip-stars'), space=find('.trip-space');
   const cx=sky.getContext('2d'), panel=find('.trip-index'), title=find('.trip-place');
   const dialogue=find('.trip-dialogue'),form=dialogue.querySelector('form'),entry=form.querySelector('input');
   const result=dialogue.querySelector('output'),meter=find('.trip-meter');
   let readingUntil=0,waiting=false;
   function composer(open){
     form.hidden=!open;
     if(open){fixedQuiet=false;showNav();entry.focus()}
     else if(scene)root.focus({preventScroll:true})
   }
   form.onsubmit=e=>{
     e.preventDefault();
     if(waiting||!entry.value.trim())return;
     send('ask',{text:entry.value.trim()});entry.value='';composer(false)
   };
   function caption(text,pending=false){
     waiting=pending;
     form.querySelector('button').disabled=pending;
     result.textContent=text;
     readingUntil=pending?Infinity:t+clamp(text.length*.19,4.5,20);
     result.hidden=!text;
   }
   const tones=['#ceddff','#75b3ff','#6583fb','#aa9cff','#ecf6ff'];
   let w=0,h=0,R=0,dpr=0;
   let city=null,scene=null,serial=0,raf=0,prev=0,t=0,manual=false,muted=false;
   let visible=true,energy=0,volume=0,pressed=null,lastInput=0;
   let gateAt=0,arrivalAt=0,announced=false,firePending=false;
   let fixedQuiet=false,queuedMove=null;
   const sent=new Set(),holds=new Map(),down=new Set();
   const sample=(i,octave)=>{let z=Math.sin(i*128.951+octave*306.312)*16737.814;return z-Math.floor(z)};
   const dust=Array.from({length:2180},(_,i)=>({
     a:TAU*sample(i,1),b:sample(i,2),c:sample(i,3),u:sample(i,4),
     ray:Math.pow(sample(i,5),.8),tint:tones[(i%15===0?3:i%3)]
   }));
   function resize(){
     const width=root.clientWidth, height=root.clientHeight;
     const ratio=Math.min(devicePixelRatio||1,2,2700/Math.max(1,width));
     if(w===width&&h===height&&dpr===ratio)return;
     w=width;h=height;R=Math.min(w,h);dpr=ratio;
     sky.width=Math.round(w*ratio);sky.height=Math.round(h*ratio);
     cx.setTransform(ratio,0,0,ratio,0,0)
   }
   function shine(x,y,size,alpha,c='#588cff'){
     if(alpha<.001||size<=.01)return;
     const bloom=cx.createRadialGradient(x,y,0,x,y,size);
     bloom.addColorStop(0,c);bloom.addColorStop(1,c+'00');
     cx.fillStyle=bloom;cx.globalAlpha=clamp(alpha);cx.fillRect(x-size,y-size,2*size,2*size)
   }
   function dot(x,y,r,alpha,color){
     if(alpha<.003)return;
     cx.globalAlpha=clamp(alpha);cx.fillStyle=color;cx.fillRect(x-r*.5,y-r*.5,r,r)
   }
   // The number is the actual elapsed-day count, never derived from microphone
   // amplitude. For very long spans a tick stands for a bucket of several days.
   function calendar(time,q,fade) {
     const days=Number.isInteger(scene.days)?scene.days:null;
     const n=days===null?36:Math.min(126,Math.max(days,1)),cols=Math.min(18,n);
     const step=Math.min(13,R*.0145),rows=Math.ceil(n/cols);
     const x0=-(cols-1)*step*.5,y0=R*.108;
     for(let i=0;i<n;i++){
       const p=clamp((q*n-i)*.72);
       const x=x0+(i%cols)*step,y=y0+Math.floor(i/cols)*step;
       if(days===null){
         dot(x,y,step*.24,.38*fade*(.4+.6*Math.cos(i*.32-time*2)**2),'#a5caff');
       }else{
         const hot=days>0&&i===n-1;
         dot(x,y+step*(1-p),step*.48,fade*(.11+p*.7),hot?'#b8a3ff':(i%6?'#93bfff':'#e9f5ff'));
         if(hot)shine(x,y,step*1.6,fade*p*.45,'#736fff')
       }
     }
     const r=R*.298;
     for(let i=0;i<144;i++){
       const angle=TAU*i/144-Math.PI*.5,cos=Math.cos(angle),sin=Math.sin(angle);
       const len=i%12?2:7;
       cx.strokeStyle=i/144<q?'#9fc8ff':'#8595a0';cx.globalAlpha=(i/144<q?.49:.13)*fade;
       cx.beginPath();cx.moveTo(cos*r,sin*r);cx.lineTo(cos*(r+len),sin*(r+len));cx.stroke()
     }
   }
   // Evolving paths in a tilted torus. The surface unrolls into the rim of the
   // aperture. During flight the camera overtakes a train of concentric particles.
   function cosmos(time){
     const offering=!scene.world,short=gateAt<1;
     const opening=motion||short?1:smooth(0,.86,time);
     const focus=short?1:smooth(.13,1.9,time),pull=offering?0:smooth(gateAt-.2,gateAt+1.5,time);
     const rush=offering?0:smooth(gateAt+.35,gateAt+1.84,time);
     const exit=offering?1:1-smooth(arrivalAt-.14,arrivalAt+.77,time);
     if(exit<=0){sky.style.opacity='0';return}
     sky.style.opacity=String(exit);
     const spin=motion?0:time*.21;
     cx.clearRect(0,0,w,h);cx.save();
     cx.translate(w*.5,h*(.46+.04*pull));
     cx.globalCompositeOperation='lighter';cx.lineWidth=.77;
     const close=(.76+.24*opening)*(1-pull*.11+energy*.04);
     const pulse=1+.014*Math.sin(spin*5);
     const orbit=R*close*pulse;
     shine(0,0,.53*R,.065+.14*pull,'#2e61dc');
     shine(-.14*R,.16*R,.4*R,.08,'#372081');
     for(let i=0;i<dust.length;i++){
       const p=dust[i],arc=p.a+spin*(.18+p.b*.4)+pull*(1+p.c*.28);
       const size=(.52+p.c**3*1.42)*(1+pull*.57);
       const z=.009+((p.u+motion*0.15)-(motion?0:time*.018)+90-rush*2.1)%1;
       const radial=(.24+.75*p.ray)*R/(.72+z*1.25);
       const scale=motion?1:(1-rush)+rush*.2/(z+.02);
       const x=radial*Math.cos(arc)*1.58*scale,y=radial*Math.sin(arc)*scale;
       dot(x,y,size,opening*(.12+.27*Math.sin(p.b*54+spin*9)**2)*(1-z*.65),p.tint);
       if(!motion&&rush>.005&&i%2===0){
         cx.globalAlpha=.39*rush*(1-z);cx.strokeStyle=p.tint;
         const len=1+(.22+1.7*rush)*(.02+.24*p.u*p.u);
         cx.beginPath();cx.moveTo(x,y);cx.lineTo(x*len,y*len);cx.stroke()
       }
     }
     const tilt=lerp(1.02,.13,focus)+.042*Math.sin(spin*.6);
     const cs=Math.cos(tilt),sn=Math.sin(tilt);
     const radius=orbit*(.321+.019*pull)*(1+Math.pow(rush,4)*(motion?.3:4));
     for(let n=0;n<85;n++){
       const u=n/84,theta=u*TAU;
       cx.strokeStyle=tones[n%5];
       cx.beginPath();
       const bias=1+(.5-u)*.052;
       for(let i=0;i<=210;i++){
         const a=i/210*TAU;
         const pol=theta+2*a+spin*1.42;
         const twist=1+.18*Math.sin(3*a+spin+u*2.9);
         const width=(.32-.22*focus-.051*pull)*twist;
         const rad=radius*(bias+width*Math.cos(pol)+.028*Math.sin(a*5-theta-spin*2));
         const x=rad*Math.cos(a),y=rad*Math.sin(a),z=radius*width*Math.sin(pol);
         const yp=y*cs-z*sn,zp=y*sn+z*cs;
         const f=R*2.4/(R*2.4-zp);
         if(i===0)cx.moveTo(x*f,yp*f);else cx.lineTo(x*f,yp*f)
       }
       cx.globalAlpha=opening*(.022+.054*Math.pow(Math.sin(theta*2.5+spin),4))*(1+pull);
       cx.stroke()
     }
     for(let i=0;i<dust.length;i++){
       const p=dust[i],a=p.a+spin*(.65+.52*p.u)+pull*.67;
       const spread=(p.b-.5)*(.07+.26*(1-p.c)**4);
       let rad=radius*(1+spread*(1+.53*Math.cos(2*a+p.b+spin)));
       let x=rad*Math.cos(a),y=rad*Math.sin(a)*cs;
       const z=rad*Math.sin(a)*sn,depth=R*2.38/(R*2.38-z);
       const glow=(.52+.48*Math.sin(a*2-time*.79))**3;
       dot(x*depth,y*depth,.58+p.c*1.29,opening*(.23+glow*.56),p.tint);
       if(i%47===0)shine(x*depth,y*depth,3+p.c*11,glow*.35,'#589eff')
     }
     if(!short){
       const progress=smooth(.95,3.21,time);
       calendar(time,progress,opening*(1-pull)*focus)
     }
     if(pull>0&&!motion){
       const k=Math.exp(-(((time-arrivalAt)/.22)**2));
       shine(0,0,R*(.04+.89*k),.76*k,'#a8daff');
       cx.scale(1,.047);shine(0,0,w*.75,k*.95,'#b1d6ff')
     }
     cx.restore()
   }
   function cue(key){
     if(sent.has(key))return;
     sent.add(key);send('tripCue',{cue:key,serial})
   }
   function showNav(){
     lastInput=t;
     if(!fixedQuiet&&scene?.world&&t>arrivalAt+.38)root.classList.add('can-fly')
   }
   function refreshPilot(){
     find('.trip-mode').textContent=manual?'自由飞行':'自动巡航';
     find('[data-do=pilot]').textContent=manual?'恢复巡航':'自由飞行'
   }
   function displayAudio(enabled){
     muted=!enabled;const b=find('[data-do=audio]');
     b.innerHTML=icon(muted?'mute':'sound');
     b.title=muted?'打开音效':'关闭音效';b.setAttribute('aria-pressed',String(!muted))
   }
   function flying(){return !!scene?.world&&t>=arrivalAt+.5&&!!city}
   function clearKeys(){
     for(const id of holds.values())clearTimeout(id);
     holds.clear();for(const code of down)city?.key(code,false);down.clear();pressed=null
   }
   function manualMode(flag){
     const next=!!flag;
     if(manual!==next){
       const pointer=pressed;clearKeys();pressed=pointer;
       city?.auto(!next);manual=next;refreshPilot()
     }
   }
   function move(action){
     if(action==='fire'&&scene?.world){
       if(city?.fireworks())send('tripCue',{cue:'fire',serial});else firePending=true;
       return
     }
     if(!flying()){if(scene?.world)queuedMove=action;return}
     if(action==='chat'){composer(form.hidden);return}
     if(action==='hide'){fixedQuiet=true;result.hidden=true;root.classList.remove('can-fly');return}
     if(action==='help'){fixedQuiet=false;showNav();return}
     if(action==='auto'||action==='manual'||action==='pilot'){
       manualMode(action==='pilot'?!manual:action==='manual');showNav();return
     }
     const key={up:'KeyE',down:'KeyQ',forward:'KeyW',backward:'KeyS'}[action];
     if(key){
       manualMode(true);showNav();
       city.key(key,true);down.add(key);clearTimeout(holds.get(key));
       holds.set(key,setTimeout(()=>{city?.key(key,false);down.delete(key);holds.delete(key)},850))
     }
     if(action==='left'||action==='right'){
       manualMode(true);showNav();city.move(action==='left'?-170:170,0)
     }
   }
   function click(action){
     if(action==='back'||action==='cancel'||action==='audio'||action==='repeat')send('tripControl',{action});
     else move(action)
   }
   function fail(){
     root.classList.add('trip-failed');find('.trip-error').hidden=false;
     if(scene)send('tripControl',{action:'failed'})
   }
   function build(){
     if(city)return true;
     try{city=window.create01City(space)}catch(e){console.warn(e.message)}
     if(!city){fail();return false}
     return true
   }
   function frame(ms) {
     try{advance(ms)}catch(error){console.error('01 journey',error);fail()}
   }
   function advance(ms) {
     raf=0;
     if(!scene||document.hidden||!visible||root.classList.contains('trip-failed'))return;
     const dt=prev?Math.min((ms-prev)*.001,.12):0;prev=ms;t+=dt;
     energy+=(volume-energy)*(1-Math.exp(-dt*9));volume*=Math.exp(-dt*4);
     const offering=!scene.world;
     if(offering||t<arrivalAt+1){
       resize();cosmos(t);
       const q=smooth(.95,3.2,t);
       if(gateAt>=1&&t>=.95)cue('scan');
       const show=gateAt<1?0:smooth(.68,1.35,t)*(offering?1:1-smooth(gateAt-.24,gateAt+.27,t));
       panel.style.opacity=show;
       panel.style.setProperty('--trip-shift',(1-show)*12+'px');
       if(scene.days!=null&&show>.01)panel.querySelector('strong').textContent=String(Math.round(scene.days*q)).padStart(2,'0');
       root.classList.toggle('ask-trip',offering&&t>1.1)
     }
     if(!offering){
       if(t>=gateAt)cue('portal');
       if(t>=arrivalAt-.55){
         const a=smooth(arrivalAt-.5,arrivalAt+1.15,t);
         space.style.opacity=String(a);
         if(t>=arrivalAt+.1)cue('arrive');
         const elapsed=Math.max(0,t-arrivalAt);
         const pose=city.draw({time:elapsed,dt,arrival:motion?1:smooth(0,8.8,elapsed),energy});
         if(pose&&root.classList.contains('can-fly')){
           const level='高度 '+Math.round(pose.y)+' m　·　航向 '+String((Math.round(pose.bearing*180/Math.PI)%360+360)%360).padStart(3,'0')+'°';
           if(meter.textContent!==level)meter.textContent=level
         }
         if(firePending&&city.fireworks()){firePending=false;send('tripCue',{cue:'fire',serial})}
         if(!announced&&elapsed>=.55){
           announced=true;
           if(motion)manualMode(true);
           showNav();
           if(queuedMove){const command=queuedMove;queuedMove=null;move(command)}
         }
         const shown=smooth(.5,1.55,elapsed)*(1-smooth(3.65,4.85,elapsed))*Number(!fixedQuiet&&form.hidden&&result.hidden);
         title.style.opacity=String(shown);
         title.style.setProperty('--trip-shift',motion?'0px':(1-shown)*14+'px');
         if(!result.hidden&&t>=readingUntil)result.hidden=true;
         if(t-lastInput>4.5&&form.hidden&&!find('.trip-bar').matches(':focus-within'))root.classList.remove('can-fly')
       }
     }else if(t>45&&!sent.has('timeout')){
       sent.add('timeout');send('tripControl',{action:'cancel'})
     }
     if(scene)raf=requestAnimationFrame(frame)
   }
   function visibility(on){
     visible=on;
     if(!on||document.hidden){clearKeys();cancelAnimationFrame(raf);raf=0;prev=0}
     else if(scene&&!raf)raf=requestAnimationFrame(frame)
   }
   function start(msg){
     cancelAnimationFrame(raf);raf=0;clearKeys();sent.clear();
     queuedMove=null;entry.value='';form.hidden=true;caption('');meter.textContent='';
     prev=0;announced=false;firePending=false;
     const continuing=!!scene?.world;
     scene=msg;serial=msg.serial;t=0;energy=0;volume=0;manual=false;fixedQuiet=false;lastInput=-10;
     const rapid=['depart','jump'].includes(msg.transition);
     if(!msg.world && city){city.destroy();city=null}
     gateAt=rapid?.15:3.8;arrivalAt=gateAt+1.55;
     root.hidden=false;
     root.className='trip';
     root.classList.toggle('quick-trip',rapid);
     root.classList.toggle('continuing-trip',continuing);
     find('.trip-error').hidden=true;
     title.style.opacity='0';panel.style.opacity='0';space.style.opacity='0';sky.style.opacity='1';
     find('.trip-kicker').textContent=msg.days!=null?(msg.basis||'距上次记录'):'0 1    /    E L S E W H E R E';
     panel.querySelector('strong').textContent=msg.days!=null?'00':'走走';
     panel.classList.toggle('no-day',msg.days==null);
     panel.classList.toggle('long-count',msg.days>999);
     panel.querySelector('small').textContent=msg.days!=null?'天'+(msg.recorded?'   ·   '+msg.recorded:''):'留一点时间，给自己。';
     refreshPilot();
     if(msg.world){
       const [name,eng,sub]=worlds[msg.world];
       title.querySelector('small').textContent=eng;
       title.querySelector('h2').textContent=name;
       title.querySelector('p').textContent=sub;
       find('.trip-code').textContent=name+'　 /　'+msg.seed.toString(16).padStart(8,'0').toUpperCase();
       for(const b of root.querySelectorAll('[data-world]'))b.setAttribute('aria-pressed',String(msg.world===b.dataset.world));
       if(!build())return;
       try{city.setWorld(msg.seed,msg.world);city.auto(true)}catch(e){console.warn(e.message);fail();return}
     }
     root.focus({preventScroll:true});
     visibility(visible)
   }
   function stop(){
     scene=null;cancelAnimationFrame(raf);raf=0;prev=0;clearKeys();
     root.hidden=true;root.className='trip';entry.value='';caption('');
     if(city){city.destroy();city=null}
   }
   root.addEventListener('click',e=>{
     const b=e.target.closest('button');
     if(b?.dataset.world)send('trip',{world:b.dataset.world});
     else if(b?.dataset.do)click(b.dataset.do)
   });
   root.addEventListener('pointerdown',e=>{
     if(!flying()||e.target.closest('button,.trip-dialogue'))return;
     root.setPointerCapture(e.pointerId);pressed=[e.clientX,e.clientY];
   });
   root.addEventListener('dblclick',e=>{if(flying()&&!e.target.closest('button,.trip-dialogue'))move('fire')});
   root.addEventListener('pointerup',()=>pressed=null);
   root.addEventListener('pointercancel',()=>pressed=null);
   root.addEventListener('pointermove',e=>{
     if(!flying())return;
     showNav();
     if(pressed){
       let dx=e.clientX-pressed[0],dy=e.clientY-pressed[1];
       manualMode(true);
       city.move(dx,dy);pressed=[e.clientX,e.clientY]
     }
   });
   root.addEventListener('wheel',e=>{
     if(!flying()||e.target.closest('.trip-dialogue'))return;
     e.preventDefault();manualMode(true);city.zoom(e.deltaY);showNav()
   },{passive:false});
   window.addEventListener('blur',clearKeys);
   document.addEventListener('visibilitychange',()=>visibility(visible));
   window.addEventListener('keydown',e=>{
     if(!scene||e.metaKey||e.ctrlKey||e.altKey)return;
     if(!form.hidden){
       if(e.code==='Escape'&&!e.isComposing){e.preventDefault();composer(false)}
       e.stopImmediatePropagation();return
     }
     if(e.code==='KeyT'&&scene.world&&find('[data-do=chat]')){e.preventDefault();composer(true);return}
     if(e.code==='Tab'){if(flying())move('help');return}
     if(e.target.tagName==='BUTTON'&&e.code==='Enter')return;
     e.stopImmediatePropagation();e.preventDefault();
     if(e.code==='Escape'){click('back');return}
     if(e.repeat)return;
     if(/^Digit[123]$/.test(e.code)){send('trip',{world:Object.keys(worlds)[Number(e.key)-1]});return}
     if(e.code==='KeyF'){move('fire');return}
     if(e.code==='KeyM'){click('audio');return}
     if(e.code==='KeyR'&&scene.world){click('repeat');return}
     if(e.code==='Space'){move('pilot');return}
     if(!flying())return;
     if(e.code==='KeyH'){move(root.classList.contains('can-fly')?'hide':'help');return}
     if(/^(Key[WASDQE]|Arrow(Left|Right|Up|Down)|Shift(Left|Right))$/.test(e.code)){
       manualMode(true);showNav();down.add(e.code);city.key(e.code,true)
     }
   },true);
   window.addEventListener('keyup',e=>{if(down.delete(e.code))city?.key(e.code,false)});
   space.addEventListener('webglcontextlost',e=>{e.preventDefault();if(scene)fail()});
   return {start, stop, move, caption, visibility, displayAudio,energy(v){volume=Math.max(volume,clamp(v))},get active(){return !!scene}}
 }
 window.create01Journey=create01Journey
})();
