// Settings → Graphics in Node: graphics.js (levels, Auto's pick, the fps meter, saved settings) and graphicsapply.js on
// real three.js lights / camera / fog with a stand-in renderer, world and effects; Effects' particle cap and the props'
// radius. node tools/graphics_unit_test.mjs  (the browser run is tools/graphics_test.mjs)
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { GRAPHICS, GRAPHICS_KEY, LEVELS, RUNGS, autoPick, createLadder, cleanGraphics, createFpsMeter, createStrain, graphicsFor, hardwareGuess, loadGraphics, saveGraphics } from '../game/src/graphics.js';
import { createGraphics } from '../game/src/graphicsapply.js';
import { bindGraphicsSettings } from '../game/src/graphicsui.js';
import { Effects, FX_CAPS } from '../game/src/effects.js';
import { showProps, PROP_R } from '../game/src/propsmodel.js';

let checks = 0;
const ok = (cond, msg) => { assert(cond, msg); checks++; };
const eq = (a, b, msg) => { assert.deepEqual(a, b, msg); checks++; };

// ---- levels: High is the game as it was (main.js / world.js before the setting); Medium and Low cut down
for (const dpr of [1, 1.25, 2, 3]) {
  eq(graphicsFor('high', { dpr }).pixelRatio, Math.min(dpr, 1.5), `high pixel ratio at dpr ${dpr}`);
  eq(graphicsFor('medium', { dpr }).pixelRatio, Math.min(dpr, 1.25), `medium pixel ratio at dpr ${dpr}`);
  eq(graphicsFor('low', { dpr }).pixelRatio, 1, `low pixel ratio at dpr ${dpr}`);
  eq(graphicsFor('low', { dpr, weak: true }).pixelRatio, 0.85, `weak low pixel ratio at dpr ${dpr}`);
  eq(graphicsFor('high', { dpr, weak: true }).pixelRatio, Math.min(dpr, 1.5), 'weak only changes Low');
}
const H = GRAPHICS.high, M = GRAPHICS.medium, L = GRAPHICS.low;
eq([H.view, H.load, H.terrain, H.treeNear, H.treeFar, H.props, H.scenery, H.campusItems, H.townNear, H.townFar, H.campusNear, H.shadow, H.water, H.particles],
  [1, 1, 1, 420, Infinity, 1, 1, 1, 1, 1, 250, 2048, true, 900], 'High = today');
eq([M.view, M.shadow, M.load, M.pixelCap], [0.8, 1024, 1, 1.25], 'Medium: view ×0.8, smaller shadow map, same load radius, pixel ratio ≤ 1.25');
eq([H.headlights, M.headlights], [{ range: 1, power: 1 }, { range: 1, power: 1 }], 'headlights: full beam on High and Medium');
ok(L.headlights.range < 1 && L.headlights.range >= 0.75 && L.headlights.power < 1 && L.headlights.power >= 0.85, 'Low: a slightly shorter, dimmer beam, never off');
ok(M.treeNear < H.treeNear, 'Medium: far tree level closer');
eq([L.view, L.shadow, L.water, L.treeFar], [0.6, 0, false, 600], 'Low: view ×0.6, no shadows, still water, no trees past 600 m');
ok(L.load < 1 && L.props < 1 && L.scenery < 1 && L.campusItems < 1 && L.particles < H.particles, 'Low: smaller load radius, near-only props, fewer particles');
eq(graphicsFor('nonsense').level, 'high', 'unknown level → High');
const U = GRAPHICS.ultra;
eq([1, 1.25, 1.5, 2, 3].map(dpr => graphicsFor('ultra', { dpr }).pixelRatio), [1, 1.25, 1.5, 2, 2], 'Ultra: the screen\'s own resolution, 2 at most');
eq(graphicsFor('ultra', { dpr: 2, width: 1440, height: 900 }).pixelRatio, 2, 'Ultra: a laptop window is under the pixel limit');
eq(graphicsFor('ultra', { dpr: 2, width: 2560, height: 1440 }).pixelRatio, 1.5, 'Ultra: a 5K screen is held to 4K');
eq(graphicsFor('ultra', { dpr: 2, width: 5120, height: 2880 }).pixelRatio, 1.5, 'Ultra: never under High');
for (const k of ['treeNear', 'props', 'scenery', 'campusItems', 'townNear', 'townFar', 'campusNear', 'shadow']) ok(U[k] > H[k], `Ultra ${k} > High`);
eq([U.load, U.terrain, U.effectCaps], [1, 1, H.effectCaps], 'Ultra loads the same tiles (look-ahead + load radius must stay inside the drop radius)');

