// Typing right after opening chat must not lose letters or trigger game hotkeys.
export default async ({ open }) => {
  const start = async o => { const p = await open(o); await p.evaluate(() => { K.S.done.s1 = 1; K.S.set.q = 'low'; K.api.quality(); K.api.play(); }); await p.waitForTimeout(500); return p; };
  const last = p => p.evaluate(() => document.querySelector('#log p:last-child')?.lastChild.textContent), check = (n, ok, x) => { console.log(ok ? 'OK' : 'FAIL', n, x); if (!ok) process.exitCode = 1; };
  const p = await start(); const msg = 'map quick hello';
  for (const key of ['KeyT', 'Enter']) { // all keys in one task: the worst case of a slow frame
    await p.evaluate(([key, msg]) => { window.seen = []; const hit = (code, k) => { const e = new KeyboardEvent('keydown', { code, key: k, bubbles: true, cancelable: true }); document.activeElement.dispatchEvent(e); const i = document.querySelector('#chati'); if (!e.defaultPrevented && document.activeElement === i && k.length === 1) i.value += k; }; hit(key, key === 'KeyT' ? 't' : 'Enter'); for (const c of msg) hit(c === ' ' ? 'Space' : 'Key' + c.toUpperCase(), c); }, [key, msg]);
    await p.waitForTimeout(100); await p.keyboard.press('Enter'); await p.waitForTimeout(200); check(key + ' then fast typing', await last(p) === msg && !await p.evaluate('K.ui.open'), await last(p)); await p.evaluate(() => { K.hide(); document.querySelector('#log').textContent = ''; }); }
  await p.keyboard.press('t'); await p.keyboard.type('שלום לכולם'); await p.keyboard.press('Enter'); await p.waitForTimeout(200); check('real keys', await last(p) === 'שלום לכולם', await last(p));
  const m = await start({ viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true }); await m.touchscreen.tap(400, 150); await m.waitForTimeout(500); await m.locator('[data-key=chat]').tap(); await m.waitForTimeout(500); check('touch button opens and keeps focus', await m.evaluate('document.activeElement.id==="chati"&&document.querySelector("#chat").classList.contains("open")'), '');
};
