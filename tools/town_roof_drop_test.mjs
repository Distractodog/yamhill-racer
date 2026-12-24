// Vehicles on the trial town looks' roofs: car, bike, tank, glider, prop plane, fighter and helicopter let down onto
// gables, hips, roofs of several wings, barns, barns with a kinked roof, ridge vents and roofs behind raised fronts.
//   node tools/town_roof_drop_test.mjs [look words]
// Never a NaN, a jump over 2 m in a step, or a centre under the drawn roof; wheels on the drawn roof (dormers and
// chimneys left out: not solid). "now" = the same drops on today's houses, for comparison only.
// A helicopter hovers with its skids touching on slopes over 20 degrees (heli.js), so it is let down astride the ridge.
// UNDER: a car let down half over the step between two roofs dips this far for a tenth of a second and comes back.
import { loadTile, W as WJ } from './lib/disktile.mjs';
import { makeWorld } from '../game/src/data.js';
import { inPoly, edges } from '../game/src/campus.js';
import { townMeshes } from '../game/src/campusmodel.js';
import { floorOf } from '../game/src/townbuild.js';
import { farmFinder, footprintMeshes, planFootprint, roadContext, streetGrid } from '../game/src/townmodel.js';
import { drawTown } from '../game/src/townlooks.js';
import { planRoofs, setTownLook } from '../game/src/townroofs.js';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { Bike } from '../game/src/bike.js';
import { Jet } from '../game/src/jet.js';
import { Heli } from '../game/src/heli.js';
import { Glider } from '../game/src/glider.js';
import { applyVehicleType } from '../game/src/vehicletypes.js';

const DT = 1 / 120, words = process.argv.slice(2), PER = 3, UNDER = .5, W = makeWorld(WJ), town = [];
for (const name of ['10_-6', '5_0', '7_1']) { const td = await loadTile(name); W.add(td); town.push({ td, roads: roadContext(td.renderRoads), street: streetGrid(td.renderRoads), roleOf: farmFinder(td.buildings, streetGrid(td.renderRoads)) }); }
const AIR = new Set(['fighter', 'prop', 'helicopter']);
function make(kind) {
  if (kind === 'bike') return new Bike(W);
  if (kind === 'helicopter') return new Heli(W);
  if (kind === 'fighter' || kind === 'prop') { const j = new Jet(W); if (kind === 'prop') applyVehicleType(j, 'prop'); return j; }
  const c = new Car(W, { ...TUNING_DEFAULTS }); if (kind === 'tank') applyVehicleType(c, 'tank');
  return c;
}
function trisOf(g) {
  const p = g.attributes.position.array, ix = g.index?.array || Uint32Array.from({ length: p.length / 3 }, (_, i) => i), out = [];
  for (let i = 0; i < ix.length; i += 3) { const [a, b, c] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3], ux = p[b] - p[a], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vz = p[c + 2] - p[a + 2], det = ux * vz - uz * vx; if (Math.abs(det) > 1e-4) out.push([p[a], p[a + 2], p[a + 1], ux, uz, vx, vz, det, p[b + 1] - p[a + 1], p[c + 1] - p[a + 1]]); }
  return out;
}
const drawn = new Map();
function top(o, x, z) {
  if (!drawn.has(o.b)) {
    let g; if (!o.shape) g = footprintMeshes(o.plan, o.td.terrainAt, o.street).near;
    else { const m = townMeshes(o.plan.parts); drawTown(o.plan, m, o.floor, o.td.terrainAt, o.street, look, o.role, true); g = m.geometry(); }
    drawn.set(o.b, trisOf(g));
  }
  let best = -Infinity;
  for (const [ax, az, y, ux, uz, vx, vz, det, uy, vy] of drawn.get(o.b)) { const dx = x - ax, dz = z - az, s = (dx * vz - dz * vx) / det, t = (ux * dz - uz * dx) / det; if (s >= -1e-5 && t >= -1e-5 && s + t <= 1 + 1e-5) best = Math.max(best, y + s * uy + t * vy); }
  return best;
}
const edgeDist = (pts, x, z) => Math.min(...edges(pts).map(e => { const s = Math.max(0, Math.min(e.L, (x - e.p[0]) * e.ux + (z - e.p[1]) * e.uz)); return Math.hypot(x - e.p[0] - e.ux * s, z - e.p[1] - e.uz * s); }));

