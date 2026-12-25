// YR_ASSETS=<map> node tools/repair_borders_drive.mjs   Car and bike over every place that repair_borders.py mends, both
// ways at 60 and 200 km/h, with the trees taken away: only ground and road count. Prints the hardest knock (m/s², over
// 1/30 s), seconds in the air and how far the vehicle sank below the ground. `left`: it slid off a bend there.
// "did not arrive": stuck on the natural hillside, the same with and without the repair.
// --check: fails on a hole or a height step in ground or road of more than 35 cm within 10 cm.
import assert from 'node:assert/strict';
import { makeWorld } from '../game/src/data.js';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { Bike } from '../game/src/bike.js';
import { W, loadTile } from './lib/disktile.mjs';

const check = process.argv.includes('--check'), world = makeWorld(W), tiles = new Map();
const load = async n => { if (!tiles.has(n)) { const t = await loadTile(n); tiles.set(n, t); world.add(t); } return tiles.get(n); };
// the centre of a drawn road: from a to b, along square after square
async function along(cls, hw, a, b, ...names) {
  const pts = [];
  for (const n of names) for (const r of (await load(n)).renderRoads) if (r.osm === cls && r.hw === hw)
    for (let i = 0; i < r.n; i++) pts.push([r.x[i], r.z[i], r]);
  const path = [a]; let at = a;
  for (let k = 0; k < 400 && Math.hypot(at[0] - b[0], at[1] - b[1]) > 4; k++) {
    let best = null;
    for (const p of pts) { const d = Math.hypot(p[0] - at[0], p[1] - at[1]), on = path.length > 1 ? (p[0] - at[0]) * (at[0] - path.at(-2)[0]) + (p[1] - at[1]) * (at[1] - path.at(-2)[1]) : (p[0] - at[0]) * (b[0] - at[0]) + (p[1] - at[1]) * (b[1] - at[1]);
      if (d > 1.2 && d < 6 && on > 0 && (!best || d < best[0])) best = [d, p]; }
    assert(best, `road ${cls} ends at ${at}`); at = [best[1][0], best[1][1]]; path.push(at);
  }
  return path;
}
const line = (a, b) => { const n = Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 2); return Array.from({ length: n + 1 }, (_, i) => [a[0] + (b[0] - a[0]) * i / n, a[1] + (b[1] - a[1]) * i / n]); };
const squares = ['4_-15', '5_-15', '4_-14', '5_-14', '7_-20', '7_-19', '6_-20', '6_-19', '5_9', '5_10', '10_-20', '10_-19', '16_-6', '17_-6', '16_-5', '17_-5', '22_0', '22_1', '23_-14', '24_-14', '-17_-8', '-17_-7'];
for (const n of squares) await load(n);
const first = (n, cls, hw, x, z) => { let best = null; for (const r of tiles.get(n).renderRoads) if (r.osm === cls && r.hw === hw) for (let i = 0; i < r.n; i++) { const d = Math.hypot(r.x[i] - x, r.z[i] - z); if (!best || d < best[0]) best = [d, [r.x[i], r.z[i]]]; } return best[1]; };
const road = (cls, hw, A, B, ...n) => along(cls, hw, first(n[0], cls, hw, ...A), first(n.at(-1), cls, hw, ...B), ...n);
const places = [
  ['track 9000,-29030 along', await road('track', 6, [9027, -28950], [9012, -29089], '5_-14', '5_-15')],
  ['track 9000,-29035 across the border', line([8994, -29035], [9020, -29035])],
  ['dip 13180,-39013 along', await road('unclassified', 6.5, [13225, -38958], [13120, -39062], '7_-19', '7_-20')],
  ['stray 13160,-39000', line([13160, -38960], [13160, -39040])],
  ['stray 12752,-39000', line([12752, -38960], [12752, -39030])],
  ['stray 10068,19000', line([10068, 18965], [10068, 19035])],
  ['stray 20579,-39000', line([20579, -38965], [20579, -39035])],
  ['stray 33000,-11018', line([32972, -11018], [33024, -11018])],
  ['stray 33000,-10994', line([32972, -10994], [33024, -10994])],
  ['sliver 43020,1000', line([43019.8, 965], [43019.8, 1035])],
  ['sidewalk 47000,-28870', line([46985, -28855], [47012, -28885])],
  ['tracks -34570,-15000', line([-34722, -14970], [-34714, -15030])],
];
world.treesNear = () => []; world.buildingsNear = () => [];
const DT = 1 / 120, bad = [];
function drive(make, route, kmh) {
  const v = make(); v.wind = null;
  const [x, z] = route[0], [x1, z1] = route[Math.min(3, route.length - 1)], yaw = Math.atan2(x1 - x, z1 - z);
  v.reset(x, z, yaw); for (let i = 0; i < 60; i++) v.step(DT, { throttle: 0, brake: 0, steer: 0, handbrake: false });
  v.vel.x = Math.sin(yaw) * kmh / 3.6; v.vel.z = Math.cos(yaw) * kmh / 3.6;
  let target = 1, air = 0, knock = 0, hole = 0, last = []; const [ex, ez] = route.at(-1);
  for (let i = 0; i < 120 * 12; i++) {
    while (target < route.length - 1 && Math.hypot(route[target][0] - v.pos.x, route[target][1] - v.pos.z) < 5 + kmh / 25) target++;
    if (Math.hypot(ex - v.pos.x, ez - v.pos.z) < 6) return { done: true, air: +air.toFixed(2), knock: +knock.toFixed(1), hole: +hole.toFixed(2) };
    const q = v.quat, h = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
    const d = Math.atan2(route[target][0] - v.pos.x, route[target][1] - v.pos.z) - h, steer = Math.max(-1, Math.min(1, -2.5 * Math.atan2(Math.sin(d), Math.cos(d))));
    v.step(DT, { throttle: Math.max(0, Math.min(1, (kmh / 3.6 - v.vel.length()) * .5)), brake: 0, steer, handbrake: false });
    if (![v.pos.x, v.pos.y, v.pos.z].every(Number.isFinite)) return { done: false, why: 'lost' };
    const off = Math.min(...route.map(p => Math.hypot(p[0] - v.pos.x, p[1] - v.pos.z)));
    if (off > 9) return { done: false, left: [Math.round(v.pos.x), Math.round(v.pos.z)], air: +air.toFixed(2), knock: +knock.toFixed(1), hole: +hole.toFixed(2) };
    if (!v.grounded) air += DT;
    last.push(v.vel.y); if (last.length > 4) knock = Math.max(knock, Math.abs(v.vel.y - last.shift()) * 30);
    hole = Math.max(hole, world.heightAt(v.pos.x, v.pos.z) - v.pos.y);
  }
  return { done: false, why: 'did not arrive', air: +air.toFixed(2), knock: +knock.toFixed(1) };
}
// what a wheel stands on, every 10 cm along the route: the biggest height step between two samples
function stepAlong(route) {
  let max = 0, at = null, before = null;
  for (let k = 1; k < route.length; k++) { const [a, b] = [route[k - 1], route[k]], n = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / .1));
    for (let i = 0; i < n; i++) { const x = a[0] + (b[0] - a[0]) * i / n, z = a[1] + (b[1] - a[1]) * i / n, y = world.heightAt(x, z);
      if (before !== null && Math.abs(y - before) > max) { max = Math.abs(y - before); at = [x, z]; } before = y; } }
  return [+max.toFixed(2), at?.map(v => +v.toFixed(1))];
}
for (const [name, route] of places) {
  const [step, at] = stepAlong(route); console.log(`${name}: biggest step ${step} m at ${at}`);
  for (const [kind, make] of [['car', () => new Car(world, { ...TUNING_DEFAULTS })], ['bike', () => new Bike(world)]]) for (const kmh of [60, 200]) {
    const runs = [route, route.toReversed()].map(r => drive(make, r, kmh));
    console.log(`   ${kind} ${kmh}: ` + runs.map(r => JSON.stringify(r)).join('  '));
    if (runs.some(r => r.why === 'lost' || r.hole > .5)) bad.push(`${name} ${kind} ${kmh}`);
  }
  if (step > .35) bad.push(`${name}: step ${step}`);
}
if (check) { assert.deepEqual(bad, []); console.log('PASS'); } else if (bad.length) console.log('faults', bad);
