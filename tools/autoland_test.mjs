// Autoland (game/src/autoland.js) on the real Yamhill tiles, in Node.
//   node tools/autoland_test.mjs [--quick] [--only word] [--v]
// The world streams like world.js: tiles load within 1.3 km of the aircraft (+ up to 1.2 km ahead at speed) and drop
// beyond 2.6 km; roads of tiles seen before stay known (world.knownRoadTiles), as in the game. Before each run the
// aircraft "has flown" 6 km to its start, so the tiles along that track are known too.
// Each run: a type placed in the air (1,000–2,500 m above the ground, 400–900 km/h, capped by the type), autoland
// pressed; it must end 'Landed', stopped on asphalt (on a field: on open ground), never crashed, no tree crown clipped
// on the way down. Realism on and off. Prints the median time to a stop per type.
// Also: player input cancels it ('Autoland off'), and with no paved road nearby it says 'No runway nearby'.
import { gunzipSync } from 'node:zlib';
import fs from 'fs';
import assert from 'node:assert/strict';
import { makeWorld, makeTileData } from '../game/src/data.js';
import { readTileData } from '../game/src/tilepack.js';
import { Jet, JET } from '../game/src/jet.js';
import { applyVehicleType } from '../game/src/vehicletypes.js';
import { disposeCosmeticPreview } from '../game/src/cosmetics.js';
import { realism } from '../game/src/realism.js';
import { Autoland, findRunway, landingSpec, runwayCandidates, checkRunway, navRoads } from '../game/src/autoland.js';

