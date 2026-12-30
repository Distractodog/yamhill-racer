// So the first crash of a session does not cost a slow frame (warmup.js runs both while the start map is up):
//   * dryRun(): the crash physics on a made-up flat world, a little at a time, so its code has run before.
//   * blastsOnce(scene): the blast's materials (detailed look) drawn in one real frame at size zero, then taken out.
// Nothing here can be seen or heard, and nothing touches the real world.
import * as THREE from 'three';
import { Wreck } from './wreck.js';
import { fxLook } from './fxlook.js';

const flat = { surfaceAt: () => 0, loadedAt: () => true, waterLevelAt: () => -Infinity, heightAt: () => 0, terrainAt: () => 0, buildingsNear: () => [], treesNear() {} };
const lake = { ...flat, heightAt: () => -9, terrainAt: () => -9, waterLevelAt: () => 0 };
export function dryRun(world = 'ground', steps = 60) {
  const from = { pos: new THREE.Vector3(0, 3, 0), quat: new THREE.Quaternion().setFromEuler(new THREE.Euler(.4, 0, .1)), vel: new THREE.Vector3(0, -50, 110), ang: new THREE.Vector3() };
  const w = new Wreck({ type: 'fighter', world: world === 'water' ? lake : flat, from, seed: 7, shadow: true });
  for (let i = 0; i < steps; i++) { w.step(1 / 120); w.events.length = 0; }
  return w;
}
export function blastsOnce(scene) {
  const group = new THREE.Group(), none = new THREE.Matrix4().makeScale(0, 0, 0); group.name = 'blast-warm';
  let left = 0;
  for (const m of fxLook()?.standing() || []) {
    if (m.isInstancedMesh) m.setMatrixAt(0, none); m.frustumCulled = false; group.add(m); left++;
    m.onAfterRender = () => { m.onAfterRender = () => {}; if (!--left) setTimeout(() => { group.removeFromParent(); for (const o of group.children) { o.geometry.dispose(); o.dispose?.(); } }, 0); };
  }
  if (left) scene.add(group);
}
