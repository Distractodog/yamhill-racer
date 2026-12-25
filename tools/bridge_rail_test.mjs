// Solid bridge rails, truss frames and piers over every bridge of the map (bridgeplan.js, bridgerails.js). No browser.
//   node tools/bridge_rail_test.mjs [--part 0/40] [--v]     one part of 40 takes about 20 s; run five at a time
// From the deck into the rail on both sides at 12, 45 and 90 degrees with race car, truck, tank and dirt bike at
// 60/200/500/1000 km/h (realistic physics on every second bridge): nothing passes, nothing gets stuck, no launch.
// Then each pier head-on, and every road near a bridge (over it, under it, beside it): its lanes stay free.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { makeTileData, makeWorld } from '../game/src/data.js';
import { readTileData } from '../game/src/tilepack.js';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { Bike } from '../game/src/bike.js';
import { applyVehicleType } from '../game/src/vehicletypes.js';
import { realism } from '../game/src/realism.js';
import { bridgePlan, RAIL_TOP } from '../game/src/bridgeplan.js';

const arg = (name, d) => { const i = process.argv.indexOf(name); return i < 0 ? d : process.argv[i + 1]; };
const [part, parts] = arg('--part', '0/1').split('/').map(Number), verbose = process.argv.includes('--v');
const A = new URL('../game/assets/', import.meta.url), W = JSON.parse(fs.readFileSync(new URL('world.json', A)));
const read = f => { const b = fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const DT = 1 / 120, IDLE = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const SPEEDS = [60, 200, 500, 1000], ANGLES = [12, 45, 90], up = new THREE.Vector3();

let world = null;
const live = { kind: 'live' }, stub = new Proxy(live, { get: (_, k) => { const v = world?.[k]; return typeof v === 'function' ? v.bind(world) : v; }, has: (_, k) => k in world });
const vehicles = [['car', 'race'], ['car', 'truck'], ['car', 'tank'], ['bike', 'dirt']].map(([kind, type]) => {
  const v = kind === 'car' ? new Car(stub, { ...TUNING_DEFAULTS }) : new Bike(stub);
  applyVehicleType(v, type); v.damage && (v.damage.impact = () => {});
  // the height it rides at, settled on a flat road
  world = { heightAt: () => 0, terrainAt: () => 0, groundAt: () => 0, surfaceAt: () => 3, waterLevelAt: () => -Infinity, normalAt: (x, z, n) => n.set(0, 1, 0),
    treesNear() {}, buildingsNear: () => [], loadedAt: () => true, rampAt: () => 0, extent: [-1e4, -1e4, 1e4, 1e4], tiles: new Map() };
  v.reset(0, 0, 0); for (let i = 0; i < 240; i++) v.step(DT, IDLE);
  const low = v.pos.y + Math.min(...v.wheels.map(w => w.mount?.y ?? 0));
  return { v, type, low, ride: v.pos.y, half: v.half || { x: 1.2, front: 1.95, back: -1.95 } };
});
const out = { tiles: 0, bridges: 0, rails: 0, railMetres: 0, bareSides: 0, runs: 0, tooShort: 0, stacked: 0, hits: 0, missed: 0, piers: 0, pierRuns: 0, frames: 0, laneSamples: 0, tightLanes: 0, maxLift: 0, humps: 0, errors: [] };
const fail = m => { out.errors.push(m); if (verbose) console.log('FAIL', m); };

// did the middle go through a rail between two steps?
function crossed(rails, x0, z0, x1, z1, bottom) {
  for (const { a, b } of rails) {
    const ex = b[0] - a[0], ez = b[2] - a[2], dx = x1 - x0, dz = z1 - z0, det = dx * ez - dz * ex; if (Math.abs(det) < 1e-12) continue;
    const t = ((a[0] - x0) * ez - (a[2] - z0) * ex) / det, u = ((a[0] - x0) * dz - (a[2] - z0) * dx) / det;
    if (t >= 0 && t <= 1 && u >= 0 && u <= 1 && bottom < a[1] + (b[1] - a[1]) * u + RAIL_TOP) return true;
  }
  return false;
}
function start(o, x, z, yaw, y, kmh) {
  const { v } = o; v.reset(x, z, yaw);
  v.pos.y = y + o.ride; v.savePrev();
  v.fallen = false; v._railX = undefined;
  for (let i = 0; i < 12; i++) { v.step(DT, IDLE); v.pos.x = x; v.pos.z = z; }     // load the springs first
  v._railX = undefined; v.vel.set(Math.sin(yaw) * kmh / 3.6, 0, Math.cos(yaw) * kmh / 3.6);
}
// over: is (x, z) still over the bridge itself; room: the rail left ahead of its middle; width: of the deck
function ram(o, rails, rail, inward, angle, kmh, label, reverse, { over, room, width, slope, bend }) {
  const { v, half } = o, L = Math.hypot(rail.b[0] - rail.a[0], rail.b[2] - rail.a[2]);
  const tx = (rail.b[0] - rail.a[0]) / L, tz = (rail.b[2] - rail.a[2]) / L, q = angle * Math.PI / 180, s = Math.sin(q), c = Math.cos(q);
  const nx = inward[0], nz = inward[1], dx = tx * c - nx * s, dz = tz * c - nz * s;
  if (half.front * c + .15 * c / s + 1 > room) { out.tooShort++; return; }
  const off = half.x * c + half.front * s + .15, mx = (rail.a[0] + rail.b[0]) / 2 + nx * off , mz = (rail.a[2] + rail.b[2]) / 2 + nz * off;
  const y = world.heightAt(mx, mz, rail.a[1] + 1);
  if (Math.abs(y - rail.a[1]) > 1) return;                       // no room on this deck
  // two decks drawn into each other at different heights: driving there climbs from one to the other, rail or not
  for (const n of [.3, 1, 2]) for (const k of [-2, 0, 2, 5]) {
    const x = mx + nx * (n - off) + tx * k, z = mz + nz * (n - off) + tz * k;
    if (over(x, z) && world.heightAt(x, z, y + 1) - y > .5 + slope * Math.abs(k)) { out.stacked++; return; }
  }
  start(o, mx, mz, Math.atan2(dx, dz), y, kmh);
  out.runs++;
  // the lowest tyre over the deck: a hard hit may tip a car (realistic physics), nothing may throw it up
  const rise = () => {
    let low = Infinity;
    for (const w of v.wheels) { up.copy(w.mount ?? { x: 0, y: 0, z: w.z }).applyQuaternion(v.quat); low = Math.min(low, up.y); }
    return v.pos.y + low - o.low - Math.max(deckY, world.heightAt(v.pos.x, v.pos.z, v.pos.y));
  };
  let hit = 0, px = v.pos.x, pz = v.pos.z, lift = 0;
  const steps = kmh > 300 ? 40 : 70, deckY = y;
  for (let k = 0; k < steps; k++) {
    v.step(DT, { ...IDLE, throttle: 1 });
    if (![...v.pos, ...v.vel, ...v.quat].every(Number.isFinite)) return fail(`${label}: not finite`);
    hit = Math.max(hit, v.hit);
    if (crossed(rails, px, pz, v.pos.x, v.pos.z, v.pos.y - v.wheelReach())) return fail(`${label}: went through the rail at step ${k}`);
    px = v.pos.x; pz = v.pos.z;
    // how far it rises off the deck in the first moments after the hit
    if (k < 25 && over(v.pos.x, v.pos.z)) lift = Math.max(lift, rise());
  }
  if (hit > 0) out.hits++; else out.missed++;                      // a rail that bends away: it left by the end of the deck
  if (lift > .5) {
    // a hump in the deck throws a fast vehicle up without any rail: the same start, driving along the deck
    let bump = 0; start(o, mx, mz, Math.atan2(tx, tz), y, kmh);
    for (let k = 0; k < 25; k++) { v.step(DT, { ...IDLE, throttle: 1 }); if (over(v.pos.x, v.pos.z)) bump = Math.max(bump, rise()); }
    // (after the hit it runs on along a dipped or humped deck, on its side perhaps: what that slope alone can give it)
    bump = Math.max(bump, kmh / 3.6 * bend * 25 * DT);
    if (lift - bump > .5) fail(`${label}: launched ${lift.toFixed(2)} m (the bare deck ${bump.toFixed(2)} m)`); else out.humps++;
    return;
  }
  out.maxLift = Math.max(out.maxLift, lift);
  if (!reverse || v.fallen || width < half.front - half.back + 1.5) return;      // it has to have room to back out
  const x0 = v.pos.x, z0 = v.pos.z; v.vel.set(0, 0, 0);
  for (let k = 0; k < 300; k++) { v.step(DT, { ...IDLE, brake: 1 }); if (Math.hypot(v.pos.x - x0, v.pos.z - z0) > (width < 8 ? .3 : 1)) return; }
  fail(`${label}: stuck at the rail`);
}

for (const [tx, tz] of W.tiles) {
  // only the tiles with bridges, found from the packed list of paths
  const data = await (async () => { if ((Math.abs(tx * 7 + tz * 13)) % parts !== part) return null; return readTileData(async f => read(new URL(`tiles/${tx}_${tz}/${f}`, A)), W.packed); })();
  if (!data || !data.tile.paths.some(p => p.bridge)) continue;
  const td = makeTileData(W, tx, tz, data), plans = bridgePlan(td); if (!plans) continue;
  world = makeWorld(W); world.add(td); out.tiles++;
  // the rails themselves never lift, drop or tilt anything
  const solid = world.collideBridges;
  world.collideBridges = (v, dt) => { const y = v.pos.y, vy = v.vel.y; const hit = solid(v, dt); if (v.pos.y !== y || (v.vel.y !== vy)) fail(`${tx}_${tz}: a rail moved a vehicle up or down`); return hit; };
  const rails = [...plans, ...(plans.extra ? [plans.extra] : [])].flatMap(p => p.rails);
  const inside = (x, z, m) => x > td.x0 + m && x < td.x0 + 2000 - m && z > td.z0 + m && z < td.z0 + 2000 - m;
  for (const [n, p] of plans.entries()) {
    const at = `${tx}_${tz} #${n} ${p.r.osm}`; out.bridges++;
    realism.set(!!(out.bridges & 1));
    out.piers += p.piers.length; out.frames += p.frame.length; out.railMetres += p.rails.reduce((s, r) => s + r.s1 - r.s0, 0); out.rails += p.rails.length;
    for (const edge of p.sides) {
      const own = p.rails.filter(r => r.edge === edge); if (!own.length) { out.bareSides++; continue; }
      let rail = own[own.length >> 1]; if (rail.s1 - rail.s0 < 1) rail = own.reduce((a, b) => b.s1 - b.s0 > a.s1 - a.s0 ? b : a);
      const mid = [(rail.a[0] + rail.b[0]) / 2, (rail.a[2] + rail.b[2]) / 2], c = p.at((rail.s0 + rail.s1) / 2, 0);
      if (!inside(mid[0], mid[1], 12)) continue;
      const l = Math.hypot(c[0] - mid[0], c[2] - mid[1]) || 1, inward = [(c[0] - mid[0]) / l, (c[2] - mid[1]) / l];
      const a0 = p.at(0), a1 = p.at(p.L), ex = a1[0] - a0[0], ez = a1[2] - a0[2], e2 = ex * ex + ez * ez;
      let lo = 0, hi = 0;                                            // steepest way down and up along the deck
      for (let i = 1; i < p.r.n; i++) { const g = (p.r.y[i] - p.r.y[i - 1]) / Math.max(.2, Math.hypot(p.r.x[i] - p.r.x[i - 1], p.r.z[i] - p.r.z[i - 1])); lo = Math.min(lo, g); hi = Math.max(hi, g); }
      const deck = { slope: Math.max(hi, -lo), bend: hi - lo > .02 ? hi - lo : 0, over: (x, z) => { const u = ((x - a0[0]) * ex + (z - a0[2]) * ez) / e2; return u > 0 && u < 1; }, width: p.sides[0] - p.sides[1],
        room: own.filter(r => r.s0 >= rail.s0).reduce((s, r) => r.s0 <= s + .01 ? r.s1 : s, rail.s0) - (rail.s0 + rail.s1) / 2 };
      for (const o of vehicles) for (const angle of ANGLES) for (const kmh of SPEEDS)
        ram(o, rails, rail, inward, angle, kmh, `${at} ${edge > 0 ? 'left' : 'right'} ${o.type} ${angle} deg ${kmh} km/h realism ${realism.on}`, kmh === 60, deck);
    }
    // piers from the ground beside them, from whichever side a car fits
    for (const { bottom, top, ground } of p.piers) {
      if (top[1] - ground < 2.6 || !inside(top[0], top[2], 15) || world.waterLevelAt(top[0], top[2]) > ground) continue;
      const o = vehicles[out.pierRuns % vehicles.length];
      for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = top[0] - dx * 5, z = top[2] - dz * 5, y = world.heightAt(x, z, ground + .5);
        if (Math.abs(y - ground) > .6 || world.waterLevelAt(x, z) > y || world.bridgeSolidNear(x, z, 3, y)) continue;
        let clear = true; for (const b of world.buildingsNear(x, z, 10)) if (b.pts?.some(q => Math.hypot(q[0] - x, q[1] - z) < 15)) clear = false;
        world.treesNear(x, z, 8, () => { clear = false; }); if (!clear) continue;
        const kmh = SPEEDS[out.pierRuns % 4]; start(o, x, z, Math.atan2(dx, dz), y, kmh); out.pierRuns++; let hit = 0;
        for (let k = 0; k < 40 + 1800 / kmh * 3; k++) { o.v.step(DT, IDLE); hit = Math.max(hit, o.v.hit); }
        const along = (o.v.pos.x - top[0]) * dx + (o.v.pos.z - top[2]) * dz, off = Math.abs((o.v.pos.x - top[0]) * dz - (o.v.pos.z - top[2]) * dx);
        if (!hit || (along > 0 && off < .6)) fail(`${at}: pier at ${top[0].toFixed(1)}, ${top[2].toFixed(1)} did not stop the ${o.type} at ${kmh} km/h (${along.toFixed(1)} m past, hit ${hit.toFixed(1)})`);
        break;
      }
    }
  }
  // every road's middle and lanes, a truck wide, on its own level
  const boxes = plans.map(p => { const c = p.at(p.L / 2); return [c[0], c[2], p.L / 2 + 40]; });
  for (const r of td.roads) for (let i = 0; i < r.n - 1; i++) if (boxes.some(b => Math.abs(r.x[i] - b[0]) < b[2] && Math.abs(r.z[i] - b[1]) < b[2])) for (const side of [0, 1, -1]) {
    const o = side * Math.max(0, Math.min(.5, (r.hw - 1.6) / r.hw)), x = r.x[i] + r.lx[i] * r.hw * o, z = r.z[i] + r.lz[i] * r.hw * o, y = r.y[i] + r.c[i] * r.hw * o;
    if (!inside(x, z, 0)) continue;
    out.laneSamples++;
    if (!world.bridgeSolidNear(x, z, 1.25, y)) continue;
    if (side) { out.tightLanes++; continue; }                    // a rail within a hand of a lane's outer wheel
    fail(`${tx}_${tz}: ${r.bridge ? 'bridge' : 'road'} ${r.osm || r.kind} lane ${o} blocked at ${x.toFixed(1)}, ${z.toFixed(1)}`);
  }
}
out.railMetres = Math.round(out.railMetres); out.maxLift = +out.maxLift.toFixed(3);
const errors = out.errors; out.errors = errors.length;
console.log(JSON.stringify(out)); for (const e of errors.slice(0, 40)) console.log('  ' + e);
assert(out.bridges && out.hits, 'no bridges tested');
assert(out.missed < out.runs * .03, 'too many runs never reached the rail');
assert(out.tightLanes <= 10, 'rails stand in lanes');
if (errors.length) process.exitCode = 1;
else console.log(`PASS part ${part + 1}/${parts}: ${out.runs} runs into ${out.bridges} bridges`);
