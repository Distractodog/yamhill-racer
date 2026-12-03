import assert from 'node:assert/strict';
import fs from 'node:fs';
const ROOT = new URL('..', import.meta.url).pathname;
const meta = JSON.parse(fs.readFileSync(ROOT + 'game/assets/minimap.json', 'utf8'));
const world = JSON.parse(fs.readFileSync(ROOT + 'game/assets/world.json', 'utf8'));
let clock = 1000;
Object.defineProperty(globalThis, 'performance', { value: { now: () => clock }, configurable: true });
globalThis.devicePixelRatio = 2;
const CSS_W = 1200, CSS_H = 700;
const canvases = [], elements = [], labels = [], calls = [];
let unlocked = false;
const fakeCtx = canvas => new Proxy({ canvas }, { get(t, k) { if (k in t) return t[k]; if (k === 'fillText') return (name, x, y) => labels.push({ name, x, y }); if (k === 'measureText') return () => ({ width: 10 }); return (...args) => calls.push({ canvas, op: k, args, color: t.strokeStyle }); }, set(t, k, v) { t[k] = v; return true; } });
function el(tag = 'div') {
  const kids = new Map(), listeners = {}, children = [];
  const e = { tag, style: {}, dataset: {}, hidden: false, disabled: false, textContent: '', innerHTML: '', width: 300, height: 150,
    classList: { set: new Set(), toggle(c, v) { (v ?? !this.set.has(c)) ? this.set.add(c) : this.set.delete(c); }, add(c) { this.set.add(c); }, remove(c) { this.set.delete(c); } },
    children, attrs: {}, listeners, addEventListener(t, f) { (listeners[t] ||= []).push(f); }, dispatch(t, ev) { for (const f of listeners[t] || []) f(ev); },
    insertAdjacentHTML() {}, append(...nodes) { children.push(...nodes); for (const node of nodes) node.parent = e; }, setAttribute(k, v) { e.attrs[k] = v; }, setPointerCapture() {}, remove() { this.parent.children.splice(this.parent.children.indexOf(this), 1); },
    querySelector(sel) { if (!kids.has(sel)) kids.set(sel, el(sel === 'canvas' ? 'canvas' : 'div')); return kids.get(sel); },
    querySelectorAll(sel) { return children.filter(c => c.tag === sel); },
    getBoundingClientRect: () => ({ left: 0, top: 0, width: CSS_W, height: CSS_H }),
    get clientWidth() { return CSS_W; }, get clientHeight() { return CSS_H; } };
  if (tag === 'canvas') { const c = fakeCtx(e); e.getContext = () => c; canvases.push(e); }
  elements.push(e); return e;
}
globalThis.document = { createElement: el, head: el(), body: el() };
globalThis.addEventListener = () => {};
globalThis.localStorage = { getItem: key => key === 'yr-space' && unlocked ? '1' : null, setItem() {} };
URL.createObjectURL = () => 'blob:x';
globalThis.Image = class { constructor() { this.width = meta.size[0]; this.height = meta.size[1]; this.naturalWidth = this.width; this.naturalHeight = this.height; } decode() { return Promise.resolve(); } };
globalThis.fetch = async url => ({ ok: true, json: async () => url.endsWith('minimap.json') ? meta : world, blob: async () => ({}), arrayBuffer: async () => new ArrayBuffer(0) });
const { createMinimap } = await import(ROOT + 'game/src/minimap.js');
const { createSpaceMap } = await import('../game/src/space/spacemap.js');
const { BODIES, bodyPositions } = await import('../game/src/space/solarsystem.js');
const m = await createMinimap('./assets/');
const full = elements.find(e => e.id === 'fullmap');
m.toggle(true);
assert.deepEqual(full.children.find(e => e.className === 'fm-tabs').children.map(e => e.textContent), ['Yamhill', 'Earth'], 'locked: Earth tab only');
m.pickSpawn(() => {});
assert.deepEqual(full.children.find(e => e.className === 'fm-tabs')?.children.map(e => e.textContent), ['Yamhill', 'Earth'], 'locked spawn: Yamhill + Earth tabs');
m.pickSpawn(null);
assert.deepEqual(full.children.find(e => e.className === 'fm-tabs').children.map(e => e.textContent), ['Yamhill', 'Earth']);
const corner = elements.find(e => e.id === 'minimap'), groundCanvas = corner.querySelector('canvas');
m.toggle(false); m.setSpaceAway(true); m.update(0, 0, 0, 0, .016);
assert(!corner.children.some(e => e.className === 'corner-space'), 'locked away creates no space corner');
assert(calls.some(c => c.canvas === groundCanvas && c.op === 'drawImage'), 'locked corner keeps Yamhill');
m.setSpaceAway(false);
unlocked = true; m.toggle(false); m.toggle(true);
let tabs = full.children.find(e => e.className === 'fm-tabs');
assert.deepEqual(tabs.children.map(e => e.textContent), ['Yamhill', 'Earth', 'Solar system']);
assert.equal(tabs.children[0].attrs['aria-selected'], 'true');
m.setSpaceAway(true); m.toggle(false); m.toggle(true);
assert(full.classList.set.has('space-view'), 'away: open solar system by default');
m.toggle(false);
const cornerCanvas = corner.children.find(e => e.className === 'corner-space');
const positions = bodyPositions(Date.now());
m.setSpaceState({ shipPos: positions.get('earth'), targetId: 'mars' });
calls.length = 0; labels.length = 0;
m.update(0, 0, 0, 0, .016);
assert(!cornerCanvas.hidden, 'away corner space canvas visible');
assert(calls.some(c => c.canvas === cornerCanvas && c.op === 'arc' && c.args[2] === 4), 'bright ship dot drawn');
assert(calls.some(c => c.canvas === cornerCanvas && c.op === 'stroke' && c.color === '#ff8be9'), 'ship to target line drawn');
assert(calls.some(c => c.canvas === cornerCanvas && c.op === 'strokeRect'), 'near Earth shows local inset');
assert(!calls.some(c => c.canvas === groundCanvas && c.op === 'drawImage'), 'away skips Yamhill drawing');
const count = calls.length; m.update(0, 0, 0, 0, .016);
assert.equal(calls.length, count, 'corner redraw throttled');
const far = positions.get('neptune').clone().multiplyScalar(2);
clock += 250; calls.length = 0; m.setSpaceState({ shipPos: far, targetId: 'mars' }); m.update(0, 0, 0, 0, .25);
assert(!calls.some(c => c.canvas === cornerCanvas && c.op === 'strokeRect'), 'far from bodies returns to system only');
m.setSpaceAway(false); calls.length = 0; m.update(0, 0, 0, 0, .016);
assert(cornerCanvas.hidden, 'home hides space canvas');
assert(calls.some(c => c.canvas === groundCanvas && c.op === 'drawImage'), 'home resumes Yamhill');
m.setSpaceAway(true); corner.dispatch('click', {});
assert(full.classList.set.has('space-view'), 'corner click opens solar system');
let target = null; m.onSpaceTarget(id => { target = id; });
const panel = full.children.find(e => e.className === 'fm-space');
const canvas = panel.children[0];
const ev = (x, y, extra = {}) => ({ clientX: x, clientY: y, button: 0, pointerId: 1, preventDefault() {}, ...extra });
const at = b => {
  const label = labels.findLast(l => l.name === b.name);
  assert(label, b.name + ' label drawn');
  const r = b.id === 'sun' ? 10 : b.kind === 'gas' ? 7 : ['ceres', 'vesta'].includes(b.id) ? 3 : 5;
  return [label.x - r - 7, label.y + 10];
};
const neptune = BODIES.find(b => b.id === 'neptune');
const [nx, ny] = at(neptune);
canvas.dispatch('pointerdown', ev(nx, ny)); canvas.dispatch('pointerup', ev(nx, ny));
assert.equal(target, 'neptune', 'body click invokes navigation hook');
assert.equal(m.pin, null, 'space pick never drops a ground pin');
tabs.children[0].dispatch('click', {});
assert(!full.classList.set.has('space-view'), 'Yamhill tab returns to ground map');
tabs.children[1].dispatch('click', {});
assert(full.classList.set.has('space-view'));
let spaceStart = null;
m.pickSpawn(() => { throw new Error('space click used ground picker'); }, undefined, id => { spaceStart = id; });
tabs = full.children.find(e => e.className === 'fm-tabs');
assert(!tabs.hidden, 'unlocked spawn: tabs visible');
assert.deepEqual(tabs.children.map(e => e.textContent), ['Yamhill', 'Earth', 'Solar system']);
assert(!full.classList.set.has('space-view'), 'spawn begins on Yamhill');
tabs.children[2].dispatch('click', {});
assert.equal(full.querySelector('.fm-hint').textContent, 'Click a planet or moon to start in space');
const [mx, my] = at(BODIES.find(b => b.id === 'mars'));
canvas.dispatch('pointerdown', ev(mx, my)); canvas.dispatch('pointerup', ev(mx, my));
assert.equal(spaceStart, 'mars', 'spawn body click uses space-start hook');
assert.equal(target, 'neptune', 'spawn click does not use navigation-only hook');
tabs.children[0].dispatch('click', {});
assert.match(full.querySelector('.fm-hint').textContent, /Where do you want to start/);
m.pickSpawn(null);
unlocked = false; m.toggle(false); m.toggle(true);
assert.deepEqual(full.children.find(e => e.className === 'fm-tabs').children.map(e => e.textContent), ['Yamhill', 'Earth'], 'recheck storage on open');
assert(!full.classList.set.has('space-view'));

