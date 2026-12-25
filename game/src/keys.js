// Every key the player can use, in one place: action id → default physical key (e.code), label, group.
// The game reads keys only through isKey (a press) and keyDown (held); help and the prompts read their names from here
// too (actionKeys, fillKeys, promptText), so a key changed on the Controls page changes everywhere at once.
// Pure: no DOM at load time. Saved in this browser under `yr-keys-1` (only what differs from the defaults).
//   alt: a second key that does the same · mod: held together with it ('Shift', 'Ctrl/⌘') · fixed: cannot be changed
//   as: always the same key as that action · used: where it is read, G car/bike, T tank, F flying, B building, P photo mode; two
//   actions may share a key only when they are never read together
//   letter: the key *labelled* so counts too (AZERTY, Dvorak): 'hold' while held, 'press' on a press, 'only' = only the label
const K = (group, label, key, extra) => ({ group, label, key, ...extra });
export const ACTIONS = {
  // car and bike
  throttle: K('driving', 'Accelerate', 'KeyW', { alt: 'ArrowUp', used: 'GT', letter: 'hold' }),
  brake: K('driving', 'Brake / reverse', 'KeyS', { alt: 'ArrowDown', used: 'GT', letter: 'hold' }),
  steerLeft: K('driving', 'Steer left', 'KeyA', { alt: 'ArrowLeft', used: 'GT', letter: 'hold' }),
  steerRight: K('driving', 'Steer right', 'KeyD', { alt: 'ArrowRight', used: 'GT', letter: 'hold' }),
  handbrake: K('driving', 'Handbrake', 'Space', { used: 'GT' }),
  lean: K('driving', 'Bike wheelie / lean back', 'ShiftLeft', { alt: 'ShiftRight', used: 'G' }),
  glider: K('driving', 'Open / fold glider', 'KeyG'),
  turretLeft: K('driving', 'Tank turret left', 'ArrowLeft', { used: 'T' }),
  turretRight: K('driving', 'Tank turret right', 'ArrowRight', { used: 'T' }),
  gunUp: K('driving', 'Tank gun up', 'ArrowUp', { used: 'T' }),
  gunDown: K('driving', 'Tank gun down', 'ArrowDown', { used: 'T' }),
  // any vehicle
  vehicles: K('driving', 'Vehicles', 'KeyV'),
  reset: K('driving', 'Back to a safe spot', 'KeyR'),
  upright: K('driving', 'Flip upright', 'KeyF'),
  home: K('driving', 'Return to your starting point', 'KeyH'),
  camera: K('driving', 'Change camera', 'KeyC'),
  lights: K('driving', 'Lights on / off', 'KeyL', { letter: 'press' }),
  radio: K('driving', 'Radio station / off', 'Period'),
  units: K('driving', 'km/h or mph', 'KeyU'),
  settings: K('driving', 'Settings', 'KeyT'),
  close: K('driving', 'Close a menu or the map', 'Escape', { fixed: true }),
  map: K('driving', 'Open / close the map', 'KeyM'),
  zoomIn: K('driving', 'Zoom the map in', 'Equal', { alt: 'NumpadAdd' }),
  zoomOut: K('driving', 'Zoom the map out', 'Minus', { alt: 'NumpadSubtract' }),
  zoomFit: K('driving', 'Whole map', 'Digit0', { alt: 'Numpad0' }),
  removePin: K('driving', 'Remove the map pin', 'KeyP'),
  search: K('driving', 'Find a place on the map', 'Slash'),
  // planes and the helicopter
  powerUp: K('flying', 'More throttle / climb', 'KeyW', { letter: 'hold' }),
  powerDown: K('flying', 'Less throttle / descend', 'KeyS', { letter: 'hold' }),
  noseDown: K('flying', 'Nose down', 'ArrowUp'),
  noseUp: K('flying', 'Nose up', 'ArrowDown'),
  rollLeft: K('flying', 'Roll left', 'ArrowLeft'),
  rollRight: K('flying', 'Roll right', 'ArrowRight'),
  rudderLeft: K('flying', 'Rudder left', 'KeyA', { letter: 'hold' }),
  rudderRight: K('flying', 'Rudder right', 'KeyD', { letter: 'hold' }),
  airBrake: K('flying', 'Wheel and air brakes', 'Space'),
  flapsDown: K('flying', 'Flaps down a notch', 'KeyZ', { letter: 'only' }),
  flapsUp: K('flying', 'Flaps up a notch', 'KeyZ', { mod: 'Shift', as: 'flapsDown' }),
  autoland: K('flying', 'Autoland', 'KeyK', { used: 'GTF' }),
  cannon: K('flying', 'Cannon', 'KeyE', { used: 'TF' }),
  missile: K('flying', 'Missile / rocket', 'KeyQ'),
  flares: K('flying', 'Flares', 'KeyX'),
  // races
  races: K('races', 'Open / close the race list', 'KeyJ'),
  raceStart: K('races', 'Start the chosen race', 'Enter', { alt: 'NumpadEnter', fixed: true }),
  raceRestart: K('races', 'Restart the race', 'Backspace'),
  raceCheckpoint: K('races', 'Back to the last checkpoint', 'KeyR', { as: 'reset' }),
  raceLeave: K('races', 'Leave the race', 'Escape', { fixed: true }),
  raceRetry: K('races', 'Race again after finishing', 'Enter'),
  raceNext: K('races', 'Next race after finishing', 'KeyN'),
  // multiplayer
  quickChat: K('multiplayer', 'Quick chat', 'Semicolon'),
  chat: K('multiplayer', 'Write a message', 'Enter', { alt: 'NumpadEnter' }),
  chatSend: K('multiplayer', 'Send the message', 'Enter', { alt: 'NumpadEnter', fixed: true }),
  chatClose: K('multiplayer', 'Close the message box', 'Escape', { fixed: true }),
  // camera and photos
  photo: K('view', 'Photo mode', 'KeyO'),
  replay: K('view', 'Replay of the last 20 seconds', 'KeyI'),
  photoTake: K('view', 'Save the photo', 'Enter', { used: 'P' }),
  flyUp: K('view', 'Photo camera up', 'KeyE', { used: 'P' }),
  flyDown: K('view', 'Photo camera down', 'KeyQ', { used: 'P' }),
  // building
  build: K('building', 'Build / drive', 'KeyB', { used: 'GTFB' }),
  flyForward: K('building', 'Fly forward', 'KeyW', { used: 'BP' }),
  flyLeft: K('building', 'Fly left', 'KeyA', { used: 'BP' }),
  flyBack: K('building', 'Fly back', 'KeyS', { used: 'BP' }),
  flyRight: K('building', 'Fly right', 'KeyD', { used: 'BP' }),
  flyFast: K('building', 'Fly faster', 'ShiftLeft', { alt: 'ShiftRight', used: 'BP' }),
  turnLeft: K('building', 'Turn the piece left', 'KeyQ'),
  turnRight: K('building', 'Turn the piece right', 'KeyE'),
  turnLeftFine: K('building', 'Turn left in small steps', 'KeyQ', { mod: 'Shift', as: 'turnLeft' }),
  turnRightFine: K('building', 'Turn right in small steps', 'KeyE', { mod: 'Shift', as: 'turnRight' }),
  raise: K('building', 'Raise the piece', 'KeyR'),
  lower: K('building', 'Lower the piece', 'KeyF'),
  smaller: K('building', 'Smaller', 'BracketLeft'),
  bigger: K('building', 'Bigger', 'BracketRight'),
  snap: K('building', 'Snap on / off', 'KeyG'),
  remove: K('building', 'Delete the piece', 'Delete', { alt: 'Backspace' }),
  duplicate: K('building', 'Duplicate', 'KeyD', { mod: 'Ctrl/⌘', fixed: true }),
  undo: K('building', 'Undo', 'KeyZ', { mod: 'Ctrl/⌘', fixed: true }),
  redo: K('building', 'Redo', 'KeyY', { mod: 'Ctrl/⌘', fixed: true }),
  cancelPiece: K('building', 'Stop placing', 'Escape', { fixed: true }),
};


