// A wheel close up at several speeds in the real game, from the side and three-quarter, and how bright its face is at each:
//   YR_URL=http://127.0.0.1:<port>/ ~/argus-runs/.heavy/heavy node tools/wheel_blur_shots.mjs --out <dir> [--types car/sports,bike/dirt]
//     [--kmh 0,50,80] [--night] [--snow] [--wheels '#c02020'] [--style rally] [--mud 1] [--bench]
// The vehicle stands still and only its wheels turn, so nothing else in the picture changes. People have to look at the pictures.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { startGame, watchErrors } from './lib/startgame.mjs';
const { values: a } = parseArgs({ options: { out: { type: 'string', default: '/tmp/yr-wheels' }, types: { type: 'string', default: 'car/sports' }, kmh: { type: 'string', default: '0,20,24,30,40,50,60,80,110,200,400' },
  night: { type: 'boolean' }, snow: { type: 'boolean' }, wheels: { type: 'string' }, style: { type: 'string' }, mud: { type: 'string' }, bench: { type: 'boolean' }, tag: { type: 'string', default: '' } } });
const SPOT = { x: 387.57, z: 470.58, yaw: -Math.PI / 2 }, errors = [], report = [], wait = ms => new Promise(r => setTimeout(r, ms)); await mkdir(a.out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 280000);
try {
  const page = await browser.newPage(); await page.setViewport({ width: 640, height: 480 }); watchErrors(page, 'wheels', errors);
  page.on('console', m => { if (m.type() === 'error' && !/favicon|cloudflareinsights/.test((m.location().url || '') + m.text())) { errors.push(m.text()); console.log('CONSOLE', m.text().slice(0, 900)); } });
  await startGame(page, { storage: { 'yr-graphics-2': JSON.stringify({ mode: 'high', auto: null, autoResolution: false }) }, hold: { ...SPOT, kind: 'car' } });
  await page.addStyleTag({ content: 'body > *:not(canvas) { visibility: hidden !important; }' });
  await page.evaluate(() => {
    const g = game, R = g.renderer, draw = R.render.bind(R), gl = R.getContext(), V = g.vehicles.current.pos.constructor;
    window.W = { kmh: 0, view: 'side', sum: null, n: 0 };
    R.render = (scene, camera) => {
      const v = g.vehicles.current, w = v.mesh.userData.wheels?.[W.wheel || 0]; if (scene !== g.scene || R.getRenderTarget() || !w) return draw(scene, camera);
      const s = v.kind === 'bike' ? 1 : Math.sign(w.holder.position.x) || 1, m = v.mesh, c = w.holder.getWorldPosition(new V()), x = new V(1, 0, 0).transformDirection(m.matrixWorld), z = new V(0, 0, 1).transformDirection(m.matrixWorld), D = w.r / .36 * 2.6;
      camera.position.copy(c).addScaledVector(x, s * D * (W.view === 'side' ? 1 : .72)).addScaledVector(z, W.view === 'side' ? 0 : D * .66); camera.position.y += W.view === 'side' ? 0 : D * .2;
      const fov = camera.fov; camera.fov = 24; camera.lookAt(c); camera.updateProjectionMatrix(); camera.updateMatrixWorld(); draw(scene, camera);
      if (W.sum) {                                                       // light of the wheel's face, ring by ring (the picture's middle is the hub)
        const k = gl.drawingBufferHeight, px = k / 2 / Math.tan(12 * Math.PI / 180) / D * w.r | 0, d = px * 2, b = new Uint8Array(d * d * 4); gl.readPixels((gl.drawingBufferWidth >> 1) - px, (k >> 1) - px, d, d, gl.RGBA, gl.UNSIGNED_BYTE, b);
        for (let j = 0; j < d; j++) for (let i = 0; i < d; i++) { const r = Math.hypot(i - px, j - px) / px, q = r * 10 | 0; if (q > 7) continue; const o = (j * d + i) * 4, L = c => (b[o + c] / 255) ** 2.2; for (let c = 0; c < 3; c++) W.sum[q * 4 + c] += L(c); W.sum[q * 4 + 3]++; }
        W.n++;
      }
      camera.fov = fov; camera.updateProjectionMatrix();
    };
  });
  await page.evaluate(({ night, snow }) => { const A = game.atmosphere; A.set?.({ cycle: false, weather: 'clear', ...(snow ? { season: 'winter', snow: 1 } : {}) }, false); A.setPreset(night ? 'night' : 'midday', false); }, a);
  for (const t of a.types.split(',')) {
    const [kind, id, style] = t.split('/');
    await page.evaluate(async (kind, id, S, paint, style, mud) => {
      const g = game; g.vehicles.setType(kind, id); g.vehicles.switchTo(kind, { place: false }); const v = g.vehicles.current; delete v.step; v.reset(S.x, S.z, S.yaw);
      if (paint || style) g.cosmetics.set(kind, { ...(paint ? { wheels: paint } : {}), wheelStyle: style || 'factory' });
      await new Promise(r => setTimeout(r, 1200)); if (mud) g.cosmetics.setSoil(kind, { mud: +mud, dust: +mud }); const p = v.pos.clone(), q = v.quat.clone();
      v.step = dt => { v.pos.copy(p); v.quat.copy(q); v.vel.set(0, 0, 0); v.savePrev?.(); for (const w of v.wheels) w.spin += W.kmh / 3.6 * (dt || 1 / 120) / v.mesh.userData.wheels[0].r; };
    }, kind, id, SPOT, a.wheels, style || a.style, a.mud);
    for (const kmh of a.kmh.split(',').map(Number)) {
      const row = { type: t, kmh };
      for (const view of ['side', 'three']) {
        await page.evaluate((kmh, view) => { W.kmh = kmh; W.view = view; }, kmh, view); await wait(view === 'side' ? 700 : 150);
        await page.screenshot({ path: join(a.out, `${a.tag}${t.replaceAll('/', '-')}-${kmh}-${view}.png`) });
        if (view === 'side') Object.assign(row, await page.evaluate(async () => { W.sum = new Float64Array(32); W.n = 0; await new Promise(r => setTimeout(r, 500)); const s = W.sum; W.sum = null; const L = q => (.2126 * s[q] + .7152 * s[q + 1] + .0722 * s[q + 2]) / s[q + 3]; let l = 0, n = 0; for (let q = 0; q < 32; q += 4) { l += L(q) * s[q + 3]; n += s[q + 3]; } return { frames: W.n, light: +(l / n).toFixed(4), rings: [0, 1, 2, 3, 4, 5, 6, 7].map(q => +L(q * 4).toFixed(3)), discs: game.effects.stats().discs }; }));
      }
      report.push(row); console.log(JSON.stringify(row));
    }
    if (a.bench) console.log('bench', t, JSON.stringify(await page.evaluate(async () => {  // the discs on and off by turns, in one page
      W.kmh = 200; await new Promise(r => setTimeout(r, 800)); const R = game.renderer, gl = R.getContext(), px = new Uint8Array(4), at = { on: [], off: [] }, d = game.effects.discs, was = d.visible, done = () => gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
      let calls; for (let k = 0; k < 80; k++) { d.visible = !(k % 2) && was; R.render(game.scene, game.camera); done(); const t = performance.now(); for (let i = 0; i < 8; i++) R.render(game.scene, game.camera); done(); at[k % 2 ? 'off' : 'on'].push((performance.now() - t) / 8); if (k % 2 === 0) calls = R.info.render.calls; if (k % 8 === 7) await new Promise(requestAnimationFrame); }
      d.visible = was; const mid = x => x.sort((p, q) => p - q)[x.length >> 1], on = mid(at.on), off = mid(at.off), T = []; for (let i = 0; i < 60; i++) { const t = performance.now(); for (let k = 0; k < 100; k++) game.effects.update(0, game.vehicles.current); T.push((performance.now() - t) / 100); }
      return { on: +on.toFixed(3), off: +off.toFixed(3), discsMs: +(on - off).toFixed(3), calls, effectsCpuMs: +mid(T).toFixed(4) }; })));
  }
  await writeFile(join(a.out, `${a.tag}report.json`), JSON.stringify(report)); console.log('page errors', errors.length);
} finally { clearTimeout(limit); await Promise.race([browser.close(), wait(4000)]); browser.process()?.kill('SIGKILL'); }
process.exit(errors.length ? 1 : 0);
