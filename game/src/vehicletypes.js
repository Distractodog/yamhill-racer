// Type defaults layer over the existing Settings sliders as ratios. Factory types use the original
// tuning object directly; changing a slider remains live and never writes type defaults into storage.
import * as THREE from 'three';
import { TUNING_DEFAULTS } from './car.js';
import { BIKE, buildBikeModel } from './bike.js';
import { buildCarModel } from './carmodel.js';
import { buildTypeCarModel, buildSportBikeModel } from './vehicletypemodels.js';
import { JET, buildJetModel } from './jet.js';
import { AIRLINER_AIRFRAME, buildAirlinerModel } from './models/airliner.js';
import { BLACKBIRD_AIRFRAME, buildBlackbirdModel } from './models/blackbird.js';
import { buildStealthModel } from './models/stealth.js';
import { PROP_AIRFRAME, buildPropPlaneModel } from './models/propplane.js';
import { STUNT_AIRFRAME, buildStuntPlaneModel } from './models/stuntplane.js';
import { buildHeliModel } from './models/heli.js';
import { buildSpaceshipModel } from './models/spaceship.js';
import { primeWheelArch } from './wheeltravel.js';
import { buildHatchModel } from './models/hatch.js';
import { buildRallyModel } from './models/rally.js';
import { buildTankModel } from './models/tank.js';
import { buildSuvModel } from './models/suv.js';
import { CARS, buildPictureCar } from './models/picturecar.js';
import { dressed, wantModel } from './models/vehiclelook.js';