// ---- Auto: hardware guess, then the measured pick
eq(hardwareGuess({ cores: 2 }), 'low'); eq(hardwareGuess({ cores: 4 }), 'medium'); eq(hardwareGuess({ cores: 8 }), 'high');
eq(hardwareGuess({ cores: 0 }), 'high', 'unknown cores: High'); eq(hardwareGuess({ cores: 8, mobile: true }), 'medium', 'phone: Medium');
const pick = (level, fps, extra = {}) => autoPick({ level, fps, ...extra });
eq(pick('high', 60), { level: 'high', weak: false }, 'smooth on High stays');
eq(pick('high', 52), { level: 'high', weak: false }, 'a little under 60 stays');
eq(pick('high', 40), { level: 'medium', weak: false }, 'slow on High → Medium');
eq(pick('high', 26), { level: 'low', weak: false }, 'far too slow → Low');
eq(pick('high', 20), { level: 'low', weak: true }, 'very weak → Low at 0.85');
eq(pick('medium', 40), { level: 'low', weak: false });
eq(pick('medium', 60), { level: 'high', weak: false }, 'smooth on Medium → High');
eq(pick('medium', 60, { mobile: true }), { level: 'medium', weak: false }, 'a phone does not step up');
eq(pick('low', 60), { level: 'medium', weak: false });
eq(pick('low', 35, { cores: 2 }), { level: 'low', weak: true }, 'two cores on Low: weak');
eq(pick('low', 120), { level: 'medium', weak: false }, 'one step up at a time');
eq(pick('high', 240), { level: 'high', weak: false }, 'Auto never picks Ultra');
eq(pick('ultra', 60, { cores: 8 }).level, 'high', 'nor from Ultra');
eq(pick(undefined, NaN, { cores: 4 }), { level: 'medium', weak: false }, 'nothing measured: the guess');

// ---- fps meter: only real play frames, gaps left out, median
{
  const m = createFpsMeter({ seconds: 5 });
  ok(!m.add(300) && !m.add(-1) && !m.add(NaN) && m.seconds === 0, 'gaps and bad intervals left out');
  let done = false, n = 0;
  while (!done) { done = m.add(n++ % 10 === 9 ? 100 : 20); }
  ok(m.done && m.seconds >= 5, 'done after 5 s');
  const r = m.result();
  eq(Math.round(r.fps), 50, 'median of 20 ms frames with spikes = 50 fps'); ok(r.p90 >= 20, 'p90');
}

// ---- saved settings
const memory = (init = {}) => { const s = new Map(Object.entries(init)); return { getItem: k => s.has(k) ? s.get(k) : null, setItem: (k, v) => s.set(k, String(v)), map: s }; };
eq(cleanGraphics(null), { mode: 'auto', auto: null, autoResolution: true }, 'default Auto');
eq(cleanGraphics({ mode: 'ultra', autoResolution: false }), { mode: 'ultra', auto: null, autoResolution: false });
eq(cleanGraphics({ mode: 'auto', auto: { level: 'ultra' } }).auto, null, 'a saved Auto pick is never Ultra');
for (const mode of ['auto', 'low', 'medium', 'high']) eq(cleanGraphics({ mode, auto: { level: 'medium', weak: false, fps: 44 } }), { mode, auto: { level: 'medium', weak: false, fps: 44 }, autoResolution: true }, `settings saved before Ultra: ${mode}`);
eq(cleanGraphics({ mode: 'extreme', auto: { level: 'epic' } }), { mode: 'auto', auto: null, autoResolution: true }, 'unknown values dropped');
eq(cleanGraphics({ mode: 'low', auto: { level: 'medium', weak: 'yes', fps: 41.6 } }), { mode: 'low', auto: { level: 'medium', weak: false, fps: 42 }, autoResolution: true });
eq(loadGraphics(memory({ [GRAPHICS_KEY]: '{bad json' })), { mode: 'auto', auto: null, autoResolution: true }, 'broken JSON → default');
eq(loadGraphics({ getItem() { throw Error('blocked'); } }), { mode: 'auto', auto: null, autoResolution: true }, 'blocked storage → default');
{ const s = memory(); saveGraphics(s, { mode: 'medium', auto: null }); eq(JSON.parse(s.map.get(GRAPHICS_KEY)), { mode: 'medium', auto: null, autoResolution: true }); }

