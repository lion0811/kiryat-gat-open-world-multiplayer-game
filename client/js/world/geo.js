// Loads the compiled city and answers spatial questions: height, surface, walls, roads.
import { slabAt, at } from './venues.js'; import { initPlaces, isPaved } from './places.js'; import { initCampus } from './campus.js'; import { planRoads, humpAt } from './roads.js'; import { findRings } from '../traffic.js';
export const BASE = 110;            // metres above sea level mapped to y=0
export const CURB = 0.14;
export const geo = { ready: false };
const HASH = 24;
class Grid { constructor(s = HASH) { this.s = s; this.m = new Map(); }
  add(x0, z0, x1, z1, v) { const s = this.s; for (let i = Math.floor(Math.min(x0, x1) / s); i <= Math.floor(Math.max(x0, x1) / s); i++) for (let j = Math.floor(Math.min(z0, z1) / s); j <= Math.floor(Math.max(z0, z1) / s); j++) { const k = i * 65536 + j; let a = this.m.get(k); if (!a) this.m.set(k, a = []); a.push(v); } }
  at(x, z) { return this.m.get(Math.floor(x / this.s) * 65536 + Math.floor(z / this.s)); }
  near(x, z, r, out = new Set()) { const s = this.s; for (let i = Math.floor((x - r) / s); i <= Math.floor((x + r) / s); i++) for (let j = Math.floor((z - r) / s); j <= Math.floor((z + r) / s); j++) { const a = this.m.get(i * 65536 + j); if (a) for (const v of a) out.add(v); } return out; } }
export { Grid };

