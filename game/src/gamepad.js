// The controller: which button does what (changeable on the Controls page, saved as `yr-pad-1`), menus by d-pad or
// stick, and rumble. Only pads with the standard (Xbox-style) layout count, and only once they have been touched: other
// devices (joysticks, wheels, odd drivers) number their buttons differently or read "pressed" at rest. One like that used
// to force the jet's throttle down and hold the brakes every frame, so W seemed to do nothing.
// The sticks are fixed: left steers, right aims, pitches and rolls.
const P = (label, button, used = 'all') => ({ label, button, used });
// used: buttons may be shared between actions that never happen together (ground / air), as with the keys
export const PAD_ACTIONS = {
  throttle: P('Accelerate / more throttle', 7), brake: P('Brake / less throttle', 6),
  handbrake: P('Handbrake, wheel and air brakes', 0), lean: P('Bike wheelie / lean back', 1, 'ground'),
  reset: P('Back to a safe spot', 2), camera: P('Change camera', 3),
  cannon: P('Cannon', 4), missile: P('Missile / rocket', 5, 'air'), flares: P('Flares', null, 'air'),
  flapsUp: P('Flaps up a notch', 12, 'air'), flapsDown: P('Flaps down a notch', 13, 'air'),
  races: P('Race list', 14), vehicles: P('Vehicles', 15), map: P('Map', 8), menu: P('Menu', 9),
  glider: P('Open / fold glider', 10, 'ground'), upright: P('Flip upright', 11),
  quickChat: P('Quick chat', null),
  lights: P('Lights on / off', null), home: P('Return to your starting point', null), photo: P('Photo mode', null), replay: P('Replay', null), autoland: P('Autoland', null, 'air'),
};
const HELD = new Set(['throttle', 'brake', 'handbrake', 'lean', 'cannon', 'missile', 'flares', 'flapsUp', 'flapsDown']);   // read while held; the rest act on a press
const XBOX = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'View', 'Menu', 'Left stick press', 'Right stick press', 'D-pad ↑', 'D-pad ↓', 'D-pad ←', 'D-pad →'];
const PS = { 0: '✕', 1: '○', 2: '□', 3: '△', 4: 'L1', 5: 'R1', 6: 'L2', 7: 'R2', 8: 'Create', 9: 'Options' };
let sony = false;
export const buttonName = i => (i === null ? 'none' : (sony && PS[i]) || XBOX[i]);

const STORE = 'yr-pad-1', ids = Object.keys(PAD_ACTIONS);
const map = {};
let strength = .6, storage = null, onChange = new Set();
export const padButton = id => map[id];
export const padChanged = (id = null) => (id === null ? ids.some(i => padChanged(i)) : map[id] !== PAD_ACTIONS[id].button);
export const padTakenBy = (id, button) => ids.filter(o => o !== id && button !== null && map[o] === button && (PAD_ACTIONS[o].used === 'all' || PAD_ACTIONS[id].used === 'all' || PAD_ACTIONS[o].used === PAD_ACTIONS[id].used));
const valid = b => b === null || (Number.isInteger(b) && b >= 0 && b < XBOX.length);
export function setPadButton(id, button) {
  if (!PAD_ACTIONS[id] || !valid(button)) return false;
  for (const o of padTakenBy(id, button)) map[o] = null;
  map[id] = button; save(); return true;
}
export function resetPad(id = null) { if (id === null) for (const i of ids) map[i] = PAD_ACTIONS[i].button; else return setPadButton(id, PAD_ACTIONS[id].button); save(); }
export const rumbleStrength = () => strength;
export function setRumble(v) { if (Number.isFinite(v)) { strength = Math.max(0, Math.min(1, v)); save(); } }
export const onPad = fn => { onChange.add(fn); };
function save() {
  const own = Object.fromEntries(ids.filter(i => padChanged(i)).map(i => [i, map[i]]));
  try { storage?.setItem(STORE, JSON.stringify({ buttons: own, rumble: strength })); } catch {}
  for (const fn of onChange) fn();
}
export function loadPad(from) {
  storage = from; strength = .6; for (const i of ids) map[i] = PAD_ACTIONS[i].button;
  let saved = null; try { saved = JSON.parse(from?.getItem(STORE) || 'null'); } catch {}
  if (saved && typeof saved === 'object') {
    if (Number.isFinite(saved.rumble)) strength = Math.max(0, Math.min(1, saved.rumble));
    const own = saved.buttons && typeof saved.buttons === 'object' && !Array.isArray(saved.buttons) ? saved.buttons : {};
    for (const i of ids) if (Object.hasOwn(own, i) && valid(own[i])) map[i] = own[i];
    for (const i of ids) if (padChanged(i) && padTakenBy(i, map[i]).length) map[i] = PAD_ACTIONS[i].button;   // damaged: two actions on one button
    if (ids.some(i => map[i] !== null && padTakenBy(i, map[i]).length)) for (const i of ids) map[i] = PAD_ACTIONS[i].button;
  }
  for (const fn of onChange) fn();
}
try { loadPad(globalThis.localStorage); } catch { loadPad(null); }

