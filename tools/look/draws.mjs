// GPU time of each kind of draw in one view: timers round every draw call of one kind per frame, kinds in turn, at the
// screen's own rhythm (never uncapped). YR_URL=... node tools/look/draws.mjs [views] [level] [real|old]
import { readFileSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { startGame, holdCar, watchErrors, GAME_URL } from '../lib/startgame.mjs';
const [views = 'main', level = 'high', look = 'real'] = process.argv.slice(2), win = process.platform === 'win32';
const VIEWS = JSON.parse(readFileSync(new URL('./views.json', import.meta.url))), list = views.split(','), errors = [];
const b = await puppeteer.launch({ executablePath: process.env.CHROME || (win ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', win ? '--use-angle=d3d11' : '--use-angle=metal'] }), stop = setTimeout(() => { console.log('TIME LIMIT'); b.close(); }, +(process.env.LIMIT || 85) * 1000);
try {
  const page = await b.newPage(); await page.setViewport({ width: 1920, height: 1080 }); watchErrors(page, look, errors);
  const t0 = Date.now(), first = VIEWS[list[0]]; await startGame(page, { url: GAME_URL + '?nostats' + (look === 'real' ? '&look=real' : '&look=plain') + (process.env.QUERY || ''), spawn: { x: first.x, z: first.z }, storage: { 'yr-graphics-2': JSON.stringify({ mode: level, auto: null, autoResolution: false }) } });
  await page.waitForFunction(() => game.warmup.done && game.scene.getObjectByName('sky-backdrop'), { timeout: 60000 }); console.log('ready after', Date.now() - t0);
  for (const name of list) {
    const p = VIEWS[name]; await holdCar(page, p);
    await page.evaluate(p => { game.atmosphere.set({ cycle: true, weather: p.weather || 'clear', season: p.season || 'summer' }, false); game.atmosphere.jump((p.hour || 14) * 60); game.atmosphere.settle?.(); game.atmosphere.speed = 0; }, p); await new Promise(r => setTimeout(r, 1500));
    if (process.env.SHOT) await page.screenshot({ path: `${process.env.SHOT}/${name}-${level}-${look}.jpg`, type: 'jpeg', quality: 88 });
    const out = await page.evaluate(async () => {
      const g = game, { renderer, world } = g, gl = renderer.getContext(), ext = gl.getExtension('EXT_disjoint_timer_query_webgl2'), ask = window.requestAnimationFrame, sleep = ms => new Promise(r => setTimeout(r, ms));
      const trees = new Set(); for (const v of world.views.values()) for (const l of v.treeLods) { trees.add(l.near); trees.add(l.far); }
      const kindOf = (o, m) => { const a = o.geometry.attributes, k = m.customProgramCacheKey?.() || ''; if (m.isMeshDepthMaterial) return 'shadow'; if (m.isShaderMaterial && o.name === 'sky-backdrop') return 'sky'; if (k.includes('far-tree-first')) return 'cards1'; if (k.includes('real-far-tree')) return 'cards2'; if (k.includes('tree-first')) return 'trees1'; if (k.includes('real-tree')) return 'trees2'; if (k.includes('plants')) return 'plants'; if (trees.has(o) || k.includes('yr-look-tree')) return 'cards2';
        if (a.edgeNormal) return 'ground'; if (k.includes('yr-look-road')) return 'road'; if (k.includes('yr-look-far')) return 'far'; if (k.includes('yr-look-roof')) return o.isInstancedMesh ? 'props' : 'town'; for (let q = o; q; q = q.parent) if (q === g.vehicles.current.mesh) return 'car'; return 'other'; };
      const seen = new Map(), direct = renderer.renderBufferDirect, sums = {}, open = [], gone = []; let want = null, run = 0;
      renderer.renderBufferDirect = function (c, s, geo, m, o, gr) { const k = kindOf(o, m), e = seen.get(k) || seen.set(k, { calls: 0, tris: 0 }).get(k); if (want === '*') { e.calls++; const n = geo.index ? Math.min(geo.index.count, geo.drawRange.count) : Math.min(geo.attributes.position.count, geo.drawRange.count); e.tris += n / 3 * (o.isInstancedMesh ? o.count : geo.isInstancedBufferGeometry ? geo.instanceCount : 1); }
        if (k !== want) return direct.call(this, c, s, geo, m, o, gr); const q = gone.pop() || gl.createQuery(); gl.beginQuery(ext.TIME_ELAPSED_EXT, q); direct.call(this, c, s, geo, m, o, gr); gl.endQuery(ext.TIME_ELAPSED_EXT); open.push([q, k, run]); };
      const take = () => { while (open.length && gl.getQueryParameter(open[0][0], gl.QUERY_RESULT_AVAILABLE)) { const [q, k, r] = open.shift(); ((sums[k] ||= {})[r] ??= 0); sums[k][r] += gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6; gone.push(q); } };
      let kinds = null, turn = 0; window.requestAnimationFrame = f => ask(n => { run++; want = kinds ? kinds[turn++ % kinds.length] : '*'; if (want === '*') for (const e of seen.values()) e.calls = e.tris = 0; f(n); want = null; take(); });
      await sleep(400); kinds = [...seen.keys()]; const info = Object.fromEntries([...seen].map(([k, e]) => [k, [e.calls, Math.round(e.tris / 1000)]])); await sleep(9000); window.requestAnimationFrame = ask; renderer.renderBufferDirect = direct; await sleep(200); take();
      const out = {}; let all = 0; for (const k in sums) { const l = Object.values(sums[k]).sort((a, b) => a - b), t = l[l.length >> 2]; all += t; out[k] = [+t.toFixed(2), ...info[k] || []]; } return { sum: +all.toFixed(1), ...Object.fromEntries(Object.entries(out).sort((a, b) => b[1][0] - a[1][0])) };
    });
    console.log(look, level, name, '(ms, calls, thousand triangles)', JSON.stringify(out));
  }
  if (errors.length) process.exitCode = 1;
} catch (e) { console.log('FAILED', e.message); process.exitCode = 1; } finally { clearTimeout(stop); await b.close(); }
