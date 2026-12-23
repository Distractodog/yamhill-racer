// Backup files (game/src/backup.js): round trip, what is never in one, damaged / foreign / newer / older / too large files,
// and nothing changed when one is refused or the browser runs out of room.   node tools/backup_test.mjs
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';

const ghost = { course: 'car:9:1', kind: 'car', time: 2, samples: [[0, 1, 2, 3, 0, 0, 0, 1], [2, 4, 2, 9, 0, 0, 0, 1]] };
const piece = (id, x) => ({ id, type: 'ramp-small', x, y: 10, z: -5, yaw: .5, scale: 1 });
const paint = { body: '#123456', trim: '#ffffff', wheels: '#d9dce2', helmet: '#ffd23a', jacket: '#ffffff', gloves: '#20242a', livery: 'stripes', number: '42', wheelStyle: 'sport' };
const usual = { bike: { body: '#ff7a1a', trim: '#f2f2ee', wheels: '#8a9099', helmet: '#ff7a1a', jacket: '#f2f2ee', gloves: '#1d1f24', livery: 'classic', number: '07', wheelStyle: 'factory', custom: [] },
  jet: { body: '#eef0f2', trim: '#ff6a1a', wheels: '#8a9099', helmet: '#ffd23a', jacket: '#ffffff', gloves: '#20242a', livery: 'classic', number: '07', wheelStyle: 'factory', custom: [] } };
