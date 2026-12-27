'use strict';
const $=s=>document.querySelector(s);
const host=window.webkit?.messageHandlers?.lingyi;
const post=(cmd,data={})=>host?.postMessage({cmd,...data});
const el=(tag,cls,text='')=>{let node=document.createElement(tag);if(cls)node.className=cls;node.textContent=text;return node};
const svg=id=>{
 const n=document.createElementNS('http://www.w3.org/2000/svg','svg');
 const use=document.createElementNS(n.namespaceURI,'use');
 use.setAttribute('href','#'+id);n.append(use);return n
};
const input=$('#question'),messages=$('#history'),glass=$('#glass'),library=$('#library');
let phase='idle',mic='loading',ready=false,speak=true,visible=true,model=false;
let live=false,name='',level=0,stats={},active=null,toastTimeout,timerEnd=0,err='';
let group='',rows=[],streaming=false;
let theme=0,pure=false,blastTimer;
let field;
try{field=makeField($('#ink'))}catch(e){console.warn(e.message)}
if(!field)theme=2;
const brief=createBriefing($('#briefing'),post);
const journey=window.create01Journey($('#journey'),post);
const core=data=>{if(live)glass.contentWindow.postMessage({type:'vizor-silk',...data},'*')};
function toast(text){
 clearTimeout(toastTimeout);$('#toast').textContent=text;$('#toast').hidden=false;
 toastTimeout=setTimeout(()=>$('#toast').hidden=true,3500)
}
let timerTick;
function clock(){
 clearTimeout(timerTick);
 const timer=$('#timer'),seconds=Math.ceil((timerEnd-Date.now())/1000);
 timer.hidden=seconds<=0;
 if(timer.hidden)return;
 timer.textContent='计时  '+String(Math.floor(seconds/60)).padStart(2,'0')+' : '+String(seconds%60).padStart(2,'0');
 timerTick=setTimeout(clock,1000);
}
function gain(v){
 level=v;
 if(phase==='listening'&&v>.04)core({keyVib:v*.6})
}
function sync(){
 brief.phase(phase);
 $('#homeIdentity').textContent=name&&phase==='idle'?name+'，'+(['夜深了','早上好','下午好','晚上好'][Math.floor(new Date().getHours()/6)]):'';

 const on=mic==='on';
 const waiting=mic==='waiting',denied=mic==='denied';
 const state=({idle:on?'等待唤醒':'文字模式',listening:'正在听',thinking:'正在思考',speaking:'正在回答'})[phase];
 document.body.dataset.phase=phase;
 document.body.classList.toggle('mic-on',on);
 $('#state').textContent=!host?'本机模式':!ready?'正在启动':state;
 $('#greeting').textContent=phase==='listening'?'我在听。':phase==='speaking'?'正在回答':phase==='thinking'?'想一想…':'零一';
 let hint=on?'说「零一」或拍两下手':waiting?'请在系统弹窗中允许麦克风访问':denied?'点左下角授权麦克风，或直接打字':mic==='off'?'点左下角开启语音唤醒':'正在连接本机语音';
 if(!host)hint="零一";else if(!ready)hint='正在载入本机模型';
 if(phase==='listening')hint='说完停顿片刻即可';
 if(phase==='speaking'||phase==='thinking')hint='按 Esc 停止';
 if(mic==='error')hint='点左下角重试，或输入文字';
 $('#subtitle').textContent=err||hint;
 $('#listen').title=on?'开始说话 ⌘J':'开启麦克风';
 $('#micBtn span').textContent=on?'语音唤醒已开启':denied?'允许麦克风访问':waiting?'等待授权':mic==='off'?'开启语音唤醒':mic==='error'?'重试麦克风':'语音准备中';
 $('#micBtn use').setAttribute('href',on?'#mic':'#muted');
 $('#micBtn').title=on?'暂停麦克风':'设置语音唤醒';
 $('#hardware').textContent=model?'Qwen3 4B  ·  本机运行':'本机运行';
 $('#voice use').setAttribute('href',speak?'#audio':'#silent');
 $('#voice').title=speak?'关闭语音回复':'开启语音回复';
 $('#voice').setAttribute('aria-label',$('#voice').title);
 $('#total').textContent=stats.count||'';
 $('#send use').setAttribute('href',phase==='thinking'||phase==='speaking'?'#stop':'#arrow');
 $('#send').title=phase==='thinking'||phase==='speaking'?'停止':'发送';
 $('#send').setAttribute('aria-label',$('#send').title);
 $('#send').disabled=!ready;
 if(!on)gain(0);
 field?.phase(phase);
 core({state:phase,alive:phase!=='idle',hud:false,paused:!visible||theme!==2||journey.active||brief.active})
}
function fit(){
 const w=glass.clientWidth,h=glass.clientHeight;
 if(w&&h)core({size:[w,h]})
}
new ResizeObserver(fit).observe(glass);
window.addEventListener('message',ev=>{
 if(ev.source!==glass.contentWindow)return;
 if(ev.data.type==='noGL')document.body.classList.add('no-gl');
 if(ev.data.type==='glReady'){live=true;fit();sync()}
});
function setTheme(t){
 theme=field?t:2;
 document.body.classList.toggle('glass',theme===2);
 document.body.classList.toggle('paper',theme===1);
 field?.theme(theme);
 if(theme===2&&!glass.hasAttribute('src'))glass.src='core.html';
 core({paused:!visible||theme!==2||journey.active||brief.active});
 fit()
}
function pureMode(value,blast=false){
 pure=value;document.body.classList.toggle('pure',value);
 if(value){
   input.blur();
   document.querySelectorAll('dialog[open]').forEach(d=>d.close())
 }else if(messages.children.length)document.body.classList.add('chat');
 if(!value){clearTimeout(blastTimer);document.body.classList.remove('bang')}
 if(blast){
   document.body.classList.remove('bang');void document.body.offsetWidth;document.body.classList.add('bang');
   field?.trigger();core({impulse:true});clearTimeout(blastTimer);
   blastTimer=setTimeout(()=>document.body.classList.remove('bang'),1550)
 }
 sync()
}
$('#bootToggle').onclick=()=>post('bootVoice');
$('#replayBoot').onclick=$('#showBrief').onclick=e=>{
 e.target.closest('dialog').close();post('brief')
};
$('#studioBtn').onclick=()=>post('studio');
$('#travelBtn').onclick=()=>{
 if(!host){location.href='travel.html';return}
 $('#departure').showModal();post('shelf')
};
for(const b of document.querySelectorAll('[data-go]'))b.onclick=()=>{
 if(phase==='thinking'){toast('请先停止当前回答');$('#departure').close();return}
 $('#departure').close();
 post('trip',{world:b.dataset.go})
};
$('#setTrip').onclick=()=>{
 const d=$('#lastTrip');if(!d.value||!d.checkValidity()){$('#tripInfo').textContent='请选择今天或更早的日期';return}
 post('tripDate',{date:d.value})
};
$('#clearTrip').onclick=()=>post('tripDate',{date:''});
$('#soundSwitch').onclick=()=>post('soundToggle');
$('#stageBtn').onclick=()=>post('stage');
$('#desk').onclick=()=>{document.body.classList.add('chat');sync();scrollDown()};
$('#mood').onclick=()=>{if(host)post('theme',{value:(theme+1)%3});else setTheme((theme+1)%3)};
setTheme(theme);
const orb=$('#orb');
let drag=null;
orb.onpointerdown=e=>{drag={x:e.clientX,y:e.clientY,d:0};orb.setPointerCapture(e.pointerId)};
orb.onpointermove=e=>{
 if(!drag)return;
 const dx=e.clientX-drag.x,dy=e.clientY-drag.y;
 drag={x:e.clientX,y:e.clientY,d:drag.d+Math.abs(dx)+Math.abs(dy)};
 if(drag.d>4){field?.drag(dx,dy);core({dragDx:dx,dragDy:dy});}
};
orb.onpointercancel=()=>{drag=null};
orb.onclick=e=>{if(!e.detail||!drag||drag.d<=4)post(phase==='idle'?'talk':'stop');drag=null};
function constellation(){
 const c=$('#particles'),g=c.getContext('2d'),ratio=Math.min(2,devicePixelRatio);
 const w=c.width=c.clientWidth*ratio,h=c.height=c.clientHeight*ratio;
 let seed=532;const r=()=>((seed=Math.imul(seed,16807)>>>0)/4294967296);
 g.translate(w*.5,h*.5);g.scale(ratio,ratio);
 const u=Math.min(c.clientHeight,c.clientWidth)/470;
 g.scale(u,u);
 for(let i=0;i<580;i++){
   const a=r()*6.28,d=120+r()**1.5*168;
   g.fillStyle='rgba(160,192,255,'+(r()**2*.64*(1-(d-120)/170))+')';
   const side=r()*1.43+.34;
   g.fillRect(d*1.24*Math.sin(a),d*.77*Math.cos(a),side,side)
 }
 for(let i=0;i<180;i++){
   const a=Math.PI*i/90,rad=211;
   g.lineWidth=.85;g.strokeStyle=i%15===0?'#b9d1ff7a':'#8fa5ce26';g.beginPath();
   g.moveTo(rad*Math.cos(a),rad*Math.sin(a));const off=rad-(i%15===0?7:2);
   g.lineTo(off*Math.cos(a),off*Math.sin(a));g.stroke()
 }
 g.strokeStyle='#89a4f320';g.lineWidth=.6;
 for(const [x,y,angle] of [[277,137,-.28],[237,170,.58]]){
  g.beginPath();g.ellipse(0,0,x,y,angle,0,Math.PI*2);g.stroke();
 }
}
new ResizeObserver(constellation).observe($('#particles'));
function ask(text){
 if(!ready){toast('请稍候，本机引擎正在启动');return}
 if(phase==='thinking'){toast('请先停止上一条回答');return}
 if(!text.trim())return;
 post('ask',{text:text.trim()});input.value=''
}
$('#form').onsubmit=e=>{e.preventDefault();if(phase==='thinking'||phase==='speaking')post('stop');else ask(input.value)};
$('#drag').onmousedown=()=>post('drag');
$('#new').onclick=()=>post('clear');
$('#listen').onclick=()=>post(phase==='listening'?'stop':'talk');
$('#micBtn').onclick=()=>post('mic');
$('#voice').onclick=()=>post('speak');
$('#helpBtn').onclick=()=>$('#guide').showModal();
$('#rootBtn').onclick=()=>post('root');
$('#refreshBtn').onclick=()=>{$('#refreshBtn').disabled=true;$('#refreshNote').textContent='';post('refresh');$('#counts').textContent='正在核对资料变化…'};
document.querySelectorAll('[data-close]').forEach(b=>b.onclick=()=>b.closest('dialog').close());
document.querySelectorAll('dialog').forEach(d=>d.addEventListener('close',()=>{if(!document.querySelector('dialog[open]'))core({paused:!visible||theme!==2||journey.active||brief.active})}));
for(const s of ['帮我找最近三条视频','打开第一个','打开计算器','三分钟倒计时','记住我喜欢…','你记住了什么','我是谁？','现在几点了？']){
 const b=el('button','',s);b.onclick=()=>{$('#guide').close();input.value=s.replace('…','');input.focus()};$('#examples').append(b)
}
window.onkeydown=e=>{
 if(brief.active){
   if(e.key==='Escape'||e.code==='Space')brief.skip();
   if(e.code==='Tab'||e.code==='Space')e.preventDefault();
   return
 }
 if(journey.active||e.isComposing)return;
 if(document.querySelector('dialog[open]'))return;
 if(e.key==='Escape'){post(pure?'exit':'stop');e.preventDefault();return}
 if(e.target.tagName==='INPUT')return;
 if(pure&&e.code==='Space'){post('exit');e.preventDefault()}
 if(/^[123]$/.test(e.key)&&!e.metaKey)post('theme',{value:Number(e.key)-1})
 if(!pure&&e.key.toLowerCase()==='f'&&!e.metaKey)post('stage')
};
function fileRow(item,idx){
 const row=el('div','item'),open=el('button'),show=el('button');
 open.append(svg(item.tag==='视频'?'film':'paper'),el('small','',String(idx+1).padStart(2,'0')),el('span','',item.title));
 open.title=item.path;open.onclick=()=>post('file',{path:item.path});
 show.title='在访达中显示';show.setAttribute('aria-label',show.title);show.append(svg('finder'));
 show.onclick=()=>post('file',{path:item.path,reveal:true});
 row.append(open,show);return row
}
function message(question,text){
 const wrap=el('article',question?'message question':'message');
 const meta=el('div','meta');
 if(!question){const mark=el('img');mark.className='player-mark';mark.src='mark.svg';mark.alt='';meta.append(mark)}
 meta.append(el('span','',question?(name||'你'):'零一'));
 const body=el('div','copy',text);
 wrap.append(meta,body);messages.append(wrap);return wrap
}
function scrollDown(){messages.scrollTop=messages.scrollHeight}
function groups(){
 $('#shelfProfile strong').textContent=[name||'本机用户',stats.byline!==name?stats.byline:'',stats.role].filter(Boolean).join('　·　');
 if(!$('#refreshBtn').disabled)$('#counts').textContent=(stats.count||0)+' 项资料　·　'+(stats.passages||0)+' 段可检索正文　·　'+(stats.semantic?'语义与全文检索':'全文检索')+'　·　仅保存在这台 Mac';
 $('#groups').replaceChildren();
 for(const [k,v] of Object.entries({'':(stats.count||0)-(stats.groups?.['记忆']||0),...stats.groups})){
  const b=el('button',k===group?'selected':'',k||'全部资料');
  b.style.setProperty('--share',String(v/Math.max(stats.count,1)));
  b.setAttribute('aria-pressed',String(k===group));b.append(el('span','',v));b.onclick=()=>browse(k);$('#groups').append(b)
 }
}
function browse(k){
 group=k;$('#filter').value='';rows=[];$('#files').replaceChildren();groups();post('browse',{group:k})
}
$('#libBtn').onclick=()=>{library.showModal();$('#refreshNote').textContent='';post('shelf');browse('');$('#filter').focus()};
function renderFiles(){
 const target=$('#files'),keyword=$('#filter').value.trim().toLowerCase();
 target.replaceChildren();
 const list=rows.filter(r=>(r.title||r.body).toLowerCase().includes(keyword));
 list.forEach((r,i)=>{
  if(r.body){
   const row=el('div','item memo'),btn=el('button','','移除');
   btn.onclick=()=>{if(btn.textContent==='确认移除'){post('forget',{id:r.id})}else{btn.textContent='确认移除';setTimeout(()=>btn.textContent='移除',2500)}};
   row.append(el('span','',r.body),btn);target.append(row)
  }else {
    const row=fileRow(r,i);
    if(!keyword&&i<6){row.classList.add('reveal');row.style.animationDelay=(i*42)+'ms'}
    target.append(row)
  }
 });
 if(!list.length)target.append(el('p','',group==='记忆'?'对我说「记住」再加一句话。':'没有匹配的条目。'));
}
$('#filter').oninput=renderFiles;
let fadeActivity;
function activity(label='',items=[]){
 const view=$('#activity');
 clearTimeout(fadeActivity);
 view.hidden=!pure||journey.active||!label;
 if(view.hidden)return;
 $('#activityLabel').textContent=label;
 $('#activityRows').replaceChildren(...items.slice(0,3).map((item,i)=>{
   const row=el('div','');row.append(el('small','',String(i+1).padStart(2,'0')),el('span','',item.title));return row
 }));
 fadeActivity=setTimeout(()=>view.hidden=true,items.length?5500:2250)
}
function labelModule(label,n){
 if(label==='本机参考')return '本机资料　/　'+n+' 份';
 if(label==='成片')return '成片　/　'+n+' 条';
 return label==='本机对话'?'':label
}
window.receive01=msg=>{
 switch(msg.type){
 case 'state':
   ({phase,mic,speak,ready,stats,timerEnd}=msg);name=stats.name||'';model=stats.model;err=msg.error;
   brief.update(msg);
   $('#bootToggle').textContent=msg.bootVoice?'开机语音已开启':'开机语音已关闭';
   $('#bootToggle').setAttribute('aria-pressed',String(!!msg.bootVoice));
   sync();clock();if(library.open)groups();break;
 case 'briefing':
   document.querySelectorAll('dialog[open]').forEach(d=>d.close());
   brief.begin();field?.visible(false);core({paused:true});break;
 case 'briefEnd':
   brief.end();field?.visible(visible&&!journey.active);sync();break;
 case 'phase':phase=msg.value;sync();break;
 case 'level':gain(msg.value);if(phase==='listening')journey.energy(msg.value*1.45);if(phase==='listening')field?.energy(Math.min(1,msg.value*2.25),msg.bands);break;
 case 'bands':if(phase==='listening')field?.energy(Math.min(1,level*2.25),msg.bands);break;
 case 'output':if(phase==='speaking'){if(brief.active)brief.energy(msg.value);journey.energy(msg.value);field?.energy(msg.value);core({tokenRate:msg.value})}break;
 case 'stage':pureMode(msg.active,msg.blast);if(!msg.active)activity();break;
 case 'tripPrefs':
   $('#lastTrip').max=msg.today;$('#lastTrip').value=msg.date;
   $('#soundSwitch').textContent=msg.sound?'音效已开启':'音效已关闭';
   $('#soundSwitch').setAttribute('aria-pressed',String(msg.sound));
   $('#tripInfo').textContent=msg.info||'';
   journey.displayAudio(msg.sound);break;
 case 'tripStart':
   activity();document.body.classList.add('travelling');
   field?.visible(false);core({paused:true});journey.start(msg);break;
 case 'tripEnd':
   journey.stop();document.body.classList.remove('travelling');
   field?.visible(visible);field?.trigger();sync();break;
 case 'tripMove':journey.move(msg.action);break;
 case 'theme':setTheme(msg.value);break;
 case 'search':
   field?.search(msg.count);core({scan:true});
   activity('正在检索　/　'+msg.count+' 条匹配');break;
 case 'visibility':visible=msg.visible;journey.visibility(visible);field?.visible(visible&&!journey.active&&!brief.active);core({paused:!visible||theme!==2||journey.active||brief.active});break;
 case 'notice':toast(msg.text);break;
 case 'question':
   if(journey.active)journey.caption(msg.text,true);
   activity();
   document.body.classList.add('hasTalk');if(!pure)document.body.classList.add('chat');
   message(true,msg.text);
   active=message(false,'');active.classList.add('stream');streaming=true;
   scrollDown();sync();break;
 case 'stream':
   if(journey.active)journey.caption(msg.text,true);
   if(streaming&&active){const down=messages.scrollHeight-messages.scrollTop-messages.clientHeight<92;active.querySelector('.copy').textContent=msg.text;if(down)scrollDown()}
   break;
 case 'answer':{
   if(journey.active)journey.caption(msg.text);
   if(msg.label&&!msg.failed){
     activity(labelModule(msg.label,msg.items?.length||0),msg.items);
     if(msg.label!=='本机对话'&&msg.label!=='本机参考')field?.search(msg.items?.length||1)
   }
   streaming=false;if(!active)active=message(false,'');
   active.classList.remove('stream');
   active.querySelector('.copy').textContent=msg.text;
   const btn=el('button');btn.append(svg('audio'));btn.title='朗读这一条';btn.setAttribute('aria-label',btn.title);
   btn.onclick=()=>post('read',{text:msg.text});active.querySelector('.meta').append(btn);
   if(msg.items?.length){
     const actions=el('div','actions');actions.append(el('div','meta',msg.label));
     msg.items.forEach((item,i)=>actions.append(fileRow(item,i)));
     active.append(actions)
   }
   if(msg.label&&!msg.failed)core({scan:true});
   active=null;scrollDown();break;
 }
 case 'browse':
   if(group!==msg.tag)break;
   rows=msg.notes||msg.items||[];renderFiles();groups();$('#files').scrollTop=0;break;
 case 'operationError':
   $('#refreshBtn').disabled=false;
   if(library.open)$('#counts').textContent=msg.text;else toast(msg.text);
   break;
 case 'refreshed':
   $('#refreshBtn').disabled=false;
   browse(stats.groups?.[group]===undefined?'':group);
   $('#refreshNote').textContent=msg.skipped?'已刷新，有 '+msg.skipped+' 项不可读':'索引已刷新';
   break;
 case 'file':if(library.open)$('#counts').textContent=msg.text;else toast(msg.text);break;
 case 'stop':
   if(journey.active)journey.caption('');
   activity();
   if(active){active.classList.remove('stream');if(!active.querySelector('.copy').textContent)active.querySelector('.copy').textContent='已停止。'}
   active=null;streaming=false;break;
 case 'clear':messages.replaceChildren();document.body.classList.remove('chat','hasTalk');active=null;input.value='';sync();break;
 }
};
if(host){post('ready')}else{$('#subtitle').textContent='请从应用程序打开「零一」';$('#state').textContent='本机界面';$('#send').disabled=true}
