// The seeing and reading options: saved values, damaged data, colours that stay apart for color-blind eyes (Machado 2009
// simulation), medal letters, the shake factor in the camera code.   node tools/comfort_test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { comfort, onComfort, readComfort, setComfort, signal } from '../game/src/comfort.js';
import { MEDAL_ICON, MEDALS } from '../game/src/medals.js';
const store = (v = {}) => ({ v, getItem: k => v[k] ?? null, setItem: (k, x) => { v[k] = x; }, removeItem: k => { delete v[k]; } });
const usual = { clear: false, text: 1, shake: 1, calm: null }, KEY = 'yr-comfort-1';
for (const bad of ['{', 'null', '7', '[]', '{"clear":"yes","text":9,"shake":"x"}', '{"text":-1,"shake":null}']) assert.deepEqual(readComfort(store({ [KEY]: bad })), usual, bad);
assert.deepEqual(readComfort(store({ [KEY]: '{"clear":true,"text":1.3,"shake":-4}' })), { clear: true, text: 1.3, shake: 0, calm: null });
assert.deepEqual(readComfort({ getItem() { throw Error('blocked'); } }), usual);
const s = store(), seen = []; const stop = onComfort(c => seen.push({ ...c }));
setComfort({ shake: .4 }, s); setComfort({ text: 1.5, clear: true }, s); assert.equal(s.v[KEY], '{"clear":true,"text":1.5,"shake":0.4}'); assert.deepEqual(seen.at(-1), { clear: true, text: 1.5, shake: .4, calm: null });
setComfort({ text: 77, shake: 9 }, s); assert.equal(comfort.text, 1); assert.equal(comfort.shake, 1);

const lin = c => (c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4), f = t => (t > .008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
const SEEN = { usual: [1, 0, 0, 0, 1, 0, 0, 0, 1], protan: [.152286, 1.052583, -.204868, .114503, .786281, .099216, -.003882, -.048116, 1.051998],
  deutan: [.367322, .860646, -.227968, .280085, .672501, .047413, -.01182, .04294, .968881], tritan: [1.255528, -.076749, -.178779, -.078411, .930809, .147602, .004733, .691367, .3039] };
function lab(hex, m) {
  const v = [1, 3, 5].map(i => lin(parseInt(hex.slice(i, i + 2), 16) / 255)), [r, g, b] = [0, 3, 6].map(i => Math.min(1, Math.max(0, m[i] * v[0] + m[i + 1] * v[1] + m[i + 2] * v[2])));
  const x = f((.4124 * r + .3576 * g + .1805 * b) / .9505), y = f(.2126 * r + .7152 * g + .0722 * b), z = f((.0193 * r + .1192 * g + .9505 * b) / 1.089); return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
}
const worst = pairs => Math.min(...Object.values(SEEN).flatMap(m => pairs.map(([a, b]) => Math.hypot(...lab(signal(a), m).map((v, i) => v - lab(signal(b), m)[i])))));
const pairs = [['next', 'later'], ['next', 'finish'], ['later', 'finish'], ['start', 'later'], ['start', 'finish'], ['next', 'way']];
const clear = worst(pairs), letters = MEDALS.map(m => MEDAL_ICON[m]); assert(clear > 25, `closest pair ${clear}`); assert.equal(new Set(letters).size, 3);
setComfort({ clear: false }, s); assert.equal(s.v[KEY], undefined, 'all usual: nothing saved'); const before = worst(pairs); assert(before < clear); assert.equal(signal('next'), '#35e0ff'); assert.match(MEDAL_ICON.gold, /medal gold/); stop();
const main = readFileSync(new URL('../game/src/main.js', import.meta.url), 'utf8'); for (const line of main.split('\n').filter(l => /Math\.sin\(shakeT/.test(l))) assert(/shakeScale/.test(line) || /\* amp/.test(line), line);
console.log(`PASS: saved options, damaged data; closest pair of colours for any eye ${clear.toFixed(0)} (usual colours ${before.toFixed(0)}); letters ${letters.join(' ')}`);
