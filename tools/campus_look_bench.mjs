// Frame time and flicker of the campus against another build, all in one browser and taking turns, so other work on the
// machine hits both alike.
//   YR_URL=<this build> node tools/campus_look_bench.mjs --before <url> [--level high|low] [--rounds 24] [--flicker]
// Frame time: ms per drawn frame at the campus start, in front of the building and at Larson Hall, minus the other build in
// the same round (the mean of its two turns); "before2" is the other build a second time, so its difference shows the noise. Flicker: the camera is
// nudged by 0.2 mm at a time (far less than a pixel) along a slow drive past (and from 300 m); pixels that jump by more than
// 48 of 255 are counted (faces fighting for one place do that).
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { GAME_URL, startGame, holdCar, watchErrors } from './lib/startgame.mjs';
const { values: v } = parseArgs({ options: { level: { type: 'string', default: 'high' }, before: { type: 'string' }, rounds: { type: 'string', default: '24' }, flicker: { type: 'boolean' } } });
const win = process.platform === 'win32', errors = [];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || (win ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: true, protocolTimeout: 100000,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', win ? '--use-angle=d3d11' : '--use-angle=metal'] });
const stop = setTimeout(() => { console.log('TIME LIMIT'); browser.close(); }, 170000);
// [metres east along the front, out from the doors, above the ground], then the point looked at (above the entrance floor)
const SPOTS = { start: null, front: [[27, 56, 1.5], [1, 0, 7.5]], larson: [[46, 40, 1.8], [44, 66, 0]] };
const BUILDS = { before: v.before, now: GAME_URL, before2: v.before };
try {
  const pages = [];
  const queue = v.flicker ? ['before', 'now'] : ['before', 'now', 'before2'], order = [...queue];
  await Promise.all([0, 1].map(async () => { for (let look; (look = queue.shift());) {
    const page = await (await browser.createBrowserContext()).newPage(); await page.setViewport({ width: 1280, height: 760 }); watchErrors(page, look, errors);
    await startGame(page, { url: BUILDS[look], storage: { 'yr-graphics-2': JSON.stringify({ mode: v.level, auto: null, autoResolution: false }) } });
    await holdCar(page, { x: -542, z: 440, yaw: 1.8 });
    await page.evaluate(async () => {
      const a = game.atmosphere; a.speed = 0; a.set({ cycle: true, season: 'summer', weather: 'clear' }, false); a.jump(13 * 60); a.settle(); game.keys.add('Space');
      await new Promise(r => setTimeout(r, 2500)); game.renderer.setAnimationLoop?.(null); window.requestAnimationFrame = () => 0; await new Promise(r => setTimeout(r, 300));
      const { ENTRANCE: { at, N, U }, CAMPUS } = await import('./src/campus.js'), floor = CAMPUS[0].floor, home = game.camera.clone(), gl = game.renderer.getContext();
      const w = ([u, n]) => [at[0] + U[0] * u + N[0] * n, at[1] + U[1] * u + N[1] * n];
      window.aim = (spot, dx = 0) => { const c = game.camera; if (!spot) { c.position.copy(home.position); c.quaternion.copy(home.quaternion); c.fov = home.fov; } else { const p = w(spot[0]), q = w(spot[1]); c.position.set(p[0] + U[0] * dx, game.world.heightAt(...p) + spot[0][2] + dx / 2, p[1] + U[1] * dx); c.lookAt(q[0], floor + spot[1][2], q[1]); c.fov = spot[2] || 55; } c.updateProjectionMatrix(); c.updateMatrixWorld(); game.world.updateLOD?.(c.position); };
      window.burst = n => { const px = new Uint8Array(4), one = () => game.renderer.render(game.scene, game.camera), end = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); one(); end(); const t = performance.now(); for (let i = 0; i < n; i++) one(); end(); return (performance.now() - t) / n; };
      window.jumps = spot => { const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight, lo = new Uint8Array(W * H).fill(255), hi = new Uint8Array(W * H), px = new Uint8Array(W * H * 4); for (let i = 0; i < 8; i++) { aim(spot, i * 0.0002); game.renderer.render(game.scene, game.camera); gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px); for (let k = 0; k < W * H; k++) { const g = (px[k * 4] + px[k * 4 + 1] * 2 + px[k * 4 + 2]) >> 2; if (g < lo[k]) lo[k] = g; if (g > hi[k]) hi[k] = g; } } let n = 0; for (let k = 0; k < W * H; k++) if (hi[k] - lo[k] > 48) { n++; if (window.where && where.length < 4000) where.push([k % W, H - 1 - Math.floor(k / W)]); } return n; };
    });
    pages.push({ look, page });
  } }));
  pages.sort((p, q) => order.indexOf(p.look) - order.indexOf(q.look));
  if (v.flicker) {
    const path = Array.from({ length: 9 }, (_, i) => [[-40 + i * 11, 19, 1.6], [-30 + i * 9, -4, 5]]), far = [[[70, 290, 25], [0, 0, 8], 20], [[-90, 300, 30], [0, 0, 8], 20], [[10, 300, 40], [0, 0, 6], 12]], larson = [[[46, 40, 1.8], [44, 66, 0]], [[10, 95, 6], [44, 72, -2]]];
    for (const { look, page } of pages) { const f = list => page.evaluate(l => l.map(s => jumps(s)), list); console.log(look.padEnd(4), 'jumping pixels of 972800. driving past:', (await f(path)).join(' '), '| 300 m:', (await f(far)).join(' '), '| Larson:', (await f(larson)).join(' '));
      // where they are, worst view: counts in a 16 x 8 grid of the picture
      if (process.env.V) console.log(await page.evaluate(s => { window.where = []; jumps(s); const g = Array.from({ length: 8 }, () => Array(16).fill(0)); for (const [x, y] of where) g[Math.floor(y / 95)][Math.floor(x / 80)]++; return g.map(l => l.map(q => String(q || '.').padStart(4)).join('')).join('\n'); }, path[+process.env.V])); }
  } else for (const [name, spot] of Object.entries(SPOTS)) {
    const t = pages.map(() => []), info = [];
    for (const { page } of pages) { await page.evaluate(s => aim(s), spot); info.push(await page.evaluate(() => { burst(1); return [game.renderer.info.render.triangles, game.renderer.info.render.calls]; })); }
    for (let k = 0; k < +v.rounds; k++) for (let j = 0; j < pages.length; j++) { const i = (j + k) % pages.length; t[i].push(await pages[i].page.evaluate(() => burst(20))); }
    const q = (a, f) => [...a].sort((x, y) => x - y)[Math.floor((a.length - 1) * f)];
    pages.forEach(({ look }, i) => { const d = t[i].map((x, k) => x - (look === 'now' ? (t[0][k] + t[2][k]) / 2 : t[0][k])); console.log(v.level, name.padEnd(6), look.padEnd(4), 'median', q(t[i], 0.5).toFixed(2), 'ms, minus before', q(d, 0.5).toFixed(2), `(middle half ${q(d, 0.25).toFixed(2)}..${q(d, 0.75).toFixed(2)})`, 'triangles', info[i][0], `+${info[i][0] - info[0][0]}`, 'calls', info[i][1]); });
  }
} catch (e) { errors.push(String(e.stack || e)); }
finally { clearTimeout(stop); await Promise.race([browser.close().catch(() => {}), new Promise(r => setTimeout(r, 4000))]); browser.process()?.kill(); }
console.log(errors.length ? 'ERRORS ' + errors.slice(0, 4).join('\n') : 'no page errors'); process.exit(errors.length ? 1 : 0);
