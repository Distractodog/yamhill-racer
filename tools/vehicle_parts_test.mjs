// Fitted vehicle parts, no browser: brake / reverse / turn lamps (models/signals.js) and that a replay plays them back,
// the dash read-outs and gearbox (models/dashdisplay.js), hands on the wheel, dirt (models/dirt.js), mirrors' on / off rules.
//   node tools/vehicle_parts_test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { newSignals, stepSignals, readDrive, BLINK } from '../game/src/models/signals.js';
import { createVehicleLightLenses, createVehicleLights } from '../game/src/lights.js';
import { newSoil, clearSoil, stepSoil } from '../game/src/models/dirt.js';
import { Display, setNumber, createGearbox } from '../game/src/models/dashdisplay.js';
import { createGrip } from '../game/src/models/hands.js';
import { createMirrors, RATE } from '../game/src/models/mirrors.js';
import { ensureGroundInterior } from '../game/src/models/interiors.js';
import './lib/cabins.mjs';
import { buildVehicleTypeModel, VEHICLE_TYPES } from '../game/src/vehicletypes.js';
import { paintedModel } from '../game/src/cosmetics.js';
import { bakeParts } from '../game/src/mp/remotes.js';
import { createReplayBuffer } from '../game/src/replaybuffer.js';
import { applyCarDamageSites } from '../game/src/cardamage.js';
import { setUnits, speedValue } from '../game/src/units.js';

