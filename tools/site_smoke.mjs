// Check the exact directory about to be uploaded, served below the Pages base path.
import { readdir, stat } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';

const root = process.argv[2];
if (!root) throw Error('Usage: node tools/site_smoke.mjs <site-directory>');

async function bytes(dir) {
  let sum = 0;
  for (const file of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, file.name);
    sum += file.isDirectory() ? await bytes(path) : (await stat(path)).size;
  }
  return sum;
}
const total = await bytes(root);
console.log('Site bytes', total);
assert(total <= 950_000_000, 'Site exceeds 950 MB');

// Count the actual cold requests at the origin, including the service worker,
// its installation and module workers. A new browser profile has no cache.
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css',
  '.webp': 'image/webp', '.json': 'application/json', '.jpg': 'image/jpeg' };
const errors = [];
let size = 0, files = 0;
const site = createServer(async (req, res) => {
  const path = new URL(req.url, 'http://127.0.0.1').pathname;
  if (!path.startsWith('/yamhill-racer/')) return res.writeHead(404).end();
  const file = join(root, path.slice('/yamhill-racer/'.length) || 'index.html');
  try {
    const info = await stat(file);
    assert(info.isFile());
    size += info.size;
    files++;
    res.writeHead(200, { 'Content-Type': mime[extname(file)] || 'application/octet-stream',
      'Content-Length': info.size, 'Cache-Control': 'no-store' });
    createReadStream(file).on('error', e => res.destroy(e)).pipe(res);
  } catch {
    errors.push(path);
    res.writeHead(404).end();
  }
});
site.listen(0, '127.0.0.1');
await once(site, 'listening');
let browser;
try {
  const { port } = site.address();
  if (process.platform === 'darwin') {
    const pid = execFileSync('lsof', ['-t', '-iTCP:' + port, '-sTCP:LISTEN'], { encoding: 'utf8' });
    assert.equal(pid.trim(), String(process.pid));
  }
  const base = 'http://127.0.0.1:' + port + '/yamhill-racer/';
  console.log('Serving', root, 'at', base);
  browser = await puppeteer.launch({
    executablePath: process.env.CHROME_PATH || puppeteer.executablePath('chrome'),
    args: process.platform === 'linux' ? ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : ['--enable-gpu', '--use-angle=metal'],
  });
  const page = await browser.newPage();
  page.on('pageerror', err => errors.push(err.message));
  const local = request => request.url().startsWith(base);
  page.on('response', r => { if (local(r.request()) && !r.ok()) errors.push(r.status() + ' ' + r.url()); });
  page.on('requestfailed', r => { if (local(r)) errors.push(r.url() + ' ' + r.failure()?.errorText); });
  await page.setRequestInterception(true);
  page.on('request', r => r.url().startsWith('https:') ? r.abort() : r.continue());
  await page.goto(base + '?nostats&sw=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.game?.sessionSpawn?.blocked && game.minimap.open &&
    document.querySelector('#fullmap.open canvas')?.getBoundingClientRect().width > 100, { timeout: 90000 });
  console.log('Startup requests', files, 'bytes', size);
  assert(size > 0 && size <= 8_000_000, 'Startup exceeds 8 MB');
  assert.deepEqual(errors, []);
} finally {
  site.close();
  await browser?.close();
}
