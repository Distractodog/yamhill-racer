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
  { lat: '45.5152', lon: '-122.6784', display_name: 'Portland, Oregon, USA' }, { lat: '43.6591', lon: '-70.2568', display_name: 'Portland, Maine, USA' }] }; };
const picks = [], container = el();
createPlacePicker({ container, onPick: p => picks.push(p), fetchImpl }).open();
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

// Fresh pickers start at zoom 1 on the whole globe: 1200x600 canvas, so 1 px = 0.3 degrees.
const click = (c, x, y) => { c.dispatch('pointerdown', { clientX: x, clientY: y, pointerId: 1 }); c.dispatch('pointerup', { clientX: x, clientY: y, pointerId: 1 }); };
const holder = el(), world2 = createPlacePicker({ container: holder, onPick: q => picks.push(q), fetchImpl });
const mapCanvas = holder.children[0].children[2];
const mapBar = holder.children[0].children[3];
const c0 = world2.toLatLon(600, 300);
assert(Math.abs(c0.lat) < 1e-6 && Math.abs(c0.lon) < 1e-6, 'centre is 0,0');
const px = 600 + (-122.7 / 180) * 600, py = 300 - (45.5 / 90) * 300;
click(mapCanvas, px, py);
const n = picks.length;
assert(!mapBar.hidden && mapBar.children[0].textContent, 'map click shows label + Go here');
assert.equal(picks.length, n, 'map click alone does not pick');
mapBar.children[1].dispatch('click', {});
assert.equal(picks.length, n + 1);
assert(Math.abs(picks.at(-1).lat - 45.5) < 1 && Math.abs(picks.at(-1).lon + 122.7) < 1, 'Go here → Portland area');
const holder2 = el(); createPlacePicker({ container: holder2, onPick: q => picks.push(q), fetchImpl });
click(holder2.children[0].children[2], 600, 300);
holder2.children[0].dispatch('keydown', { key: 'Enter', target: holder2 });
assert(Math.abs(picks.at(-1).lat) < 1e-6 && Math.abs(picks.at(-1).lon) < 1e-6, 'centre click → 0,0');

const { createMinimap } = await import(ROOT + 'game/src/minimap.js');
const m = await createMinimap('./assets/');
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
assert(earth && Math.abs(earth.lat) < 1e-6 && 'name' in earth, 'onEarthPick hook gets { lat, lon, name }');
full.children.find(e => e.className === 'fm-tabs').children[0].dispatch('click', {});
assert(!full.classList.set.has('earth-view'), 'back to Yamhill');
console.log('PASS: place picker search, results, map clicks, Earth tab');
