// earth/earthmap.js (+ earthmapdata.js) under a fake DOM/canvas with synthetic vector tiles (tools/lib/mvtencode.mjs):
// projection round trips, the tile set a view requests (nearest first, off-screen requests cancelled), labels without
// overlaps, label hit tests, a real Paris tile when the fixture is around, and minimap.js in Earth mode (corner framing
// ≈ 36 km, ≤ 4 redraws/s, M → Earth tab on the player) with the Yamhill corner map unchanged outside it.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import { encodeTile } from './lib/mvtencode.mjs';
const ROOT = new URL('..', import.meta.url).pathname;
const meta = JSON.parse(fs.readFileSync(ROOT + 'game/assets/minimap.json', 'utf8'));
const worldJson = JSON.parse(fs.readFileSync(ROOT + 'game/assets/world.json', 'utf8'));

// ---- fake DOM: every canvas gets its own recording 2D context
const elements = [];
function makeCtx(log) {
  const t = { measureText: s => ({ width: 7 * String(s).length }) };
  return new Proxy(t, { get: (o, k) => k in o ? o[k] : (...a) => { log.push(k); }, set(o, k, v) { o[k] = v; return true; } });
}
function el(tag = 'div', size = [1200, 600]) {
  const kids = new Map(), listeners = {}, children = [];
  const e = { tag, style: {}, dataset: {}, hidden: false, disabled: false, textContent: '', width: 300, height: 150, className: '',
    classList: { set: new Set(), toggle(c, v) { (v ?? !this.set.has(c)) ? this.set.add(c) : this.set.delete(c); }, add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); }, contains(c) { return this.set.has(c); } },
    children, attrs: {}, listeners, addEventListener(t, f) { (listeners[t] ||= []).push(f); }, dispatch(t, ev) { for (const f of listeners[t] || []) f(ev); },
    insertAdjacentHTML() {}, append(...nodes) { children.push(...nodes); for (const n of nodes) n.parent = e; }, setAttribute(k, v) { e.attrs[k] = v; }, setPointerCapture() {},
    remove() { this.parent?.children.splice(this.parent.children.indexOf(this), 1); },
    querySelector(sel) { if (!kids.has(sel)) kids.set(sel, el(sel === 'canvas' ? 'canvas' : 'div')); return kids.get(sel); },
    querySelectorAll(sel) { return children.filter(c => c.tag === sel); },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: size[0], height: size[1] }),
    get clientWidth() { return size[0]; }, get clientHeight() { return size[1]; } };
  Object.defineProperty(e, 'innerHTML', { get: () => '', set() { children.length = 0; } });
  if (tag === 'canvas') { e.log = []; const ctx = makeCtx(e.log); e.getContext = () => ctx; }
  elements.push(e); return e;
}
globalThis.document = { createElement: el, head: el(), body: el() };
globalThis.addEventListener = () => {};
globalThis.devicePixelRatio = 2;
globalThis.localStorage = { getItem: () => null, setItem() {} };
globalThis.Path2D = class { moveTo() {} lineTo() {} closePath() {} };
URL.createObjectURL = () => 'blob:x';
globalThis.Image = class { constructor() { this.width = meta.size[0]; this.height = meta.size[1]; this.naturalWidth = 0; } decode() { return Promise.resolve(); } };