// claude.ai serves binary files to some visitors only, so that build ships them as base64 JSON (tools/build_artifact.py)
export async function binary(url, cb) { if (!globalThis.claude?.use) return fetchBytes(url, cb || (() => { })); const t = new TextDecoder().decode(await fetchBytes(url + '.json', cb || (() => { }))), d = JSON.parse(t).d; if (Uint8Array.fromBase64) return Uint8Array.fromBase64(d); const b = atob(d), o = new Uint8Array(b.length); for (let i = 0; i < o.length; i++) o[i] = b.charCodeAt(i); return o; }
/** Tries a download up to five times, with longer and longer pauses. */
export async function retry(f, n = 5) { for (let i = 1; ; i++) try { return await f(i); } catch (e) { if (i >= n) throw e; console.warn('retry', i, String(e)); await new Promise(r => setTimeout(r, 400 * 2 ** i)); } }
const fetchBytes = (url, cb) => retry(() => download(url, cb));
async function download(url, cb) { const ab = new AbortController(); let t; const alive = () => { clearTimeout(t); t = setTimeout(() => ab.abort(new Error(url + ' stalled')), 25000); }; alive(); try { return await read(url, n => { alive(); cb(n); }, ab.signal); } finally { clearTimeout(t); } }
async function read(url, cb, signal) {
  const r = await fetch(url, { signal }); if (!r.ok) throw new Error(url + ' ' + r.status);
  if (!r.body) { const b = new Uint8Array(await r.arrayBuffer()); cb(b.length); return b; }
  const rd = r.body.getReader(), parts = []; let n = 0;
  for (;;) { const { done, value } = await rd.read(); if (done) break; parts.push(value); n += value.length; cb(n); }
  const o = new Uint8Array(n); let k = 0; for (const p of parts) { o.set(p, k); k += p.length; } return o;
}
export async function loadGeo(progress) {
  let a = 0, b = 0; const up = () => progress((a + b) / 10.9e6);
  const [jb, gb] = await Promise.all([fetchBytes('data/world.json', n => { a = n; up(); }), binary('data/ground.bin', n => { b = n; up(); })]);
  const w = JSON.parse(new TextDecoder().decode(jb));
  Object.assign(geo, w); geo.ground = gb.buffer; geo.bounds = w.bounds;
  geo.H = Float32Array.from(w.h.d, v => v / 100 - BASE);
  // roads
  geo.edges = w.edges.map((e, i) => {
    const p = new Float32Array(e[6].length); for (let k = 0; k < p.length; k++) p[k] = e[6][k] / 10;
    const n = p.length / 2, s = new Float32Array(n); for (let k = 1; k < n; k++) s[k] = s[k - 1] + Math.hypot(p[k * 2] - p[k * 2 - 2], p[k * 2 + 1] - p[k * 2 - 1]);
    const c = w.classes[e[2]], ow = !!e[3];
    return { i, a: e[0], b: e[1], cls: c[0], ow, name: e[4] < 0 ? '' : w.names[e[4]], el: !!(e[5] & 1), lift: !!(e[5] & 2), uc: !!(e[5] & 4), tu: !!(e[5] & 8), p, s, n, len: s[n - 1], hw: ow ? c[2] : c[1], lanes: ow ? c[4] : c[3], speed: c[5], drive: c[3] > 0 };
  });
  // the entrance roundabout with the ring lies on the ground; the bridge to Carmei Gat starts to climb only behind it
  const lie = n => { const o = n[2] * Math.max(0, Math.min(1, (Math.hypot(n[0] + 386, n[1] + 867) - 34) / 70)); return o < .26 ? 0 : o; };
  geo.nodes = w.nodes.map((n, i) => ({ i, x: n[0], z: n[1], off: lie(n), sig: n[3], e: [] }));
  for (const e of geo.edges) { geo.nodes[e.a].e.push(e); geo.nodes[e.b].e.push(e); }
  // the ground map has no asphalt under those roads, so their own surface is laid just above the ground; `low` tells which ends join an ordinary road
  for (const e of geo.edges) if (e.el && !e.lift && [e.a, e.b].some(i => w.nodes[i][2] > .25 && Math.hypot(w.nodes[i][0] + 386, w.nodes[i][1] + 867) < 104)) e.low = [w.nodes[e.a][2] < .26, w.nodes[e.b][2] < .26];
  geo.roadGrid = new Grid(48); geo.deckGrid = new Grid(48);
  for (const e of geo.edges) for (let k = 0; k < e.n - 1; k++) { const s = { e, k }; const h = e.hw + 1, ax = e.p[k * 2], az = e.p[k * 2 + 1], bx = e.p[k * 2 + 2], bz = e.p[k * 2 + 3];
    geo.roadGrid.add(Math.min(ax, bx) - h, Math.min(az, bz) - h, Math.max(ax, bx) + h, Math.max(az, bz) + h, s); if (e.el) geo.deckGrid.add(Math.min(ax, bx) - h, Math.min(az, bz) - h, Math.max(ax, bx) + h, Math.max(az, bz) + h, s); }
  // buildings
  geo.walls = new Grid(HASH); geo.bGrid = new Grid(64);
  geo.B = w.buildings.map((b, i) => {
    const rings = b.slice(4).map(r => { const f = new Float32Array(r.length); for (let k = 0; k < f.length; k++) f[k] = r[k] / 10; return f; });
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9, y0 = 1e9, y1 = -1e9; const o = rings[0];
    for (let k = 0; k < o.length; k += 2) { x0 = Math.min(x0, o[k]); x1 = Math.max(x1, o[k]); z0 = Math.min(z0, o[k + 1]); z1 = Math.max(z1, o[k + 1]); const y = height(o[k], o[k + 1]); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const B = { i, t: b[0] === 1 && z1 < -1200 ? 2 : b[0], /* Carmei Gat was built from 2016 on: modern flats */ h: b[1] / 10, seed: b[2], roof: b[3], rings, x0, z0, x1, z1, y0, y1, top: y1 + b[1] / 10 };
    if (B.t === 8) { if (INTEL[i] === undefined) { B.t = 3; B.h = 9 + B.seed % 5; } else { B.seed = B.seed & 254 | INTEL[i]; B.h = INTEL[i] ? 27 : 23; } B.top = y1 + B.h; } // only the chip plants are that tall
    for (const r of rings) { const n = r.length / 2; for (let k = 0; k < n; k++) { const l = (k + 1) % n; const s = [r[k * 2], r[k * 2 + 1], r[l * 2], r[l * 2 + 1], B]; geo.walls.add(s[0], s[1], s[2], s[3], s); } }
    geo.bGrid.add(x0, z0, x1, z1, B); return B;
  });
  geo.chunkIndex = new Map(w.chunks.map(c => [c[0] + ',' + c[1], c]));
  initCampus(); geo.plats = new Grid(16); initPlaces(); geo.posts = new Grid(HASH); // lamps, trunks: [x,z,r]
  for (const k of ['h', 'chunks', 'buildings']) delete geo[k]; geo.rings = findRings(); planRoads(); geo.hx = w.h.x0; geo.hz = w.h.z0; geo.hnx = w.h.nx; geo.hnz = w.h.nz;
  geo.ready = true; return geo;
}
let hx, hz, hnx, hnz, H;
export function height(x, z) {
  if (!H) { H = geo.H; hx = geo.h?.x0 ?? geo.hx; hz = geo.h?.z0 ?? geo.hz; hnx = geo.h?.nx ?? geo.hnx; hnz = geo.h?.nz ?? geo.hnz; }
  let u = (x - hx) / 32, v = (z - hz) / 32; const i = Math.max(0, Math.min(hnx - 2, Math.floor(u))), j = Math.max(0, Math.min(hnz - 2, Math.floor(v))); u -= i; v -= j;
  const o = j * hnx + i, a = H[o], b = H[o + 1], c = H[o + hnx], d = H[o + hnx + 1];
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v);
}
export const smooth = t => t * t * (3 - 2 * t);
const INTEL = { 7755: 1, 7812: 1, 7809: 0, 7854: 0 }; // outlines of the Intel site: 1 grey production hall, 0 white offices
export function deckOff(e, d) { const a = geo.nodes[e.a].off, b = geo.nodes[e.b].off; if (e.lift) return Math.min(a + (6.2 - a) * smooth(Math.min(1, d / 75)), b + (6.2 - b) * smooth(Math.min(1, Math.max(0, e.len - d) / 75))); const o = a + (b - a) * smooth(Math.max(0, Math.min(1, d / e.len))); return e.low ? Math.max(o, .18 * Math.min(1, e.low[0] ? .3 + d / 2 : 1, e.low[1] ? .3 + Math.max(0, e.len - d) / 2 : 1)) : o; }
export function pointAt(e, d, out = {}) { const { p, s, n } = e; d = Math.max(0, Math.min(e.len, d)); let k = 0; if (n > 6) { let lo = 0, hi = n - 2; while (lo < hi) { const m = (lo + hi + 1) >> 1; if (s[m] <= d) lo = m; else hi = m - 1; } k = lo; } else while (k < n - 2 && s[k + 1] < d) k++;
  const L = s[k + 1] - s[k] || 1, t = (d - s[k]) / L; out.dx = (p[k * 2 + 2] - p[k * 2]) / L; out.dz = (p[k * 2 + 3] - p[k * 2 + 1]) / L; out.x = p[k * 2] + out.dx * t * L; out.z = p[k * 2 + 1] + out.dz * t * L; return out; }
