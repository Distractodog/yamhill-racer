// Vehicle garage and switching paths used by the V picker and Garage.
// `player` is a stand-in that always points at the vehicle you're in, so code that was handed "the car" once
// (challenges, pin guide, effects, sound, camera) follows a switch without knowing about it.
import { nearestBank } from './water.js';
import { groundSwitchSpawn } from './roadspawn.js';
import { getSwitchPlacement } from './switchplacement.js';
import { Car } from './car.js';
import { Bike, BIKE } from './bike.js';
import { Jet, JET } from './jet.js';
import { Heli } from './heli.js';
// Standalone simulations use the complete fleet. A saved selection must be ready
// before the type selector restores it. In ordinary play high flight installs it.
let needsShip = typeof window === 'undefined';
try { needsShip ||= localStorage.getItem('yr-space') === '1'; } catch {}
const Ship = needsShip ? (await import('./ship.js')).Ship : null;
import { wantModel } from './models/vehiclelook.js';
import { typeInfo } from './vehicletypes.js';
import { activeProxy } from './vehicle.js';
import { createVehicleTypeSelector } from './vehicletypeselector.js';

export const VEHICLES = [
  { kind: 'car', name: 'Car', help: '{throttle}/{brake} drive · {steerLeft}/{steerRight} steer · {handbrake} handbrake · {glider} glider' },
  { kind: 'bike', name: 'Dirt bike', help: '{throttle}/{brake} ride · {steerLeft}/{steerRight} steer · {lean} wheelie · {handbrake} rear-brake slide · in the air {throttle}/{brake} lean · {glider} glider' },
  { kind: 'jet', name: 'Jet', help: '{powerUp}/{powerDown} throttle · {noseDown}/{noseUp} pitch ({noseUp} = nose up) · {rollLeft}/{rollRight} roll · {rudderLeft}/{rudderRight} rudder + nose wheel · {airBrake} wheel / air brakes' },
];
export const vehicleInfo = kind => VEHICLES.find(v => v.kind === kind) || VEHICLES[0];