// ---- synthetic tiles: a water square, a motorway, a minor street and the given places
const E = 4096;
function synthTile(places = []) {
  return encodeTile([
    { name: 'water', features: [{ type: 3, props: { class: 'ocean' }, rings: [[[0, 0], [E / 4, 0], [E / 4, E / 4], [0, E / 4]]] }] },
    { name: 'transportation', features: [
      { type: 2, props: { class: 'motorway' }, rings: [[[0, E / 2], [E, E / 2]]] },
      { type: 2, props: { class: 'minor' }, rings: [[[E / 2, 0], [E / 2, E]]] }] },
    { name: 'building', features: [{ type: 3, props: {}, rings: [[[100, 100], [200, 100], [200, 200], [100, 200]]] }] },
    { name: 'place', features: places.map(p => ({ type: 1, props: { class: p.cls || 'city', name: p.name, rank: p.rank ?? 5 }, rings: [[[p.x, p.y]]] })) },
  ]);
}
const TILEJSON = 'https://tiles.openfreemap.org/planet';
function tileServer(bytesFor = () => synthTile()) {
  const log = [], signals = new Map();
  const fetchImpl = async (url, opts) => {
    log.push(url); if (opts?.signal) signals.set(url, opts.signal);
    if (url === TILEJSON) return { ok: true, json: async () => ({ tiles: ['t://tiles/{z}/{x}/{y}.pbf'] }) };
    const m = /t:\/\/tiles\/(\d+)\/(\d+)\/(\d+)\.pbf/.exec(url);
    const bytes = m && bytesFor(+m[1], +m[2], +m[3]);
    if (!bytes) return { ok: false, status: 404 };
    return { ok: true, arrayBuffer: async () => bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) };
  };
  return { fetchImpl, log, signals };
}
const settle = (ms = 80) => new Promise(r => setTimeout(r, ms));
const canvas = (w = 800, h = 600) => el('canvas', [w, h]);

const { createEarthMap, zoomForSpan } = await import('../game/src/earth/earthmap.js');
const { packTile, STYLES, metresPerPx } = await import('../game/src/earth/earthmapdata.js');
const { lonToTileX, latToTileY, makeFrame } = await import('../game/src/earth/geo.js');

// 1. lat/lon ↔ canvas px round trip at several zooms; the view centre sits mid-canvas
{
  const map = createEarthMap({ canvas: canvas(), fetchImpl: tileServer().fetchImpl, tiles: 't://tiles/{z}/{x}/{y}.pbf', interactive: false, autoRedraw: false });
  for (const z of [1.3, 4, 7, 9.37, 13, 14, 15.6]) {
    map.setView(45.5152, -122.6784, z);
    const c = map.project(45.5152, -122.6784);
    assert(Math.abs(c[0] - 400) < 1e-6 && Math.abs(c[1] - 300) < 1e-6, `centre at z${z}`);
    for (const [x, y] of [[0, 0], [799, 599], [123.4, 456.7], [400, 300]]) {
      const p = map.unproject(x, y), q = map.project(p.lat, p.lon);
      assert(Math.hypot(q[0] - x, q[1] - y) < 1e-5, `round trip z${z} (${x}, ${y}) → ${q}`);
    }
    // web-mercator scale: 1 CSS px = metresPerPx at the centre
    const a = map.unproject(400, 300), b = map.unproject(401, 300), m = (b.lon - a.lon) * Math.PI / 180 * 6378137 * Math.cos(a.lat * Math.PI / 180);
    assert(Math.abs(m / metresPerPx(45.5152, z) - 1) < 1e-3, `scale z${z}`);
  }
  map.setView(0, 179.99, 6);                                  // across the antimeridian
  const p = map.unproject(700, 300); assert(p.lon < -170, 'wraps east of 180°');
}

// 2. the view requests exactly its tiles at its data zoom, nearest the centre first; tiles that leave are cancelled
{
  const srv = tileServer();
  const map = createEarthMap({ canvas: canvas(), fetchImpl: srv.fetchImpl, interactive: true });
  map.setView(45.5152, -122.6784, 13);
  await settle(); for (let i = 0; i < 20 && map.stats.pending; i++) await settle(30);
  const W = 800, H = 600, cx = lonToTileX(-122.6784, 13) * 512, cy = latToTileY(45.5152, 13) * 512, want = new Set();
  for (let ty = Math.floor((cy - H / 2) / 512); ty <= Math.floor((cy + H / 2) / 512); ty++)
    for (let tx = Math.floor((cx - W / 2) / 512); tx <= Math.floor((cx + W / 2) / 512); tx++) want.add(`t://tiles/13/${tx}/${ty}.pbf`);
  const got = srv.log.filter(u => u.startsWith('t://'));
  assert.equal(srv.log[0], TILEJSON, 'tile URLs come from the OpenFreeMap tilejson');
  assert.deepEqual(new Set(got), want, `tile set ${got.length} vs ${want.size}`);
  assert.equal(got.length, want.size, 'each tile fetched once');
  assert.equal(got[0], `t://tiles/13/${Math.floor(cx / 512)}/${Math.floor(cy / 512)}.pbf`, 'centre tile first');
  map.redraw(); map.redraw();
  assert.equal(srv.log.length, got.length + 1, 'cached tiles are not fetched again');

  const slow = { log: [], signals: new Map() };
  const hang = (url, opts) => { slow.log.push(url); slow.signals.set(url, opts?.signal); return new Promise(() => {}); };
  const map2 = createEarthMap({ canvas: canvas(), fetchImpl: hang, tiles: 'h://{z}/{x}/{y}', interactive: false, autoRedraw: false });
  map2.setView(48.85, 2.35, 12); map2.redraw();
  assert(slow.log.length <= 6 && slow.log.length > 0, `at most 6 requests at once (${slow.log.length})`);
  const first = [...slow.log];
  map2.setView(35.68, 139.76, 12); map2.redraw();
  assert(first.every(u => slow.signals.get(u)?.aborted), 'off-screen requests aborted');
  assert(slow.log.length > first.length, 'the new view is requested');
  map2.destroy(); map.destroy();
}

