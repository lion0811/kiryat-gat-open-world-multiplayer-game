// Shared shaders: ground splatting and procedural facades (windows, shutters, stone, shopfronts, night lights).
import * as THREE from 'three';
export const U = { night: { value: 0 }, wet: { value: 0 }, time: { value: 0 }, sat: { value: null }, satBox: { value: new THREE.Vector4() }, gc: { value: null }, gn: { value: null } };
const NOISE = `
float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
`;
export async function loadGroundTextures(renderer) {
  const load = async (u, srgb) => { const im = await new THREE.ImageLoader().loadAsync(u); const n = im.height / 512, c = document.createElement('canvas'); c.width = 512; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
    const t = new THREE.DataArrayTexture(new Uint8Array(g.getImageData(0, 0, 512, im.height).data.buffer), 512, 512, n); t.format = THREE.RGBAFormat; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t; };
  [U.gc.value, U.gn.value] = await Promise.all([load('assets/ground_c.webp', true), load('assets/ground_n.webp', false)]);
  const s = await new THREE.TextureLoader().loadAsync('data/satellite.jpg'); s.colorSpace = THREE.SRGBColorSpace; s.anisotropy = 4; U.sat.value = s;
}
export function groundMaterial(far = false) {
  const m = new THREE.MeshStandardMaterial({ roughness: .95, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uGC: U.gc, uGN: U.gn, uSat: U.sat, uSB: U.satBox, uWet: U.wet });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float mat;varying float vM;varying vec3 vW;`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvM=${far ? '0.' : 'mat'};vW=(modelMatrix*vec4(position,1.)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nprecision highp sampler2DArray;uniform sampler2DArray uGC,uGN;uniform sampler2D uSat;uniform vec4 uSB;uniform float uWet;varying float vM;varying vec3 vW;${NOISE}\nvec3 gN;float gR;`)
      .replace('#include <map_fragment>', `
      int id=int(vM+.5); vec2 w=vW.xz; vec3 sat=texture2D(uSat,vec2((w.x-uSB.x)*uSB.z,1.-(w.y-uSB.y)*uSB.w)).rgb; sat=pow(sat,vec3(.92))*.95;
      float big=vn(w*.035)*.6+vn(w*.11)*.4, dist=length(vViewPosition); float ly=3.,sc=.25; vec3 tint=vec3(1); float satMix=0.;
      if(id==1){ly=0.;sc=.28;tint=vec3(.62,.63,.65)*(.86+.3*big);}
      else if(id==2){ly=1.;sc=.5;tint=mix(vec3(.98,.95,.9),vec3(1.02,.86,.78),step(.52,vn(w*.006)))*(.9+.2*big);}
      else if(id==3){ly=2.;sc=.3;tint=mix(vec3(.72,.74,.5),vec3(.98,.86,.58),smoothstep(.45,.75,vn(w*.045)))*(.72+.45*big);satMix=.15;}
      else if(id==4){ly=7.;sc=.4;tint=vec3(.78,1.,.72)*(mod(floor(w.x*.16),2.)*.12+.92);}
      else if(id==5){ly=6.;sc=.3;tint=mix(vec3(.24,.42,.6),vec3(.55,.2,.15),step(.5,hs(floor(w/70.))));}
      else if(id==13){ly=6.;sc=.3;tint=vec3(.18,.42,.33);}
      else if(id==6){ly=6.;sc=.3;tint=mix(vec3(.66,.28,.18),vec3(.2,.42,.58),smoothstep(.48,.5,vn(w*.16)));}
      else if(id==7){ly=0.;sc=.28;tint=vec3(.78)*(.86+.3*big);}
      else if(id==8){ly=4.;sc=.25;tint=vec3(.88,.86,.82)*(.85+.3*big);}
      else if(id==9){ly=3.;sc=.22;tint=vec3(1.05,.98,.88)*(.8+.4*big);satMix=.25;}
      else if(id==10){ly=6.;sc=.05;tint=vec3(.07,.16,.17);}
      else if(id==11){ly=5.;sc=.6;tint=vec3(.85,.8,.76);}
      else if(id==12){ly=1.;sc=.5;tint=vec3(1.,.93,.84);}
      else if(id==14){ly=5.;sc=.4;tint=vec3(1.,.95,.86);satMix=.2;}
      else if(id==15){float q=vn(w*.09)+.35*vn(w*.4)+.12*vn(w*2.3); if(q>.88){ly=2.;sc=.3;tint=vec3(.78,.78,.54)*(.75+.4*big);}else if(q>.5){ly=1.;sc=.5;tint=vec3(.95,.92,.86)*(.85+.3*big);}else{ly=4.;sc=.25;tint=vec3(.9,.87,.8)*(.85+.3*big);}}
      else {satMix=.8;ly=3.;sc=.18;}
      vec3 g1=texture(uGC,vec3(w*sc,ly)).rgb; vec3 g2=texture(uGC,vec3(w*sc*.23+.37,ly)).rgb; vec3 gc=mix(g1,g2,(ly==1.||ly==4.||ly==0.)?0.:clamp(dist/70.,.3,.75));
      vec3 col=gc*tint; if(satMix>0.){float l=dot(gc,vec3(.33))/.3; col=mix(col,sat*clamp(l,.5,1.6),satMix);}
      ${far ? 'col=sat;' : ''}
      gN=texture(uGN,vec3(w*sc,ly)).xyz; gR=gN.z; float pud=id==1||id==2||id==7||id==8?smoothstep(.55,.75,vn(w*.17)+uWet*.18):0.; col*=1.-uWet*.38; gR=mix(gR,mix(.45,.06,pud),uWet); if(id==10)gR=.08;
      gN.xy=(gN.xy*2.-1.)*(1.-smoothstep(12.,60.,dist))*(1.-uWet*pud); diffuseColor.rgb=col;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;')
      .replace('#include <normal_fragment_maps>', `normal=normalize(normal+(viewMatrix*vec4(gN.x,0.,gN.y,0.)).xyz*1.1);`);
  };
  m.customProgramCacheKey = () => 'ground' + far; return m;
}
// Facade: attribute uvw(u metres along wall, v metres above floor 0), bd(type, seed, height, wall length)
export function facadeMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: .9, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uNight: U.night, uWet: U.wet, uT: U.time });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec2 wuv;attribute vec4 bd;varying vec2 vF;flat varying vec4 vB;varying vec3 vWP;varying vec3 vWN;`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvF=wuv;vB=bd;vWP=position;vWN=normal;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uNight,uWet,uT;varying vec2 vF;flat varying vec4 vB;varying vec3 vWP;varying vec3 vWN;${NOISE}
      float fR;vec3 fE;vec3 fN;float fM;
      float bx(vec2 p,vec2 c,vec2 h,vec2 w){vec2 d=abs(p-c)-h;vec2 a=1.-smoothstep(-w,w,d);return a.x*a.y;}
      vec3 pal(float s){ float k=floor(s*8.); return k<1.?vec3(.80,.74,.62):k<2.?vec3(.84,.81,.75):k<3.?vec3(.74,.66,.54):k<4.?vec3(.86,.84,.80):k<5.?vec3(.78,.70,.60):k<6.?vec3(.70,.66,.60):k<7.?vec3(.88,.80,.66):vec3(.76,.74,.72);}`)
      .replace('#include <map_fragment>', `
      float T=floor(vB.x+.5),sd=vB.y+.0003,Hh=vB.z,L=vB.w; vec2 q=vF; vec2 fw=max(fwidth(q),vec2(.002)); fR=.9;fE=vec3(0);fN=vec3(0);fM=0.; vec3 col; float grime=vn(vWP.xz*.35+vWP.y*.2);
      float up=abs(vWN.y);
      if(T>=20.){ // detail parts
        if(T<21.){col=pal(sd)*(.9+.12*grime);} else if(T<22.){col=vec3(.9);fR=.4;} else if(T<23.){col=vec3(.03,.05,.1);fR=.12;fM=.4;} else if(T<24.){col=vec3(.42,.52,.55);fR=.08;} else if(T<25.){col=vec3(.12);fR=.6;} else if(T<26.){col=vec3(.72,.72,.7);fR=.6;} else if(T<27.){col=vec3(.62,.6,.56)*(.8+.3*grime);} else {col=vec3(.4,.28,.16);fR=.8;}
      } else if(up>.35){
        if(T<.5&&up<.985){ // clay tiles
          float a=fract(q.x*4.2),b=fract(q.y*2.9); float fade=1.-smoothstep(.12,.4,max(fw.x*4.2,fw.y*2.9)); col=mix(vec3(.46,.24,.17),vec3(.60,.34,.24),hs(floor(vec2(q.x*4.2,q.y*2.9)))*fade+.5*(1.-fade)); col*=mix(1.,(.62+.5*sin(a*3.1416))*(.75+.25*smoothstep(0.,.2,b)),fade); col*=.85+.25*grime; }
        else if(T==3.||T==8.){float r=fract(vWP.x*.9);col=vec3(.66,.67,.67)*(.93+.07*smoothstep(.0,.15,r))*(.85+.25*grime);fR=.55;}
        else {col=mix(vec3(.62,.60,.56),vec3(.80,.79,.76),step(.5,sd))*(.78+.4*grime);}
      } else {
        vec3 base=pal(sd); float fade=1.-smoothstep(.25,.9,max(fw.x,fw.y)); float n1=vn(q*vec2(1.3,.6)); 
        col=base*(.93+.1*grime); 
        float stone=step(.62,fract(sd*7.31)); if(T==5.||T==7.)stone=1.; if(T==3.||T==8.||T==0.&&fract(sd*3.7)<.8)stone=0.;
        if(stone>.5){ vec2 b=vec2(q.x/.6+mod(floor(q.y/.3),2.)*.5,q.y/.3); vec2 f=fract(b); float jn=smoothstep(0.,.05,f.x)*smoothstep(0.,.08,f.y); float fd=1.-smoothstep(.02,.12,max(fw.x,fw.y)); col=vec3(.80,.72,.58)*(.86+.22*mix(.5,hs(floor(b)),fd)); col*=mix(1.,mix(.72,1.,jn),fd); }
        col*=1.-.22*smoothstep(1.4,0.,q.y)*n1; col*=1.-.05*smoothstep(.55,.9,vn(vec2(q.x*2.2,q.y*.12)));
        float win=0.,frame=0.,lit=0.; vec2 cell=vec2(0); vec2 lp=vec2(0),hw=vec2(1); vec3 glass=vec3(.05,.065,.08);
        if(T<=2.||T==5.||T==7.){
          float fh=3.05, cw=T==0.?3.6:T==2.?3.1:T==5.?2.6:3.3; float nn=max(1.,floor((L-.6)/cw)); cw=(L-.6)/nn; float cx=(q.x-.3)/cw; float fl=floor(q.y/fh); vec2 p=vec2((fract(cx)-.5)*cw,q.y-fl*fh); cell=vec2(floor(cx),fl);
          float r=hs(cell*vec2(1.,0.)+floor(sd*97.)+3.1), kind=hs(vec2(floor(sd*255.),cell.x)); hw=T==2.?vec2(min(1.1,cw*.38),.85):T==5.?vec2(cw*.4,.7):T==7.?vec2(.45,1.):vec2(kind<.25?.35:.75,kind<.25?.4:.68); float cy=kind<.25&&T<2.?1.85:T==2.?1.55:1.5; 
          float ok=step(.18,r)*step(1.7,L)*step(q.y+fh*.55,Hh)*step(0.,q.y)*step(cx,nn)*step(0.,cx); if(T==1.&&fl<.5)ok*=step(.35,r); 
          lp=p-vec2(0.,cy); win=bx(lp,vec2(0),hw,fw)*ok; float fr=bx(lp,vec2(0),hw+.09,fw)*ok; frame=fr-win; 
          float mul=(1.-smoothstep(.02,.05+fw.x,abs(lp.x)))*win; frame=max(frame,mul*.9);
          float sill=bx(lp,vec2(0.,-hw.y-.13),vec2(hw.x+.16,.05),fw)*ok; col=mix(col,col*1.15,sill); col*=1.-.35*bx(lp,vec2(.05,-hw.y-.3),vec2(hw.x+.1,.12),vec2(.1))*ok*fade;
          float sh=hs(cell+sd*31.); if(T<2.&&sh>.55){ float drop=sh>.8?.95:.35+.4*hs(cell+7.); float s1=win*step(hw.y-2.*hw.y*drop,lp.y); float sl=.78+.22*smoothstep(.0,.5,fract(q.y*14.)); vec3 sc=mix(vec3(.8,.79,.75),vec3(.55,.5,.42),step(.5,fract(sd*5.))); col=mix(col,sc*mix(.9,sl,fade),s1); win-=s1; win=max(win,0.);}
          if(T==2.){ float band=step(.5,fract(sd*3.))*step(abs(fract(cx/3.)-.5),.17); col=mix(col,vec3(.36,.33,.30),band*.85); float slab=bx(vec2(0.,p.y),vec2(0.,.0),vec2(9.,.12),fw); col=mix(col,vec3(.86,.85,.82),slab*.6);} 
          if(T==5.){ vec3 ac=hs(vec2(sd,2.))<.33?vec3(.75,.42,.2):hs(vec2(sd,2.))<.66?vec3(.25,.45,.6):vec3(.5,.6,.35); col=mix(col,ac*.8,bx(p,vec2(0.,.45),vec2(cw*.4,.32),fw)*ok*.8);} 
          if((T==1.||T==2.)&&fl<.5){ float mid=abs(q.x-L*.5); float door=(1.-smoothstep(1.25,1.25+fw.x,mid))*step(q.y,2.55)*step(9.,L); col=mix(col,vec3(.25,.22,.2),door*step(1.12,mid)); if(mid<1.12&&door>.5){win=1.;frame=0.;lp=vec2(q.x-L*.5,q.y-1.3);hw=vec2(1.1,1.25);cell=vec2(77.,0.);} }
          if(T==0.&&fl<.5&&L>6.){ float dx=abs(q.x-L*.72); if(dx<.52&&q.y<2.15&&q.y>0.){col=vec3(.33,.2,.12)*(.8+.3*sin(q.x*30.)*.2);win=0.;frame=0.;} }
        } else if(T==4.){
          float cw=6.5,nn=max(1.,floor(L/cw)); cw=L/nn; float cx=q.x/cw; vec2 p=vec2((fract(cx)-.5)*cw,q.y); cell=vec2(floor(cx),0.); col=mix(vec3(.82,.80,.76),vec3(.60,.58,.55),step(.6,sd))*(.9+.12*grime);
          float g=bx(p,vec2(0.,1.45),vec2(cw*.46,1.4),fw)*step(2.5,L); win=g; float mm=min(abs(fract(p.x/1.5)-.5)*1.5,abs(p.y-2.3)); frame=(1.-smoothstep(.03,.03+fw.x,.75-abs(fract(p.x/1.5)-.5)*1.5))*g*.0+(1.-smoothstep(.03,.05+fw.y,abs(p.y-2.35)))*g; lp=vec2(p.x,p.y-1.45);hw=vec2(cw*.46,1.4);
          if(Hh>6.){float t=bx(vec2(p.x,q.y),vec2(0.,5.2),vec2(cw*.42,.75),fw)*step(2.5,L); if(t>.5){win=t;cell.y=1.;}}
        } else if(T==6.){ float r=fract(q.x*5.); col=mix(vec3(.62,.6,.56),vec3(.5,.42,.34),step(.5,sd))*(.85+.15*mix(.5,step(.5,r),fade)); }
        else if(T==3.){ float r=fract(q.x*2.5); vec3 c1=hs(vec2(sd,9.))<.5?vec3(.80,.80,.78):hs(vec2(sd,4.))<.5?vec3(.62,.66,.70):vec3(.74,.70,.62); col=c1*(.94+.08*mix(.5,smoothstep(.1,.3,r)-smoothstep(.7,.9,r),fade))*(.88+.16*grime); col=mix(col,hs(vec2(sd,1.))<.4?vec3(.12,.25,.45):hs(vec2(sd,1.))<.7?vec3(.5,.14,.1):vec3(.25,.3,.28),step(Hh-1.1,q.y)*.85); fR=.55;
          float cw=7.,nn=max(1.,floor(L/cw));cw=L/nn;float cx=q.x/cw;vec2 p=vec2((fract(cx)-.5)*cw,q.y);cell=vec2(floor(cx),0.);float k=hs(cell+sd*13.); if(L>8.){ if(k<.4){float d=bx(p,vec2(0.,1.9),vec2(1.7,1.9),fw);float sl=.8+.2*step(.5,fract(q.y*6.));col=mix(col,vec3(.52,.54,.56)*mix(.9,sl,fade),d);} float g=bx(p,vec2(0.,Hh-2.4),vec2(cw*.4,.45),fw)*step(6.,Hh); win=g;frame=0.;lp=vec2(p.x,q.y-Hh+2.4);hw=vec2(cw*.4,.45);} }
        else if(T==8.){ vec2 b=q/vec2(6.,3.); vec2 f=fract(b); float jn=smoothstep(0.,.02,f.x)*smoothstep(0.,.03,f.y); col=vec3(.84,.85,.86)*(.95+.05*hs(floor(b)))*mix(.8,1.,mix(1.,jn,fade)); col=mix(col,vec3(.05,.24,.52),bx(vec2(0.,q.y),vec2(0.,Hh-3.),vec2(9.,1.),fw)); col=mix(col,vec3(.45,.47,.5),step(q.y,3.2)); fR=.5; }
        // glass: reflective, with fake room depth and curtains
        float cur=hs(cell+sd*19.); vec3 room=mix(vec3(.10,.095,.09),vec3(.42,.38,.32),step(.6,cur)*step(.15,abs(lp.x)/hw.x-.35)); glass=mix(glass,room*.6,.55); 
        float fresh=1.; col=mix(col,vec3(.78,.78,.76)*(T==2.?.35:1.),clamp(frame,0.,1.)*.9); col*=1.-.4*win*smoothstep(hw.y*.6,hw.y,lp.y); col=mix(col,glass,win); fR=mix(fR,.07,win);
        float on=step(T==4.?.25:.56,hs(cell*1.7+sd*53.+floor(uT/97.+cur*9.))); vec3 lc=mix(vec3(1.,.72,.38),vec3(.92,.92,1.),step(.72,cur)); fE=lc*win*on*uNight*(T==4.?1.1:.85)*(.55+.45*smoothstep(-hw.y,hw.y,lp.y))*(cur>.6?.6:1.);
      }
      diffuseColor.rgb=pow(col*vec3(1.02,.995,.95),vec3(1.75))*(1.-uWet*.18);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=fR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=fM;')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=fE;');
  };
  m.customProgramCacheKey = () => 'facade'; return m;
}
