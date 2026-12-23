// The controller with simulated pads: which pads count, buttons and their actions, menus, changing buttons, damaged
// saved data, rumble.   node tools/gamepad_test.mjs
import assert from 'node:assert/strict';
import { PAD_ACTIONS, createPad, padDown, padValue, padButton, padChanged, padTakenBy, setPadButton, resetPad, loadPad, setRumble, rumbleStrength, buttonName, nearest } from '../game/src/gamepad.js';
const memory = value => { const m = new Map(value === undefined ? [] : [['yr-pad-1', value]]); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)) }; };
const makePad = (extra = {}) => ({ index: 0, id: 'Xbox', connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
  hits: [], vibrationActuator: { playEffect(type, o) { this.owner.hits.push(o); return Promise.resolve(); } }, ...extra });
const set = (gp, i, value = 1) => { gp.buttons[i] = { pressed: value > .5, value }; };
let menu = null, acts = [], codes = [], pads = [];
const env = { menu: () => menu, act: a => acts.push(a), key: c => codes.push(c) }, nav = { getGamepads: () => pads };
const fresh = extra => { const gp = makePad(extra); gp.vibrationActuator.owner = gp; pads = [gp]; menu = null; acts = []; codes = []; return [gp, createPad(env, nav)]; };
loadPad(memory());

// only a standard pad, only once touched
{ const [gp, pad] = fresh({ mapping: '' }); pad.step(.016); set(gp, 0); assert.equal(pad.step(.016), null, 'not standard'); }
{ const [gp, pad] = fresh(); set(gp, 6); assert.equal(pad.step(.016), null, 'a trigger that rests pressed'); assert.equal(pad.step(.016), null); set(gp, 6, 0); assert.equal(pad.step(.016), gp, 'touched'); }
{ const [gp, pad] = fresh({ connected: false }); pad.step(.016); set(gp, 0); assert.equal(pad.step(.016), null); }
{ pads = [null, null]; const pad = createPad(env, nav); assert.equal(pad.step(.016), null); assert.equal(createPad(env, {}).step(.016), null); }
const live = extra => { const r = fresh(extra); r[1].step(.016); r[0].axes[0] = .5; r[1].step(.016); r[0].axes[0] = 0; r[1].step(.016); return r; };
// every press acts once, held ones are read as held
{ const [gp, pad] = live();
  for (const [id, a] of Object.entries(PAD_ACTIONS)) { if (a.button === null) continue; acts = []; set(gp, a.button); pad.step(.016); pad.step(.016); const held = ['throttle', 'brake', 'handbrake', 'lean', 'cannon', 'missile', 'flapsUp', 'flapsDown'].includes(id);
    assert.deepEqual(acts, held ? [] : [id]); assert(padDown(gp, id)); set(gp, a.button, 0); pad.step(.016); assert(!padDown(gp, id)); }
  set(gp, 7, .3); assert.equal(padValue(gp, 'throttle'), .3); assert.equal(padValue(null, 'throttle'), 0); }
// menus: one step per press, repeats while held, choose / back; what was pressed for the menu does nothing after it
{ const [gp, pad] = live(); set(gp, 15); pad.step(.016); assert.deepEqual(acts, ['vehicles']); menu = 'keys'; pad.step(.016); assert.deepEqual(codes, [], 'the press that opened it does not move in it');
  set(gp, 15, 0); pad.step(.016); set(gp, 15); pad.step(.016); assert.deepEqual(codes, ['ArrowRight']); for (let t = 0; t < 1; t += .016) pad.step(.016); assert(codes.length >= 5 && codes.length <= 7, `repeats: ${codes.length}`); set(gp, 15, 0); pad.step(.016);
  codes = []; gp.axes[1] = .9; pad.step(.016); assert.deepEqual(codes, ['ArrowDown']); gp.axes[1] = .3; pad.step(.016); codes = [];
  acts = []; set(gp, 2); pad.step(.016); assert.deepEqual(acts, [], 'reset does nothing in a menu'); set(gp, 2, 0); pad.step(.016);
  set(gp, 0); pad.step(.016); assert.deepEqual(codes, ['Enter']); menu = null; pad.step(.016); assert(!padDown(gp, 'handbrake'), 'the choosing press does not brake'); set(gp, 0, 0); pad.step(.016); set(gp, 0); pad.step(.016); assert(padDown(gp, 'handbrake')); set(gp, 0, 0); pad.step(.016);
  menu = 'keys'; codes = []; set(gp, 1); pad.step(.016); assert.deepEqual(codes, ['Escape']); set(gp, 1, 0); pad.step(.016);
  menu = 'map'; acts = []; codes = []; set(gp, 12); pad.step(.016); set(gp, 12, 0); pad.step(.016); set(gp, 8); pad.step(.016); assert.deepEqual(acts, ['zoomIn', 'map']); set(gp, 7); pad.step(.016); assert.equal(padValue(gp, 'throttle'), 1, 'driving goes on under the map'); }