const NAMES = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc', Equal: '+', Minus: '−',
  BracketLeft: '[', BracketRight: ']', ShiftLeft: 'Shift', ShiftRight: 'Shift', NumpadEnter: 'Num Enter', NumpadAdd: 'Num +',
  NumpadSubtract: 'Num −', NumpadMultiply: 'Num ×', NumpadDivide: 'Num ÷', NumpadDecimal: 'Num .', PageUp: 'Page Up', PageDown: 'Page Down',
  Semicolon: ';', Quote: "'", Backquote: '`', Backslash: '\\', Comma: ',', Period: '.', Slash: '/' };
export const keyName = code => NAMES[code] || code.replace(/^(Key|Digit)/, '').replace(/^Numpad(?=\d)/, 'Num ');

// ---- the keys in use: the defaults, with the player's own changes over them
const STORE = 'yr-keys-1';
// Not offered: Esc and Tab (menus), F keys, Ctrl, Alt and ⌘ (the browser's own shortcuts)
const ASSIGNABLE = /^(Key[A-Z]|Digit\d|Numpad(\d|Enter|Add|Subtract|Multiply|Divide|Decimal)|Arrow(Up|Down|Left|Right)|Space|Enter|Backspace|Delete|Insert|Home|End|PageUp|PageDown|Shift(Left|Right)|Minus|Equal|Bracket(Left|Right)|Semicolon|Quote|Backquote|Backslash|Comma|Period|Slash|Intl(Backslash|Ro|Yen))$/;
export const assignable = code => typeof code === 'string' && ASSIGNABLE.test(code);
const target = id => ACTIONS[id]?.as || id;
export const changeable = id => !!ACTIONS[id] && !ACTIONS[id].fixed && !ACTIONS[id].as;
const defaults = id => [ACTIONS[id].key, ACTIONS[id].alt || null];
const TURRET = ['turretLeft', 'turretRight', 'gunUp', 'gunDown'];
const mine = new Map();        // action → [[code, name] or null, the same for the second key], where it differs from the default
const live = new Map();        // action → { codes, letters, tank }: what the game reads
const own = new Set();         // keys the player chose: they are that key only, never also "the key labelled …"
const turret = new Set();
const listeners = new Set();
function rebuild() {
  own.clear(); turret.clear();
  for (const id in ACTIONS) {
    const first = defaults(target(id)), codes = slots(id).map(s => s?.[0] || null);
    for (const c of codes) if (c && !first.includes(c)) own.add(c);
    live.set(id, { codes: codes.filter(Boolean), letters: codes.filter(c => c && first.includes(c) && c.startsWith('Key')) });
  }
  for (const id of TURRET) for (const c of live.get(id).codes) turret.add(c);
  // In the tank the turret's keys (the arrows) do not also drive, unless driving has no other key
  for (const b of live.values()) { b.tank = b.codes.filter(c => !turret.has(c)); if (!b.tank.length) b.tank = b.codes; }
}
// both keys of an action: [code, name] or null
export function slots(id) {
  id = target(id);
  return mine.get(id) || defaults(id).map(code => code && [code, keyName(code)]);
}

