// Shared shaders: ground splatting and procedural facades (windows, shutters, stone, shopfronts, night lights).
import { retry } from './geo.js'; import { small } from '../view.js'; import * as THREE from 'three';
export const U = { night: { value: 0 }, wet: { value: 0 }, time: { value: 0 }, sun: { value: new THREE.Vector3(0, 1, 0) }, sat: { value: null }, satBox: { value: new THREE.Vector4() }, gc: { value: null }, gn: { value: null }, rt: { value: null }, rm: { value: new THREE.Matrix4() }, ra: { value: 0 }, pom: { value: 0 }, pm: { value: null }, pl: { value: 0 }, rain: { value: 0 }, gold: { value: 0 }, rh: { value: 0 }, wc: { value: null }, wn: { value: null } };
/** Twigs made of scanned leaves, by kind of tree. */
export const LEAVES = {};
// Subsurface light: thin leaves glow when lit from behind, skin wraps light softly past the terminator.
export const sss = (s, body) => { const k = '#include <lights_physical_pars_fragment>'; s.fragmentShader = s.fragmentShader.replace(k, k + `\nvoid RE_Direct_SSS(const in IncidentLight directLight,const in vec3 geometryPosition,const in vec3 geometryNormal,const in vec3 geometryViewDir,const in vec3 geometryClearcoatNormal,const in PhysicalMaterial material,inout ReflectedLight reflectedLight){ RE_Direct_Physical(directLight,geometryPosition,geometryNormal,geometryViewDir,geometryClearcoatNormal,material,reflectedLight); vec3 L=directLight.direction,N=geometryNormal,V=geometryViewDir; float nl=dot(N,L); vec3 A=material.diffuseColor; ${body} }\n#undef RE_Direct\n#define RE_Direct RE_Direct_SSS`); };
export const LEAF = 'float b=pow(saturate(dot(V,-normalize(L+N*.35))),3.)*1.5+.34*saturate(.35-nl); reflectedLight.directDiffuse+=directLight.color*A*vec3(1.15,1.30,.42)*b*RECIPROCAL_PI;';
export const SKIN = 'float mx=max(A.r,max(A.g,A.b)),mn=min(A.r,min(A.g,A.b)); float sk=step(A.b*.98,A.g)*step(A.g,A.r)*smoothstep(.2,.35,(mx-mn)/(mx+.001))*smoothstep(.04,.1,A.r); float cu=clamp(length(fwidth(N))/max(length(fwidth(geometryPosition)),1e-5)*.035,0.,1.); vec3 ww=mix(vec3(.16,.07,.05),vec3(.34,.15,.09),cu); vec3 w=saturate((nl+ww)/(1.+ww))-saturate(nl); reflectedLight.directDiffuse+=directLight.color*A*(vec3(.75,.55,.45)*w+vec3(.5,.10,.05)*pow(saturate(dot(V,-L)),4.)*.35)*sk*RECIPROCAL_PI;';
// Mirrored town: a jagged dark skyline under the bright sky, so that paint and glass show a crisp reflection. Goes after lights_fragment_maps.
export const SKYLINE = `float skl(vec3 r){ float a=atan(r.z,r.x)*5.; float i=floor(a),t=smoothstep(.8,1.,fract(a)),h=mix(fract(sin(i*12.9898)*43758.5453),fract(sin((i+1.)*12.9898)*43758.5453),t),h2=mix(fract(sin(i*78.233)*43758.5453),fract(sin((i+1.)*78.233)*43758.5453),t); float top=.05+.17*h*smoothstep(.15,.35,h2)+.05*h2; float w=.03+fwidth(r.y)*.7; return mix(.2+.16*h2,1.,smoothstep(top-w,top+w,r.y)); }`;
export const NOISE = `
float hs(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hs(i),hs(i+vec2(1,0)),f.x),mix(hs(i+vec2(0,1)),hs(i+vec2(1,1)),f.x),f.y);}
`;
// Puddle mask: tiling noise, levelled so that a value is the share of ground that floods before it. Shader and physics read the same map.
let PM = null; const PN = 256; function makePuddles() { const a = new Float32Array(PN * PN), hsh = (x, y, s) => { let h = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 974711) | 0; h = Math.imul(h ^ h >>> 13, 1274126177); return ((h ^ h >>> 16) >>> 0) / 4294967296; }; for (const [p, w] of [[5, 1], [11, .55], [26, .3], [60, .12]]) for (let y = 0; y < PN; y++) for (let x = 0; x < PN; x++) { const u = x / PN * p, v = y / PN * p, i = Math.floor(u), j = Math.floor(v), f = u - i, g = v - j, F = f * f * (3 - 2 * f), G = g * g * (3 - 2 * g), i1 = (i + 1) % p, j1 = (j + 1) % p; a[y * PN + x] += w * ((hsh(i, j, p) * (1 - F) + hsh(i1, j, p) * F) * (1 - G) + (hsh(i, j1, p) * (1 - F) + hsh(i1, j1, p) * F) * G); }
  const o = [...a.keys()].sort((p, q) => a[p] - a[q]); PM = new Uint8Array(PN * PN); o.forEach((k, r) => PM[k] = r / o.length * 255); const t = new THREE.DataTexture(PM, PN, PN, THREE.RedFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; U.pm.value = t; } makePuddles();
const pmAt = (u, v) => { const x = (u - Math.floor(u)) * PN - .5, y = (v - Math.floor(v)) * PN - .5, i = Math.floor(x), j = Math.floor(y), f = x - i, g = y - j, q = (a, b) => PM[((b + PN) % PN) * PN + (a + PN) % PN]; return ((q(i, j) * (1 - f) + q(i + 1, j) * f) * (1 - g) + (q(i, j + 1) * (1 - f) + q(i + 1, j + 1) * f) * g) / 255; };
/** Water under a point, 0..1, for the surface id there. */
export function puddleAt(x, z, id) { const k = id === 1 || id === 2 || id === 7 || id === 8 ? 0 : id === 9 || id === 15 ? .07 : 1, l = U.pl.value; if (k === 1 || l < .03) return 0; const m = pmAt(x / 47, z / 47) * .7 + pmAt(x / 131 + .3, z / 131 + .3) * .3, th = .93 - l * .31 + k; return Math.max(0, Math.min(1, (m - th) / .05)); }
// Displacement heights: smoothed brightness, stretched per layer (joints and cracks are dark, stones are bright).
function lift(d, n) { const N = 512, o = new Uint8Array(N * N * n); for (let l = 0; l < n; l++) { const b = l * N * N, a = new Float32Array(N * N); let m = 0, v = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { let s = 0; for (const [i, j] of [[0, 0], [1, 0], [0, 1], [1, 1]]) { const k = (b + ((y + j) & 511) * N + ((x + i) & 511)) * 4; s += d[k] + d[k + 1] * 2 + d[k + 2]; } a[y * N + x] = s /= 16; m += s; v += s * s; } m /= N * N; const sd = Math.sqrt(v / (N * N) - m * m) || 1; for (let i = 0; i < N * N; i++) o[b + i] = Math.max(0, Math.min(255, 150 + (a[i] - m) / sd * 52)); } return o; }
// Scanned walls, tiles and bark (Poly Haven, CC0). Colours are levelled to an average of .5, so a shader multiplies by twice the sample.
async function loadWalls(renderer) { const load = async (u, srgb) => { const im = await retry(() => new THREE.ImageLoader().loadAsync(u)), N = small ? 256 : 512, n = im.height / im.width, c = document.createElement('canvas'); c.width = N; c.height = N * n; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0, N, N * n); const t = new THREE.DataArrayTexture(new Uint8Array(g.getImageData(0, 0, N, N * n).data.buffer), N, N, n); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t; };
  const leaf = async k => { LEAVES[k] = await retry(() => new THREE.ImageLoader().loadAsync(`assets/leaf_${k}.webp`)); }; await Promise.all([load('assets/walls_c.webp', true).then(t => U.wc.value = t), load('assets/walls_n.webp').then(t => U.wn.value = t), ...[0, 3, 4, 5, 6].map(leaf)]); }