// moving to the nearest control
{ const box = (name, x, y, w = 40, h = 20) => ({ name, getBoundingClientRect: () => ({ left: x, top: y, right: x + w, bottom: y + h }) });
  const at = box('at', 100, 100).getBoundingClientRect(), items = [box('below', 100, 140), box('belowRight', 200, 125), box('right', 200, 100), box('left', 0, 102), box('above', 60, 60, 200)];
  for (const [code, name] of [['ArrowDown', 'below'], ['ArrowRight', 'right'], ['ArrowLeft', 'left'], ['ArrowUp', 'above']]) assert.equal(nearest(at, items, code).name, name); assert.equal(nearest(at, [], 'ArrowUp'), null); }
// changing buttons
{ const store = memory(), [gp, pad] = live(); loadPad(store);
  assert.deepEqual(padTakenBy('lights', 3), ['camera']); assert.deepEqual(padTakenBy('flares', 1), [], 'the wheelie button, only on the ground'); assert(!padChanged());
  setPadButton('camera', 2); assert.equal(padButton('reset'), null); set(gp, 2); pad.step(.016); assert.deepEqual(acts, ['camera']); set(gp, 2, 0); pad.step(.016);
  loadPad(store); assert.equal(padButton('camera'), 2, 'kept'); assert.equal(padButton('reset'), null); resetPad('reset'); assert.equal(padButton('reset'), 2); assert.equal(padButton('camera'), null);
  resetPad(); assert(!padChanged()); let asked = null; pad.ask(i => { asked = i; }); acts = []; set(gp, 3); pad.step(.016); assert.equal(asked, 3); assert.deepEqual(acts, [], 'a button being chosen does nothing else'); set(gp, 3, 0); pad.step(.016);
  assert(!setPadButton('camera', 40)); assert(!setPadButton('nothing', 1)); assert.equal(buttonName(9), 'Menu'); }
// A controller can open quick chat on a chosen button without triggering the old action.
{ const [gp,pad]=live(); resetPad(); setPadButton('quickChat',3); acts=[];
  set(gp,3); pad.step(.016); assert.deepEqual(acts,['quickChat']);
  set(gp,3,0); pad.step(.016); resetPad(); }
// a DualSense shows its own names
{ live({ id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c)' }); assert.equal(buttonName(0), '✕'); live(); assert.equal(buttonName(0), 'A'); }
// damaged saved data
for (const bad of ['', '{', '[]', '3', 'null', '{"buttons":7}', '{"buttons":{"camera":"x"}}', '{"buttons":{"camera":99}}', '{"buttons":{"camera":1.5,"zzz":3}}', '{"buttons":{"camera":2}}', '{"rumble":"loud"}', '{"buttons":{"__proto__":{"camera":1}}}']) {
  loadPad(memory(bad)); assert.equal(padButton('camera'), 3, bad); assert.equal(padButton('reset'), 2, bad); assert.equal(rumbleStrength(), .6, bad); }
loadPad(memory('{"rumble":9}')); assert.equal(rumbleStrength(), 1); loadPad({ getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); } }); assert(setPadButton('camera', 2)); loadPad(memory());
// rumble: crash, landing, gravel; strength; off
{ const [gp, pad] = live(), v = { hit: 0, landing: 0, vel: { x: 0, z: 0 }, grounded: true, surface: 3 }, run = (n = 1) => { for (let i = 0; i < n; i++) { pad.step(.05); pad.feel(v, gp); } };
  v.vel.x = 30; run(20); assert.equal(gp.hits.length, 0, 'asphalt is smooth'); v.hit = 25; run(); assert.equal(gp.hits.length, 1); const hard = gp.hits[0].strongMagnitude; assert.equal(hard, .6); v.hit = 0; run(8);
  v.landing = .8; run(); v.landing = .5; run(3); assert.equal(gp.hits.length, 2, 'one per landing'); v.landing = 0; run(6); v.surface = 4; run(20); const gravel = gp.hits.length - 2; assert(gravel >= 6 && gravel <= 20, `gravel ${gravel}`); assert(gp.hits.at(-1).weakMagnitude < .25);
  gp.hits.length = 0; setRumble(1); v.hit = 25; run(); assert.equal(gp.hits[0].strongMagnitude, 1); setRumble(0); gp.hits.length = 0; run(40); assert.equal(gp.hits.length, 0, '0 is off'); setRumble(.6);
  v.hit = 0; run(300); gp.hits.length = 0; v.hit = 25; run(20); assert.equal(gp.hits.length, 0, 'a pad lying unused stays still'); delete gp.vibrationActuator; gp.axes[0] = 1; run(5); }
console.log(`PASS: ${Object.keys(PAD_ACTIONS).length} controller actions; touched / standard pads only, menus, changing, damaged data, rumble`);
