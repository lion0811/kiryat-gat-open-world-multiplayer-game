// Slow motion: a time scale for our own simulation. Held by a meter, off in races; a big crash plays a short burst of it.
import { S } from './state.js';
export const slowmo = { k: 1, fx: 0, meter: 1, on: false, crash: 0 }; let el = null, bar = null;
export function toggleSlow(race) { if (slowmo.on) { slowmo.on = false; return 'off'; } if (race) return 'race'; if (slowmo.meter < .15) return 'empty'; slowmo.on = true; return 'on'; }
export const crashSlow = () => { if (S.set.cs !== 0 && slowmo.crash <= -8) slowmo.crash = 1.5; };
/** Advance by real seconds; returns the scale for game time. */
export function stepSlow(raw, blocked) { if (blocked) { slowmo.on = false; slowmo.crash = Math.min(0, slowmo.crash); } slowmo.crash = Math.max(-8, slowmo.crash - raw); if (slowmo.on) { slowmo.meter -= raw / 7; if (slowmo.meter <= 0) { slowmo.meter = 0; slowmo.on = false; } } else slowmo.meter = Math.min(1, slowmo.meter + raw / 16); const to = slowmo.on ? .28 : slowmo.crash > 0 ? .25 : 1; slowmo.k += (to - slowmo.k) * Math.min(1, raw * (to < slowmo.k ? 9 : 4)); if (Math.abs(slowmo.k - 1) < .01) slowmo.k = 1; slowmo.fx = (1 - slowmo.k) / .72;
  el ??= document.querySelector('#slowmo'); if (el) { const v = slowmo.on || slowmo.meter < .995; if (el.hidden === v) el.hidden = !v; if (v) { bar ??= el.querySelector('i'); bar.style.width = slowmo.meter * 100 + '%'; el.classList.toggle('on', slowmo.on); } } return slowmo.k; }
