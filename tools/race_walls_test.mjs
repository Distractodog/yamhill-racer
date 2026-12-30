// The race car's cockpit sides: no road between the wheel, your hands and the bodywork, and nothing goes through the
// walls from lock to lock. No browser.   node tools/race_walls_test.mjs
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildVehicleTypeModel } from '../game/src/vehicletypes.js';
import { ensureGroundInterior } from '../game/src/models/interiors.js';
import './lib/cabins.mjs';
import { createCockpitView } from '../game/src/models/cockpit.js';
import { SIDES, HOLE } from '../game/src/models/raceinterior.js';
const V = (...a) => new THREE.Vector3(...a), model = buildVehicleTypeModel('car', 'race'), I = ensureGroundInterior(model, 'car', 'race');
const camera = new THREE.PerspectiveCamera(66, 16 / 9, .3, 2200), view = createCockpitView(camera), state = { vel: V(0, 0, 20), pos: V(), steer: 0, mesh: model, damage: null, t: { topSpeed: 300 } };
view(model, true, state); model.updateMatrixWorld(true); I.camera(camera); camera.updateMatrixWorld(true);
// the padded edge at z: half width and height, and the half width of the wall's foot
const edge = z => { let i = 0; while (i < SIDES.length - 2 && z < SIDES[i + 1][0]) i++; const a = SIDES[i], b = SIDES[i + 1], t = (a[0] - z) / (a[0] - b[0]); const p = HOLE[Math.min(i, 6)], q = HOLE[Math.min(i + 1, 6)]; return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t, p + (q - p) * t - .010]; };
const toBody = new THREE.Matrix4().copy(I.mount.matrixWorld).invert(), ray = new THREE.Raycaster(), at = V();
let looks = 0, closest = 9;
for (const lock of [-1, -.5, 0, .5, 1]) {
  state.steer = lock; I.update(state, { dt: 1 / 60, input: { steer: lock } }); model.updateMatrixWorld(true);
  for (let z = -.1; z <= .54; z += .04) { const [w, y] = edge(z); for (let k = -1; k <= 1.001; k += .1) {
    ray.set(camera.position, at.set(k * w, y, z).applyMatrix4(I.mount.matrixWorld).sub(camera.position).normalize()); looks++;
    assert(ray.intersectObject(model).some(h => h.object.visible && h.distance < 1.6), `wheel at ${lock}: you see the road through the opening at ${(k * w).toFixed(2)}, ${z.toFixed(2)}`);
  } }
  // hands, sleeves and wheel: at the height of the walls they stay between them, and behind the padding across the front
  const m = new THREE.Matrix4(); for (const part of [I.hands.group, I.controls]) part.traverse(o => { if (!o.isMesh || !o.visible) return;
    const p = o.geometry.attributes.position; m.multiplyMatrices(toBody, o.matrixWorld);
    for (let i = 0; i < p.count; i++) { at.fromBufferAttribute(p, i).applyMatrix4(m); if (at.z < SIDES.at(-1)[0] || at.z > .60) continue;
      const [w, y, foot] = edge(Math.min(at.z, .55)), low = .235; if (at.y > y + .008 || at.y < low) continue;
      const inner = at.y > y - .040 ? w - .028 : foot + (w - .016 - foot) * (at.y - .22) / (y - .036 - .22), room = inner - Math.abs(at.x);
      closest = Math.min(closest, room); assert(room > .002, `wheel at ${lock}: ${o.name || o.parent.name || 'a part'} is ${(-room * 1000).toFixed(0)} mm into the wall at ${at.toArray().map(v => v.toFixed(3))}`);
      assert(at.y > .312 || at.z < .53, `wheel at ${lock}: ${o.name || 'a part'} is in the padding ahead at ${at.toArray().map(v => v.toFixed(3))}`); } });
}
console.log(`PASS: ${looks} looks into the opening end on the car; hands and wheel stay ${(closest * 1000).toFixed(0)} mm clear of the walls`);
