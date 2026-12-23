// The key table (game/src/keys.js): every action is read by the game through isKey / keyDown and never by a key typed
// into a handler; How to play and the first drive name keys only from the table; changing keys, clashes, reset, damaged
// saved data, AZERTY and Dvorak.   node tools/keys_test.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { ACTIONS, actionKeys, keyText, promptText, slots, isKey, keyDown, shortcut, setKey, resetKeys, loadKeys, clashes, takenBy, changeable, assignable, onKeys, isChanged } from '../game/src/keys.js';
import { STEPS } from '../game/src/firstdrive.js';
const files = readdirSync(new URL('../game/src/', import.meta.url), { recursive: true }).filter(f => f.endsWith('.js') && !f.startsWith('vendor') && f !== 'keys.js');
const text = files.map(f => readFileSync(new URL('../game/src/' + f, import.meta.url), 'utf8')).join('\n');

// every action is read somewhere (fixed ones: Esc, Enter and the Ctrl/⌘ shortcuts, by their code)
const read = new Set([...text.matchAll(/(?:isKey\(e, ?|keyDown\(|\bk\(|down\()'(\w+)'/g)].map(m => m[1]));
for (const m of text.matchAll(/(?:shortcut\(e, )'([\w ]+)'/g)) for (const id of m[1].split(' ')) assert(ACTIONS[id], id);
for (const m of text.matchAll(/\[('\w+'(?:, ?'\w+')*)\]\.(?:some|find)\(id ?=> ?isKey\(e, ?id\)\)/g)) for (const id of m[1].match(/\w+/g)) read.add(id);
for (const [id, a] of Object.entries(ACTIONS)) {
  assert(a.label && ['driving', 'flying', 'view', 'races', 'multiplayer', 'building'].includes(a.group), id);
  if (a.fixed || a.as && !read.has(id)) { if (a.as) assert(read.has(a.as), id); continue; }
  assert(read.has(id) || (id === 'airBrake' && text.includes("? 'airBrake' : 'handbrake'")) || (id === 'handbrake' && text.includes("? 'airBrake' : 'handbrake'")), `${id} is not read by the game`);
}
for (const id of read) assert(ACTIONS[id], `the game reads an unknown action: ${id}`);
// letters typed into a handler: only the builder's Ctrl/⌘ shortcuts and the menus' own A/D/W/S
const typed = files.filter(f => /(\.code ?={2,3} ?|keys\.has\()'Key[A-Z]'/.test(readFileSync(new URL('../game/src/' + f, import.meta.url), 'utf8')));
assert.deepEqual(typed.sort(), ['builder/builder.js', 'main.js']);

// How to play: only known actions, no key name typed in by hand, and nothing in the table left unexplained
const html = readFileSync(new URL('../game/index.html', import.meta.url), 'utf8');
const help = html.slice(html.indexOf('id="help-content"'), html.indexOf('id="credits"'));
const used = [...help.matchAll(/data-key="([^"]+)"/g)].flatMap(m => m[1].split(' '));
for (const id of used) assert(ACTIONS[id], `help names an unknown action: ${id}`);
assert.deepEqual(Object.keys(ACTIONS).filter(id => !used.includes(id)), [], 'actions missing from help');
assert.equal([...help.matchAll(/<kbd(?![^>]*data-key=)/g)].length, 0, 'a key typed in by hand');
assert.equal([...help.matchAll(/<kbd[^>]*>([^<]+)</g)].length, 0, 'a key box with its own text');
const prose = help.replace(/<kbd[^>]*><\/kbd>/g, ' ').replace(/<[^>]+>/g, ' ');
assert.doesNotMatch(prose, /\b(press|hold|with) (the )?([A-Z]|Enter|Space|Esc|Backspace)\b/i);
assert.doesNotMatch(prose, /\b(Shift|Ctrl|Backspace|Enter|Esc)\b/);
assert.deepEqual([...prose.matchAll(/(?<![\w'])([B-HJ-Z])(?![\w'])/g)].map(m => m[1]), [], 'a single letter in the text');
assert.doesNotMatch(help, /spaceship|\bspace\b(?!,)|solar|planet|moon/i, 'the hidden part stays hidden');
for (const s of STEPS) for (const m of s.html.matchAll(/data-key="([^"]+)"/g)) actionKeys(m[1]);
const tabs = [...help.matchAll(/role="tab" aria-controls="([^"]+)"/g)].map(m => m[1]);
assert.deepEqual(tabs, ['help-driving', 'help-flying', 'help-races', 'help-multiplayer', 'help-building']);
for (const id of tabs) assert(help.includes(`id="${id}" role="tabpanel"`), id);

assert.equal(actionKeys('throttle'), 'W / ↑'); assert.equal(actionKeys('steerLeft steerRight'), 'A D / ← →');
assert.equal(actionKeys('zoomIn zoomOut'), '+ −'); assert.equal(actionKeys('chat'), 'Enter'); assert.equal(actionKeys('lean'), 'Shift'); assert.equal(actionKeys('raceStart'), 'Enter');
assert.equal(actionKeys('flapsUp'), 'Shift Z'); assert.equal(actionKeys('close'), 'Esc');
assert.throws(() => actionKeys('nothing'));

// ---- changing keys
const memory = (value = null) => { const m = new Map(value === null ? [] : [['yr-keys-1', value]]); return { getItem: k => m.get(k) ?? null, setItem: (k, v) => m.set(k, String(v)), removeItem: k => m.delete(k) }; };
const press = (code, key = '') => ({ code, key });
const store = memory(); loadKeys(store);
assert.deepEqual(clashes(), [], 'the usual keys do not clash'); assert(!isChanged()); assert.equal(store.getItem('yr-keys-1'), null);
let told = 0; const off = onKeys(() => told++);
assert(isKey(press('KeyC'), 'camera')); assert(setKey('camera', 0, 'KeyY', 'y')); assert.equal(told, 1);
assert(isKey(press('KeyY'), 'camera')); assert(!isKey(press('KeyC'), 'camera')); assert.equal(actionKeys('camera'), 'Y'); assert.equal(keyText('({camera})'), '(Y)');
loadKeys(store); assert(isKey(press('KeyY'), 'camera'), 'kept after a reload');
assert.deepEqual(takenBy('throttle', 0, 'KeyM'), ['map']); assert.deepEqual(takenBy('throttle', 0, 'KeyQ'), [], 'Q is the missile, only in planes');
assert.deepEqual(takenBy('snap', 0, 'KeyM'), [], 'the map does not open in the builder'); assert.deepEqual(takenBy('snap', 0, 'KeyB'), ['build']);
setKey('throttle', 0, 'KeyM', 'm'); assert.deepEqual(slots('map'), [null, null], 'the map loses the key'); assert.equal(actionKeys('map'), 'no key'); assert.deepEqual(clashes(), []);
resetKeys('map'); assert(isKey(press('KeyM'), 'map')); assert.equal(actionKeys('throttle'), '↑', 'taking it back leaves the second key'); assert.deepEqual(clashes(), []);
resetKeys(); assert(!isChanged()); assert.equal(store.getItem('yr-keys-1'), null); assert.equal(actionKeys('throttle'), 'W / ↑');
// linked actions follow, fixed ones cannot be changed
setKey('reset', 0, 'KeyY', 'y'); assert(isKey(press('KeyY'), 'raceCheckpoint')); setKey('flapsDown', 0, 'KeyO', 'o'); assert.equal(actionKeys('flapsUp'), 'Shift O');
for (const id of ['close', 'raceStart', 'undo', 'raceCheckpoint', 'nothing']) assert(!setKey(id, 0, 'KeyY'), id);
for (const code of ['Escape', 'Tab', 'F8', 'ControlLeft', 'MetaLeft', 'AltLeft', '', null, 7, 'KeyÄ']) assert(!assignable(code), String(code));
resetKeys();
// held keys, and the tank's turret: the arrows do not drive it, a changed key does
const keys = new Set(['ArrowUp']); assert(keyDown('throttle', keys)); assert(!keyDown('throttle', keys, null, true)); assert(keyDown('gunUp', keys));
setKey('throttle', 0, 'KeyY', 'y'); keys.clear(); keys.add('KeyY'); assert(keyDown('throttle', keys, null, true)); assert.equal(actionKeys('throttle', { tank: true }), 'Y');
setKey('throttle', 0, null); assert(keyDown('throttle', new Set(['ArrowUp']), null, true), 'with no other key the arrow drives the tank'); assert.deepEqual(takenBy('throttle', 0, 'ArrowDown').sort(), ['brake']);
resetKeys();
// menus keep their own keys
setKey('camera', 0, 'Digit1', '1'); assert(isKey(press('Digit1'), 'camera')); assert(!shortcut(press('Digit1'), 'camera map')); assert(shortcut(press('KeyM'), 'camera map')); resetKeys();
// vehicles' own messages
assert.equal(promptText('· hold W to throttle up'), '· hold W to throttle up'); setKey('powerUp', 0, 'KeyY', 'y'); setKey('upright', 0, 'KeyO', 'o');
assert.equal(promptText('idle · hold W to throttle up'), 'idle · hold Y to throttle up'); assert.equal(promptText('rotor · W to lift off'), 'rotor · Y to lift off');
assert.equal(promptText('CRASHED · press F'), 'CRASHED · press O'); assert.equal(promptText('x · ↓ to lift the nose'), 'x · ↓ to lift the nose'); resetKeys();
// AZERTY: the key printed W sends KeyZ, A sends KeyQ, Z sends KeyW. The usual keys work by label and by place, as before.
const azerty = new Map([['KeyZ', 'KeyW']]); assert(keyDown('throttle', new Set(['KeyZ']), azerty)); assert(keyDown('powerUp', new Set(['KeyZ']), azerty)); assert(keyDown('throttle', new Set(['KeyW']), new Map([['KeyW', 'KeyZ']])));
assert(keyDown('steerLeft', new Set(['KeyQ']), new Map([['KeyQ', 'KeyA']]))); assert(!keyDown('steerLeft', new Set(['KeyQ']), new Map([['KeyQ', 'KeyQ']])));
assert(!isKey(press('KeyW', 'z'), 'flapsDown'), 'the throttle key prints Z'); assert(!isKey(press('KeyZ', 'w'), 'flapsDown')); assert(isKey(press('KeyY', 'z'), 'flapsDown'), 'QWERTZ');
// a chosen key is that key only, named as it is printed: here the one that sends KeyQ and prints A
setKey('camera', 0, 'KeyQ', 'a'); assert.equal(actionKeys('camera'), 'A'); assert(isKey(press('KeyQ', 'a'), 'camera')); assert(!isKey(press('KeyA', 'q'), 'camera'));
assert(!keyDown('steerLeft', new Set(['KeyQ']), new Map([['KeyQ', 'KeyA']])), 'and it no longer steers'); assert(keyDown('steerLeft', new Set(['KeyA']), new Map([['KeyA', 'KeyQ']]))); resetKeys();
// Dvorak: W is on Comma, L on KeyP, Z on Slash
assert(keyDown('throttle', new Set(['Comma']), new Map([['Comma', 'KeyW']]))); assert(isKey(press('KeyP', 'l'), 'lights')); assert(isKey(press('Slash', 'z'), 'flapsDown'));
setKey('lights', 0, 'KeyP', 'l'); assert.equal(actionKeys('lights'), 'L'); assert.deepEqual(slots('removePin'), [null, null]); assert(!isKey(press('KeyL', 'n'), 'lights')); resetKeys();
// damaged saved data: what makes sense is kept
for (const bad of ['', '{', 'null', '[]', '7', '"x"', '{"camera":7}', '{"camera":["KeyY",null]}', '{"camera":[["Escape","x"],null]}', '{"camera":[["KeyY","y"]]}', '{"close":[["KeyY","y"],null]}', '{"nope":[["KeyY","y"],null]}', '{"__proto__":[["KeyY","y"],null]}', '{"camera":[["KeyY","y"],["KeyY","y"]]}', '{"camera":[["KeyM","m"],null]}']) {
  loadKeys(memory(bad)); assert.equal(actionKeys('camera'), 'C', bad); assert.equal(actionKeys('map'), 'M', bad); assert.deepEqual(clashes(), [], bad); assert(!isChanged(), bad);
}
loadKeys(memory('{"camera":[["KeyY",{"a":1}],null],"map":5,"units":[["Comma","<b>"],null]}')); assert.equal(actionKeys('camera'), 'Y'); assert.equal(actionKeys('units'), ','); assert.equal(actionKeys('map'), 'M');
loadKeys({ getItem() { throw Error('blocked'); }, setItem() { throw Error('blocked'); }, removeItem() { throw Error('blocked'); } }); assert(setKey('camera', 0, 'KeyY', 'y')); assert.equal(actionKeys('camera'), 'Y', 'works without storage'); resetKeys();
// any order of changes leaves no clash
let seed = 7; const rnd = n => (seed = (seed * 16807) % 2147483647) % n, ids = Object.keys(ACTIONS).filter(changeable), pool = ['KeyY', 'KeyO', 'KeyW', 'KeyM', 'ArrowUp', 'KeyQ', 'Space', 'KeyR', 'ShiftLeft', 'Enter', 'KeyB', 'Backspace'];
const box = memory(); loadKeys(box);
for (let i = 0; i < 3000; i++) { rnd(9) ? setKey(ids[rnd(ids.length)], rnd(2), rnd(8) ? pool[rnd(pool.length)] : null) : resetKeys(ids[rnd(ids.length)]); assert.deepEqual(clashes(), [], `after change ${i}`); }
const before = JSON.stringify(ids.map(slots)); loadKeys(box); assert.equal(JSON.stringify(ids.map(slots)), before, 'saved and loaded the same');
resetKeys(); off();
console.log(`PASS: ${Object.keys(ACTIONS).length} actions read through the key table; ${used.length} keys in help; rebinding, clashes, reset, damaged data, AZERTY and Dvorak`);