// ---- applying a level: renderer, sun, camera, fog, world, effects, all in one call
function rig(storage = memory(), env = { dpr: 2, cores: 8, mobile: false }, look = '') {
  const renderer = { ratio: Math.min(2, 1.5), sets: 0, getPixelRatio() { return this.ratio; }, setPixelRatio(r) { this.ratio = r; this.sets++; }, shadowMap: { enabled: true } };
  const scene = new THREE.Scene(); scene.fog = new THREE.Fog(0xffffff, 250, 1500);
  const camera = new THREE.PerspectiveCamera(70, 1.6, 0.3, 2200);
  const sun = new THREE.DirectionalLight(); sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048);
  let disposed = 0; sun.shadow.map = { dispose: () => disposed++ };
  const world = { calls: [], setDetail(d) { this.calls.push(d); } };
  const effects = { caps: [], setCaps(caps) { this.caps.push(caps); } };
  const lights = { calls: [], setDetail(d) { this.calls.push(d); } };
  const g = createGraphics({ renderer, scene, camera, sun, storage, env, look });
  g.attach({ world, effects, lights });
  const atmosphere = (near = 250, far = 1500) => { scene.fog.near = near; scene.fog.far = far; };   // atmosphere.js, every frame
  return { g, renderer, scene, camera, sun, world, effects, lights, storage, atmosphere, disposed: () => disposed };
}
{
  const r = rig(memory({ [GRAPHICS_KEY]: JSON.stringify({ mode: 'high' }) }));
  eq([r.g.mode, r.g.level, r.renderer.ratio, r.renderer.sets, r.renderer.shadowMap.enabled, r.sun.castShadow, r.sun.shadow.mapSize.x, r.camera.far],
    ['high', 'high', 1.5, 0, true, true, 2048, 2200], 'High leaves the renderer, sun and camera as they were');
  r.atmosphere(); r.g.frame(1 / 60); eq([r.scene.fog.near, r.scene.fog.far], [250, 1500], 'High: fog untouched');
  eq(r.world.calls.at(-1).treeNear, 420); eq(r.effects.caps.at(-1), FX_CAPS);
  ok(!r.g.measuring, 'a chosen level measures nothing');

  const before = r.world.calls.length;
  r.g.set('low');
  eq([r.renderer.ratio, r.renderer.shadowMap.enabled, r.sun.castShadow, r.camera.far], [1, false, false, 1600], 'Low: ratio 1, no shadows, near camera far');
  eq(r.world.calls.length, before + 1, 'one world change per switch');
  const d = r.world.calls.at(-1);
  eq([d.load, d.treeFar, d.shadows, d.water], [0.7, 600, false, false]); eq(r.effects.caps.at(-1), L.effectCaps);
  eq(r.lights.calls.at(-1), { range: 0.8, power: 0.9 }, 'Low: headlight trimmed');
  eq([r.scene.fog.near, r.scene.fog.far], [150, 900], 'fog scaled at once on a switch');
  for (let i = 0; i < 3; i++) { r.g.frame(1 / 60); }
  eq([r.scene.fog.near, r.scene.fog.far], [150, 900], 'not scaled twice when the atmosphere did not set it');
  r.atmosphere(70, 850); r.g.frame(1 / 60);
  eq([r.scene.fog.near, r.scene.fog.far].map(v => Math.round(v)), [42, 510], 'a new atmosphere fog is scaled');
  eq(JSON.parse(r.storage.map.get(GRAPHICS_KEY)).mode, 'low', 'saved');

  r.g.set('medium');
  eq([r.renderer.ratio, r.renderer.shadowMap.enabled, r.sun.castShadow, r.sun.shadow.mapSize.x, r.sun.shadow.map, r.disposed()],
    [1.25, true, true, 1024, null, 1], 'Medium: ratio 1.25 on a Retina screen, shadows back on at 1024, old map freed');
  eq(r.lights.calls.at(-1), { range: 1, power: 1 }, 'Medium: full headlight');
  eq(Math.round(r.camera.far), 1760);
  r.g.set('high'); eq([r.sun.shadow.mapSize.x, r.camera.far, r.renderer.ratio], [2048, 2200, 1.5], 'back to High');
  r.atmosphere(); r.g.frame(1 / 60); eq([r.scene.fog.near, r.scene.fog.far], [250, 1500]);
  ok(!r.g.set('extreme'), 'unknown mode refused'); eq(r.g.mode, 'high');
}

