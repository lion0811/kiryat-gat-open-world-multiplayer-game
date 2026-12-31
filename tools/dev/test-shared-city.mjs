// Two players must see the same traffic, police, left-behind cars and pedestrians.
export default async ({ open }) => {
  const check = (n, ok, x = '') => { console.log(ok ? 'OK' : 'FAIL', n, x); if (!ok) process.exitCode = 1; };
  const o = { viewport: { width: 320, height: 180 } }, [a, b] = await Promise.all([open(o), open(o)]);
  for (const p of [a, b]) await p.evaluate(() => { K.S.set.q = 'low'; K.api.quality(); K.S.done.s1 = 1; K.S.money = 3000; K.api.play(); K.env.forcedHour = 12; });
  await a.evaluate(() => K.place(119, 100, 0)); await b.evaluate(() => K.place(125, 104, 3)); await a.waitForTimeout(9000);
  const snap = p => p.evaluate(() => ({ own: [...K.cars].filter(c => c.agent).map(c => [c.id, c.x, c.z]), seen: [...K.cars].filter(c => c.npc).map(c => [c.npc.id, c.x, c.z]), peds: K.peds.length, st: K.sharedStat() }));
  const [A, B] = await Promise.all([snap(a), snap(b)]); const m = B.seen.map(s => { const q = A.own.find(o => o[0] === s[0]); return q ? Math.hypot(q[1] - s[1], q[2] - s[2]) : null; }).filter(v => v !== null);
  check('both see each other\'s traffic', A.seen.length > 0 && B.seen.length > 0, JSON.stringify([A.own.length, A.seen.length, B.own.length, B.seen.length])); check('copies are where the original is', m.length && m.every(v => v < 14), m.map(v => v.toFixed(1)).join(' ')); check('pedestrians shared', A.st[0]?.[1] > 0 || B.st[0]?.[1] > 0, JSON.stringify([A.st, B.st]));
  // a leaves a car, b sees it, takes it
  await a.evaluate(() => { const s = K.roadSpot(119, 60); const c = new K.Car('suv', s.x, s.z, s.yaw, '#0b4fa8'); c.vx = 0; K.ride(c); K.sim(.02); K.leave(true); window.left = c; }); await b.waitForTimeout(1500);
  const f = await b.evaluate(() => { const c = [...K.cars].find(c => c.npc && c.color === '#0b4fa8' && c.type === 'suv'); if (!c) return null; K.place(c.x + Math.cos(c.yaw) * 1.8, c.z - Math.sin(c.yaw) * 1.8); return [c.x, c.z]; }); check('parked by one, visible to the other', !!f, f + ''); await b.evaluate(() => { K.sim(.02); K.enter(); }); await a.waitForTimeout(1500);
  check('taken by the other, gone for the first', await b.evaluate('!!K.me.car&&!K.me.car.net') && !await a.evaluate('K.cars.has(left)') && await a.evaluate('[...K.ghosts.values()].some(g=>g.car?.color==="#0b4fa8")'));
  // bump a car simulated by a
  await b.evaluate(() => K.leave(true)); await a.evaluate(() => { const s = K.roadSpot(119, 60); const c = window.tgt = new K.Car('hatch', s.x, s.z, s.yaw, '#123456'); c.loose = c.keep = true; }); await b.waitForTimeout(1200); await b.evaluate(() => { const q = [...K.cars].find(c => c.color === '#123456'); const c = new K.Car('sedan', q.x - Math.sin(q.yaw) * 7, q.z - Math.cos(q.yaw) * 7, q.yaw, '#ffffff'); K.ride(c); c.vx = Math.sin(q.yaw) * 12; c.vz = Math.cos(q.yaw) * 12; for (let i = 0; i < 40; i++) K.sim(1 / 60); }); await a.waitForTimeout(1200); check('a crash damages the car for its owner', await a.evaluate('tgt.hp') < 100, await a.evaluate('tgt.hp'));
  // police chasing b are visible to a
  await b.evaluate(() => { K.leave(true); K.law.heat = 2; }); let cop = 0; for (let i = 0; i < 14 && !cop; i++) { await b.evaluate(() => { K.law.heat = 2; }); await a.waitForTimeout(700); cop = await a.evaluate('[...K.cars].filter(c=>c.npc&&c.extra==="police"&&c.flag&4).length'); } check('police chase visible to the other', cop > 0, cop);
  console.log('state bytes', await a.evaluate(() => { let m = 0; for (const p of K.net.peers.values()) m = Math.max(m, JSON.stringify(p.w || 0).length); return m; }));
  await b.evaluate(() => { K.law.off = true; K.law.heat = 0; const s = K.roadSpot(125, 104, 0); const c = new K.Car('van', s.x, s.z, s.yaw, '#0a7b3c'); K.ride(c); K.sim(.02); K.leave(true); }); await a.waitForTimeout(1500);
  await b.close(); await a.waitForTimeout(1800); check('cars a leaver left on the street stay', await a.evaluate('[...K.cars].filter(c=>c.left&&!c.net&&c.color==="#0a7b3c").length') === 1); check('everything of a leaver is cleaned up', await a.evaluate('[...K.cars].filter(c=>c.npc).length') === 0 && (await a.evaluate('K.sharedStat().length')) === 0);
};