export const VEHICLE_TYPE_KEY = 'yr-vtype-1';
const TYPE_CATALOG = {
  car: [
    { id: 'race', name: 'Halcyon LM', description: 'Le Mans style race car. Very fast, stays flat in corners, poor on rough ground.', tuning: {}, colors: { body: '#1450d0', trim: '#ffffff', wheels: '#c9a24a' } },
    { id: 'sports', name: 'Comet S', description: 'Light sports car. Very fast, strong grip on asphalt, weak off the road.',
      tuning: { accel: 40, topSpeed: 1100, cornerGrip: 36, gripAlign: 19, restLength: .30, springK: 68000, damping: 5900 },
      physics: { mass: 1000, width: 1.1, length: 1, radius: .38, lean: .65, grip: [.52,.45,.60,1.12,.58,.9,1.1,1], drive: [.65,.55,.70,1,.68,1,1,1] },
      colors: { body: '#e9eef2', trim: '#d81f2a', wheels: '#5d6166' } },   // factory paint for this type (cosmetics.js); colours the player picked still win
    { id: 'hatch', name: 'Hatchback', description: 'Light and nimble, with a modest top speed.',
      tuning: { accel: 25, topSpeed: 480, steerRate: 9, turnResponse: 22, restLength: .40, springK: 50000, damping: 4900 },
      physics: { mass: 720, width: .88, length: .84, radius: .34, lean: 1.15 } },
    { id: 'muscle', name: 'Vandal GT', description: 'Heavy muscle car with a strong engine. A little less grip; the back slides out on power.',
      tuning: { accel: 40, topSpeed: 850, cornerGrip: 28, gripAlign: 10, driftAlign: 2, driftBoost: 6, turnResponse: 16, restLength: .40, springK: 70000, damping: 7500 },
      physics: { mass: 1500, width: 1.02, length: 1, radius: .38, lean: 1.35, grip: [.72,.66,.80,.98,.78,.95,1,1], drive: [.75,.68,.80,1,.78,1,1,1] },
      colors: { body: '#0c6b3c', trim: '#ffffff', wheels: '#c3c7cb' } },
    { id: 'rally', name: 'Kestrel RS', description: 'Rally hatchback. Quick steering and the surest grip on gravel and grass.',
      tuning: { accel: 32, topSpeed: 600, cornerGrip: 28, gripAlign: 15, steerRate: 10, turnResponse: 24, restLength: .48, springK: 60000, damping: 6500 },
      // grass, forest floor, trail, asphalt, gravel, water, concrete, running track: loose grip beats the truck; road grip below sports.
      physics: { mass: 1250, width: .98, length: .84, radius: .36, lean: 1.1, grip: [1.48,1.45,1.5,1.02,1.5,1,1,1], drive: [1.35,1.3,1.4,1,1.4,1,1,1] },
      colors: { body: '#ff5a0c', trim: '#ffffff', wheels: '#eef0f2' } },
    { id: 'tank', name: 'Tank', description: 'Heavy armour, steady tracks and diesel torque. Slow, planted off-road driving.',
      cam: { dist: 8.5, high: 3.5 },
      tuning: { accel: 8, topSpeed: 70, brakeDecel: 18, steerLock: .38, steerRate: 3, turnResponse: 6, cornerGrip: 25,
        restLength: .65, springK: 240000, damping: 28000, snap: 100, downforce: .004 },
      physics: { mass: 6000, width: 1.65, length: 1.65, radius: .46, lean: .12,
        grip: [1.5,1.45,1.5,1,1.5,1,1,1], drive: [1.3,1.25,1.3,1,1.3,1,1,1] },
      colors: { body: '#5b6540', trim: '#3a3f2c', wheels: '#3a3f2c' } },
    { id: 'suv', name: 'SUV', description: 'Tall, soft suspension and sure footing on dirt and gravel.',
      tuning: { accel: 22, topSpeed: 650, cornerGrip: 27, turnResponse: 13, restLength: .62, springK: 70000, damping: 7500, downforce: .0015 },
      physics: { mass: 1500, width: 1.12, length: 1.05, radius: .46, lean: 2, grip: [1.22,1.2,1.22,.96,1.25,1,1,1] } },
    { id: 'truck', name: 'Nomad X', description: 'Tall, heavy trophy truck. Soft long springs and strong grip off the road.',
      tuning: { accel: 16, topSpeed: 420, cornerGrip: 25, steerRate: 5, turnResponse: 10, restLength: .85, springK: 85000, damping: 10500, downforce: .0008 },
      physics: { mass: 2300, width: 1.34, length: 1.25, radius: .60, lean: 1.7, grip: [1.45,1.4,1.45,.92,1.45,1,1,1] },
      colors: { body: '#ffb000', trim: '#ffffff', wheels: '#4a4d52' } },
  ],
  bike: [
    { id: 'dirt', name: 'Dirt bike', description: 'Original dirt bike. Shift for wheelies.', tuning: {} },
    { id: 'sport', name: 'Sport bike', description: 'Fast on asphalt; fairings, tucked rider and poor off-road grip. No Shift wheelies.',
      tuning: { accel: 36, topSpeed: 520, cornerGrip: 31, gripAlign: 16, powerSlide: .6, travel: .24, springK: 18500, damping: 1550 },
      physics: { noWheelie: true, grip: [.38,.30,.45,1.16,.42,1,1.1,1], drive: [.45,.35,.55,1,.5,1,1,1] } },
  ],
  // aircraft: the jet's flight model (jet.js) with each type's numbers; physics = its airframe (jet.js FIGHTER_AIRFRAME keys).
  // physics.flight names a flight model other than the jet's (vehicles.js swaps the jet slot to it).
  jet: [
    { id: 'fighter', name: 'Fighter jet', description: 'Original swept-wing jet. Fast, retracting gear, needs a long run.', tuning: {} },
    { id: 'stealth', name: 'Stealth fighter', description: 'Faceted twin-engine fighter. Faster, sharper turns and a slightly higher stall speed.',
      // Terminal speed scales with sqrt(thrust / (liftK * cd0)); ~25% above the fighter.
      tuning: { thrust: 22.5, liftK: .00205, maxG: 10, minG: -3, rollRate: 3.4, yawRate: .65, rotateKmh: 250 },
      colors: { body: '#424a53', trim: '#727b83' } },
    { id: 'blackbird', name: 'SR-71 Blackbird', description: 'Mach 3 spy plane. Fastest aircraft: long take-off, wide turns, lands fast.',
      // Gear-up level terminal speed sqrt(thrust / (liftK * cd0)) ≈ 3,500 km/h.
      tuning: { thrust: 10, liftK: .0013, cd0: .008135, maxG: 3.5, minG: -1,
        rollRate: .85, yawRate: .18, rotateKmh: 360, landKmh: 580, landSink: 6 },
      physics: BLACKBIRD_AIRFRAME, colors: { body: '#16181c', trim: '#2c3036' } },
    { id: 'airliner', name: 'Jumbo jet', description: 'Four-engine jumbo jet. Needs a long straight road to take off; slow, heavy and steady.',
      tuning: { thrust: 4.2, throttleRate: .25, liftK: .003, cd0: .0198, maxG: 2.5, minG: -.5,
        rollRate: .45, yawRate: .12, rotateKmh: 280, landKmh: 330, landSink: 6, brakes: 10 },
      physics: AIRLINER_AIRFRAME, colors: { body: '#f2f2ee', trim: '#1f5fae' } },
    { id: 'prop', name: 'Prop plane', description: 'High-wing trainer, about 250 km/h. Slow stall, short take-off and landing: easy on roads and fields.',
      tuning: { gravity: 11, thrust: 4.6, throttleRate: .8, liftK: .01763, cl0: .3, clA: 4.5, stallA: .28, cd0: .04, cdK: .08,
        maxG: 4.5, minG: -2, rollRate: 1.4, yawRate: .5, rotateKmh: 60, brakes: 6, landSink: 9, landKmh: 230, landUp: .85 },
      physics: PROP_AIRFRAME },
    { id: 'stunt', name: 'Stunt plane', description: 'Light aerobatic plane, about 400 km/h. Very fast roll, tight loops, tail wheel.',
      tuning: { gravity: 12, thrust: 8, throttleRate: 1.2, liftK: .01027, cl0: .05, clA: 4.8, stallA: .3, cd0: .05, cdK: .06,
        maxG: 9, minG: -6, rollRate: 4.5, yawRate: 1.2, rotateKmh: 90, brakes: 7, landSink: 7, landKmh: 260, landUp: .88 },
      physics: STUNT_AIRFRAME },
    { id: 'heli', name: 'Helicopter', description: 'Hovers, lands on any flat spot. W/S up and down, A/D turn, arrows tilt to fly that way; let go to hover.',
      tuning: {}, physics: { flight: 'heli' } },
    { id: 'ship', name: 'Spaceship', description: 'A metallic craft for exploring space.',
      tuning: {}, secret: 'yr-space', physics: { flight: 'ship' } },
  ],
};
const AIRCRAFT_MODELS = {
  airliner: buildAirlinerModel,
  stealth: buildStealthModel, blackbird: buildBlackbirdModel, prop: buildPropPlaneModel, stunt: buildStuntPlaneModel, heli: buildHeliModel, ship: buildSpaceshipModel };
