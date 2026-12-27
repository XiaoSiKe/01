(() => {
'use strict';
const $=id=>document.getElementById(id),all=sel=>[...document.querySelectorAll(sel)];
const movie=$('movie'),plate=$('plate'),bench=$('workbench'),overlay=$('overlay'),guides=$('guidesLayer'),seek=$('seek');
const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x));
const timecode=t=>[Math.floor(t/60),Math.floor(t%60)].map(v=>String(v).padStart(2,'0')).join(':')+'.'+String(Math.floor((t%1)*100)).padStart(2,'0');
const hint=message=>{$('hint').textContent=message};
const original=i=>({corners:i===0?[[.029,.143],[.242,.205],[.242,.687],[.029,.745]]:[[.758,.205],[.971,.143],[.971,.745],[.758,.687]],opacity:.93,delay:i*.26,enabled:true});
let scene={version:1,cue:1.6,duration:14,paper:'dark',place:'蓝湾',panels:[original(0),original(1)]};
let selected=0,editing=false,clip=null,blobUrl='',peaks=null,current=4.6,simPlaying=false,simStart=0,exporting=false,cancelled=false;
let width=1920,height=1080,draw=null,grab=null,raf=0,last=-1;
const live=()=>!!clip&&movie.readyState>=1;
const length=()=>live()?movie.duration:Math.max(20,scene.cue+scene.duration+1);
const playing=()=>live()?!movie.paused:simPlaying;
const energy=t=>peaks&&t>=0&&t<peaks.length*.01?peaks[Math.floor(t*100)]||0:0;
const defaultInfo='未分析时使用示意声纹。可手动选中拍手合拢的那一帧，点「此帧触发」。';
function timeline(){
 const c=$('timeline'),b=c.getBoundingClientRect(),dpr=Math.min(2,devicePixelRatio||1);
 const w=b.width,h=b.height;if(!w)return;
 if(c.width!==Math.round(w*dpr)||c.height!==Math.round(h*dpr)){c.width=Math.round(w*dpr);c.height=Math.round(h*dpr)}
 const g=c.getContext('2d');g.setTransform(dpr,0,0,dpr,0,0);g.clearRect(0,0,w,h);
 const scale=w/length(),start=scene.cue*scale;
 g.fillStyle='#548bff33';g.fillRect(start,0,scene.duration*scale,h);
 if(peaks){
  g.fillStyle='#9eaec7a1';
  for(let i=0;i<w;i+=3){
   let v=.05;
   for(let k=Math.floor(i/scale*100),stop=Math.min(peaks.length,Math.ceil((i+3)/scale*100));k<stop;k++)v=Math.max(v,peaks[k]);
   g.fillRect(i,34-v*16,1.8,32*v)
  }
 }
 const step=[.25,.5,1,2,5,10,15,30,60,120,300,600,1800,3600].find(v=>v*scale>68)||3600;
 g.font='10px Menlo,monospace';
 for(let n=0;n<length();n+=step/5){
  const x=n*scale,long=Math.abs(n/step-Math.round(n/step))<.001;
  g.fillStyle='#aab8d36e';g.fillRect(x,0,1,long?9:4);
  if(long){g.fillStyle='#a9b3c7';g.fillText(timecode(n).slice(0,-3),x+5,15)}
 }
 g.fillStyle='#659aff';g.fillRect(start,0,2,h);g.fillStyle='#eee';g.fillRect(current*scale,0,1.6,h);
 g.beginPath();g.moveTo(current*scale-4,0);g.lineTo(current*scale+4,0);g.lineTo(current*scale,7);g.fill()
}
function render(){
 if(exporting)return;
 if(draw)draw(current,scene,peaks?energy:null);
 $('now').textContent=timecode(current);$('end').textContent='/ '+timecode(length());
 seek.max=length();seek.value=current;timeline();
 $('studioStatus').classList.toggle('playing',playing());
 $('play').textContent=playing()?'Ⅱ 暂停':'▶ 播放';
}
function tick(ts){
 raf=0;if(exporting)return;
 if(simPlaying){
   const old=current;current=(ts-simStart)/1000;
   if(old<scene.cue && current>=scene.cue)native?.postMessage({op:'preview'})
 }
 else if(live())current=movie.currentTime;
 if(simPlaying&&current>=length()){simPlaying=false;current=length()}
 if(ts-last>1000/45||!playing()){render();last=ts}
 if(playing())raf=requestAnimationFrame(tick)
}
function pause(){
 simPlaying=false;movie.pause();cancelAnimationFrame(raf);raf=0;
 if(live())current=movie.currentTime;
 render()
}
function jump(t){
 pause();current=clamp(t,0,length());
 if(live())movie.currentTime=current;
 render()
}
async function toggle(){
 if(exporting)return;
 if(playing()){pause();return}
 if(current>=length()-.001)jump(0);
 if(live()){
  try{await movie.play()}catch{hint('播放受限，请使用浏览器可解码的 MP4 文件。');return}
 }else{simPlaying=true;simStart=performance.now()-current*1000}
 if(!raf)raf=requestAnimationFrame(tick)
}
function fit(){
 let ratio=Math.min((bench.clientWidth-2)/width,(bench.clientHeight-2)/height);
 const w=Math.max(1,width*ratio),h=Math.max(1,height*ratio);
 plate.style.width=w+'px';plate.style.height=h+'px';
 if(exporting)return;
 const d=Math.min(devicePixelRatio||1,1800/Math.max(w,h));
 overlay.width=Math.round(w*d);overlay.height=Math.round(h*d);
 $('dims').textContent=width+' × '+height;
 handles();render()
}
function setEnabled(el,on){el.setAttribute('aria-pressed',String(on))}
function handles(){
 guides.replaceChildren();
 if(!editing)return;
 const w=plate.clientWidth,h=plate.clientHeight;
 const corners=scene.panels[selected].corners.map(([x,y])=>[x*w,y*h]);
 function svg(name,attrs){
  const o=document.createElementNS('http://www.w3.org/2000/svg',name);
  for(let [k,v] of Object.entries(attrs))o.setAttribute(k,v);
  guides.append(o)
 }
 svg('polygon',{points:corners.map(p=>p.join(',')).join(' '),fill:'#89afff0a',stroke:'#bbd5ff','stroke-width':1,'stroke-dasharray':'5 4','data-handle':-1});
 corners.forEach(([x,y],i)=>svg('circle',{cx:x,cy:y,r:6,fill:'#477fee',stroke:'white','stroke-width':1.5,'data-handle':i}))
}
function valid(q){
 return Array.isArray(q)&&q.length===4&&q.every(p=>Array.isArray(p)&&p.length===2&&p.every(v=>Number.isFinite(v)&&v>=0&&v<=1))&&q.every(([x,y],i)=>{
  const [a,b]=q[(i+1)%4],[c,d]=q[(i+2)%4];
  return (a-x)*(d-y)-(b-y)*(c-x)>.002
 })
}
function edit(on){
 editing=on;setEnabled($('guides'),on);plate.classList.toggle('edit',on);
 if(on){
  pause();
  if(current<scene.cue+1.8||current>scene.cue+scene.duration-1)jump(scene.cue+2);
  hint('拖动蓝色圆点对齐四角，拖动框内移动整块悬屏。导出不含定位框。')
 }else hint('空格播放，左右方向键逐帧调整，M 键将当前帧设为触发点。');
 handles()
}
function panelUI(){
 all('[data-panel]').forEach((b,i)=>setEnabled(b,i===selected));
 const p=scene.panels[selected];$('opacity').value=Math.round(p.opacity*100);$('enabled').checked=p.enabled;$('delay').value=p.delay;
 $('opacityValue').textContent=Math.round(p.opacity*100)+'%';$('delayValue').textContent=p.delay.toFixed(2)+' s';
 handles();render()
}
function sceneUI(){
 for(const id of ['cue','duration','place','paper'])$(id).value=scene[id];
 panelUI()
}
guides.onpointerdown=e=>{
 if(e.button!==0||!e.target.hasAttribute('data-handle')||exporting)return;
 e.preventDefault();pause();guides.setPointerCapture(e.pointerId);
 grab={i:+e.target.dataset.handle,x:e.clientX,y:e.clientY,q:scene.panels[selected].corners}
};
guides.onpointermove=e=>{
 if(!grab)return;
 const dx=(e.clientX-grab.x)/plate.clientWidth,dy=(e.clientY-grab.y)/plate.clientHeight;
 const q=grab.q.map(([x,y],i)=>grab.i===i||grab.i===-1?[x+dx,y+dy]:[x,y]);
 if(valid(q)){scene.panels[selected].corners=q;handles();render()}
};
guides.onpointerup=guides.onpointercancel=guides.onlostpointercapture=()=>grab=null;
all('[data-panel]').forEach((b,i)=>b.onclick=()=>{selected=i;panelUI();edit(true)});
$('guides').onclick=()=>edit(!editing);
$('reset').onclick=()=>{scene.panels[selected].corners=original(selected).corners;panelUI();edit(true)};
$('enabled').onchange=e=>{scene.panels[selected].enabled=e.target.checked;render()};
$('opacity').oninput=e=>{scene.panels[selected].opacity=+e.target.value/100;panelUI()};
$('delay').oninput=e=>{scene.panels[selected].delay=+e.target.value;panelUI()};
$('paper').onchange=e=>{scene.paper=e.target.value;render()};
$('place').oninput=e=>{scene.place=e.target.value.trim().slice(0,12)||'蓝湾';render()};
function cue(t){
 scene.cue=+clamp(t,0,live()?movie.duration:36000).toFixed(3);
 $('cue').value=scene.cue;render();
 hint(scene.cue+scene.duration>length()?'实拍剩余时长不足，导出仍会包含完整动画。':'悬屏将在 '+timecode(scene.cue)+' 展开。')
}
$('cue').onchange=e=>cue(+e.target.value||0);
$('duration').onchange=e=>{scene.duration=clamp(+e.target.value||4,4,30);e.target.value=scene.duration;cue(scene.cue)};
$('mark').onclick=()=>{pause();cue(current);native?.postMessage({op:'preview'})};
$('play').onclick=toggle;
seek.oninput=e=>jump(+e.target.value);
$('previous').onclick=()=>jump(current-1/+$('fps').value);
$('next').onclick=()=>jump(current+1/+$('fps').value);
$('source').onclick=()=>{const hidden=plate.classList.toggle('noPlate');setEnabled($('source'),!hidden)};
$('mute').onclick=()=>{movie.muted=!movie.muted;$('mute').textContent=movie.muted?'原声关':'原声开'};
document.addEventListener('keydown',e=>{
 if(exporting||e.ctrlKey||e.metaKey||e.altKey||e.target.matches('input,select,textarea'))return;
 const name={Space:'play',ArrowLeft:'previous',ArrowRight:'next',KeyM:'mark'}[e.code];
 if(name){e.preventDefault();$(name).click()}
});
function openVideo(file){
 if(!file||exporting)return;
 pause();
 if(blobUrl)URL.revokeObjectURL(blobUrl);
 clip=null;peaks=null;current=0;movie.muted=true;
 $('audioInfo').textContent=defaultInfo;$('mute').textContent='原声关';$('sync').disabled=$('mute').disabled=true;
 $('filename').textContent='正在读取…';blobUrl=URL.createObjectURL(file);
 movie.onloadedmetadata=()=>{
   if(!Number.isFinite(movie.duration)||!movie.videoWidth||!movie.videoHeight){movie.onerror();return}
   clip=file;width=movie.videoWidth;height=movie.videoHeight;
   $('filename').textContent=file.name;plate.classList.add('hasMovie');plate.classList.remove('noPlate');setEnabled($('source'),true);
   $('sync').disabled=$('mute').disabled=false;
   if(scene.cue>=length())scene.cue=0;
   sceneUI();fit();jump(0);hint('拖动时间轴找到拍手合拢的瞬间，按 M 打点。可选分析音轨。')
 };
 movie.onerror=()=>{
  clip=null;peaks=null;plate.classList.remove('hasMovie');$('filename').textContent='预置场景 · 16∶9';width=1920;height=1080;
  $('sync').disabled=$('mute').disabled=true;
  fit();hint('无法解码该实拍。请选用 H.264 编码的 MP4 文件。')
 };
 movie.src=blobUrl
}
movie.onended=()=>{current=length();pause()};
$('import').onclick=()=>$('media').click();
$('media').onchange=e=>{openVideo(e.target.files[0]);e.target.value=''};
bench.ondragover=e=>{e.preventDefault();bench.classList.add('dragging')};
bench.ondragleave=()=>bench.classList.remove('dragging');
bench.ondrop=e=>{e.preventDefault();bench.classList.remove('dragging');openVideo(e.dataTransfer.files[0])};
// The app hosts this editor in its own WebKit view. Only user-picked files
// are writable. Feed the ZIP writer in bounded chunks instead of buffering a movie.
const native=window.webkit?.messageHandlers?.studio;
async function nativeOutput(name){
 const request=async packet=>{
   try{return await native.postMessage(packet)}
   catch(e){throw Error(e.message||String(e))}
 };
 if(!await request({op:'begin',name}))throw new DOMException('已取消保存','AbortError');
 return {
   async write(bytes){
     for(let start=0;start<bytes.length;start+=512*1024){
       const block=bytes.subarray(start,start+512*1024);
       let binary='';
       for(let j=0;j<block.length;j+=16384)binary+=String.fromCharCode(...block.subarray(j,j+16384));
       await request({op:'append',content:btoa(binary)})
     }
   },
   async close(){await request({op:'complete'})},
   async abort(){await request({op:'abort'})}
 }
}
if(native){
 document.body.classList.add('native');
 $('back').hidden=false;
 $('back').onclick=()=>{if(!exporting)native.postMessage({op:'back'})};
 $('studioStatus').lastChild.textContent=' 本机处理 · 唤醒已暂停';
 window.pauseStudio=()=>pause()
}
function download(data,name){
 const url=URL.createObjectURL(data),a=document.createElement('a');a.href=url;a.download=name;
 document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)
}
$('save').onclick=async()=>{
 const data=JSON.stringify({...scene,aspect:width/height},null,2),name='01-悬屏校准.json';
 if(!native){download(new Blob([data],{type:'application/json'}),name);return}
 let file;
 try{
   file=await nativeOutput(name);
   await file.write(new TextEncoder().encode(data));await file.close();
   hint('已保存悬屏校准。')
 }catch(e){
   if(file)await file.abort().catch(()=>{});
   hint(e.name==='AbortError'?'已取消保存。':e.message)
 }
};
$('load').onclick=()=>$('settings').click();
$('settings').onchange=async e=>{
 const f=e.target.files[0];if(!f)return;e.target.value='';
 try{
  if(f.size>15000)throw Error();
  const s=JSON.parse(await f.text());
  if(s.version!==1||!Array.isArray(s.panels)||s.panels.length!==2||!s.panels.every(p=>valid(p.corners)&&typeof p.enabled==='boolean'&&Number.isFinite(p.opacity)&&p.opacity>=.2&&p.opacity<=1&&Number.isFinite(p.delay)&&p.delay>=0&&p.delay<=1))throw Error();
  if(!['dark','light'].includes(s.paper)||typeof s.place!=='string'||!Number.isFinite(s.cue)||!Number.isFinite(s.duration))throw Error();
  pause();
  scene={version:1,panels:s.panels,place:s.place.slice(0,12),cue:clamp(s.cue,0,36000),duration:clamp(s.duration,4,30),paper:s.paper};
  sceneUI();jump(scene.cue+2);hint(Math.abs(s.aspect-width/height)>.004?'底片比例有变化，请重新核对四角。':'已载入校准。音轨需随实拍另行分析。')
 }catch{hint('无法载入，请选用本工具保存的完整校准文件。')}
};
// Audio processing is optional. Local envelope only, no speech recognition.
$('sync').onclick=async()=>{
 if(!clip)return;
 const file=clip;
 if(movie.duration>300||file.size>400*1024*1024){hint('长片请先剪为 5 分钟、400 MB 以内的片段，或使用手动打点。');return}
 pause();$('sync').disabled=true;hint('正在本机分析振幅和瞬态，寻找相邻的两次拍手…');
 try{
   const context=new OfflineAudioContext(1,1,16000);
   const data=await context.decodeAudioData(await file.arrayBuffer());
   if(file!==clip)return;
   const samples=data.getChannelData(0),hop=Math.round(data.sampleRate*.01);
   const rms=new Float32Array(Math.ceil(samples.length/hop)),sharp=new Float32Array(rms.length);
   let max=0;
   for(let j=0;j<rms.length;j++){
    let power=0,diff=0;
    for(let i=j*hop;i<Math.min(samples.length,(j+1)*hop);i++){
     power+=samples[i]*samples[i];diff+=(samples[i]-(samples[i-1]||0))**2
    }
    rms[j]=Math.sqrt(power/hop);sharp[j]=Math.sqrt(diff/(power+1e-9));max=Math.max(max,rms[j])
   }
   if(max<.00001)throw Error();
   peaks=rms.map(v=>Math.min(1,Math.sqrt(v/max)));
   const hits=[];
   for(let j=5;j<rms.length-7;j++){
    if(rms[j]<.15*max||rms[j]<rms[j-1]||rms[j]<rms[j+1]||sharp[j]<.43)continue;
    const floor=(rms[j-5]+rms[j-4]+rms[j-3]+rms[j+5]+rms[j+6])/5;
    if(rms[j]>2.85*floor)hits.push({j,score:rms[j]*sharp[j]/(.07*max+floor)})
   }
   let best=0,at=null;
   for(let i=1;i<hits.length;i++){
    for(let k=i-1;k>=0&&hits[i].j-hits[k].j<70;k--){
      const dt=hits[i].j-hits[k].j;
      if(dt<17)continue;
      const score=Math.min(hits[i].score,hits[k].score)/(1+Math.abs(dt-34)*.012);
      if(score>best){best=score;at=hits[i].j*.01}
    }
   }
   $('audioInfo').textContent='声纹跟随原声振幅。识别结果仅为候选点，确认画面后按 M 更新触发点。';
   if(at!==null){jump(at);hint('可能的第二次拍手在 '+timecode(at)+'，确认后点「此帧触发」。')}
   else{render();hint('已读取振幅，未找到清晰的双拍。请手动打点。')}
 }catch{
  if(file===clip)hint('没有可分析的音轨或格式不支持。可手动打点，使用示意声纹。')
 }finally{if(file===clip)$('sync').disabled=false}
};
// PNG already compresses its pixels. Write ZIP entries without another compression
// pass, streaming through the file picker when available. ZIP32 sizes are checked.
const crcTable=Uint32Array.from({length:256},(_,x)=>{
 for(let i=0;i<8;i++)x=(x>>>1)^((x&1)?0xedb88320:0);
 return x>>>0
});
function crc32(data){
 let v=0xffffffff;
 for(const b of data)v=(v>>>8)^crcTable[(v^b)&255];
 return (v^0xffffffff)>>>0
}
function zipSink(file){
 const headers=[],parts=[];
 let cursor=0;
 async function append(buffer){
  if(cursor+buffer.byteLength>0xff000000)throw Error('超过单包上限，请调低导出分辨率或缩短时长。');
  if(file)await file.write(buffer);
  else{
   if(cursor+buffer.byteLength>512*1024*1024)throw Error('浏览器内存导出已达上限，请使用桌面 Chrome 的保存对话框或降低分辨率。');
   parts.push(buffer)
  }
  cursor+=buffer.byteLength
 }
 return {
  async add(name,bytes){
   const filename=new TextEncoder().encode(name),crc=crc32(bytes),n=bytes.byteLength;
   const a=new Uint8Array(30+filename.length),v=new DataView(a.buffer);
   v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(12,33,true);v.setUint32(14,crc,true);
   v.setUint32(18,n,true);v.setUint32(22,n,true);v.setUint16(26,filename.length,true);a.set(filename,30);
   const b=new Uint8Array(46+filename.length),h=new DataView(b.buffer);
   h.setUint32(0,0x02014b50,true);h.setUint16(4,20,true);b.set(a.subarray(4,30),6);h.setUint32(42,cursor,true);b.set(filename,46);headers.push(b);
   await append(a);await append(bytes)
  },
  async close(name){
   const start=cursor;
   for(const h of headers)await append(h);
   const end=new Uint8Array(22),d=new DataView(end.buffer);
   d.setUint32(0,0x06054b50,true);d.setUint16(8,headers.length,true);d.setUint16(10,headers.length,true);
   d.setUint32(12,cursor-start,true);d.setUint32(16,start,true);await append(end);
   if(file)await file.close();
   else download(new Blob(parts,{type:'application/zip'}),name)
  }
 }
}
function png(){
 return new Promise((resolve,reject)=>overlay.toBlob(blob=>blob?resolve(blob):reject(Error('无法生成透明帧，请调低分辨率。')),'image/png'))
}
$('cancel').onclick=()=>{cancelled=true};
$('busy').oncancel=e=>{e.preventDefault();cancelled=true};
$('export').onclick=async()=>{
 if(!draw||exporting)return;
 if(!scene.panels.some(p=>p.enabled)){hint('请至少开启一块屏。');return}
 if(clip&&$('sync').disabled){hint('请先等音轨分析结束。');return}
 const scale=$('size').value==='source'?1:+$('size').value/Math.max(width,height);
 const w=Math.max(2,2*Math.round(width*scale/2)),h=Math.max(2,2*Math.round(height*scale/2));
 if(Math.max(w,h)>4096){hint('原片长边超过 4096，请选择 3840 或更小的长边。');return}
 const fps=+$('fps').value,count=Math.round(fps*scene.duration);
 const name='01-HUD_'+w+'x'+h+'_'+fps+'fps_at'+scene.cue.toFixed(3)+'s.zip';
 pause();exporting=true;cancelled=false;
 let file=null;
 try{
  if(native){file=await nativeOutput(name)}
  else if(window.showSaveFilePicker){
   const handle=await window.showSaveFilePicker({suggestedName:name,types:[{description:'透明帧序列 ZIP',accept:{'application/zip':['.zip']}}]});
   file=await handle.createWritable()
  }
  const zip=zipSink(file);
  $('busy').showModal();$('progress').value=0;$('progressText').textContent='0 / '+count;
  overlay.width=w;overlay.height=h;
  for(let i=0;i<count;i++){
   if(cancelled)throw Error('已取消导出。');
   draw(scene.cue+i/fps,scene,peaks?energy:null);
   const data=await png();
   await zip.add('01_'+String(i).padStart(6,'0')+'.png',new Uint8Array(await data.arrayBuffer()));
   $('progress').value=(i+1)/count;$('progressText').textContent=(i+1)+' / '+count;
  }
  if(cancelled)throw Error('已取消导出。');
  await zip.close(name);file=null;
  hint('透明序列已生成。按 '+fps+' fps 导入，首帧对齐底片 '+scene.cue.toFixed(3)+' 秒。')
 }catch(err){
  if(file)await file.abort().catch(()=>{});
  hint(err.name==='AbortError'?'已取消导出。':err.message||'无法写入，请选择其他位置。')
 }finally{
  exporting=false;if($('busy').open)$('busy').close();fit()
 }
};
try{draw=window.makeOverlay(overlay)}
catch(e){hint(e.message);$('export').disabled=true}
new ResizeObserver(fit).observe(bench);
sceneUI();fit();
})();
