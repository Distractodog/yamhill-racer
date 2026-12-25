// Two real browsers in one room (game server and relay needed): both see the same tree shapes and greens, and a tree one
// player drives into breaks for both, with the same falling top.
//   YR_URL=… YR_MP_RELAY=… node tools/tree_mp_browser.mjs [picture folder]      CHROME: the browser. Heavy gate.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { RELAY_URL, startGame, watchErrors } from './lib/startgame.mjs';
const out = process.argv[2], errors = [], browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 100000,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', `--use-angle=${process.platform === 'darwin' ? 'metal' : 'd3d11'}`, '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows'] });
const stop = setTimeout(() => { console.log('TIME LIMIT'); browser.close(); }, 110000);
try {
  const pages = [];
  for (const name of ['Host', 'Guest']) {
    const page = await (await browser.createBrowserContext()).newPage(); await page.setViewport({ width: 960, height: 600 }); watchErrors(page, name, errors);
    await startGame(page, { relay: RELAY_URL, storage: { 'yr-mp-name-1': name } }); await page.waitForFunction(() => game.multiplayer?.mp && game.world.treeFX.warmed && game.warmup.done, { timeout: 60000 }); pages.push(page);
  }
  const [host, guest] = pages;
  const code = await host.evaluate(async () => { await game.multiplayer.mp.host(); game.multiplayer.mp.send({ t: 'join-policy', anyone: true }); return game.multiplayer.mp.me.code; });
  await guest.evaluate(c => game.multiplayer.mp.join(c), code);
  await Promise.all(pages.map(p => p.waitForFunction(() => game.multiplayer.mp.players.size === 2, { timeout: 20000 })));
  const looks = await Promise.all(pages.map(p => p.evaluate(() => Object.fromEntries([...game.world.views.values()].filter(v => !v.simple && v.treeSlots).map(v => {
    let sum = 7, shapes = new Set(); for (const l of v.treeLods) if (l.top) { const a = l.near.instanceColor.array; for (let i = 0; i < a.length; i++) { sum = Math.imul(sum ^ Math.round(a[i] * 1e4), 16777619); if (i % 3 === 0) shapes.add(Math.floor(a[i] / 4)); } }
    return [v.td.tx + '_' + v.td.tz, [v.td.treeCount, sum, shapes.size]]; })))));
  const both = Object.keys(looks[0]).filter(k => looks[1][k]); assert(both.length > 1); for (const k of both) assert.deepEqual(looks[0][k], looks[1][k], `tile ${k}`);
  console.log('PASS same shapes and greens for both:', both.map(k => `${k}: ${looks[0][k][0]} trees, ${looks[0][k][2]} shapes`).join('; '));
  const target = await host.evaluate(() => {
    const g = game, w = g.world; g.vehicles.choose('car', 'truck'); const car = g.vehicles.current, c = [];
    for (const td of w.tiles.values()) for (let i = 0; i < (td.plantedFrom ?? td.treeCount); i++) { const [x, z, h] = td.trees.subarray(i * 4, i * 4 + 3); if (h < 6 || h > 12 || w.normalAt(x, z).y < .98 || w.buildingsNear(x, z).some(b => b.pts.some(p => Math.hypot(p[0] - x, p[1] - z) < 15))) continue; c.push({ x, z, tile: [td.tx, td.tz], i, id: `${td.tx}_${td.tz}:${i}`, d: Math.hypot(car.pos.x - x, car.pos.z - z) }); }
    return c.sort((a, b) => a.d - b.d)[0];
  });
  await guest.evaluate(t => { const c = game.vehicles.current; c.reset(t.x + 14, t.z - 14, -.8); c.vel.set(0, 0, 0); }, target);
  await host.evaluate(t => { const c = game.vehicles.current; c.reset(t.x, t.z - 8, 0); c.vel.set(0, 0, 100 / 3.6); }, target);
  await Promise.all(pages.map(p => p.waitForFunction(id => game.world.treeBreaks.broken.has(id), { timeout: 15000 }, target.id)));
  await new Promise(r => setTimeout(r, 700));
  const seen = await Promise.all(pages.map(p => p.evaluate(t => {
    const v = [...game.world.views.values()].find(v => v.td.tx === t.tile[0] && v.td.tz === t.tile[1]), l = v.treeLods[v.treeSlots[t.i * 2]], k = v.treeSlots[t.i * 2 + 1];
    return { gone: l.near.instanceMatrix.array[k * 16 + 5] === 0, stump: l.stumps?.instanceMatrix.array[k * 16 + 5] > 0, shape: Math.floor(l.near.instanceColor.array[k * 3] / 4), tops: game.world.treeFX.activeTops };
  }, target)));
  if (out) for (const [i, p] of pages.entries()) await p.screenshot({ path: `${out}/mp-${i ? 'guest' : 'host'}.png` });
  console.log(JSON.stringify(seen)); for (const s of seen) assert(s.gone && s.stump && s.tops > 0); assert.equal(seen[0].shape, seen[1].shape);
  assert.deepEqual(errors, []); console.log('PASS the tree', target.id, 'broke for both, page errors 0');
} finally { clearTimeout(stop); await browser.close().catch(() => {}); }