// ---- Ultra, and automatic resolution on the renderer (its rules: tools/autoresolution_test.mjs)
{
  const r = rig(memory({ [GRAPHICS_KEY]: JSON.stringify({ mode: 'high', auto: null }) }));
  const map = new THREE.Texture(), plain = new THREE.Texture(); map.anisotropy = 8;
  r.scene.add(new THREE.Mesh(new THREE.BufferGeometry(), [new THREE.MeshBasicMaterial({ map }), new THREE.MeshBasicMaterial({ map: plain })]));
  r.g.set('ultra');
  eq([r.g.level, r.renderer.ratio, r.sun.shadow.mapSize.x, r.world.calls.at(-1).treeNear, map.anisotropy, plain.anisotropy], ['ultra', 2, 4096, 700, 16, 1], 'Ultra applied');
  const late = new THREE.Texture(); late.anisotropy = 8; r.scene.add(new THREE.Mesh(new THREE.BufferGeometry(), new THREE.MeshBasicMaterial({ map: late })));
  r.g.frame(1 / 60); eq(late.anisotropy, 16, 'ground that arrives later too');
  r.g.set('high'); eq([map.anisotropy, late.anisotropy, r.renderer.ratio], [8, 8, 1.5], 'back to High: as built');

  r.g.set('ultra'); r.g.set('low'); eq([r.sun.shadow.mapSize.x, r.sun.shadow.map], [2048, null], 'Low does not keep the big shadow map');
  r.g.set('high'); eq([r.sun.shadow.mapSize.x, r.renderer.shadowMap.enabled], [2048, true]);
  const drive = (ms, seconds) => { for (let t = 0; t < seconds * 1000; t += ms) r.g.frame(ms / 1000, true); };
  let told = 0; r.g.onChange(() => told++);
  drive(25, 9); eq([r.g.resolutionScale, r.renderer.ratio, told], [0.9, 1.5 * 0.9, 1], 'slow frames: one step');
  const world = r.world.calls.length; drive(20, 9);
  eq([r.g.resolutionScale, r.world.calls.length], [0.8, world], 'only the pixel ratio changes');
  r.g.set('medium'); eq([r.g.resolutionScale, r.renderer.ratio], [1, 1.25], 'a new level starts at its own resolution');
  drive(25, 9); ok(r.g.resolutionScale < 1); r.g.setAutoResolution(false);
  eq([r.g.resolutionScale, r.renderer.ratio, JSON.parse(r.storage.map.get(GRAPHICS_KEY)).autoResolution], [1, 1.25, false], 'switched off: full resolution, saved');
  drive(40, 60); eq(r.renderer.ratio, 1.25, 'off stays off');
  r.g.remeasure(); eq(r.g.autoResolution, false, 'Measure again keeps the switch');
  r.g.setAutoResolution(true); let n = 0; while (r.g.measuring) { r.g.frame(0.025); n++; if (r.g.measuring) eq(r.g.resolutionScale, 1, 'Auto measures at full resolution'); }
  eq([r.g.level, r.renderer.ratio], ['medium', 1.25], 'Auto picks a level first');
}