// ---- reading it
const quiet = new Set();                 // buttons pressed for a menu: nothing in the game until they are let go
const pressed = (gp, i) => { const b = gp?.buttons[i]; return !!b && (b.pressed || b.value > .5); };
export const padValue = (gp, id) => { const i = map[id]; return i === null || quiet.has(i) ? 0 : gp?.buttons[i]?.value || (gp?.buttons[i]?.pressed ? 1 : 0); };
export const padDown = (gp, id) => { const i = map[id]; return i !== null && !quiet.has(i) && pressed(gp, i); };

const LOOSE = new Set([0, 1, 2, 4]);   // grass, forest floor, trail, gravel
const STICK = .55, FIRST = .38, NEXT = .13, MENU_BUTTONS = [0, 1, 9, 12, 13, 14, 15];
const FOCUS = 'button, input, select, textarea, a[href], [tabindex="0"]';
// env.menu(): what has the screen: null (driving), 'keys' (a menu that takes arrows, Enter and Esc), 'map', or the open
// panel's element; env.act(action): a button's action; env.key(code): that key pressed for the menu
export function createPad(env, nav = globalThis.navigator) {
  const rest = new Map();                // gamepad index → resting snapshot, or 'live' once something moved
  const was = new Array(XBOX.length).fill(false);
  let asking = null, repeat = 0, dir = '', stale = '', wasMenu = false, usedAt = -Infinity, clock = 0;
  globalThis.addEventListener?.('gamepaddisconnected', e => { rest.delete(e.gamepad.index); was.fill(false); quiet.clear(); });
  function active() {
    for (const gp of nav.getGamepads?.() || []) {
      if (!gp || gp.connected === false || gp.mapping !== 'standard') continue;
      const r = rest.get(gp.index);
      if (r === 'live') return gp;
      const snap = gp.buttons.map(b => (b.value > 0.5 || b.pressed) ? 1 : 0).join('') + '|' + gp.axes.map(a => Math.round(a * 2)).join(',');
      if (r === undefined) rest.set(gp.index, snap);
      else if (snap !== r) { rest.set(gp.index, 'live'); sony = /sony|054c|dualsense|dualshock|wireless controller/i.test(gp.id || ''); for (const fn of onChange) fn(); return gp; }
    }
    return null;
  }
  function step(dt) {
    clock += dt;
    const gp = active();
    if (!gp) return null;
    const menu = env.menu();
    let moved = Math.abs(gp.axes[0]) > .2 || Math.abs(gp.axes[1]) > .2 || Math.abs(gp.axes[2]) > .2 || Math.abs(gp.axes[3]) > .2;
    for (let i = 0; i < was.length; i++) {
      const now = pressed(gp, i), fresh = now && !was[i]; was[i] = now; moved ||= now;
      if (!now) quiet.delete(i);
      else if ((menu || wasMenu) && (menu !== 'map' && !HELD.has(actionOf(i)) || MENU_BUTTONS.includes(i))) quiet.add(i);
      if (!fresh) continue;
      if (asking) { quiet.add(i); const f = asking; asking = null; f(i); continue; }
      if (menu) { if (i === 0) press(menu); else if (i === 1 || i === 9) env.key('Escape'); else if (menu === 'map' && i === map.map) env.act('map'); }
      else for (const id of ids) if (map[id] === i && !HELD.has(id) && !quiet.has(i)) env.act(id);
    }
    if (moved) usedAt = clock;
    if (menu && !asking) steer(menu, gp, dt); else dir = '';
    wasMenu = !!menu;
    return gp;
  }
  const actionOf = i => ids.find(id => map[id] === i);
  // d-pad or left stick in a menu: one step, then repeating while held
  function steer(menu, gp, dt) {
    const x = gp.axes[0], y = gp.axes[1];
    const now = pressed(gp, 12) ? 'ArrowUp' : pressed(gp, 13) ? 'ArrowDown' : pressed(gp, 14) ? 'ArrowLeft' : pressed(gp, 15) ? 'ArrowRight'
      : menu === 'map' || Math.max(Math.abs(x), Math.abs(y)) < STICK ? '' : Math.abs(x) > Math.abs(y) ? (x < 0 ? 'ArrowLeft' : 'ArrowRight') : y < 0 ? 'ArrowUp' : 'ArrowDown';
    if (!wasMenu) stale = now;             // the press that opened this menu does not also move in it
    if (now !== stale) stale = ''; else if (now) return;
    if (now !== dir) { dir = now; repeat = FIRST; } else if (!now || (repeat -= dt) > 0) return; else repeat = NEXT;
    if (!now) return;
    if (menu === 'keys') env.key(now);
    else if (menu === 'map') { if (now === 'ArrowUp') env.act('zoomIn'); if (now === 'ArrowDown') env.act('zoomOut'); }
    else move(menu, now);
  }
  function press(menu) {
    if (menu === 'keys') { env.key('Enter'); return; }
    if (menu === 'map') return;
    const el = document.activeElement;
    if (menu.contains(el) && el !== menu) el.click(); else move(menu, 'ArrowDown');
  }
  function move(root, code) {
    document.body.classList.add('pad-menu');
    const el = document.activeElement, step = code === 'ArrowUp' || code === 'ArrowLeft' ? -1 : 1, across = code === 'ArrowLeft' || code === 'ArrowRight';
    if (across && el?.matches?.('input[type="range"]') && root.contains(el)) {
      const size = (el.max - el.min) / 20, unit = +el.step || 1; el.value = +el.value + step * Math.max(unit, Math.round(size / unit) * unit);
      for (const type of ['input', 'change']) el.dispatchEvent(new Event(type, { bubbles: true })); return;
    }
    if (across && el?.matches?.('select') && root.contains(el)) {
      const next = el.selectedIndex + step; if (next < 0 || next >= el.options.length) return;
      el.selectedIndex = next; el.dispatchEvent(new Event('change', { bubbles: true })); return;
    }
    const all = [...root.querySelectorAll(FOCUS)].filter(e => !e.disabled && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden');
    const next = root.contains(el) && el !== root ? nearest(el.getBoundingClientRect(), all.filter(e => e !== el), code) : all[0];
    if (next) { next.focus({ preventScroll: true }); next.scrollIntoView({ block: 'nearest' }); }
  }
  let buzzed = -1, gravelAt = 0, landing = 0;
  function buzz(gp, ms, strong, weak) {
    try { gp.vibrationActuator?.playEffect?.('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong * strength), weakMagnitude: Math.min(1, weak * strength) })?.catch?.(() => {}); } catch {}
  }
  return {
    active, step, get using() { return clock - usedAt < .1; }, live: index => rest.get(index) === 'live',
    ask(fn) { asking = fn; },            // the next button pressed goes to fn (the Controls page); null: no longer
    // crash, landing, loose ground. Only for a pad in use in the last 10 seconds
    feel(v, gp) {
      const land = v.landing || 0, touched = land > landing + .05; landing = land;
      if (!gp || strength <= 0 || clock - usedAt > 10) return;
      if (v.hit > 3 && clock > buzzed) { const k = Math.min(1, v.hit / 25); buzz(gp, 160 + 240 * k, .35 + .65 * k, .5); buzzed = clock + .25; return; }
      if (touched) { buzz(gp, 120 + 160 * land, .25 + .75 * land, .3); buzzed = clock + .15; return; }
      const speed = Math.hypot(v.vel.x, v.vel.z);
      if (v.grounded && LOOSE.has(v.surface) && speed > 4 && clock > buzzed && clock > gravelAt) { gravelAt = clock + .1; buzz(gp, 130, .04, Math.min(.35, .1 + speed * .006)); }
    },
    test() { const gp = active(); if (gp) buzz(gp, 250, .8, .5); },
  };
}
// the closest thing in that direction, sideways distance counting more
export function nearest(from, items, code) {
  const mid = r => [(r.left + r.right) / 2, (r.top + r.bottom) / 2], [fx, fy] = mid(from);
  let best = null, least = Infinity;
  for (const item of items) {
    const r = item.getBoundingClientRect(), [x, y] = mid(r), up = code === 'ArrowUp' || code === 'ArrowDown';
    const ahead = up ? (code === 'ArrowUp' ? fy - y : y - fy) : (code === 'ArrowLeft' ? fx - x : x - fx);
    const overlap = up ? Math.max(0, Math.max(r.left - from.right, from.left - r.right)) : Math.max(0, Math.max(r.top - from.bottom, from.top - r.bottom));
    if (ahead < 3) continue;
    const far = ahead + overlap * (up ? 3 : 12) + (up ? Math.abs(x - fx) * .05 : 0);
    if (far < least) { least = far; best = item; }
  }
  return best;
}