const A = (process.env.YR_ASSETS || 'game/assets').replace(/\/?$/, '/');
const WJ = JSON.parse(fs.readFileSync(A + 'world.json'));
const W = makeWorld(WJ);
const NAV = navRoads(JSON.parse(gunzipSync(fs.readFileSync(A + 'navigation.json.gz'))));     // the game fetches the same file
const arg = n => { const i = process.argv.indexOf('--' + n); return i < 0 ? null : process.argv[i + 1] ?? true; };
const QUICK = !!arg('quick'), ONLY = arg('only'), VERBOSE = !!arg('v');
const T = WJ.tile, DT = 1 / 120, LOAD_R = 1300, DROP_R = 2600;
const avail = new Set(WJ.tiles.map(([a, b]) => `${a}_${b}`));
const ab = f => { const b = fs.readFileSync(f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const cache = new Map();
async function tile(tx, tz) {
  const k = `${tx}_${tz}`;
  if (!cache.has(k)) cache.set(k, makeTileData(WJ, tx, tz, await readTileData(async f => ab(`${A}tiles/${k}/` + f), WJ.packed)));
  return cache.get(k);
}
const ti = v => Math.floor((v + T / 2) / T);
let hideRoads = false;
const roadless = td => hideRoads ? { ...td, sourcePaths: [] } : td;
// world.js streaming in miniature: load near (x, z) and ahead along the velocity, drop far tiles. Autoland's preload
// (world.setRaceLoadPoints in the game): tiles within 160 m of its points load 2 s later and are kept.
let simT = 0, pinned = new Set(), pinnedAt = 0;
const preload = points => {
  pinned = new Set();
  for (const [x, z] of points) for (const dx of [-160, 0, 160]) for (const dz of [-160, 0, 160]) pinned.add(`${ti(x + dx)}_${ti(z + dz)}`);
  pinnedAt = simT;
};
async function stream(x, z, vx = 0, vz = 0) {
  const sp = Math.hypot(vx, vz), ahead = Math.min(sp * 5, 1200), fx = x + (sp ? vx / sp * ahead : 0), fz = z + (sp ? vz / sp * ahead : 0);
  const dist = (tx, tz, px, pz) => Math.hypot(Math.max(tx * T - T / 2 - px, 0, px - tx * T - T / 2), Math.max(tz * T - T / 2 - pz, 0, pz - tz * T - T / 2));
  for (const t of [...W.tiles.values()]) if (dist(t.tx, t.tz, x, z) > DROP_R && !pinned.has(`${t.tx}_${t.tz}`)) W.remove(t.tx, t.tz);
  for (let tz = ti(z - 2600); tz <= ti(z + 2600); tz++) for (let tx = ti(x - 2600); tx <= ti(x + 2600); tx++) {
    if (!avail.has(`${tx}_${tz}`) || W.has(tx, tz)) continue;
    if (dist(tx, tz, x, z) < LOAD_R || dist(tx, tz, fx, fz) < LOAD_R) W.add(roadless(await tile(tx, tz)));
  }
  if (simT - pinnedAt > 2) for (const k of pinned) {
    const [tx, tz] = k.split('_').map(Number);
    if (avail.has(k) && !W.has(tx, tz)) W.add(roadless(await tile(tx, tz)));
  }
}
async function flyIn(x, z, yaw) {             // the tiles it passed over on its way here
  W.knownRoadTiles.clear(); pinned = new Set(); simT = 0;
  for (const t of [...W.tiles.values()]) W.remove(t.tx, t.tz);
  for (let d = 6000; d >= 0; d -= 500) await stream(x - Math.sin(yaw) * d, z - Math.cos(yaw) * d, Math.sin(yaw) * 200, Math.cos(yaw) * 200);
}

function makePlane(type) {
  const j = new Jet(W, { ...JET });
  disposeCosmeticPreview(applyVehicleType(j, type, { getItem: () => null, setItem() {} }));
  return j;
}

// starts: [name, x, z, heading (deg, 0 = +z), height above ground, km/h]
const STARTS = [
  ['McMinnville W', 14500, -10500, 90, 1500, 600],
  ['McMinnville N', 19000, -14500, 200, 2500, 900],
  ['Sheridan', -1500, 12000, 45, 1000, 400],
  ['Amity', 9000, 3000, 300, 2000, 700],
  ['Newberg', 27000, -20000, 150, 1200, 500],
  ['Lafayette', 23000, -15000, 250, 1800, 800],
  ['Dayton', 24000, -9000, 0, 1000, 450],
  ['Carlton', 11000, -19000, 120, 2200, 650],
];
const TYPES = ['fighter', 'prop', 'airliner', 'blackbird'];
const MIN_LANDINGS = 7;                    // per type and physics mode, of the 8 start points
// trees broken by the aircraft (a crown clipped: treebreak.js) count against the landing
let treesHit = 0;
const breakTree = W.breakTree;
W.breakTree = (...a) => { const r = breakTree(...a); if (r) treesHit++; return r; };
const fails = [], rows = [], landed = {}, times = {}, noRunway = [], searchMs = [], replanMs = [];

// fields: no road known (none in the tiles, no road graph), so it has to pick an open field
async function run(type, [name, x, z, hdg, alt, kmh], realOn, fields = false) {
  realism.set(realOn);
  const yaw = hdg * Math.PI / 180;
  hideRoads = fields;
  await flyIn(x, z, yaw);
  const j = makePlane(type);
  j.placeInAir(x, W.heightAt(x, z) + alt, z, yaw, kmh);
  const al = new Autoland(W, fields ? null : NAV, preload), input = { jet: { thr: 0, pitch: 0, roll: 0, yaw: 0 } };
  const t0 = performance.now(); al.start(j); al.stop(''); searchMs.push(performance.now() - t0);      // the K-press search time
  if (al.rw) { const t1 = performance.now(); findRunway(W, j, { strips: al.strips, exclude: [al.rw] }); replanMs.push(performance.now() - t1); }
  const label = `${type.padEnd(9)} ${name.padEnd(10)} ${realOn ? 'real  ' : 'arcade'}${fields ? ' no roads' : ''}`, key = `${type} ${fields ? 'fields' : realOn ? 'real' : 'arcade'}`;
  if (!al.start(j)) {
    const why = {}; for (const r of runwayCandidates(W, j, { nav: NAV })) { const c = checkRunway(W, r, landingSpec(j)); why[c.why || c.state] = (why[c.why || c.state] || 0) + 1; }
    rows.push(`${label} -    ${al.msg} (straights long enough: ${JSON.stringify(why)})`);
    if (al.msg === 'No runway nearby') noRunway.push(label.trim()); else fails.push(`${label}: ${al.msg}`);
    return;
  }
  const along = p => (p.pos.x - al.rw.tx) * al.rw.ux + (p.pos.z - al.rw.tz) * al.rw.uz;     // metres past the threshold
  let lastRw = null, t = 0, crashed = false, touch = null, phases = [], lastPhase = '';
  treesHit = 0;
  while (al.active && t < 900) {
    if (Math.round(t / DT) % 12 === 0) await stream(j.pos.x, j.pos.z, j.vel.x, j.vel.z);
    al.step(DT, j, input);
    const was = j.mode;
    j.step(DT, input);
    if (was === 'air' && j.mode === 'ground' && !touch) touch = { t, sink: -j._prevVel.y, kmh: j.v * 3.6, at: along(j), bounces: 0, lat: Math.abs((j.pos.x - al.rw.tx) * al.rw.uz - (j.pos.z - al.rw.tz) * al.rw.ux) };
    if (was === 'ground' && j.mode === 'air' && touch) {
      touch.bounces++;
      if (VERBOSE && touch.bounces < 5) console.log(`   bounce at ${along(j) | 0} m, ${((j.pos.x - al.rw.tx) * al.rw.uz - (j.pos.z - al.rw.tz) * al.rw.ux).toFixed(1)} m left, heading off ${((j.yaw - al.rw.yaw) * 57.3).toFixed(1)}°: ${(j.vel.length() * 3.6) | 0} km/h, vy ${j.vel.y.toFixed(2)} (was ${j._prevVel.y.toFixed(2)}), rot ${j.rot.toFixed(3)}, spoilers ${j.speedBrake.toFixed(2)}, surface ${W.surfaceAt(j.pos.x, j.pos.z)}`);
    }
    if (j.mode === 'crashed') { crashed = j.crashReason || 'crash'; break; }
    if (al.phase !== lastPhase) { phases.push(`${al.phase}@${t.toFixed(0)}`); lastPhase = al.phase; }
    if (VERBOSE && al.rw !== lastRw) { console.log(`   t${t | 0} runway ${al.rw.tx | 0},${al.rw.tz | 0} heading ${(al.rw.yaw * 57.3) | 0}° ${al.rw.len | 0} m, ${al.rw.check?.state}${lastRw ? ` (last one: ${lastRw.check?.why})` : ''}`); lastRw = al.rw; }
    if (VERBOSE && al.phase === 'flare' && Math.round(t / DT) % 30 === 0)
      console.log(`     flare ${along(j) | 0} m past the threshold · ${j.agl.toFixed(1)} m up · ${(j.vel.length() * 3.6) | 0} km/h · vs ${j.vel.y.toFixed(1)} · alpha ${j.alpha.toFixed(2)}${j.stall ? ' STALL' : ''} · pitch ${input.jet.pitch.toFixed(2)} · brake ${!!input.jet.brake}`);
    if (VERBOSE && Math.round(t / DT) % 600 === 0) {
      const r = al.rw, dx = j.pos.x - r.ax, dz = j.pos.z - r.az, c = Math.atan2(j.vel.x, j.vel.z) - r.yaw;
      console.log(`   t${t.toFixed(0)} ${al.phase}${al.hold ? ' (circling down)' : ''} · ${(dx * r.ux + dz * r.uz) | 0} m along, ${(dx * r.uz - dz * r.ux) | 0} m left · ${j.agl | 0} m up · ${(j.vel.length() * 3.6) | 0} km/h · vs ${j.vel.y.toFixed(1)} · bank ${(j.bank * 57.3) | 0}° · heading off ${(Math.atan2(Math.sin(c), Math.cos(c)) * 57.3) | 0}° · thr ${j.throttle.toFixed(2)}`);
    }
    t += DT; simT = t;
  }
  const surf = W.surfaceAt(j.pos.x, j.pos.z), rw = al.rw, spec = landingSpec(j);
  const ok = !crashed && al.result === 'landed' && j.mode === 'ground' && Math.abs(j.v) < 0.5 && (rw.field ? surf !== 1 && surf !== 5 : surf === 3) && touch && touch.sink < 3 && !treesHit && (!fields || rw.field);
  rows.push(`${label} ${ok ? 'ok  ' : al.result === 'none' ? '-   ' : 'FAIL'} ${al.msg}${crashed ? ' CRASHED: ' + crashed : ''} · ${t.toFixed(0)} s · ${rw.field ? 'field' : 'road'} ${(rw.dist / 1000).toFixed(1)} km off` +
    (touch ? ` · touchdown ${touch.sink.toFixed(1)} m/s at ${touch.kmh.toFixed(0)} km/h (limit ${j.t.landKmh}), ${touch.at | 0} m past the threshold ${touch.lat.toFixed(1)} m off the centreline (room ${rw.check?.room?.toFixed(1)}), stopped at ${along(j) | 0} m of ${rw.len | 0} (needs ${spec.need})${touch.bounces ? `, ${touch.bounces} bounces` : ''}` : '') +
    `${treesHit ? ` · ${treesHit} TREES HIT` : ''}${al.whys?.length ? ` · went around (${al.whys.join(', ')})` : ''}` + (ok ? '' : ` · surface ${surf} · ${phases.slice(-5).join(' ')} · last check ${JSON.stringify(rw.check)}`));
  if (ok) { landed[key] = (landed[key] || 0) + 1; if (!fields) (times[type] ??= []).push(t); }
  // every road found fell through on the way (tiles loaded: trees, terrain…): said so and let go in the air, no crash
  else if (al.result === 'none' && !crashed && j.mode === 'air') noRunway.push(label.trim() + ' (on the way)');
  else fails.push(label.trim());
}

const starts = QUICK ? STARTS.slice(0, 2) : STARTS;
for (const realOn of [true, false]) for (const type of TYPES) for (const st of starts) {
  if (ONLY && !`${type} ${st[0]} ${realOn ? 'real' : 'arcade'}`.includes(ONLY)) continue;
  await run(type, st, realOn);
  console.log(rows.at(-1));
}
if (!ONLY && !QUICK) for (const realOn of ['real', 'arcade']) for (const type of TYPES)
  if ((landed[`${type} ${realOn}`] || 0) < MIN_LANDINGS) fails.push(`${type} ${realOn}: landed from ${landed[`${type} ${realOn}`] || 0} starts (< ${MIN_LANDINGS})`);

// player input cancels; no road → 'No runway nearby'; no road known over farmland → lands on a field
if (!ONLY) {
  await run('fighter', STARTS[3], true, true);
  console.log(rows.at(-1));
  hideRoads = false;
  realism.set(true);
  const [, x, z, hdg] = STARTS[0];
  await flyIn(x, z, hdg * Math.PI / 180);
  const j = makePlane('fighter'); j.placeInAir(x, W.heightAt(x, z) + 1500, z, hdg * Math.PI / 180, 600);
  const al = new Autoland(W, NAV), input = { jet: { thr: 0, pitch: 0, roll: 0, yaw: 0 } };
  assert.ok(al.start(j), 'starts');
  for (let i = 0; i < 240; i++) { al.step(DT, j, input); j.step(DT, input); }
  input.jet.pitch = 0; input.jet.roll = 1;                   // the player's stick, read before the autopilot's step
  if (al.cancelled(input)) al.stop('Autoland off');
  assert.equal(al.active, false); assert.equal(al.msg, 'Autoland off');
  console.log('player input cancels: ok');
  const empty = { ...W, tiles: new Map(), knownRoadTiles: new Map(), loadedAt: () => true, heightAt: () => 0, terrainAt: () => 0 };
  const al2 = new Autoland(empty), j2 = makePlane('fighter');
  j2.placeInAir(0, 1500, 0, 0, 600);
  assert.equal(al2.start(j2), false); assert.equal(al2.msg, 'No runway nearby');
  assert.equal(findRunway(empty, j2), null);
  console.log('no road: No runway nearby: ok');
}
realism.set(true);
const ms = a => a.length ? `median ${a.sort((p, q) => p - q)[a.length >> 1].toFixed(0)} ms, worst ${a.at(-1).toFixed(0)} ms` : '-';
console.log(`runway search in Node: on K ${ms(searchMs)} · a replan ${ms(replanMs)}`);
console.log(`median time to a stop: ${Object.entries(times).map(([k, a]) => `${k} ${a.sort((p, q) => p - q)[a.length >> 1].toFixed(0)} s`).join(', ')}`);
console.log(`landings per type: ${JSON.stringify(landed)}${noRunway.length ? ` · no runway within 8 km (reported, no crash): ${noRunway.length}` : ''}`);
console.log(fails.length ? `FAILED ${fails.length}: ${fails.join('; ')}` : 'all ok');
process.exit(fails.length ? 1 : 0);
