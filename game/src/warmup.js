// Start-up warm-up, so the first V switch or Garage type change doesn't stutter: three.js compiles a material's shader
// the first time it is drawn, which stalls that frame. Here every vehicle type's model is built (once; vehicletypes.js
// typeModel keeps it), painted, given its light lenses and compiled against the game scene (its lights and fog), one
// model per frame while the player is still on the spawn map; then everything else in the scene, hidden pieces too
// (glider wings, wreck smoke). After that a switch or type change only swaps meshes that are ready to draw.
// step() once a frame from main.js; done = finished.
import * as THREE from 'three';
import { groundsMaterial } from './campusgrounds.js';
import { VEHICLE_TYPES, buildVehicleTypeModel, typeModel } from './vehicletypes.js';
import { ensureGroundInterior } from './models/interiors.js';
import { seatsToWarm, onModel } from './models/vehiclelook.js';
import { wheelLook } from './wheelblur.js';
import { standing as wreckStanding } from './wrecklook.js';
import { raceLook } from './racelook.js';
import { blastsOnce, dryRun } from './wreckwarm.js';

export function createWarmup({ renderer, scene, camera, vehicles, cosmetics, lights }) {
  const tasks = [];
  for (const [kind, types] of Object.entries(VEHICLE_TYPES)) for (const { id } of types) tasks.push(() => {
    const vehicle = vehicles.vehicleFor(kind, id);
    if (!vehicle) return null;
    const model = typeModel(vehicle, id);
    cosmetics?.prepare(kind, model);
    lights?.prepare(model, vehicle.kind);
    if (kind === 'car') vehicle.damage?.prepare(model);
    model.updateMatrixWorld(true);
    if (kind !== 'jet') model.userData.wheels?.forEach(w => wheelLook(w));      // what its wheels look like when they are fast
    return compile(model, scene);
  });
  tasks.push(() => compile(scene));
  tasks.push(() => compile(wreckStanding(), scene));      // the dark inside of a torn aircraft (wrecklook.js)
  for (let i = 0; i < 6; i++) tasks.push(() => { dryRun(i % 2 ? 'water' : 'ground'); });      // and the crash itself: its first use would be a slow frame
  tasks.push(() => { blastsOnce(scene); });
  // the detailed look's interiors (none without it): their code, pictures and shaders, on models that are never shown
  for (const [kind, type] of seatsToWarm()) tasks.push(() => {
    const model = buildVehicleTypeModel(kind, type), seat = kind === 'jet' ? model.userData.cockpit?.build() : ensureGroundInterior(model, kind, type); if (!seat) return null;
    return compile(seat.group, scene);
  });
  // The campus lawn and walks: their map tile is not there yet, and the first look at them (often in full flight) was a
  // frame of 150 ms. One small stand-in, never drawn, keeps their shader ready.
  tasks.push(() => {
    const geometry = new THREE.BufferGeometry();
    for (const name of ['position', 'normal', 'color']) geometry.setAttribute(name, new THREE.Float32BufferAttribute(new Float32Array(9), 3));
    const mesh = new THREE.Mesh(geometry, groundsMaterial(1)); mesh.receiveShadow = true;
    return compile(mesh, scene);
  });
  // the detailed look's race things (none without it): or the first race would wait for their shaders
  if (raceLook.on) tasks.push(() => compile(raceLook.on.warm(), scene));
  // a model that got its shape from a file later: its lamps, its dents' groundwork and its fast wheels
  onModel((name, model) => {
    const [kind, type] = name.split('/'), vehicle = model && vehicles.vehicleFor(kind, type); if (!vehicle?._typeModels || ![...vehicle._typeModels.values()].includes(model)) return;
    if (!model.userData.picture) lights?.renew(model, kind); if (kind === 'car' && vehicle.damage) vehicle.damage.applied = -1;
    const steps = [() => { if (kind === 'car') vehicle.damage?.prepare(model); }, ...(kind === 'jet' ? [] : model.userData.wheels || []).map(w => () => wheelLook(w))], next = () => { steps.shift()(); if (steps.length) later(next); }, later = fn => typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 400 }) : setTimeout(fn, 20); later(next);      // (one in each quiet moment: no frame waits for all of them)
  });
  let busy = false;
  function compile(object, target = null) {
    // compileAsync lets the driver compile in the background (KHR_parallel_shader_compile) where it can
    if (renderer.compileAsync) return renderer.compileAsync(object, camera, target);
    renderer.compile(object, camera, target); return null;
  }
  return {
    get done() { return !tasks.length && !busy; },
    step() {
      if (busy || !tasks.length) return;
      let pending = null;
      try { pending = tasks.shift()(); } catch (e) { console.warn('warm-up:', e); }
      if (!pending?.then) return;
      busy = true;            // (never wait on one model more than 3 s)
      Promise.race([pending, new Promise(r => setTimeout(r, 3000))]).catch(e => console.warn('warm-up:', e)).finally(() => { busy = false; });
    },
  };
}
