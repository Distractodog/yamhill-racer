// Where our own code's time goes in one view (Chrome's profiler, 4 s at the screen's own rhythm):
//   YR_URL=... node tools/look/cpu.mjs [view] [level] [real|old]
import { readFileSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { startGame, holdCar, watchErrors, GAME_URL } from '../lib/startgame.mjs';
const [view = 'main', level = 'high', look = 'real'] = process.argv.slice(2), win = process.platform === 'win32', p = JSON.parse(readFileSync(new URL('./views.json', import.meta.url)))[view];
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (win ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', win ? '--use-angle=d3d11' : '--use-angle=metal'] }), stop = setTimeout(() => { console.log('TIME LIMIT'); b.close(); }, +(process.env.LIMIT || 85) * 1000);
try {
  const page = await b.newPage(); await page.setViewport({ width: 1920, height: 1080 }); watchErrors(page, look, []);
  await startGame(page, { url: GAME_URL + '?nostats' + (look === 'real' ? '&look=real' : '&look=plain') + (process.env.QUERY || ''), spawn: { x: p.x, z: p.z }, storage: { 'yr-graphics-2': JSON.stringify({ mode: level, auto: null, autoResolution: false }) } });
  await page.waitForFunction(() => game.warmup.done && game.scene.getObjectByName('sky-backdrop'), { timeout: 60000 }); await holdCar(page, p); await new Promise(r => setTimeout(r, 2500));
  await page.evaluate(() => { const ask = window.requestAnimationFrame; window.took = []; window.requestAnimationFrame = f => ask(n => { const t = performance.now(); f(n); took.push(performance.now() - t); }); });
  const c = await page.createCDPSession(); await c.send('Profiler.enable'); await c.send('Profiler.setSamplingInterval', { interval: 500 }); await c.send('Profiler.start'); await new Promise(r => setTimeout(r, 4000)); const { profile } = await c.send('Profiler.stop');
  const took = await page.evaluate(() => took.sort((a, b) => a - b)), frames = took.length, self = new Map(), at = new Map(profile.nodes.map(n => [n.id, n])), own = new Map(), whole = new Map(), up = new Map();
  for (const n of profile.nodes) for (const k of n.children || []) up.set(k, n.id);
  const name = n => `${n.callFrame.functionName || '(anon)'} ${n.callFrame.url.split('/').pop().split('?')[0]}:${n.callFrame.lineNumber + 1}${n.callFrame.url.includes('three.module') ? ':' + n.callFrame.columnNumber : ''}`;
  profile.samples.forEach((id, i) => { const dt = profile.timeDeltas[i] / 1000, seen = new Set(); own.set(name(at.get(id)), (own.get(name(at.get(id))) || 0) + dt); for (let q = id; q !== undefined; q = up.get(q)) { const k = name(at.get(q)); if (!seen.has(k)) { seen.add(k); whole.set(k, (whole.get(k) || 0) + dt); } } });
  const top = (m, n) => [...m].sort((a, b) => b[1] - a[1]).slice(0, n).map(([k, t]) => `${(t / frames).toFixed(2)} ${k}`).join('\n');
  // the car's physics are the same in both looks: a yardstick for how fast the computer runs just now
  const share = (re, m = whole) => { for (const [k, t] of m) if (re.test(k)) return t / frames; return 0; }, step = share(/^step car\.js/);
  console.log(look, level, view, 'calls', await page.evaluate(() => new Promise(r => { const i = game.renderer.info; i.autoReset = false; i.reset(); requestAnimationFrame(() => { i.reset(); requestAnimationFrame(() => { r(i.render.calls); i.autoReset = true; }); }); })), '| in physics steps: frame', (share(/^frame main/) / step).toFixed(1), 'drawing', (share(/^render three/) / step).toFixed(1));
  console.log(look, level, view, `${frames} frames, median ${took[frames >> 1].toFixed(1)} ms\n-- itself, ms a frame\n${top(own, 22)}\n-- with what it calls\n${top(whole, 34)}`);
} catch (e) { console.log('FAILED', e.message); process.exitCode = 1; } finally { clearTimeout(stop); await b.close(); }
