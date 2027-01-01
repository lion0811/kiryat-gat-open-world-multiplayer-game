// Image pipeline: temporal anti-aliasing and upscaling, soft shadows, ambient occlusion, volumetric sunlight, planar reflection, bloom, motion blur, colour grade.
import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js'; import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { U } from './world/materials.js'; import { env, sunLight } from './world/sky.js';

/* Soft shadows: estimate how far the caster is, then blur by that distance (a pole's shadow is crisp at its
   foot and soft at its tip). The light looks 610 m deep; texels are about 0.1 m. Radius below 1.5 keeps the cheap filter. */
{ const k = 'shadowmap_pars_fragment', s = THREE.ShaderChunk[k], a = s.indexOf('shadow = (', s.indexOf('float phi = interleavedGradientNoise')), end = ') * 0.2;', b = s.indexOf(end, a) + end.length; if (a > 0 && b > a) THREE.ShaderChunk[k] = s.slice(0, a) + `
  phi += fract( floor( fract( ( shadowRadius + 0.0002 ) * 100.0 ) * 10.0 ) * 0.61803 ) * 6.2832; // the frame number is hidden in the radius: noise that changes every frame averages out
  if ( shadowRadius < 1.5 ) { ${s.slice(a, b)} } else {
    float blk = 0.0; for ( int i = 0; i < 3; i ++ ) { vec2 o = vogelDiskSample( i, 3, phi ) * texelSize * 4.0; blk += 3.0 - texture( shadowMap, vec3( shadowCoord.xy + o, shadowCoord.z - 0.0035 ) ) - texture( shadowMap, vec3( shadowCoord.xy + o, shadowCoord.z - 0.011 ) ) - texture( shadowMap, vec3( shadowCoord.xy + o, shadowCoord.z - 0.030 ) ); }
    vec2 pr = texelSize * shadowRadius * ( 0.45 + blk / 9.0 * 2.6 ); shadow = 0.0; for ( int i = 0; i < 10; i ++ ) shadow += texture( shadowMap, vec3( shadowCoord.xy + vogelDiskSample( i, 10, phi ) * pr, shadowCoord.z ) ); shadow *= 0.1; }` + s.slice(b); }

const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,1.,1.);}';
const IGN = 'uniform float uFr;float ign(vec2 p){p+=5.588238*uFr;return fract(52.9829189*fract(dot(p,vec2(.06711056,.00583715))));}';
const mat = (fragmentShader, uniforms, defines = {}) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader, uniforms, defines, depthTest: false, depthWrite: false, toneMapped: false });
const u = value => ({ value });

