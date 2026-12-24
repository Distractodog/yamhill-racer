// The junction at the top of the campus approach (hilltop.js) and the drive beside the tennis courts, on the real tile:
// one outline without folds, nothing left of the two stubs, asphalt all the way across, no ground above a road, level
// courts, and the drawn faces at the height the car drives on.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { loadTile } from './lib/disktile.mjs';
import { CENTRE } from '../game/src/hilltop.js';
import { courtXZ } from '../game/src/campussat.js';
import { buildJunctions, drawnJunctions } from '../game/src/roads.js';
const t = await loadTile('0_0');
const find = list => list.find(j => j.c[0] === CENTRE[0] && j.c[1] === CENTRE[1]);
const j = find(t.renderJunctions), p = find(t.physicsJunctions);
assert(j && p, 'junction repaired in both sets');
assert.deepEqual(j.ring, p.ring);
let turned = 0;
j.ring.forEach((a, k) => {                       // seen from the centre the outline runs one way round: no folds
  const b = j.ring[(k + 1) % j.ring.length];
  const cross = (a[0] - j.c[0]) * (b[1] - j.c[1]) - (a[1] - j.c[1]) * (b[0] - j.c[0]);
  turned += Math.sign(cross);
});
assert.equal(Math.abs(turned), j.ring.length);
for (const [x, z] of [[-486.85, -199.22], [-480.93, -203.71]]) for (const list of [t.roads, t.renderRoads])
  assert(!list.some(r => Math.hypot(r.x[0] - x, r.z[0] - z) < 0.1), 'stub gone');
const ends = [[-477.23, -218.31], [-498.13, -223.22], [-501.41, -198.11], [-506.14, -210.96]];
for (const r of ends) assert(t.renderRoads.some(s => [0, s.n - 1].some(i => Math.hypot(s.x[i] - r[0], s.z[i] - r[1]) < 0.02)), 'arm kept');
const mesh = buildJunctions(drawnJunctions(t.renderRoads, [j]), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
mesh.updateMatrixWorld();
let checked = 0;
for (const [x, z] of ends) for (let k = 0; k <= 60; k++) {     // from each arm to the centre
  const s = 0.02 + 0.96 * k / 60, px = x + (j.c[0] - x) * s, pz = z + (j.c[1] - z) * s, y = t.heightAt(px, pz);
  assert.equal(t.surfaceAt(px, pz), 3, `asphalt at ${px},${pz}`);
  assert(y - t.terrainAt(px, pz) > 0.03, 'ground stays below the road');
  const hit = new THREE.Raycaster(new THREE.Vector3(px, y + 5, pz), new THREE.Vector3(0, -1, 0)).intersectObject(mesh)[0];
  assert(hit && Math.abs(hit.point.y - y) < 0.03, 'drawn height = driven height'); checked++;
}
for (const r of t.roads) if (r.kind !== 'trail') for (let i = 0; i < r.n; i++) {
  if (r.x[i] < -520 || r.x[i] > -430 || r.z[i] < -240 || r.z[i] > -95) continue;
  for (const o of [-0.95, -0.5, 0, 0.5, 0.95]) {
    const x = r.x[i] + r.lx[i] * o * r.hw, z = r.z[i] + r.lz[i] * o * r.hw;
    assert(t.terrainAt(x, z) < r.y[i] + r.c[i] * o * r.hw, `ground above the drive at ${x},${z}`); checked++;
  }
}
const level = t.terrainAt(...courtXZ(0, 0));
for (let u = -29; u <= 29; u++) for (let v = -14; v <= 14; v++) assert(Math.abs(t.terrainAt(...courtXZ(u, v)) - level) < 0.02, 'courts level');
console.log(`PASS hilltop junction: ${j.ring.length} outline points, ${checked} road samples, courts level at ${level.toFixed(2)} m`);
