// Player profile, language, events and persistence.
export const S = { name: '', look: { av: 0, top: null, bot: null, hair: null, acc: [] }, money: 800, xp: 0, hp: 100, stam: 100, inv: { falafel: 1, water: 1 }, cars: [], homes: [], home: null, done: {}, coll: [], seen: [], best: {}, turf: {}, love: '', partner: '', arms: { own: [], cur: 'fist', mag: {}, ammo: {} }, stats: { drive: 0, walk: 0, jobs: 0, fines: 0 }, pos: null, set: { lang: '', q: '', vol: .7, sens: 1, radio: 0 } };
const H = {}; export const on = (k, f) => (H[k] ||= []).push(f); export const emit = (k, ...a) => (H[k] || []).forEach(f => f(...a));
export const he = () => S.set.lang === 'he'; export const t = (h, e) => he() ? h : e;
export const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
export const nis = n => '₪' + Math.round(n).toLocaleString('en-US');
export const level = () => 1 + Math.floor(Math.sqrt(S.xp / 120)); export const lvlAt = l => (l - 1) ** 2 * 120;
export function addMoney(n, why) { S.money = Math.max(0, S.money + n); emit('money', n, why); save(); }
export function addXp(n) { const a = level(); S.xp += n; if (level() > a) emit('level', level()); save(); }
const KEY = 'kgat-save-1'; export const store = { remote: null }; let tm = 0;
function merge(d) { if (!d || typeof d !== 'object') return; for (const k in S) if (d[k] !== undefined && typeof d[k] === typeof S[k] || k === 'pos' || k === 'home') { if (S[k] && typeof S[k] === 'object' && !Array.isArray(S[k])) Object.assign(S[k], d[k]); else if (d[k] !== undefined) S[k] = d[k]; } }
export function load() { try { merge(JSON.parse(localStorage.getItem(KEY))); } catch { } S.set.lang ||= /^he|^iw/.test(navigator.language || '') ? 'he' : 'en'; S.name ||= ''; }
export function adopt(d) { if (d && (d.xp || 0) > S.xp) { merge(d); emit('loaded'); } }
const write = () => { const j = JSON.stringify(S); try { localStorage.setItem(KEY, j); } catch { } store.remote?.(JSON.parse(j)); };
/** now: at once, because a page that is closing runs no more timers. */
export function save(now) { clearTimeout(tm); if (now) write(); else tm = setTimeout(write, 1500); }
