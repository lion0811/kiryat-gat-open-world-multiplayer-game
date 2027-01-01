// One living city for everyone. Each player simulates the traffic, police, left-behind cars and
// pedestrians they spawned, and shows the others' copies. Nobody is "the host": density counts both.
import { small } from './view.js'; import { POOL } from './people.js'; import * as THREE from 'three';
import { net, send } from './net.js'; import { on, emit } from './state.js'; import { Car, cars, onImpact } from './vehicle.js'; import { TYPES } from './cars.js'; import { crashFx } from './fx.js';
import { T, agents } from './traffic.js'; import { peds, P } from './peds.js'; import { Person, randomLook } from './people.js'; import { nearParked, dirtyProps } from './world/props.js'; import { floor, rng } from './world/geo.js'; import { me, ANIM, seat, leave } from './player.js'; import { Ragdoll } from './ragdoll.js';
const KEYS = Object.keys(TYPES), EXTRA = [0, 'taxi', 'police', 'spoiler', 'delivery'], MAXC = 20, MAXP = 14, RANGE = 420, PRANGE = 130, LAG = 190;
export const F = { BRAKE: 1, NPC: 2, AI: 4, RIDER: 8, TARGET: 16 };
const num = (v, lo, hi) => { v = +v; return Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : 0; }, r1 = v => Math.round(v * 10) / 10 || 0, r2 = v => Math.round(v * 100) / 100 || 0;
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), lerp = (a, b, t) => a + (b - a) * t;
let scene, beat = 0; const worlds = new Map(); // peer id -> { c: Map, p: Map, gone: [], at }
const where = () => { const o = []; for (const p of net.peers.values()) { const b = p.buf.at(-1); if (b) o.push(b); } return o; };
const dist = (o, L) => { let d = 1e9; for (const q of L) d = Math.min(d, Math.hypot(q.x - o.x, q.z - o.z)); return d; };

// ---- what we send
export function shareState() {
  const L = where(); if (!L.length) return undefined; const C = [], G = [];
  for (const c of cars) { if (c.net || c.npc) continue; if (c.from && G.length < 12) G.push([r1(c.from.x), r1(c.from.z)]); if (c === me.car || c.priv) continue; const d = c.target ? -1 : dist(c, L); if (d < RANGE) C.push([d, c]); }
  C.sort((a, b) => a[0] - b[0]); C.length = Math.min(C.length, MAXC);
  const W = []; for (const p of peds) if (!p.fixed) { const d = dist(p, L); if (d < PRANGE) W.push([d, p]); } W.sort((a, b) => a[0] - b[0]); W.length = Math.min(W.length, MAXP);
  return { k: beat = (beat + 1) % 1e6, c: C.map(([, c]) => [c.id, KEYS.indexOf(c.type), c.color.slice(1), Math.max(0, EXTRA.indexOf(c.extra)), r2(c.x), r2(c.y), r2(c.z), r2(wrap(c.yaw)), r1(c.vx), r1(c.vz), r2(c.steer), Math.round(c.hp), (c.br_ ? F.BRAKE : 0) | (c.driver === 'npc' ? F.NPC : 0) | (c.driver === 'ai' ? F.AI : 0) | (c.rider ? F.RIDER : 0) | (c.target ? F.TARGET : 0) | (c.sig === -1 ? 32 : c.sig === 1 ? 64 : c.sig === 2 ? 96 : 0), c.kit]),
    p: W.map(([, p]) => [p.id, p.seed, p.hr, r1(p.x), r1(p.y), r1(p.z), r1(wrap(p.yaw)), p.down > 0 ? 99 : Math.max(0, ANIM.indexOf(p.p.cur || p.p.want)), r1(Math.hypot(p.mx || 0, p.mz || 0))]), g: G.length ? G : undefined };
}