function browserStorage() { try { return globalThis.localStorage; } catch { return null; } }
// All public lists share this gate, including thumbnails, warm-up and multiplayer consumers.
export function vehicleTypes(kind, { storage = browserStorage(), race = false } = {}) {
  return TYPE_CATALOG[kind]?.filter(type => {
    if (!type.secret) return true;
    if (race) return false;
    try { return storage?.getItem(type.secret) === '1'; } catch { return false; }
  });
}
export const VEHICLE_TYPES = Object.fromEntries(Object.keys(TYPE_CATALOG).map(kind => [kind, null]));
for (const kind of Object.keys(TYPE_CATALOG)) Object.defineProperty(VEHICLE_TYPES, kind, {
  enumerable: true, get: () => vehicleTypes(kind),
});
export const typeInfo = (kind, id, storage = browserStorage()) =>
  vehicleTypes(kind, { storage })?.find(t => t.id === id) || TYPE_CATALOG[kind]?.[0];
export function sanitizeVehicleTypes(value, storage = browserStorage()) {
  return Object.fromEntries(Object.keys(TYPE_CATALOG).map(kind => [kind, typeInfo(kind, value?.[kind], storage).id]));
}
export function loadVehicleTypes(storage = browserStorage()) {
  try { return sanitizeVehicleTypes(JSON.parse(storage?.getItem(VEHICLE_TYPE_KEY) || '{}'), storage); }
  catch { return sanitizeVehicleTypes(null, storage); }
}
export function buildVehicleTypeModel(kind, id, storage = browserStorage()) {
  const type = typeInfo(kind, id, storage)?.id;
  return dressed(kind, type, () => plainTypeModel(kind, type, storage));      // (the detailed look, look/vehicles.js)
}
function plainTypeModel(kind, type, storage) {
  if (kind === 'car' && CARS[type]) { const t = typeInfo(kind, type, storage); return buildPictureCar(type, t.physics, { ...TUNING_DEFAULTS, ...t.tuning }); }
  if (kind === 'car' && type === 'hatch') return buildHatchModel(type, typeInfo(kind, type, storage).physics, typeInfo(kind, type, storage).tuning);
  if (kind === 'car' && type === 'tank') return buildTankModel(type, typeInfo(kind, type, storage).physics, typeInfo(kind, type, storage).tuning);
  if (kind === 'car' && type === 'rally') return buildRallyModel(type, typeInfo(kind, type, storage).physics, typeInfo(kind, type, storage).tuning);
  if (kind === 'car' && type === 'suv') return buildSuvModel(type, typeInfo(kind, type, storage).physics, typeInfo(kind, type, storage).tuning);
  if (kind === 'car') return type === 'race' ? buildCarModel() : buildTypeCarModel(type, typeInfo(kind, type, storage).physics, typeInfo(kind, type, storage).tuning);
  if (kind === 'bike') return type === 'dirt' ? buildBikeModel() : buildSportBikeModel();
  if (kind === 'jet') return AIRCRAFT_MODELS[type]?.() || buildJetModel();
  throw new Error(`No vehicle types for ${kind}`);
}
export function applyVehicleType(vehicle, id, storage = browserStorage()) {
  const spec = typeInfo(vehicle.kind, id, storage);
  if (!spec) return null;
  if (!vehicle._typeBaseTuning) {
    vehicle._typeBaseTuning = vehicle.t;
    vehicle._typeMounts = vehicle.wheels.map(w => w.mount?.clone());
  }
  const defaults = vehicle.kind === 'car' ? TUNING_DEFAULTS : vehicle.kind === 'jet' ? JET : BIKE;
  const base = vehicle._typeBaseTuning;
  if (vehicle.type !== spec.id) vehicle.damage?.repair();
  vehicle.type = spec.id; wantModel(vehicle.kind, spec.id);
  vehicle.name = spec.name;
  vehicle.typePhysics = spec.physics || null;
  vehicle.t = Object.keys(spec.tuning).length ? Object.create(base) : base;
  for (const [key, value] of Object.entries(spec.tuning)) Object.defineProperty(vehicle.t, key, {
    enumerable: true, get: () => base[key] * value / defaults[key],
  });
  if (vehicle.kind === 'car') {
    const p = spec.physics;
    vehicle.cam = spec.cam; // Tank's larger hull needs room; other car types keep the camera defaults.
    vehicle.typeHalf = p ? new THREE.Vector3(.9 * p.width, .38, 2.15 * p.length) : null;
    vehicle.half = p ? { x: 1.15 * p.width, front: 2.4 * p.length, back: -2.4 * p.length } : undefined;
    vehicle.wheels.forEach((w, i) => {
      w.mount.copy(vehicle._typeMounts[i]);
      if (p) { w.mount.x *= p.width; w.mount.z *= p.length; }
    });
  }
  if (vehicle.kind === 'jet') vehicle.setAirframe?.(spec.physics);
  // Keep the vehicle instance (challenges/camera/glider refer to it), replacing only its owned model.
  const old = vehicle.mesh, model = typeModel(vehicle, spec.id, storage);
  vehicle.glide?.cancel();
  if (model === old) return null;
  if (vehicle.glide?.mesh) model.add(vehicle.glide.mesh);
  model.position.copy(old.position); model.quaternion.copy(old.quaternion);
  old.parent?.add(model); old.removeFromParent(); vehicle.mesh = model;
  return old;          // still this vehicle's model for that type: don't dispose it (changing back reuses it)
}
// A vehicle's model for a type, built on first use and then kept, so a type change only swaps meshes: no rebuild,
// no disposed materials (three.js would compile their shaders again on the next use). warmup.js builds them early.
export function typeModel(vehicle, id, storage = browserStorage()) {
  const first = vehicle.mesh.name === 'jet-ship' ? 'ship' : vehicle.kind === 'jet' && vehicle.mesh.userData.mainRotor ? 'heli' : VEHICLE_TYPES[vehicle.kind][0].id;
  const models = vehicle._typeModels ||= new Map([[first, vehicle.mesh]]);     // the model it was built with
  id = typeInfo(vehicle.kind, id, storage).id;
  let model = models.get(id);
  if (!model) {
    model = buildVehicleTypeModel(vehicle.kind, id, storage);
    if (vehicle.kind !== 'jet') primeWheelArch(model);
    models.set(id, model);
  }
  return model;
}
