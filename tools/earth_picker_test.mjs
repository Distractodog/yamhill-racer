import assert from 'node:assert/strict';
import fs from 'node:fs';
const ROOT = new URL('..', import.meta.url).pathname;
const meta = JSON.parse(fs.readFileSync(ROOT + 'game/assets/minimap.json', 'utf8'));
const world = JSON.parse(fs.readFileSync(ROOT + 'game/assets/world.json', 'utf8'));
Object.defineProperty(globalThis, 'performance', { value: { now: () => 1000 }, configurable: true });
const elements = [];
const fakeCtx = new Proxy({}, { get: (t, k) => k in t ? t[k] : (k === 'measureText' ? () => ({ width: 10 }) : () => {}), set(t, k, v) { t[k] = v; return true; } });
function el(tag = 'div') {
  const kids = new Map(), listeners = {}, children = [];
  const e = { tag, style: {}, dataset: {}, hidden: false, disabled: false, textContent: '', width: 300, height: 150,
    classList: { set: new Set(), toggle(c, v) { (v ?? !this.set.has(c)) ? this.set.add(c) : this.set.delete(c); }, add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); } },
    children, attrs: {}, listeners, addEventListener(t, f) { (listeners[t] ||= []).push(f); }, dispatch(t, ev) { for (const f of listeners[t] || []) f(ev); },
    insertAdjacentHTML() {}, append(...nodes) { children.push(...nodes); for (const n of nodes) n.parent = e; }, setAttribute(k, v) { e.attrs[k] = v; }, setPointerCapture() {},
    remove() { this.parent?.children.splice(this.parent.children.indexOf(this), 1); },
    querySelector(sel) { if (!kids.has(sel)) kids.set(sel, el(sel === 'canvas' ? 'canvas' : 'div')); return kids.get(sel); },
    querySelectorAll(sel) { return children.filter(c => c.tag === sel); },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 1200, height: 600 }),
    get clientWidth() { return 1200; }, get clientHeight() { return 600; } };
  Object.defineProperty(e, 'innerHTML', { get: () => '', set() { children.length = 0; } });
  if (tag === 'canvas') e.getContext = () => fakeCtx;
  elements.push(e); return e;
}
globalThis.document = { createElement: el, head: el(), body: el() };
globalThis.addEventListener = () => {};
globalThis.devicePixelRatio = 1;
globalThis.localStorage = { getItem: () => null, setItem() {} };
URL.createObjectURL = () => 'blob:x';
globalThis.Image = class { constructor() { this.width = meta.size[0]; this.height = meta.size[1]; this.naturalWidth = 0; } decode() { return Promise.resolve(); } };
globalThis.fetch = async url => ({ ok: true, json: async () => url.endsWith('minimap.json') ? meta : world, blob: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) });

const { createPlacePicker } = await import('../game/src/earth/placepicker.js');
const requests = [];
const fetchImpl = async url => { requests.push(url); return { ok: true, json: async () => [
  { lat: '45.5152', lon: '-122.6784', display_name: 'Portland, Oregon, USA' }, { lat: '43.6591', lon: '-70.2568', display_name: 'Portland, Maine, USA', boundingbox: ['43.5', '43.8', '-70.4', '-70.1'] }] }; };
const picks = [], container = el();
const picker0 = createPlacePicker({ container, onPick: p => picks.push(p), fetchImpl });
picker0.open();
const [input, list, canvas, bar, credits] = container.children[0].children;
assert(credits.textContent.includes('OpenStreetMap'), 'credits line');
input.value = 'Portland';
input.dispatch('keydown', { key: 'a' });
assert.equal(requests.length, 0, 'no request per keystroke');
input.dispatch('keydown', { key: 'Enter' });
await new Promise(r => setTimeout(r, 20));
assert.equal(requests.length, 1);
assert.equal(requests[0], 'https://nominatim.openstreetmap.org/search?format=json&limit=5&q=Portland');
assert.equal(list.children.length, 2, 'results rendered');
assert.equal(list.children[0].textContent, 'Portland, Oregon, USA');
list.children[1].dispatch('click', {});
assert.deepEqual(picks[0], { lat: 43.6591, lon: -70.2568, name: 'Portland, Maine, USA' });
const fly = picker0.map.view;            // no animation frames in Node: the map is there at once
assert(Math.abs(fly.lat - 43.6591) < 1e-6 && Math.abs(fly.lon + 70.2568) < 1e-6 && fly.zoom > 9 && fly.zoom < 12, 'result flies the map there, framed by its box');