export class Fx {
  constructor(ren, scene, cam, o) { // o: ao samples, vol steps, bloom, samples
    this.ren = ren; this.scene = scene; this.cam = cam; this.o = o; this.lite = !o.ao; this.n = 0; this.J = new THREE.Vector2(); this.q = new FullScreenQuad(); this.blur = true; const depth = new THREE.DepthTexture(4, 4, THREE.UnsignedIntType);
    this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: o.msaa, depthTexture: depth }); const half = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false }); this.a = half(); this.b = half(); this.ia = half(); this.ib = half(); this.c = half(); this.h = [half(), half()]; this.first = true;
    const g = this.g = { uFr: u(0), tH: u(null), uJ: u(new THREE.Vector2()), uIn: u(new THREE.Vector2()), uOut: u(new THREE.Vector2()), uCut: u(1), uSh: u(.5), tC: u(this.rt.texture), tD: u(depth), tA: u(null), tI: u(null), uGI: u(1), uGold: u(0), uSlow: u(0), uP: u(new THREE.Matrix4()), uPI: u(new THREE.Matrix4()), uW: u(new THREE.Matrix4()), uPrev: u(new THREE.Matrix4()), uPx: u(new THREE.Vector2()), uS: u(null), uSM: u(new THREE.Matrix4()), uSun: U.sun, uSC: u(new THREE.Color()), uVol: u(0), uNear: u(6), uMB: u(0), uT: u(0), uNight: U.night, uAO: u(1), uDir: u(new THREE.Vector2()) };
    const VP = 'uniform sampler2D tD;uniform mat4 uP,uPI;uniform vec2 uPx;vec3 vpos(vec2 uv){uv=(floor(uv/uPx)+.5)*uPx;vec4 p=uPI*vec4(vec3(uv,texture2D(tD,uv).r)*2.-1.,1.);return p.xyz/p.w;}';
    this.mA = mat(`${IGN}${VP}uniform sampler2DShadow uS;uniform mat4 uW,uSM;uniform float uVol;varying vec2 vUv;
      void main(){ vec2 vc=(floor(vUv/uPx+.01)+.5)*uPx; vec3 P=vpos(vc); float z=-P.z,ao=0.,far=step(6000.,z),n=ign(gl_FragCoord.xy);
        if(z<140.){ vec2 e=uPx; vec3 l=P-vpos(vc-vec2(e.x,0.)),r=vpos(vc+vec2(e.x,0.))-P,d=P-vpos(vc-vec2(0.,e.y)),t=vpos(vc+vec2(0.,e.y))-P; vec3 N=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(d.z)<abs(t.z)?d:t));
          float R=1.5, sr=clamp(R*uP[1][1]*.5/z,.004,.16), an=n*6.2832; float asp=uP[1][1]/uP[0][0];
          for(int i=0;i<AO;i++){ float f=(float(i)+.5)/float(AO); an+=2.39996; vec2 o=vec2(cos(an)/asp,sin(an))*sr*f; vec3 v=vpos(vc+o)-P; float vv=dot(v,v),vn=dot(v,N)-.012*z*.12-.02; float w=max(1.-vv/(R*R),0.); ao+=w*w*max(vn/sqrt(vv+.0004),0.); }
          ao=clamp(1.-ao*7./float(AO),0.,1.); ao=mix(ao,1.,smoothstep(40.,95.,z)); } else ao=1.;
        float v=0.;
        #if VOL > 0
        if(uVol>0.){ vec3 o=uW[3].xyz, dv=mat3(uW)*normalize(P); float D=min(length(P),120.), st=D/float(VOL),t=st*n; for(int i=0;i<VOL;i++){ vec3 p=o+dv*t; vec3 s=(uSM*vec4(p,1.)).xyz; float lit=(s.x<0.||s.x>1.||s.y<0.||s.y>1.||s.z>1.)?1.:texture(uS,vec3(s.xy,s.z-.001)); v+=lit*exp(-t*.012); t+=st; } v*=st/60.; }
        #endif
        gl_FragColor=vec4(ao,v,min(z,6000.),1.); }`, g, { AO: o.ao || 1, VOL: o.vol });
    this.mB = mat(`uniform sampler2D tA;uniform vec2 uDir;varying vec2 vUv;void main(){vec4 c=texture2D(tA,vUv);vec2 s=c.rg;float w=1.;for(int i=-3;i<=3;i++){if(i==0)continue;vec4 q=texture2D(tA,vUv+uDir*float(i));float k=exp(-abs(q.b-c.b)*4./(1.+c.b*.06));s+=q.rg*k;w+=k;}gl_FragColor=vec4(s/w,c.b,1.);}`, g);
    // screen-space global illumination: light leaving nearby surfaces lands on this one, taking their colour
    this.mI = mat(`${IGN}${VP}uniform sampler2D tC;varying vec2 vUv;
      void main(){ vec2 vc=(floor(vUv/uPx+.01)+.5)*uPx; vec3 P=vpos(vc); float z=-P.z; vec3 gi=vec3(0.); if(z<90.){ vec2 e=uPx; vec3 l=P-vpos(vc-vec2(e.x,0.)),r=vpos(vc+vec2(e.x,0.))-P,d=P-vpos(vc-vec2(0.,e.y)),t=vpos(vc+vec2(0.,e.y))-P; vec3 N=normalize(cross(abs(l.z)<abs(r.z)?l:r,abs(d.z)<abs(t.z)?d:t));
          float R=4.5, sr=clamp(R*uP[1][1]*.5/z,.02,.34), an=ign(gl_FragCoord.xy+17.)*6.2832, asp=uP[1][1]/uP[0][0];
          for(int i=0;i<GI;i++){ float f=(float(i)+ign(gl_FragCoord.yx))/float(GI); an+=2.39996; vec2 q=vc+vec2(cos(an)/asp,sin(an))*sr*sqrt(f); if(q.x<0.||q.x>1.||q.y<0.||q.y>1.)continue; vec3 v=vpos(q)-P; float dd=length(v)+.05; vec3 w=v/dd; gi+=min(texture2D(tC,q).rgb,vec3(3.))*max(dot(w,N)-.05,0.)*max(0.,1.-dd/(R*1.3)); }
          gi*=3.2/float(GI)*(1.-smoothstep(55.,90.,z)); } gl_FragColor=vec4(gi,min(z,6000.)); }`, g, { GI: o.gi || 1 });
    this.mJ = mat(`uniform sampler2D tA;uniform vec2 uDir;varying vec2 vUv;void main(){vec4 c=texture2D(tA,vUv);vec3 s=c.rgb;float w=1.;for(int i=-4;i<=4;i++){if(i==0)continue;vec4 q=texture2D(tA,vUv+uDir*float(i)*1.5);float k=exp(-abs(q.a-c.a)*3./(1.+c.a*.06));s+=q.rgb*k;w+=k;}gl_FragColor=vec4(s/w,c.a);}`, g);
    const SRC = 'uniform sampler2D tI;uniform float uGI;uniform sampler2D tC,tA;uniform vec3 uSC;uniform float uAO;vec3 src(vec2 uv){vec3 c=min(texture2D(tC,uv).rgb,vec3(60.));vec4 a=texture2D(tA,uv);float l=dot(c,vec3(.3,.59,.11));float o=mix(1.,a.r,uAO*mix(1.,.45,smoothstep(.2,1.4,l)));float m=max(c.r,max(c.g,c.b));vec3 alb=mix(vec3(.5),c/(m+.02),.6)*smoothstep(0.,.05,m)*.55;c+=texture2D(tI,uv).rgb*alb*uGI*step(a.b,5000.);return c*mix(vec3(o),vec3(1.),vec3(.10,.05,0.)*(1.-o))+uSC*a.g;}';
    this.mC = mat(SRC + 'varying vec2 vUv;void main(){gl_FragColor=vec4(src(vUv),1.);}', g);
    /* Every frame looks through a slightly shifted pixel grid; the shifted pictures are gathered in a history at full screen resolution.
       Old colours are found again through the depth and the previous camera, and clipped to what this frame shows nearby. */
    this.mT = mat(`${VP}uniform sampler2D tC,tH;uniform mat4 uW,uPrev;uniform vec2 uJ,uIn,uOut;uniform float uCut,uNear;varying vec2 vUv;
      vec3 tm(vec3 c){c=max(c,vec3(0.));return c/(1.+max(c.r,max(c.g,c.b)));} vec3 yc(vec3 c){return vec3(dot(c,vec3(.25,.5,.25)),.5*(c.r-c.b),dot(c,vec3(-.25,.5,-.25)));} vec3 cy(vec3 c){float t=c.x-c.z;return vec3(t+c.y,c.x+c.z,t-c.y);}
      vec3 hist(vec2 uv){ vec2 p=uv*uOut,t=floor(p-.5)+.5,f=p-t,w0=f*(-.5+f*(1.-.5*f)),w1=1.+f*f*(-2.5+1.5*f),w2=f*(.5+f*(2.-1.5*f)),w3=f*f*(-.5+.5*f),w=w1+w2,a=(t-1.)/uOut,b=(t+w2/w)/uOut,c=(t+2.)/uOut;
        vec4 s=vec4(texture2D(tH,vec2(b.x,a.y)).rgb,1.)*w.x*w0.y+vec4(texture2D(tH,vec2(a.x,b.y)).rgb,1.)*w0.x*w.y+vec4(texture2D(tH,b).rgb,1.)*w.x*w.y+vec4(texture2D(tH,vec2(c.x,b.y)).rgb,1.)*w3.x*w.y+vec4(texture2D(tH,vec2(b.x,c.y)).rgb,1.)*w.x*w3.y; return max(s.rgb/s.a,vec3(0.)); }
      vec3 clipTo(vec3 h,vec3 m,vec3 e){ vec3 d=h-m,a=abs(d/max(e,vec3(1e-4))); float k=max(a.x,max(a.y,a.z)); return k>1.?m+d/k:h; }
      void main(){ vec2 px=1./uIn, q=vUv*uIn+uJ, c0=floor(q)+.5; vec3 m1=vec3(0.),m2=vec3(0.),sum=vec3(0.),lo=vec3(9.),hi=vec3(-9.); vec3 sw=vec3(0.); float ws=0.,wt=0.,near=0.,zd=1.; vec2 bd=c0;
        for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){ vec2 p=c0+vec2(float(i),float(j)); vec3 c=yc(tm(texture2D(tC,p*px).rgb)); vec2 d=p-q; float w=exp(-2.4*dot(d,d)); sum+=c*w; ws+=w; { float v=exp(-.75*dot(d,d)); sw+=c*v; wt+=v; } near=max(near,w); m1+=c; m2+=c*c; lo=min(lo,c); hi=max(hi,c); float z=texture2D(tD,p*px).r; if(z<zd){zd=z;bd=p;} }
        vec3 cur=clamp(sum/ws,lo,hi); m1/=9.; vec3 sd=sqrt(max(m2/9.-m1*m1,vec3(0.)));
        vec3 P=vpos(bd*px); vec4 w=uPrev*(uW*vec4(P,1.)); vec2 vel=(bd-uJ)*px-(w.xy/w.w*.5+.5); vec2 hu=vUv-vel; vec3 o; float cut=uCut;
        if(cut>.5||hu.x<0.||hu.x>1.||hu.y<0.||hu.y>1.||w.w<0.) o=sw/wt; else { vec3 h=yc(hist(hu)); if(-P.z<uNear*1.4){ vec3 h0=yc(hist(vUv)); if(dot(abs(h0-m1),vec3(1.))<dot(abs(h-m1),vec3(1.)))h=h0; } // the followed player or car stands still on the screen
          float mv=length(vel*uOut); vec3 e=sd*mix(1.6,1.,min(1.,mv*.12))+.003, k=clipTo(h,m1,e); float off=min(1.,length(h-k)*7.); float a=mix(.035,.13,near)*mix(1.,1.7,min(1.,mv*.06)); a=max(a,off*.65); o=mix(k,mix(cur,sw/wt,off),clamp(a,0.,1.)); }
        gl_FragColor=vec4(max(cy(o),vec3(0.)),1.); }`, g);
    const F = this.mF = mat(`${IGN}${VP}uniform sampler2D tC;uniform vec2 uOut;uniform float uSh;vec3 un(vec3 c){return c/max(1.-max(c.r,max(c.g,c.b)),.012);}vec3 src(vec2 uv){return un(texture2D(tC,uv).rgb);}
      vec3 crisp(vec2 uv){ vec2 e=1./uOut; vec3 c=texture2D(tC,uv).rgb,a=texture2D(tC,uv+vec2(e.x,0.)).rgb,b=texture2D(tC,uv-vec2(e.x,0.)).rgb,d=texture2D(tC,uv+vec2(0.,e.y)).rgb,f=texture2D(tC,uv-vec2(0.,e.y)).rgb; vec3 lo=min(c,min(min(a,b),min(d,f))),hi=max(c,max(max(a,b),max(d,f))); return un(clamp(c+(c*4.-a-b-d-f)*.25*uSh,lo*.92,min(hi*1.06,vec3(.99)))); }
      uniform mat4 uW,uPrev;uniform float uNear,uMB,uT,uNight,uGold,uSlow;varying vec2 vUv;
      void main(){ vec3 c=crisp(vUv);
        if(uMB>0.){ vec3 P=vpos(vUv); vec4 w=uPrev*(uW*vec4(P,1.)); vec2 v=(vUv-(w.xy/w.w*.5+.5))*uMB*smoothstep(uNear,uNear*1.7,-P.z); float l=length(v); v*=min(1.,.03/max(l,1e-5)); if(l>.0012){ float n=ign(gl_FragCoord.xy); for(int i=0;i<7;i++)c+=src(vUv+v*((float(i)+n)/7.-.5)); c/=8.; } }
        gl_FragColor=vec4(c,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        vec3 g=clamp(gl_FragColor.rgb,0.,1.); float l=dot(g,vec3(.2126,.7152,.0722)); // grade: warm highlights, cool shadows, gentle S curve
        g=mix(g,g*g*(3.-2.*g),.36*smoothstep(.0,.3,l)+.04); g*=mix(vec3(.96,.995,1.035),vec3(1.05,1.01,.93),smoothstep(.06,.75,l)); l=dot(g,vec3(.2126,.7152,.0722)); g=mix(vec3(l),g,mix(1.17,1.02,uNight)); g=g*.985+.006; { float h=smoothstep(.25,.9,l); g=mix(g,g*mix(vec3(1.01,.995,1.),vec3(1.07,1.01,.88),h)+vec3(.012,.006,.004)*(1.-h),uGold); } if(uSlow>0.){ l=dot(g,vec3(.2126,.7152,.0722)); g=mix(g,mix(vec3(l),g,.55)*vec3(.95,1.,1.07),uSlow); vec2 e=vUv-.5; g*=1.-dot(e,e)*.9*uSlow; }
        vec2 q=vUv-.5; g*=1.-dot(q,q)*.36; g+=(fract(sin(dot(gl_FragCoord.xy+uT*61.,vec2(12.9898,78.233)))*43758.5453)-.5)*.016; gl_FragColor=vec4(g,1.); }`, g); F.toneMapped = true;
    if (o.bloom) this.bl = new UnrealBloomPass(new THREE.Vector2(256, 256), .26, .65, .92);
    this.prev = new THREE.Matrix4(); this.pp = new THREE.Vector3(1e9, 0, 0); this.vp = new THREE.Matrix4();
  }
  /** w, h in CSS pixels; pr: screen pixels per CSS pixel; k: share of them that is really drawn, the rest comes from earlier frames. */
  setSize(w, h, pr, k = 1) { const W = Math.max(4, w * pr | 0), H = Math.max(4, h * pr | 0); w = Math.max(4, Math.round(W * k)); h = Math.max(4, Math.round(H * k)); this.rt.setSize(w, h); this.c.setSize(w, h); this.bl?.setSize(w, h); for (const t of [this.a, this.b, this.ia, this.ib]) t.setSize(w >> 1, h >> 1); for (const t of this.h) if (t.width !== W || t.height !== H) { t.setSize(W, H); this.first = true; } this.g.uPx.value.set(1 / w, 1 / h); this.g.uIn.value.set(w, h); this.g.uOut.value.set(W, H); this.g.uSh.value = .45 + (1 - k) * .7; this.nj = Math.min(32, Math.ceil(8 / (k * k))); }
  pass(m, rt) { this.q.material = m; this.ren.setRenderTarget(rt); this.q.render(this.ren); }
  render(dt, near) {
    const { ren, g, cam } = this, n = ++this.n, j = g.uJ.value.set(halton(n % this.nj + 1, 2) - .5, halton(n % this.nj + 1, 3) - .5), E = cam.projectionMatrix.elements, e8 = E[8], e9 = E[9]; this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse.copy(cam.matrixWorld).invert()); g.uFr.value = n % 64; sunLight.shadow.radius = Math.round(sunLight.shadow.radius * 100) / 100 + (n % 8) * .001;
    E[8] -= 2 * j.x / this.rt.width; E[9] -= 2 * j.y / this.rt.height; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); ren.setRenderTarget(this.rt); ren.render(this.scene, cam); const clear = ren.autoClear; ren.autoClear = false;
    g.uP.value.copy(cam.projectionMatrix); g.uPI.value.copy(cam.projectionMatrixInverse); g.uW.value.copy(cam.matrixWorld); E[8] = e8; E[9] = e9; cam.projectionMatrixInverse.copy(cam.projectionMatrix).invert(); this.vp.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    const cut = this.pp.distanceTo(cam.position) > 12; this.pp.copy(cam.position); g.uPrev.value.copy(cut ? this.vp : this.prev); this.prev.copy(this.vp); g.uMB.value = this.blur && !cut && dt > 0 ? Math.min(.9, .0085 / dt) : 0; g.uNear.value = near; g.uT.value = (g.uT.value + dt) % 10;
    const sh = sunLight.shadow, day = 1 - env.night, D = U.sun.value, map = sunLight.castShadow && sh.map?.depthTexture; g.uS.value = map || null; g.uSM.value.copy(sh.matrix); g.uVol.value = map && day > .05 ? 1 : 0;
    // forward scattering: strong when looking towards a low sun, faint at noon
    _f.set(0, 0, -1).applyQuaternion(cam.quaternion); const c = Math.max(-1, Math.min(1, _f.dot(D))), k = .72, hg = (1 - k * k) / Math.pow(1 + k * k - 2 * k * c, 1.5), low = 1 - Math.min(1, Math.max(0, (D.y - .12) / .6)); g.uSC.value.copy(sunLight.color).multiplyScalar(day * (1 - env.cloud * .6) * (.010 + .030 * low + .05 * env.dust) * (.6 + hg * .55) * (1 + env.goldK * 1.1)); g.uGold.value = env.goldK; g.uSlow.value = this.slow || 0;
    g.tC.value = this.rt.texture; if (this.lite) { g.tI.value = blank; g.tA.value = open; } else { this.pass(this.mI, this.ia); for (const [x, y, s, t] of [[1, 0, this.ia, this.ib], [0, 1, this.ib, this.ia]]) { g.tA.value = s.texture; g.uDir.value.set(x / s.width, y / s.height); this.pass(this.mJ, t); } g.tI.value = this.ia.texture; this.pass(this.mA, this.a); for (const [x, y, s, t] of [[1, 0, this.a, this.b], [0, 1, this.b, this.a]]) { g.tA.value = s.texture; g.uDir.value.set(x / s.width, y / s.height); this.pass(this.mB, t); } g.tA.value = this.a.texture; }
    this.pass(this.mC, this.c); if (this.bl) this.bl.threshold = 2.5 / this.ren.toneMappingExposure, this.bl.render(ren, null, this.c, dt, false); const [now, old] = this.h; g.tC.value = this.c.texture; g.tH.value = old.texture; g.uCut.value = cut || this.first ? 1 : 0; this.first = false; this.pass(this.mT, now); this.h.reverse(); g.tC.value = now.texture; this.pass(this.mF, null); ren.autoClear = clear; }
  dispose() { this.rt.depthTexture.dispose(); for (const r of [this.rt, this.a, this.b, this.ia, this.ib, this.c, ...this.h]) r?.dispose(); for (const m of [this.mA, this.mB, this.mI, this.mJ, this.mC, this.mT, this.mF]) m.dispose(); this.bl?.dispose(); this.q.dispose(); }
}
const _f = new THREE.Vector3(), one = (...v) => { const t = new THREE.DataTexture(new Uint8Array(v), 1, 1); t.needsUpdate = true; return t; }, blank = one(0, 0, 0, 0), open = one(255, 0, 0, 255);
const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = i / b | 0; } return r; };

