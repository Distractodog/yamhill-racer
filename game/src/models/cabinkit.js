// Building blocks for a closed cabin seen from the seat (jetcockpit.js, sportsinterior.js). Model space: +x left, +y up,
// +z forward, metres. Everything is a mesh in a plain Group; truckbikeparts.js batch() merges a group into one draw.
import * as THREE from 'three';
import { mesh, box } from './truckbikeparts.js';
import { seatForm } from './vehiclelook.js';

const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _n = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
export const solid = pos => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); return g; };

// Flat pieces (convex outlines of [x, y, z]) that all turn their face to the point `toward`: linings are never seen from behind.
export function linings(parent, mat, toward, polys) {
  const pos = []; _n.set(0, 0, 0);
  for (const poly of polys) for (let i = 1; i < poly.length - 1; i++) {
    _a.fromArray(poly[0]); _b.fromArray(poly[i]); _c.fromArray(poly[i + 1]);
    const n = _b.clone().sub(_a).cross(_c.clone().sub(_a)); if (n.lengthSq() < 1e-14) continue;
    const [b, c] = n.dot(_n.fromArray(toward).sub(_a)) < 0 ? [poly[i + 1], poly[i]] : [poly[i], poly[i + 1]];
    pos.push(...poly[0], ...b, ...c);
  }
  return mesh(parent, solid(pos), mat);
}
// the strips between neighbouring outlines with the same number of points
export const strips = rings => rings.slice(1).flatMap((r, j) => r.slice(1).map((p, i) => [rings[j][i], rings[j][i + 1], p, r[i]]));
export const mirror = pts => pts.map(([x, y, z]) => [-x, y, z]);

// a tapering limb from a to b (r0 at a, r1 at b), closed ends
export function limb(parent, mat, a, b, r0, r1 = r0, sides = 6, flat = 1) {
  _a.fromArray(a); _b.fromArray(b); const l = _a.distanceTo(_b), m = mesh(parent, new THREE.CylinderGeometry(r1, r0, l, sides), mat);
  m.position.copy(_a).add(_b).multiplyScalar(.5); m.quaternion.setFromUnitVectors(Y, _n.subVectors(_b, _a).normalize()); m.scale.z = flat; return m;
}

// Your own body below the neck. at: { hip, knee, ankle, toe } for the left side as [half distance from x, y, z];
// chest: [y, z] of the shoulders. colours: { suit, dark, boot, belt } materials.
export function seatedBody(parent, m, { x = 0, hip, knee, ankle, toe, chest, width = .19 }) {
  if (seatForm('body', parent, m, { x, hip, knee, ankle, toe, chest, width })) return;
  const P = (s, [d, y, z]) => [x + s * d, y, z];
  for (const s of [1, -1]) {
    limb(parent, m.suit, P(s, hip), P(s, knee), .088, .062, 7); mesh(parent, new THREE.IcosahedronGeometry(.066, 0), m.suit, ...P(s, knee));
    limb(parent, m.suit, P(s, knee), P(s, ankle), .060, .044, 7);
    // folds behind the knee and a pocket on the thigh, so a leg reads as cloth
    const q = t => P(s, hip.map((v, i) => v + (knee[i] - v) * t)); limb(parent, m.dark, q(.80), q(.84), .0665, .0655, 7);
    const mid = q(.52), pocket = box(parent, m.dark, .075, .014, .13, mid[0], mid[1] + .070, mid[2]); pocket.rotation.x = -Math.atan2(knee[1] - hip[1], knee[2] - hip[2]);
    limb(parent, m.boot, P(s, ankle.map((v, i) => v + (knee[i] - v) * .22)), P(s, ankle), .054, .050, 7);
    limb(parent, m.boot, P(s, ankle), P(s, toe), .050, .038, 6);
    const v = [[s * .085, chest[0] - .01, chest[1] + .085], [s * .055, hip[1] + .06, hip[2] + .165]];    // harness strap
    linings(parent, m.belt, [x, chest[0] + .1, chest[1] + 2], [[[x + v[0][0] - .02, v[0][1], v[0][2]], [x + v[0][0] + .02, v[0][1], v[0][2]], [x + v[1][0] + .02, v[1][1], v[1][2]], [x + v[1][0] - .02, v[1][1], v[1][2]]]]);
  }
  const base = [x, hip[1] - .03, hip[2] + .01], top = [x, chest[0], chest[1]];
  limb(parent, m.suit, base, top, width * .86, width, 8, .62); box(parent, m.belt, .07, .05, .02, x, hip[1] + .07, hip[2] + .165);
}

// A copy of an outside mesh's shape with an opening cut through its upper side: `outline` is a convex [x, z] polygon seen
// from above; only faces whose middle is above `over` are cut. The inside view shows it in place of the whole hull.
export function cutOpening(geometry, outline, over) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry, p = g.attributes.position, out = [];
  let area = 0; outline.forEach(([x, z], i) => { const [u, w] = outline[(i + 1) % outline.length]; area += x * w - u * z; });
  const line = area > 0 ? outline : [...outline].reverse(), side = (q, [ax, az], [bx, bz]) => (bx - ax) * (q[2] - az) - (bz - az) * (q[0] - ax);   // > 0: inside
  const clip = (poly, a, b, keep) => {
    const r = [];
    poly.forEach((q, i) => {
      const n = poly[(i + 1) % poly.length], d = side(q, a, b) * keep, e = side(n, a, b) * keep;
      if (d >= 0) r.push(q); if (d * e < 0) { const t = d / (d - e); r.push(q.map((v, k) => v + (n[k] - v) * t)); }
    });
    return r;
  };
  const add = poly => { for (let i = 1; i < poly.length - 1; i++) out.push(...poly[0], ...poly[i], ...poly[i + 1]); };
  for (let i = 0; i < p.count; i += 3) {
    let rest = [0, 1, 2].map(k => [p.getX(i + k), p.getY(i + k), p.getZ(i + k)]);
    if (rest[0][1] + rest[1][1] + rest[2][1] < over * 3) { add(rest); continue; }
    for (let k = 0; k < line.length && rest.length > 2; k++) { const a = line[k], b = line[(k + 1) % line.length]; add(clip(rest, a, b, -1)); rest = clip(rest, a, b, 1); }
  }
  return solid(out);
}
