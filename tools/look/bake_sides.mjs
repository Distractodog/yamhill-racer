// Which leaves of the detailed look's trees can be seen from which side: node tools/look/bake_sides.mjs [share that may change]
// Writes game/assets/look/sides.bin (24 kB, one bit a leaf and side). Again after any change to treemodels.js or the leaf pictures.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
const root = path.resolve('game'), win = process.platform === 'win32', page0 = new URL('./bake_sides.html', import.meta.url), TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.webp': 'image/webp' };
const server = http.createServer((q, s) => { const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), file = u === '/bake' ? page0 : path.join(root, path.normalize(u)); if (u !== '/bake' && !String(file).startsWith(root) || !fs.existsSync(file)) { s.writeHead(404).end(); return; } s.writeHead(200, { 'content-type': u === '/bake' ? 'text/html' : TYPES[path.extname(u)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(s); }).listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (win ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: true, protocolTimeout: 100000, args: ['--enable-gpu', '--ignore-gpu-blocklist', win ? '--use-angle=d3d11' : '--use-angle=metal'] }), stop = setTimeout(() => { console.log('TIME LIMIT'); b.close(); }, 95000);
try {
  const p = await b.newPage(); p.on('pageerror', e => console.log('PAGE ERROR', e.message)); await p.goto(`http://127.0.0.1:${server.address().port}/bake`); await p.waitForFunction('window.ready', { timeout: 20000 });
  const o = await p.evaluate(loss => bake(loss), +(process.argv[2] || .08)); console.log(o.report.join('\n')); fs.writeFileSync('game/assets/look/sides.bin', Buffer.from(o.bytes)); console.log(o.bytes.length, 'bytes');
} catch (e) { console.log('FAILED', e.message); process.exitCode = 1; } finally { clearTimeout(stop); await b.close(); server.close(); }
