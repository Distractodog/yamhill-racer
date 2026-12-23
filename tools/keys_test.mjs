// Every key named in How to play and in the first drive comes from game/src/keys.js, and is a key the game really
// listens for: each action below points at the code that reads it.   node tools/keys_test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { ACTIONS, actionKeys } from '../game/src/keys.js';
import { STEPS } from '../game/src/firstdrive.js';
const src = f => readFileSync(new URL('../game/src/' + f, import.meta.url), 'utf8');
const esc = s => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// action: [file, what must be there]; CODE stands for the action's key in quotes, ALT for its second key
const main = (...p) => ['main.js', ...p], race = (...p) => ['challenges.js', ...p], build = (...p) => ['builder/builder.js', ...p];
const LISTENS = {
  throttle: main(/input\.throttle = \(k\(CODE\) \|\| k\(ALT\)\)/), brake: main(/input\.brake = \(k\(CODE\) \|\| k\(ALT\)\)/),
  steerRight: main(/input\.steer = \(\(k\(CODE\) \|\| k\(ALT\)\) \? 1/), steerLeft: main(/input\.steer = .* - \(\(k\(CODE\) \|\| k\(ALT\)\) \? 1/),
  handbrake: main(/input\.handbrake = k\(CODE\)/), lean: main(/input\.lean = k\(CODE\) \|\| k\(ALT\)/),
  glider: main(/e\.code === CODE && !e\.repeat\) \{ if \(vehicles\.current\.glide\)/),
  turretLeft: ['tankgun.js', /traverse = clamp\(\(keys\.has\(CODE\)/], turretRight: ['tankgun.js', /traverse = .*- \(keys\.has\(CODE\)/],
  gunUp: ['tankgun.js', /elevate = clamp\(\(keys\.has\(CODE\)/], gunDown: ['tankgun.js', /elevate = .*- \(keys\.has\(CODE\)/],
  vehicles: ['vehiclepicker.js', /e\.code === CODE\) \{ if \(!e\.repeat\) open \? close\(.*: show\(\)/],
  reset: main(/e\.code === CODE && !combat\.stopped\) \{\s+if \(space\.planet\)[^}]*car\.resetToSafe\(\)/),
  upright: main(/e\.code === CODE && !combat\.stopped\) flipUpright\(\)/), home: main(/e\.code === CODE && !e\.repeat && !combat\.stopped\) goHome\(\)/),
  camera: main(/e\.code === CODE\) camMode = /), lights: main(/e\.code === CODE \|\| .*vehicleLights\.toggle/),
  units: main(/e\.code === CODE && !e\.repeat\) toggleUnits\(\)/), settings: ['settings.js', /e\.code === CODE && !editing\) \{[^}]*show\('tuning'\)/],
  close: ['settings.js', /if \(!current\) return;\s+if \(e\.code === CODE\)[^}]*close\(\)/], map: ['minimap.js', /e\.code === CODE\) toggle\(\)/],
  zoomIn: ['minimap.js', /e\.code === CODE \|\| e\.code === ALT\) zoomCmd\('in'\)/], zoomOut: ['minimap.js', /e\.code === CODE \|\| e\.code === ALT\) zoomCmd\('out'\)/],
  zoomFit: ['minimap.js', /e\.code === CODE \|\| e\.code === ALT\) zoomCmd\('fit'\)/], removePin: ['minimap.js', /e\.code === CODE && pin .*setPin\(null\)/],
  powerUp: main(/J\.thr = \(k\(CODE\) \? 1/), powerDown: main(/J\.thr = .* - \(k\(CODE\) \? 1/),
  noseUp: main(/J\.pitch = \(k\(CODE\) \? 1/), noseDown: main(/J\.pitch = .* - \(k\(CODE\) \? 1/),
  rollRight: main(/J\.roll = \(k\(CODE\) \? 1/), rollLeft: main(/J\.roll = .* - \(k\(CODE\) \? 1/),
  rudderRight: main(/J\.yaw = \(k\(CODE\) \? 1/), rudderLeft: main(/J\.yaw = .* - \(k\(CODE\) \? 1/),
  airBrake: main(/input\.handbrake = k\(CODE\)/),
  flapsDown: main(/toLowerCase\(\) === LETTER .*stepFlaps\?\.\(e\.shiftKey \? -1 : 1\)/), flapsUp: main(/toLowerCase\(\) === LETTER .*stepFlaps\?\.\(e\.shiftKey \? -1 : 1\)/),
  autoland: main(/e\.code === CODE && !e\.repeat && !combat\.stopped\) autoland\.toggle\(\)/),
  cannon: ['weapons.js', /core\.control\(dt, v, keys\.has\(CODE\)/], missile: ['weapons.js', /keys\.has\(CODE\) \|\| mouseSecondary/],
  flares: ['weapons.js', /flarePress = keys\.has\(CODE\)/],
  races: race(/e\.code === CODE\) \{ menuOpen \? closeMenu\(\) : openMenu\(\)/), raceStart: ['racemenu.js', /code === CODE \|\| code === ALT\) startSel\(\)/],
  raceRestart: race(/state !== 'idle' && e\.code === CODE\) \{ e\.preventDefault\(\); start\(sel\)/),
  raceCheckpoint: race(/e\.code === CODE && state === 'running'[^}]*returnToCheckpoint\(\)/),
  raceLeave: race(/state !== 'idle' && \(e\.code === CODE .*quit\(\)/), raceRetry: race(/state === 'finished' && e\.code === CODE\) start\(sel\)/),
  raceNext: race(/state === 'finished' && e\.code === CODE\) nextRace\(\)/),
  chat: ['mp/chat.js', /!\[CODE, ALT\]\.includes\(e\.code\)/, /e\.code === CODE \|\| e\.code === ALT\) \{/], chatClose: ['mp/chat.js', /e\.code === CODE\) \{ e\.preventDefault\(\); close\(\)/],
  build: build(/e\.code===CODE&&!typing.*open\(\)/, /e\.code===CODE && !e\.repeat\)close\(\)/),
  flyForward: build(/z=.*-\(held\.has\(CODE\)/), flyBack: build(/z=\(held\.has\(CODE\)/), flyLeft: build(/x=\(held\.has\('KeyD'\)\?1:0\)-\(held\.has\(CODE\)/), flyRight: build(/x=\(held\.has\(CODE\)/),
  flyFast: build(/held\.has\(CODE\)\|\|held\.has\(ALT\)\?100/), turnLeft: build(/code===CODE\)p\.yaw-=/), turnRight: build(/code===CODE\)p\.yaw\+=/),
  turnLeftFine: build(/code===CODE\)p\.yaw-=/, /rotateOrRaise\(e\.code,e\.shiftKey\)/), turnRightFine: build(/code===CODE\)p\.yaw\+=/, /rotateOrRaise\(e\.code,e\.shiftKey\)/),
  raise: build(/code===CODE\)p\.y\+=/), lower: build(/code===CODE\)p\.y-=/), smaller: build(/code===CODE\)p\.scale=Math\.max/), bigger: build(/code===CODE\)p\.scale=Math\.min/),
  snap: build(/e\.code===CODE&&!e\.repeat\)toggleSnap/), remove: build(/e\.code===CODE\|\|e\.code===ALT\)remove\(\)/),
  duplicate: build(/ctrlKey\|\|e\.metaKey\).*e\.code===CODE\)duplicate/), undo: build(/ctrlKey\|\|e\.metaKey\).*e\.code===CODE\)undo\(e\.shiftKey\)/), redo: build(/e\.code===CODE\)undo\(true\)/),
  cancelPiece: build(/e\.code===CODE\)\{selectMode\(\)/),
};
assert.deepEqual(Object.keys(LISTENS).sort(), Object.keys(ACTIONS).sort(), 'every action in keys.js has its listener checked here');
for (const [id, [file, ...patterns]] of Object.entries(LISTENS)) {
  const a = ACTIONS[id], text = src(file);
  for (const p of patterns) {
    const re = new RegExp(p.source.replaceAll('CODE', `['"]${esc(a.key)}['"]`).replaceAll('ALT', `['"]${esc(a.alt || 'none')}['"]`)
      .replaceAll('LETTER', `['"]${a.key.slice(3).toLowerCase()}['"]`));
    assert.match(text, re, `${id}: ${file} does not listen for ${a.key}`);
  }
  assert(a.label && ['driving', 'flying', 'races', 'multiplayer', 'building'].includes(a.group), id);
}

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
assert.equal(actionKeys('zoomIn zoomOut'), '+ −'); assert.equal(actionKeys('lean'), 'Shift'); assert.equal(actionKeys('raceStart'), 'Enter');
assert.equal(actionKeys('flapsUp'), 'Shift Z'); assert.equal(actionKeys('close'), 'Esc');
assert.throws(() => actionKeys('nothing'));
console.log(`PASS: ${Object.keys(ACTIONS).length} actions, each key found where the game reads it; ${used.length} keys in help, all from the table`);