// ---- what we receive
const okCar = a => Array.isArray(a) && KEYS[a[1]] && /^[0-9a-f]{6}$/i.test(a[2]) && Number.isSafeInteger(a[0]);
const drop = e => { e.car?.rider?.dispose(); e.car?.remove(); e.p?.dispose(); };
function forget(id) { const w = worlds.get(id); if (!w) return; for (const e of w.c.values()) drop(e); for (const e of w.p.values()) drop(e); for (const g of w.gone) g.o.gone = false; if (w.gone.length) dirtyProps(); worlds.delete(id); }
function take(peer, d) {
  let w = worlds.get(peer.id); if (!w) worlds.set(peer.id, w = { c: new Map(), p: new Map(), gone: [], at: 0, taken: new Map() }); if (w.k === d.k) return; w.k = d.k; const now = w.at = performance.now(), seenC = new Set(), seenP = new Set();
  for (const a of (Array.isArray(d.c) ? d.c : []).slice(0, MAXC)) { if (!okCar(a)) continue; const id = a[0]; if (w.taken.get(id) > now) continue; seenC.add(id); let e = w.c.get(id); if (!e) w.c.set(id, e = { buf: [] }); e.type = KEYS[a[1]]; e.color = '#' + a[2]; e.extra = EXTRA[a[3]] || undefined; e.hp = num(a[11], 0, 100); e.f = a[12] | 0; e.kit = num(a[13], 0, 6) | 0; e.buf.push({ t: now, x: num(a[4], -2e4, 2e4), y: num(a[5], -500, 2000), z: num(a[6], -2e4, 2e4), yaw: num(a[7], -7, 7), vx: num(a[8], -90, 90), vz: num(a[9], -90, 90), st: num(a[10], -1, 1) }); if (e.buf.length > 8) e.buf.shift(); }
  for (const a of (Array.isArray(d.p) ? d.p : []).slice(0, MAXP)) { if (!Array.isArray(a) || !Number.isSafeInteger(a[0])) continue; seenP.add(a[0]); let e = w.p.get(a[0]); if (!e) w.p.set(a[0], e = { buf: [], seed: a[1] | 0, hr: num(a[2], 0, 24) }); e.an = a[7] | 0; e.sp = num(a[8], 0, 8); e.buf.push({ t: now, x: num(a[3], -2e4, 2e4), y: num(a[4], -500, 2000), z: num(a[5], -2e4, 2e4), yaw: num(a[6], -7, 7) }); if (e.buf.length > 8) e.buf.shift(); }
  for (const [id, e] of w.c) if (!seenC.has(id)) { drop(e); w.c.delete(id); } for (const [id, e] of w.p) if (!seenP.has(id)) { drop(e); w.p.delete(id); }
  const G = (Array.isArray(d.g) ? d.g : []).slice(0, 12).filter(g => Array.isArray(g)).map(g => [num(g[0], -2e4, 2e4), num(g[1], -2e4, 2e4)]), key = JSON.stringify(G); if (key !== w.gk) { w.gk = key; for (const g of w.gone) g.o.gone = false; w.gone = []; for (const [x, z] of G) { const o = nearParked(x, z, .6); if (o) { o.gone = true; w.gone.push({ o }); } } for (const c of cars) if (c.from) c.from.gone = true; dirtyProps(); } }
function at(B, now) { let i = B.length - 1; while (i > 0 && B[i].t > now) i--; const a = B[i], b = B[Math.min(B.length - 1, i + 1)], t = a === b ? 0 : Math.max(0, Math.min(1, (now - a.t) / Math.max(1, b.t - a.t))), ex = a === b && a.vx !== undefined ? Math.min(.4, Math.max(0, (now - a.t) / 1000)) : 0; if (Math.hypot(b.x - a.x, b.z - a.z) > 25) return b; return { x: lerp(a.x, b.x, t) + (a.vx || 0) * ex, y: lerp(a.y, b.y, t), z: lerp(a.z, b.z, t) + (a.vz || 0) * ex, yaw: a.yaw + wrap(b.yaw - a.yaw) * t, vx: b.vx, vz: b.vz, st: b.st }; }

