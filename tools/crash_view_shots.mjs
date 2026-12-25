// First person while an aircraft crashes, in the real game (crashview.js): a strip of pictures and numbers per crash.
//   YR_URL=http://127.0.0.1:<port>/ ~/argus-runs/.heavy/heavy nice -n 10 node tools/crash_view_shots.mjs --out <dir> [--types fighter,prop] [--kinds ground,hill,tree,building,water] [--extra] [--report]
// The game runs on a clock of its own, 60 frames a second whatever the machine. --extra: C during the wreck, R early, a race
// respawn, being shot down, shake off, photo mode, replay, the map, looking around, bike falls. --report: numbers only, never fails (an older build).
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { startGame, watchErrors } from './lib/startgame.mjs';
const { values } = parseArgs({ options: { out: { type: 'string', default: '/tmp/yr-crash-view' }, types: { type: 'string', default: 'fighter,prop,airliner,blackbird,heli' },
  kinds: { type: 'string', default: 'ground,hill,tree,building,water' }, extra: { type: 'boolean' }, report: { type: 'boolean' } } });
const errors = [], bad = []; await mkdir(values.out, { recursive: true });
const wait = ms => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 540000);
try {
  const page = await browser.newPage(); await page.setViewport({ width: 640, height: 400 }); watchErrors(page, 'crash', errors); page.setDefaultTimeout(180000);
  page.on('console', m => { if (m.type() === 'error' && !/favicon|cloudflareinsights|ERR_/.test((m.location().url || '') + m.text())) { errors.push(m.text()); console.log('CONSOLE', m.text().slice(0, 400)); } });
  await page.evaluateOnNewDocument(() => {
    const raf = window.requestAnimationFrame.bind(window); let queue = [], last = 0;
    window.requestAnimationFrame = f => window.hand ? queue.push(f) : raf(t => { last = t; window.hand ? queue.push(f) : f(t); });
    window.tick = ms => { last += ms; const q = queue; queue = []; for (const f of q) f(last); };
  });
  await startGame(page, { storage: { 'yr-graphics-2': JSON.stringify({ mode: 'medium', auto: null, autoResolution: false }) } });
  await page.evaluate(async () => {
    const g = game, T = window.rig = {}, W = g.world, V = g.car.pos.constructor, { roofSurfaceAt } = await import('/src/roofs.js').catch(() => import('./src/roofs.js'));
    g.atmosphere.set?.({ cycle: false, weather: 'clear' }, false); g.atmosphere.setPreset('midday', false); await new Promise(r => setTimeout(r, 1500)); window.hand = true; await new Promise(r => setTimeout(r, 200));
    const canvas = g.renderer.domElement; T.breathe = () => new Promise(r => setTimeout(r, 0));
    const inHouse = p => { for (const b of W.buildingsNear(p.x, p.z, 40)) if (b.pts?.length && !(p.y < b.bottom) && p.y < roofSurfaceAt(b, p.x, p.z, W)) return true; return false; };
    T.look = () => { const c = g.camera, v = g.vehicles.current; return { t: v.mode === 'crashed' ? v.crashT : -1, mode: v.mode, p: c.position.toArray(), q: c.quaternion.toArray(), near: c.near, fov: c.fov,
      above: c.position.y - Math.max(W.heightAt(c.position.x, c.position.z, c.position.y), W.waterLevelAt(c.position.x, c.position.z)), house: inHouse(c.position), sp: v.vel.length(), wreck: c.position.distanceTo(v.renderPos),
      cabin: !!v.mesh.userData.cockpit?.group?.visible, hull: v.mesh.userData.canopy?.visible, inside: document.body.classList.contains('seat-inside'), dials: document.body.classList.contains('seat-dials') }; };
    T.sheet = (name, cols = 8) => { const s = document.createElement('canvas'); s.width = cols * 300; s.height = 0; const shots = []; return {
      shot(label) { const c = document.createElement('canvas'); c.width = 300; c.height = 188; const x = c.getContext('2d'); x.drawImage(canvas, 0, 0, 300, 188); x.fillStyle = '#000'; x.fillRect(0, 0, 300, 15); x.fillStyle = '#fff'; x.font = '12px sans-serif'; x.fillText(label, 4, 12); shots.push(c); },
      done() { s.height = Math.ceil(shots.length / cols) * 188; const x = s.getContext('2d'); shots.forEach((c, i) => x.drawImage(c, i % cols * 300, (i / cols | 0) * 188)); return s.toDataURL('image/jpeg', .85); } }; };
    // places: a flat field, a steep hillside, a wood, a house and a pond near the campus
    const at = (x, z) => W.terrainAt(x, z), clear = (x, z, r) => { let ok = true; W.treesNear(x, z, r, () => { ok = false; }); for (const b of W.buildingsNear(x, z, r)) if (b.pts?.some(p => Math.hypot(p[0] - x, p[1] - z) < r + 20)) ok = false; return ok && W.waterLevelAt(x, z) < at(x, z); };
    const dirs = [...Array(8)].map((_, i) => i * Math.PI / 4), line = (x, z, y, n, f) => { for (let s = 0; s <= n; s += 10) if (!f(x - Math.sin(y) * s, z - Math.cos(y) * s, s)) return false; return true; };
    const flat = { s: 1e9 }, hill = { s: 0 }, wood = { s: 1e9 }, house = { s: 0 }, pond = { s: 0 };
    for (let x = -900; x <= 900; x += 45) for (let z = -900; z <= 900; z += 45) {
      if (!W.loadedAt(x, z)) continue; const h = at(x, z), open = clear(x, z, 25), wl = W.waterLevelAt(x, z);
      for (const yaw of dirs) {
        const dx = Math.sin(yaw), dz = Math.cos(yaw), up = at(x + dx * 40, z + dz * 40) - h, runs = line(x, z, yaw, 160, (a, b, s) => at(a, b) < h + 8 + s * .3);
        if (!runs) continue;
        if (open && Math.abs(up) + Math.abs(at(x - dx * 60, z - dz * 60) - h) < flat.s) Object.assign(flat, { s: Math.abs(up) + Math.abs(at(x - dx * 60, z - dz * 60) - h), x, z, yaw });
        if (open && up > hill.s && up < 28) Object.assign(hill, { s: up, x, z, yaw });
      }
    }
    for (let x = -1500; x <= 1500; x += 12) for (let z = -1500; z <= 1500; z += 12) { if (!W.loadedAt(x, z)) continue; const wl = W.waterLevelAt(x, z), deep = wl - at(x, z); if (deep < .5 || deep < pond.s) continue;
      for (const yaw of dirs) if (line(x, z, yaw, 160, (a, b, s) => { let ok = at(a, b) < wl + 1 + s * .3; if (ok && s < 120) W.treesNear(a, b, 6, () => { ok = false; }); return ok; })) { Object.assign(pond, { s: deep, x, z, yaw }); break; } }
    for (const b of W.buildingsNear(0, 0, 900)) { if (!b.pts?.length) continue; let x = 0, z = 0; for (const p of b.pts) { x += p[0] / b.pts.length; z += p[1] / b.pts.length; } const top = roofSurfaceAt(b, x, z, W) - at(x, z); if (!(top > house.s && top < 30) || Math.hypot(x, z) > 900) continue;
      for (const yaw of dirs) if (line(x, z, yaw, 180, (a, c, s) => s < 40 || (at(a, c) < at(x, z) + top * .4 && (() => { let ok = true; W.treesNear(a, c, 14, () => { ok = false; }); for (const o of W.buildingsNear(a, c, 5)) if (o !== b && o.pts && roofSurfaceAt(o, a, c, W) > -1e9) ok = false; return ok; })()))) { Object.assign(house, { s: top, x, z, yaw }); break; } }
    W.treesNear(-300, 200, 700, (x, z, r, h) => { if (!(h > 14)) return; for (const yaw of dirs) { const c = line(x, z, yaw, 160, (a, b, s) => { if (s < 20) return true; let ok = at(a, b) < at(x, z) + 4; W.treesNear(a, b, 9, () => { ok = false; }); return ok; }); if (c && Math.abs(at(x, z)) < wood.s) Object.assign(wood, { s: Math.abs(at(x, z)), x, z, yaw }); } });
    T.places = { ground: flat, hill, tree: wood, building: house, water: pond };
    // type at its speed toward the place, `lead` s away; dive: the angle down
    T.aim = (type, kind, far = 1) => { const S = T.places[kind], kmh = { fighter: 700, prop: 200, airliner: 600, blackbird: 900, heli: 110, stealth: 700, stunt: 250 }[type], v0 = kmh / 3.6, dive = { ground: .45, water: .35 }[kind] || 0, d = Math.min(150, Math.max(70, v0 * .9) * far);
      g.setCam(0); g.vehicles.setType('jet', type); g.vehicles.switchTo('jet', { place: false }); const v = g.vehicles.current; g.keys.clear();
      const base = Math.max(at(S.x, S.z), W.waterLevelAt(S.x, S.z)), y = base + (kind === 'building' ? Math.min(5, S.s * .5) : kind === 'tree' ? 6 : kind === 'hill' ? 2 : 1) + Math.sin(dive) * d;
      v.reset(S.x, S.z, S.yaw); v.safe = [[S.x - Math.sin(S.yaw) * 60, S.z - Math.cos(S.yaw) * 60, S.yaw]]; v.placeInAir(S.x - Math.sin(S.yaw) * d * Math.cos(dive), y, S.z - Math.cos(S.yaw) * d * Math.cos(dive), S.yaw, kmh); v.pos.y = y; v.grace = 0; v._lastLoaded = null;
      const X = new V(1, 0, 0), q = v.quat.clone().setFromAxisAngle(X, dive); v.quat.multiply(q); v.vel.set(0, 0, v0).applyQuaternion(v.quat); v.savePrev(); v.interpolate(1); g.setCam(2); return v; };
    T.run = async (type, kind, during = null, wanted = null) => { const v = T.aim(type, kind), q0 = v.quat.clone(), v0 = v.vel.clone(), log = [], S = T.sheet(type), times = [0, .1, .2, .3, .4, .5, .6, .7, .8, .9, 1, 1.2, 1.5, 2, 2.5, 3, 4, 4.4]; let next = 0, crashed = false, after = 0, frames = 0;
      while (after < 20 && frames++ < 700) { if (frames % 4 === 0) await T.breathe(); if (!crashed) { v.quat.copy(q0); v.vel.copy(v0); } tick(1000 / 60); const L = T.look(); log.push(L); if (frames === 1) S.shot(`${type} ${kind} before`);
        if (v.mode === 'crashed') { if (!crashed) { crashed = true; L.first = true; if (wanted) wanted(v); } if (next < times.length && v.crashT >= times[next] - 1e-6) { S.shot(`${v.crashT.toFixed(2)} s ${v.crashReason || ''}`); next++; } during?.(v, L); }
        else if (crashed) { if (!after || after === 10) S.shot(after ? 'respawn + 10 frames' : 'respawn, first frame'); after++; } else if (frames > 300) break; }
      return { log, sheet: S.done(), crashed }; };
  });
  console.log('places', JSON.stringify(await page.evaluate(() => rig.places)));
  const angle = (a, b) => 2 * Math.acos(Math.min(1, Math.abs(a[0] * b[0] + a[1] * b[1] + a[2] * b[2] + a[3] * b[3])));
  function judge(name, log) {                                        // the frames from the hit to the respawn
    const i0 = log.findIndex(l => l.mode === 'crashed'), n = log.findIndex((l, i) => i > i0 && l.mode !== 'crashed'), W = log.slice(i0, n < 0 ? undefined : n); let turn = 0, step = 0, switches = 0;
    for (let i = 1; i < W.length; i++) { turn = Math.max(turn, angle(W[i].q, W[i - 1].q) * 60); step = Math.max(step, Math.hypot(...W[i].p.map((x, k) => x - W[i - 1].p[k])) - Math.max(W[i].sp, W[i - 1].sp) / 60); if (W[i].inside !== W[i - 1].inside || W[i].cabin !== W[i - 1].cabin || W[i].near !== W[i - 1].near) switches++; }
    const hit = Math.hypot(...W[0].p.map((x, k) => x - log[i0 - 1].p[k])) - log[i0 - 1].sp / 60, back = log[n], r = { crash: name, low: +Math.min(...W.map(l => l.above)).toFixed(2), house: W.filter(l => l.house).length, turn: +(turn * 57.3).toFixed(0), step: +step.toFixed(2), hit: +hit.toFixed(2), switches, end: +W.at(-1).wreck.toFixed(1), back: !!back && back.near < .1 && (back.cabin || back.inside) && back.wreck < 17 };
    const fail = [r.low < .5 && 'under the ground', r.house && 'in a house', r.turn > 130 && 'turns too fast', r.step > 1.2 && 'jumps', r.switches > 1 && 'flickers', !r.back && 'not back in the seat'].filter(Boolean);
    console.log((fail.length ? 'FAIL ' : 'PASS ') + JSON.stringify(r), fail.join(', ')); if (fail.length) bad.push(name); return r;
  }
  for (const type of values.types.split(',').filter(Boolean)) for (const kind of values.kinds.split(',').filter(Boolean)) {
    const r = await page.evaluate((t, k) => rig.run(t, k), type, kind);
    await writeFile(join(values.out, `${type}-${kind}.jpg`), Buffer.from(r.sheet.split(',')[1], 'base64'));
    if (r.crashed) judge(`${type}/${kind}`, r.log); else { console.log('NO CRASH', type, kind); bad.push(`${type}/${kind} no crash`); }
  }
  if (values.extra) {
    const save = (name, url) => writeFile(join(values.out, name + '.jpg'), Buffer.from(url.split(',')[1], 'base64')), say = (name, ok, note = '') => { console.log(ok ? 'PASS' : 'FAIL', name, note); if (!ok) bad.push(name); };
    await page.evaluate(() => { const T = rig; T.step = async n => { for (let i = 0; i < n; i++) { if (i % 4 === 0) await T.breathe(); tick(1000 / 60); } return T.look(); };
      T.hit = async (type = 'fighter', kind = 'building', far = 1) => { const v = T.aim(type, kind, far), q = v.quat.clone(), p = v.vel.clone(); for (let i = 0; i < 300 && v.mode !== 'crashed'; i++) { v.quat.copy(q); v.vel.copy(p); await T.step(1); } return T.look(); }; });
    // a race's respawn in the air, and shot down high up
    let r = await page.evaluate(() => rig.run('fighter', 'ground', null, v => { const p = v.pos.clone(); v.respawn = () => [p.x, p.y + 200, p.z, 0, 450]; }).finally(() => { game.vehicles.current.respawn = null; })); await save('race', r.sheet); judge('race respawn in the air', r.log);
    r = await page.evaluate(async () => { const v = rig.aim('stealth', 'ground'); v.pos.y += 250; v.savePrev(); const S = rig.sheet('shot'), log = [await rig.step(1)]; S.shot('before'); v.grace = 0; v.crash('shot'); let n = 0; while (n < 400) { const L = await rig.step(1); log.push(L); if (n % 24 === 0) S.shot(L.t.toFixed(2)); n++; if (L.mode !== 'crashed') break; } return { log, sheet: S.done() }; }); await save('shot', r.sheet); judge('shot down in the air', r.log);
    // C three times during the wreck: chase, far, first person again
    r = await page.evaluate(async () => { await rig.hit(); const S = rig.sheet('c', 4), out = []; await rig.step(70); S.shot('first person'); for (const name of ['chase', 'far', 'first person again']) { window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyC', key: 'c', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyC', key: 'c', bubbles: true })); const L = await rig.step(20); S.shot(name); out.push([L.wreck, L.near, L.cabin]); } return { out, sheet: S.done() }; });
    await save('c', r.sheet); say('C during the wreck', r.out[1][0] > r.out[0][0] + 5 && r.out.every(o => o[1] > .06 && !o[2]), JSON.stringify(r.out));
    // R while still in the seat
    r = await page.evaluate(async () => { await rig.hit(); await rig.step(6); const a = rig.look(); window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyR', key: 'r', bubbles: true })); window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyR', key: 'r', bubbles: true })); const b = await rig.step(1); return { a, b }; });
    say('R at 0.1 s', r.a.cabin && r.a.dials && r.b.mode !== 'crashed' && r.b.cabin && r.b.hull === false && r.b.wreck < 5, `${r.a.t.toFixed(2)} s -> ${r.b.mode}`);
    // photo mode, replay and the map in the middle of it, from the seat and from outside
    for (const [what, button, at] of [['photo', 'photo-button', 6], ['photo', 'photo-button', 90], ['replay', 'replay-button', 6], ['replay', 'replay-button', 90], ['map', null, 60]]) {
      r = await page.evaluate(async (button, at) => { await rig.hit('prop', 'building', 2); await rig.step(at); const S = rig.sheet('s', 4), scale = () => game.vehicles.current.mesh.scale.y; let a = rig.look(); S.shot('before');
        if (button) { document.getElementById(button).click(); for (let i = 0; i < 100 && !game.stage; i++) { a = rig.look(); await new Promise(r => setTimeout(r, 20)); if (!game.stage) tick(16); } } else game.minimap.toggle(true); const open = !!game.stage; await rig.step(40); S.shot('open');
        if (button) { game.closeStage(); for (let i = 0; i < 60 && game.stage; i++) await rig.step(1); } else game.minimap.toggle(false); const b = await rig.step(2), sb = scale(); S.shot('after'); const c = await rig.step(60); S.shot('1 s later'); return { a, b, c, sb, open, sheet: S.done() }; }, button, at);
      await save(`${what}-${at}`, r.sheet); const d = Math.hypot(...r.b.p.map((x, i) => x - r.a.p[i])); say(`${what} at ${at} frames`, (!button || r.open) && r.b.mode === 'crashed' && r.b.near > .06 && !r.b.cabin && (!button || d < 4) && r.sb < .9 && !r.c.house, `opened ${r.open}, eye moved ${d.toFixed(2)} m`);
    }
    // looking round the wreck with the right mouse button, then the seat looks ahead again
    await page.evaluate(async () => { await rig.hit('prop'); await rig.step(80); }); const p0 = await page.evaluate(() => rig.look());
    await page.mouse.move(320, 200); await page.mouse.down({ button: 'right' }); await page.mouse.move(520, 200, { steps: 4 }); const p1 = await page.evaluate(() => rig.step(2)); await page.mouse.up({ button: 'right' });
    const p2 = await page.evaluate(async () => { let L; for (let i = 0; i < 300; i++) { L = await rig.step(1); if (L.mode !== 'crashed') break; } return { ...L, yaw: game.look.yaw }; });
    say('looking round the wreck', Math.abs(p1.wreck - p0.wreck) < 3 && Math.hypot(p1.p[0] - p0.p[0], p1.p[2] - p0.p[2]) > 5 && p2.yaw === 0 && p2.cabin, `eye went round ${Math.hypot(p1.p[0] - p0.p[0], p1.p[2] - p0.p[2]).toFixed(1)} m`);
    // cars and bikes from the seat, realistic physics: a bike that falls and a car that rolls over (looked at, not judged)
    for (const kind of ['bike', 'car']) { r = await page.evaluate(async kind => { const { realism } = await import('./src/realism.js'), was = realism.on; realism.on = true; const g = game, P = rig.places.ground, S = rig.sheet(kind); g.setCam(0); g.vehicles.switchTo(kind, { place: false }); const v = g.vehicles.current; v.reset(P.x, P.z, P.yaw); v._lastLoaded = null; g.setCam(2); await rig.step(20); S.shot(kind + ' before');
        v.vel.set(Math.sin(P.yaw) * 20, 0, Math.cos(P.yaw) * 20); if (kind === 'bike') { v.lean = .6; v.bail(); } else { v.pos.y += 2.5; v.vel.x += 6; v.ang.set(0, 0, 5); } let low = 9; for (let i = 0; i < 12; i++) { for (let k = 0; k < 9; k++) low = Math.min(low, (await rig.step(1)).above); S.shot(((i + 1) * .15).toFixed(2) + ' s'); } const up = v.quat.clone(); realism.on = was; return { low, sheet: S.done() }; }, kind); await save(kind, r.sheet); console.log('SEEN', kind, 'eye at least', r.low.toFixed(2), 'm over the ground'); }
  }
  console.log('page errors', errors.length, 'failed', bad.length, bad.join(' · '));
} finally { clearTimeout(limit); await Promise.race([browser.close(), wait(4000)]); browser.process()?.kill('SIGKILL'); }
process.exit(!values.report && (errors.length || bad.length) ? 1 : 0);
