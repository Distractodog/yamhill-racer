// Records what the game itself plays: every engine through the revs of the clip Ethan picked (lib/sounddrive.mjs) and
// through a 15 s drive with the game's own gears (drive-<id>), flat out for a minute (flatout-<id>), cruising (cruise-<id>), and each effect alone, through the real CarAudio in an OfflineAudioContext in headless Chrome.
//   node tools/sound_render.mjs --out <folder> [ids]     (heavy gate; no server needed)
// Writes <id>.f32 (mono, 48 kHz, game level) and prints peak and loudness. ids: see IDS below; default all; `all`, `all2` = you and four others beside you crash at once.
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { lufs } from './lib/sounddsp.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), args = process.argv.slice(2), at = args.indexOf('--out');
const out = at < 0 ? '/tmp/yr-sound-render' : args.splice(at, 2)[1];
const ENG = ['race', 'sports', 'sport', 'fighter', 'truck', 'tank', 'dirt', 'formula', 'muscle', 'classic', 'rally', 'heli', 'airliner', 'prop', 'stunt', 'stealth', 'blackbird'];
const IDS = [...ENG, 'squeal', 'gravel', 'crash', 'knock', 'wind', ...['drive', 'flatout', 'cruise'].flatMap(k => ENG.map(id => `${k}-${id}`)), 'all', 'all2'];
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.json': 'application/json', '.webm': 'video/webm', '.wav': 'audio/wav' };
fs.mkdirSync(out, { recursive: true });
const server = http.createServer((q, r) => {
  const rel = decodeURIComponent(new URL(q.url, 'http://x').pathname);
  if (q.method === 'POST') return q.pipe(fs.createWriteStream(path.join(out, path.basename(rel)))).on('finish', () => r.end('ok'));
  if (rel === '/') return r.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><title>sound</title>');
  const f = rel.startsWith('/lib/') ? path.join(ROOT, 'tools', path.normalize(rel)) : path.join(ROOT, 'game', path.normalize(rel)); if (!fs.existsSync(f)) return r.writeHead(404).end();
  r.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(r);
});
await new Promise(ok => server.listen(0, '127.0.0.1', ok));
let browser;
try {
  browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 300000, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
  const page = await browser.newPage(), errors = [];
  page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (['error', 'warn'].includes(m.type()) && !/favicon/.test(m.location()?.url || '')) errors.push(m.text()); });
  await page.goto(`http://127.0.0.1:${server.address().port}/`);
  // eight at a time
  const queue = args.length ? [...args] : [...IDS], work = async () => { for (let id; (id = queue.shift());) await render(id); }, render = async id => {
    const info = await page.evaluate(async id => {
      const { CarAudio } = await import('/src/audio.js'), { gearTops, ENGINES } = await import('/src/audio/engines.js'), { sharedDrive, jetClip, bikeClip, CLIPS, untouchedClip, leverClip } = await import('/lib/sounddrive.mjs'), page = sharedDrive();
      const lin = (k, t) => { let i = 1; while (i < k.length - 1 && k[i][0] < t) i++; const [a, x] = k[i - 1], [b, y] = k[i]; return x + (y - x) * Math.min(1, Math.max(0, (t - a) / (b - a))); };
      const PRE = 1.5, STEP = 1 / 60, effect = ['squeal', 'gravel', 'crash', 'knock', 'wind', 'all', 'all2'].includes(id), flat = id.startsWith('flatout-'), cruise = id.startsWith('cruise-'), clip = !effect && !id.includes('-'), type = id.includes('-') ? id.split('-')[1] : effect ? (id === 'wind' ? 'fighter' : id === 'all2' ? 'truck' : 'sports') : id;
      const kind = ['fighter', 'stealth', 'blackbird', 'airliner', 'prop', 'stunt', 'heli'].includes(type) ? 'jet' : ['sport', 'dirt'].includes(type) ? 'bike' : 'car', seconds = effect ? (id === 'wind' ? 8 : 7) : flat ? 60 : cruise ? 12 : clip && CLIPS[id] ? CLIPS[id].seconds : 15, p = ENGINES[type], T = p.gears ? gearTops(p, 1000) : [1, 1, 1, 1];
      const ctx = new OfflineAudioContext(1, Math.round((seconds + PRE) * 48000), 48000), voices = [], n = id.startsWith('all') ? 5 : 1;
      for (let i = 0; i < n; i++) { const a = new CarAudio({ ctx, out: ctx.destination, remote: i > 0 }); a.start(); if (i) { const far = ctx.createGain(); far.gain.value = .4; far.connect(ctx.destination); a.master.disconnect(); a.engineOut.disconnect(); a.master.connect(far); a.engineOut.connect(far); } if (effect && !id.startsWith('all')) a.engineOut.gain.value = 0; if (!effect) a.master.gain.value = 0; voices.push(a); }
      const vs = voices.map((a, i) => { const [k, ty] = [[kind, type], ...(id === 'all2' ? [['car', 'rally'], ['bike', 'dirt'], ['jet', 'heli'], ['jet', 'blackbird']] : [['car', 'race'], ['bike', 'sport'], ['jet', 'fighter'], ['jet', 'stealth']])][i]; return { kind: k, type: ty, grounded: true, mode: 'ground', surface: 3, slip: 0, hit: 0, landing: 0, throttle: 0, t: { topSpeed: 1000 }, vel: { x: 0, length() { return Math.abs(this.x); } } }; });
      const speed = [[0, 0], [2, 0], [3.9, T[0]], [5.5, T[1]], [7.4, T[2]], [9.3, T[3]], [10.3, T[3] * .85], [12.75, T[1] * .75], [15, T[1] * .77]], th = [[0, 0], [1.98, 0], [2.02, 1], [9.3, 1], [9.33, 0], [12.75, 0], [12.8, .32], [15, .32]], log = [];
      const step = (v, a, t, first) => {
        let throttle = lin(th, t), kmh = lin(speed, t);
        if (flat) { throttle = 1; kmh = 1000; }
        if (cruise) { throttle = .5; kmh = T[Math.min(2, T.length - 1)] * .62; }
        if (v.kind === 'jet') { v.mode = 'air'; v.grounded = false; throttle = id === 'wind' ? 0 : t < 2 ? 0 : t < 7.4 ? .95 : t < 11.4 ? 1 : .1; kmh = id === 'wind' ? lin([[0, 60], [6, 360], [7, 360], [8, 200]], t) : 0; if (flat) throttle = 1; if (cruise) throttle = .65; }
        if (type === 'heli') { v.mode = cruise || flat || t > 4 && t < 13 ? 'air' : 'ground'; throttle = cruise || flat ? 1 : lin([[0, .35], [2, .35], [3.2, 1], [14, 1], [15, .55]], t); kmh = cruise ? 200 : 0; v.vel.y = flat ? 10 : cruise ? 0 : lin([[4, 0], [5, 8], [7.5, 8], [8, 0], [9.5, 0], [10, -9], [13, -4]], t); }
        else if (id === 'squeal') { kmh = 80; v.slip = lin([[0, .04], [.3, .10], [1.6, .19], [3, .29], [4.8, .54], [5.9, .515], [6.6, .09], [7, .04]], t); }
        else if (id === 'gravel') { v.surface = 4; kmh = lin([[0, 6], [4.8, 85], [6, 100], [7, 50]], t); v.slip = lin([[3.8, .04], [4.6, .54], [6.2, .54], [6.8, .04]], t); }
        else if (id === 'crash') { kmh = 0; v.hit = t > .3 && t < .4 ? 40 : 0; }
        else if (id === 'knock') { kmh = 0; v.hit = [[.3, 4], [1.2, 5.5], [2.1, 7], [3.3, 12], [5, 20]].reduce((h, [a, b]) => t > a && t < a + .1 ? b : h, 0); }
        else if (id.startsWith('all')) { kmh = 260; throttle = 1; v.slip = first ? .6 : .5; v.surface = first ? 3 : 4; v.hit = t > 1 + .05 * vs.indexOf(v) && t < 1.4 ? 45 : 0; }
        v.throttle = throttle; v.vel.x = kmh / 3.6; a.update(v, { throttle, brake: 0 }, STEP); if (!effect && first) log.push([+t.toFixed(3), a.engine.st.rpm || a.engine.st.spool, a.engine.st.ab]);
      };
      // the clip's own revs instead of the gearbox's
      if (clip) voices[0].engine.updateReal = function (v, input, part, t) {
        const s = Math.max(0, t - PRE), k = Math.min(14999, Math.round(s * 1000)), w = CLIPS[type] ? { ...untouchedClip(type, s), cut: 1, on: 1 } : ['airliner', 'prop', 'stealth'].includes(type) ? { ...leverClip(type, s), cut: 1, on: 1 } : kind === 'jet' ? { ...jetClip(s), throttle: 0, cut: 1, on: 1 } : kind === 'bike' ? { ...bikeClip(s), cut: 1, burner: 0, on: 1 } : { revs: page.n[k], throttle: page.th[k], cut: page.cut[k] ? .4 : 1, burner: 0, on: 1 };
        part.last = w; this.st.rpm = w.revs; this.st.ab = w.burner; if (part.params) for (const q in part.params) part.params[q].setTargetAtTime(w[q], t, .012);
      };
      let missing = 1;
      for (let k = 0; k * STEP < seconds + PRE - .02; k++) ctx.suspend(k * STEP).then(async () => {
        voices.forEach((a, i) => step(vs[i], a, k * STEP - PRE, i === 0));
        if (k === 0 && ['squeal', 'gravel', 'all', 'all2'].includes(id)) voices.forEach(a => a.effects.startTyres());
        if (k === 1 || k === 3) { const t0 = performance.now(); do { await new Promise(r => setTimeout(r, 100)); missing = voices.filter(a => a.engine.part.real && !a.engine.part.node).length; } while (missing && performance.now() - t0 < 20000); }
        ctx.resume();
      });
      const x = (await ctx.startRendering()).getChannelData(0).slice(PRE * 48000);
      await fetch(`/${id}.f32`, { method: 'POST', body: x }); await fetch(`/${id}.json`, { method: 'POST', body: JSON.stringify(log.filter(l => l[0] >= 0)) });
      return { missing, real: !!voices[0].engine.part.node };
    }, id);
    const b = fs.readFileSync(path.join(out, id + '.f32')), x = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
    console.log(`${id.padEnd(15)} ${(x.length / 48000).toFixed(1)} s  peak ${(20 * Math.log10(peak)).toFixed(1)} dBFS  ${lufs(x).toFixed(1)} LUFS  ${info.real ? 'recording' : 'no recording'}`);
  };
  await Promise.all(Array.from({ length: 8 }, work));
  if (errors.length) { console.log('PAGE ERRORS\n' + errors.join('\n')); process.exitCode = 1; }
} finally { await browser?.close().catch(() => {}); server.close(); server.closeAllConnections?.(); }
