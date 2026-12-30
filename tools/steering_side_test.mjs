// Which way is right? From the key's own sign (main.js: input.steer = right - left, so + = right) through the real physics to
// everything that shows it: the vehicle's path, the front wheels, the steering wheel and hands, handlebars, turn lamps and
// dash arrows, the aircraft's sticks and yokes. Model space has +x on the driver's LEFT.   node tools/steering_side_test.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as THREE from 'three';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { Bike, BIKE } from '../game/src/bike.js';
import { VEHICLE_TYPES, applyVehicleType, buildVehicleTypeModel } from '../game/src/vehicletypes.js';
import { makeWorld } from '../game/src/data.js';
import { ensureGroundInterior } from '../game/src/models/interiors.js';
import './lib/cabins.mjs';
import { createVehicleLights } from '../game/src/lights.js';

const main = readFileSync(new URL('../game/src/main.js', import.meta.url), 'utf8');
assert.match(main, /input\.steer = \(k\('steerRight'\) \? 1 : 0\) - \(k\('steerLeft'\) \? 1 : 0\)/, '+1 is the right key');
assert.match(main, /J\.roll = \(k\('rollRight'\) \? 1 : 0\) - \(k\('rollLeft'\) \? 1 : 0\)/);
const world = makeWorld({ tile: 2000, hstep: 4, tiles: [], extent: [-1e7, -1e7, 1e7, 1e7], spawn: [0, 0] });
Object.assign(world, { heightAt: () => 0, groundAt: () => 0, terrainAt: () => 0, surfaceAt: () => 3, normalAt: (x, z, out = new THREE.Vector3()) => out.set(0, 1, 0), loadedAt: () => true, mapContains: () => true });
const DT = 1 / 120, input = o => ({ throttle: 0, brake: 0, steer: 0, handbrake: false, lean: false, ...o }), at = (o, p, m) => o.localToWorld(new THREE.Vector3(...p)).applyMatrix4(m);
for (const kind of ['car', 'bike']) for (const { id } of VEHICLE_TYPES[kind]) for (const steer of [1, -1]) {
  const v = kind === 'car' ? new Car(world, { ...TUNING_DEFAULTS }) : new Bike(world, { ...BIKE }); applyVehicleType(v, id); v.reset(0, 0, 0);
  for (let i = 0; i < 240; i++) v.step(DT, input()); v.vel.set(0, 0, 7);
  const side = -steer, name = `${kind}/${id} steer ${steer}`, lights = createVehicleLights(new THREE.Scene()), seen = new Set();      // side: + = left, as x
  for (let i = 0; i < 150; i++) { v.step(DT, input({ steer, throttle: .3 })); if (i % 2) lights.update(DT * 2, v, 0, input({ steer, throttle: .3 })); v.mesh.traverse(o => { if (/^vehicle-signal-(left|right)$/.test(o.name) && o.visible) seen.add(o.name.slice(15)); }); }
  assert(v.pos.x * side > .2, `${name}: goes ${steer > 0 ? 'right' : 'left'} (x ${v.pos.x.toFixed(2)})`);
  if (kind === 'car' && id === 'sports') assert.deepEqual([...seen], [steer > 0 ? 'right' : 'left'], `${name}: the lamps on that side`);
  const ud = v.mesh.userData; v.syncMesh?.(DT); v.mesh.updateMatrixWorld(true); const inv = v.mesh.matrixWorld.clone().invert();
  const front = ud.wheels?.find(w => w.front);
  if (kind === 'car' && front && id !== 'tank') { const n = at(front.holder, [0, 0, 1], inv).sub(at(front.holder, [0, 0, 0], inv)); assert(n.x * side > .05, `${name}: front wheels (${n.x.toFixed(3)})`); }
  if (kind === 'bike') { const n = at(ud.bars, [0, 0, 1], inv).sub(at(ud.bars, [0, 0, 0], inv)); assert(n.x * side > .05, `${name}: handlebars`); }
  const I = ensureGroundInterior(v.mesh, kind, id); I.setVisible(true); I.update(v, { dt: DT, input: input({ steer }) }); v.mesh.updateMatrixWorld(true);
  if (id === 'tank') {                                                     // the lever on that side is pulled back, the other one is not
    for (let i = 0; i < 90; i++) I.update(v, { dt: DT, input: input({ steer }) }); const [l, r] = I.levers.map(o => o.rotation.x), [pulled, other] = steer > 0 ? [r, l] : [l, r]; assert(pulled < -.15 && other > pulled + .15, `${name}: levers ${l.toFixed(2)} ${r.toFixed(2)}`);
    ud.turret.rotation.y = side * .5; I.update(v, { dt: DT, input: input({ steer }) }); v.mesh.updateMatrixWorld(true); const g = I.group.getObjectByName('gun-pointer'), tip = at(g, [0, .05, 0], inv).sub(at(g, [0, 0, 0], inv)), gun = at(ud.barrel, [0, 0, 1], inv).sub(at(ud.barrel, [0, 0, 0], inv)); assert(tip.x * side > .01 && gun.x * side > .1, `${name}: the gun pointer shows the gun's side`); ud.turret.rotation.y = 0;
  } else if (kind === 'car') {
    const up = I.controls.localToWorld(new THREE.Vector3(0, .15, 0)), hub = I.controls.localToWorld(new THREE.Vector3()); up.sub(hub).transformDirection(inv);
    assert(up.x * side > .3, `${name}: the wheel's top goes ${steer > 0 ? 'right' : 'left'} (${up.x.toFixed(2)})`);
  }
  if (kind === 'bike') { v.mesh.updateMatrixWorld(true); const n = at(I.controls, [0, 0, 1], inv).sub(at(I.controls, [0, 0, 0], inv)); assert(n.x * side > .05, `${name}: the bars in your hands`); }
  if (I.hands) { const [l, r] = I.hands.sides.map(h => h.hand.position.y); assert((steer < 0 ? l : r) < (steer < 0 ? r : l) - .05, `${name}: the hand on that side pulls down`); }
  I.setVisible(false);
}
for (const roll of [1, -1]) {                                              // stick: jet.js sets the ailerons and elevator from the keys
  const model = buildVehicleTypeModel('jet', 'fighter'), C = model.userData.cockpit.build(), v = { mesh: model, vel: new THREE.Vector3(0, 0, 200), renderPos: new THREE.Vector3(), renderQuat: new THREE.Quaternion(), throttle: 1 }; C.setVisible(true);
  assert.match(readFileSync(new URL('../game/src/jet.js', import.meta.url), 'utf8'), /elevator\.rotation\.x = -J\.pitch \* 0\.35;[^]*aileronL\.rotation\.x = J\.roll \* 0\.35/);
  model.userData.aileronL.rotation.x = roll * .35; model.userData.elevator.rotation.x = -.35; for (let i = 0; i < 60; i++) C.update(v);
  const top = new THREE.Vector3(0, .4, 0).applyEuler(C.cabin.stick.rotation); assert(top.x * -roll > .05, `roll ${roll}: stick`); assert(top.z < -.03, 'nose up: the stick comes back'); assert(C.cabin.lever.rotation.x > 0, 'full power: the lever is forward');
}
for (const id of ['airliner', 'prop', 'stunt', 'heli']) for (const roll of [1, -1]) {      // yokes with the hand that holds them, the stunt plane's stick, the helicopter's cyclic and collective
  const model = buildVehicleTypeModel('jet', id), C = model.userData.cockpit.build(), J = model.userData, v = { mesh: model, vel: new THREE.Vector3(0, 0, 60), renderPos: new THREE.Vector3(), renderQuat: new THREE.Quaternion(), throttle: 1, rotor: 1, input: { jet: { roll, pitch: 1, thr: 1, yaw: 0 } } }; C.setVisible(true);
  const hand = () => { const b = new THREE.Box3(); model.updateMatrixWorld(true); C.group.traverse(o => { if (o.name === 'driver-hands') b.setFromObject(o.children[0], true); }); return b.getCenter(new THREE.Vector3()); };
  for (let i = 0; i < 60; i++) { v.input.jet.roll = v.input.jet.pitch = v.input.jet.thr = 0; C.update(v); } const rest = hand();
  Object.assign(v.input.jet, { roll, pitch: 1, thr: 1 }); if (J.aileronL) { J.aileronL.rotation.x = roll * .35; J.elevator.rotation.x = -.35; } for (let i = 0; i < 90; i++) C.update(v);
  const top = new THREE.Vector3(0, .4, 0).applyEuler(C.cabin.stick.rotation); assert(top.x * -roll > .04, `${id} roll ${roll}: the control goes that way (${top.x.toFixed(2)})`);
  if (id === 'airliner' || id === 'prop') { const now = hand(); assert((now.y - rest.y) * roll > .03, `${id} roll ${roll}: the left hand goes ${roll > 0 ? 'up' : 'down'} (${(now.y - rest.y).toFixed(2)})`); assert(now.z < rest.z - .02, `${id}: nose up, the yoke comes back`); } else assert(top.z < -.03, `${id}: nose up, the stick comes back`);
  if (id === 'heli') assert(C.cabin.lever.rotation.x < -.05, 'climbing: the collective comes up'); else assert(C.cabin.lever.rotation.x > .05, `${id}: full power, the lever is forward`);
}
console.log('PASS: steer + goes right everywhere: path, front wheels, bars, steering wheel, hands, lamps, stick');