// a key press is this action's; the controller sends presses with the action itself (e.action)
export function isKey(e, id) {
  if (e.action) return e.action === target(id);
  const { codes, letters } = live.get(id), kind = ACTIONS[target(id)].letter;
  if (kind === 'only') {
    if (own.has(e.code)) return codes.includes(e.code);
    return letters.includes(printed(e)) && !live.get('powerUp').codes.includes(e.code);   // Z on AZERTY is the W key: throttle
  }
  return codes.includes(e.code) || (kind === 'press' && !own.has(e.code) && letters.includes(printed(e)));
}
export const ownKey = code => own.has(code);
const printed = e => (/^[a-z]$/i.test(e.key || '') ? 'Key' + e.key.toUpperCase() : '');
// Keys that move through or press something in a menu stay the menu's while one is open
const MENU = /^(Arrow.*|Enter|NumpadEnter|Space|Tab|Escape|Digit\d|Numpad\d)$/;
export const shortcut = (e, ids) => !MENU.test(e.code) && ids.split(' ').some(id => isKey(e, id));
// Actions held on the touch screen (touch.js), read like held keys.
export const touchHeld = new Set();
// While the touch controls are on, help and prompts name those instead of keys: { action: 'Gas' }, null = keys. An action
// without a name there has no touch button, and its row in Help is left out.
let touchNames = null;
export const onTouch = () => touchNames !== null;
export function setTouchNames(names) { touchNames = names; for (const fn of listeners) fn(); }
export const tapText = text => (touchNames && text ? text.replace(/Click/g, 'Tap').replace(/click/g, 'tap').replace(/scroll( or \+ −)? to zoom/g, 'pinch to zoom') : text);
// held: keys = physical keys down; labels = Map of physical key → the letter it prints here ('KeyW'); tank:
// driving the tank
export function keyDown(id, keys, labels = null, tank = false) {
  if (touchHeld.has(id)) return true;
  const { codes, letters, tank: tankCodes } = live.get(id);
  for (const c of tank ? tankCodes : codes) if (keys.has(c)) return true;
  if (labels?.size && letters.length && ACTIONS[id].letter === 'hold')
    for (const [code, letter] of labels) if (letters.includes(letter) && !own.has(code)) return true;
  return false;
}