// 3. labels: most important first, none overlapping, inside the canvas; towns only from zoom 7
{
  const places = [{ name: 'Alpha City', rank: 1, x: 2048, y: 2048 }, { name: 'Smallton', cls: 'town', rank: 3, x: 3400, y: 600 }];
  for (let i = 0; i < 40; i++) places.push({ name: `Place ${i}`, rank: 2 + (i % 8), x: 1200 + (i % 8) * 220, y: 1400 + Math.floor(i / 8) * 260 });
  const srv = tileServer(() => synthTile(places));
  const map = createEarthMap({ canvas: canvas(), fetchImpl: srv.fetchImpl, tiles: 't://tiles/{z}/{x}/{y}.pbf', interactive: false, autoRedraw: false });
  map.setView(40, -100, 6.2); map.redraw(); await settle(); map.redraw();
  const labels = map.labels;
  assert(labels.length > 3, `labels drawn (${labels.length})`);
  assert(labels.length < 42 * 4, 'crowded labels dropped');
  for (let i = 0; i < labels.length; i++) {
    const a = labels[i].box;
    assert(a[0] >= 0 && a[1] >= 0 && a[2] <= 800 && a[3] <= 600, 'inside the canvas');
    for (let j = i + 1; j < labels.length; j++) {
      const b = labels[j].box;
      assert(!(a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]), `"${labels[i].name}" overlaps "${labels[j].name}"`);
    }
  }
  assert(labels.some(l => l.name === 'Alpha City'), 'rank 1 city placed');
  assert(!labels.some(l => l.name === 'Smallton'), 'no towns at zoom 6');
  const alpha = labels.find(l => l.name === 'Alpha City');
  assert.equal(map.labelAt((alpha.box[0] + alpha.box[2]) / 2, (alpha.box[1] + alpha.box[3]) / 2)?.name, 'Alpha City', 'labelAt');
  assert.equal(map.nearestLabel(alpha.x + 12, alpha.y + 20, 30)?.name, 'Alpha City', 'nearest label within 30 px');
  map.setView(alpha.lat, alpha.lon, 9); map.redraw(); await settle(); map.redraw();
  assert(map.labels.some(l => l.name === 'Smallton'), 'towns at zoom 9');
  const packed = packTile(synthTile(places), 6, 10, 20).tile;
  assert.deepEqual(packed.groups.map(g => STYLES[g.style].layer), ['water', 'building', 'transportation', 'transportation']);
}

// 4. a real OpenFreeMap tile (Paris, zoom 14) when the recorded fixture is around
{
  const names = ['tools/fixtures/earth/map/vector_14_8296_5636.pbf', os.homedir() + '/argus-runs/.assets/earth-fixtures/paris/vector_14_8296_5636.pbf'];
  const file = names.map(n => n.startsWith('/') ? n : ROOT + n).find(n => fs.existsSync(n));
  if (!file) console.log('skip: no Paris fixture');
  else {
    const bytes = new Uint8Array(fs.readFileSync(file)), t0 = performance.now();
    const { tile } = packTile(bytes, 14, 8296, 5636), ms = performance.now() - t0;
    const layers = new Set(tile.groups.map(g => STYLES[g.style].layer));
    for (const l of ['water', 'building', 'transportation']) assert(layers.has(l), `Paris tile has ${l}`);
    const srv = tileServer((z, x, y) => z === 14 && x === 8296 && y === 5636 ? bytes : null);
    const map = createEarthMap({ canvas: canvas(), fetchImpl: srv.fetchImpl, tiles: 't://tiles/{z}/{x}/{y}.pbf', interactive: false, autoRedraw: false });
    const lat = 48.8566, lon = 2.3522; map.setView(lat, lon, 14.5); map.redraw(); await settle(150); map.redraw();
    console.log(`Paris z14 tile: ${(bytes.length / 1024).toFixed(0)} KB packed in ${ms.toFixed(0)} ms, ${tile.groups.length} styles, ${tile.labels.length} places, drawn labels: ${map.labels.map(l => l.name).join(', ') || '-'}`);
  }
}

