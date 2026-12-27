// 01 · Original two-plane travelling display. All animation is a function of shot time.
(() => {
'use strict';
const W=560,H=700,TAU=2*Math.PI;
const clamp=x=>Math.max(0,Math.min(1,x)),ease=x=>clamp(x)**2*(3-2*clamp(x));
const wave=(x,t)=>Math.sin(22*x-t*3.2)*Math.cos(9*x+t*2.25)*Math.sin(Math.PI*x);
// Use the exact header geometry in Canvas. No file-origin texture reads during PNG export.
const outline=document.getElementById('playerOutline');
const segments=outline.transform.baseVal;
let matrix=new DOMMatrix();
for(let i=0;i<segments.numberOfItems;i++)matrix=matrix.multiply(segments.getItem(i).matrix);
const emblem=new Path2D();
emblem.addPath(new Path2D(outline.getAttribute('d')),matrix);
function paintMark(g,light){
 g.save();
 g.translate(29,18);
 g.scale(56/256,56/256);
 g.fillStyle=light?'#000000':'#ffffff';
 g.fill(emblem);
 g.restore()
}
function surface(scale){
 const c=document.createElement('canvas');c.width=W*scale;c.height=H*scale;
 const g=c.getContext('2d');g.scale(scale,scale);return {c,g};
}
function paint(g,id,settings,sec,audio){
 const p=settings.panels[id], t=sec-settings.cue-p.delay, end=settings.duration-p.delay;
 g.clearRect(0,0,W,H);
 if(t<0||t>end||!p.enabled)return false;
 const ink=settings.paper==='light',a=ink?'#141d33':'#f4f8ff',dim=ink?'#435577':'#acbfdd',
 blue=ink?'#0b52cd':'#80bdff',lilac=ink?'#613bbe':'#b7a1ff',edge=ink?'#8392ae':'#7f99c4';
 function box(x,y,w,h,c,alpha=1){
  g.save();g.globalAlpha*=alpha;g.fillStyle=c;g.fillRect(x,y,w,h);g.restore()
 }
 function path(pts,c=blue,width=1,alpha=1){
  g.save();g.globalAlpha*=alpha;g.beginPath();pts.forEach(([x,y],i)=>i?g.lineTo(x,y):g.moveTo(x,y));g.strokeStyle=c;g.lineWidth=width;g.stroke();g.restore()
 }
 function label(str,x,y,size=16,c=a,align='left',weight=500){
  g.save();g.fillStyle=c;g.font=weight+' '+size+'px Menlo, "PingFang SC", monospace';g.textAlign=align;g.fillText(str,x,y);g.restore()
 }
 function ring(x,y,r,c,w=1,alpha=1,start=0,arc=TAU){
  g.save();g.globalAlpha*=alpha;g.strokeStyle=c;g.lineWidth=w;g.beginPath();g.arc(x,y,r,start,start+arc);g.stroke();g.restore()
 }
 function glow(x,y,r,c,strength){
  const grad=g.createRadialGradient(x,y,0,x,y,r);grad.addColorStop(0,c);grad.addColorStop(1,c+'00');
  box(x-r,y-r,r*2,r*2,grad,strength)
 }
 const emerge=ease(t/.7)*ease((end-t)/.82),open=ease((t-.38)/.62)*ease((end-t-.16)/.58);
 const content=ease((t-.75)/.6)*ease((end-t-.37)/.52),progress=clamp((t-.75)/(end-1.3));
 const anchor=id?18:W-18;
 g.save();
 g.translate(anchor,H*.5);g.scale(.013+.987*open,.009+.991*emerge);g.translate(-anchor,-H*.5);
 g.globalAlpha=emerge*p.opacity;
 const bg=g.createLinearGradient(0,0,W,H);bg.addColorStop(0,ink?'#fcfcfffa':'#111f38f4');bg.addColorStop(.5,ink?'#ecf2ffed':'#060d1ad6');bg.addColorStop(1,ink?'#fbfbfffa':'#131128e9');
 box(13,14,534,672,bg,open);box(13,14,534,2,blue);box(13,684,534,2,edge,.65);
 for(let i of [13,546])box(i,14,1,672,edge,.71);
 for(let x of [13,547])for(let y of [14,686]){
   path([[x+(x===13?23:-23),y],[x,y],[x,y+(y===14?23:-23)]],a,2);
   box(x-3,y-3,6,6,a)
 }
 g.save();g.globalAlpha*=content;
 if(open>.999)paintMark(g,ink);
 box(92,35,1,22,edge,.58);
 label(id?'VOICE   /   RESPONSE':'WORLD   /   APPROACH',106,55,17,dim);
 label(id?'02':'01',517,56,19,blue,'right');box(38,79,484,1,edge,.6);
 label(id?'声纹分析':'目的地',38,120,19,dim);
 label(id?(audio?'原声输入':'示意声纹'):settings.place,38,164,32,a,'left',620);
 label(id?'SIGNAL':'SIMULATED',519,119,14,dim,'right');
 label(id?'AMP · 01':'3D · 01',519,160,19,blue,'right',620);
 g.save();g.beginPath();g.rect(34,187,492,320);g.clip();
 for(let i=0;i<22;i++)for(let j=0;j<15;j++)box(39+i*23,191+j*23,1.4,1.4,edge,.45);
 if(!id){
   // Project a shared, animated heightfield and fly a route exactly on its surface.
   const yaw=.34+.17*Math.sin(t*.33),cs=Math.cos(yaw),sn=Math.sin(yaw),rise=ease((t-.94)/1.3);
   const ridge=(x,z)=>Math.exp(-((x-.31)**2*7+(z+.19)**2*9))+.60*Math.exp(-((x+.44)**2*9+(z-.4)**2*14))+.45*Math.exp(-((x+.37)**2*6+(z+.66)**2*13));
   function point(x,z){
    const d=sn*x+cs*z,r=(1+.08*d);
    const elev=ridge(x,z)*(.8+.12*Math.sin(x*14+z*3)+.07*Math.cos(16*z)+.06*Math.sin(31*x+z*23));
    return [279+(cs*x-sn*z)*188*r,380+87*d-rise*(144*elev+9*Math.sin(x*5+z*8))]
   }
   for(let zi=0;zi<=56;zi++){
    let pts=[];
    for(let xi=0;xi<=66;xi++)pts.push(point(xi/33-1,zi/28-1));
    path(pts,zi%7?blue:a,zi%7?.87:1.3,zi%7?.55:.90)
   }
   for(let xi=0;xi<=66;xi+=3){
    let pts=[];for(let zi=0;zi<=56;zi++)pts.push(point(xi/33-1,zi/28-1));path(pts,edge,.85,.42)
   }
   const route=u=>point(-.88+u*1.4,.73-.98*u+.115*Math.sin(u*TAU*1.9));
   const d=ease((t-1.54)/Math.min(4.8,end*.44));
   const points=Array.from({length:120},(_,i)=>route(i*d/119));
   path(points,lilac,9,.17);path(points,lilac,4);path(points,a,1.5);
   const [x,y]=route(d);
   glow(x,y,28,blue,.85);ring(x,y,5,a,3);ring(x,y,8+13*((t*.94)%1),blue,1.5,.73);
   path([[x,y-7],[x,y-43],[x+18,y-61],[x+90,y-61]],a,1.3);
   label('NODE 01',x+20,y-68,15,a);
 }else{
   const amp=audio?audio(sec):.35+.23*Math.sin(t*4.8)+.18*Math.cos(2.7*t);
   const cx=280,cy=337;
   glow(cx,cy,168,blue,.075+.09*amp);
   for(let j=0;j<6;j++)ring(cx,cy,139,edge,1.2,.58,j*TAU/6+.01,TAU/6-.04);
   for(let j=0;j<144;j++){
    let b=j*TAU/144,dx=Math.cos(b),dy=Math.sin(b),tick=j%12===0?12:4;
    path([[cx+dx*143,cy+dy*143],[cx+dx*(143+tick),cy+dy*(143+tick)]],j%12?edge:a,j%12?1:2,.84)
   }
   ring(cx,cy,130,lilac,2,.9,-t*.67,1.1);
   ring(cx,cy,130,blue,3,.95,t*.82,Math.PI*.53);
   for(let j=0;j<74;j++){
    let pts=[];
    for(let i=0;i<=156;i++){
     const b=i*TAU/156,offset=j/74*TAU,f=3*b+.94*t+.35*offset;
     const r=68+8*amp+(12+13*amp)*Math.sin(f)+16*Math.cos(2*b+offset+.67*t);
     pts.push([cx+r*Math.cos(b),cy+r*Math.sin(b)*(.76+.22*Math.cos(offset))])
    }
    path(pts,j%11?blue:lilac,.9,j%11?.26:.69)
   }
   label(Math.round(100*amp).toString().padStart(2,'0'),cx,cy+8,25,a,'center',600);
 }
 const scan=188+315*((t*.35)%1);
 const glowbar=g.createLinearGradient(0,scan-56,0,scan);glowbar.addColorStop(0,blue+'00');glowbar.addColorStop(1,blue+'38');box(38,scan-56,484,56,glowbar);box(38,scan,484,1,blue,.85);
 g.restore();
 box(38,519,484,1,edge,.5);
 label(id?'振幅曲线':'航线进度',38,555,17,dim);
 label(id?(audio?'SOURCE':'SYNTH'):(Math.round(progress*100)+'%'),520,555,17,a,'right');
 for(let i=0;i<115;i++){
  let u=i/114;
  let h=id?(audio?audio(sec-2.5+u*2.5)*43:Math.abs(wave(u,t))*39):6+10*Math.abs(Math.sin(u*11))*Math.abs(Math.cos(u*6));
  h=3+Math.min(44,h);
  box(39+u*480,598-h/2,2.2,h,id?(u>.85?lilac:blue):(u<=progress?blue:edge),id?.89:u<=progress?1:.39)
 }
 box(38,640,484,1,edge,.55);label('01PLAYER   /   VIRTUAL DISPLAY',38,668,13,dim);
 label('T + '+Math.max(0,t).toFixed(2).padStart(5,'0'),521,668,13,dim,'right');
 g.restore();
 const flash=1-ease(Math.abs(t-.73)/.24);
 if(flash)box(13,14,534,672,'#dceaff',flash*.48);
 g.restore();
 return true
}

// Homogeneous W corrects texture interpolation, including a trapezoid's diagonal.
function vertices(quad){
 const [[x0,y0],[x1,y1],[x2,y2],[x3,y3]]=quad;
 const a=x1-x2,b=x3-x2,c=y1-y2,d=y3-y2;
 const u=x0-x1+x2-x3,v=y0-y1+y2-y3,det=a*d-b*c;
 const g=(u*d-b*v)/det,h=(a*v-u*c)/det;
 const w=[1,1+g,1+g+h,1+h];
 return new Float32Array([0,1,3,2].flatMap(i=>[(quad[i][0]*2-1)*w[i],(1-quad[i][1]*2)*w[i],w[i],+(i===1||i===2),+(i>=2)]))
}
window.makeOverlay=canvas=>{
 const gl=canvas.getContext('webgl2',{alpha:true,antialias:true,preserveDrawingBuffer:true,premultipliedAlpha:true});
 if(!gl)throw Error('需要 WebGL 2，请使用开启图形加速的 Chrome。');
 const program=gl.createProgram();
 function shader(type,src){
  const s=gl.createShader(type);gl.shaderSource(s,src);gl.compileShader(s);
  if(!gl.getShaderParameter(s,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(s));gl.attachShader(program,s);gl.deleteShader(s)
 }
 shader(gl.VERTEX_SHADER,`#version 300 es
 layout(location=0) in vec3 point;layout(location=1) in vec2 uv;out vec2 tex;
 void main(){gl_Position=vec4(point.xy,0.,point.z);tex=uv;}`);
 shader(gl.FRAGMENT_SHADER,`#version 300 es
 precision highp float;uniform sampler2D panel;in vec2 tex;out vec4 rgba;
 void main(){rgba=texture(panel,tex);}`);
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);
 const buf=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,buf);
 gl.enableVertexAttribArray(0);gl.vertexAttribPointer(0,3,gl.FLOAT,false,20,0);
 gl.enableVertexAttribArray(1);gl.vertexAttribPointer(1,2,gl.FLOAT,false,20,12);
 gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL,true);
 gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
 const planes=[0,1].map(()=>{const tex=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,tex);
   for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
   gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
   return {tex,scale:0}
 });
 return (sec,settings,audio)=>{
   if(gl.isContextLost())throw Error('图形设备连接中断，请重新打开合成台。');
   gl.viewport(0,0,canvas.width,canvas.height);gl.clearColor(0,0,0,0);gl.clear(gl.COLOR_BUFFER_BIT);
   planes.forEach((plane,id)=>{
     const scale=Math.max(canvas.width,canvas.height)>2100?2:1;
     if(scale!==plane.scale)Object.assign(plane,surface(scale),{scale});
     if(!paint(plane.g,id,settings,sec,audio))return;
     gl.bindTexture(gl.TEXTURE_2D,plane.tex);
     gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,plane.c);
     gl.bufferData(gl.ARRAY_BUFFER,vertices(settings.panels[id].corners),gl.DYNAMIC_DRAW);
     gl.drawArrays(gl.TRIANGLE_STRIP,0,4)
   })
 }
};
})();