// ---- Auto: hardware guess, 5 s of play, saved pick, remembered, measured again only on request
{
  const storage = memory();
  const r = rig(storage, { dpr: 2, cores: 8, mobile: false });
  eq([r.g.mode, r.g.level, r.g.measuring], ['auto', 'high', true], 'first load: Auto at the guess, measuring');
  const changes = []; r.g.onChange(() => changes.push(r.g.level));
  for (let i = 0; i < 600; i++) r.g.frame(0.025, false);
  ok(r.g.measuring && r.g.measured === 0, 'menus / spawn map / pauses are not measured');
  let frames = 0; while (r.g.measuring) { r.g.frame(0.025, true); frames++; }
  ok(frames >= 199 && frames <= 201, `about 5 s of frames (${frames})`);
  eq([r.g.level, r.g.auto], ['medium', { level: 'medium', weak: false, fps: 40 }], '40 fps on High → Medium');
  eq(changes, ['medium'], 'one change when the pick lands');
  eq(JSON.parse(storage.map.get(GRAPHICS_KEY)), { mode: 'auto', auto: { level: 'medium', weak: false, fps: 40 }, autoResolution: true }, 'pick saved');

  const again = rig(storage, { dpr: 2, cores: 8, mobile: false });
  eq([again.g.mode, again.g.level, again.g.measuring, again.renderer.ratio, again.sun.shadow.mapSize.x], ['auto', 'medium', false, 1.25, 1024], 'next load: the saved pick, no new measurement');
  again.g.set('low'); again.g.set('auto');
  eq([again.g.level, again.g.measuring], ['medium', false], 'back to Auto keeps its pick');
  again.g.remeasure();
  eq([again.g.mode, again.g.level, again.g.measuring], ['auto', 'high', true], 'Measure again: the guess, measuring');
  while (again.g.measuring) again.g.frame(0.05, true);
  eq([again.g.level, again.g.auto.weak, again.renderer.ratio], ['low', true, 0.85], '20 fps → Low at 0.85');

  // later on: a level that stays slow is left, one step down, at a calm moment, and never taken back up
  const play = (g, ms, seconds, { loading = false, calm = false } = {}) => { for (let t = 0; t < seconds * 1000; t += ms) g.frame(ms / 1000, true, loading, calm); };
  const auto = level => rig(memory({ [GRAPHICS_KEY]: JSON.stringify({ mode: 'auto', auto: { level, weak: false, fps: 60 } }) }), { dpr: 1, cores: 8, mobile: false });
  { const { g, storage: s } = auto('high');
    play(g, 25, 30, { calm: true }); eq(g.level, 'high', 'half a minute of slow frames: not yet');
    play(g, 25, 60); eq(g.level, 'high', 'slow for long, but in a race: waits');
    play(g, 25, 1, { calm: true }); eq([g.level, g.auto.lowered, g.resolutionScale], ['medium', true, 1], 'the first calm moment: one level down, full resolution');
    eq(JSON.parse(s.map.get(GRAPHICS_KEY)).auto.lowered, true, 'saved');
    play(g, 16.7, 900, { calm: true }); eq(g.level, 'medium', 'smooth for a quarter of an hour: never back up by itself');
    play(g, 25, 80, { calm: true }); eq(g.level, 'low', 'slow again: Low'); play(g, 40, 200, { calm: true }); eq(g.level, 'low');
    g.remeasure(); eq([g.level, g.measuring], ['high', true], 'Measure again starts over'); }
  { const { g } = auto('high');
    for (let i = 0; i < 60; i++) { play(g, 16.7, 5, { calm: true }); g.frame(.2, true, false, true); } eq(g.level, 'high', 'single hitches change nothing');
    play(g, 30, 300, { loading: true, calm: true }); eq(g.level, 'high', 'nor does loading');
    for (let i = 0; i < 9000; i++) g.frame(.03, false, false, true); eq(g.level, 'high', 'nor menus and a hidden tab');
    g.setAutoResolution(false); for (let i = 0; i < 20; i++) { play(g, 25, 15, { calm: true }); play(g, 16.7, 15, { calm: true }); } eq(g.level, 'high', 'nor slow spells between good ones'); }
  for (const level of ['high', 'medium', 'ultra']) { const { g } = rig(memory({ [GRAPHICS_KEY]: JSON.stringify({ mode: level, auto: null }) })); play(g, 40, 400, { calm: true }); eq(g.level, level, `a chosen ${level} is never changed`); }
  { const t = createStrain({ settleMs: 0 }); for (let i = 0; i < 3000; i++) t.add(16.7, 'high', .8); ok(t.ripe, 'smooth only because the picture is soft: High is too much');
    const m = createStrain({ settleMs: 0 }); for (let i = 0; i < 9000; i++) m.add(16.7, 'medium', .6); ok(!m.ripe, 'Medium keeps its shadows as long as frames are smooth'); }

  const weak = rig(memory(), { dpr: 1, cores: 2, mobile: false });
  eq([weak.g.level, weak.renderer.ratio, weak.sun.castShadow], ['low', 1, false], 'two cores start on Low');
}