// 5. minimap.js: Yamhill corner unchanged; Earth mode corner ≈ 36 km on the player, ≤ 4 redraws/s; M → Earth tab
{
  const srv = tileServer();
  globalThis.fetch = async (url, o) => url.startsWith('t://') || url === TILEJSON ? srv.fetchImpl(url, o)
    : { ok: true, json: async () => url.endsWith('minimap.json') ? meta : worldJson, blob: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) };
  const { createMinimap } = await import('../game/src/minimap.js');
  const m = await createMinimap('./assets/', { earthEnabled: true });
  const corner = elements.find(e => e.id === 'minimap'), full = elements.find(e => e.id === 'fullmap');
  const cc = corner.querySelector('canvas');
  m.update(100, 200, 0, 10, 1 / 60);
  const yamhillOps = cc.log.length;
  assert(yamhillOps > 0, 'Yamhill corner drawn');
  assert.equal(m.earthCornerMap, null, 'no Earth map outside Earth mode');
  assert(!corner.children.some(c => c.className === 'corner-earth'), 'no Earth canvas in Yamhill');

  m.setEarthAway(true); m.setEarthFrame(makeFrame(48.8566, 2.3522));
  m.update(0, 0, .5, 10, 1 / 60);
  const em = m.earthCornerMap, v = em.view;
  assert(Math.abs(v.metresAcross / 36000 - 1) < .01, `corner framing ${v.metresAcross.toFixed(0)} m`);
  assert(Math.abs(v.lat - 48.8566) < 1e-6 && Math.abs(v.lon - 2.3522) < 1e-6, 'centred on the player');
  assert(corner.classList.contains('earth-view'));
  const f0 = em.stats.frames, n0 = cc.log.length;
  for (let i = 0; i < 120; i++) m.update(i * 5, -i * 3, .5, 10, 1 / 60);          // 2 s of frames
  const redraws = em.stats.frames - f0;
  assert(redraws >= 6 && redraws <= 8, `corner redraws in 2 s: ${redraws}`);
  assert.equal(cc.log.length, n0, 'Yamhill corner not drawn in Earth mode');
  const moved = makeFrame(48.8566, 2.3522).toLatLon(115 * 5, -115 * 3);
  assert(Math.abs(em.view.lat - moved[0]) < 2e-3 && Math.abs(em.view.lon - moved[1]) < 2e-3, 'follows the player');

  m.toggle(true);                                                                  // M
  assert(full.classList.contains('earth-view'), 'M opens the Earth tab');
  const pv = m.earthPicker.map.view;
  assert(Math.abs(pv.zoom - 11) < 1e-9 && Math.abs(pv.lat - em.view.lat) < 1e-3, 'full map on the player');
  m.toggle(false);

  m.setEarthAway(false);
  assert(!corner.classList.contains('earth-view') && corner.children.find(c => c.className === 'corner-earth').hidden, 'Earth corner gone at home');
  const f1 = em.stats.frames;
  m.update(100, 200, 0, 10, 1);
  assert(cc.log.length > n0, 'Yamhill corner drawn again');
  assert.equal(em.stats.frames, f1, 'Earth corner idle at home');
  m.toggle(true);
  assert(!full.classList.contains('earth-view'), 'M opens Yamhill at home');
}
console.log('PASS earth map: projection, tile set + cancel, labels, label hits, Earth-mode corner (36 km, ≤4/s), Yamhill unchanged');
process.exit(0);
