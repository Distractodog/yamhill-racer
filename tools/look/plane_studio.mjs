// Aircraft exteriors and flight decks. Serve the repository root on port 8197.
// YR_STUDIO=http://127.0.0.1:8197 node tools/look/plane_studio.mjs out.jpg '[{"type":"fighter","turn":0.8},{"type":"fighter","view":"inside"}]'
// Turn and elevation (up) in radians, view in spans, gear and flap from 0 to 1. --plain uses the lightweight aircraft.
import puppeteer from 'puppeteer-core'; import fs from 'node:fs'; import { execFileSync } from 'node:child_process';
const args = process.argv.slice(2), plain = args.includes('--plain'), [out, list, cols = '2'] = args.filter(a => a !== '--plain'), errors = [];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] }), stop = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); }, 60000);
try {
  const page = await browser.newPage(); page.on('pageerror', e => errors.push(e.message)); page.on('console', m => { if (['error', 'warn'].includes(m.type()) && !/favicon/.test(m.text() + m.location().url)) errors.push(m.text().slice(0, 900)); });
  await page.setViewport({ width: 800, height: 600 }); await page.goto(`${process.env.YR_STUDIO || 'http://127.0.0.1:8197'}/tools/look/plane_studio.html${plain ? '' : '?look=real'}`); await page.waitForFunction(() => window.ready, { timeout: 20000 });
  const files = []; let i = 0; for (const s of JSON.parse(list)) { const info = await page.evaluate(s => shoot(s), s), url = await page.evaluate(() => document.querySelector('canvas').toDataURL('image/jpeg', .92)), f = `${out}.${i++}.jpg`; fs.writeFileSync(f, Buffer.from(url.split(',')[1], 'base64')); files.push(f); console.log(JSON.stringify(info)); }
  if (files.length > 1) { const n = files.length, c = Math.min(n, +cols), [w, h] = [JSON.parse(list)[0].w || 1024, JSON.parse(list)[0].h || 576]; execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...files.flatMap(f => ['-i', f]), '-filter_complex', files.map((_, k) => `[${k}]scale=${w}:${h}[a${k}]`).join(';') + ';' + files.map((_, k) => `[a${k}]`).join('') + `xstack=inputs=${n}:layout=${files.map((_, k) => `${(k % c) * w}_${Math.floor(k / c) * h}`).join('|')}`, '-q:v', '3', out]); } else fs.copyFileSync(files[0], out);
  files.forEach(f => fs.unlinkSync(f));
} catch (e) { errors.push(String(e.stack).slice(0, 800)); } finally { clearTimeout(stop); await Promise.race([browser.close(), new Promise(r => setTimeout(r, 3000))]); browser.process()?.kill('SIGKILL'); }
console.log(errors.length ? 'ERRORS\n' + [...new Set(errors)].join('\n') : 'ok');
if (errors.length) process.exitCode = 1;
