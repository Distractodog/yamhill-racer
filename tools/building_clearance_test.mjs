// Regressions for snapped L-shaped wings and decorations on a bend.
// These two real outlines previously put near-mesh vertices in the road
// even with 1.05 m between the baked outline and the asphalt.
import assert from 'node:assert/strict';
import { planFootprint, footprintMeshes } from '../game/src/townmodel.js';
import { inPoly } from '../game/src/campus.js';

const footprints = [
  [[29450.36,15832.78],[29450.56,15821.92],[29433.82,15821.61],[29433.53,15837.11],[29441.96,15837.27],[29442.04,15832.63]],
  [[36672.51,-20874.27],[36685.13,-20874.42],[36684.88,-20895.36],[36708.01,-20895.65],[36707.86,-20907.84],[36672.09,-20907.39]],
];

function outside(pts, x, z) {
  if (inPoly(pts, x, z)) return 0;
  let d = Infinity;
  for (let i = 0; i < pts.length; i++) {
    const [a,b] = pts[i], [c,e] = pts[(i+1)%pts.length], u = c-a, v = e-b;
    const t = Math.max(0, Math.min(1, ((x-a)*u+(z-b)*v)/(u*u+v*v)));
    d = Math.min(d, Math.hypot(x-a-t*u, z-b-t*v));
  }
  return d;
}

for (const pts of footprints) {
  const plan = planFootprint({ pts, h: 5 }, []);
  for (const part of plan.parts)
    for (const p of part.pts) assert(outside(pts, ...p) <= .05);
  // Road samples at the middle of a wall can miss a much closer end.
  const meshes = footprintMeshes(plan, () => 0, () => ({ gap: 3, main: true }));
  for (const mesh of [meshes.near, meshes.far]) {
    const v = mesh.attributes.position.array;
    for (let i = 0; i < v.length; i += 3)
      assert(outside(pts, v[i], v[i+2]) < 1.05, 'detail exceeds the setback');
    mesh.dispose();
  }
}
console.log('PASS building walls, eaves and street details');