// Mirror image of the city in the ground plane under the player, for wet roads and water.
const black = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1); black.needsUpdate = true; U.rt.value = black;
export class Mirror {
  constructor(ren, scene, cam, scale) { this.ren = ren; this.scene = scene; this.cam = cam; this.k = scale; this.rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.v = new THREE.PerspectiveCamera(); this.n = 0; }
  setSize(w, h, pr) { this.rt.setSize(Math.max(4, w * pr * this.k | 0), Math.max(4, h * pr * this.k | 0)); }
  update(y, on) { if (!on || this.cam.position.y < y + .2) { U.ra.value = 0; U.rt.value = black; return; } U.ra.value = 1; if (this.n++ & 1) return; const { cam, v, ren } = this, p = cam.position; U.rh.value = y;
    const d = new THREE.Vector3(0, 0, -1).applyQuaternion(cam.quaternion); v.position.set(p.x, 2 * y - p.y, p.z); v.up.set(0, 1, 0).applyQuaternion(cam.quaternion); v.up.y *= -1; v.lookAt(p.x + d.x, 2 * y - p.y - d.y, p.z + d.z); v.near = cam.near; v.far = 900; v.fov = cam.fov; v.aspect = cam.aspect; v.updateProjectionMatrix(); v.updateMatrixWorld();
    U.rm.value.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(v.projectionMatrix).multiply(v.matrixWorldInverse);
    const pl = new THREE.Plane(new THREE.Vector3(0, 1, 0), -y - .02).applyMatrix4(v.matrixWorldInverse), c = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), e = v.projectionMatrix.elements, q = new THREE.Vector4((Math.sign(c.x) + e[8]) / e[0], (Math.sign(c.y) + e[9]) / e[5], -1, (1 + e[10]) / e[14]); c.multiplyScalar(2 / c.dot(q)); e[2] = c.x; e[6] = c.y; e[10] = c.z + 1; e[14] = c.w; // oblique near plane: nothing below ground
    v.projectionMatrixInverse.copy(v.projectionMatrix).invert(); U.rt.value = black; const su = ren.shadowMap.autoUpdate; ren.shadowMap.autoUpdate = false; ren.setRenderTarget(this.rt); ren.render(this.scene, v); ren.setRenderTarget(null); ren.shadowMap.autoUpdate = su; U.rt.value = this.rt.texture; }
  dispose() { this.rt.dispose(); U.ra.value = 0; U.rt.value = black; }
}