export function updateShared(dt, px, pz) {
  for (const p of net.peers.values()) if (p.w && typeof p.w === 'object') take(p, p.w);
  const real = performance.now(), now = real - LAG;
  for (const [id, w] of worlds) { if (!net.peers.has(id) || real - w.at > 4000) { forget(id); continue; }
    for (const [cid, e] of w.c) { const s = at(e.buf, now), far = !(e.f & F.TARGET) && Math.hypot(s.x - px, s.z - pz) > 480; if (far) { if (e.car) { drop(e); e.car = null; } continue; }
      let c = e.car; if (!c) { c = e.car = new Car(e.type, s.x, s.z, s.yaw, e.color, e.extra, s.y); c.npc = { peer: id, id: cid }; c.net = id; c.god = true; c.hp = e.hp; c.bash(e.kit); if (e.f & F.RIDER) { c.rider = new Person({ av: small ? POOL[cid % 3] : cid % 10, acc: ['helmet'], top: null, bot: null, hair: null }); scene.add(c.rider.g); } }
      if (c.color !== e.color) c.recolor(e.color); c.flag = e.f; c.sig = (e.f & 96) === 96 ? 2 : e.f & 32 ? -1 : e.f & 64 ? 1 : 0; if (e.hp < c.hp - 4 && Math.hypot(c.x - px, c.z - pz) < 90) crashFx(c, (c.hp - e.hp) / 2.1, -Math.sin(c.yaw), -Math.cos(c.yaw), c.T.L / 2); c.hp = e.hp; c.driver = e.f & (F.NPC | F.AI) ? 'net' : null; const v = Math.hypot(s.vx, s.vz); c.x = s.x; c.y = s.y; c.z = s.z; c.yaw = s.yaw; c.vx = s.vx; c.vz = s.vz; c.steer += (s.st - c.steer) * Math.min(1, dt * 8); c.br_ = !!(e.f & F.BRAKE); c.spin += v * dt / c.T.r; c.lean = c.T.two ? -Math.max(-.6, Math.min(.6, c.steer * v * .12)) : 0; tilt(c, dt); c.rig(dt, 0, 0); c.sync(dt); if (c.rider) seat(c.rider, c, dt); }
    for (const [pid, e] of w.p) { const s = at(e.buf, now), d = Math.hypot(s.x - px, s.z - pz); e.x = s.x; e.z = s.z; e.d = d; if (d > 140) { e.p?.dispose(); e.p = null; continue; } if (!e.p) { e.p = new Person(randomLook(rng(e.seed), e.hr)); scene.add(e.p.g); e.last = null; } if (e.an === 99) { if (!e.rag) { const B = e.buf, a = B[Math.max(0, B.length - 2)], b = B.at(-1), q = 1000 / Math.max(60, b.t - a.t); e.rag = new Ragdoll(s.x, s.y, s.z, s.yaw, num((b.x - a.x) * q, -14, 14), 3, num((b.z - a.z) * q, -14, 14)); e.p.play('idle'); } if (e.rag.still < .5 && e.rag.t < 9) { e.rag.step(dt); e.p.update(dt); e.rag.pose(e.p); } e.last = null; continue; } e.rag = null; const an = ANIM[e.an] || 'idle'; if (/^(walk|run|sprint)$/.test(an)) e.p.move(e.sp); else if (an !== e.last) e.p.play(an); e.last = an; e.p.g.position.set(s.x, s.y, s.z); e.p.g.rotation.set(0, s.yaw, 0); e.acc = (e.acc || 0) + dt; if (e.acc >= (d < 30 ? 0 : d < 70 ? .045 : .11)) { e.p.update(e.acc); e.acc = 0; } } } }
function tilt(c, dt) { const s = Math.sin(c.yaw), k = Math.cos(c.yaw), h = c.T.L * .3, f = floor(c.x + s * h, c.z + k * h, c.y + .6).y, r = floor(c.x - s * h, c.z - k * h, c.y + .6).y, q = Math.atan2(r - f, 2 * h); if (Math.abs(q) < .4) c.pitch += (q - c.pitch) * Math.min(1, dt * 8); }

