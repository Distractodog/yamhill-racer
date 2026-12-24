// The fast-wheel pictures (wheelblur.js) of every car and bike and wheel style: the smeared ones hold exactly the light of the
// sharp one, nothing uneven is left at speed, wheels one can see into stay open and get their spokes back, and it is quick to make.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { VEHICLE_TYPES } from '../game/src/vehicletypes.js';
import { paintedModel } from '../game/src/cosmetics.js';
import { bakeParts } from '../game/src/mp/remotes.js';
import { wheelLook, smearLevel } from '../game/src/wheelblur.js';
const NA = 128, NR = 24, L = 6; let made = 0; const times = [];
const row = (p, l, j) => { const m = Array(5).fill(0); for (let i = 0; i < NA; i++) { const o = ((l * NR + j) * NA + i) * 4; for (let q = 0; q < 3; q++) m[q] += (p.paint[o + q] / 255) ** 2 / NA; m[3] += p.shape[o] / 255 / NA; m[4] += p.paint[o + 3] / 255 / NA; } return m; };
for (const kind of ['car', 'bike']) for (const { id } of VEHICLE_TYPES[kind]) for (const style of ['factory', 'sport', 'rally']) for (const remote of [false, true]) {
  const model = paintedModel(kind, { wheels: '#c02020', wheelStyle: style }, id), name = `${kind}/${id}/${style}${remote ? '/remote' : ''}`; if (remote) bakeParts(model);
  const from = performance.now(), looks = model.userData.wheels.map(g => wheelLook(g)); times.push(performance.now() - from);
  if (style === 'factory' && !remote) console.log(name, looks.map(w => w.sides.map(p => p ? `${p.R.toFixed(2)}${p.open ? ' open' : ''}` : '-').join(' | ')).join('   '), 'spokes', looks.map(w => w.spokes.length).join());
  if (style === 'factory' && id !== 'tank') assert(looks.every((w, i) => w.sides[kind === 'bike' || model.userData.wheels[i].holder.position.x > 0 ? 1 : 0]), `${name}: every outer face`);
  for (const [i, w] of looks.entries()) {
    for (const p of w.sides) if (p) {
      made++; const span = Array(NR).fill(0);
      for (let j = 0; j < NR; j++) { const a = row(p, 0, j); for (let l = 1; l < L; l++) row(p, l, j).forEach((v, q) => assert(Math.abs(v - a[q]) < .012, `${name}: radius ${j}, smear ${l}, channel ${q}: ${a[q].toFixed(3)} → ${v.toFixed(3)}`)); }
      for (const l of [L - 2, L - 1]) for (let j = 0; j < NR; j++) for (let q = 0; q < 4; q++) { let lo = 1, hi = 0; for (let k = 0; k < NA; k++) { const b = p.paint[((l * NR + j) * NA + k) * 4 + q] / 255, v = q < 3 ? b * b : b; lo = Math.min(lo, v); hi = Math.max(hi, v); } span[j] = Math.max(span[j], (hi - lo) * (l === L - 1 ? 8 : 1)); }
      assert(Math.max(...span) < .16, `${name}: no spokes left at speed (${Math.max(...span).toFixed(3)})`);
    }
    if ((kind === 'bike' || id === 'sports') && style === 'factory') {
      assert(w.spokes.length, `${name}: its spokes make way`); const [geo, stay] = w.spokes[0]; w.hide(true); assert.equal(geo.drawRange.count, stay); assert(stay > 0 && stay < geo.index.count);
      w.hide(false); assert.equal(geo.drawRange.count, Infinity); assert.equal(wheelLook(model.userData.wheels[i]), w, 'made once');
    }
  }
}
for (let h = 0, was = -1; h < .8; h += .01) { const l = smearLevel(h); assert(l >= was && l <= L - 1); was = l; }
// a new wheel style means a new picture
{ const model = paintedModel('car', { wheels: '#c02020' }, 'hatch'), g = model.userData.wheels[0], a = wheelLook(g); g.spin.children.at(-1).visible = true; assert.notEqual(wheelLook(g), a); }
const mid = times.sort((p, q) => p - q)[times.length >> 1]; assert(mid < 100, `slow: ${mid.toFixed(0)} ms for one vehicle`);
console.log(`PASS wheel blur: ${made} pictures, ${mid.toFixed(1)} ms per vehicle`);
