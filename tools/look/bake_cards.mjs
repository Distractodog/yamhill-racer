// The cards of the detailed look from the downloaded scans: node tools/look/bake_cards.mjs <folder with raw/> [card ...]
// Writes <folder>/cards/<card>.rgba (2048², colour then normals); pack_look.py makes the game's pictures of them.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
const [src, ...only] = process.argv.slice(2), root = process.cwd();
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.gltf': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg' };
const server = http.createServer((q, s) => {
  const u = decodeURIComponent(new URL(q.url, 'http://x').pathname), base = u.startsWith('/src/') ? path.resolve(src) : root, file = path.join(base, path.normalize(u.replace(/^\/src/, '')));
  if (!file.startsWith(base) || !fs.existsSync(file)) { s.writeHead(404).end(); return; }
  s.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' }); fs.createReadStream(file).pipe(s);
}).listen(0, '127.0.0.1');
await new Promise(r => server.once('listening', r));
const browser = await puppeteer.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: 'new', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'], protocolTimeout: 90000 });
try {
  const page = await browser.newPage(); page.on('pageerror', e => console.log('PAGE ERROR', e.message)); const said = new Set(); page.on('console', m => { const t = m.text().slice(0, 600); if (['error', 'warn'].includes(m.type()) && !said.has(t) && said.size < 6) { said.add(t); console.log(t); } });
  await page.goto(`http://127.0.0.1:${server.address().port}/tools/look/bake_cards.html`); await page.waitForFunction(() => window.names, { timeout: 20000 });
  fs.mkdirSync(path.join(src, 'cards'), { recursive: true });
  if (process.env.V) console.log(await page.evaluate(async m => Object.keys(await model(m)), process.env.V));
  for (const n of await page.evaluate(() => names)) if (!only.length || only.includes(n)) { const t = Date.now(), parts = await page.evaluate(n => bake(n), n); fs.writeFileSync(path.join(src, 'cards', n + '.rgba'), Buffer.concat(parts.map(p => Buffer.from(p, 'base64')))); console.log(n, Date.now() - t, 'ms'); }
} finally { await browser.close(); server.close(); }