export async function loadGroundTextures(renderer) {
  await loadWalls(renderer);
  const load = async (u, srgb) => { const im = await retry(() => new THREE.ImageLoader().loadAsync(u)); const n = im.height / 512, c = document.createElement('canvas'); c.width = 512; c.height = im.height; const g = c.getContext('2d', { willReadFrequently: true }); g.drawImage(im, 0, 0);
    const d = g.getImageData(0, 0, 512, im.height).data; if (srgb) lum = lift(d, n); else for (let i = 0; i < lum.length; i++) d[i * 4 + 3] = lum[i]; const t = new THREE.DataArrayTexture(new Uint8Array(d.buffer), 512, 512, n); t.format = THREE.RGBAFormat; if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); t.needsUpdate = true; return t; };
  let lum; U.gc.value = await load('assets/ground_c.webp', true); U.gn.value = await load('assets/ground_n.webp', false);
  const s = await retry(() => new THREE.TextureLoader().loadAsync('data/satellite.jpg')); s.colorSpace = THREE.SRGBColorSpace; s.anisotropy = 4; U.sat.value = s;
}
/** Openings in the ground (car-park ramps, stairs, lifts): x, z, half sizes and the direction. */
export const HOLE = { e: { value: new THREE.Vector4(0, 0, -1, -1) }, f: { value: new THREE.Vector2(1, 0) }, // e, f: the underground car park, cut out of the distant terrain
  a: { value: Array.from({ length: 10 }, () => new THREE.Vector4(0, 0, -1, -1)) }, b: { value: Array.from({ length: 10 }, () => new THREE.Vector2(1, 0)) }, c: { value: Array.from({ length: 10 }, () => new THREE.Vector4(0, 0, -1, -1)) }, d: { value: Array.from({ length: 10 }, () => new THREE.Vector2(1, 0)) } };