function fly(o, others, kind, x, z, yaw, { above = 2, speed = 0, secs = 6 } = {}) {
  const v = make(kind), y0 = top(o, x, z), r = { jump: 0, under: 0, off: 0, contacts: 0, worst: 0, nan: false, crashed: false };
  v.reset(x, z, yaw); v.pos.set(x, y0 + (kind === 'helicopter' ? 5 : AIR.has(kind) ? v.air.gearH + .4 : above), z);
  let glide = null;
  if (kind === 'helicopter') { v.toAir(); v.rotor = 1; v.throttle = 1; v.idleT = 0; } else if (AIR.has(kind)) { v.mode = 'air'; v.gear = 1; v.airTime = 1; v.throttle = 0; }
  if (kind === 'glider') { glide = new Glider(v, {}); v.pos.y = y0 + 9; }
  v.vel.set(Math.sin(yaw) * speed, -1.5, Math.cos(yaw) * speed); v.savePrev(); glide?.deploy();
  const inp = { throttle: 0, brake: 0, steer: 0, handbrake: false, jet: { thr: kind === 'helicopter' ? -.45 : 0, pitch: 0, roll: 0, yaw: 0 } }, last = v.pos.clone();
  for (let i = 0; i < secs / DT; i++) {
    const wreck = v.mode === 'crashed'; v.savePrev(); v.step(DT, inp); const p = v.pos;
    if (![p.x, p.y, p.z].every(Number.isFinite)) { r.nan = true; break; }
    if (wreck || v.mode === 'crashed') { r.crashed = true; break; }
    r.jump = Math.max(r.jump, last.distanceTo(p)); last.copy(p);
    for (const b of others) if (inPoly(b.b.pts, p.x, p.z)) r.under = Math.max(r.under, top(b, p.x, p.z) - p.y);
    for (const w of v.wheels) {
      if (!w.contact) continue; const c = w.contactPoint;
      for (const b of others) { const t = top(b, c.x, c.z); if (t < W.terrainAt(c.x, c.z) + 1 || Math.abs(t - c.y) > 1.5 || edgeDist(b.b.pts, c.x, c.z) < .45) continue; r.contacts++; const d = Math.abs(t - c.y); if (d > .05) r.off++; r.worst = Math.max(r.worst, d); }
    }
    if (o.watch) o.watch(v);
  }
  r.end = [v.pos.x, v.pos.y, v.pos.z]; r.on = inPoly(o.b.pts, v.pos.x, v.pos.z) && v.pos.y > top(o, v.pos.x, v.pos.z) - .1;
  return r;
}