// Air: dust in the sunlight, drifting leaves, rain drops hitting the ground, and light cones under street lamps.
let air, drops; export function initAir(scene) {
  const n = 420, P = new Float32Array(n * 3), K = new Float32Array(n * 2); for (let i = 0; i < n; i++) { P.set([Math.random() * 30, Math.random() * 9, Math.random() * 30], i * 3); K.set([i < 46 ? 1 : 0, Math.random()], i * 2); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('k', new THREE.BufferAttribute(K, 2));
  air = new THREE.Points(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: u(new THREE.Vector3()), t: u(0), a: u(0), l: u(new THREE.Color()), h: u(600), y0: u(0) }, vertexShader: `attribute vec2 k;uniform vec3 c;uniform float t,h,y0;varying vec2 vK;varying float vF;void main(){vec3 p=position;p.x+=t*mix(.25,.9,k.x)+sin(t*.7+k.y*40.)*.4;p.z+=t*.12+cos(t*.5+k.y*30.)*.4;p.y-=t*mix(.05,.55,k.x);vec3 q=vec3(mod(p.x-c.x,30.)-15.,mod(p.y,9.)+y0,mod(p.z-c.z,30.)-15.);vec4 m=viewMatrix*vec4(q.x+c.x,q.y,q.z+c.z,1.);vK=k;vF=smoothstep(15.,9.,length(q.xz))*smoothstep(.6,2.,-m.z);gl_Position=projectionMatrix*m;gl_PointSize=min(26.,h*mix(.011+.01*k.y,.085,k.x)/-m.z);}`,
    fragmentShader: `uniform float a,t;uniform vec3 l;varying vec2 vK;varying float vF;void main(){vec2 p=gl_PointCoord-.5;float o;vec3 c;if(vK.x>.5){float r=t*(1.+vK.y*2.)+vK.y*20.;p=mat2(cos(r),-sin(r),sin(r),cos(r))*p;p.y*=2.+1.5*sin(t*3.+vK.y*9.);o=step(length(p),.42)*.95;c=mix(vec3(.30,.32,.08),vec3(.45,.24,.07),vK.y)*l*.35;}else{o=smoothstep(.5,.0,length(p))*.30;c=l*.42;}if(o*vF<.02)discard;gl_FragColor=vec4(c,o*vF*a);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }` })); air.frustumCulled = false; scene.add(air);
  const m = 260, Q = new Float32Array(m * 3); for (let i = 0; i < m; i++) Q.set([Math.random() * 24, Math.random(), Math.random() * 24], i * 3); const d = new THREE.BufferGeometry(); d.setAttribute('position', new THREE.BufferAttribute(Q, 3));
  drops = new THREE.Points(d, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { c: u(new THREE.Vector3()), t: u(0), a: u(0), h: u(600) }, vertexShader: 'uniform vec3 c;uniform float t,h;varying float vL;void main(){float s=t*2.2+position.y*7.;vL=fract(s);float i=floor(s);vec3 q=vec3(mod(position.x+i*7.3-c.x,24.)-12.,.03,mod(position.z+i*3.1-c.z,24.)-12.);vec4 m=viewMatrix*vec4(c.x+q.x,c.y+q.y,c.z+q.z,1.);gl_Position=projectionMatrix*m;gl_PointSize=min(30.,h*.16*(.3+vL)/-m.z);}', fragmentShader: 'uniform float a;varying float vL;void main(){vec2 p=gl_PointCoord-.5;p.y*=2.4;float r=length(p)*2.;float o=(1.-smoothstep(.0,.16,abs(r-.75)))*(1.-vL)*a;if(o<.02)discard;gl_FragColor=vec4(.72,.77,.82,o);}' })); drops.frustumCulled = false; scene.add(drops); }
export function updateAir(t, cam, y, px, on) { const s = air.material.uniforms, dry = (1 - env.rain) * (1 - env.night * .85); air.visible = on && dry > .05; s.c.value.copy(cam.position); s.y0.value = y; s.t.value = t % 4000; s.a.value = dry; s.l.value.copy(sunLight.color).multiplyScalar(Math.min(4.6, sunLight.intensity) * .55); s.h.value = px; const d = drops.material.uniforms; drops.visible = on && env.rain > .15; d.c.value.set(cam.position.x, y, cam.position.z); d.t.value = t % 4000; d.a.value = env.rain * .5; d.h.value = px; }