export function groundMaterial(far = false) {
  const m = new THREE.MeshStandardMaterial({ roughness: .95, metalness: 0 });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uGC: U.gc, uGN: U.gn, uSat: U.sat, uSB: U.satBox, uWet: U.wet, uRT: U.rt, uRM: U.rm, uRA: U.ra, uRH: U.rh, uPom: U.pom, uSun: U.sun, uPM: U.pm, uPL: U.pl, uTm: U.time, uRn: U.rain, uHA: HOLE.a, uHB: HOLE.b, uHC: HOLE.c, uHD: HOLE.d, uHE: HOLE.e, uHF: HOLE.f });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute float mat;varying float vM;varying vec3 vW;`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvM=${far ? '0.' : 'mat'};vW=(modelMatrix*vec4(position,1.)).xyz;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nprecision highp sampler2DArray;uniform vec4 uHA[10],uHC[10];uniform vec2 uHB[10],uHD[10],uHF;uniform vec4 uHE;uniform sampler2DArray uGC,uGN;uniform sampler2D uSat;uniform vec4 uSB;uniform sampler2D uPM;uniform float uWet,uRA,uRH,uPom,uPL,uTm,uRn;uniform vec3 uSun;uniform sampler2D uRT;uniform mat4 uRM;varying float vM;varying vec3 vW;${NOISE}\nvec2 ring(vec2 p){vec2 i=floor(p),f=fract(p)-.5;float r=hs(i),t=fract(uTm*1.3+r*9.);f-=(vec2(hs(i+3.),hs(i+7.))-.5)*.5;float d=length(f),w=t*.45;return f/max(d,.01)*sin((d-w)*60.)*exp(-abs(d-w)*22.)*(1.-t);}vec3 gN;float gR,gP;`)
      .replace('#include <map_fragment>', `
      int id=int(vM+.5); vec2 w=vW.xz; ${far ? 'vec2 cd=w-uHE.xy;if(abs(cd.x*uHF.x-cd.y*uHF.y)<uHE.z&&abs(cd.x*uHF.y+cd.y*uHF.x)<uHE.w)discard;' : ''} for(int i=0;i<10;i++){vec2 d=w-uHA[i].xy;vec2 q=vec2(d.x*uHB[i].x-d.y*uHB[i].y,d.x*uHB[i].y+d.y*uHB[i].x);if(abs(q.x)<uHA[i].z&&abs(q.y)<uHA[i].w)discard;if(id!=1&&id!=2&&id!=10){d=w-uHC[i].xy;q=vec2(d.x*uHD[i].x-d.y*uHD[i].y,d.x*uHD[i].y+d.y*uHD[i].x);if(abs(q.x)<uHC[i].z&&abs(q.y)<uHC[i].w)id=2;}} vec3 sat=texture2D(uSat,vec2((w.x-uSB.x)*uSB.z,1.-(w.y-uSB.y)*uSB.w)).rgb; sat=pow(sat,vec3(.92))*.95;
      float big=vn(w*.035)*.6+vn(w*.11)*.4, dist=length(vViewPosition); float ly=3.,sc=.25,ly2=-1.,sc2=.3,mx2=0.; vec3 tint2=vec3(1); vec3 tint=vec3(1); float satMix=0.;
      if(id==1){ly=0.;sc=.28;tint=vec3(.64,.645,.655)*(.93+.13*big);}
      else if(id==2){ly=1.;sc=.5;tint=mix(vec3(.98,.95,.9),vec3(1.02,.86,.78),step(.52,vn(w*.006)))*(.9+.2*big);}
      else if(id==3){ly=2.;sc=.3;tint=mix(vec3(.72,.74,.5),vec3(.98,.86,.58),smoothstep(.45,.75,vn(w*.045)))*(.72+.45*big);satMix=.15;}
      else if(id==4){ly=7.;sc=.4;tint=vec3(.78,1.,.72)*(mod(floor(w.x*.16),2.)*.12+.92);}
      else if(id==5){ly=6.;sc=.3;tint=mix(vec3(.24,.42,.6),vec3(.55,.2,.15),step(.5,hs(floor(w/70.))));}
      else if(id==13){ly=6.;sc=.3;tint=vec3(.18,.42,.33);}
      else if(id==6){ly=6.;sc=.3;tint=mix(vec3(.66,.28,.18),vec3(.2,.42,.58),smoothstep(.48,.5,vn(w*.16)));}
      else if(id==7){ly=0.;sc=.28;tint=vec3(.78)*(.92+.16*big);}
      else if(id==8){ly=4.;sc=.25;tint=vec3(.88,.86,.82)*(.85+.3*big);}
      else if(id==9){ly=3.;sc=.22;tint=vec3(1.05,.98,.88)*(.8+.4*big);satMix=.25;}
      else if(id==10){ly=6.;sc=.05;tint=vec3(.07,.16,.17);}
      else if(id==11){ly=5.;sc=.6;tint=vec3(.85,.8,.76);}
      else if(id==12){ly=1.;sc=.5;tint=vec3(1.,.93,.84);}
      else if(id==14){ly=5.;sc=.4;tint=vec3(1.,.95,.86);satMix=.2;}
      else if(id==15){float q=vn(w*.09)+.35*vn(w*.4)+.16*vn(w*2.3)+.10*vn(w*9.); if(q>.70){ly=3.;sc=.22;tint=vec3(1.05,.98,.88)*(.8+.3*big);ly2=2.;tint2=mix(vec3(.80,.84,.56),vec3(1.,.90,.60),smoothstep(.4,.8,vn(w*.21)))*(.75+.4*big);mx2=smoothstep(.80,1.0,q);}else if(q>.5){ly=1.;sc=.5;tint=vec3(.95,.92,.86)*(.85+.3*big);ly2=3.;sc2=.22;tint2=vec3(1.05,.98,.88);mx2=smoothstep(.655,.70,q);}else{ly=4.;sc=.25;tint=vec3(.9,.87,.8)*(.85+.3*big);ly2=1.;sc2=.5;tint2=vec3(.95,.92,.86);mx2=smoothstep(.47,.5,q);}}
      else {satMix=.8;ly=3.;sc=.18;}
      float psh=1.; float pd=ly==1.?.018:ly==0.?.007:ly==2.?.035:ly==4.?.010:ly==5.?.03:.028; // parallax displacement: march the view ray into the height layer
      if(uPom>0.&&dist<18.&&id!=10&&id!=0){ vec3 pv=normalize(cameraPosition-vW); float pf=(1.-smoothstep(9.,18.,dist)); vec2 dx=dFdx(w)*sc,dy=dFdy(w)*sc; vec2 st=pv.xz/max(pv.y,.22)*pd*pf; float h=1.,t=0.,ph=1.,pt=0.,s=1./12.; for(int i=0;i<12;i++){ h=1.-textureGrad(uGN,vec3((w-st*t)*sc,ly),dx,dy).a; if(h<=t)break; pt=t; ph=h; t+=s; } float k=(ph-pt)/max((ph-pt)+(t-h),1e-4); t=mix(pt,t,clamp(k,0.,1.)); w-=st*t;
        if(uSun.y>.05){ vec2 sd=uSun.xz/max(uSun.y,.3)*pd; for(int i=1;i<=4;i++){ float f=float(i)*.25*t; float hh=1.-textureGrad(uGN,vec3((w+sd*f)*sc,ly),dx,dy).a; psh=min(psh,1.-clamp((t-f-hh)*3.5,0.,1.)*.55*pf); } } psh*=1.-.22*t*pf; }
      vec3 g1=texture(uGC,vec3(w*sc,ly)).rgb; vec3 g2=texture(uGC,vec3(w*sc*.23+.37,ly)).rgb; vec3 gc=mix(g1,g2,(ly==1.||ly==4.||ly==0.)?0.:clamp(dist/70.,.3,.75));
      vec3 col=gc*tint; if(mx2>0.)col=mix(col,texture(uGC,vec3(w*sc2,ly2)).rgb*tint2,mx2);
      if(id==1||id==7){ float nr=1.-smoothstep(25.,90.,dist); vec2 pc=floor(w/11.); float ph=hs(pc+3.); vec2 pf=fract(w/11.)-.5; vec2 ps=vec2(.07+.16*hs(pc+7.),.05+.09*hs(pc+9.)); float a=hs(pc)*3.14; pf=mat2(cos(a),-sin(a),sin(a),cos(a))*(pf+vec2(hs(pc+1.)-.5,hs(pc+2.)-.5)*.4); vec2 pe=abs(pf)-ps; float pin=max(pe.x,pe.y)*11.; if(ph<.28){ col=mix(col,col*vec3(.70,.71,.73),(1.-smoothstep(-.02,.03,pin))*nr*.8); col*=1.-.5*(1.-smoothstep(.02,.07,abs(pin)))*nr; } else if(ph>.86){ float mr=length(pf*11.); col=mix(col,vec3(.20,.195,.19)*(.8+.4*step(.5,fract(w.x*9.))*step(.5,fract(w.y*9.))),(1.-smoothstep(.33,.35,mr))*nr); col*=1.-.45*(1.-smoothstep(.02,.05,abs(mr-.36)))*nr; } float cr=abs(vn(w*.55+2.*vn(w*1.3))-.5); col*=1.-.42*(1.-smoothstep(.0,.012,cr))*step(.52,vn(w*.05+9.))*nr; col*=1.-.16*smoothstep(.62,.85,vn(w*vec2(.9,.9)+40.))*nr; }
      if(satMix>0.){float l=dot(gc,vec3(.33))/.3; col=mix(col,sat*clamp(l,.5,1.6),satMix);}
      ${far ? 'col=sat;' : ''}
      gN=texture(uGN,vec3(w*sc,ly)).xyz; gR=gN.z; { float nf=1.-smoothstep(30.,90.,dist),hh=texture(uGN,vec3(w*sc,ly)).a; if(id==2||id==12||id==11||id==14){ float top=smoothstep(.4,.62,hh); gR=mix(gR,mix(gR,gR*.55+.04,top),nf); col*=mix(1.,mix(.66,1.04,top),nf); } else if(id==1||id==7)gR=mix(gR,gR*.78,nf); } bool hd=id==1||id==2||id==7||id==8,mud=id==9||id==15; float pud=0.,rim=0.; if(uPL>.03&&(hd||mud)){ vec2 pw=vW.xz; float pm=texture2D(uPM,pw/47.).r*.7+texture2D(uPM,pw/131.+.3).r*.3; float lo=.5-texture(uGN,vec3(w*sc,ly)).a; float th=.93-uPL*.31+(mud?.07:0.); pm+=lo*.05*(1.-smoothstep(20.,60.,dist)); pud=smoothstep(th,th+.05,pm); rim=smoothstep(th-.07,th,pm); } col*=1.-uWet*.38; col*=1.-.35*rim*(1.-uWet); if(mud)col=mix(col,vec3(.10,.075,.05),pud*.7); gR=mix(gR,hd?.45:gR,uWet); gR=mix(gR,mix(gR,.35,.7),rim); gR=mix(gR,.05,pud); if(id==10)gR=.08; gP=id==10?1.:max(pud*.96,uWet*(hd?.2:.05));
      gN.xy=(gN.xy*2.-1.)*(1.-smoothstep(12.,60.,dist))*(1.-pud); if(pud>0.&&uRn>.05&&dist<26.){ vec2 rw=vW.xz; gN.xy+=(ring(rw*2.6)+ring(rw*4.1+5.)*.7)*pud*uRn*.42*(1.-smoothstep(14.,26.,dist)); } diffuseColor.rgb=col*psh;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=gR;')
      .replace('#include <normal_fragment_maps>', `normal=normalize(normal+(viewMatrix*vec4(gN.x,0.,gN.y,0.)).xyz*1.1);`)
      .replace('#include <emissivemap_fragment>', `if(uRA>0.&&gP>.01){ vec4 rc=uRM*vec4(vW,1.); vec2 ru=rc.xy/max(rc.w,.001)+gN.xy*.025; float cs=clamp(dot(normalize(cameraPosition-vW),vec3(0.,1.,0.)),0.,1.); float fr=.03+.97*pow(1.-cs,5.); float k=fr*gP*(1.-smoothstep(.5,1.6,abs(vW.y-uRH)))*step(0.,rc.w); vec3 rf=min(textureLod(uRT,ru,(1.-gP)*3.).rgb,vec3(8.)); totalEmissiveRadiance+=rf*k; diffuseColor.rgb*=1.-k; roughnessFactor=mix(roughnessFactor,.6,min(1.,uRA*gP)); }`);
  };
  m.customProgramCacheKey = () => 'ground' + far; return m;
}
// Facade: attribute uvw(u metres along wall, v metres above floor 0), bd(type, seed, height, wall length)
export function facadeMaterial() {
  const m = new THREE.MeshStandardMaterial({ roughness: .9, metalness: 0, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, { uNight: U.night, uWet: U.wet, uT: U.time, uSun: U.sun, uWC: U.wc, uWN: U.wn });
    s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\nattribute vec2 wuv;attribute vec4 bd;varying vec2 vF;flat varying vec4 vB;varying vec3 vWP;varying vec3 vWN;`).replace('#include <begin_vertex>', `#include <begin_vertex>\nvF=wuv;vB=bd;vWP=position;vWN=normal;`);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nuniform float uNight,uWet,uT;uniform vec3 uSun;uniform mediump sampler2DArray uWC,uWN;varying vec2 vF;flat varying vec4 vB;varying vec3 vWP;varying vec3 vWN;${NOISE}
      ${SKYLINE} float fR,gGl=0.;vec3 fE;vec3 fN;float fM;
      float bx(vec2 p,vec2 c,vec2 h,vec2 w){vec2 d=abs(p-c)-h;vec2 a=1.-smoothstep(-w,w,d);return a.x*a.y;}
      vec3 pal(float s){ float k=floor(s*8.); return k<1.?vec3(.89,.87,.83):k<2.?vec3(.85,.80,.71):k<3.?vec3(.80,.77,.72):k<4.?vec3(.87,.81,.69):k<5.?vec3(.77,.755,.73):k<6.?vec3(.84,.755,.68):k<7.?vec3(.91,.895,.87):vec3(.77,.69,.59);}
      vec3 acc(float s){ float k=floor(fract(s*5.71)*8.); return k<1.?vec3(.62,.44,.33):k<2.?vec3(.56,.55,.53):k<3.?vec3(.71,.58,.42):k<4.?vec3(.47,.49,.51):k<5.?vec3(.68,.63,.55):k<6.?vec3(.53,.40,.32):k<7.?vec3(.84,.83,.81):vec3(.48,.55,.56);}
      // ray through the window into a box room: p on the pane, R half size, D depth, d ray (z into the room)
      vec3 room(vec2 p,vec2 R,float D,vec3 d,float s,float shop){ d.x=abs(d.x)<1e-3?1e-3:d.x;d.y=abs(d.y)<1e-3?1e-3:d.y;d.z=max(d.z,.02); float tx=(R.x*sign(d.x)-p.x)/d.x,ty=(R.y*sign(d.y)-p.y)/d.y,tz=D/d.z,t=min(min(tx,ty),tz); vec3 h=vec3(p,0.)+d*t;
        vec3 c=mix(vec3(.80,.76,.68),vec3(.66,.72,.75),hs(vec2(s,3.))); if(shop>.5)c=vec3(.88,.87,.84);
        if(t==ty)c=d.y<0.?(shop>.5?vec3(.62,.6,.57):vec3(.55,.42,.30)):c*1.08; else { vec2 w=t==tz?h.xy:vec2(h.z,h.y); if(shop>.5){ vec2 g=vec2(w.x*2.6,(w.y+R.y)*2.6); vec2 f=fract(g); float on=step(w.y,R.y*.45); vec3 pc=.35+.6*vec3(hs(floor(g)+s),hs(floor(g)+s+4.),hs(floor(g)+s+8.)); c=mix(c,mix(vec3(.25),pc,step(.12,f.y)*step(.08,f.x)),on*.8);} else { float cb=step(hs(vec2(floor(w.x*.9),s)),.45)*step(w.y,.35); c=mix(c,vec3(.36,.27,.2),cb*.8); float pic=bx(vec2(fract(w.x*.6)-.5,w.y-.25),vec2(0),vec2(.18,.2),vec2(.02)); c=mix(c,vec3(.3,.38,.42),pic*step(.5,hs(vec2(floor(w.x*.6),s+2.)))); } c*=t==tz?.92:.78; }
        return c*(1.-.45*clamp(h.z/D,0.,1.)); }`)
      .replace('#include <map_fragment>', `
      float T=floor(vB.x+.5),sd=vB.y+.0003,Hh=vB.z,L=vB.w; vec2 q=vF; vec2 fw=max(fwidth(q),vec2(.002)); fR=.9;fE=vec3(0);fN=vec3(0);fM=0.; vec3 col; vec2 qx=dFdx(q),qy=dFdy(q); float win=0.,frame=0.,rev=0.; float wl=-1.,wz=1.,wk=1.,wb=.5; float grime=vn(vWP.xz*.35+vWP.y*.2);
      float up=abs(vWN.y); bool kg=vWP.z<-1200.;
      if(T>=20.){ // detail parts
        if(T<21.){col=(kg?vec3(.76,.76,.74):pal(sd))*(.9+.12*grime);} else if(T<22.){col=vec3(.9);fR=.4;} else if(T<23.){vec2 pg=abs(q); float edge=max(step(.91,pg.x),step(.51,pg.y)); float tb=step(.86,fract(q.x*8.)); col=mix(vec3(.05,.07,.13)*(1.+.7*tb),vec3(.7),edge);fR=mix(.1,.5,edge);fM=.35;} else if(T<24.){col=vec3(.42,.52,.55);fR=.08;} else if(T<25.){col=vec3(.12);fR=.6;} else if(T<26.){col=vec3(.72,.72,.7);fR=.6;} else if(T<27.){col=vec3(.62,.6,.56)*(.8+.3*grime);} else if(T<28.){col=vec3(.4,.28,.16);fR=.8;}
        else if(T<29.){ float w=max(fw.x*8.,.001); float bar=fract(q.x*8.); float rail=step(vB.w-.07,q.y)+step(q.y,-vB.w+.07); if(up<.5&&rail<.5&&(w<.5?bar>.24:hs(floor(gl_FragCoord.xy))>.34))discard; col=hs(vec2(sd,3.))<.5?vec3(.86):vec3(.2,.21,.22); fR=.5; }
        else if(T<30.){ // enclosed balcony: parapet, sliding panes or slatted shutters above
          float hw1=vB.z,hh=vB.w,y=q.y+hh; vec3 pr=hs(vec2(sd,6.))<.5?pal(sd)*.97:acc(sd); col=pr*(.9+.12*grime)*(1.-.12*smoothstep(.5,0.,y)*vn(q*3.));
          if(up<.5&&y>.98&&y<2.*hh-.16){ float id=fract((hh-1.42)*100.); float pane=fract((q.x+hw1)/.8); float fr=step(pane,.06)+step(.94,pane)+step(y,1.04)+step(2.*hh-.22,y); float cl=step(.45,hs(vec2(floor((q.x+hw1)/.8/2.),id*77.)));
            vec3 sl=mix(vec3(.88,.86,.80),vec3(.74,.68,.58),step(.6,id))*mix(.92,.72+.3*smoothstep(0.,.55,fract(y*15.)),1.-smoothstep(.02,.07,fw.y)); vec3 V=normalize(cameraPosition-vWP);
            if(cl>.5){col=sl*(1.-.2*step(2.*hh-.45,y));} else {col=mix(vec3(.30,.35,.38),vec3(.55,.52,.47),step(.7,id)*.7);fR=.06;fM=.35;fE=vec3(1.,.74,.42)*step(.5,id)*uNight*.7;} if(fr>.5){col=vec3(.84);fR=.4;fM=0.;fE*=0.;} } }
        else if(T<31.){ col=hs(vec2(sd,5.))<.35?vec3(.70,.16,.13):hs(vec2(sd,5.))<.65?vec3(.12,.36,.28):vec3(.14,.27,.46); col=mix(col,vec3(.9,.88,.82),step(.5,fract(q.x*1.6))*step(.5,hs(vec2(sd,8.)))); fR=.95; }
        else if(T<32.){col=vec3(.13,.36,.20);fR=.5;}
        else if(T<33.){col=vec3(.86,.85,.82);fR=.5;}
        else if(T<34.){col=(kg?vec3(.60,.61,.61):acc(sd))*(.9+.12*grime);}
        else { col=vec3(.86,.855,.83)*(.92+.1*grime); fR=.5; float r=length(q-vec2(.1,0.)); if(up<.5&&vB.w>.5){ float ring=.5+.5*step(.4,fract(r*22.)); col=mix(col,vec3(.16)*mix(.8,ring*1.3,1.-smoothstep(.01,.04,fw.x)),1.-smoothstep(.24,.255,r)); } }
      } else if(up>.35){
        if(T<.5&&up<.985){ // clay tiles
          col=vec3(.60,.36,.27); wl=3.; wz=2.6; wb=.9; col*=.85+.25*grime; }
        else if(T==3.||T==8.){float r=fract(vWP.x*.9);col=vec3(.66,.67,.67)*(.93+.07*smoothstep(.0,.15,r))*(.85+.25*grime);fR=.55;}
        else { float fz=1.-smoothstep(.1,.5,max(fw.x,fw.y)); float n3=vn(vWP.xz*1.7)*.5+vn(vWP.xz*5.)*.3+vn(vWP.xz*.5)*.4; float sm=smoothstep(.0,.05,abs(fract(q.x+.2*vn(q*.6))-.5)); col=mix(vec3(.66,.64,.60),vec3(.80,.79,.77),step(.45,fract(sd*3.3)))*(.70+.38*n3)*mix(1.,mix(.78,1.,sm),fz); float pud=smoothstep(.62,.8,vn(vWP.xz*.23+sd*40.)); col*=1.-.28*pud; }
      } else {
        float S=floor(vB.y*255.+.5); vec3 base=pal(sd); float fade=1.-smoothstep(.25,.9,max(fw.x,fw.y)), near=1.-smoothstep(.01,.06,max(fw.x,fw.y));
        // view and sun in wall space (x along the wall, y up, z out of the wall)
        vec3 tW=normalize(vec3(-vWN.z,0.,vWN.x)), Vw=normalize(cameraPosition-vWP); vec3 v3=vec3(dot(Vw,tW),Vw.y,abs(dot(Vw,vWN))); vec3 s3=vec3(dot(uSun,tW),uSun.y,dot(uSun,vWN)); vec2 pv=clamp(-v3.xy/max(v3.z,.12),-4.,4.); vec2 ps=s3.z>.02?clamp(s3.xy/s3.z,-6.,6.):vec2(0); vec3 ray=vec3(-v3.xy,v3.z);
        float n1=vn(q*vec2(1.3,.6)), n2=vn(q*vec2(7.,5.)+sd*50.), n4=vn(q*vec2(.35,.22)+sd*20.);
        col=base*(.90+.07*grime+.07*n4+.05*(n2-.5)*near);
        bool stone=T==5.||T==7.||(T==1.||T==2.)&&mod(S,8.)>4.5||T==0.&&mod(S,6.)<.5; if(T==3.||T==8.)stone=false; if(kg&&T==2.)stone=mod(S,4.)<2.5;
        vec3 ac=acc(sd); bool big=T==1.||T==2.;
        if(stone){ vec3 sc=mod(S,3.)<1.?vec3(.86,.79,.67):mod(S,3.)<2.?vec3(.87,.84,.78):vec3(.82,.75,.65); col=sc*(.97+.08*n4); wl=2.; wz=T==2.?2.1:1.4; wb=.8; }
        else if(T!=3.&&T!=8.){ wl=mod(S,3.)<1.?7.:0.; wz=wl>5.?1.1:1.8; wk=.9; wb=.75; }
        // weathering: splash zone, rain streaks from the parapet, soot under slabs
        if(kg&&T==2.&&!stone) col=vec3(.87,.87,.86)*(.95+.06*n2); // Carmei Gat after photos: cream stone or white, with tall grey strips
        col*=1.-.20*smoothstep(1.1,0.,q.y)*(.4+n1); float streak=smoothstep(.52,.9,vn(vec2(q.x*2.6+sd*30.,q.y*.09))); col*=1.-.10*streak*smoothstep(Hh-6.,Hh,q.y)*(T==2.?.3:1.)*(.4+fract(sd*9.7)); col*=1.-.035*smoothstep(.45,.9,vn(vec2(q.x*4.,q.y*.2+sd*9.)));
        win=0.;frame=0.;rev=0.;float shopT=0.,dep=.16; vec2 cell=vec2(0),lp=vec2(0),hw=vec2(1),R=vec2(1.6,1.35);
        if(T<=2.||T==5.||T==7.){
          float fh=3.05, cw=T==0.?3.6:T==2.?3.1:T==5.?2.6:3.3; float nn=max(1.,floor((L-.6)/cw)); cw=(L-.6)/nn; float cx=(q.x-.3)/cw; float c=floor(cx), fl=floor(q.y/fh); vec2 p=vec2((fract(cx)-.5)*cw,q.y-fl*fh); cell=vec2(c,fl);
          float r=hs(vec2(c,0.)+floor(sd*97.)+3.1), kind=hs(vec2(S,c)); float per=T==2.?2.+mod(S,2.):2.+mod(S,3.), ph=mod(floor(S/4.),per);
          bool stair=T==1.&&nn>3.5&&c==floor(nn*.5); bool balc=big&&L>6.5&&!stair&&mod(c+ph,per)<.5&&fl>.5; bool bath=!balc&&!stair&&T<2.&&kind<.24;
          bool pil=T==1.&&mod(S,4.)==1.&&fl<.5&&L>8.&&!stair; // open ground floor on columns
          float cy=1.5; hw=T==2.?vec2(min(1.15,cw*.38),.8):T==5.?vec2(cw*.4,.72):T==7.?vec2(.42,1.):mod(S,4.)<1.?vec2(.72,.62):mod(S,4.)<2.?vec2(.92,.60):mod(S,4.)<3.?vec2(.60,.70):vec2(.80,.66);
          if(bath){hw=vec2(.32,.36);cy=1.85;} if(balc){hw=vec2(cw*.36,1.08);cy=1.2;} if(stair){hw=vec2(.62,1.16);cy=1.52;dep=.3;} if(pil){hw=vec2(cw*.5-.17,1.34);cy=1.34;dep=3.;}
          float ok=(balc||stair||pil?1.:step(.14,r))*step(1.7,L)*step(q.y+fh*.55,Hh)*step(0.,q.y)*step(cx,nn)*step(0.,cx);
          // colour composition: accent bays, slab lines, ground-floor plinth
          if(big&&!stone){ if(mod(S,3.)<1.&&(stair||balc&&mod(S,2.)<1.))col=mix(col,ac*(.9+.12*grime),.92); if(mod(S,5.)<1.)col=mix(col,ac*(.9+.1*grime),step(q.y,fh)*.9); }
          if(kg&&T==2.){ float gs=step(abs(abs(cx-nn*.5)-nn*.22),max(.5,nn*.1))*step(9.,L); col=mix(col,(stone?vec3(.56,.57,.57):vec3(.27,.29,.31))*(.92+.1*grime),gs); } else if(T==2.){ float band=step(.5,fract(sd*3.))*step(abs(fract(cx/3.)-.5),.17); col=mix(col,ac*(.9+.1*grime),band*.9); }
          if(big&&fl>.5){ float slab=bx(vec2(0.,p.y),vec2(0.,.05),vec2(9.,T==2.?.10:.035),fw); col=mix(col,T==2.?vec3(.88,.87,.85):col*.86,slab*(mod(S,7.)<4.?1.:0.)); }
          if(T==5.){ vec3 a5=hs(vec2(sd,2.))<.33?vec3(.75,.45,.24):hs(vec2(sd,2.))<.66?vec3(.30,.48,.62):vec3(.52,.60,.38); col=mix(col,a5*.85,bx(p,vec2(0.,.42),vec2(cw*.4,.30),fw)*ok*.85); }
          if(stair)col=mix(col,col*.9,bx(p,vec2(0.),vec2(1.15,9.),fw));
          lp=p-vec2(0.,cy); win=bx(lp,vec2(0),hw,fw)*ok; float dd=min(dep,.45/max(max(fw.x,fw.y)*8.,.15)); vec2 l2=lp+pv*(pil?dep:min(dd,dep)); float in2=pil?1.:bx(l2,vec2(0),hw,fw); rev=win*(1.-in2);
          // sill, lintel shadow line and drip stains
          if(!pil&&!stair){ float sill=bx(lp,vec2(0.,-hw.y-.045),vec2(hw.x+.09,.045),fw)*ok*(balc?0.:1.); col=mix(col,vec3(.86,.85,.82),sill*.85); float dr=bx(lp,vec2(0.,-hw.y-.55),vec2(hw.x+.02,.45),vec2(.12,.35))*ok*(balc?0.:1.); col*=1.-(.05+.16*smoothstep(.45,.8,vn(vec2(q.x*9.,q.y*.5))))*dr*fade; }
          vec2 lq=l2; float sh=hs(cell+sd*31.); float wn=win*in2; float lsh=s3.z>.02&&!pil?1.-bx(lp+ps*dep,vec2(0),hw,fw+.01):0.; 
          if(pil){ vec2 h=q+pv*3.; float fl0=step(h.y,0.); vec3 bw=mix(vec3(.60,.58,.54),vec3(.42,.40,.37),step(.8,fract(h.x/3.3)))*(.8+.3*vn(h)); float tf=clamp(-q.y/min(pv.y,-1e-3),0.,3.)/3.; col=mix(col,mix(bw*.72,vec3(.66,.63,.58)*mix(.95,.68,tf),fl0),win); win=0.;rev=0.;wn=0.; }
          else {
            // roller shutters and slats, set just inside the opening
            float shp=T==2.?.72:.42; if(T<=2.&&!stair&&!bath&&sh>shp){ float k=(sh-shp)/(1.-shp); float drop=k>.62?.97:.22+.55*hs(cell+7.); float s1=wn*step(hw.y-2.*hw.y*drop,l2.y); float sl=.74+.30*smoothstep(0.,.5,fract((q.y+pv.y*.1)*16.)); vec3 sc=mod(S,5.)<3.?vec3(.90,.885,.85):mod(S,5.)<4.?vec3(.62,.57,.50):vec3(.72,.73,.74); col=mix(col,sc*mix(.9,sl,1.-smoothstep(.02,.07,fw.y))*(1.-.5*lsh),s1); wn-=s1; wn=max(wn,0.); }
            float mw=stair?.03:.028; float npan=balc?hw.x*.5:hw.x; float mul=(1.-smoothstep(mw,mw+fw.x,abs(abs(l2.x)-(balc?npan:0.))))*(bath?0.:1.); if(balc)mul=max(mul,1.-smoothstep(mw,mw+fw.x,abs(l2.x))); if(stair)mul=max(mul,1.-smoothstep(.03,.03+fw.y,abs(abs(l2.y)-.4))); float ed=1.-bx(l2,vec2(0),hw-.055,fw); frame=wn*max(mul,ed);
            col=mix(col,base*mix(.52,.86,step(0.,-l2.y-hw.y*.98))*(1.-.35*step(hw.y,l2.y)),rev);
          }
          lp=l2; win=wn; R=vec2(max(hw.x+.2,1.5),1.35); if(balc)R.y=1.2;
          if(T==2.&&fl<.5||T==1.&&fl<.5&&!pil){ float mid=abs(q.x-L*.5); if(L>9.&&mid<1.75&&q.y<2.75&&q.y>0.&&(T==2.||stair||nn<3.5)){ rev=0.;frame=0.;win=0.; col=(T==2.?ac:vec3(.78,.74,.68))*.85; if(mid<1.2&&q.y<2.45){ win=1.; lp=vec2(q.x-L*.5,q.y-1.22)+pv*.12; hw=vec2(1.2,1.22); frame=step(1.12,abs(lp.x))+step(1.14,abs(lp.y))+step(abs(lp.x),.04); frame=min(frame,1.); cell=vec2(77.,0.); R=vec2(2.6,1.25); } } }
          if(T==0.&&fl<.5&&L>6.){ float dx=abs(q.x-L*.72); if(dx<.62&&q.y<2.25&&q.y>0.){ win=0.;frame=0.;rev=0.; vec2 dq=vec2(q.x-L*.72,q.y)+pv*.1; vec3 dc=mod(S,3.)<1.?vec3(.42,.27,.17):mod(S,3.)<2.?vec3(.80,.79,.76):vec3(.26,.31,.36); float pn=bx(vec2(abs(dq.x)-.0,abs(dq.y-1.12)-.5),vec2(0),vec2(.33,.36),vec2(.012)); col=abs(dq.x)>.5||dq.y>2.14?vec3(.80,.78,.74)*.8:dc*(.88+.14*pn); } }
        } else if(T==4.){
          float cw=6.5,nn=max(1.,floor(L/cw)); cw=L/nn; float cx=q.x/cw; vec2 p=vec2((fract(cx)-.5)*cw,q.y); cell=vec2(floor(cx),0.); vec3 wc=mod(S,4.)<1.?vec3(.86,.84,.80):mod(S,4.)<2.?vec3(.72,.70,.67):mod(S,4.)<3.?vec3(.85,.78,.67):vec3(.60,.62,.64); vec2 pb=q/vec2(1.2,.6); float jn=smoothstep(0.,.02,fract(pb.x))*smoothstep(0.,.03,fract(pb.y)); col=wc*(.9+.07*grime+.05*hs(floor(pb))*near)*mix(1.,mix(.8,1.,jn),near); 
          float k=hs(cell+sd*41.); if(L>4.){ 
            vec3 fc=k<.2?vec3(.75,.16,.13):k<.4?vec3(.13,.30,.55):k<.55?vec3(.93,.92,.90):k<.7?vec3(.10,.42,.33):k<.85?vec3(.16,.16,.17):vec3(.90,.68,.16); float fas=bx(p,vec2(0.,3.32),vec2(cw*.47,.36),fw); col=mix(col,fc*(.92+.1*grime),fas); col*=1.-.4*bx(p,vec2(0.,2.9),vec2(cw*.47,.05),vec2(.03)); 
            hw=vec2(cw*.44,1.34); lp=p-vec2(0.,1.46); win=bx(lp,vec2(0),hw,fw); vec2 l2=lp+pv*.22; float in2=bx(l2,vec2(0),hw,fw); rev=win*(1.-in2); float wn=win*in2; float lsh=s3.z>.02?1.-bx(lp+ps*.22,vec2(0),hw,fw+.01):0.;
            if(hs(cell+sd*17.)<.22){ float sl=.80+.24*smoothstep(0.,.5,fract(l2.y*9.)); col=mix(col,(k<.5?vec3(.66,.68,.69):vec3(.80,.78,.72))*mix(.9,sl,fade)*(1.-.45*lsh),wn); wn=0.; }
            else { float dv=fract((l2.x+hw.x)/1.45); float mm=step(dv,.035)+step(.965,dv); frame=wn*min(1.,mm+step(abs(l2.y-.78),.035)+step(l2.y,-1.22)); }
            col=mix(col,wc*.55,rev); lp=l2; win=wn; shopT=1.; R=vec2(cw*.5,1.5); }
          if(Hh>6.&&q.y>4.){ float dn=Hh-1.-q.y,c2=q.x/2.6,f2=floor(dn/3.05); vec2 p2=vec2((fract(c2)-.5)*2.6,1.5-(dn-f2*3.05)); hw=vec2(.95,.72); float o2=step(0.,dn)*step(4.9,Hh-1.-f2*3.05-1.5)*step(1.,c2)*step(c2+1.,floor(L/2.6)); float w0=bx(p2,vec2(0),hw,fw)*o2; vec2 l2=p2+pv*.14; float in2=bx(l2,vec2(0),hw,fw); if(w0>.0){ rev=w0*(1.-in2); col=mix(col,wc*.55,rev); win=w0*in2; lp=l2; cell=vec2(floor(c2),f2+2.); frame=win*max(step(abs(l2.x),.03),1.-bx(l2,vec2(0),hw-.05,fw)); shopT=0.; R=vec2(1.3,1.35);} }
        } else if(T==6.){ float r=fract(q.x*5.); if(mod(S,3.)<1.){ col=mix(vec3(.62,.6,.56),vec3(.5,.42,.34),step(.5,sd))*(.85+.15*mix(.5,step(.5,r),fade)); } else { vec2 b=vec2(q.x/.4+mod(floor(q.y/.2),2.)*.5,q.y/.2); vec2 f=fract(b); float jn=smoothstep(0.,.04,f.x)*smoothstep(0.,.07,f.y); col=vec3(.70,.68,.64)*(.86+.12*hs(floor(b))*near+.1*grime)*mix(1.,mix(.78,1.,jn),near); } }
        else if(T==3.){ float r=fract(q.x*2.5); vec3 c1=hs(vec2(sd,9.))<.5?vec3(.82,.82,.80):hs(vec2(sd,4.))<.5?vec3(.62,.66,.70):vec3(.76,.72,.64); col=c1*(.94+.10*mix(.5,smoothstep(.1,.3,r)-smoothstep(.7,.9,r),fade))*(.88+.16*grime); col*=1.-.16*streak*smoothstep(Hh-5.,Hh,q.y); fN.x=(smoothstep(.1,.3,r)-smoothstep(.7,.9,r)-.5)*.3*near; col=mix(col,hs(vec2(sd,1.))<.4?vec3(.12,.25,.45):hs(vec2(sd,1.))<.7?vec3(.5,.14,.1):vec3(.25,.3,.28),step(Hh-1.1,q.y)*.85); fR=.55;
          float cw=7.,nn=max(1.,floor(L/cw));cw=L/nn;float cx=q.x/cw;vec2 p=vec2((fract(cx)-.5)*cw,q.y);cell=vec2(floor(cx),0.);float k=hs(cell+sd*13.); if(L>8.){ if(k<.4){float d=bx(p,vec2(0.,1.9),vec2(1.7,1.9),fw);float sl=.8+.2*step(.5,fract(q.y*6.));col=mix(col,vec3(.56,.58,.60)*mix(.9,sl,fade),d);col*=1.-.35*(bx(p,vec2(0.,1.95),vec2(1.85,2.02),fw)-d);} hw=vec2(cw*.4,.45); lp=vec2(p.x,q.y-Hh+2.4); win=bx(lp,vec2(0),hw,fw)*step(6.,Hh); frame=win*step(fract((lp.x+hw.x)/1.2),.05); R=vec2(cw*.5,1.2); } }
        else if(T==8.){ // Intel, after an aerial photo: ribbed grey halls, white offices with long dark window strips
          if(mod(S,2.)>.5){ float r=fract(q.x*1.2); col=vec3(.42,.455,.45)*(.94+.05*hs(vec2(floor(q.x/9.),floor(q.y/7.))))*mix(1.,.86+.14*smoothstep(0.,.3,r),fade); float jn=smoothstep(0.,.02,fract(q.y/7.)); col*=mix(.75,1.,mix(1.,jn,fade)); col=mix(col,vec3(.62,.65,.64),step(Hh-2.2,q.y)); col=mix(col,vec3(.70,.71,.69),step(q.y,2.6)); fR=.5; }
          else { float f=fract(q.y/4.6)*4.6; float jn=smoothstep(0.,.015,fract(q.x/3.)); col=vec3(.86,.86,.835)*(.95+.05*n4)*mix(.86,1.,mix(1.,jn,fade)); float edge=step(2.,q.x)*step(q.x,L-2.); float wn=bx(vec2(0.,f),vec2(0.,2.4),vec2(9.,.75),fw)*edge*step(q.y,Hh-2.); float mul=step(.05,fract(q.x/1.5)); vec3 gl=mix(vec3(.16,.21,.24),vec3(.30,.38,.43),hs(vec2(floor(q.x/1.5),floor(q.y/4.6))))*mix(1.,.6+.4*mul,near); col=mix(col,gl,wn); fR=mix(.7,.12,wn); fM=.25*wn; fE=vec3(1.,.86,.62)*wn*step(.45,hs(vec2(floor(q.x/6.),floor(q.y/4.6)+3.)))*uNight*.8; } }
        // glass: sky reflection over a parallax room, some with curtains
        if(win>.001){ float cur=hs(cell+sd*19.); vec3 rm=room(lp,R,shopT>.5?6.:4.2,ray,cur*41.+sd*7.,shopT); if(shopT<.5&&cur>.52){ float side=cur>.8?1.:step(.45,abs(lp.x)/hw.x); vec3 cc=mix(vec3(.90,.87,.80),vec3(.70,.62,.55),step(.9,cur)); rm=mix(rm,cc*(.82+.2*sin(lp.x*38.)*near),side); }
          vec3 g=mix(vec3(.26,.31,.34),rm*(shopT>.5?.62:.40),near*.75+.25*fade*.6); col=mix(col,g,win); fR=mix(fR,.05,win); fM=win*(shopT>.5?.16:.30);
          float on=step(shopT>.5?.25:.56,hs(cell*1.7+sd*53.+floor(uT/97.+cur*9.))); vec3 lc=mix(vec3(1.,.72,.38),vec3(.92,.92,1.),step(.72,cur)); fE=rm*1.25*lc*win*on*uNight*(shopT>.5?1.2:.95)+(shopT>.5?rm*vec3(1.,.95,.86)*win*.10*(1.-uNight):vec3(0)); }
        frame=clamp(frame,0.,1.); gGl=win*(1.-frame); col=mix(col,mod(S,5.)<4.?vec3(.86,.86,.85):vec3(.28,.27,.26),frame*.95); fR=mix(fR,.45,frame); fM*=1.-frame; fE*=1.-frame;
        col*=1.-.16*exp(-max(q.y,0.)*1.6);
      }
      vec3 wt=vec3(1.); if(wl>=0.){ float un=up>.35?1.:clamp(1.-win-frame-rev*.5,0.,1.); vec2 k=vec2(1.,-1.)/wz; vec3 a=textureGrad(uWC,vec3(q*k+sd*7.,wl),qx*k,qy*k).rgb*2.; vec4 b=textureGrad(uWN,vec3(q*k+sd*7.,wl),qx*k,qy*k); if(wl!=3.)a*=mix(vec3(1.),textureGrad(uWC,vec3(q*k*.23+sd*3.,1.),qx*k*.23,qy*k*.23).rgb*2.,.55);
        wt=mix(vec3(1.),a,wk*un); fN.xy+=(b.xy*2.-1.)*wb*un; fR=mix(fR,wl==2.?clamp(b.z*.6,.3,.7):wl==3.?clamp(b.z*.8,.4,.9):clamp(b.z*1.1,.55,1.),un*.85); wt=pow(wt,vec3(wl>=2.&&wl<4.?1.3:1.15)); }
      diffuseColor.rgb=pow(col*vec3(1.02,.995,.95),vec3(1.75))*wt*(1.-uWet*.18); diffuseColor.rgb=min(diffuseColor.rgb,vec3(.74,.73,.71));
      fE=pow(fE,vec3(1.3));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor=fR;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor=fM;')
      .replace('#include <normal_fragment_maps>', 'if(fN.x!=0.||fN.y!=0.)normal=normalize(normal+(viewMatrix*vec4(normalize(vec3(-vWN.z,1e-4,vWN.x))*fN.x+vec3(0.,1.,0.)*fN.y,0.)).xyz);')
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\nif(gGl>.01){ vec3 rr=inverseTransformDirection(reflect(-normalize(vViewPosition),normal),viewMatrix); radiance*=mix(1.,skl(rr)*1.9,gGl); }').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance+=fE;');
  };
  m.customProgramCacheKey = () => 'facade'; return m;
}