labels.length = 0;
const container = el();
const map = createSpaceMap({ container }); map.draw({});
for (const body of BODIES.filter(b => b.parent === 'sun' || b.id === 'sun')) {
  const [x, y] = at(body);
  assert(x > 0 && x < CSS_W && y > 0 && y < CSS_H, body.name + ' fits default canvas');
  assert.equal(map.pick(x, y), body.id, body.name + ' hit test');
}
assert.equal(map.pick(-100, -100), null);
const sc = container.children[0];
const [jx, jy] = at(BODIES.find(b => b.id === 'jupiter'));
sc.dispatch('wheel', ev(jx, jy, { deltaY: -600 }));
assert.equal(map.pick(jx, jy), 'jupiter', 'zoom anchored to cursor');
sc.dispatch('pointerdown', ev(jx, jy));
sc.dispatch('pointermove', ev(jx + 60, jy + 30));
sc.dispatch('pointerup', ev(jx + 60, jy + 30));
assert.equal(map.pick(jx + 60, jy + 30), 'jupiter', 'drag follows CSS pixels');
sc.dispatch('pointerdown', ev(jx + 60, jy + 30)); sc.dispatch('pointercancel', ev(jx + 60, jy + 30));
map.reset();
const before = labels.length;
map.draw(); assert.equal(labels.length, before, 'unchanged state reuses drawing');
const state = { shipPos: { x: 1, y: 2, z: 3 }, targetId: 'mars' };
map.draw(state); const after = labels.length;
state.shipPos.x = 4; map.draw(state);
assert(labels.length > after, 'mutable ship position redraws');
console.log('PASS: locked secrecy, unlock tabs, away default, target hook, all planets fit/pick, anchored zoom, cached and mutable state');
