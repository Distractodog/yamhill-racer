// The new things in front of the campus buildings are solid (campusplan.js): car, bike and tank driven at the low walls, the
// piers, over the beds, at the hedge, the trees, the steps and the Gym's canopy, then set down on top of them; a helicopter
// landing there. Every run: no NaN, no jump of more than 1 m in a step, never inside a solid for half a second
// (tipping off a narrow one it may sink in for a moment), and able to drive (fly) away.
//   node tools/campus_solid_test.mjs [words] [--table]      about 20 s
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { makeWorld, makeTileData } from '../game/src/data.js';
import { readTileData } from '../game/src/tilepack.js';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { Bike } from '../game/src/bike.js';
import { Heli } from '../game/src/heli.js';
import { applyVehicleType } from '../game/src/vehicletypes.js';
import { CAMPUS, partPts, inPoly } from '../game/src/campus.js';
import { toWorld, BED, HEDGE, PLAZA, STEPS, CANOPY, PLANTED, ENTRANCE, bankSteps } from '../game/src/campusplan.js';
const A = 'game/assets/', WJ = JSON.parse(fs.readFileSync(A + 'world.json')), DT = 1 / 120;
const ab = f => { const b = fs.readFileSync(A + 'tiles/0_0/' + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const data = await readTileData(async f => ab(f), WJ.packed);
const newWorld = () => { const W = makeWorld(WJ); W.add(td); return W; }, td = makeTileData(WJ, 0, 0, data);
const words = process.argv.slice(2).filter(a => !a.startsWith('--')), table = process.argv.includes('--table');
const solids = CAMPUS.filter(b => b.with).flatMap(b => b.parts.map(p => ({ name: p.name, pts: partPts(p), top: b.floor + (p.dy || 0) + p.h, bottom: b.elevated ? b.floor : -Infinity })));
const make = (kind, W) => { if (kind === 'heli') return new Heli(W); const v = kind === 'bike' ? new Bike(W) : new Car(W, { ...TUNING_DEFAULTS }); if (kind === 'tank') applyVehicleType(v, 'tank'); return v; };
const { U, N } = ENTRANCE, yawOf = (du, dn) => Math.atan2(U[0] * du + N[0] * dn, U[1] * du + N[1] * dn);
const idle = () => ({ throttle: 0, brake: 0, steer: 0, handbrake: false, jet: { thr: 0, pitch: 0, roll: 0, yaw: 0 } });
function run(v, secs, ctl, out) {
  const inp = idle();
  for (let i = 0; i < secs / DT; i++) {
    const { x, y, z } = v.pos; Object.assign(inp, idle()); ctl(inp, i * DT, v); v.savePrev(); v.step(DT, inp); const p = v.pos;
    assert([p.x, p.y, p.z, v.vel.x, v.vel.y, v.vel.z, v.quat.w].every(Number.isFinite), 'NaN');
    out.jump = Math.max(out.jump, Math.hypot(p.x - x, p.y - y, p.z - z) - v.vel.length() * DT * 1.5); out.hit = Math.max(out.hit, v.hit || 0);
    const s = solids.find(s => p.y > s.bottom && s.top - p.y > 0.3 && inPoly(s.pts, p.x, p.z)); out.now = s ? (out.now || 0) + 1 : 0; if (out.now > out.inside) { out.inside = out.now; out.in = s.name; }
  }
}
const plan = v => { const dx = v.pos.x - ENTRANCE.at[0], dz = v.pos.z - ENTRANCE.at[1]; return [dx * U[0] + dz * U[1], dx * N[0] + dz * N[1]]; };
const moved = (v, from) => Math.hypot(v.pos.x - from[0], v.pos.z - from[1]);
// backwards, forwards, and both with the wheel turned: one of them has to get it 6 m away
function leave(v, out) {
  const at = [v.pos.x, v.pos.z];
  const upright = () => { const q = v.quat; if (v.fallen || 1 - 2 * (q.x * q.x + q.z * q.z) < 0.5) { v.reset(v.pos.x, v.pos.z, v.heading()); out.flipped = true; } };      // on its side after a crash: the F key
  for (const [t, b, s] of [[0, 1, 0], [1, 0, 0], [0, 1, 1], [1, 0, 1], [0, 1, -1], [1, 0, -1]]) { upright(); run(v, 2.5, i => { i.throttle = t; i.brake = b; i.steer = s; }, out); if (moved(v, at) > 6) return true; }
  // to and fro, turning toward the road, then to either side, as a driver would
  for (const want of [yawOf(0, 1), yawOf(1, 0.3), yawOf(-1, 0.3)]) {
    const off = () => Math.atan2(Math.sin(want - v.heading()), Math.cos(want - v.heading()));
    for (let k = 0; k < 10; k++) { upright(); run(v, 1.5, i => { const s = Math.max(-1, Math.min(1, off() * 2)); i[k % 2 ? 'throttle' : 'brake'] = 0.7; i.steer = k % 2 ? s : -s; }, out); if (moved(v, at) > 6) return true; } }
  return false;
}
let bad = 0, count = 0;
function report(name, out, v, goals) {
  const f = [[out.jump < 1, `jumps ${out.jump.toFixed(2)} m`], [out.inside < 60, `inside a ${out.in} for ${(out.inside / 120).toFixed(1)} s`], ...goals].filter(g => !g[0]).map(g => g[1]); count++;
  const [u, n] = plan(v); if (f.length) bad++;
  if (f.length || table) console.log(f.length ? 'FAIL' : 'ok  ', name.padEnd(48), `hit ${out.hit.toFixed(1).padStart(5)} m/s  ends u ${u.toFixed(1)} n ${n.toFixed(1)}`, out.flipped ? '(F)' : '', f.join('; '));
}
const gym = ([x, z]) => { const dx = x - ENTRANCE.at[0], dz = z - ENTRANCE.at[1]; return [dx * U[0] + dz * U[1], dx * N[0] + dz * N[1]]; };
const [firU, firN] = PLANTED[1], [leafU, leafN] = PLANTED[4], mid = (BED.n1 + BED.brick.n0) / 2;
// name: [from u, n], [to u, n], then: 'stop' = must not get past `to` by more than 1.5 m, 'pass' = must get there, 'any',
// 'over' = may fly over it (the grass bank throws a fast car into the air) or bounce off, but not go through it
const AT = {
  'curved wall': [[22, 21], [9.2, 8.6], 'stop'], 'pier': [[BED.pier.u, BED.pier.n + 8.5], [BED.pier.u, BED.pier.n], 'stop'], 'pier over the bank': [[BED.pier.u, 37], [BED.pier.u, BED.pier.n], 'over'], 'brick wall from the plaza': [[-1.5, 13], [4.2, 8], 'stop'],
  'over the bed': [[24, 1.5], [7.5, 4.7], 'any'], 'hedge': [[34, 9], [34, HEDGE.n], 'any'], 'hedge end': [[8 + HEDGE.u1, HEDGE.n], [HEDGE.u1 - 3, HEDGE.n], 'any'],
  'fir': [[firU - 6, firN + 16], [firU, firN], 'any'], 'leafy tree': [[leafU, leafN + 14], [leafU, leafN], 'any'],
  'steps to the doors': [[0, 19], [0, STEPS.out], 'any'], 'into the plaza': [[0, 19], [0, PLAZA.from + 3.5], 'pass'],
  'bank steps up': [bankSteps.at(bankSteps.length + 8), bankSteps.at(-3), 'pass'], 'bank steps down': [bankSteps.at(-3), bankSteps.at(bankSteps.length + 3), 'pass'],
  'Gym canopy post': [gym([CANOPY.x + 2.35, CANOPY.z + 15]), gym([CANOPY.x + 2.35, CANOPY.z + 2.95]), 'stop'], 'under the Gym canopy': [gym([CANOPY.x, CANOPY.z + 15]), gym([CANOPY.x, CANOPY.z + 2.4]), 'pass'],
};
const want = n => !words.length || words.some(w => n.includes(w));
for (const [thing, [a, b, rule]] of Object.entries(AT)) for (const kind of ['car', 'bike', 'tank']) for (const kmh of thing === 'bank steps up' ? [50] : rule === 'pass' ? [18] : [18, 60, 160]) {
  const name = `${kind} ${kmh} km/h: ${thing}`; if (!want(name)) continue;
  const v = make(kind, newWorld()), out = { jump: 0, inside: 0, hit: 0 }, yaw = yawOf(b[0] - a[0], b[1] - a[1]), L = Math.hypot(b[0] - a[0], b[1] - a[1]), ms = kmh / 3.6;
  v.reset(...toWorld(...a), yaw); run(v, 0.5, i => { i.handbrake = true; }, { jump: 0, hit: 0, inside: 0 });
  v.vel.set(Math.sin(yaw) * ms, 0, Math.cos(yaw) * ms);
  let far = -Infinity, struck = null, through = false; const top = Math.max(...solids.filter(s => inPoly(s.pts, ...toWorld(...b))).map(s => s.top));
  const along = () => { const [u, n] = plan(v), s = ((u - a[0]) * (b[0] - a[0]) + (n - a[1]) * (b[1] - a[1])) / L - L, side = Math.abs((u - a[0]) * (b[1] - a[1]) - (n - a[1]) * (b[0] - a[0])) / L;
    if (far < 0 && s >= 0 && side < 1.2 && v.pos.y - 0.2 < top) through = true; if (v.hit > 2) struck ??= s; far = Math.max(far, s); };
  const secs = rule === 'pass' ? L / 4 + 6 : L / ms + 1.5; let done = false;
  run(v, secs, i => { along(); done ||= far > -0.3; if (rule === 'pass' && done) i.handbrake = true; else i.throttle = v.vel.length() < ms ? (rule === 'pass' ? 1 : 0.6) : 0; }, out);
  // going through: the centre crosses the middle of the thing, straight on, without being above it
  // `stop`: it has to hit that very thing, and the centre never gets more than a metre past the middle of the thing
  report(name, out, v, [[!/stop|over/.test(rule) || !through, 'goes through it'], [rule !== 'stop' || struck > (kind === 'tank' ? -5 : -4) && struck < 1, `first hits something ${struck?.toFixed(1)} m from it`], [rule !== 'stop' || far < 1, `drives through (${far.toFixed(1)} m past)`], [rule !== 'pass' || done || kind === 'tank' && /under|bank steps up/.test(thing),      // (too wide; too heavy for the bank, steps or lawn)
     `does not get there (${(-far).toFixed(1)} m short)`], [leave(v, out), 'cannot drive away']]);
}
// set down from 3 m on a grid over everything new, facing two ways; then drive away
const SPOTS = { plaza: [[0, 5], [0, 9]], steps: [[0, 1.2], [0, 3], [3.5, 2.5]], bed: [[5, 6], [5, 2], [-8, 6.5], [9, 1.5], [12.5, 2.5], [7.5, 4.7], [3.9, 8], [-9.4, 5.2]], hedge: [[24, HEDGE.n], [34, -5.9], [34, -4.6], [HEDGE.u1, -5.2], [26.5, -4]], 'Gym canopy': [gym([CANOPY.x, CANOPY.z + 1.7]), gym([CANOPY.x + 2.4, CANOPY.z + 3.4])], 'bank steps': [bankSteps.at(bankSteps.length / 2)] };
for (const [thing, spots] of Object.entries(SPOTS)) spots.forEach(([u, n], k) => { for (const kind of ['car', 'bike', 'tank', 'heli']) for (const turn of kind === 'heli' ? [0.4] : [0, 1.6]) {
  if (kind === 'heli' && !thing.startsWith('Gym') && (n < 5 || Math.hypot(Math.abs(u) - 4.5, n - 9.8) < 3)) continue;      // its rotor would hit the building or a flagpole there
  const name = `${kind} set down: ${thing} ${k + 1}${turn ? ' sideways' : ''}`; if (!want(name)) continue;
  const v = make(kind, newWorld()), out = { jump: 0, inside: 0, hit: 0 }, [x, z] = toWorld(u, n);
  v.reset(x, z, yawOf(0, 1) + turn);
  let floor = v.world.heightAt(x, z); for (const s of solids) if (inPoly(s.pts, x, z)) floor = Math.max(floor, s.top);
  v.pos.set(x, floor + 3, z); v.vel.set(0, -1, 0); v.savePrev();
  if (kind !== 'heli') { run(v, 2.5, () => {}, out); report(name, out, v, [[leave(v, out), 'cannot drive away']]); return; }
  v.toAir(); v.rotor = 1; v.throttle = 1; v.idleT = 0;
  run(v, 8, i => { i.jet.thr = -0.35; }, out); const crash = v.mode === 'crashed', y = v.pos.y; run(v, 5, i => { i.jet.thr = 1; }, out);
  report(name, out, v, [[!crash, 'crashed: ' + v.msg], [v.pos.y > y + 4 || v.mode !== 'ground', 'cannot take off']]);
} });
// new trees break and come back like the others
{ const W = newWorld(), [x, z] = toWorld(leafU, leafN); let id = null; W.treesNear(x, z, 1, (a, b, r, h, leafy, t) => { id = t; }); assert(id && W.breakTree(id, { dx: 1, dz: 0 }), 'a planted tree breaks'); let left = 0; W.treesNear(x, z, 1, () => { left++; }); assert.equal(left, 0); td.brokenTrees.clear(); }
console.log(`${bad ? 'FAIL' : 'PASS'}: ${count - bad} of ${count} runs`); process.exitCode = bad ? 1 : 0;
