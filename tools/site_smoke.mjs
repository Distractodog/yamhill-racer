// Check the exact directory about to be uploaded, served below the Pages base path.
import { readdir, stat } from 'node:fs/promises';
import { join, extname } from 'node:path';
import { createServer } from 'node:http';
import { createReadStream } from 'node:fs';
import { once } from 'node:events';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { startGame } from './lib/startgame.mjs';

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
const served = new Set();                       // addresses answered 200, with their query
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
    served.add(req.url);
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
    protocolTimeout: 600000,
    executablePath: process.env.CHROME_PATH || puppeteer.executablePath('chrome'),
    args: process.platform === 'linux' ? ['--no-sandbox', '--enable-unsafe-swiftshader', '--use-angle=swiftshader'] : ['--enable-gpu', '--use-angle=metal'],
  });
  const local = request => request.url().startsWith(base);
  // driving: a download the game itself stopped, or one cut off by closing the page, is not a fault
  const watch = async (page, driving = false) => {
    page.on('pageerror', err => errors.push(err.message));
    page.on('response', r => { if (local(r.request()) && !r.ok()) errors.push(r.status() + ' ' + r.url()); });
    page.on('requestfailed', r => { if (local(r) && !(driving && r.failure()?.errorText === 'net::ERR_ABORTED')) errors.push(r.url() + ' ' + r.failure()?.errorText); });
    await page.setRequestInterception(true);
    page.on('request', r => r.url().startsWith('https:') ? r.abort() : r.continue());
  };
  const page = await browser.newPage();
  await watch(page);
  await page.goto(base + '?nostats&sw=1', { waitUntil: 'domcontentloaded', timeout: 90000 });
  await page.waitForFunction(() => window.game?.sessionSpawn?.blocked && game.minimap.open &&
    document.querySelector('#fullmap.open canvas')?.getBoundingClientRect().width > 100, { timeout: 90000 });
  console.log('Startup requests', files, 'bytes', size);
  assert(size > 0 && size <= 8_000_000, 'Startup exceeds 8 MB');
  assert.deepEqual(errors, []);
  page.removeAllListeners('requestfailed');     // closing cuts off what is still loading
  await page.close();

  // The map above starts no tile workers. Drive off in both looks, each in a new profile, and require the packed
  // workers. Software drawing is slow: the limits are long and nothing here depends on the frame rate.
  for (const [look, query, workers] of [
    ['plain look', '?nostats&sw=1&look=plain', ['src-tileworker.js']],
    ['real look', '?nostats&sw=1', ['src-tileworker.js?look=real', 'src-look-closeworker.js?look=real']],
  ]) {
    served.clear();
    const began = Date.now(), context = await browser.createBrowserContext(), page = await context.newPage();
    await page.setViewport({ width: 800, height: 600 });
    await watch(page, true);
    page.on('console', m => { if (/^(Tile worker unavailable|close houses:)/.test(m.text())) errors.push(m.text()); });
    const missing = () => workers.filter(name => ![...served].some(path => path.endsWith('/' + name)));
    let failure;
    try {
      await startGame(page, { url: base + query, timeout: 300000 });   // returns when the tiles are loaded
      for (const end = Date.now() + 60000; missing().length && !errors.length && Date.now() < end;)
        await new Promise(done => setTimeout(done, 250));
    } catch (err) { failure = err; }
    assert.deepEqual(errors, [], look + ': errors on the page');
    if (failure) throw failure;
    assert.deepEqual(missing(), [], look + ': workers never loaded');
    console.log(look, 'tiles loaded with', workers.join(' and '), 'in', Math.round((Date.now() - began) / 1000), 's');
    await context.close();
  }
} finally {
  site.close();
  await browser?.close();
}
