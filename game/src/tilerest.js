// Two savings for the thousands of things a map tile brings, both felt most in fast flight (new tiles all the time).
import * as THREE from 'three';

// A tile's things never move, but three.js works out the place of every object again in every frame. Do it once and
// leave them alone. `moving`: the one group whose parts do move (scenery.js: flags, birds, smoke).
export function holdStill(group, moving = null) {
  group.updateMatrixWorld(true);
  const visit = o => {
    if (o === moving) return;
    o.matrixAutoUpdate = o.matrixWorldAutoUpdate = false;
    for (const child of o.children) visit(child);
  };
  visit(group);
}

// The sphere around a block of trees (unit-height shapes: a tree reaches no further than REACH times its size from its
// middle). three.js's own sum goes through every tree several times over, for the near and for the far trees.
const REACH = 0.85;
export function treeBounds(matrices) {
  const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity], n = matrices.length;
  const mid = (i, k) => matrices[i + 12 + k] + matrices[i + 4 + k] * 0.55;
  for (let i = 0; i < n; i += 16) for (let k = 0; k < 3; k++) { const v = mid(i, k); if (v < lo[k]) lo[k] = v; if (v > hi[k]) hi[k] = v; }
  const c = lo.map((v, k) => (v + hi[k]) / 2); let r = 0;
  for (let i = 0; i < n; i += 16) {
    const size = Math.max(Math.hypot(matrices[i], matrices[i + 1], matrices[i + 2]), Math.hypot(matrices[i + 4], matrices[i + 5], matrices[i + 6]), Math.hypot(matrices[i + 8], matrices[i + 9], matrices[i + 10]));
    r = Math.max(r, Math.hypot(mid(i, 0) - c[0], mid(i, 1) - c[1], mid(i, 2) - c[2]) + size * REACH);
  }
  return new THREE.Sphere(new THREE.Vector3(...c), n ? r : -1);
}
