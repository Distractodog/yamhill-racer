// Pictures and frame times of the detailed look next to the old one, from the same camera.
//   YR_URL=http://127.0.0.1:<port>/ node tools/look/shots.mjs --out <dir> [--only road,oak] [--looks real,old] [--level high] [--bench] [--size 1920x1080] [--query grass=0] [--tag x]
// Heavy gate. A view: car at x, z (yaw), eye and look: metres from there (right, up, ahead); hour, season, weather.
import { mkdir } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { startGame, holdCar, watchErrors, GAME_URL } from '../lib/startgame.mjs';
const { values: v } = parseArgs({ options: { out: { type: 'string', default: '/tmp/yr-look' }, only: { type: 'string' }, looks: { type: 'string', default: 'real' }, level: { type: 'string', default: 'high' }, bench: { type: 'boolean' }, size: { type: 'string', default: '1600x900' }, query: { type: 'string', default: '' }, tag: { type: 'string', default: '' }, views: { type: 'string' }, eval: { type: 'string' }, limit: { type: 'string', default: '150' } } });
const VIEWS = JSON.parse(readFileSync(v.views || new URL('./views.json', import.meta.url))), [W, H] = v.size.split('x').map(Number), wait = ms => new Promise(r => setTimeout(r, ms));
await mkdir(v.out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, protocolTimeout: 120000,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal', ...(v.bench ? ['--disable-gpu-vsync', '--disable-frame-rate-limit'] : [])] });
const stop = setTimeout(() => { console.log('TIME LIMIT'); browser.close(); }, +v.limit * 1000), errors = [];
try {
  for (const look of v.looks.split(',')) {
    const page = await browser.newPage(), list = Object.entries(VIEWS).filter(([k]) => v.only ? v.only.split(',').includes(k) : !k.startsWith('_')), first = list[0][1]; await page.setViewport({ width: W, height: H });
    watchErrors(page, look, errors);
    page.on('console', m => { if ((['error', 'warn'].includes(m.type()) || /GL_INVALID|shader/i.test(m.text())) && !/404|cloudflare|ERR_/.test(m.text()) && errors.length < 6) errors.push(m.text().slice(0, 1600)); });
    const t0 = Date.now(), q = [look === 'real' && 'look=real', v.query].filter(Boolean).join('&');
    await startGame(page, { url: GAME_URL + (q ? '?' + q : ''), spawn: { x: first.x, z: first.z }, storage: { 'yr-graphics-2': JSON.stringify({ mode: v.level, auto: null, autoResolution: false }) } });
    await page.waitForFunction(() => game.warmup.done, { timeout: 60000 }); console.log(look, 'ready after', Date.now() - t0, 'ms');
    await page.addStyleTag({ content: 'body *{visibility:hidden!important} canvas{visibility:visible!important} #minimap,#minimap *,#fullmap,#fullmap *{visibility:hidden!important}' });
    await page.evaluate(() => {
      const g = game, r = g.renderer, draw = r.render.bind(r), lod = g.world.updateLOD.bind(g.world); g.atmosphere.speed = 0;
      const aim = c => { const e = g.eye; if (!e) return; c.position.set(e[0], e[1], e[2]); c.lookAt(e[3], e[4], e[5]); c.updateMatrixWorld(); };
      g.world.updateLOD = (p, ...a) => lod(g.eye ? { x: g.eye[0], y: g.eye[1], z: g.eye[2] } : p, ...a);
      r.render = (s, c) => { if (c === g.camera) { aim(c); g.fullStats = null; } draw(s, c); if (c === g.camera) g.fullStats = { ...r.info.render }; };
    });
    for (const [name, p] of list) {
      await page.evaluate(p => { game.eye = null; const a = game.atmosphere; a.set({ cycle: true, season: p.season || 'summer', weather: p.weather || 'clear' }, false); a.jump((p.hour || 14) * 60); a.settle?.(); if (!p.weather) a.cycle.out.overcast = 0; }, p);
      await holdCar(page, { yaw: 0, ...p }); await page.evaluate(() => game.setCam(0));
      if (p.eye) await page.evaluate(p => { const w = game.world, y = p.yaw || 0, at = (o, base) => { const x = p.x + Math.cos(y) * -o[0] + Math.sin(y) * o[2], z = p.z + Math.sin(y) * o[0] + Math.cos(y) * o[2]; return [x, (base ?? w.terrainAt(x, z)) + o[1], z]; }; const e = at(p.eye), l = at(p.look, p.level ? w.terrainAt(e[0], e[2]) : undefined); game.eye = [...e, ...l]; }, p);
      await wait(p.weather === 'snow' ? 5000 : 1200);
      if (v.eval) console.log(name, JSON.stringify(await page.evaluate(v.eval)));
      if (v.bench) console.log(look, name, JSON.stringify(await page.evaluate(async () => {
        const g = game, gl = g.renderer.getContext(), px = new Uint8Array(4), d = []; let last = 0; const until = performance.now() + 2500;
        await new Promise(done => { const tick = () => { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); const n = performance.now(); if (last) d.push(n - last); last = n; n < until ? requestAnimationFrame(tick) : done(); }; requestAnimationFrame(tick); });
        d.sort((a, b) => a - b); const q = k => +d[Math.floor(d.length * k)].toFixed(2), s = g.fullStats; return { p25: q(.25), median: q(.5), p95: q(.95), calls: s.calls, tris: s.triangles, textures: g.renderer.info.memory.textures, trees: g.world.woods?.stats, plants: g.world.plants?.stats };
      })));
      else { await page.screenshot({ path: `${v.out}/${name}-${look}${v.tag}.jpg`, type: 'jpeg', quality: 88 }); console.log(look, name, JSON.stringify(await page.evaluate(() => ({ calls: game.fullStats?.calls, tris: game.fullStats?.triangles, trees: game.world.woods?.stats, plants: game.world.plants?.stats, dropped: game.world.woods?.dropped })))); }
    }
    await page.close();
  }
} catch (e) { errors.push(String(e.stack || e).slice(0, 900)); }
finally { clearTimeout(stop); await browser.close().catch(() => {}); }
if (errors.length) { console.log('ERRORS\n' + [...new Set(errors)].slice(0, 5).join('\n')); process.exitCode = 1; } else console.log('page errors 0');
