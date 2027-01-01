// The size of the picture. A phone held upright (or locked upright by its app) shows the whole page turned sideways.
export const view = { w: innerWidth, h: innerHeight, rot: false, touch: matchMedia('(pointer:coarse)').matches };
/** Phones and tablets have far less memory for pictures. */
export const small = view.touch;
const subs = []; export const onView = f => subs.push(f);
export function fitView() { const W = innerWidth, H = innerHeight, b = document.body, r = document.documentElement.style, typing = /^(INPUT|TEXTAREA)$/.test(document.activeElement?.tagName || '');
  if (!typing) view.rot = view.touch && H > W; // a keyboard that opens makes the page low: that is no turn of the phone
  view.w = view.rot ? H : W; view.h = view.rot ? W : H; b.classList.toggle('rot', view.rot); b.classList.toggle('narrow', view.w <= 760); b.classList.toggle('short', view.h <= 520); r.setProperty('--vw', view.w / 100 + 'px'); r.setProperty('--vh', view.h / 100 + 'px'); r.setProperty('--sw', W + 'px'); for (const f of subs) f(); }
/** Where a finger or the mouse is, in the turned picture. */
export const at = (x, y) => view.rot ? [y, innerWidth - x] : [x, y];
/** Centre of an element, in the same coordinates. */
export const mid = el => { const r = el.getBoundingClientRect(); return at(r.left + r.width / 2, r.top + r.height / 2); };
addEventListener('resize', fitView); addEventListener('orientationchange', () => setTimeout(fitView, 250)); addEventListener('touchstart', () => { if (!view.touch) { view.touch = true; fitView(); } }, { passive: true, capture: true }); fitView();
