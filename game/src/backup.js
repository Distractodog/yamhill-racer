// Settings → More → Backup: what a player has made and won, as one file, and back (no DOM; tools/backup_test.mjs).
// Only the keys listed here are ever read or written, so nothing about multiplayer or visits can get into a file.
// { game, version, saved: 'YYYY-MM-DD', data: { key: the saved text, or null for nothing saved }, check }.
// A key missing from a file (one made before that option existed) stays as it is when the file is loaded.
import { validateLayout } from './builder/layouts.js';
import { COSMETIC_KEY, DEFAULT_COSMETICS } from './cosmetics.js';
import { GHOST_LIMITS, validGhost } from './ghost.js';
import { GLIDER_COLORS } from './glidercolors.js';
import { MEDALS, MEDAL_NAME } from './medals.js';
import { EARTH_KEY } from './widerearth.js';

export const VERSION = 1, MAX_BYTES = 8e6;
const GAME = 'yamhill-racer backup';
const isObject = v => !!v && typeof v === 'object' && !Array.isArray(v);
const seconds = v => Number.isFinite(v) && v >= 0 && v < 86400;
// anything a settings key may hold: small, finite and not deep. Each part of the game picks out what it knows.
const plain = (v, depth = 5) => v === null || typeof v === 'boolean' || Number.isFinite(v) || (typeof v === 'string' && v.length <= 100) ||
  (typeof v === 'object' && depth > 0 && Object.keys(v).length <= 300 && Object.entries(v).every(([k, x]) => k.length <= 100 && plain(x, depth - 1)));
const json = test => text => { try { return test(JSON.parse(text)) === true; } catch { return false; } };
const settings = json(v => isObject(v) && plain(v));
const word = text => /^[\w-]{1,40}$/.test(text);
const each = test => v => isObject(v) && Object.entries(v).every(([k, x]) => k.length <= 100 && test(x));

const KEYS = {
  [EARTH_KEY]: text => text === '0' || text === '1',
  'yr-earth-favourites-1': json(v => Array.isArray(v) && v.length <= 100 && v.every(p => isObject(p) && typeof p.name === 'string' &&
    p.name.length <= 100 && Number.isFinite(p.lat) && Math.abs(p.lat) <= 85 && Number.isFinite(p.lon) && Math.abs(p.lon) <= 180)),
  [COSMETIC_KEY]: settings, 'yr-garage-presets-1': settings, 'yr-glider-colors-1': settings, 'yr-vtype-1': settings,
  // the date is shown on the race cards, so it is digits and nothing else
  'yr-best-1': json(each(b => isObject(b) && b.time > 0 && seconds(b.time) && (b.splits == null || (Array.isArray(b.splits) && b.splits.length <= 1000 && b.splits.every(seconds))) &&
    (b.date == null || (typeof b.date === 'string' && /^[\d ./-]{0,20}$/.test(b.date))))),
  'yr-ghost-1': text => text.length <= GHOST_LIMITS.bytes && json(v => Array.isArray(v) && v.length <= GHOST_LIMITS.races && v.every(r => typeof r?.course === 'string' && validGhost(r, r.course)))(text),
  'yr-medals-1': json(each(m => MEDALS.includes(m))),
  'yr-rewards-1': json(v => v?.version === 1 && each(t => t > 0 && seconds(t))(v.completed)),
  'yr-builder-1': json(v => { validateLayout(v.current); return each(l => !!validateLayout(l))(v.named ?? {}); }),
  'yr-units-1': word, 'yr-graphics-2': settings, 'yr-sound-1': settings, 'yr-keys-1': settings, 'yr-pad-1': settings, 'yr-look-1': settings, 'yr-inside-1': word,
  'yr-comfort-1': settings, 'yr-atmo-2': settings, 'yr-atmosphere-1': word, 'yr-realism-1': word, 'yr-switch-placement-1': word,
  'yr-tuning-2': settings, 'yr-tuning-bike-1': settings, 'yr-tuning-jet-1': settings, 'yr-first-drive-1': word, 'yr-welcome-hidden-1': word,
};
const SETTING_NAMES = { [EARTH_KEY]: 'Wider Earth', 'yr-earth-favourites-1': 'Earth favourites', 'yr-units-1': 'units', 'yr-graphics-2': 'graphics', 'yr-sound-1': 'sound', 'yr-keys-1': 'keys', 'yr-pad-1': 'controller', 'yr-look-1': 'mouse look',
  'yr-comfort-1': 'seeing and reading', 'yr-atmo-2': 'time and weather', 'yr-realism-1': 'physics', 'yr-switch-placement-1': 'vehicle switching', 'yr-tuning-2': 'car tuning', 'yr-tuning-bike-1': 'bike and jet tuning' };
const EXTRA = 'yr-space';

// spots a file that was cut short or changed (not a lock: anyone may write such a file, so every value is checked too)
function checkOf(file) {
  const text = JSON.stringify([file.version, file.data, file.extras ?? 0]); let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return `${text.length}-${hash >>> 0}`;
}