let look = null, bad = 0; const KINDS = ['car', 'bike', 'tank', 'glider', 'prop', 'fighter', 'helicopter'];
for (look of ['now', 'a', 'b']) {
  setTownLook(look); drawn.clear(); const all = [], groups = {};
  for (const T of town) for (const b of T.td.buildings) {
    if (b.campusPart || b.landmarkPart || b.roofBuilding || !(b.pts?.length > 2)) continue;
    const plan = planFootprint(b, T.roads), floor = floorOf(plan.parts[0].pts, T.td.terrainAt), role = T.roleOf(b), o = { b, ...T, plan, floor, role, x: b.pts[0][0], z: b.pts[0][1] }; all.push(o);
    if (plan.kind === 'church') continue;
    const put = (name, R) => { const g = groups[name] ??= []; if (g.length < 400) g.push({ o, R }); };
    if (look === 'now') { const p = plan.parts[0]; if (p.roof.type !== 'flat' && plan.kind === 'house') put('house ' + p.roof.type, null); continue; }
    o.shape = planRoofs(plan, floor, T.street, look, role); const p = o.shape.parts[0], R = p.roofs?.[0], s = o.shape.sort;
    if (R && R.W > 7 && R.L > 7) put(s === 'barn' ? 'barn ' + R.shape : s === 'homes' ? p.roofs.length > 1 ? 'wings' : 'house ' + R.shape : s, R);
    if (p.tops[0]) put('with ' + p.tops[0].kind, R);
    if (!p.roofs && o.shape.front.rim && s !== 'homes') put('raised front ' + s, null);
  }
  for (const [name, list] of Object.entries(groups)) {
    if (words.length && !words.some(w => (look + ' ' + name).includes(w))) continue;
    const pickd = Array.from({ length: Math.min(PER, list.length) }, (_, i) => list[Math.floor((i + .5) * list.length / Math.min(PER, list.length))]), line = [];
    for (const kind of KINDS) {
      const sum = { n: 0, landed: 0, contacts: 0, off: 0, worst: 0, under: -9, jump: 0, fail: '' };
      for (const { o, R } of pickd) {
        const others = all.filter(q => Math.hypot(q.x - o.x, q.z - o.z) < 70); if (!others.includes(o)) others.push(o);
        let x, z, yaw = 0, opt = {};
        if (R) { [x, , z] = R.at(R.L * (kind === 'helicopter' ? .25 : .4), R.W * (kind === 'helicopter' ? .5 : .27), 0); yaw = Math.atan2(R.ux, R.uz); }
        else if (o.shape) {               // on the flat roof, driving at the raised front
          const f = o.shape.front, q = o.shape.parts.find(p => p.walls.includes(f)); let d = 5; const at = d => [f.p[0] + f.ux * f.L * .4 - f.ox * d, f.p[1] + f.uz * f.L * .4 - f.oz * d];
          while (d < 12 && inPoly(q.part.pts, ...at(d + 5))) d++; [x, z] = at(d); if (!inPoly(o.b.pts, x, z)) continue; yaw = Math.atan2(f.ox, f.oz); opt = kind === 'glider' ? {} : { speed: AIR.has(kind) ? 3 : 14, above: 1 };
        } else { const P = o.plan.parts[0].pts; x = (P[0][0] + P[2][0]) / 2 * .6 + P[0][0] * .2 + P[1][0] * .2; z = (P[0][1] + P[2][1]) / 2 * .6 + P[0][1] * .2 + P[1][1] * .2; yaw = Math.atan2(P[1][0] - P[0][0], P[1][1] - P[0][1]); }
        const r = fly(o, others, kind, x, z, yaw, opt);
        sum.n++; if (r.contacts > 10) sum.landed++; sum.contacts += r.contacts; sum.off += r.off; sum.worst = Math.max(sum.worst, r.worst); sum.under = Math.max(sum.under, r.under); sum.jump = Math.max(sum.jump, r.jump);
        if (r.nan || r.jump > 2 || r.under > UNDER) sum.fail += ` ${r.nan ? 'NaN' : r.jump > 2 ? 'jump ' + r.jump.toFixed(1) : 'under ' + r.under.toFixed(2)} at ${o.b.pts[0].map(Math.round)}`;
        if (!R && o.shape && !AIR.has(kind) && kind !== 'glider' && !r.on) sum.fail += ` went through or over the front at ${o.b.pts[0].map(Math.round)}`;
      }
      if (sum.fail && look !== 'now') bad++;
      line.push(`${!sum.fail ? 'ok  ' : look === 'now' ? 'note' : 'FAIL'} ${look} ${name}: ${kind}`.padEnd(46) + ` landed ${sum.landed}/${sum.n}, contacts ${sum.contacts}, over 5 cm ${(100 * sum.off / Math.max(1, sum.contacts)).toFixed(1)}%, worst ${(sum.worst * 100).toFixed(0)} cm, step ${sum.jump.toFixed(2)} m${sum.fail}`);
    }
    console.log(line.join('\n'));
  }
}
console.log(bad ? `${bad} FAILED` : 'PASS vehicles on the trial town roofs'); process.exitCode = bad ? 1 : 0;
