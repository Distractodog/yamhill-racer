// What lies over the view from the seat: pictures of every vehicle inside, with all the game's boxes on, and a list of boxes that touch.
//   YR_URL=http://127.0.0.1:<port>/ node tools/seat_boxes_shots.mjs --out <dir> [--types car/truck,jet/heli] [--sizes 1280x640,1440x790] [--text 1.5] [--busy]
// --busy also shows a race's box, a drift, "Watch the replay" and a message. Prints each box's place; fails on a page error or on boxes that touch. Review the pictures.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { startGame, watchErrors } from './lib/startgame.mjs';
const ALL = 'car/race,car/sports,car/hatch,car/rally,car/tank,car/suv,car/truck,bike/dirt,bike/sport,jet/fighter,jet/stealth,jet/blackbird,jet/airliner,jet/prop,jet/stunt,jet/heli';
const { values: o } = parseArgs({ options: { out: { type: 'string', default: 'seat-shots' }, types: { type: 'string', default: ALL }, sizes: { type: 'string', default: '1280x640,1440x790' }, text: { type: 'string' }, busy: { type: 'boolean' }, cam: { type: 'string', default: '2' } } });
const SPOT = { x: 387.57, z: 470.58, yaw: -Math.PI / 2 }, wait = ms => new Promise(r => setTimeout(r, ms)), errors = []; let touching = 0;
await mkdir(o.out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 120000,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=' + (process.platform === 'win32' ? 'd3d11' : 'metal')] });
const limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 420000);
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1440, height: 790 }); watchErrors(page, 'seat', errors);
  await startGame(page, { storage: { 'yr-graphics-2': JSON.stringify({ mode: 'medium', auto: null, autoResolution: false }), 'yr-first-drive-1': '1', ...(o.text ? { 'yr-comfort-1': JSON.stringify({ text: +o.text }) } : {}) }, hold: { ...SPOT, kind: 'car' } });
  await page.evaluate(() => { document.querySelector('#first-drive button')?.click(); game.atmosphere.set?.({ cycle: false, weather: 'clear' }, false); game.atmosphere.setPreset('midday', false); });
  for (const t of o.types.split(',')) {
    const [kind, id] = t.split('/');
    await page.evaluate(async (kind, id, S, cam) => {
      const g = game; if (g.vehicles.current.step0) { g.vehicles.current.step = g.vehicles.current.step0; }
      g.vehicles.setType(kind, id); g.vehicles.switchTo(kind, { place: false }); const v = g.vehicles.current, V = v.pos.constructor, up = kind === 'jet' ? 300 : 0; v.step0 = v.step;
      v.reset(S.x, S.z, S.yaw); await new Promise(r => setTimeout(r, 900)); const home = v.pos.clone(), flat = v.quat.clone(), f = new V(0, 0, 1).applyQuaternion(flat); home.y += up;
      v.step = () => { v.pos.copy(home); v.quat.copy(flat); v.vel.copy(f).multiplyScalar(up ? 90 : 24); if (up) { v.mode = 'air'; v.throttle = .7; v.gear = 0; v.gearDown = false; v.agl = up; } v.savePrev?.(); };
      g.setCam(cam);
    }, kind, id, SPOT, +o.cam);
    await wait(1000);
    for (const size of o.sizes.split(',')) {
      const [width, height] = size.split('x').map(Number); await page.setViewport({ width, height });
      if (o.busy) await page.evaluate(() => {
        const v = game.vehicles.current, r = document.getElementById('replay-offer'), c = document.getElementById('ch-hud'); r.hidden = false; r.firstElementChild.textContent = 'Watch the replay'; r.lastElementChild.textContent = 'B';
        c.style.display = 'block'; document.body.classList.add('race-box'); c.innerHTML = '<div class="ch-name">Hwy 18 Sprint</div><div class="ch-time">1:23.45</div><div class="ch-sub">Checkpoint 12/24 · 1.24 km · WRONG WAY · turn around · best 4:56.78</div>';
        if (v.kind !== 'jet') v.drifting = true; if (v.kind === 'bike') v.washout = true; if (v.say) v.say('Message for the player', 9);
      });
      await wait(400);
      const boxes = await page.evaluate(() => ['#menu-button', '#hud', '#replay-offer', '#ch-hud', '#minimap', '.weapons-corner', 'body > .weapons-help', '.weapons-hud .weapons-ready'].map(q => { const e = document.querySelector(q), r = e?.getBoundingClientRect(); return e && r.width && getComputedStyle(e).visibility !== 'hidden' ? [q, Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom), q === '#minimap' ? '' : e.innerText.replace(/\s+/g, ' ')] : null; }).filter(Boolean));
      boxes.push(...await page.evaluate(() => { const g = game.vehicles.current.mesh.getObjectByName('mirror-glass'), out = []; if (!g || game.camera.position.distanceTo(game.vehicles.current.pos) > 5) return out; const a = g.geometry.attributes.position, V = game.camera.position.constructor, W = innerWidth, H = innerHeight;
        const parts = g.userData.parts; for (let j = 0; j < parts.length; j++) { const i = parts[j], p = Array.from({ length: (parts[j + 1] ?? a.count) - i }, (_, k) => { const q = g.localToWorld(new V().fromBufferAttribute(a, i + k)).project(game.camera); return [(q.x + 1) / 2 * W, (1 - q.y) / 2 * H]; }), x = p.map(q => q[0]), y = p.map(q => q[1]), rim = .012 * H; out.push(['mirror ' + j, Math.min(...x) - rim, Math.min(...y) - rim, Math.max(...x) + rim, Math.max(...y) + rim].map(n => typeof n === 'number' ? Math.round(n) : n)); } return out; }));
      const hits = boxes.flatMap((a, i) => boxes.slice(i + 1).filter(b => a[1] < b[3] && b[1] < a[3] && a[2] < b[4] && b[2] < a[4]).map(b => `${a[0]} x ${b[0]}`)); touching += hits.length;
      console.log(t, size, hits.length ? 'TOUCHING ' + hits.join(', ') : 'clear', JSON.stringify(boxes));
      await page.screenshot({ path: join(o.out, `${id}-${size}.jpg`), type: 'jpeg', quality: 88 });
    }
  }
  console.log('page errors', errors.length, 'touching', touching);
} finally { clearTimeout(limit); await Promise.race([browser.close(), wait(4000)]); browser.process()?.kill('SIGKILL'); }
process.exit(errors.length || touching ? 1 : 0);