export function createVehicles({ scene, world, tuning, bikeTuning = { ...BIKE }, jetTuning = { ...JET }, canSwitch = () => true, roadPlacementAllowed = () => true }) {
  const car = new Car(world, tuning), bike = new Bike(world, bikeTuning), jet = new Jet(world, jetTuning);
  const all = { car, bike, jet };
  // Obsolete saved selections no longer choose a vehicle on startup.
  try { globalThis.localStorage?.removeItem('yr-vehicle-1'); } catch {}
  // a jet type with its own flight model (vehicletypes.js physics.flight) flies its own vehicle in the jet's slot
  const heli = new Heli(world), flights = { heli };
  const aircraft = [jet, heli];
  function installShip(Type) {
    if (!flights.ship) aircraft.push(flights.ship = new Type(world));
    return flights.ship;
  }
  if (Ship) installShip(Ship);
  const jetFor = id => flights[typeInfo('jet', id)?.physics?.flight] || jet;
  const types = createVehicleTypeSelector(all, { canSwitch, vehicleFor: (kind, id) => kind === 'jet' ? jetFor(id) : all[kind], onSelect: kind => switchVehicle(kind) });
  all.jet = jetFor(types.getType('jet'));
  let cur = car;
  scene.add(car.mesh);
  const player = activeProxy(() => cur);
  const listeners = [];
  let placeSwitch = () => false;

  // put `next` where the current vehicle is, facing the same way (a jet switched to in the air keeps flying)
  // air: an aircraft type swap in flight keeps flying at exactly this height, however low
  function switchTo(kind, options) {
    return canSwitch(kind, types.getType(kind)) && switchVehicle(kind, options);
  }
  // Type selection already checked the policy; internal swaps must not quit a race twice.
  function switchVehicle(kind, { place = true, air = false } = {}) {
    const next = all[kind]; if (!next) return false;
    // The default fighter may be flown directly, without a type change or a preview.
    if (kind === 'jet') wantModel(kind,types.getType(kind));
    if (next === cur) return true;
    const p = cur.pos.clone(), yaw = cur.heading(), sp = cur.vel.length();
    const agl = p.y - world.heightAt(p.x, p.z);
    cur.glide?.cancel?.();
    next.safe = cur.safe.slice();
    next._lastLoaded = cur._lastLoaded;
    if (place && !placeSwitch(next, cur)) {
      if (kind === 'jet' && air) keepFlying(next, p, cur.vel, yaw);
      else if (kind === 'jet' && agl > 30) next.placeInAir(p.x, p.y, p.z, Math.atan2(cur.vel.x, cur.vel.z) || yaw, Math.max(400, sp * 3.6));
      else {
        const placed = placeGround(next, p, yaw);
        if (placed === null) { cur.say?.('No safe ground found nearby', 3); return false; }
        if (!placed) { next.pos.copy(p); next.vel.set(0, 0, 0); next.reset(p.x, p.z, yaw); }
      }
    }
    scene.remove(cur.mesh);
    scene.add(next.mesh);
    cur = next;
    listeners.forEach(f => f(next));
    return true;
  }

  let roadHold = null;
  function placeGround(v, p, yaw) {
    if (!roadPlacementAllowed() || v.kind === 'jet') return false;
    let spot;
    if (v.kind === 'bike' && v.type !== 'sport') {
      const unsafe = Number.isFinite(cur.world.roofUnder?.(p.x, p.z, p.y)) || world.waterLevelAt(p.x, p.z) > world.heightAt(p.x, p.z);
      if (!unsafe) return false;
      const bank = nearestBank(world, p.x, p.z);
      spot = bank && { x: bank[0], z: bank[1], yaw };
    } else spot = groundSwitchSpawn(world, p.x, p.z, yaw, getSwitchPlacement());
    if (!spot) return null;
    // Start below roofs so reset asks for the road, even when the old vehicle was flying.
    v.pos.set(spot.x, world.heightAt(spot.x, spot.z), spot.z);
    v.reset(spot.x, spot.z, spot.yaw);
    v._lastLoaded = null;
    roadHold?.(v);
    return true;
  }

  // an aircraft swapped in flight takes over at exactly this spot and height (placeInAir alone keeps a floor above the
  // ground for other switches)
  function keepFlying(v, p, vel, yaw) {
    const sp = vel.length();
    v.placeInAir(p.x, p.y, p.z, (sp < 5 ? 0 : Math.atan2(vel.x, vel.z)) || yaw, Math.max(400, sp * 3.6));
    v.pos.y = p.y; v.afterReset();
  }

  // Garage type change in flight: flying stays flying. To / from a type with its own flight model, the jet slot's
  // vehicle is swapped in place; between types of the same vehicle (the selector resets it onto the ground) it is put
  // back in the air where it was.
  let flight = null;
  const setType = types.setType;
  types.setType = (kind, id, options) => {
    const v = all.jet;
    flight = kind === 'jet' && cur === v && v.mode === 'air' ? { p: v.pos.clone(), vel: v.vel.clone(), yaw: v.heading() } : null;
    try { return setType(kind, id, options); } finally { flight = null; }
  };
  types.onTypeChange(kind => {
    if (kind !== 'jet') { if (cur === all[kind]) placeGround(cur, cur.pos, cur.heading()); return; }
    const next = jetFor(types.getType('jet')), was = all.jet;
    if (next !== was) {
      all.jet = next; next.respawn = was.respawn; was.respawn = null;
      if (cur === was) switchVehicle('jet', { air: was.mode === 'air' });
    } else if (flight && cur === next) keepFlying(next, flight.p, flight.vel, flight.yaw);
  });

  // ---- V picker (vehiclepicker.js, attached by main.js once the paint exists). Its keys are read here, in this
  // listener's place among the game's capture listeners, so they stay ahead of the race list's / map's.
  let picker = null;
  if (typeof document !== 'undefined') addEventListener('keydown', e => picker?.keydown(e), true);
  // vehicle + type in one go (picker): the type first (setType keeps an aircraft flying), then the switch
  function choose(kind, id = null) {
    if (!all[kind]) return false;
    const changingType = id && id !== types.getType(kind);
    if (changingType && !api.setType(kind, id)) return false;
    if (kind !== cur.kind) return changingType ? switchVehicle(kind) : switchTo(kind);
    return true;
  }

  const api = {
    setRoadHold(fn) { roadHold = fn; },
    setSwitchPlacement(fn) { placeSwitch = fn; },
    player, all, car, bike, get jet() { return all.jet; }, heli, get ship() { return flights.ship; }, installShip, aircraft, switchTo, choose, ...types,
    vehicleFor: (kind, id) => kind === 'jet' ? jetFor(id) : all[kind],     // the vehicle that drives a type
    get current() { return cur; },
    onSwitch(f) { listeners.push(f); },
    get shown() { return picker?.selected || { kind: cur.kind, type: types.getType(cur.kind) }; },      // what the open picker has in the showroom
    show(from) { picker?.show(from); }, close() { picker?.close(); }, get open() { return !!picker?.open; },
    setPicker(p) { picker = p; },
  };
  return api;
}
