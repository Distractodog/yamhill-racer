// Flickering paint: renders every vehicle at 5–400 m with tiny camera steps (the game's camera and light) and counts the
// pixels that jump and jump back. Own server and headless Chrome, about a minute; heavy gate.
//   node tools/paint_flicker_test.mjs [--game <game folder>] [--only jet:fighter,car:sports] [--dist 5,50] [--json out.json]
// Columns, six views added up: fight/copy lines+rest. `fight` = pixels where two layers lie closer than the depth
// buffer can tell (they change with its rounding alone), `copy` = the same on another player's merged copy, `lines` = pixels that jump in steps of 0.05 px
// because of the panel lines, `rest` = the same on every other edge of the model.
// CHROME_PATH chooses the browser. Exits 1 when a vehicle's layers fight at 10 m or more
// (at 5 m the camera is almost touching wings and fins).
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';

const here = path.dirname(fileURLToPath(import.meta.url)), args = process.argv.slice(2), arg = (k, d) => args.includes(k) ? args[args.indexOf(k) + 1] : d;
const game = path.resolve(arg('--game', path.join(here, '../game')));
const ALL = ['jet:fighter', 'jet:stealth', 'jet:blackbird', 'jet:airliner', 'jet:prop', 'jet:stunt', 'jet:heli',
  'car:race', 'car:sports', 'car:hatch', 'car:suv', 'car:rally', 'car:truck', 'car:tank', 'bike:dirt', 'bike:sport'];
const LIMIT = 30;                                   // pixels in one view of 640 × 480: where solid parts cross each other a few always do
const chrome = [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(p => p && fs.existsSync(p));
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css', '.webp': 'image/webp', '.png': 'image/png' };

export async function openPage(folder, run) {
  const server = http.createServer((q, r) => {
    const p = decodeURIComponent(new URL(q.url, 'http://x').pathname), file = p === '/' ? path.join(here, 'paint_flicker.html') : path.join(folder, path.normalize(p.replace(/^\/game\//, '/')));
    fs.readFile(file, (e, data) => { r.writeHead(e ? 404 : 200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); r.end(e ? '' : data); });
  });
  await new Promise(r => server.listen(0, '127.0.0.1', r));
  let browser; const stop = setTimeout(() => { console.log('FAIL time limit'); browser?.process()?.kill(); process.exit(1); }, 240000);
  try {
    browser = await puppeteer.launch({ executablePath: chrome, headless: 'new', args: ['--enable-gpu', '--ignore-gpu-blocklist'] });
    const page = await browser.newPage(); page.on('pageerror', e => { console.log('PAGE ERROR', e.message); process.exitCode = 1; });
    await page.goto(`http://127.0.0.1:${server.address().port}/`); await page.waitForFunction('window.ready', { timeout: 30000 });
    return await run(page);
  } finally { clearTimeout(stop); await browser?.close(); server.close(); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await openPage(game, async page => {
  console.log(await page.evaluate('gpu'));
  const only = arg('--only', '').split(',').filter(Boolean), dist = arg('--dist', '5,10,20,35,60,100,200,400').split(',').map(Number), out = {};
  for (const name of ALL.filter(n => !only.length || only.includes(n))) {
    const [kind, type] = name.split(':');
    const rows = await page.evaluate((kind, type, dist) => {
      show(kind, type, false); const cost = info(), lift = sunk(), views = f => Array.from({ length: VIEWS }, (_, v) => f(v));
      const rows = dist.map(d => ({ d, fight: views(v => fight(v, d)), all: views(v => jumps(v, d)), bare: d > 80 ? null : views(v => jumps(v, d, { ink: false })) }));
      show(kind, type, true); for (const r of rows) r.lines = r.all.map((n, v) => r.bare ? n - r.bare[v] : 0), r.copy = views(v => fight(v, r.d));
      return { cost, lift, rows };
    }, kind, type, dist);
    out[name] = rows; const sum = a => a.reduce((x, y) => x + y, 0), bad = rows.rows.filter(r => r.d >= 10 && Math.max(...r.fight, ...r.copy) > LIMIT);
    if (bad.length) process.exitCode = 1;
    console.log(`${bad.length ? 'FAIL' : 'ok  '} ${name.padEnd(14)} ${rows.cost.calls} calls ${rows.cost.triangles} tris, lines ${rows.lift.lowest} mm ${rows.lift.share}% sunk | ` + rows.rows.map(r => `${r.d}m ${sum(r.fight)}/${sum(r.copy)} ${sum(r.lines)}+${sum(r.bare || r.all)}`).join(' | '));
  }
  if (arg('--json')) fs.writeFileSync(arg('--json'), JSON.stringify(out));
});
