// The Sports car's cabin: its roof, pillars, window frames and the skin under its windows, as seen from the seats
// (sportsinterior.js). Body space of the cabin, metres: +x the car's left, +y up, +z forward; carseats.js stands it in the body.
import * as THREE from 'three';

const _c = new THREE.Color();
const lin = hex => { _c.setStyle(hex, THREE.SRGBColorSpace); return [_c.r, _c.g, _c.b]; };
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], lerp = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norm = a => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); };
// faces that look into the car
function tri(p, a, b, c, want) { const n = want && cross(sub(b, a), sub(c, a)); if (want && n[0] * want[0] + n[1] * want[1] + n[2] * want[2] < 0) [b, c] = [c, b]; p.push(...a, ...c, ...b); }
// a hull through sections { z, pts }: pts = the right half from the bottom middle round to the top middle; closed(i, k): is there a face
function loft(p, sections, closed) {
  const rings = sections.map(s => s.pts.map(([x, y]) => [x, y, s.z])), full = r => [...r, ...r.slice(1, -1).reverse().map(([x, y, z]) => [-x, y, z])], n = rings[0].length;
  for (let i = 0; i < rings.length - 1; i++) {
    const A = full(rings[i]), B = full(rings[i + 1]), m = A.length;
    for (let j = 0; j < m; j++) {
      const j2 = (j + 1) % m, k = j < n - 1 ? j : m - 1 - j, a = A[j], b = B[j], c = B[j2], d = A[j2]; if (!closed(i, k)) continue;
      if (j < n - 1) { tri(p, a, b, c); tri(p, a, c, d); } else { tri(p, a, b, d); tri(p, b, c, d); }
    }
  }
  return rings;
}
// a flat piece on face (i, k) of the hull, on both sides: uv = [[along, across], …]
function decal(p, rings, i, k, uv, lift) {
  const A0 = rings[i][k], A1 = rings[i][k + 1], B0 = rings[i + 1][k], B1 = rings[i + 1][k + 1], at = (u, v) => { const q = lerp(lerp(A0, A1, v), lerp(B0, B1, v), u), n = norm(cross(sub(lerp(B0, B1, v), lerp(A0, A1, v)), sub(lerp(A1, B1, u), lerp(A0, B0, u)))); return [q.map((x, j) => x + n[j] * lift), n]; };
  for (const s of [1, -1]) { const side = ([x, y, z]) => [s * x, y, z], pts = uv.map(([u, v]) => side(at(u, v)[0])), n = side(at(.5, .5)[1]); for (let j = 1; j < pts.length - 1; j++) tri(p, pts[0], pts[j], pts[j + 1], n); }
}

// the skin the glass stands on: [z, half section]: the last four points are fender, deck edge, bonnet edge, middle
const KEYS = [
  [1.90, [[0, -.25], [.80, -.25], [.95, -.19], [.99, -.04], [1.00, .14], [.97, .44], [.74, .44], [.50, .21], [0, .20]]],
  [1.42, [[0, -.25], [.80, -.25], [.95, -.19], [1.00, -.02], [1.00, .20], [.99, .53], [.72, .53], [.52, .30], [0, .286]]],
  [0.95, [[0, -.25], [.80, -.25], [.94, -.19], [.955, .01], [.99, .24], [.97, .49], [.80, .49], [.56, .38], [0, .37]]],
  [0.20, [[0, -.25], [.80, -.25], [.92, -.19], [.93, .03], [.99, .26], [.97, .43], [.86, .43], [.50, .425], [0, .42]]],
  [-0.30, [[0, -.25], [.80, -.25], [.92, -.19], [.93, .05], [1.00, .30], [.98, .45], [.88, .46], [.50, .45], [0, .44]]],
  [-0.86, [[0, -.25], [.82, -.25], [.95, -.18], [1.03, .04], [1.06, .36], [1.04, .56], [.84, .57], [.48, .565], [0, .56]]],
  [-1.36, [[0, -.24], [.82, -.24], [.96, -.17], [1.05, .06], [1.07, .38], [1.05, .60], [.80, .60], [.46, .592], [0, .585]]],
  [-1.86, [[0, -.20], [.82, -.20], [.96, -.14], [1.04, .08], [1.05, .36], [1.03, .56], [.76, .56], [.44, .552], [0, .545]]],
  [-2.20, [[0, -.12], [.84, -.12], [.95, -.07], [1.00, .10], [1.00, .32], [.97, .46], [.70, .48], [.40, .475], [0, .47]]],
];
function profile(z) {
  let j = 0; while (j < KEYS.length - 2 && z < KEYS[j + 1][0]) j++;
  const [z0, a] = KEYS[j], [z1, b] = KEYS[j + 1], t = Math.min(1, Math.max(0, (z - z0) / (z1 - z0)));
  return a.map((p, i) => lerp(p, b[i], t));
}
const RINGS = Array.from({ length: 48 }, (_, i) => { const z = 1.90 - i * 4.10 / 47; return profile(z).map(([x, y]) => [x, y, z]); });

