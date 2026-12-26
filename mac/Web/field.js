// 01 · live instrument. A continuous, deformable family of paths. One set of
// vertices changes between an orbit, a vortex, the memory field and a voice.
function makeField(canvas) {
 const gl=canvas.getContext('webgl2',{alpha:false,antialias:true,preserveDrawingBuffer:false,powerPreference:'low-power'});
 if(!gl)return null;
 const program=gl.createProgram();
 function add(type,source){
   const shader=gl.createShader(type);gl.shaderSource(shader,source);gl.compileShader(shader);
   if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw new Error(gl.getShaderInfoLog(shader));
   gl.attachShader(program,shader)
 }
 add(gl.VERTEX_SHADER,`#version 300 es
 precision highp float;
 uniform float time, ink, attack, scale, pulse, mode, frame, sense, speech, thought, gather, flux, px;
 uniform vec2 aspect,drag;
 uniform vec4 bands;
 out vec4 light;
 const float TAU=6.283185307;
 mat2 rot(float a){float s=sin(a),c=cos(a);return mat2(c,s,-s,c);}
 float hash(float a){return fract(sin(a*35.173+1.25)*3496.7);}
 float bell(float x){return exp(-x*x);}
 void main(){
    float n=float(gl_InstanceID), f=n/267., r=hash(n),r2=hash(n+27.4);
    float u=float(gl_VertexID)/320.;
    float t=time;
    bool dotPass = mode>0.5;
    if(dotPass)u=fract(.41*r+float(gl_VertexID)*.237 + t*(.048+r2*.087)*mix(1.,-1.,thought));
    float a=(u+.19*sin(f*8.)*.35)*TAU;
    float weave = sin(3.*a+t*.82+f*2.)*.5+sin(2.*a-t*.53+f*4.)*.45;
    float family=floor(n/67.);
    float k=mod(n,67.)/66.;
    float theta=family*1.57+k*1.44+.12*sin(t*.35+family);
    float p=a+t*.22;
    float tr=2.*p+theta+t*.13;
    float cu=(k-.5)*2.;
    float roll=.34*sin(2.*p+theta*.27+t*.27)+.22*sin(3.*p-t*.6+theta);
    float phase=sin(theta*2.+a*3.+t*.77);
    float harm=dot(bands,vec4(sin(a*2.+t),cos(a*4.-t*2.),sin(a*6.-t*1.5),cos(a*9.+t)));
    float lip=sin(a*4.-t*2.+theta*.5)*.14+harm*.057;
    float breath=sin(t*.89)*.033;
    float bias=sin(t*.48+3.*theta)*.023;
    float R=.68+breath+bias+roll*.27+.19*cos(tr)+.023*cu+attack*lip;
    vec3 rest=vec3(R*cos(p),R*sin(p),.31*sin(tr)+roll*.67+.09*cos(2.*p));
    rest.xy*=vec2(.86,1.);
    rest.yz*=rot(.24+.32*cos(t*.25));
    rest.xz*=rot(.12+.42*sin(t*.27));
    rest.xy*=rot(.44);
    // Opening the listening aperture draws trajectories past a moving centre.
    float v=a+t*.48;
    float l=.54+.21*cos(3.*v+theta+.34*t)+.11*sin(2.*v-theta*2.-t*.54);
    l+=attack*(.18+lip)+.022*sin(v*7.+theta*3.+t)+bias;
    vec3 listen=vec3(l*cos(v),l*sin(v),.29*sin(v*2.+theta)+.18*weave);
    listen.xz*=rot(.55*sin(theta+.23*t)+.33);
    listen.yz*=rot(.48*sin(theta*1.3+t*.22)+.18);
    listen.xy*=rot(.21*t+.19*cu);
    // The indexed passages flow towards a common focus, then scatter back out.
    float w=a-t*.57;
    float ray=.21+.49*abs(sin(2.*w+theta+sin(t*.6)))*(.75+.18*cos(13.*a+theta*3.+t));
    ray+=.13*sin(5.*w+theta*3.+t*.25)+.09*cu;
    float d=theta+w+.28*sin(3.*w+theta);
    vec3 query=vec3(ray*cos(d),ray*sin(d),.41*sin(w*3.+theta));
    query.zy*=rot(.68*sin(theta+time*.32));
    query.xy*=rot(-t*.48);
    query*=1.+.08*flux;
    // Real output energy lifts the same set of curves into a folded flower.
    float z=a+t*.152;
    float wave=sin(z*2.5+.51*t+.28*sin(theta)+.23*cu);
    float petal=.16+.55*pow(wave*wave+.002,.61)+.072*cos(theta+z*3.)+.1*cos(theta*2.+z);
    petal+=attack*(.14+lip*.65)+.026*weave;
    vec3 reply=vec3(petal*cos(z),petal*sin(z),.36*cos(z*3.-theta+.48*t)+.11*cu);
    reply.xz*=rot(.23+.29*sin(.4*t));
    reply.yz*=rot(.33*sin(t*.57)+.22);
    reply.xy*=rot(-.14*t);
    float norm=max(1.,sense+thought+speech);
    vec3 loc=(rest*max(0.,1.-sense-thought-speech)+listen*sense+query*thought+reply*speech)/norm;
    // Subtle variation at the scale of a single filament, no per-frame noise.
    loc+=.0105*vec3(sin(a*8.+64.*r),cos(a*5.+31.*r),sin(a*6.+8.*r2));
    loc.xy*=rot(drag.x*.75);loc.yz*=rot(drag.y);
    float arc=sin(a*2.+theta*2.-time*.76);
    float speed=.091+t*.09+f*.27;
    float head=fract(u-speed);
    float lead=bell((head-.5)*8.);
    float depth=clamp(.64+loc.z*.88,.08,1.);
    float per=3.8/(4.-loc.z);
    float reveal=smoothstep(.0,.83,frame-.18*r);
    loc.xy=mix(vec2(0.,sin(a)*.33),loc.xy,reveal);
    float impact=pulse*(.14+.21*r);
    vec2 pos=loc.xy*(1.+impact+.009*attack)*per;
    pos.y+=.014*sin(t+theta);
    gl_Position=vec4(pos*aspect*scale,0.,1.);
    vec3 ice=mix(vec3(.145,.46,1.),vec3(.83,.93,1.),smoothstep(-.97,.9,arc+.42*lead));
    ice=mix(ice,vec3(.59,.42,1.),.75*pow(.5+.5*sin(theta+v*.6-t*.44),4.));
    float energy=(.026+.102*depth+.061*lead)*(.43+.57*r)*(.29+.71*pow(abs(cos(tr*.61+a*.57)),.74));
    energy*=mix(1.,.39,thought)*mix(1.,.81,speech)*(.77+.31*attack+.54*pulse);
    energy*=.38+.62*pow(abs(sin(a*1.5+theta)),.34);
    if(dotPass){
      float seed=hash(n+float(gl_VertexID)*4.);
      float flow=thought*.85+gather*.38;
      float point=(.13+flow*.54+.36*lead+attack*.12)*(.27+.73*seed)*depth;
      energy=point*(mode>1.5?.19:1.15);
      gl_PointSize=px*(mode>1.5?(4.+8.*depth):(.59+1.21*seed+1.0*flow*seed));
      ice=mix(ice,vec3(.95,.99,1.),seed*.64);
    }else {
      gl_PointSize=1.;
      energy*=clamp(px,1.,1.72)*mix(2.55,1.48,ink);
    }
    vec3 stroke=mix(ice,vec3(.86,.83,.79)+vec3(.07,.03,.0)*arc,ink);
    light=vec4(stroke*energy*reveal,1.);
 }`);
 add(gl.FRAGMENT_SHADER,`#version 300 es
 precision highp float;
 uniform float mode;in vec4 light;out vec4 frag;
 void main(){
    float alpha=1.;
    if(mode>.5){vec2 r=gl_PointCoord-.5;alpha=exp(-dot(r,r)*(mode>1.5?15.:6.));}
    frag=vec4(light.rgb*alpha,1.);
 }`);
 gl.linkProgram(program);
 if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
 gl.useProgram(program);
 gl.enable(gl.BLEND);
 const cache=new Map(),id=s=>{if(!cache.has(s))cache.set(s,gl.getUniformLocation(program,s));return cache.get(s)};
 const num=(s,v)=>gl.uniform1f(id(s),v);
 let state='idle',volume=0,amp=0,impact=0,read=0,seed=0,theme=0,vis=true,show=true;
 let seconds=0,then=0,begin=0,dx=0,dy=0,raf=0,attack=0,tx=0,ty=0;
 const band=[0,0,0,0],spectrum=[0,0,0,0],pose=[0,0,0];
 const reducedMotion=matchMedia('(prefers-reduced-motion:reduce)').matches;
 function draw(ts){
  raf=0;if(!vis||!show||document.hidden)return;
  raf=requestAnimationFrame(draw);
  const idle=state==='idle'&&impact<.02&&!read;
  if(ts-then<1000/(reducedMotion?15:idle?30:60)-1)return;
  let dt=Math.min(.064,(ts-then)/1000);then=ts;
  const w=canvas.clientWidth,h=canvas.clientHeight,px=Math.min(devicePixelRatio,2,2048/Math.max(1,w));
  if(w<2||h<2)return;
  if(canvas.width!==Math.round(w*px)||canvas.height!==Math.round(h*px)){
    canvas.width=Math.round(w*px);canvas.height=Math.round(h*px);gl.viewport(0,0,canvas.width,canvas.height)
  }
  let speed=state==='thinking'?1.54:state==='listening'?1.18:state==='speaking'?.92:.58;
  seconds+=dt*speed*(reducedMotion?.35:1)*(1+.58*amp);
  if(!begin)begin=ts;
  let mix=1-Math.exp(-dt*4.1);
  ['listening','thinking','speaking'].forEach((s,i)=>pose[i]+=(Number(state===s)-pose[i])*mix);
  amp+=(volume-amp)*(1-Math.exp(-dt*(volume>amp?24:7)));
  volume*=Math.exp(-dt*4);
  attack+=((state==='idle'?.055:amp)-attack)*(1-Math.exp(-dt*15));
  impact*=Math.exp(-dt*2.31);read*=Math.exp(-dt*.96);if(read<.002)read=0;
  for(let i=0;i<4;i++){band[i]+=(spectrum[i]-band[i])*mix;spectrum[i]*=.94}
  dx+=(tx-dx)*mix;dy+=(ty-dy)*mix;
  const paper=theme===1;
  gl.clearColor(...(paper?[.972,.972,.959,1]:[.012,.015,.023,1]));gl.clear(gl.COLOR_BUFFER_BIT);
  gl.blendEquation(paper?gl.FUNC_REVERSE_SUBTRACT:gl.FUNC_ADD);gl.blendFunc(gl.ONE,gl.ONE);
  const radius=Math.min(h*.835,w*.78);
  gl.uniform2f(id('aspect'),radius/w,radius/h);
  gl.uniform2f(id('drag'),dx,dy);
  gl.uniform4f(id('bands'),...band);
  num('time',seconds);num('ink',Number(paper));num('attack',attack);
  num('frame',reducedMotion?2:(ts-begin)/1300);num('pulse',impact);
  num('sense',pose[0]);num('thought',pose[1]);num('speech',pose[2]);
  num('gather',read);num('flux',seed);num('px',px);
  num('scale',1.03+.073*pose[0]+.095*pose[1]);
  num('mode',0);gl.drawArraysInstanced(gl.LINE_STRIP,0,321,268);
  let n=Math.ceil(2+17*pose[1]+10*read+3*pose[0]);
  num('mode',1);gl.drawArraysInstanced(gl.POINTS,0,n,268);
  num('mode',2);gl.drawArraysInstanced(gl.POINTS,0,n,268)
 }
 function wake(){if(!raf&&show&&vis&&!document.hidden)raf=requestAnimationFrame(draw)}
 document.addEventListener('visibilitychange',wake);
 wake();
 return {
   phase(v){if(v!==state){volume=0;state=v;wake()}},
   energy(v,f){volume=Math.max(volume,Math.min(1,v));if(f)f.forEach((v,i)=>spectrum[i]=v)},
   trigger(){impact=1;begin=0;wake()},
   search(n){read=1;seed=Math.min(1,n/6);wake()},
   theme(k){theme=k;show=k!==2;wake()},
   visible(on){vis=on;wake()},
   drag(x,y){tx+=x*.006;ty+=y*.006;wake()}
 }
}
