/* 01 · The tidal meridian
   A seeded waterfront, seen first as a survey of light and then at street level.
   Coordinates are in scene metres. Instances never access the network. */
(() => {
  'use strict';
  const tau = Math.PI * 2;
  const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
  const mix = (a,b,t) => a+(b-a)*t;
  const smooth = (a,b,x) => {
    const t=clamp((x-a)/(b-a),0,1);
    return t*t*(3-2*t);
  };
  function randomSource(seed) {
    return () => {
      let h = seed = (seed+0x6d2b79f5)|0;
      h=Math.imul(h^(h>>>15),h|1);
      h^=h+Math.imul(h^(h>>>7),h|61);
      return ((h^(h>>>14))>>>0)/4294967296;
    };
  }

  const shared = `
    precision highp float;
    precision highp int;
    uniform vec3 eye,front,rightAxis,upAxis;
    uniform vec2 span,res;
    uniform float clockS,mirror,arrival,audio,density,seed01;
    uniform int district;
    vec4 project(vec3 v){
      v.y*=mirror;
      vec3 d=v-eye;
      float w=dot(d,front);
      return vec4(vec2(dot(d,rightAxis),dot(d,upAxis))/span,1.0001125*w-.18001,w);
    }
    float hash21(vec2 p){
      vec3 q=fract(p.xyx*vec3(.1031,.1030,.0973));
      q+=dot(q,q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    float noise(vec2 p){
      vec2 a=floor(p), b=fract(p);
      b=b*b*(3.-2.*b);
      return mix(mix(hash21(a),hash21(a+vec2(1,0)),b.x),
                 mix(hash21(a+vec2(0,1)),hash21(a+vec2(1,1)),b.x),b.y);
    }
    float fbm(vec2 p){
      mat2 m=mat2(1.61,-1.23,1.23,1.61);
      float n=0.;
      float amp=.54;
      for(int i=0;i<4;i++){
        n+=noise(p)*amp; p=m*p+1.37; amp*=.49;
      }
      return n;
    }
    vec3 accent(){
      return district==1 ? vec3(.52,.91,1.) : (district==2?vec3(.69,.55,1.):vec3(.32,.7,1.));
    }
    vec3 sun(){
      return normalize(vec3(.29+.12*sin(seed01*6.28),district==1?.31:.235,-1.));
    }
    vec3 air(vec3 d){
      vec3 c=district==1?vec3(.46,.64,.78):(district==2 ? vec3(.45,.38,.70):vec3(.135,.245,.43));
      c+=vec3(.22,.14,.14)*pow(max(dot(d,sun()),0.),7.);
      return c*mix(.18,1.,smoothstep(.04,.80,arrival));
    }
    vec3 fog(vec3 col,vec3 pos){
      vec3 q=pos-eye;
      float d=length(q);
      float falloff=district==1?.005:district==2?.004:.0038;
      float visible=exp(-max(0.,d-13.)*falloff);
      return mix(air(normalize(q)),col,visible);
    }
  `;
  const skyVS = `
    out vec2 screen;
    void main(){
      screen=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.;
      gl_Position=vec4(screen,1.,1.);
    }`;
  const skyFS = `
    in vec2 screen;
    out vec4 pixel;
    void main(){
      vec3 d=normalize(front+screen.x*span.x*rightAxis+screen.y*span.y*upAxis);
      d.y*=mirror;
      vec3 s=sun();
      float dl=length(s-d);
      vec3 dark=district==1?vec3(.033,.085,.17):vec3(.011,.018,.067);
      vec3 col=mix(air(d),dark,1.-exp(-max(0.,d.y)*4.9));
      vec2 sky=d.xz/max(d.y+.12,.05);
      float veil=fbm(sky*vec2(.75,2.6)+vec2(.003*clockS,seed01*29.));
      col+=vec3(.19,.16,.35)*smoothstep(.44,.96,veil)*smoothstep(0.,.25,d.y);
      float streak=fbm(vec2(sky.x*1.9+clockS*.012,sky.y*.73)+seed01*13.);
      float curtain=exp(-12.*abs(d.y-.08-.34*streak))*smoothstep(.36,.72,veil);
      col+=curtain*mix(vec3(.12,.69,.65),vec3(.41,.25,.75),veil)*(district==1?.79:.34);
      vec2 stars=(d.xy/(1.+abs(d.z)))*490.+seed01*130.;
      float rnd=hash21(floor(stars));
      float sharp=length(fract(stars)-.5);
      float dust=smoothstep(.989,1.,rnd)*exp(-sharp*sharp*31.);
      col+=vec3(.82,.89,1.)*dust*(.78+.22*sin(clockS*1.5+rnd*841.))*smoothstep(.0,.3,d.y);
      float radius=district==2?.112:district==1?.038:.026;
      vec3 moon=vec3(.78,.87,1.);
      col+=moon*(.20*exp(-dl*7.)+.45*exp(-dl*23.));
      float rim=1.-smoothstep(radius-.0012,radius+.0012,dl);
      if(district==2){
        vec3 plane=normalize(vec3(.21,1.,.2));
        vec3 diff=d-s;
        float q=length(diff+plane*dot(diff,plane)*3.4);
        float band=smoothstep(.135,.141,q)*(1.-smoothstep(.182,.19,q));
        col+=vec3(.66,.8,1.)*(.46+.18*sin(950.*q))*band;
        moon*=.62+.28*sin(83.*d.y+noise(d.xy*9.)*6.)+.12*sin(488.*d.y);
      }
      col=mix(col,moon,rim);
      col*=mix(.29,1.,smoothstep(.01,.75,arrival));
      col*=1.-.083*dot(screen,screen);
      pixel=vec4(col,1.);
    }`;
  const sceneVS=`
    layout(location=0)in vec3 xyz;
    layout(location=1)in vec3 face;
    layout(location=2)in vec2 coord;
    layout(location=3)in vec2 dims;
    layout(location=4)in vec2 properties;
    out vec3 pos,nor;
    out vec2 uv,sizeM;
    flat out float salt;
    flat out int matId;
    void main(){
      pos=xyz; nor=face; uv=coord; sizeM=dims;
      matId=int(properties.x+.5); salt=properties.y;
      if(matId!=4 && matId!=5 && matId!=8){
        float rise=smoothstep(.0,.52,arrival+salt*.135);
        pos.y*=.16+.84*rise;
      }
      gl_Position=project(pos);
    }`;
  const sceneFS=`
    in vec3 pos,nor;
    in vec2 uv,sizeM;
    flat in float salt;
    flat in int matId;
    uniform sampler2D reflection;
    out vec4 pixel;
    float gridEdge(vec2 st, float thick){
      vec2 w=max(fwidth(st),vec2(.00001));
      vec2 v=abs(fract(st-.5)-.5)/w;
      return 1.-smoothstep(.0,thick,min(v.x,v.y));
    }
    vec3 sea(vec3 d){
      vec2 st=pos.xz;
      vec2 onScreen=gl_FragCoord.xy/res;
      float horizon=1.-abs(d.y);
      float slope=fbm(st*vec2(.38,2.65)+vec2(clockS*.21,-clockS*.57))-.52;
      float ripple=sin(st.y*12.+sin(st.x*1.33-clockS)*1.5+clockS*2.2)*.21+slope;
      vec2 jitter=vec2(slope*.027,ripple*(.022+.066*horizon));
      vec2 offset=clamp(onScreen+jitter,.003,.997);
      vec3 mirrored=texture(reflection,offset).rgb;
      mirrored+=.58*texture(reflection,clamp(offset+jitter*.45,.003,.997)).rgb;
      mirrored+=.42*texture(reflection,clamp(offset-jitter*.6,.003,.997)).rgb;
      vec3 blue=vec3(.018,.047,.094)+accent()*.08*slope;
      vec3 result=blue+mirrored*(.14+.265*horizon);
      vec3 sw=reflect(d,normalize(vec3(.022*slope,1.,ripple*.28)));
      result+=pow(max(dot(sw,sun()),.0),180.)*vec3(.65,.86,1.);
      if(district==2){
        float mist=fbm(st*.028+vec2(clockS*.009,.0));
        result=mix(result,vec3(.32,.35,.61)+.25*mist,.27+.56*mist);
      }
      return result;
    }
    void main(){
      vec3 d=normalize(pos-eye);
      vec3 viewNormal=normalize(nor);
      float dist=length(pos-eye);
      float glow=max(0.,dot(viewNormal,normalize(vec3(.56,.76,-.48))));
      float edge=gridEdge(uv/max(sizeM,vec2(.01)),1.34);
      float digit=gridEdge(uv*vec2(.5,.45),.85);
      float scan=1.-smoothstep(.0,7.,abs(pos.z-302.+arrival*906.));
      float phase=smoothstep(.23,.72,arrival-.00012*dist+salt*.076);
      vec3 c;
      if(matId==8){
        vec3 wet=sea(d);
        float mesh=gridEdge(pos.xz*.125,1.);
        wet=mix(vec3(.007,.021,.046)+accent()*.27*mesh,wet,phase);
        // The two threads trace the actual outbound and return legs of track().
        float u=clamp(pos.z/208.,-1.,1.);
        float side=sqrt(max(0.,1.-u*u));
        float lane=abs(abs(pos.x)-(7.8*side+1.22*side*(4.*u*u-1.)));
        float trail=exp(-lane*.61)+1.4*exp(-lane*2.8);
        float lead=1.-smoothstep(.0,43.,abs(pos.z-170.+arrival*472.));
        wet+=accent()*trail*(.18+lead)*(1.-smoothstep(.56,.91,arrival))*(1.-smoothstep(205.,209.,abs(pos.z)));
        pixel=vec4(fog(wet,pos),1.);
        return;
      }
      if(matId==4){
        vec3 n=normalize(cross(dFdx(pos),dFdy(pos)));
        if(n.y<0.)n=-n;
        float rock=fbm(pos.xz*.069+pos.y*.04);
        float cliff=max(.0,dot(n,normalize(vec3(.67,.32,-.41))));
        float snow=smoothstep(.42,.79,n.y*.84+pos.y*.003+rock*.37-.28);
        vec3 stone=vec3(.024,.059,.105)+vec3(.09,.096,.155)*(cliff+rock*.27);
        c=mix(stone,vec3(.35,.54,.73)+cliff*.44+rock*.12,snow*(district==1?1.:.26));
        c=mix(c,air(d),.09);
        float haze=1.-exp(-max(0.,dist-160.)*.00145);
        c=mix(c,air(d),haze*.86);
        c=mix(c*.09+gridEdge(pos.xz*.04,.75)*.085*accent(),c,phase);
        pixel=vec4(c,1.);
        return;
      }
      if(matId==5){
        vec2 f=abs(mod(pos.xz+8.,16.)-8.);
        float road=1.-smoothstep(1.55,2.2,min(f.x,f.y));
        float curb=1.-smoothstep(.0,.17,abs(min(f.x,f.y)-1.87));
        c=mix(vec3(.035,.049,.075),vec3(.066,.096,.142),road);
        c+=accent()*curb*.56;
        if(district==1)c+=vec3(.18,.22,.28)*(1.-road);
        edge=gridEdge(pos.xz*.0625,.92);
      }else if(matId==2||matId==3||matId==6){
        if(matId==2)c=accent()*(1.35+.32*audio);
        else if(matId==3)c=vec3(1.,.74,.49);
        else c=vec3(.36,.48,.73);
      }else{
        vec3 glass=mix(vec3(.032,.048,.082),vec3(.067,.096,.148),salt);
        c=glass*(.73+.36*glow+.33*abs(viewNormal.x));
        vec3 reflected=reflect(d,viewNormal);
        c+=vec3(.11,.17,.25)*pow(max(dot(reflected,sun()),0.),12.);
        if(viewNormal.y>.8){
          c+=vec3(.043,.057,.081);
          if(district==1)c+=vec3(.32,.43,.53);
          if(salt>.47)c+=vec3(.44,.67,.93)*edge*.39;
        }else if(matId==0){
          vec2 cell=uv*vec2(1.+floor(salt*3.)*.24,.47);
          vec2 local=fract(cell);
          vec2 a=fwidth(cell);
          vec2 room=smoothstep(vec2(.08,.19)-a,vec2(.12,.24)+a,local)
                    *(1.-smoothstep(vec2(.84,.72)-a,vec2(.90,.80)+a,local));
          vec2 cellId=floor(cell);
          float id=hash21(cellId+floor(salt*645.));
          float row=hash21(vec2(floor(cell.y),salt));
          float occupancy=step(.58+row*.24,id);
          vec3 tint=mix(vec3(.33,.55,.89),vec3(.80,.92,1.),id);
          if(hash21(cellId.yx+salt*77.)>(district==1?.43:.82))tint=vec3(1.,.72,.42);
          float light=room.x*room.y;
          float farLod=smoothstep(.6,1.55,max(a.x,a.y));
          light=mix(light*occupancy,.112,farLod);
          c+=tint*light*(.57+.48*salt);
          c+=vec3(.044,.057,.084)*step(.94,fract(cell.y));
          float strip=step(.93,row)*smoothstep(.83,.9,local.y);
          c+=strip*accent()*.46;
          c+=accent()*edge*(.23+.34*salt);
          if(salt>.91)c+=accent()*(1.-smoothstep(.0,.22,abs(uv.x-.65)))*.97;
        }else{
          c+=accent()*edge*.11;
        }
      }
      if(phase<.998){
        float grain=hash21(floor(uv*4.)+salt);
        float strand=max(edge,digit*.31);
        float wire=max(strand,step(.967,grain)*.68);
        if(phase<.86 && wire<.1 && hash21(floor(gl_FragCoord.xy))>phase)discard;
        vec3 wireColor=mix(accent(),vec3(.86,.96,1.),grain);
        c=mix(wireColor*(wire*.81+.026),c,phase);
        c+=accent()*scan*(wire+.1);
      }
      pixel=vec4(fog(c,pos),1.);
    }`;

  const motesVS=`
    uniform vec4 launch;
    layout(location=0) in vec3 home;
    layout(location=1) in vec3 detail;
    out vec3 tint;
    out float weight;
    void main(){
      vec3 p=home;
      float type=detail.x;
      float rnd=detail.y;
      float radius=detail.z;
      float scale=1.;
      tint=accent();
      if(type<.5){
        tint=mix(accent(),vec3(.97,.99,1.),rnd);
        scale=.73+.19*sin(rnd*97.+clockS*1.8);
      }else if(type<1.5){
        tint=vec3(1.,.63,.31);
      }else if(type<2.5){
        float side=sign(home.x);
        p.z=mod(home.z+side*clockS*(6.+rnd*4.),752.)-376.;
        tint=side<0.?vec3(.55,.83,1.):vec3(1.,.58,.3);
      }else if(type<3.5){
        p.z=mod(home.z+clockS*(4.+rnd),520.)-260.;
        p.x+=2.*sin(.031*p.z+rnd*20.);
        tint=mix(vec3(1.,.83,.57),accent(),rnd);
      }else if(type<4.5){
        vec3 offset=vec3(52.,32.,52.);
        float rate=district==1?2.1:.57;
        vec3 flow=vec3(.9*sin(.6*clockS+81.*rnd),-clockS*rate,clockS*.48);
        p=eye+mod(home+flow-eye+offset,offset*2.)-offset;
        scale=1.-smoothstep(22.,52.,length(p-eye));
        tint=district==1?vec3(.86,.94,1.):mix(vec3(.49,.32,1.),vec3(.66,.94,1.),rnd);
      }else if(type<5.5){
        float a=rnd*6.283185+clockS*.36;
        p=home+vec3(cos(a),sin(a),.03)*radius;
        radius=1.25;
        scale=(.35+.65*pow(max(0.,cos(9.*a-clockS*8.)),3.))*(1.+audio*.29);
      }else if(type>6.5){
        // The same ballistics are projected into the water pass. Each successive
        // shell is smaller and has a different ignition time and hue.
        float roundId=floor(type-7.);
        float tick=clockS-launch.w-roundId*.58;
        float delay=1.14+.10*roundId;
        float age=tick-delay;
        if(tick<0. || age>2.32 || launch.w<-.5){
          gl_Position=vec4(3.,3.,3.,1.);gl_PointSize=1.;weight=0.;return;
        }
        float side=roundId==0.?0.:(roundId==1.?-1.:1.);
        vec3 origin=launch.xyz+vec3(side*7.,0.,side*7.);
        vec3 drift=vec3(side*2.8,0.,-1.);
        float height=30.+(2.-roundId)*5.;
        float v=(height+4.9*delay*delay)/delay;
        if(age<0.){
          float trail=max(0.,tick-.23*rnd);
          p=origin+drift*trail+vec3(home.x*.13,v*trail-4.9*trail*trail,home.z*.13);
          scale=(1.-rnd)*.029;
          radius=.48;
          tint=vec3(.83,.92,1.);
        }else{
          float t=max(0.,age-.13*radius);
          float speed=(10.+9.*rnd)*(1.-.14*roundId);
          p=origin+vec3(0.,height,0.)+drift*delay
              + home*speed*(1.-exp(-1.18*t))/1.18 + vec3(.84*t,-4.9*t*t,-.25*t);
          scale=(1.-smoothstep(.61+floor(rnd*5.)*.09,1.56+.72*rnd,t))*(1.-.75*radius)*smoothstep(0.,.13,t);
          tint=mix(roundId==1.?vec3(.70,.50,1.):vec3(.36,.71,1.),vec3(.98,.98,1.),rnd*rnd);
          radius=.42+.25*rnd;
        }
      }else{
        p.z=mod(home.z-clockS*(21.+rnd*6.),660.)-330.;
        p.x+=11.*sin(p.z*.021+rnd);
        p.y+=5.*cos(p.z*.03);
        tint=mix(vec3(.61,.79,1.),vec3(.81,.63,1.),rnd);
      }
      float dist=length(p-eye);
      gl_Position=project(p);
      gl_PointSize=clamp(radius*640./max(3.,dist),1.,type==4.?9.:31.)*density;
      weight=scale*exp(-dist*.0048)*smoothstep(.08,.71,arrival)*smoothstep(.45,2.3,dist);
    }`;
  const motesFS=`
    in vec3 tint;
    in float weight;
    out vec4 pixel;
    void main(){
      vec2 r=gl_PointCoord*2.-1.;
      float t=dot(r,r);
      float intensity=exp(-6.*t)*.63+exp(-42.*t)*1.18+.11*exp(-2.*t);
      pixel=vec4(weight*tint*intensity,0.);
    }`;

  function generate(seed,kind) {
    const random=randomSource(seed);
    const solid=[],sparks=[],obstacles=[];
    const alpine=kind==='snow', sky=kind==='sky';
    const base=sky?5.8:1.14;
    const lamp=(x,y,z,type,radius,r=random())=>sparks.push(x,y,z,type,r,radius);
    function vertex(p,n,uv,size,material,id){
      solid.push(p[0],p[1],p[2],n[0],n[1],n[2],uv[0],uv[1],size[0],size[1],material,id);
    }
    function face(a,b,c,d,n,w,h,m,id){
      const size=[w,h],u=[0,0],v=[w,0],s=[w,h],q=[0,h];
      vertex(a,n,u,size,m,id); vertex(b,n,v,size,m,id); vertex(c,n,s,size,m,id);
      vertex(a,n,u,size,m,id); vertex(c,n,s,size,m,id); vertex(d,n,q,size,m,id);
    }
    function box(x,y,z,w,h,d,m,id=random()){
      const l=x-w*.5,r=x+w*.5,f=z+d*.5,b=z-d*.5,t=y+h;
      const lf=[l,y,f],rf=[r,y,f],lb=[l,y,b],rb=[r,y,b];
      const a=[l,t,f],e=[r,t,f],g=[l,t,b],j=[r,t,b];
      face(lf,rf,e,a,[0,0,1],w,h,m,id);
      face(rb,lb,g,j,[0,0,-1],w,h,m,id);
      face(lb,lf,a,g,[-1,0,0],d,h,m,id);
      face(rf,rb,j,e,[1,0,0],d,h,m,id);
      face(a,e,j,g,[0,1,0],w,d,m,id);
      if(y>base+.12) face(lf,lb,rb,rf,[0,-1,0],d,w,m,id);
    }
    // Transverse metal strips, suspension cables and inclined roofs.
    function strip(p,q,width,depth,m){
      const dx=q[0]-p[0],dy=q[1]-p[1],len=Math.hypot(dx,dy);
      if(len<.00001)return;
      const u=dy/len*width*.5,v=-dx/len*width*.5;
      const pt=(r,s,t)=>[r[0]+s*u,r[1]+s*v,r[2]+depth*.5*t];
      const i=random();
      face(pt(p,1,1),pt(q,1,1),pt(q,-1,1),pt(p,-1,1),[0,0,1],len,width,m,i);
      face(pt(p,1,-1),pt(q,1,-1),pt(q,-1,-1),pt(p,-1,-1),[0,0,-1],len,width,m,i);
      for(const sign of [-1,1]){
        face(pt(p,sign,1),pt(q,sign,1),pt(q,sign,-1),pt(p,sign,-1),
          [sign*dy/len,-sign*dx/len,0],len,depth,m,i);
      }
    }
    function tower(x,z,w,d,h,id){
      const steps=1+(h>24?1:0)+(h>50?1:0);
      let bottom=base;
      if(sky){
        const lift=.65+random()*5;
        box(x,base-.2,z,w+.7,lift,d+.7,1,id);
        box(x,base+lift-.2,z,w+.7,.17,d+.7,2,id);
        bottom+=lift;
      }
      for(let s=0;s<steps;s++){
        const next=bottom+(s===0 && steps>1?h*.63:(steps===1?h:h*.37/(steps-1)));
        const shrink=1-s*.205;
        box(x,bottom,z,w*shrink,next-bottom,d*shrink,0,id);
        if((s>0||id>.76)&&h>11)
          box(x,next-.24,z,w*shrink+.06,.19,d*shrink+.06,id>.83?3:2,id);
        bottom=next;
      }
      if(alpine && h<18){
        for(const side of [-1,1]){
          strip([x+side*w*.54,bottom-.18,z],[x,bottom+w*.33,z],.28,d+.63,6);
          if(id>.5)box(x+side*w*.25,bottom+.16,z,.58,w*.22,.58,1,id);
        }
        bottom+=w*.33;
      }else if(h>20){
        box(x,bottom,z,w*.39,1.3,d*.37,1,id);
        const tip=1.4+id*h*.125;
        box(x,bottom+1.3,z,.23,tip,.23,6,id);
        if(id>.35)box(x,bottom+1.3+tip*.66,z,.15,tip*.34,.15,2,id);
        lamp(x,bottom+tip+1.31,z,0,1.46,id);
        bottom+=tip+1.3;
      }
      obstacles.push([x,z,w*.5+1.2,d*.5+1.2,bottom+1.2]);
    }
    // Concentric ridges: independently generated facets, continuous at the seam.
    const peaks=240;
    const mountain=[];
    const angleOffset=random()*tau;
    for(let j=0;j<=12;j++){
      const band=[];
      for(let i=0;i<peaks;i++){
        const a=i*tau/peaks;
        const ridge=Math.sin(a*6+angleOffset)*.16+Math.sin(a*13-angleOffset)*.12
                  +Math.abs(Math.cos(a*19+angleOffset))*.27+Math.sin(a*47)*.07;
        const dist=350+j*52+random()*27;
        const mass=Math.exp(-Math.pow((j-7+Math.sin(5*a)*1.8)*.34,2));
        const height=Math.max(-4,(alpine?210:sky?123:98)*mass*(.73+ridge+random()*.13)-7);
        band.push([Math.cos(a)*dist,height,Math.sin(a)*dist*1.12]);
      }
      if(j){
        const back=mountain[j-1];
        for(let i=0;i<peaks;i++){
          const k=(i+1)%peaks;
          face(back[i],back[k],band[k],band[i],[0,1,0],24,45,4,.5);
        }
      }
      mountain.push(band);
    }
    for(const side of [-1,1]){
      // The promenade, a ribbon of moving trains and small lamps along the quay.
      box(side*118,sky?2.8:0,0,188,base-(sky?2.8:0),768,5);
      box(side*24.45,.2,0,.78,base-.05,768,1);
      box(side*24.0,base-.29,0,.18,.1,768,2);
      for(const x of [27,31]){
        box(side*x,base,0,.12,.08,768,6);
        box(side*x,base+.11,0,.058,.04,768,2);
      }
      for(let z=-375;z<376;z+=8){
        const x=side*25.6;
        box(x,base,z,.089,2.5,.089,1);
        box(x,base+2.43,z,.25,.15,.25,3);
        lamp(x,base+2.61,z,1,.91);
        if(z%3===0)lamp(side*24,base-.08,z,0,.77);
      }
      for(let i=0;i<49;i++){
        const z=random()*752;
        const salt=random();
        for(let j=0;j<4;j++)lamp(side*29,base+.66,z+j*.59,2,1.08,salt);
      }
      for(let i=0;i<12;i++){
        const salt=random(),z=random()*520,x=side*(5+random()*14);
        for(let j=0;j<7;j++)lamp(x,.55,z+j*.42,3,1.06-j*.08,salt);
      }
      for(let k=-23;k<=23;k++)for(let j=0;j<11;j++){
        const x=side*(40+j*16+(random()-.5)*1.2);
        const z=k*16+8+(random()-.5)*1.2;
        if(j===0&&Math.abs(z+8)<2)continue;
        const island=Math.exp(-Math.pow(Math.sin(z*.018+side*.66)*1.47,2));
        const central=Math.exp(-Math.abs(x-65*side)*.013);
        const variation=Math.pow(random(),1.86);
        const h=3.4+variation*(alpine?29:sky?84:68)*(.23+.86*island)*central+random()*5;
        if(random()<(alpine?.37:.135))continue;
        tower(x,z,6+random()*6,6+random()*6,h,random());
      }
      tower(side*40,-8,10.2,11,alpine?34:side>0?64:50,.973);
    }
    for(const z of [-192,-64,64,192]){
      const y=base+2.3;
      box(0,y-.63,z,54,.63,6,1);
      for(const s of [-1,1]){
        box(0,y,z+s*2.78,54,.18,.12,2);
        for(const t of [-1,1]){
          box(t*20.5,0,z+s*2.3,.78,19+base,.78,1);
          lamp(t*20.5,19+base+.04,z+s*2.3,0,1.3);
          for(let j=0;j<12;j++){
            strip([t*20.5,base+18-j*.73,z+s*2.44],[t*(.7+1.5*j),y,z+s*2.44],.057,.057,6);
          }
        }
        for(let j=-24;j<=24;j+=4)lamp(j,y+.25,z+s*2.8,0,.6);
      }
    }
    // Meridian gate over the central canal. The rings share the portal axis.
    const center=base+21.5;
    for(let k=0;k<3;k++){
      const radius=17.5+k*.60;
      const at=i=>[Math.sin(i*tau/144)*radius,center+Math.cos(i*tau/144)*radius,k*.45];
      for(let i=0;i<144;i++){
        if(k===1 && i%5===0)continue;
        strip(at(i),at(i+1),k===0?.39:.092,.53,k===0?6:2);
        if(k===2 && i%4===0)lamp(...at(i),0,1.08);
      }
      for(let i=0;i<190;i++)lamp(0,center,k*.45,5,radius+random()*.2);
    }
    for(let i=0;i<(alpine?2750:420);i++)lamp(random()*104,random()*64,random()*104,4,.08+random()*.33);
    for(let i=0;i<29;i++){
      const x=(random()-.5)*106,y=26+random()*58,z=random()*660,r=random();
      for(let j=0;j<14;j++)lamp(x,y,z+j*.44,6,1.38-j*.06,r);
    }
    // Paired trail points follow each particle on a Fibonacci sphere.
    for(let shell=0;shell<3;shell++)for(let i=0;i<460;i++){
      const y=1.-2.*(i+.5)/460, radius=Math.sqrt(1.-y*y);
      const angle=i*2.399963+shell*.85;
      const salt=random();
      for(let tail=0;tail<4;tail++)lamp(radius*Math.cos(angle),y,radius*Math.sin(angle),7+shell,tail/3,salt);
    }
    const count=solid.length/12;
    face([-1300,0,-1300],[-1300,0,1300],[1300,0,1300],[1300,0,-1300],[0,1,0],2600,2600,8,.5);
    return {solid:new Float32Array(solid),sparks:new Float32Array(sparks),count,obstacles};
  }

  window.create01City = function create01City(canvas){
    const gl=canvas.getContext('webgl2',{alpha:false,antialias:true,depth:true,powerPreference:'high-performance'});
    if(!gl)return null;
    const resources=[];
    function keep(object,release){
      if(!object)throw new Error('Unable to allocate a city renderer resource');
      resources.push(()=>gl[release](object));
      return object;
    }
    let dead=false;
    function destroy(){
      if(dead)return;
      dead=true;
      for(const release of resources.splice(0).reverse())release();
    }
    function program(vertex,fragment){
      const p=keep(gl.createProgram(),'deleteProgram');
      for(const [stage,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fragment]]){
        const s=gl.createShader(stage);
        if(!s)throw new Error('Missing shader');
        gl.shaderSource(s,'#version 300 es\n'+shared+source);
        gl.compileShader(s);
        if(!gl.getShaderParameter(s,gl.COMPILE_STATUS)){
          const reason=gl.getShaderInfoLog(s);
          gl.deleteShader(s);
          throw new Error(reason||'City shader failed');
        }
        gl.attachShader(p,s); gl.deleteShader(s);
      }
      gl.linkProgram(p);
      if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw new Error(gl.getProgramInfoLog(p)||'City program failed');
      const uniforms={};
      for(const name of ['eye','front','rightAxis','upAxis','span','res','clockS','mirror','arrival','audio','density','seed01','district','reflection','launch']){
        uniforms[name]=gl.getUniformLocation(p,name);
      }
      return {p,u:uniforms};
    }
    function geometry(layout){
      const vao=keep(gl.createVertexArray(),'deleteVertexArray');
      const buf=keep(gl.createBuffer(),'deleteBuffer');
      gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER,buf);
      let offset=0;
      const stride=layout.reduce((x,y)=>x+y,0)*4;
      for(let i=0;i<layout.length;i++){
        gl.enableVertexAttribArray(i);
        gl.vertexAttribPointer(i,layout[i],gl.FLOAT,false,stride,offset);
        offset+=layout[i]*4;
      }
      gl.bindVertexArray(null);
      return {vao,upload(data){gl.bindBuffer(gl.ARRAY_BUFFER,buf);gl.bufferData(gl.ARRAY_BUFFER,data,gl.STATIC_DRAW)}};
    }
    function texture(){
      const t=keep(gl.createTexture(),'deleteTexture');
      gl.bindTexture(gl.TEXTURE_2D,t);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MAG_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
      return t;
    }
    try{
      const sky=program(skyVS,skyFS),scene=program(sceneVS,sceneFS),motes=program(motesVS,motesFS);
      const buildings=geometry([3,3,2,2,2]),lights=geometry([3,3]);
      const target=keep(gl.createFramebuffer(),'deleteFramebuffer');
      const depth=keep(gl.createRenderbuffer(),'deleteRenderbuffer');
      gl.activeTexture(gl.TEXTURE0);
      const reflection=texture(),blank=texture();
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array([18,36,69,255]));
      let width=0,height=0,rw=0,rh=0,mirrorReady=false;
      function size(){
        const w=canvas.clientWidth,h=canvas.clientHeight;
        if(!w||!h)return false;
        const factor=Math.min(window.devicePixelRatio||1,1.6,2304/Math.max(w,h));
        const nextW=Math.max(2,Math.round(w*factor)),nextH=Math.max(2,Math.round(h*factor));
        if(width!==nextW||height!==nextH||canvas.width!==width||canvas.height!==height){
          canvas.width=width=nextW;canvas.height=height=nextH;
          rw=Math.max(1,width>>1);rh=Math.max(1,height>>1);
          gl.bindTexture(gl.TEXTURE_2D,reflection);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,rw,rh,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
          gl.bindRenderbuffer(gl.RENDERBUFFER,depth);
          gl.renderbufferStorage(gl.RENDERBUFFER,gl.DEPTH_COMPONENT16,rw,rh);
          gl.bindFramebuffer(gl.FRAMEBUFFER,target);
          gl.framebufferTexture2D(gl.FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,reflection,0);
          gl.framebufferRenderbuffer(gl.FRAMEBUFFER,gl.DEPTH_ATTACHMENT,gl.RENDERBUFFER,depth);
          mirrorReady=gl.checkFramebufferStatus(gl.FRAMEBUFFER)===gl.FRAMEBUFFER_COMPLETE;
          gl.bindFramebuffer(gl.FRAMEBUFFER,null);
        }
        return true;
      }

      let city=0,seed=0,surfaceCount=0,pointCount=0,sites=[];
      const launch=new Float32Array([0,0,0,-1]);
      let elapsed=0;
      function fireworks(){
        if(!arrived||dead)return false;
        const distance=80;
        launch.set([camera.x+Math.sin(camera.bearing)*distance,
          Math.max(2,camera.y-11),camera.z-Math.cos(camera.bearing)*distance,elapsed]);
        return true;
      }
      let guide=true,route=0,arrived=false,transition=0,tripStart=null;
      const camera={x:0,y:0,z:0,bearing:0,tilt:0};
      const keys=new Set();
      let impulse=0,turnX=0,turnY=0;
      const movement=new Set(['KeyW','KeyA','KeyS','KeyD','KeyQ','KeyE','ArrowUp','ArrowDown','ArrowLeft','ArrowRight']);
      function resetControls(){
        keys.clear();
        impulse=0;turnX=0;turnY=0;
      }
      function setWorld(value,kind){
        if(dead)return;
        const choice=kind==='snow'?1:kind==='sky'?2:0;
        const index=value>>>0;
        if(!surfaceCount||city!==choice||seed!==index){
          seed=index;
          city=choice;
          const map=generate(seed,kind);
          sites=map.obstacles;
          surfaceCount=map.count;
          pointCount=map.sparks.length/6;
          buildings.upload(map.solid);lights.upload(map.sparks);
        }
        launch[3]=-1;guide=true;arrived=false;transition=0;route=0;
        resetControls();
      }
      function track(s){
        const a=.99+s;
        const cc=Math.cos(a),ss=Math.sin(a);
        return {
          x:7.8*ss+1.22*Math.sin(3*a),
          y:17.6+18*Math.pow(cc,8)+2.9*Math.sin(3*a)+(city===2?3:0),
          z:208*cc,
          bearing:Math.atan2(.205*cc,ss)-.063*Math.sin(a*2.7),
          tilt:-.023-.21*Math.pow(cc,8)+.052*Math.sin(4.*a)
        };
      }
      function blendCamera(a,b,t){
        const angle=b.bearing-a.bearing;
        return {
          x:mix(a.x,b.x,t),y:mix(a.y,b.y,t),z:mix(a.z,b.z,t),
          bearing:a.bearing+Math.atan2(Math.sin(angle),Math.cos(angle))*t,
          tilt:mix(a.tilt,b.tilt,t)
        };
      }
      function auto(enabled){
        if(dead)return;
        resetControls();
        const next=Boolean(enabled);
        if(next&&!guide&&arrived){
          // Climb clear before rejoining the canal after free flight.
          let best=Infinity;
          for(let i=0;i<160;i++){
            const t=tau*i/160,loc=track(t);
            const score=Math.hypot(loc.x-camera.x,loc.z-camera.z)+21*(1-Math.cos(loc.bearing-camera.bearing));
            if(score<best){best=score;route=t}
          }
          tripStart={...camera};transition=1;
        }
        guide=next;
        if(!guide)transition=0;
      }
      function manual(){guide=false;transition=0}
      function move(dx,dy){
        if(!Number.isFinite(dx)||!Number.isFinite(dy)||(!dx&&!dy))return;
        manual();
        turnX+=dx*.0041;
        turnY-=dy*.0035;
      }
      function key(code,pressed){
        if(!pressed){keys.delete(code);return}
        if(movement.has(code))manual();
        if(movement.has(code)||code==='ShiftLeft'||code==='ShiftRight'||code==='Shift')keys.add(code);
      }
      function zoom(delta){
        if(!Number.isFinite(delta)||!delta)return;
        manual();impulse=clamp(impulse-delta*.058,-36,36);
      }
      const down=(a,b)=>Number(keys.has(a)||keys.has(b));
      function blocked(x,y,z){
        if(Math.abs(x)<29.)return false;
        for(const [cx,cz,w,d,top] of sites){
          if(y<top&&Math.abs(cx-x)<w&&Math.abs(cz-z)<d)return true;
        }
        return false;
      }
      function steer(dt,entry){
        // Taking control during the descent keeps the current pose.
        if(!guide&&!arrived)arrived=true;
        if(!arrived){
          const a=track(0),t=smooth(.04,1,entry);
          const side=(seed&1)?-1:1;
          camera.x=a.x+side*(89*Math.pow(1-t,2.18)+14*Math.sin(t*tau)*Math.pow(1-t,2.));
          camera.y=a.y+(city===1?198:179)*Math.pow(1-t,1.15);
          camera.z=a.z+176*(1-t);
          camera.bearing=mix(-.34*side,a.bearing,smooth(.07,.94,entry));
          camera.tilt=mix(-.78,a.tilt,smooth(.10,.98,entry));
          arrived=entry>=.9999;
          return;
        }
        if(guide){
          if(transition>0){
            transition=Math.max(0,transition-dt/3.6);
            const t=1-transition;
            const c=blendCamera(tripStart,track(route),smooth(.24,.79,t));
            const lift=113*smooth(0,.24,t)*(1-smooth(.79,1,t));
            c.y+=lift;
            c.tilt-=lift*.004;
            Object.assign(camera,c);
          }else{
            route+=dt*.037;
            Object.assign(camera,track(route));
          }
          return;
        }
        const filter=1-Math.exp(-dt*21);
        camera.bearing+=turnX*filter;
        camera.tilt=clamp(camera.tilt+turnY*filter,-1.435,1.38);
        turnX*=1-filter;turnY*=1-filter;
        const metres=dt*((down('ShiftLeft','ShiftRight')||keys.has('Shift'))?35:13.2);
        const scroll=impulse*(1-Math.exp(-dt*9));
        impulse-=scroll;
        const f=(down('KeyW','ArrowUp')-down('KeyS','ArrowDown'))*metres+scroll;
        const s=(down('KeyD','ArrowRight')-down('KeyA','ArrowLeft'))*metres;
        const y=(down('KeyE')-down('KeyQ'))*metres+f*Math.sin(camera.tilt);
        const sn=Math.sin(camera.bearing),cs=Math.cos(camera.bearing);
        const x=f*sn*Math.cos(camera.tilt)+s*cs,z=-f*cs*Math.cos(camera.tilt)+s*sn;
        const steps=Math.max(1,Math.ceil(Math.hypot(x,y,z)/.85));
        for(let i=0;i<steps;i++){
          const nx=clamp(camera.x+x/steps,-194,194),nz=clamp(camera.z+z/steps,-330,330);
          const ny=clamp(camera.y+y/steps,city===2?10.5:6.2,245);
          if(!blocked(nx,camera.y,camera.z))camera.x=nx;
          if(!blocked(camera.x,camera.y,nz))camera.z=nz;
          if(!blocked(camera.x,ny,camera.z))camera.y=ny;
        }
      }
      const eyePos=new Float32Array(3),fwd=new Float32Array(3),side=new Float32Array(3),up=new Float32Array(3);
      function draw({time=0,dt=1/60,arrival=1,energy=0}={}){
        if(dead||gl.isContextLost()||!size())return;
        if(!surfaceCount)setWorld(1,'harbor');
        elapsed=time;const entry=clamp(arrival,0,1);
        steer(clamp(dt,0,.09),entry);
        const sn=Math.sin(camera.bearing),cs=Math.cos(camera.bearing),sy=Math.sin(camera.tilt),cy=Math.cos(camera.tilt);
        eyePos.set([camera.x,camera.y,camera.z]);
        fwd.set([sn*cy,sy,-cs*cy]); side.set([cs,0,sn]); up.set([-sn*sy,cy,cs*sy]);
        const spanY=Math.tan((31+3*Math.sin(entry*Math.PI))*Math.PI/180);
        gl.disable(gl.CULL_FACE);
        gl.activeTexture(gl.TEXTURE0);
        function render(mirrored){
          const w=mirrored?rw:width,h=mirrored?rh:height;
          gl.bindFramebuffer(gl.FRAMEBUFFER,mirrored?target:null);
          gl.bindTexture(gl.TEXTURE_2D,!mirrored&&mirrorReady?reflection:blank);
          gl.viewport(0,0,w,h);
          function use({p,u}){
            gl.useProgram(p);
            gl.uniform3fv(u.eye,eyePos);gl.uniform3fv(u.front,fwd);
            gl.uniform3fv(u.rightAxis,side);gl.uniform3fv(u.upAxis,up);
            gl.uniform2f(u.span,spanY*width/height,spanY);
            gl.uniform2f(u.res,w,h);
            gl.uniform1f(u.density,w/canvas.clientWidth);
            gl.uniform1f(u.mirror,mirrored?-1:1);
            gl.uniform1f(u.clockS,time);
            gl.uniform1f(u.arrival,entry);
            gl.uniform1f(u.audio,clamp(energy,0,1));
            gl.uniform1f(u.seed01,(seed%65521)/65521);
            gl.uniform4fv(u.launch,launch);gl.uniform1i(u.district,city);gl.uniform1i(u.reflection,0);
          }
          gl.disable(gl.BLEND);
          gl.depthMask(true);gl.clearDepth(1);gl.clear(gl.DEPTH_BUFFER_BIT);
          gl.disable(gl.DEPTH_TEST);
          gl.bindVertexArray(null);
          use(sky);gl.drawArrays(gl.TRIANGLES,0,3);
          gl.enable(gl.DEPTH_TEST);gl.depthFunc(gl.LESS);
          gl.bindVertexArray(buildings.vao);
          use(scene);gl.drawArrays(gl.TRIANGLES,0,surfaceCount+(mirrored?0:6));
          gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE);gl.depthMask(false);
          gl.bindVertexArray(lights.vao);
          use(motes);gl.drawArrays(gl.POINTS,0,pointCount);
          gl.disable(gl.BLEND);gl.depthMask(true);gl.bindVertexArray(null);
        }
        if(mirrorReady)render(true);
        render(false);
        return camera;
      }
      return {setWorld,draw,move,key,zoom,auto,fireworks,destroy};
    }catch(error){
      destroy();
      console.warn('01 city unavailable',error.message);
      return null;
    }
  };
})();