// surface material under a point, exact (lazy 0.5 m raster of the ground triangles)
const ras = new Map();
export function surface(x, z) {
  const X0 = geo.bounds[0], Z0 = geo.bounds[1], cx = Math.floor((x - X0) / 256), cz = Math.floor((z - Z0) / 256), key = cx + ',' + cz; let g = ras.get(key);
  if (g === undefined) { const c = geo.chunkIndex.get(key); g = c ? raster(c) : null; ras.set(key, g); if (ras.size > 40) ras.delete(ras.keys().next().value); }
  const m = g ? g[Math.min(511, ((z - Z0 - cz * 256) * 2) | 0) * 512 + Math.min(511, ((x - X0 - cx * 256) * 2) | 0)] : 0; return m !== 1 && m !== 2 && m !== 10 && isPaved(x, z) ? 2 : m;
}
export function chunkArrays(c) { const o = c[2], nv = c[3], ni = c[4], nc = c[5]; const v = new Uint16Array(geo.ground, o, nv * 2), m = new Uint8Array(geo.ground, o + nv * 4, nv); let p = (o + nv * 5 + 3) & ~3; const big = nv > 65535, idx = big ? new Uint32Array(geo.ground, p, ni) : new Uint16Array(geo.ground, p, ni); p = (p + ni * (big ? 4 : 2) + 3) & ~3; return { v, m, idx, curb: new Uint16Array(geo.ground, p, nc * 4) }; }
function raster(c) {
  const { v, m, idx } = chunkArrays(c), g = new Uint8Array(512 * 512);
  for (let i = 0; i < idx.length; i += 3) { const a = idx[i], b = idx[i + 1], d = idx[i + 2], mt = m[a]; if (!mt) continue;
    const ax = v[a * 2] / 100, ay = v[a * 2 + 1] / 100, bx = v[b * 2] / 100, by = v[b * 2 + 1] / 100, cx = v[d * 2] / 100, cy = v[d * 2 + 1] / 100;
    const y0 = Math.max(0, Math.ceil(Math.min(ay, by, cy) - .5)), y1 = Math.min(511, Math.floor(Math.max(ay, by, cy) - .5));
    for (let y = y0; y <= y1; y++) { const yc = y + .5; let lo = 1e9, hi = -1e9; const ed = (px, py, qx, qy) => { if ((py <= yc) !== (qy <= yc)) { const X = px + (qx - px) * (yc - py) / (qy - py); if (X < lo) lo = X; if (X > hi) hi = X; } }; ed(ax, ay, bx, by); ed(bx, by, cx, cy); ed(cx, cy, ax, ay);
      for (let q = Math.max(0, Math.ceil(lo - .5)), e = Math.min(511, Math.floor(hi - .5)); q <= e; q++) g[y * 512 + q] = mt; } }
  return g;
}
export function nearestRoad(x, z, r = 30, f = e => e.drive) { let best = null, bd = r * r; for (const s of geo.roadGrid.near(x, z, r)) { const e = s.e; if (!f(e)) continue; const k = s.k * 2, p = e.p, ax = p[k], az = p[k + 1], dx = p[k + 2] - ax, dz = p[k + 3] - az, L = dx * dx + dz * dz || 1, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / L)), qx = ax + dx * t, qz = az + dz * t, d = (x - qx) ** 2 + (z - qz) ** 2; if (d < bd) { bd = d; best = { e, d: e.s[s.k] + Math.sqrt(L) * t, x: qx, z: qz, dx: dx / Math.sqrt(L), dz: dz / Math.sqrt(L), dist: 0 }; } } if (best) best.dist = Math.sqrt(bd); return best; }
// walkable / drivable height given the current height (so you can be on or under a bridge)
const _sf = { y: 0, m: 0 };
export function floor(x, z, yRef = 1e9) {
  const m = surface(x, z); let y = height(x, z) - (m === 1 ? CURB - humpAt(x, z) : 0); _sf.m = m;
  const sy = slabAt(x, z, yRef); if (sy > -1e8 && (sy > y || at.hole || yRef < y - 1.1)) { _sf.y = sy; _sf.m = 1; return _sf; } if (at.hole && yRef < 1e8) y -= 12;
  const dk = geo.deckGrid.at(x, z);
  if (dk) for (const s of dk) { const e = s.e, k = s.k * 2, p = e.p, ax = p[k], az = p[k + 1], dx = p[k + 2] - ax, dz = p[k + 3] - az, L = Math.sqrt(dx * dx + dz * dz) || 1, t = ((x - ax) * dx + (z - az) * dz) / L; if (t < -1.5 || t > L + 1.5) continue; const o = Math.abs((x - ax) * dz - (z - az) * dx) / L; if (o > e.hw + .2) continue;
    const D = e.s[s.k] + Math.max(0, Math.min(L, t)), yy = height(ax + dx * t / L, az + dz * t / L) + deckOff(e, D) - CURB; if (yy > y && yy < yRef + 1.1) { y = yy; _sf.m = 1; } }
  _sf.y = y; return _sf;
}
export function inside(b, x, z) { let c = false; for (const r of b.rings) for (let i = 0, n = r.length, j = n - 2; i < n; j = i, i += 2) if ((r[i + 1] > z) !== (r[j + 1] > z) && x < (r[j] - r[i]) * (z - r[i + 1]) / (r[j + 1] - r[i + 1]) + r[i]) c = !c; return c; }
export function buildingAt(x, z) { const a = geo.bGrid.at(x, z); if (a) for (const b of a) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && inside(b, x, z)) return b; return null; }
// push a circle out of walls and posts; returns true when it hit and writes the normal
export const hit = { nx: 0, nz: 0, depth: 0, post: null };
export function collide(pos, r, y, posts = true) {
  let any = false; hit.depth = 0; hit.post = null;
  for (let it = 0; it < 2; it++) for (const s of geo.walls.near(pos.x, pos.z, r)) { if (y > s[4].top - .3 || y + 1.6 < s[4].bot) continue; const dx = s[2] - s[0], dz = s[3] - s[1], L = dx * dx + dz * dz || 1; const t = Math.max(0, Math.min(1, ((pos.x - s[0]) * dx + (pos.z - s[1]) * dz) / L)); let nx = pos.x - s[0] - dx * t, nz = pos.z - s[1] - dz * t; const d = Math.hypot(nx, nz); if (d < r) { if (d < 1e-4) { nx = dz; nz = -dx; const q = Math.hypot(nx, nz); nx /= q; nz /= q; } else { nx /= d; nz /= d; } pos.x += nx * (r - d); pos.z += nz * (r - d); any = true; if (r - d > hit.depth) { hit.depth = r - d; hit.nx = nx; hit.nz = nz; } } }
  if (posts) for (const p of geo.posts.near(pos.x, pos.z, r + .5)) { if (p[3]) continue; const nx = pos.x - p[0], nz = pos.z - p[1], d = Math.hypot(nx, nz), q = r + p[2]; if (d < q && d > 1e-4) { pos.x += nx / d * (q - d); pos.z += nz / d * (q - d); any = true; hit.depth = q - d; hit.nx = nx / d; hit.nz = nz / d; hit.post = p; } }
  return any;
}
// 2D visibility for the camera: distance along the ray until a building
export function rayWall(ox, oy, oz, dx, dy, dz, max) { let best = max; const L = Math.hypot(dx, dz); if (L < 1e-5) return max; for (const s of geo.walls.near(ox + dx * max / 2, oz + dz * max / 2, max / 2 + 1)) { if (s[4].fence && !s[4].pane) continue; const ex = s[2] - s[0], ez = s[3] - s[1], den = dx * ez - dz * ex; if (Math.abs(den) < 1e-7) continue; const t = ((s[0] - ox) * ez - (s[1] - oz) * ex) / den, u = ((s[0] - ox) * dz - (s[1] - oz) * dx) / den; if (t > 0 && t < best && u >= 0 && u <= 1 && oy + dy * t < s[4].top && !(oy + dy * t < s[4].bot)) best = t; } return best; }
export const toLatLon = (x, z) => [geo.origin[0] - z / geo.origin[3], geo.origin[1] + x / geo.origin[2]];
export function hoodAt(x, z) { let b = '', d = 1e18; for (const h of geo.hoods) { const q = (h[1] - x) ** 2 + (h[2] - z) ** 2; if (q < d && !/קרית גת|כיכר/.test(h[0])) { d = q; b = h[0]; } } return b; }
export const rng = s => () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