const text = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, typeof v === 'string' ? v : JSON.stringify(v)]));
// a player's storage (also used by travel_browser_test.mjs)
export const SAMPLE = text({
  'yr-cosmetics-1': { car: { ...paint, custom: ['body'] }, ...usual }, 'yr-garage-presets-1': { car: [paint, null, paint] }, 'yr-glider-colors-1': { car: { wing: '#00ff00', stripe: '#e8402f', accent: '#faf6ea' }, bike: { wing: '#e8402f', stripe: '#e8402f', accent: '#faf6ea' } }, 'yr-vtype-1': { car: 'rally', bike: 'sport', jet: 'stealth' },
  'yr-best-1': { 'long-walk': { time: 61.25, splits: [20.5, 40], date: '2026-12-01' }, 'jet-valley-loop': { time: 300, splits: [], date: '2026-12-02' } }, 'yr-ghost-1': [ghost],
  'yr-medals-1': { 'long-walk': 'gold', 'jet-valley-loop': 'bronze' }, 'yr-rewards-1': { version: 1, completed: { 'long-walk': 61.25, 'jet-valley-loop': 300 } },
  'yr-builder-1': { enabled: false, current: { version: 1, pieces: [piece('a', 900)] }, named: { 'Größe "1" 🚗': { version: 1, pieces: [piece('b', 5), piece('c', 9)] } } },
  'yr-units-1': 'imperial', 'yr-sound-1': { master: .5, engines: 1, effects: .25 }, 'yr-keys-1': { camera: [['KeyJ', 'J'], null] }, 'yr-pad-1': { buttons: {}, rumble: .3 }, 'yr-look-1': { mode: 'drag', speed: 1.5 }, 'yr-comfort-1': { text: 1.5, shake: .5 },
  'yr-atmo-2': { cycle: false, look: 'golden', weather: 'clear' }, 'yr-realism-1': '0', 'yr-switch-placement-1': 'road', 'yr-tuning-2': { topSpeed: 800, accel: 30 }, 'yr-first-drive-1': '1',
});

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { makeBackup, readBackup, applyBackup, describeBackup, MAX_BYTES } = await import('../game/src/backup.js');
  const store = (o = {}, room = Infinity) => { const m = new Map(Object.entries(o)); return { map: m, getItem: k => m.get(k) ?? null, removeItem: k => m.delete(k), setItem(k, v) { if ([...m].reduce((n, [a, b]) => n + (a === k ? 0 : b.length), v.length) > room) throw Error('full'); m.set(k, v); } }; };
  const all = s => Object.fromEntries([...s.map].sort());
  const PRIVATE = { 'yr-mp-name-1': 'Secret Name', 'yr-mp-id-1': 'id-123', 'yr-mp-code-1': 'code-123', 'yr-visitor-1': 'visit-123', 'yr-last-place-1': '{}', 'yr-pin-1': '{}', other: 'foreign-123' };
  const from = store({ ...SAMPLE, ...PRIVATE }), made = makeBackup(from, new Date(2026, 11, 3));
  assert.equal(made.name, 'yamhill-racer-backup-2026-12-03.json'); assert.equal(made.left, 0);
  assert.doesNotMatch(made.text, /yr-mp|yr-visitor|yr-pin|yr-last|foreign|-123|Secret Name|space|extras/);

  // round trip: into a cleared browser, and over someone else's things; private keys there stay
  const to = store(), read = readBackup(made.text); assert.equal(read.saved, '2026-12-03'); applyBackup(to, read); assert.deepEqual(all(to), all(store(SAMPLE)));
  const other = store({ 'yr-mp-name-1': 'Mine', 'yr-graphics-2': '{"mode":"low"}', 'yr-best-1': '{"x":{"time":5}}' }); applyBackup(other, read); assert.deepEqual(all(other), all(store({ ...SAMPLE, 'yr-mp-name-1': 'Mine' })), 'what the file says was never set is reset');

  // the summary, and an empty browser's
  const rows = Object.fromEntries(describeBackup(read.data)); console.log(rows);
  assert.deepEqual([rows.Garage, rows['Best times'], rows.Medals, rows['Builder layouts']], ['1 painted vehicle, 2 saved looks, glider colors', '2 races, 1 ghost', '1 gold, 1 bronze', '1 saved, 1 piece on the map']); assert.match(rows.Settings, /^Units, .*sound, .*car tuning$/);
  assert.deepEqual(describeBackup(makeBackup(store()).data).map(r => r[1]), ['None', 'None', 'None', 'None', 'As in a new game']);

  // carried along without a word; never taken away
  const flagged = makeBackup(store({ ...SAMPLE, 'yr-space': '1' })), carried = readBackup(flagged.text), fresh = store(); assert.doesNotMatch(flagged.text, /space/); applyBackup(fresh, carried); assert.equal(fresh.getItem('yr-space'), '1');
  assert.deepEqual(describeBackup(carried.data), describeBackup(read.data)); applyBackup(fresh, read); assert.equal(fresh.getItem('yr-space'), '1');

  // refused, with the reason
  const refuse = (value, why, what) => assert.throws(() => readBackup(value), e => why.test(e.message), what);
  for (const cut of [1, 50, 900, made.text.length - 60]) refuse(made.text.slice(0, -cut), /damaged/, `cut by ${cut}`);
  refuse(made.text.replace('61.25', '11.25'), /damaged/, 'a changed number'); refuse(made.text.replace('#123456', '#1234'), /damaged/);
  for (const s of ['', 'hello', '[]', 'null', '{}', '{"game":"other","version":1}']) refuse(s, /not a Yamhill Racer backup/, s);
  refuse(' '.repeat(MAX_BYTES + 1), /too large/);
  const crc = f => { let h = 2166136261; const t = JSON.stringify([f.version, f.data, f.extras ?? 0]); for (let i = 0; i < t.length; i++) h = Math.imul(h ^ t.charCodeAt(i), 16777619); return `${t.length}-${h >>> 0}`; };
  const written = change => { const f = JSON.parse(made.text); change(f); f.check = crc(f); return JSON.stringify(f); };
  readBackup(written(() => {}));
  refuse(written(f => { f.version = 2; }), /newer version/); for (const v of [0, '1', null, 1.5]) refuse(written(f => { f.version = v; }), /damaged/);
  // the right check, wrong values
  const bad = { 'yr-best-1': ['[]', '{"a":{"time":-1}}', '{"a":{"time":"5"}}', '{"a":{"time":5,"date":"<img src=x>"}}', '{"a":{"time":5,"splits":["x"]}}', '{"a":null}', 'x'], 'yr-medals-1': ['{"a":"platinum"}', '[]'], 'yr-rewards-1': ['{"version":2,"completed":{}}', '{"version":1,"completed":{"long-walk":"x"}}'],
    'yr-ghost-1': ['{}', '[{}]', JSON.stringify([{ ...ghost, samples: [] }]), JSON.stringify(Array(9).fill(ghost))], 'yr-builder-1': ['{}', '{"current":{"version":1,"pieces":[{"id":"a","type":"castle"}]}}', '{"current":{"version":1,"pieces":[]},"named":{"a":{}}}'],
    'yr-cosmetics-1': ['3', '[]', JSON.stringify({ car: { body: 'x'.repeat(200) } })], 'yr-tuning-2': ['{"accel":1e999}', '"fast"'], 'yr-units-1': ['<b>', ''], 'yr-keys-1': [JSON.stringify({ a: [[[[[[[1]]]]]]] })] };
  for (const [key, values] of Object.entries(bad)) for (const v of [...values, 5, {}]) refuse(written(f => { f.data[key] = v; }), /damaged/, `${key} ${JSON.stringify(v)}`);
  // unknown and private keys in a file are not used
  const sly = readBackup(written(f => { f.data['yr-mp-id-1'] = 'x'; f.data['yr-visitor-1'] = 'x'; f.data.later = 'x'; })); assert.deepEqual(sly.data, read.data);
  // an older file, made before some options existed: those stay as they are, and the summary says so
  const old = readBackup(written(f => { delete f.data['yr-builder-1']; delete f.data['yr-pad-1']; })), mine = store({ 'yr-builder-1': '{"mine":1}', 'yr-pad-1': '{"rumble":1}' }); applyBackup(mine, old);
  assert.equal(mine.getItem('yr-builder-1'), '{"mine":1}'); assert.equal(mine.getItem('yr-pad-1'), '{"rumble":1}'); assert.equal(mine.getItem('yr-units-1'), 'imperial'); assert.match(Object.fromEntries(describeBackup(old.data))['Builder layouts'], /stays as it is/);
  // tuning outside the menu's range is brought back into it
  const fast = readBackup(written(f => { f.data['yr-tuning-2'] = '{"topSpeed":90000,"accel":30}'; }), { ranges: { 'yr-tuning-2': { topSpeed: [100, 1500], accel: [5, 60] } } }); assert.equal(fast.data['yr-tuning-2'], '{"topSpeed":1500,"accel":30}');
  // no room, or a value here that can't be read
  const full = store({ 'yr-units-1': 'metric', 'yr-best-1': '{"a":{"time":9}}', 'yr-mp-name-1': 'Me' }, 900), was = all(full); assert.throws(() => applyBackup(full, carried), /no room.*Nothing was changed/); assert.deepEqual(all(full), was);
  const broken = makeBackup(store({ ...SAMPLE, 'yr-medals-1': '{oops' })); assert.equal(broken.left, 1); assert(!('yr-medals-1' in readBackup(broken.text).data));
  // the largest thing a browser can hold (5 MB) still fits in a file
  const pieces = Array.from({ length: 1000 }, (_, i) => piece('p' + i, i * 1.123456789012)), named = {}; for (let i = 0; JSON.stringify(named).length < 5e6; i++) for (let j = 0; j < 5; j++) named[`${i}-${j}`] = { version: 1, pieces };
  const huge = makeBackup(store({ 'yr-builder-1': JSON.stringify({ enabled: false, current: { version: 1, pieces }, named }) })); console.log(`largest: ${(huge.text.length / 1e6).toFixed(1)} MB of ${MAX_BYTES / 1e6}`); readBackup(huge.text);
  console.log(`PASS backup: round trip (${made.text.length} bytes), private keys, damaged, foreign, newer, older, too large, no room`);
}