// The map (earthmap.js) on synthetic vector tiles: every zoom-8 tile has the city 'Testville' at its centre.
const { encodeTile } = await import('./lib/mvtencode.mjs');
const { tileXToLon, tileYToLat } = await import('../game/src/earth/geo.js');
const town = encodeTile([{ name: 'place', features: [{ type: 1, props: { class: 'city', name: 'Testville', rank: 1 }, rings: [[[2048, 2048]]] }] }]);
const tileFetch = async () => ({ ok: true, arrayBuffer: async () => town.buffer.slice(0) });
const mapOptions = { fetchImpl: tileFetch, tiles: 't://{z}/{x}/{y}' };
const click = (c, x, y) => { c.dispatch('pointerdown', { clientX: x, clientY: y, pointerId: 1, button: 0 }); c.dispatch('pointerup', { clientX: x, clientY: y, pointerId: 1 }); };
const holder = el(), world2 = createPlacePicker({ container: holder, onPick: q => picks.push(q), fetchImpl, mapOptions });
world2.open();
const mapCanvas = holder.children[0].children[2];
const mapBar = holder.children[0].children[3];
const map = world2.map;
assert(Math.abs(map.view.zoom - Math.log2(1200 / 512)) < 1e-9, 'opens on the whole world (its width fills the map)');
const lat0 = tileYToLat(90.5, 8), lon0 = tileXToLon(42.5, 8);
map.setView(lat0, lon0, 8); map.redraw();
await new Promise(r => setTimeout(r, 60)); map.redraw();
const tv = map.labels.find(l => l.name === 'Testville' && Math.abs(l.x - 600) < 1);       // every tile has one
assert(tv && Math.abs(tv.x - 600) < 1e-6 && Math.abs(tv.y - 300) < 1e-6, 'city label at its place');
const n = picks.length;
click(mapCanvas, (tv.box[0] + tv.box[2]) / 2, tv.box[1] + 3);                    // on the label's text
assert(!mapBar.hidden && mapBar.children[0].textContent === 'Testville', 'label click → its name + Go here');
assert.equal(picks.length, n, 'map click alone does not pick');
mapBar.children[1].dispatch('click', {});
assert.equal(picks.length, n + 1);
assert.deepEqual(picks.at(-1), { lat: tv.lat, lon: tv.lon, name: 'Testville' }, 'Go here → the city');
click(mapCanvas, 600, 322);                                                     // just below the label: its name, the point
const near = map.unproject(600, 322);
holder.children[0].dispatch('keydown', { key: 'Enter', target: holder });
assert.deepEqual(picks.at(-1), { lat: near.lat, lon: near.lon, name: 'Testville' }, 'nearest name within 30 px');
click(mapCanvas, 600, 360);
assert.match(mapBar.children[0].textContent, /^-?\d+\.\d{4}, -?\d+\.\d{4}$/, 'elsewhere: lat, lon');
assert(credits.textContent.includes('© OpenStreetMap contributors, OpenFreeMap'), 'map credits');

const { createMinimap } = await import(ROOT + 'game/src/minimap.js');
const m = await createMinimap('./assets/', { earthEnabled: true });
const full = elements.find(e => e.id === 'fullmap');
let earth = null; m.onEarthPick(pl => { earth = pl; });
m.toggle(true);
assert.deepEqual(full.children.find(e => e.className === 'fm-tabs').children.map(e => e.textContent), ['Yamhill', 'Earth'], 'Earth tab in the normal map');
m.pickSpawn(() => {});
const tabs = full.children.find(e => e.className === 'fm-tabs');
assert.deepEqual(tabs.children.map(e => e.textContent), ['Yamhill', 'Earth']);
assert.equal(tabs.children[0].attrs['aria-selected'], 'true');
assert(!full.classList.set.has('earth-view'), 'Yamhill tab unaffected');
tabs.children[1].dispatch('click', {});
assert(full.classList.set.has('earth-view'));
const panel = full.children.find(e => e.className === 'fm-earth');
click(panel.children[0].children[2], 600, 300);
const pbar = panel.children[0].children[3];
assert.equal(earth, null, 'click alone does not fire the hook');
pbar.children[1].dispatch('click', {});
assert(earth && Number.isFinite(earth.lat) && Number.isFinite(earth.lon) && earth.name, 'onEarthPick hook gets { lat, lon, name }');
full.children.find(e => e.className === 'fm-tabs').children[0].dispatch('click', {});
assert(!full.classList.set.has('earth-view'), 'back to Yamhill');
console.log('PASS: place picker search, results, map clicks, Earth tab');