// ---- changing them
const usedIn = id => ACTIONS[id].used || (id === 'photo' || id === 'replay' ? 'GTFP' : null) || { flying: 'F', building: 'B' }[ACTIONS[id].group] || 'GTF';
// the turret may take one of a driving key's two (rebuild); after a race Enter is the finish screen's, not the chat's
const APART = [['chat', 'raceRetry'], ['chat', 'raceNext']];
function together(a, b) {
  if (a === b || (TURRET.includes(a) && usedIn(b) === 'GT') || (TURRET.includes(b) && usedIn(a) === 'GT') || APART.some(p => p.includes(a) && p.includes(b))) return false;
  return [...usedIn(a)].some(c => usedIn(b).includes(c));
}
const codesOf = (id, map) => (map.get(id)?.map(s => s?.[0]) || defaults(id)).filter(Boolean);
// Two actions that would both answer one key: [action, other action, code]
function clashesIn(map) {
  const ids = Object.keys(ACTIONS).filter(changeable), out = [];
  ids.forEach((a, i) => { for (const b of ids.slice(i + 1)) if (together(a, b)) {
    const other = codesOf(b, map), code = codesOf(a, map).find(c => other.includes(c));
    if (code) out.push([a, b, code]);
  } });
  return out;
}
export const clashes = () => clashesIn(mine);
const slotFor = (id, slot, value) => slots(id).map((s, i) => (i === slot ? value : s?.[0] === value?.[0] ? null : s));
// the actions that already use this key where `id` would (the Controls page asks before taking it)
export function takenBy(id, slot, code) {
  const map = new Map(mine).set(id, slotFor(id, slot, [code, '']));
  return clashesIn(map).filter(c => c.includes(id)).map(([a, b]) => (a === id ? b : a));
}
// Give an action a key (code null: none). Whoever had it there loses it, so no two actions ever answer one key.
export function setKey(id, slot, code, name = '') {
  if (!changeable(id) || ![0, 1].includes(slot) || (code !== null && !assignable(code))) return false;
  if (code) for (const other of takenBy(id, slot, code)) store(other, slots(other).map(s => (s?.[0] === code ? null : s)));
  store(id, slotFor(id, slot, code && [code, cleanName(code, name)]));
  save(); changed(); return true;
}
// a letter or sign is called what it prints on this keyboard; other keys by their own name
const cleanName = (code, name) => (/^(Key|Digit|Minus|Equal|Bracket|Semicolon|Quote|Back(quote|slash)|Comma|Period|Slash|Intl)/.test(code) && typeof name === 'string' && [...name].length === 1 && name.trim()
  ? name.toUpperCase() : keyName(code));
