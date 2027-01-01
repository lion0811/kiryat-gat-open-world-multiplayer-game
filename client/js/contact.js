// Contact shadows: the soft darkness right under cars and people, where no light gets in. Cheap enough for a phone.
import * as THREE from 'three'; import { cars } from './vehicle.js'; import { people } from './people.js'; import { parkedNear } from './world/props.js'; import { TYPES } from './cars.js'; import { env } from './world/sky.js';
let im; const m = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), off = new THREE.Vector3();
export function initContact(scene) { const g = new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2); im = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, uniforms: { a: { value: .7 } },
    vertexShader: 'varying vec2 v; varying float d; void main(){ v=uv*2.-1.; vec4 e=modelViewMatrix*instanceMatrix*vec4(position,1.); d=-e.z; gl_Position=projectionMatrix*e; }',
    fragmentShader: 'varying vec2 v; varying float d; uniform float a; void main(){ vec2 k=1.-smoothstep(vec2(.45),vec2(1.),abs(v)); gl_FragColor=vec4(0.,0.,0.,a*k.x*k.y*(1.-smoothstep(40.,60.,d))); }' }), 160); im.frustumCulled = false; im.renderOrder = 1; im.count = 0; scene.add(im); }
const put = (w, l) => { if (im.count < 160) { s.set(w, 1, l); im.setMatrixAt(im.count++, m.compose(p, q, s)); } };
export function updateContact(x, z) { im.count = 0; const near = o => (o.x - x) ** 2 + (o.z - z) ** 2 < 3600;
  for (const c of cars) if (near(c.g.position) && c.g.visible) { q.copy(c.g.quaternion); p.copy(c.g.position).add(off.set(0, .035, 0).applyQuaternion(q)); put(c.T.W * 1.3, c.T.L * 1.16); }
  parkedNear(x, z, 58, c => { const T = TYPES[c.k]; if (!T) return; q.setFromAxisAngle(up, c.a); p.set(c.x, (c.y0 ?? c.y) + .035, c.z); put(T.W * 1.3, T.L * 1.16); });
  q.identity(); for (const o of people) if (o.g.visible && near(o.g.position) && o.g.parent) { p.copy(o.g.position); p.y += .03; put(.95, .95); }
  im.instanceMatrix.needsUpdate = true; im.visible = im.count > 0; im.material.uniforms.a.value = .72 - env.night * .2; }
