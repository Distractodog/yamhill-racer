// How heavy the game is on a phone (or a desktop window): MB downloaded for the start and for the distance of ten minutes'
// driving (16.7 km, gone through in a minute), and the memory of the page's own processes. Headless Chrome on a Mac, not a phone.
//   node tools/touch_weight.mjs <game folder> [phone|desktop] [seconds]
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { execFileSync } from 'node:child_process';
import { gzipSync } from 'node:zlib';
import { join, extname, resolve } from 'node:path';
import { launch, wait } from './lib/touchpage.mjs';
const [folder = 'game', device = 'phone', seconds = '60'] = process.argv.slice(2), root = resolve(folder), types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.webp': 'image/webp', '.avif': 'image/avif', '.png': 'image/png' };
let sent = 0; const by = {}, packed = new Map();
// text is counted compressed, as GitHub Pages sends it
const server = createServer(async (q, r) => {
  const path = decodeURIComponent(q.url.split('?')[0]).replace(/\/$/, '/index.html');
  try {
    const body = await readFile(join(root, path)), type = types[extname(path)] || 'application/octet-stream', text = /text|json/.test(type);
    if (text && !packed.has(path)) packed.set(path, gzipSync(body));
    const out = text ? packed.get(path) : body; sent += out.length; const kind = path.startsWith('/assets/') ? path.split('/')[2] : 'code'; by[kind] = (by[kind] || 0) + out.length;
    r.writeHead(200, { 'content-type': type, 'cache-control': 'max-age=3600', ...(text && { 'content-encoding': 'gzip' }) }); r.end(out);
  } catch { r.writeHead(404); r.end(); }
});
await new Promise(done => server.listen(0, '127.0.0.1', done));
const url = `http://127.0.0.1:${server.address().port}/?nostats`, browser = await launch(), mb = n => (n / 1e6).toFixed(1), errors = [];
const limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 200000);
const memory = () => {
  const all = execFileSync('ps', ['-axo', 'pid=,ppid=,rss=,command='], { maxBuffer: 1e8 }).toString().split('\n').map(l => l.trim().match(/^(\d+)\s+(\d+)\s+(\d+)\s+(.*)$/)).filter(m => m && +m[2] === browser.process().pid);
  const of = re => Math.max(0, ...all.filter(m => re.test(m[4])).map(m => { try { const f = execFileSync('footprint', ['-p', m[1]], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().match(/Footprint:\s*([\d.]+)\s*(KB|MB|GB)/); return f[1] * { KB: .001, MB: 1, GB: 1000 }[f[2]]; } catch { return m[3] / 1000; } }));
  return { page: Math.round(of(/type=renderer/)), gpu: Math.round(of(/type=gpu-process/)) };
};
try {
  const page = await browser.newPage(); page.on('pageerror', e => errors.push(e.message));
  if (device === 'phone') { await page.setUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'); await page.setViewport({ width: 844, height: 390, deviceScaleFactor: 3, isMobile: true, hasTouch: true, isLandscape: true }); }
  else await page.setViewport({ width: 1440, height: 900 });
  await page.evaluateOnNewDocument(() => { localStorage.setItem('yr-welcome-hidden-1', '1'); });
  await page.goto(url, { waitUntil: 'load' }); await page.waitForFunction(() => window.game?.sessionSpawn && !document.getElementById('start-screen').hidden, { timeout: 90000 }); await wait(1500);
  const screen = sent; await page[device === 'phone' ? 'tap' : 'click']('#start-drive'); await page.waitForFunction(() => !game.sessionSpawn.blocked && game.world.pendingTiles() === 0, { timeout: 90000 }); await wait(5000);
  const start = sent, m0 = memory(), level = await page.evaluate(() => `${game.graphics.level}, ${game.renderer.getPixelRatio().toFixed(2)} pixels per point, ${game.world.loadedTiles()} squares`);
  const run = await page.evaluate(async s => {
    const c = game.car, [x, , ] = game.world.placeOn(3800, 1400, 0), z0 = c.pos.z, x0 = c.pos.x, v = 16700 / s, t0 = performance.now(); let most = 0, late = 0, n = 0, last = t0; const slow = []; void x;
    c.step = () => {};
    while (true) {
      await new Promise(requestAnimationFrame); const now = performance.now(), t = (now - t0) / 1000; slow.push(now - last); last = now; if (t > s) break;
      const px = x0 + v * t, h = game.world.heightAt(px, z0); c.pos.set(px, (Number.isFinite(h) ? h : c.pos.y) + 1, z0); c.vel.set(v, 0, 0); c.savePrev(); c.interpolate(0);
      n++; if (!game.world.loadedAt(px, z0)) late++; most = Math.max(most, game.world.loadedTiles());
    }
    slow.sort((a, b) => a - b); return { frames: n, late, most, median: slow[slow.length >> 1], p95: slow[Math.floor(slow.length * .95)] };
  }, +seconds);
  const m1 = memory(), heap = await page.evaluate(() => { const i = game.renderer.info.memory; return { heap: performance.memory.usedJSHeapSize, textures: i.textures, geometries: i.geometries }; });
  console.log(`${device} ${folder}: ${level}`); console.log(`  download: start screen ${mb(screen)} MB, driving ${mb(start)} MB, after 16.7 km ${mb(sent)} MB`, JSON.stringify(Object.entries(by).filter(e => e[1] > 2e4).map(([k, v]) => k + ' ' + mb(v))));
  console.log(`  memory at the start: page ${m0.page} MB + graphics ${m0.gpu} MB; after 16.7 km: page ${m1.page} MB + graphics ${m1.gpu} MB (JS heap ${mb(heap.heap)} MB, ${heap.textures} textures)`);
  console.log(`  most squares held ${run.most}; ${run.frames} frames, ground missing in ${run.late}; median ${run.median.toFixed(1)} ms, p95 ${run.p95.toFixed(1)} ms; page errors ${errors.length}`, errors.slice(0, 2));
} finally { clearTimeout(limit); await browser.close(); server.close(); }