function store(id, value) {
  const first = defaults(id);
  if (value.every((s, i) => (s?.[0] || null) === first[i])) mine.delete(id); else mine.set(id, value);
}
export function resetKeys(id = null) {
  if (id === null) mine.clear();
  else {
    mine.delete(id);
    // its own keys back: whoever took them since loses them
    for (const [a, b, code] of clashesIn(mine)) { const other = a === id ? b : b === id ? a : null; if (other) store(other, slots(other).map(s => (s?.[0] === code ? null : s))); }
  }
  save(); changed();
}
export const isChanged = (id = null) => (id === null ? mine.size > 0 : mine.has(id));
export const onKeys = fn => { listeners.add(fn); return () => listeners.delete(fn); };
function changed() { rebuild(); for (const fn of listeners) fn(); }
let storage = null; try { storage = globalThis.localStorage; } catch {}
function save() { try { if (mine.size) storage?.setItem(STORE, JSON.stringify(Object.fromEntries(mine))); else storage?.removeItem(STORE); } catch {} }
// Damaged or old saved data: every part that makes sense is kept, the rest stays at the default.
export function loadKeys(from = storage) {
  storage = from; mine.clear();
  let saved = null; try { saved = JSON.parse(from?.getItem(STORE) || 'null'); } catch {}
  if (saved && typeof saved === 'object' && !Array.isArray(saved)) for (const id of Object.keys(ACTIONS)) {
    const v = Object.hasOwn(saved, id) ? saved[id] : null;
    if (!changeable(id) || !Array.isArray(v) || v.length !== 2 || !v.every(s => s === null || (Array.isArray(s) && assignable(s[0]))) || (v[0] && v[0][0] === v[1]?.[0])) continue;
    store(id, v.map(s => s && [s[0], cleanName(s[0], s[1])]));
  }
  for (let left; (left = clashesIn(mine)).length;) { const id = left[0].find(a => mine.has(a)); if (!id) break; mine.delete(id); }
  changed();
}
loadKeys();

// The keys of one or more actions as text: 'throttle' → "W / ↑" · 'steerLeft steerRight' → "A D / ← →".
// A second key with the same name (right Shift, numpad Enter) isn't repeated. tank: the ones that also drive a tank.
export function actionKeys(ids, { tank = false } = {}) {
  if (touchNames) return [...new Set(ids.trim().split(/\s+/).map(id => touchNames[id]).filter(Boolean))].join(' / ');
  const list = ids.trim().split(/\s+/).map(id => {
    if (!ACTIONS[id]) throw new Error(`Unknown action: ${id}`);
    const has = slots(id).filter(s => s && (!tank || live.get(id).tank.includes(s[0]))), first = defaults(target(id));
    return { mod: ACTIONS[id].mod, key: has[0]?.[1] || 'no key', alt: has[1] && !(/^Numpad/.test(has[1][0]) && first.includes(has[1][0])) ? has[1][1] : has[1] ? '' : null };
  });
  const main = [...new Set(list.map(a => (a.mod ? a.mod + ' ' : '') + a.key))].join(' ');
  const alt = list.every(a => a.alt !== null) ? [...new Set(list.map(a => a.alt))].filter(Boolean).join(' ') : '';
  return alt && alt !== main ? `${main} / ${alt}` : main;
}

// '{throttle}/{brake} drive' → 'W/S drive': only each action's first key
const firstKey = id => touchNames ? touchNames[id] || '' : slots(id).find(Boolean)?.[1] || 'no key';
export const keyText = text => text.replace(/\{(\w+)\}/g, (_, id) => firstKey(id));

// <kbd data-key="throttle"></kbd> → its key names (data-tank: the ones that drive a tank)
export function fillKeys(root) {
  for (const el of root.querySelectorAll('[data-key]')) {
    el.textContent = actionKeys(el.dataset.key, { tank: 'tank' in el.dataset });
    const row = el.closest?.('dt'); if (row) row.hidden = row.nextElementSibling.hidden = !el.textContent;
  }
}
// The vehicles' own short messages name the default keys ("hold W to throttle up"): with the player's keys instead.
const PROMPT = { W: 'powerUp', S: 'powerDown', V: 'vehicles', F: 'upright', '↓': 'noseUp' };
export const promptText = text => (mine.size || touchNames ? text.replace(/(^|hold |press |· |, )([WSVF↓])(?= to |$)/g, (_, before, key) => before + firstKey(PROMPT[key])) : text);
