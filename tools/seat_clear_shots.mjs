// The view from the seat of cars and bikes that roll over or fall, in the real game (crashview.js keepSeatClear): one row per
// crash, the same crash without the correction (its line taken out of main.js) above the one with it, and numbers.
//   YR_URL=http://127.0.0.1:<port>/ ~/argus-runs/.heavy/heavy nice -n 10 node tools/seat_clear_shots.mjs --out <file.jpg> [--types race,sports,truck,dirt]
import { readFile, writeFile } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { startGame, watchErrors } from './lib/startgame.mjs';
const { values } = parseArgs({ options: { out: { type: 'string', default: '/tmp/seat-clear.jpg' }, types: { type: 'string', default: 'race,sports,truck,dirt' } } });
const LINE = /^.*keepSeatClear\(camera.*$/m, errors = [], bad = [], rows = [], W = 480, H = 300;
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 240000);
try {
  for (const tag of ['before', 'now']) {
    const page = await browser.newPage(); await page.setViewport({ width: 960, height: 600 }); watchErrors(page, tag, errors); page.setDefaultTimeout(120000);
    page.on('console', m => { if (m.type() === 'error' && !/favicon|cloudflareinsights|ERR_/.test((m.location().url || '') + m.text())) { errors.push(m.text()); console.log('CONSOLE', m.text().slice(0, 300)); } });
    if (tag === 'before') { const main = await readFile(new URL('../game/src/main.js', import.meta.url), 'utf8'); if (!LINE.test(main)) throw new Error('the line is gone from main.js');
      await page.setRequestInterception(true); page.on('request', r => /\/src\/main\.js/.test(r.url()) ? r.respond({ contentType: 'text/javascript', body: main.replace(LINE, '') }) : r.continue()); }
    await page.evaluateOnNewDocument(() => { const raf = window.requestAnimationFrame.bind(window); let queue = [], last = 0;      // a clock of its own, as crash_view_shots.mjs
      window.requestAnimationFrame = f => window.hand ? queue.push(f) : raf(t => { last = t; window.hand ? queue.push(f) : f(t); }); window.tick = ms => { last += ms; const q = queue; queue = []; for (const f of q) f(last); }; });
    await startGame(page, { storage: { 'yr-graphics-2': JSON.stringify({ mode: 'medium', auto: null, autoResolution: false }) } });
    await page.addStyleTag({ content: '#replay-offer { display: none !important; }' });
    const made = await page.evaluate(async (types, W, H) => {
      const g = game, out = [], canvas = g.renderer.domElement; g.atmosphere.set?.({ cycle: false, weather: 'clear' }, false); g.atmosphere.setPreset('midday', false); await new Promise(r => setTimeout(r, 1500)); window.hand = true; await new Promise(r => setTimeout(r, 200));
      const V = g.car.pos.constructor, up = new V(), step = async n => { for (let i = 0; i < n; i++) { if (i % 4 === 0) await new Promise(r => setTimeout(r, 0)); tick(1000 / 60); } };
      const above = () => { const p = g.camera.position; return p.y - g.world.heightAt(p.x, p.z, p.y + .6); }, press = code => { for (const t of ['keydown', 'keyup']) window.dispatchEvent(new KeyboardEvent(t, { code: 'Key' + code, key: code.toLowerCase(), bubbles: true })); };
      for (const type of types) for (const slope of [false, true]) {
        const kind = ['dirt', 'sport'].includes(type) ? 'bike' : 'car', [x, z, yaw] = slope ? [-675, -45, 0] : [-540, 45, 0], shots = [], S = { type, slope, low: 9 };
        const shot = label => { const c = document.createElement('canvas'); c.width = W; c.height = H; const k = c.getContext('2d'); k.drawImage(canvas, 0, 0, W, H); k.fillStyle = '#000'; k.fillRect(0, 0, W, 20); k.fillStyle = '#fff'; k.font = '14px sans-serif'; k.fillText(label, 6, 15); shots.push(c.toDataURL('image/jpeg', .88)); };
        g.setCam(0); g.vehicles.setType(kind, type); g.vehicles.switchTo(kind, { place: false }); const v = g.vehicles.current; v.reset(x, z, yaw); v._lastLoaded = null; g.setCam(2); await step(30); S.usual = above(); shot(`${type}${slope ? ' on a slope' : ''}: usual view`);
        const n = kind === 'bike' ? [12, 60] : [12, 100]; if (kind === 'bike') { v.vel.set(0, 0, 12); v.lean = .6; v.bail(); } else { v.pos.y += .8; v.quat.multiply(v.quat.clone().setFromAxisAngle(new V(0, 0, 1), Math.PI)); v.vel.set(0, 0, 3); v.savePrev(); }
        for (const k of n) { for (let i = 0; i < k; i++) { await step(1); S.low = Math.min(S.low, above()); } shot(`${(k === n[0] ? n[0] : n[0] + n[1]) / 60 | 0 ? 'at rest' : 'going over'}, eye ${(above() * 100).toFixed(0)} cm over the ground`); }
        S.up = +up.set(0, 1, 0).applyQuaternion(v.quat).y.toFixed(2); press('F'); await step(1); S.f = above(); S.upF = +up.set(0, 1, 0).applyQuaternion(v.quat).y.toFixed(2); await step(30); shot('after F'); out.push({ S, shots });
      }
      return out;
    }, values.types.split(','), W, H);
    for (const { S, shots } of made) { for (const k of ['low', 'usual', 'f']) S[k] = +S[k].toFixed(3); console.log(tag, JSON.stringify(S)); rows.push({ tag, key: S.type + S.slope, shots }); if (tag === 'now' && (S.low < .1 || S.upF < .6)) bad.push(S.type); }
    await page.close();
  }
  const keys = [...new Set(rows.map(r => r.key))], sheet = await browser.newPage(); await sheet.setViewport({ width: W * 4 + 90, height: (H + 4) * rows.length });
  await sheet.setContent(`<body style="margin:0;background:#222;color:#fff;font:bold 18px sans-serif">${keys.flatMap(k => rows.filter(r => r.key === k)).map(r => `<div style="display:flex;align-items:center;height:${H}px;margin-bottom:4px"><div style="width:90px;text-align:center">${r.tag}</div>${r.shots.map(s => `<img src="${s}" width="${W}" height="${H}">`).join('')}</div>`).join('')}`);
  await writeFile(values.out, await sheet.screenshot({ type: 'jpeg', quality: 82 }));
  console.log('page errors', errors.length, 'failed', bad.length, bad.join(' '));
} finally { clearTimeout(limit); await Promise.race([browser.close(), new Promise(r => setTimeout(r, 4000))]); browser.process()?.kill('SIGKILL'); }
process.exit(errors.length || bad.length ? 1 : 0);
