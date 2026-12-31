// Small geometry builder: merges oriented boxes, cylinders and quads with vertex colours into one buffer.
import * as THREE from 'three';
export class Kit {
  constructor() { this.p = []; this.n = []; this.c = []; this.i = []; }
  tri(a, b, c, col) { const o = this.p.length / 3, ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2]; let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; this.p.push(...a, ...b, ...c); for (let k = 0; k < 3; k++) { this.n.push(nx / l, ny / l, nz / l); this.c.push(...col); } this.i.push(o, o + 1, o + 2); }
  quad(a, b, c, d, col) { this.tri(a, b, c, col); this.tri(a, c, d, col); }
  geom(g, m, col) { const o = this.p.length / 3; g = g.clone(); if (m) g.applyMatrix4(m); const P = g.attributes.position, N = g.attributes.normal; for (let k = 0; k < P.count; k++) { this.p.push(P.getX(k), P.getY(k), P.getZ(k)); this.n.push(N.getX(k), N.getY(k), N.getZ(k)); this.c.push(...col); } if (g.index) for (const v of g.index.array) this.i.push(o + v); else for (let k = 0; k < P.count; k++) this.i.push(o + k); return this; }
  box(x, y, z, w, h, d, col, ry = 0, rx = 0, rz = 0) { return this.geom(new THREE.BoxGeometry(w, h, d), M(x, y, z, ry, rx, rz), col); }
  cyl(x, y, z, r0, r1, h, col, seg = 8, rx = 0, rz = 0, ry = 0) { return this.geom(new THREE.CylinderGeometry(r1, r0, h, seg), M(x, y, z, ry, rx, rz), col); }
  tube(a, b, r, col, seg = 6) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), d = B.clone().sub(A), l = d.length(); const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()); return this.geom(new THREE.CylinderGeometry(r, r, l, seg), new THREE.Matrix4().compose(A.add(B).multiplyScalar(.5), q, new THREE.Vector3(1, 1, 1)), col); }
  build() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3)); g.setIndex(this.i); return g; }
}
const _m = new THREE.Matrix4(), _e = new THREE.Euler();
export function M(x, y, z, ry = 0, rx = 0, rz = 0, s = 1) { return new THREE.Matrix4().makeRotationFromEuler(_e.set(rx, ry, rz, 'YXZ')).scale(new THREE.Vector3(s, s, s)).setPosition(x, y, z); }
export const hex = h => { const c = new THREE.Color(h); return [c.r, c.g, c.b]; };
export const vcMat = (o = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75, metalness: 0, ...o });