// → { text, name, data, left }: left: how many saved things could not be read, so they are not in the file
export function makeBackup(storage, date = new Date()) {
  const data = {}; let left = 0;
  for (const [key, valid] of Object.entries(KEYS)) {
    const text = storage.getItem(key);
    if (text === null || valid(text)) data[key] = text; else left++;
  }
  const saved = [date.getFullYear(), date.getMonth() + 1, date.getDate()].map(n => String(n).padStart(2, '0')).join('-');
  const file = { game: GAME, version: VERSION, saved, data, ...(storage.getItem(EXTRA) === '1' ? { extras: 1 } : {}) };
  const text = JSON.stringify({ ...file, check: checkOf(file) });
  return { text, name: `yamhill-racer-backup-${saved}.json`, data, left };
}

// the text of a file → { data, extras, saved }; throws an Error with a sentence for the player. Changes nothing.
// ranges: { key: { name: [min, max] } } for tuning the game does not limit itself when it loads
export function readBackup(text, { ranges = {} } = {}) {
  if (text.length > MAX_BYTES) throw new Error('That file is too large to be a backup.');
  let file = null; try { file = JSON.parse(text); } catch {}
  if (!isObject(file) || file.game !== GAME) throw new Error(/^\s*\{\s*"game"\s*:\s*"yamhill-racer backup"/.test(text) ? 'That backup is damaged.' : 'That is not a Yamhill Racer backup.');
  if (Number.isInteger(file.version) && file.version > VERSION) throw new Error('That backup is from a newer version of the game. Reload the page, then try again.');
  if (file.version !== VERSION || !isObject(file.data) || file.check !== checkOf(file)) throw new Error('That backup is damaged.');
  const data = {};
  for (const [key, valid] of Object.entries(KEYS)) {
    if (!Object.hasOwn(file.data, key)) continue;
    const value = file.data[key];
    if (value !== null && !(typeof value === 'string' && valid(value))) throw new Error('That backup is damaged.');
    data[key] = value !== null && ranges[key] ? within(value, ranges[key]) : value;
  }
  return { data, extras: file.extras === 1, saved: /^\d{4}-\d\d-\d\d$/.test(file.saved) ? file.saved : '' };
}
function within(text, ranges) {
  const v = JSON.parse(text); let same = true;
  for (const [k, [min, max]] of Object.entries(ranges)) if (Number.isFinite(v[k]) && (v[k] < min || v[k] > max)) { v[k] = Math.min(max, Math.max(min, v[k])); same = false; }
  return same ? text : JSON.stringify(v);
}

// All of it or none of it: when the browser refuses a write, everything is put back as it was and this throws
export function applyBackup(storage, { data, extras }) {
  const next = Object.entries(data); if (extras) next.push([EXTRA, '1']);
  const before = next.map(([key]) => [key, storage.getItem(key)]);
  const write = entries => { for (const [key] of entries) storage.removeItem(key); for (const [key, value] of entries) if (value !== null) storage.setItem(key, value); };
  try { write(next); }
  catch { write(before); throw new Error('This browser has no room for the backup. Nothing was changed.'); }
}

// → [[what, text], ...] for the summary. data: from readBackup or makeBackup
export function describeBackup(data) {
  const get = key => { try { return JSON.parse(data[key] ?? 'null'); } catch { return null; } };
  const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`, list = parts => parts.filter(Boolean).join(', ');
  const row = (keys, text) => (keys.some(k => k in data) ? text() || 'None' : 'Not in this file, so it stays as it is');
  return [
    ['Garage', row([COSMETIC_KEY, 'yr-garage-presets-1', 'yr-glider-colors-1'], () => {
      const paint = get(COSMETIC_KEY) || {}, looks = Object.values(get('yr-garage-presets-1') || {}).flat().filter(Boolean).length;
      const own = Object.entries(DEFAULT_COSMETICS).filter(([kind, usual]) => isObject(paint[kind]) && Object.keys(usual).some(k => k in paint[kind] && String(paint[kind][k]).toLowerCase() !== usual[k])).length;
      const gliders = Object.values(get('yr-glider-colors-1') || {}).some(g => Object.keys(GLIDER_COLORS).some(k => g?.[k] && String(g[k]).toLowerCase() !== GLIDER_COLORS[k]));
      return list([own && count(own, 'painted vehicle'), looks && count(looks, 'saved look'), gliders && 'glider colors']);
    })],
    ['Best times', row(['yr-best-1', 'yr-ghost-1'], () => {
      const times = Object.keys(get('yr-best-1') || {}).length, ghosts = (get('yr-ghost-1') || []).length;
      return list([times && count(times, 'race'), ghosts && count(ghosts, 'ghost')]);
    })],
    ['Medals', row(['yr-medals-1'], () => { const won = Object.values(get('yr-medals-1') || {}); return list(MEDALS.map(m => { const n = won.filter(w => w === m).length; return n && `${n} ${MEDAL_NAME[m].toLowerCase()}`; })); })],
    ['Builder layouts', row(['yr-builder-1'], () => {
      const b = get('yr-builder-1'), named = Object.keys(b?.named || {}).length, pieces = b?.current?.pieces.length;
      return list([named && `${named} saved`, pieces && `${count(pieces, 'piece')} on the map`]);
    })],
    ['Settings', row(Object.keys(SETTING_NAMES), () => { const text = list(Object.entries(SETTING_NAMES).map(([key, name]) => data[key] != null && name)); return text ? text[0].toUpperCase() + text.slice(1) : 'As in a new game'; })],
  ];
}