// ---- Effects: actual GPU pools and mark ribbons stay bounded through level changes.
{
  const fx = new Effects(new THREE.Scene(), { shadows: false });
  eq(H.effectCaps, FX_CAPS, 'High keeps current main caps');
  for (const k of Object.keys(FX_CAPS)) ok(L.effectCaps[k] < M.effectCaps[k] && M.effectCaps[k] < H.effectCaps[k], `${k}: Low < Medium < High`);
  const buffers = [fx.puffs.data, fx.chips.data, fx.marksBuf.pos], materials = fx.objects.map(o => o.material);
  for (const level of [L, M, H, L, H]) {
    fx.setCaps(level.effectCaps);
    eq([fx.puffs.cap, fx.chips.cap, fx.marksBuf.max, fx.discCap], Object.values(level.effectCaps), 'all effect limits applied');
    const trail = fx.tyres[0]?.trail;
    ok(!trail, 'old local tyre trails cleared');
    for (let i = 0; i < level.effectCaps.puffs * 2; i++) fx.puff(new THREE.Vector3(), new THREE.Vector3(), [1, 1, 1], 1, 1, 0, 2, 1, 1, 0);
    for (let i = 0; i < level.effectCaps.chips * 2; i++) fx.chips.spawn({ ...fx.O, flat: 1, ax: 0, ay: 0, wx: 0, wy: 0 }, fx.time);
    const t = { has: false };
    for (let i = 0; i <= level.effectCaps.marks * 2; i++) fx.marksBuf.add(t, i, 0, 0, .1, 1, 0, 0, 0, fx.time, 0);
    fx.advance(.016);
    ok(fx.stats().puffs <= level.effectCaps.puffs && fx.stats().chips <= level.effectCaps.chips, 'live particles bounded');
    eq(fx.marks.geometry.drawRange.count, level.effectCaps.marks * 6, 'skid ribbon length bounded');
    ok(fx.puffs.cursor < fx.puffs.cap && fx.chips.cursor < fx.chips.cap, 'emitter cursors bounded');
    eq([fx.puffs.data, fx.chips.data, fx.marksBuf.pos], buffers, 'buffers reused');
    ok(fx.objects.every((o, i) => o.material === materials[i]), 'no shader replacement');
  }
  fx.setCaps(L.effectCaps); fx.setCaps(H.effectCaps); fx.advance(.016);
  eq([fx.stats().puffs, fx.stats().chips, fx.stats().marks], [0, 0, 0], 'expanding caps never resurrects old effects');
  fx.setCaps({ puffs: NaN }); eq(fx.caps, FX_CAPS, 'invalid caps restore full limits');
  const small = new Effects(new THREE.Scene(), { shadows: false, caps: L.effectCaps });
  small.setCaps(FX_CAPS); eq(small.caps, L.effectCaps, 'constructor caps bound runtime limits');
  small.dispose(); fx.dispose();
}

// ---- props: the radius argument (Low: near only)
{
  const mesh = { instanceMatrix: { array: new Float32Array(32), needsUpdate: false }, count: 0, visible: false };
  const src = new Float32Array(32).map((_, i) => i);
  const lods = [{ x: Infinity, z: Infinity, types: [{ mesh, src, xz: new Float32Array([0, 0, 200, 0]), n: 2 }] }];
  showProps(lods, { x: 0, z: 0 }); eq(mesh.count, 2, `default radius ${PROP_R} m`);
  lods[0].x = Infinity; showProps(lods, { x: 0, z: 0 }, PROP_R * GRAPHICS.low.props); eq(mesh.count, 1, 'Low radius drops the far one');
}

