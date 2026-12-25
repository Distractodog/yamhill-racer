// The drawing of bridge decks, rails, trusses and piers. What stands where comes from bridgeplan.js, which
// bridgerails.js also makes solid.
import * as THREE from 'three';
import { planBridgeSteps, DEPTH, BARS, RAIL_TOP, RAIL_WIDTH, PIER } from './bridgeplan.js';

const CONCRETE = 0xb5b6ae, RAIL = 0xc8cbc4, STEEL = 0x95b9a1;
class Builder {
  constructor() { this.p = []; this.c = []; }
  beam(a, b, width, depth, hex) {
    const along = new THREE.Vector3().subVectors(new THREE.Vector3(...b), new THREE.Vector3(...a));
    if (along.lengthSq() < 1e-8) return;
    along.normalize();
    const side = new THREE.Vector3().crossVectors(along, Math.abs(along.y) > .95 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(0, 1, 0)).normalize().multiplyScalar(width / 2);
    const up = new THREE.Vector3().crossVectors(side, along).normalize().multiplyScalar(depth / 2);
    const pts = [a, b].flatMap(p => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([s, u]) =>
      [p[0] + side.x * s + up.x * u, p[1] + side.y * s + up.y * u, p[2] + side.z * s + up.z * u]));
    this.solid(pts, hex);
  }
  solid(pts, hex) {
    const col = new THREE.Color(hex); // three.js converts sRGB hex to linear vertex colour
    for (const [i, j, k, l] of [[0, 3, 2, 1], [4, 5, 6, 7], [0, 1, 5, 4], [1, 2, 6, 5], [2, 3, 7, 6], [3, 0, 4, 7]])
      for (const n of [i, k, j, i, l, k]) { this.p.push(...pts[n]); this.c.push(col.r, col.g, col.b); }
  }
  geometry() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    g.computeVertexNormals(); g.computeBoundingSphere(); return g;
  }
}
const railing = (m, plan, hex) => {
  for (const { a, b } of plan.rails) for (const h of BARS) m.beam([a[0], a[1] + h, a[2]], [b[0], b[1] + h, b[2]], .16, .16, hex);
  for (const [x, y, z] of plan.posts) m.beam([x, y + .05, z], [x, y + RAIL_TOP, z], RAIL_WIDTH, RAIL_WIDTH, CONCRETE);
};
function addBridge(plan, m, far) {
  const { r, L, at, sides } = plan;
  // Concrete fascia outside the road skirt, and a closed slab underneath it. Sample
  // the road every ~4 m (~12 m far) to follow curved/superelevated decks.
  const n = Math.max(1, Math.ceil(L / (far ? 12 : 4)));
  for (let i = 0; i < n; i++) {
    const a = L * i / n, b = L * (i + 1) / n;
    // Each half follows its own cross slope; its top stays below the road surface.
    for (const [j, edge] of sides.entries()) {
      const lo = Math.min(0, edge), hi = Math.max(0, edge);
      m.solid([a, b].flatMap(s => [at(s, hi, -DEPTH), at(s, lo, -DEPTH), at(s, lo, -.03), at(s, hi, -.03)]), CONCRETE);
      m.beam(at(a, edge + (j ? -.15 : .15), -.55), at(b, edge + (j ? -.15 : .15), -.55), .3, DEPTH, CONCRETE);
    }
  }
  if (!far) railing(m, plan, r.bridge === 'truss' ? STEEL : RAIL);
  for (const { bottom, top } of plan.piers) m.beam(bottom, top, PIER[0], PIER[1], CONCRETE);
  for (const [a, b, width, depth, detail] of plan.frame) if (!far || !detail) m.beam(a, b, width, depth, STEEL);
}
// One merged mesh per tile per level; no per-frame geometry work or extra shadows.
export function* buildBridgeSteps(td, material) {
  const plans = yield* planBridgeSteps(td); if (!plans) return null;
  const meshes = [], report = { piers: plans.flatMap(p => p.piers), overhead: plans.flatMap(p => p.overhead) };
  for (const far of [false, true]) {
    const m = new Builder();
    for (const plan of plans) { addBridge(plan, m, far); yield 'bridges'; }
    if (!far && plans.extra) railing(m, plans.extra, RAIL);
    const mesh = new THREE.Mesh(m.geometry(), material); mesh.name = far ? 'bridges-far' : 'bridges';
    mesh.receiveShadow = !far; mesh.visible = far; meshes.push(mesh);
  }
  const bounds = plans.map(({ L, at }) => { const p = at(L / 2); return { x: p[0], z: p[2], radius: L / 2 }; });
  return { near: meshes[0], far: meshes[1], bounds, report };
}
export function showBridges(bridges, cam) {
  if (!bridges) return;
  const near = bridges.bounds.some(b => Math.hypot(cam.x - b.x, cam.z - b.z) < b.radius + 350);
  bridges.near.visible = near; bridges.far.visible = !near;
}