/** The townspeople other players simulate, as things that can be hit. */
export function* netPeds() { for (const [id, w] of worlds) for (const [pid, e] of w.p) if (e.an !== 99 && e.x !== undefined) { e.net = id; e.pid = pid; e.y = e.buf.at(-1).y; yield e; } }
// ---- counting and interaction
const count = (kind, x, z, R) => { let n = 0; for (const w of worlds.values()) for (const e of w[kind].values()) { if (kind === 'c' && !(e.f & F.NPC)) continue; const b = e.buf.at(-1); if (Math.hypot(b.x - x, b.z - z) < R) n++; } return n; };
/** The host's mission target, as seen by a player who joined the mission. */
export const targetOf = peer => { for (const e of worlds.get(peer)?.c.values() || []) if (e.f & F.TARGET && e.car) return e.car; return null; };
/** Take over a shared car: it becomes ours, and its owner is told to let go. */
export function claim(c) { const { peer, id } = c.npc, w = worlds.get(peer), e = w?.c.get(id); w?.taken.set(id, performance.now() + 5000); w?.c.delete(id); const n = new Car(c.type, c.x, c.z, c.yaw, c.color, c.extra, c.y); n.vx = c.vx; n.vz = c.vz; n.hp = c.hp; n.bash(c.kit); n.loose = true; n.claim = peer + ':' + id; if (e) drop(e); else c.remove(); send('jack', id, peer); return n; }
/** A player went offline: one of those who stay (lowest id) keeps the cars they left on the street. */
function adopt(id) { const w = worlds.get(id); if (!w || !net.ok || [net.id, ...net.peers.keys()].sort()[0] !== net.id) return; for (const e of w.c.values()) { if (e.f & (F.NPC | F.AI | F.RIDER | F.TARGET) || e.hp <= 0) continue; const b = e.buf.at(-1), n = new Car(e.type, b.x, b.z, b.yaw, e.color, e.extra, b.y); n.hp = e.hp; n.bash(e.kit); n.loose = true; leftBehind(n); } }
/** Cars people got out of stay where they are for 15 minutes, at most a dozen per player. */
export function leftBehind(c) { c.left = performance.now(); const L = [...cars].filter(q => q.left && !q.net && !q.keep && q !== me.car).sort((a, b) => a.left - b.left); while (L.length > 12) L.shift().left = 0; }
let bumpT = 0; export function bump(c, v) { const t = performance.now(); if (t < bumpT) return; bumpT = t + 250; send('bump', [c.npc.id, r1(me.car?.vx || 0), r1(me.car?.vz || 0), r1(v), me.car?.T.mass || 1200], c.npc.peer); }
export function initShared(sc) { scene = sc; on('left', leftBehind); on('leave', p => { adopt(p.id); forget(p.id); });
  T.peers = where; T.remote = (x, z) => count('c', x, z, 300); P.peers = where; P.remote = (x, z) => count('p', x, z, 120);
  P.onNetHit = (p, c) => send('pedhit', 1, c.net);
  on('ev', (k, d, p) => {
    if (k === 'jack') { let c = null; for (const q of cars) if (q.id === d && !q.net) c = q; if (!c || c === me.car || c.driver === 'ai' || c.target) return send('nojack', d, p.id); if (c.from) send('from', [d, c.from.x, c.from.z], p.id); c.agent = null; c.x += 1e4; c.remove(); }
    else if (k === 'from' && Array.isArray(d)) { const o = worlds.get(p.id)?.gone.find(g => Math.hypot(g.o.x - d[1], g.o.z - d[2]) < .7)?.o; if (o) for (const c of cars) if (c.claim === p.id + ':' + d[0]) c.from = o; }
    else if (k === 'nojack') { for (const c of cars) if (c.claim === p.id + ':' + d) { if (me.car === c) { c.vx = c.vz = 0; leave(true); emit('toast', 'taken'); } c.remove(); } }
    else if (k === 'bump' && Array.isArray(d)) { for (const c of cars) if (c.id === d[0] && !c.net && c !== me.car) { const v = num(d[3], 0, 60), m = num(d[4], 50, 2e4), q = m / (m + c.T.mass); c.vx += (num(d[1], -60, 60) - c.vx) * q; c.vz += (num(d[2], -60, 60) - c.vz) * q; c.w += (Math.random() - .5) * v * .1; c.sleep = 0; if (c.agent) c.bumped = 3; if (v > 2) { c.damage(v * 1.2 * q); onImpact.f?.(c, v); } } }
    else if (k === 'pedhit') emit('pedhit'); }); }
export const sharedStat = () => [...worlds.values()].map(w => [w.c.size, w.p.size, w.gone.length]); export { agents };