// ---- Settings → Graphics section (graphicsui.js) on a stand-in DOM: five buttons, pressed state, one line about the level, Measure again
{
  const el = (tag = 'div') => ({ tag, children: [], dataset: {}, attrs: {}, listeners: {}, hidden: false, textContent: '',
    replaceChildren(...c) { this.children = c; }, append(...c) { this.children.push(...c); },
    addEventListener(t, fn) { (this.listeners[t] ||= []).push(fn); }, click() { (this.listeners.click || []).forEach(fn => fn()); },
    setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] ?? null; } });
  const nodes = { 'graphics-modes': el(), 'graphics-status': el('p'), 'graphics-measure': el('button'), 'graphics-scale': el('small'), 'graphics-resolution': el('input') };
  const doc = { getElementById: id => nodes[id] || null, createElement: el };
  const r = rig(memory({ [GRAPHICS_KEY]: JSON.stringify({ mode: 'auto', auto: { level: 'medium', weak: false, fps: 44 } }) }));
  const ui = bindGraphicsSettings(r.g, doc);
  const buttons = nodes['graphics-modes'].children, pressed = () => buttons.filter(b => b.attrs['aria-pressed'] === 'true').map(b => b.dataset.graphics);
  eq(buttons.map(b => [b.dataset.graphics, b.textContent, b.type]), [['auto', 'Auto', 'button'], ['low', 'Low', 'button'], ['medium', 'Medium', 'button'], ['high', 'High', 'button'], ['ultra', 'Ultra', 'button']]);
  ok(nodes['graphics-resolution'].checked, 'automatic resolution on by default');
  eq(pressed(), ['auto']); ok(/Auto picked Medium \(44 fps measured\)/.test(nodes['graphics-status'].textContent), nodes['graphics-status'].textContent);
  buttons[1].click(); eq([r.g.level, pressed()], ['low', ['low']], 'a click applies at once'); ok(/^Low is on\. ./.test(nodes['graphics-status'].textContent) && nodes['graphics-measure'].hidden, 'one line about the level');
  buttons[3].click(); eq([r.g.level, r.renderer.ratio, r.sun.castShadow], ['high', 1.5, true]);
  nodes['graphics-resolution'].checked = false; nodes['graphics-resolution'].listeners.change[0](); eq(r.g.autoResolution, false, 'the switch');
  nodes['graphics-resolution'].checked = true; nodes['graphics-resolution'].listeners.change[0]();
  nodes['graphics-measure'].click();
  eq([r.g.mode, r.g.measuring, pressed(), nodes['graphics-measure'].hidden], ['auto', true, ['auto'], true], 'Measure again');
  ok(/Measuring while you drive/.test(nodes['graphics-status'].textContent));
  while (r.g.measuring) r.g.frame(1 / 60, true);
  ok(/Auto picked High \(60 fps measured\)/.test(nodes['graphics-status'].textContent) && !nodes['graphics-measure'].hidden, nodes['graphics-status'].textContent);
  ok(ui && bindGraphicsSettings(r.g, { getElementById: () => null }) === null, 'no section: nothing bound');
}

// ---- headlights (lights.js): Low trims reach and strength, the light stays in the scene (no recompile)
{
  const { createVehicleLights } = await import('../game/src/lights.js');
  const { buildCarModel } = await import('../game/src/carmodel.js');
  const scene = new THREE.Scene(), vl = createVehicleLights(scene), mesh = buildCarModel();
  const car = { kind: 'car', mesh, grounded: true };
  for (let i = 0; i < 200; i++) vl.update(1 / 30, car, 1);
  const full = { distance: vl.spot.distance, intensity: vl.spot.intensity };
  ok(full.intensity > 0 && full.distance > 0, 'beam on at night');
  vl.setDetail({ range: 0.8, power: 0.9 }); vl.update(1 / 30, car, 1);
  ok(Math.abs(vl.spot.distance - full.distance * 0.8) < 1e-9 && Math.abs(vl.spot.intensity - full.intensity * 0.9) < 1e-6, 'Low beam: 80% reach, 90% strength');
  ok(scene.getObjectByName('player-headlight') === vl.spot, 'the light stays in the scene');
  vl.setDetail({ range: 1, power: 1 }); vl.update(1 / 30, car, 1);
  ok(vl.spot.distance === full.distance && Math.abs(vl.spot.intensity - full.intensity) < 1e-6, 'back to the full beam');
  vl.setDetail({ range: NaN, power: -1 }); ok(vl.spot.distance === full.distance, 'bad values: full beam');
}