const DT = 1 / 60, drive = o => ({ along: 0, throttle: 0, brake: 0, handbrake: false, steer: 0, grounded: true, drifting: false, ...o });
const run = (st, d, seconds) => { const seen = new Set(); for (let t = 0; t < seconds; t += DT) seen.add(stepSignals(st, d, DT).turn); return seen; };
{ // pedals: the brake key brakes, then backs up; the throttle brakes a car that rolls back
  const st = newSignals(), at = d => { stepSignals(st, drive(d), DT); return [st.brake, st.reverse].join(); };
  assert.equal(at({ along: 20 }), '0,0'); assert.equal(at({ along: 20, brake: 1 }), '1,0'); assert.equal(at({ along: 20, handbrake: true }), '1,0');
  assert.equal(at({ along: -5, brake: 1 }), '0,1'); assert.equal(at({ along: -5, throttle: 1 }), '1,1'); assert.equal(at({ along: 0, brake: 1 }), '0,1');
  assert.equal(at({ along: 0 }), '0,0'); assert.equal(at({ along: 20, brake: 1, grounded: false }), '0,0');
}
{ // turn signals: steady steering at low speed only, the right side, flashing, off after the turn
  // steer + = right (main.js input.steer), lamps 1 = left
  let st = newSignals(); assert.deepEqual([...run(st, drive({ along: 7, steer: .6 }), .4)], [0], 'a short tug does nothing');
  assert.deepEqual([...run(st, drive({ along: 7, steer: -.6 }), 3)].sort(), [0, 1]); assert.equal(st.side, 1);
  run(st, drive({ along: 7, steer: 0 }), .5); assert.equal(st.side, 0);
  assert.deepEqual([...run(newSignals(), drive({ along: 7, steer: .6 }), 3)].sort(), [-1, 0]);
  for (const d of [{ along: 40, steer: .6 }, { along: 0, steer: .6 }, { along: -4, steer: .6 }, { along: 7, steer: .2 }, { along: 7, steer: .6, drifting: true }]) assert.deepEqual([...run(newSignals(), drive(d), 3)], [0], JSON.stringify(d));
  st = newSignals(); for (let i = 0; i < 300; i++) stepSignals(st, drive({ along: 7, steer: i % 40 < 20 ? .6 : -.6 }), DT); assert.equal(st.side, 0, 'weaving does not signal');
  st = newSignals(); run(st, drive({ along: 7, steer: .6 }), .6); let flips = 0, last = st.turn; for (let t = 0; t < BLINK * 5; t += DT) { stepSignals(st, drive({ along: 7, steer: .6 }), DT); if (st.turn !== last) { flips++; last = st.turn; } } assert(flips >= 9 && flips <= 11, `${flips} flips`);
}
const lamps = model => { const on = []; model.traverse(o => { if (/^vehicle-signal-\w+$/.test(o.name) && o.visible) on.push(o.name.slice(15)); }); return on.sort().join(); };
{ // on the car: the lamps show, by day too; every lamp lies on the body and glows outward; dents move them
  const model = buildVehicleTypeModel('car', 'sports'), lights = createVehicleLights(new THREE.Scene()), v = { kind: 'car', mesh: model, vel: new THREE.Vector3(0, 0, 20), renderQuat: new THREE.Quaternion(), grounded: true, steer: 0 };
  for (const night of [0, 1]) { lights.update(DT, v, night, { brake: 1 }); assert.equal(lamps(model), 'brake'); lights.update(DT, v, night, {}); assert.equal(lamps(model), ''); }
  v.vel.z = -4; lights.update(DT, v, 0, { brake: 1 }); assert.equal(lamps(model), 'reverse');
  v.vel.z = 7; v.steer = -.8; const seen = new Set(); for (let i = 0; i < 120; i++) { lights.update(DT, v, 0, {}); seen.add(lamps(model)); } assert.deepEqual([...seen].sort(), ['', 'left']);
  // held (replay, photo): stays as the node says
  const node = model.getObjectByName('signal-state'); node.position.set(1, 0, -1); lights.update(DT, v, 0, {}, true); assert.equal(lamps(model), 'brake,right');
  const S = model.userData.lights.signals; for (const k of ['brake', 'reverse', 'left', 'right']) { assert(S[k].length); for (const l of S[k]) assert(l.outline.flat().every(Number.isFinite)); }
  assert(S.left.every(l => l.at[0] > 0) && S.right.every(l => l.at[0] < 0));
  const brake = model.getObjectByName('vehicle-signal-brake'), before = brake.geometry.attributes.position.array.slice();
  applyCarDamageSites(model, [{ point: new THREE.Vector3(.87, .36, -2.2), normal: new THREE.Vector3(0, 0, 1), depth: .3 }]);
  assert(before.some((x, i) => Math.abs(x - brake.geometry.attributes.position.array[i]) > .05), 'a dent takes the lamp along'); applyCarDamageSites(model, []);
}
{ // a replay shows the lamps as they were, and gives the car back as it is
  const mesh = buildVehicleTypeModel('car', 'sports'), lights = createVehicleLights(new THREE.Scene()), buffer = createReplayBuffer();
  const v = { kind: 'car', mode: 'drive', mesh, pos: mesh.position, vel: new THREE.Vector3(0, 0, 20), renderQuat: mesh.quaternion, grounded: true, steer: 0 };
  lights.update(DT, v, 0, {}); for (let i = 0; i < 240; i++) { mesh.position.z += 20 * DT; lights.update(DT, v, 0, { brake: i >= 120 ? 1 : 0 }); buffer.record(v, DT); }
  assert(buffer.nodes.length < 160, `${buffer.nodes.length} parts fit the recorder`);
  const [a, b] = buffer.span(); for (const [t, want] of [[a + .5, ''], [b - .5, 'brake'], [a + 1, '']]) { buffer.pose(t, () => true); lights.update(DT, v, 0, {}, true); assert.equal(lamps(mesh), want); }
}
{ // other players: the same lamps after the merge, from what their state already carries; a cheaper car
  const model = bakeParts(paintedModel('car', {}, 'sports')), l = createVehicleLightLenses(model, 'car');
  const pz = { renderQuat: new THREE.Quaternion(), vel: new THREE.Vector3(0, 0, 15), steer: 0, grounded: true, input: { throttle: 0, brake: 1, handbrake: false } };
  l.update({ drive: readDrive(pz, pz.input), dt: DT }); assert.equal(lamps(model), 'brake');
  assert.equal(model.userData.interior, undefined); let near = 0; model.userData.bodyPivot.traverseVisible(o => { if (o.isMesh && !/^vehicle-/.test(o.name)) near++; }); assert(near <= 2, `${near} draws: body, wells`);
  l.dispose();
}
{ // dash: numbers and the gear change the picture only when they change; same number as the HUD
  const model = buildVehicleTypeModel('car', 'sports'), I = ensureGroundInterior(model, 'car', 'sports'), v = { vel: new THREE.Vector3(0, 0, 30), renderQuat: new THREE.Quaternion(), kind: 'car', type: 'sports', mesh: model, steer: 0, grounded: true, t: { topSpeed: 1100 } }, env = { dt: DT, night: 0, lights: false, input: { throttle: .5 }, engine: null };
  I.setVisible(true); assert(I.hidden.every(o => !o.visible)); for (let i = 0; i < 240; i++) I.update(v, env);
  assert.equal(I.readout.speed, speedValue(30)); const n = I.display.uploads; for (let i = 0; i < 100; i++) I.update(v, env); assert.equal(I.display.uploads, n, 'nothing uploaded while nothing changes');
  setUnits('imperial'); I.update(v, env); assert.equal(I.readout.speed, speedValue(30)); assert.equal(I.readout.unit, 'mph'); setUnits('metric');
  v.vel.z = 0; for (let i = 0; i < 90; i++) I.update(v, env); const gears = []; for (let s = 0; s < 100; s += .05) { v.vel.z = s; I.update(v, { ...env, input: { throttle: 1 } }); if (gears.at(-1) !== I.readout.gear) gears.push(I.readout.gear); }
  assert.deepEqual(gears, ['1', '2', '3', '4', '5', '6', '7']);
  v.vel.z = -4; I.update(v, env); assert.equal(I.readout.gear, 'R'); v.vel.z = 0; I.update(v, { ...env, input: {} }); assert.equal(I.readout.gear, 'N');
  // the running engine sound's gear wins
  v.vel.z = 30; I.update(v, { ...env, engine: { gear: 4, rpm: 5000 } }); assert.equal(I.readout.gear, '5');
  // hands: slow turns, holds and flicks: one always holds, a closed hand goes with the rim, none jumps, and both end where they began
  v.steer = 0; for (let i = 0; i < 120; i++) I.update(v, env); const rest = I.hands.sides.map(h => h.hand.position.clone()), last = rest.map(p => p.clone()); let lets = 0;
  for (const [to, rate, wait] of [[1, 1, .6], [0, 2, .8], [-1, 1, .6], [0, 2, .8], [1, 7, .1], [-1, 9, 0], [1, 9, 0], [0, 9, 1.5]]) for (let i = 0, n = Math.abs(to - v.steer) / rate * 60 + wait * 60; i < n; i++) {
    v.steer += Math.sign(to - v.steer) * Math.min(Math.abs(to - v.steer), rate * DT); I.update(v, env); const G = I.hands.grip.list; assert(!G.every(h => h.air), 'one hand holds'); if (G.some(h => h.air)) lets++;
    I.hands.sides.forEach((h, k) => { const p = h.hand.position; if (!G[k].lift) assert(Math.hypot(p.x, p.y) > .13 && Math.hypot(p.x, p.y) < .2, 'on the rim'); assert(p.distanceTo(last[k]) < .08, `no jump (${p.distanceTo(last[k]).toFixed(3)} m)`); last[k].copy(p); assert(h.arm.quaternion.toArray().every(Number.isFinite)); });
  }
  assert(lets > 20, 'takes new grips'); I.hands.sides.forEach((h, k) => assert(h.hand.position.distanceTo(rest[k]) < .01, 'back where it rests'));
  { const g = createGrip(), at = g.list.map(h => h.hold); g.step(0, DT); for (let t = 0; t <= .6; t += .02) { g.step(t, DT); g.list.forEach((h, k) => assert(Math.abs(h.p - (at[k] + h.s * t)) < 1e-9, 'a small turn: both go with the rim')); } }
  I.setVisible(false); assert(I.hidden.every(o => o.visible));
  const d = new Display(), c = new THREE.Color(1, 1, 1), row = [0, 1, 2].map(i => d.digit(i, 0, 1, c, new THREE.Color(0, 0, 0))); d.build(new THREE.MeshBasicMaterial()); setNumber(d, row, 7); assert.deepEqual(row.map(x => x.shown), [' ', ' ', 7]); setNumber(d, row, 4000); assert.deepEqual(row.map(x => x.shown), [9, 9, 9]);
}
{ // dirt
  const on = (where, seconds, s = newSoil()) => { for (let t = 0; t < seconds; t += .1) stepSoil(s, { speed: 25, grounded: true, ...where }, .1); return s; };
  let s = on({ surface: 3 }, 600); assert.deepEqual(s, newSoil(), 'a dry road stays clean');
  s = on({ surface: 2 }, 120); assert(s.dust > .9 && s.mud === 0 && s.snow === 0); s = on({ surface: 2, wetness: 1 }, 60); assert(s.mud > .9 && s.dust < .05);
  s = on({ surface: 3, snow: 1 }, 120); assert(s.snow > .5 && s.dust === 0); on({ surface: 3 }, 30, s); assert(s.snow === 0, 'melts');
  s = on({ surface: 2 }, 120); on({ surface: 3, wetness: 1, rain: 1 }, 30, s); assert(s.dust === 0, 'rain washes'); s = on({ surface: 2, wetness: 1 }, 60); on({ surface: 5 }, 6, s); assert(s.mud < .1, 'water washes');
  assert.deepEqual(on({ surface: 2, grounded: false }, 60), newSoil()); assert.deepEqual(clearSoil({ dust: 1, mud: 1, snow: 1 }), newSoil());
  const model = buildVehicleTypeModel('car', 'sports'); assert.deepEqual(model.userData.soil.value.toArray(), [0, 0, 0], 'clean when built (thumbnails)');
  for (const type of ['race', 'muscle', 'classic', 'rally', 'truck']) { const ud = buildVehicleTypeModel('car', type).userData; assert(ud.soil && ud.lights.signals, type); }
}
{ // mirrors: High and Ultra, from the seat, RATE times a second, everything put back
  const scene = new THREE.Scene(); scene.fog = new THREE.Fog('#abc', 100, 9000); let drawn = 0;
  const renderer = { info: { render: {} }, shadowMap: { autoUpdate: true }, getRenderTarget: () => null, setRenderTarget() {}, render() { drawn++; assert.equal(model.visible, false); assert(scene.fog.far < 300); assert.equal(renderer.shadowMap.autoUpdate, false); } };
  const model = buildVehicleTypeModel('car', 'sports'), I = ensureGroundInterior(model, 'car', 'sports'), M = createMirrors({ renderer, scene });
  for (const [level, seat, want] of [['high', I, RATE], ['ultra', I, RATE], ['medium', I, 0], ['low', I, 0], ['high', null, 0]]) { drawn = 0; M.frame(1, model, null, level); for (let i = 0; i < 60; i++) M.frame(DT, model, seat, level); assert(Math.abs(drawn - want) <= 1, `${level}: ${drawn}`); }
  assert.equal(scene.fog.far, 9000); assert.equal(model.visible, true); assert.equal(renderer.shadowMap.autoUpdate, true);
}
console.log('PASS vehicle parts: lamps, replay, other players, dash, gearbox, hands, dirt, mirrors');
