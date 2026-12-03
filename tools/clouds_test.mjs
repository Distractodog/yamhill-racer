// node tools/clouds_test.mjs: clouds.js builds both looks, halves on Low, stays finite and inside its recycle radius
// at fighter / stealth speeds, follows rain, and hides above 20 km and in the space view.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CLOUD_CEILING, CLOUD_RADIUS, CLOUD_STYLES, createClouds } from '../game/src/clouds.js';
import { createWind } from '../game/src/wind.js';

const wind = createWind({ seed: 7, world: { heightAt: () => 60 } });
const atmo = rain => ({ cycle: { out: { rain, look: { hemi: [.7, .8, .9], ambient: 1.4, night: 0 } } } });
const finite = clouds => clouds.meshes.every(m => m.instanceMatrix.array.subarray(0, m.count * 16).every(Number.isFinite));
const average = (clouds, at = new THREE.Vector3()) => {
  let n = 0;
  for (let i = 0; i < 40; i++) { at.set(i * 2900 - 50000, 300, i * -1700 + 9000); clouds.update(0, at); n += clouds.count; }
  return n / 40;
};

for (const style of CLOUD_STYLES) {
  const scene = new THREE.Scene();
  const high = createClouds({ scene, style, wind, atmosphere: atmo(0) });
  assert.equal(high.style, style); assert(scene.getObjectByName('clouds'));
  assert(high.meshes.every(m => m.isInstancedMesh && m.geometry.attributes.position.count > 0 && m.geometry.attributes.color));
  const lowClouds = createClouds({ scene: new THREE.Scene(), style, quality: () => 'low', atmosphere: atmo(0) });
  const h = average(high), l = average(lowClouds), ratio = l / h;
  assert(h > 20, `${style}: some clouds (${h})`); assert(ratio > .35 && ratio < .65, `${style}: Low halves the count (${ratio.toFixed(2)})`);
  const wet = createClouds({ style, atmosphere: atmo(1) });
  assert(average(wet) > h * 1.3, `${style}: more clouds in rain`);
  assert(wet.meshes[0].material.color.r < high.meshes[0].material.color.r, `${style}: greyer in rain`);

  for (const [name, kmh] of [['fighter', 1733], ['stealth', 2170]]) {
    const clouds = createClouds({ style, wind, atmosphere: atmo(.3) }), cam = new THREE.PerspectiveCamera();
    const v = kmh / 3.6, dt = 1 / 60;
    cam.position.set(-500, 1800, 200);
    for (let i = 0; i < 1000; i++) {
      const a = i / 300;
      cam.position.x += Math.cos(a) * v * dt; cam.position.z += Math.sin(a) * v * dt; cam.position.y = 1800 + 600 * Math.sin(i / 90);
      wind.update(dt); clouds.update(dt, cam);
      assert(finite(clouds), `${style} ${name}: finite matrices at frame ${i}`);
      for (let k = 0; k < clouds.count; k++) {
        const flat = Math.hypot(clouds.centres[k * 3] - cam.position.x, clouds.centres[k * 3 + 2] - cam.position.z);
        assert(flat <= CLOUD_RADIUS + 1e-6, `${style} ${name}: cluster ${k} at ${flat.toFixed(0)} m`);
      }
      // every drawn instance stays inside the camera's far plane (1600 m on Low)
      if (i % 50 === 0) for (const m of clouds.meshes) for (let j = 0; j < m.count; j++) {
        const e = m.instanceMatrix.array, o = j * 16, d = Math.hypot(e[o + 12] - cam.position.x, e[o + 13] - cam.position.y, e[o + 14] - cam.position.z);
        const r = Math.hypot(e[o], e[o + 1], e[o + 2]) + Math.hypot(e[o + 4], e[o + 5], e[o + 6]);
        assert(d + r < 1600, `${style} ${name}: instance reaches ${(d + r).toFixed(0)} m`);
      }
    }
    assert(clouds.count > 0 && clouds.visible);
    assert(Number.isFinite(clouds.drift.x) && Number.isFinite(clouds.drift.z));
    clouds.dispose();
  }

  high.update(.016, new THREE.Vector3(0, CLOUD_CEILING + 1, 0)); assert(!high.visible && high.count === 0, `${style}: hidden in space`);
  high.update(.016, new THREE.Vector3(0, 1000, 0)); assert(high.visible);
  high.update(.016, new THREE.Vector3(0, 1000, 0), true); assert(!high.visible, `${style}: hidden in the space view`);
  high.update(NaN, new THREE.Vector3(NaN, 0, 0)); assert(!high.visible && finite(high));
  high.dispose(); assert(!scene.getObjectByName('clouds'));
}
assert.equal(createClouds({ style: 'nope' }).style, 'puffy');
console.log('clouds_test: ok');
