import * as THREE from 'three';
const _c = new THREE.Color(), _lin = new Map();
// sRGB hex → linear rgb (THREE.Color converts sRGB input into the linear working space)
const lin = hex => { let v = _lin.get(hex); if (!v) { _c.set(hex); _lin.set(hex, v = [_c.r, _c.g, _c.b]); } return v; };
export class Shape {
  constructor() { this.p = []; this.c = []; }
  // one triangle; `want` = any vector on the side it should face (winding is flipped to match)
  tri(a, b, c, col, want) {
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-12) return;              // collapsed band: skip
    if (want && nx * want[0] + ny * want[1] + nz * want[2] < 0) { const t = b; b = c; c = t; }
    const k = lin(col); this.p.push(...a, ...b, ...c); for (let i = 0; i < 3; i++) this.c.push(k[0], k[1], k[2]);
  }
  quad(a, b, c, d, col, want) { this.tri(a, b, c, col, want); this.tri(a, c, d, col, want); }
  poly(pts, col, want) { for (let i = 1; i < pts.length - 1; i++) this.tri(pts[0], pts[i], pts[i + 1], col, want); }
  // a three.js geometry (already facing outward), moved by `matrix`
  geo(g, col, matrix = null) {
    const src = g.index ? g.toNonIndexed() : g; if (matrix) src.applyMatrix4(matrix);
    const a = src.attributes.position.array;
    for (let i = 0; i < a.length; i += 9) this.tri([a[i], a[i + 1], a[i + 2]], [a[i + 3], a[i + 4], a[i + 5]], [a[i + 6], a[i + 7], a[i + 8]], col);
    if (src !== g) src.dispose(); g.dispose();
  }
  // axis-aligned box (centre, size), optionally pitched by rx about its centre
  box(x, y, z, w, h, d, col, rx = 0) {
    const m = new THREE.Matrix4().makeRotationX(rx).setPosition(x, y, z);
    this.geo(new THREE.BoxGeometry(w, h, d), col, m);
  }
  triangles() { return this.p.length / 9; }
  meshes(mats) {
    const out = [];
    const make = (p, mat, c) => {
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
      if (c) g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3));
      g.computeVertexNormals();           // not indexed: every triangle keeps its own face normal (flat shading)
      const m = new THREE.Mesh(g, mat); m.castShadow = true; out.push(m);
    };
    if (this.p.length) make(this.p, mats.fixed, this.c);
    return out;
  }
}
export function lodBody(bodyPivot, near, far, distance = 70) {
  const lod = new THREE.LOD(); lod.name = 'body-lod';
  const group = (meshes, name) => { const g = new THREE.Group(); g.name = name; g.add(...meshes); return g; };
  lod.addLevel(group(near, 'body-near'), 0); lod.addLevel(group(far, 'body-far'), distance);
  bodyPivot.add(lod); return lod;
}