// ---- phones: the ladder. cost(rung) = ms a frame takes; the screen shows a frame at the next multiple of `beat` ms
{
  const play = (ladder, seconds, cost, beat = 1000 / 60) => {
    const went = [];
    for (let t = 0; t < seconds * 1000;) {
      const ms = beat * Math.max(1, Math.ceil(cost(ladder.rung, t) / beat - 1e-6), ladder.half ? 2 : 1); t += ms;
      if (ladder.add(ms)) went.push([Math.round(t / 100) / 10, ladder.rung]);
    }
    return went;
  };
  const seen = (beat, start) => { const l = createLadder(start); for (let i = 0; i < 80; i++) l.idle(i % 5 ? beat : beat * 2); return l; };
  const fast = 1000 / 60, slow = 1000 / 30;
  eq(play(seen(fast), 60, () => 9), [], 'fast phone: stays on the first rung');
  { const l = seen(fast), went = play(l, 120, r => [24, 21, 12, 9, 9][r]); eq(l.rung, 2, 'goes down to the first rung that is smooth'); ok(went.length === 2 && went[0][0] <= 6 && went[1][0] <= 12, 'within a few seconds each: ' + JSON.stringify(went)); }
  { const l = seen(fast); play(l, 60, r => 12 + (r < 1 ? 12 : 0)); const more = play(l, 300, (r, t) => t % 20000 < 200 ? 60 : 12); eq([l.rung, more.length], [1, 0], 'single hitches change nothing, and it never climbs back'); }
  { const l = seen(slow); eq([l.capped, play(l, 120, () => 12, slow).length, l.rung], [true, 0, 0], '30 a second on the start map: Low Power Mode, no step down'); play(l, 10, () => 12); eq(l.capped, false, 'switched off again: seen'); }
  { const l = createLadder(); play(l, 60, () => 12, slow); eq([l.capped, l.rung], [true, 0], 'the idle screen was never seen: one rung to find out, then back'); }
  { const l = seen(fast), went = play(l, 200, () => 12, slow); eq([l.capped, l.rung], [true, 0], 'Low Power Mode switched on while playing: back to where it was'); ok(went.length === 4 && went.at(-1)[0] < 25, JSON.stringify(went)); eq(play(l, 200, () => 12, slow), [], 'and then left alone'); }
  { const l = seen(slow); play(l, 60, r => r < 2 ? 40 : 20, slow); eq(l.rung, 2, 'capped at 30 and still too slow: goes down'); }
  { const l = seen(fast); let k = 0; play(l, 120, () => (k++ % 2 ? 12 : 22)); eq([l.rung, l.half], [RUNGS.length - 1, true], 'uneven 40 a second at the bottom: an even 30'); eq(play(l, 100, () => 12), [], 'and it stays there'); }
  { const l = seen(fast); play(l, 120, () => 45); eq([l.rung, l.half], [RUNGS.length - 2, false], 'slower than 30 anyway: nothing held back'); }
  { const l = createLadder(9); eq(l.rung, RUNGS.length - 2, 'a start never begins held back'); }
  const r = rig(memory(), { dpr: 3, cores: 0, mobile: true }); eq([r.g.level, r.g.measuring, r.g.half], ['medium', false, false]);
  for (let i = 0; i < 4000; i++) r.g.frame(0.030 + (i % 3) * 0.006, true); eq(r.g.level, 'low', 'phone on the ladder'); ok(r.world.calls.at(-1).lite && r.world.calls.at(-1).treeNear === 35, 'its weakest distances');
  const saved = JSON.parse(r.storage.map.get(GRAPHICS_KEY)); eq([saved.auto.level, saved.auto.rung, saved.auto.weak], ['low', 3, true]); eq(rig(r.storage, { dpr: 3, cores: 0, mobile: true }).g.ladder.rung, 3, 'remembered');
  r.g.remeasure(); eq([r.g.level, r.g.ladder.rung], ['medium', 0], 'measure again: from the top');
  for (const level of LEVELS) { const d = graphicsFor(level, { dpr: 2 }); ok(!('lite' in d) && !('paint' in d) && !('roadNear' in d), 'desktop has none of the phone numbers'); }
}

// ---- the detailed look has its own pick of Auto; level and automatic resolution are shared
{
  const shared = memory({ [GRAPHICS_KEY]: JSON.stringify({ mode: 'auto', auto: { level: 'high', weak: false, fps: 60 }, autoResolution: false }) }), env = { dpr: 1, cores: 8, mobile: false }, r = rig(shared, env, 'real');
  ok(r.g.measuring, 'what the old look measured does not count here'); eq(r.g.autoResolution, false, 'shared');
  for (let i = 0; i < 2000 && r.g.measuring; i++) r.g.frame(1 / 25, true); ok(!r.g.measuring && r.g.level !== 'high', 'judged by its own frames');
  eq(loadGraphics(shared).auto.level, 'high', "the old look's pick stays"); eq(loadGraphics(shared, 'real').auto.level, r.g.level, 'and this one is remembered'); ok(!rig(shared, env, 'real').g.measuring && !rig(shared, env).g.measuring, 'neither measures again');
  r.g.set('medium'); eq([loadGraphics(shared).mode, loadGraphics(shared).auto.level], ['medium', 'high'], 'a chosen level holds in both');
}

console.log(`PASS graphics_unit_test: ${checks} checks (levels, Auto pick, fps meter, storage ${GRAPHICS_KEY}, applying levels, particle cap, prop radius; ${LEVELS.join('/')})`);