// Greenhouse: windscreen, roof, side glass, rear glass. Half points: belt, window sill, window top, roof edge, centre.
const CABIN = [
  { z: 1.00, pts: [[.84, .40], [.80, .405], [.66, .395], [.50, .365], [0, .355]] },     // base tucked under the bonnet
  { z: -0.10, pts: [[.88, .42], [.84, .445], [.64, .705], [.50, .748], [0, .757]] },
  { z: -0.62, pts: [[.90, .47], [.86, .50], [.65, .70], [.50, .738], [0, .747]] },
  { z: -1.18, pts: [[.84, .57], [.78, .60], [.56, .625], [.42, .635], [0, .635]] },
];
// what the seats are made to (cabin.js)
export const CABIN_FIT = { floor: -.20, seat: { x: .36, y: -.10, z: -.42 }, walls: [[.92, .69, .36], [.55, .80, .40], [-.10, .85, .425], [-.74, .85, .47]], front: .36, back: .545,
  dash: { z: .50, top: .40 }, wheel: [.34, .392, .13], head: [.34, .590, -.40] };
export function cabinLining() {
  const p = [], secs = CABIN.map(s => ({ z: s.z, pts: [[0, s.pts[0][1] - .06], [s.pts[0][0] - .02, s.pts[0][1] - .06], ...s.pts] })), pane = (i, k) => i === 0 && k > 2 || i === 1 && k === 3 || i === 2 && k > 3;
  const rings = loft(p, secs, (i, k) => k >= 2 && !pane(i, k));
  decal(p, rings, 0, 3, [[0, .86], [1, .91], [1, 1], [0, 1]], .004); decal(p, rings, 0, 4, [[0, 0], [1, 0], [1, .12], [0, .16]], .004);      // the pillars along the windscreen
  const g = new THREE.BufferGeometry(), c = lin('#7b8088'), all = new Float32Array(p.length); for (let i = 0; i < p.length; i += 3) all.set(c, i);
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('color', new THREE.BufferAttribute(all, 3)); g.computeVertexNormals(); return g;
}

// The body's own top skin under the windscreen and the rear window, `lift` above it and out to where it meets the glass:
// rows of points across the car at each z (the dash top and the parcel shelf of the inside view lie on it).
export function underGlass(zs, lift = .018) {
  const across = (pts, x) => { for (let i = 1; i < pts.length; i++) { const [a, b] = [pts[i - 1], pts[i]]; if (x <= a[0] && x >= b[0]) return a[1] + (b[1] - a[1]) * (a[0] - x) / (a[0] - b[0] || 1); } return -1; };
  const hull = (x, z) => { let y = -1; for (let i = 1; i < RINGS.length; i++) { const A = RINGS[i - 1], B = RINGS[i], za = A[7][2], zb = B[7][2]; if (z > za + .001 || z < zb - .001) continue; const t = za - zb < 1e-6 ? 0 : (za - z) / (za - zb), top = r => across(r.slice(5), x), a = top(A), b = top(B); if (a > -1 && b > -1) y = Math.max(y, a + (b - a) * t); } return y; };
  const glass = (x, z) => { let i = 1; while (i < CABIN.length - 1 && z < CABIN[i].z) i++; const a = CABIN[i - 1], b = CABIN[i], t = (z - a.z) / (b.z - a.z); return across(a.pts.map((p, k) => lerp(p, b.pts[k], t)), x) - (z < -.7 ? .035 : z > .9 ? .008 : 0); };   // (the rear quarter's panel is not flat)
  return zs.map(z => {
    let w = 0; while (w < .9 && hull(w + .005, z) < glass(w + .005, z)) w += .005;
    return Array.from({ length: 21 }, (_, i) => { const x = w * (i / 10 - 1), ax = Math.abs(x), y = Math.max(...[[0, 0], [.025, 0], [-.025, 0], [0, .03], [0, -.03]].map(([u, v]) => hull(Math.max(0, ax + u), z + v))); return [x, y + Math.max(0, Math.min(lift, (glass(ax, z) - y) * .6)), z]; });
  });
}
