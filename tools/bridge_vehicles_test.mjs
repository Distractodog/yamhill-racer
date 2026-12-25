// Solid bridges for everything bridge_rail_test.mjs does not cover: the truss, planes, the helicopter, gliders, a jump
// over a rail, driving underneath, spawn and respawn spots, race courses. No browser.
//   node tools/bridge_vehicles_test.mjs [truss air under spots races] [--v]     about a minute; heavy gate
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { makeTileData, makeWorld } from '../game/src/data.js';
import { readTileData } from '../game/src/tilepack.js';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { Bike, BIKE } from '../game/src/bike.js';
import { Jet } from '../game/src/jet.js';
import { Heli } from '../game/src/heli.js';
import { Glider, BIKE_GLIDER } from '../game/src/glider.js';
import { applyVehicleType } from '../game/src/vehicletypes.js';
import { bridgePlan, RAIL_TOP } from '../game/src/bridgeplan.js';
import { groundSwitchSpawn, nearestRoadSpawn } from '../game/src/roadspawn.js';
import { nearestBank } from '../game/src/water.js';
import { placeProblem } from '../game/src/lastplace.js';
import { raceTrack } from '../game/src/racecourse.js';

const verbose = process.argv.includes('--v'), words = process.argv.slice(2).filter(w => !w.startsWith('--'));
const want = s => !words.length || words.includes(s);
const A = new URL('../game/assets/', import.meta.url), W = JSON.parse(fs.readFileSync(new URL('world.json', A)));
const read = f => { const b = fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const DT = 1 / 120, IDLE = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const load = async (tx, tz) => makeTileData(W, tx, tz, await readTileData(async f => read(new URL(`tiles/${tx}_${tz}/${f}`, A)), W.packed));
const errors = [], counts = {};
const check = (ok, group, what) => { const c = counts[group] ??= { ok: 0, bad: 0 }; c[ok ? 'ok' : 'bad']++; if (!ok) { errors.push(`${group}: ${what}`); if (verbose) console.log('FAIL', group, what); } };

// A place beside a rail: its middle, the way along it and the way in to the deck's middle.
function besideRail(p, rail) {
  const m = [(rail.a[0] + rail.b[0]) / 2, (rail.a[1] + rail.b[1]) / 2, (rail.a[2] + rail.b[2]) / 2], c = p.at((rail.s0 + rail.s1) / 2, 0);
  const l = Math.hypot(c[0] - m[0], c[2] - m[2]) || 1, L = Math.hypot(rail.b[0] - rail.a[0], rail.b[2] - rail.a[2]) || 1;
  return { m, n: [(c[0] - m[0]) / l, (c[2] - m[2]) / l], t: [(rail.b[0] - rail.a[0]) / L, (rail.b[2] - rail.a[2]) / L] };
}
// how far the vehicle's middle is inside the rail's line (negative: over it)
const inside = (v, { m, n }) => (v.pos.x - m[0]) * n[0] + (v.pos.z - m[2]) * n[1];
const heading = ({ n, t }, deg) => { const q = deg * Math.PI / 180, s = Math.sin(q), c = Math.cos(q); return [t[0] * c - n[0] * s, t[1] * c - n[1] * s]; };

function put(v, x, y, z, dir, kmh) {                             // in the air or on the deck, moving
  const yaw = Math.atan2(dir[0], dir[1]);
  v.reset(x, z, yaw, y); v.pos.set(x, y, z); v._railX = undefined;
  v.vel.set(dir[0] * kmh / 3.6, 0, dir[1] * kmh / 3.6); v.savePrev?.();
}
function ground(world, type) {
  const v = type === 'dirt' ? new Bike(world, { ...BIKE }) : new Car(world, { ...TUNING_DEFAULTS });
  applyVehicleType(v, type); if (v.damage) v.damage.impact = () => {}; return v;
}
const PLANES = ['fighter', 'prop', 'jumbo', 'stealth', 'heli'];
function plane(world, type) {
  if (type === 'heli') return new Heli(world);
  const j = new Jet(world); if (type !== 'fighter') applyVehicleType(j, type); return j;
}

// tiles with long, plain bridges over a real drop, spread over the map
const SITES = ['2_1', '10_-10', '16_10', '22_-2', '25_-13', '9_0', '17_14', '14_-6', '5_1', '-13_0'];

for (const name of SITES) {
  if (!want('truss') && !want('air') && !want('under') && !want('spots')) break;
  const td = await load(...name.split('_').map(Number)), world = makeWorld(W); world.add(td);
  const plans = bridgePlan(td), long = plans.filter(p => p.rails.length > 4 && p.L > 25).sort((a, b) => b.L - a.L).slice(0, 3);
  const within = (x, z, m) => x > td.x0 + m && x < td.x0 + 2000 - m && z > td.z0 + m && z < td.z0 + 2000 - m;
  const truss = plans.find(p => p.r.bridge === 'truss');
  if (truss && want('truss')) {
    const p = truss, half = p.sides[0] - .55, mid = p.at(p.L / 2);
    const across = v => { let s = 0, best = Infinity; for (let q = 0; q <= p.L; q += 1) { const c = p.at(q), d = Math.hypot(c[0] - v.pos.x, c[2] - v.pos.z); if (d < best) { best = d; s = q; } } return [best, s, p.at(s)[1]]; };
    // on the deck into the frame, at a post and between two posts
    for (const type of ['race', 'truck', 'tank', 'dirt']) for (const at of [.5, .5625, .3]) for (const side of [0, 1]) for (const deg of [12, 45, 90]) for (const kmh of [60, 200, 1000]) {
      const rail = p.rails.filter(r => r.edge === p.sides[side]).reduce((a, r) => Math.abs(r.s0 - p.L * at) < Math.abs(a.s0 - p.L * at) ? r : a), w = besideRail(p, rail);
      const v = ground(world, type), dir = heading(w, deg), x = w.m[0] + w.n[0] * 6, z = w.m[2] + w.n[1] * 6;
      put(v, x, world.heightAt(x, z, w.m[1] + 1) + v.wheelReach() - .1, z, dir, kmh); let low = Infinity, y0 = v.pos.y, top = y0, hit = 0;
      for (let k = 0; k < 90; k++) { v.step(DT, { ...IDLE, throttle: 1 }); hit = Math.max(hit, v.hit); const [d, s] = across(v); if (s > 1 && s < p.L - 1) { low = Math.min(low, half - d); if (k < 30) top = Math.max(top, v.pos.y); } }
      check(low > 0, 'truss, on the deck', `${type} ${deg} deg ${kmh} km/h at ${at} side ${side}: ${low.toFixed(2)} m from the frame`);
      check(top - y0 < 1, 'truss, no launch', `${type} ${deg} deg ${kmh} km/h: rose ${(top - y0).toFixed(2)} m`);
    }
    // down the middle from end to end, and a helicopter and a plane against the frame above the deck, over it and through it
    for (const type of ['race', 'truck', 'tank', 'dirt']) for (const kmh of [100, 1000]) {
      const v = ground(world, type), a = p.at(1), b = p.at(p.L - 1), l = Math.hypot(b[0] - a[0], b[2] - a[2]), dir = [(b[0] - a[0]) / l, (b[2] - a[2]) / l];
      put(v, a[0], a[1] + v.wheelReach() - .1, a[2], dir, kmh); let hit = 0;
      const solid = world.collideBridges; world.collideBridges = (o, dt) => { const h = solid(o, dt); hit = Math.max(hit, h); return h; };
      for (let k = 0; k < l / (kmh / 3.6) * 120 * .8; k++) v.step(DT, { ...IDLE, throttle: 1 });
      world.collideBridges = solid; check(!hit, 'truss, middle free', `${type} ${kmh} km/h hit ${hit.toFixed(1)}`);
    }
    const w = besideRail(p, p.rails.filter(r => r.edge === p.sides[0]).reduce((a, r) => Math.abs(r.s0 - p.L / 2) < Math.abs(a.s0 - p.L / 2) ? r : a)), post = p.at(p.L / 2, half);
    for (const type of PLANES) for (const [lift, kmh, clear] of [[4, 100, false], [4, 300, false], [10.4, 150, false], [22, 150, true]]) {
      const v = plane(world, type), speed = type === 'heli' ? Math.min(kmh, 150) : kmh * (type === 'prop' ? 1 : 2);
      const dir = [w.n[0], w.n[1]];                                 // from outside, square to it, at the middle post
      put(v, post[0] - dir[0] * 25, mid[1] + lift, post[2] - dir[1] * 25, dir, speed); v.yaw = Math.atan2(dir[0], dir[1]); v.mode = 'air'; v.grounded = false; if (v.rotor !== undefined) { v.rotor = 1; v.throttle = .5; v.setPose(); }
      v.vel.set(dir[0] * speed / 3.6, 0, dir[1] * speed / 3.6);
      let far = -Infinity, hit = 0; const solid = world.collideBridges; world.collideBridges = (o, dt) => { const h = solid(o, dt); hit = Math.max(hit, h); return h; };
      for (let k = 0; k < 60 * 120 / (speed / 3.6) && v.mode !== 'crashed'; k++) { v.step(DT, { ...IDLE, throttle: .5 }); far = Math.max(far, (v.pos.x - post[0]) * dir[0] + (v.pos.z - post[2]) * dir[1]); }
      world.collideBridges = solid;
      if (clear) check(!hit, 'truss, flown over', `${type} ${speed} km/h hit ${hit.toFixed(1)}`);
      else check(hit > 0 && far < 1, 'truss, flown into', `${type} ${speed} km/h ${lift} m over the deck: hit ${hit.toFixed(1)}, ${far.toFixed(1)} m past the frame, ${v.mode}`);
    }
  }
  for (const [n, p] of long.entries()) {
    if (p === truss) continue;
    const own = p.rails.filter(r => !r.low && r.s1 - r.s0 > 2 && within((r.a[0] + r.b[0]) / 2, (r.a[2] + r.b[2]) / 2, 150)), rail = own[own.length >> 1]; if (!rail) continue;
    const w = besideRail(p, rail), label = `${name} ${p.r.osm} ${p.L.toFixed(0)} m`, deckY = w.m[1];
    const out = [-w.n[0], -w.n[1]];
    // another deck or road at the rail's level beyond it, or over it: not a place to test flying off
    const alone = [2, 6, 12, 20].every(d => deckY - world.heightAt(w.m[0] + out[0] * d, w.m[2] + out[1] * d, deckY + 4) > 1.5) && world.heightAt(w.m[0] + w.n[0] * 3, w.m[2] + w.n[1] * 3, deckY + 12) < deckY + 1;
    if (want('air')) {
      for (const type of PLANES) {
        // rolling on the deck into the rail (small ones only: the others are wider than the road)
        if (type !== 'jumbo') for (const deg of [20, 60]) for (const kmh of [30, 120]) {
          const v = plane(world, type), dir = heading(w, deg), back = Math.max(3.5, v.half.x + 1, (v.half.front + 1) * Math.sin(deg * Math.PI / 180)); if (back > p.sides[0] - p.sides[1] - 1) continue;
          const x = w.m[0] + w.n[0] * back, z = w.m[2] + w.n[1] * back; if (Math.abs(world.heightAt(x, z, deckY + 1) - deckY) > 1) continue;      // another deck there
          v.pos.set(x, deckY + 1, z); v.reset(x, z, Math.atan2(dir[0], dir[1]), deckY + 1); v._railX = undefined;
          if (type !== 'heli') { v.v = kmh / 3.6; } else { v.vel.set(dir[0] * kmh / 3.6, 0, dir[1] * kmh / 3.6); }
          let low = Infinity; for (let k = 0; k < 150 && v.mode !== 'crashed'; k++) { v.step(DT, IDLE); if (v.mode !== 'crashed') low = Math.min(low, inside(v, w)); }
          const along = (v.pos.x - w.m[0]) * w.t[0] + (v.pos.z - w.m[2]) * w.t[1];
          check(low > 0 || Math.abs(along) > 15, 'plane on the deck', `${label} ${type} ${deg} deg ${kmh} km/h: ${low.toFixed(2)} m, ${v.mode}`);
        }
        // flying across: at the rail, and well over it
        if (alone) for (const kmh of type === 'heli' ? [40, 150] : type === 'prop' ? [200] : type === 'jumbo' ? [400] : [600, 1733, 2170]) for (const over of [false, true]) {
          const v = plane(world, type), dir = out, reach = type === 'heli' ? 1 : v.air.gearH, y = deckY + reach + (over ? RAIL_TOP + 5 : .4);
          put(v, w.m[0] - dir[0] * 7, y, w.m[2] - dir[1] * 7, dir, kmh); v.pos.x = w.m[0] - dir[0] * (over ? 7 : Math.max(4, v.half.front + 1)); v.pos.z = w.m[2] - dir[1] * (over ? 7 : Math.max(4, v.half.front + 1)); v._railX = undefined;
          v.yaw = Math.atan2(dir[0], dir[1]); v.mode = 'air'; v.grounded = false; if (v.rotor !== undefined) { v.rotor = 1; v.throttle = .5; v.setPose(); }
          v.vel.set(dir[0] * kmh / 3.6, 0, dir[1] * kmh / 3.6);
          let hit = 0; const solid = world.collideBridges; world.collideBridges = (o, dt) => { const h = solid(o, dt); hit = Math.max(hit, h); return h; };
          let low = Infinity; for (let k = 0; k < Math.max(3, 16 * 120 / (kmh / 3.6)) && v.mode !== 'crashed'; k++) { v.step(DT, IDLE); low = Math.min(low, inside(v, w)); }
          world.collideBridges = solid;
          if (over) check(!hit && low < 0, 'plane over the rail', `${label} ${type} ${kmh} km/h: hit ${hit.toFixed(1)}, ${low.toFixed(1)} m`);
          else check(hit > 0 && low > 0, 'plane into the rail', `${label} ${type} ${kmh} km/h: hit ${hit.toFixed(1)}, ${low.toFixed(2)} m, ${v.mode}`);
        }
      }
      if (alone) for (const type of ['race', 'truck', 'dirt']) for (const kmh of [100, 300]) for (const wing of [false, true]) for (const over of [false, true]) {
        const v = ground(world, type), y = deckY + v.wheelReach() + (over ? RAIL_TOP + 1.2 : .35), back = (v.half || { front: 1.95 }).front + .6;
        put(v, w.m[0] + w.n[0] * back, y, w.m[2] + w.n[1] * back, out, kmh); v.grounded = false; v.wasGrounded = false; v.airTime = 1;
        for (const q of v.wheels) q.contact = false;
        if (wing) { const g = v.glide || new Glider(v, type === 'dirt' ? { params: BIKE_GLIDER } : {}); g.deploy(); g.t = 1; }
        let low = Infinity, hit = 0; const solid = world.collideBridges; world.collideBridges = (o, dt) => { const h = solid(o, dt); hit = Math.max(hit, h); return h; };
        for (let k = 0; k < 25; k++) { v.step(DT, { ...IDLE, throttle: wing ? 0 : 1 }); low = Math.min(low, inside(v, w)); if (k * DT * kmh / 3.6 > back + 3 && over) break; }
        world.collideBridges = solid;
        const how = `${label} ${type} ${wing ? 'gliding' : 'jumping'} ${kmh} km/h: hit ${hit.toFixed(1)}, ${low.toFixed(2)} m`;
        if (over) check(!hit && low < 0, wing ? 'glider over the rail' : 'jump over the rail', how); else check(hit > 0 && low > 0, wing ? 'glider into the rail' : 'low jump into the rail', how);
      }
    }
    if (want('under')) {
      // square across below the deck, halfway between piers
      for (let s = 8; s < p.L - 8; s += 12.5) for (const type of ['race', 'truck', 'tank']) for (const kmh of [60, 500]) {
        const c = p.at(s), wide = p.sides[0], a = p.at(s, wide + 9), b = p.at(s, -wide - 9), l = Math.hypot(b[0] - a[0], b[2] - a[2]), dir = [(b[0] - a[0]) / l, (b[2] - a[2]) / l];
        let free = within(c[0], c[2], 40), g0 = td.terrainAt(a[0], a[2]);
        for (let d = -2; d <= l + 2 && free; d += 1) { const x = a[0] + dir[0] * d, z = a[2] + dir[1] * d, g = td.terrainAt(x, z); if (Math.abs(g - g0) > 1 || c[1] - g < 5.5 || world.waterLevelAt(x, z) > g || Math.abs(world.heightAt(x, z, g + 3) - g) > .3) free = false; world.treesNear(x, z, 3, () => { free = false; }); }
        if (!free || plans.some(q => q.piers.some(o => { const u = (o.top[0] - a[0]) * dir[0] + (o.top[2] - a[2]) * dir[1]; return u > -4 && u < l + 4 && Math.abs((o.top[0] - a[0]) * dir[1] - (o.top[2] - a[2]) * dir[0]) < 4; }))) continue;
        const v = ground(world, type); put(v, a[0], g0 + v.wheelReach() - .1, a[2], dir, kmh);
        let hit = 0; const solid = world.collideBridges; world.collideBridges = (o, dt) => { const h = solid(o, dt); hit = Math.max(hit, h); return h; };
        for (let k = 0; k < l / (kmh / 3.6) * 120; k++) v.step(DT, { ...IDLE, throttle: 1 });
        world.collideBridges = solid; check(!hit, 'under the bridge', `${label} ${type} ${kmh} km/h at ${s}: hit ${hit.toFixed(1)}`);
      }
    }
    if (want('spots')) {
      const h = new Heli(world), j = new Jet(world);
      for (const s of [0, .3, .7, 1]) for (const o of [-1.6, -.9, 0, .9, 1.6]) {
        const c = p.at(p.L * s, p.sides[0] * o); if (!within(c[0], c[2], 100)) continue;
        const spot = (kind, x, z, r) => check(!world.bridgeSolidNear(x, z, r, world.heightAt(x, z)), 'spawn spots', `${label} ${kind} at ${x.toFixed(1)}, ${z.toFixed(1)}`);
        const g = groundSwitchSpawn(world, c[0], c[2], 0); if (g) spot('switch', g.x, g.z, 2.5);
        const r = nearestRoadSpawn(world, c[0], c[2], 0, 600); if (r) spot('road', r.x, r.z, 2.5);
        const b = nearestBank(world, c[0], c[2]); if (b) spot('bank', b[0], b[1], 2.5);
        const f = h.footing(c[0], c[2], 0), q = j.footing(c[0], c[2], 0);
        // no better spot within reach: airrespawn.js falls back to the level spot it was asked for
        if (f.x !== c[0]) spot('helicopter', f.x, f.z, 2); if (q.x !== c[0]) spot('plane', q.x, q.z, 2);
        if (!placeProblem(world, null, c[0], c[2])) spot('last place', c[0], c[2], 1.9);
      }
    }
  }
}

if (want('races')) {
  const races = JSON.parse(fs.readFileSync(new URL('challenges.json', A))), ramps = JSON.parse(fs.readFileSync(new URL('ramps.json', A)));
  const world = makeWorld(W), tiles = new Set(); let over = 0;
  const need = async (x, z) => { const tx = Math.round(x / W.tile), tz = Math.round(z / W.tile), k = `${tx}_${tz}`; if (tiles.has(k)) return; tiles.add(k); if (W.tiles.some(([a, b]) => a === tx && b === tz)) world.add(await load(tx, tz)); };
  for (const r of races) {
    await need(r.start.x, r.start.z);
    check(!world.bridgeSolidNear(r.start.x, r.start.z, 2.5, world.heightAt(r.start.x, r.start.z)), 'race starts', r.id);
    if (r.vehicle === 'jet') continue;
    const route = raceTrack(r.track, r.gates.at(-1));
    for (const [x, z] of route) await need(x, z);
    for (let i = 1; i < route.length; i++) { const [ax, az] = route[i - 1], [bx, bz, w = 8] = route[i], l = Math.hypot(bx - ax, bz - az) || 1;
      for (let d = 0; d < l; d += 1) for (const o of [-1, 0, 1]) { const off = o * Math.max(0, w / 2 - 1.6), x = ax + (bx - ax) * d / l + (bz - az) / l * off, z = az + (bz - az) * d / l - (bx - ax) / l * off, y = world.heightAt(x, z);
        if (y - world.terrainAt(x, z) > 1.5 && !o) over++;
        check(!world.bridgeSolidNear(x, z, 1.25, y), o ? 'race courses, sides' : 'race courses, middle', `${r.id} at ${x.toFixed(1)}, ${z.toFixed(1)}`); } }
  }
  for (const r of ramps) { await need(r.x, r.z); for (let d = -40; d <= 40; d += 2) { const x = r.x + Math.sin(r.yaw) * d, z = r.z + Math.cos(r.yaw) * d; check(!world.bridgeSolidNear(x, z, 3, world.heightAt(x, z)), 'fixed ramps', r.name); } }
  console.log(`races: ${over} m of course on bridge decks`);
}
for (const [k, c] of Object.entries(counts)) console.log(`${c.bad ? 'FAIL' : 'PASS'} ${k}: ${c.ok} ok, ${c.bad} not`);
for (const e of errors.slice(0, 30)) console.log('  ' + e);
assert(Object.keys(counts).length, 'nothing tested');
if (errors.length) process.exitCode = 1;
