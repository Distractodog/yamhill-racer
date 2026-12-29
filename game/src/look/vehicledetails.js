// Small parts the detailed look adds to each vehicle, in the old model's own space. add(place) → Parts by paint role;
// what is given to `fixed` keeps its own colour. See partskit.js for the tools.
import * as THREE from 'three';

// a brake that stands still in the wheel: drilled disc, bell and a caliper; side ±1, x = the disc's outer face
export function brake(k, { r, side, x, color = '#c79a1c', at = .72 }) {
  const flip = new THREE.Matrix4().makeRotationY(side < 0 ? Math.PI : 0), R = r;
  k.moved(flip, () => {
    k.turned([[R * .97, x - .026], [R, x - .024], [R, x - .002], [R * .985, x], [R * .60, x], [R * .57, x + .016], [.001, x + .016]], 48, '#a4a8ac', 'steel', { hard: .8 });
    for (let i = 0; i < 36; i++) { const a = i / 36 * Math.PI * 2, q = R * [.70, .80, .90][i % 3], c = [x + .0007, q * Math.cos(a), q * Math.sin(a)]; k.panel([0, 1, 2, 3, 4, 5].map(j => [c[0], c[1] + .0045 * Math.cos(j * Math.PI / 3), c[2] + .0045 * Math.sin(j * Math.PI / 3)]), [1, 0, 0], '#1b1d20', 'iron'); }
    // caliper: a curved block over the disc's rim
    const a0 = at - .42, a1 = at + .42, rows = 8, sec = a => [[R * .60, x + .034], [R * 1.05, x + .034], [R * 1.13, x + .014], [R * 1.13, x - .040], [R * 1.05, x - .056], [R * .60, x - .056]].map(([q, h]) => [h, q * Math.cos(a), q * Math.sin(a)]);
    const S = Array.from({ length: rows + 1 }, (_, i) => sec(a0 + (a1 - a0) * i / rows)), P = [], mid = sec(at).reduce((s, p) => s.map((v, i) => v + p[i] / 6), [0, 0, 0]);
    const tri = (a, b, c, out) => { const u = b.map((v, i) => v - a[i]), v = c.map((q, i) => q - a[i]), m = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]; if (m[0] * out[0] + m[1] * out[1] + m[2] * out[2] < 0) P.push(...a, ...c, ...b); else P.push(...a, ...b, ...c); };
    for (let i = 0; i < rows; i++) { const c = sec(a0 + (a1 - a0) * (i + .5) / rows).reduce((s, p) => s.map((v, q) => v + p[q] / 6), [0, 0, 0]); for (let j = 0; j < 6; j++) { const m = (j + 1) % 6, out = S[i][j].map((v, q) => (v + S[i + 1][m][q]) / 2 - c[q]); tri(S[i][j], S[i][m], S[i + 1][m], out); tri(S[i][j], S[i + 1][m], S[i + 1][j], out); } }
    for (const e of [0, rows]) for (let j = 1; j < 5; j++) tri(S[e][0], S[e][j], S[e][j + 1], S[e][0].map((v, i) => i ? v - mid[i] : 0));
    k.soup(P, color, 'gloss', { crease: 50, bevel: 0, follow: false });
  });
}

// a wiper: arm from its pivot, blade along the glass
export function wiper(k, pivot, elbow, from, to) { k.tube(pivot, [pivot[0], pivot[1] + .018, pivot[2] + .004], .014, '#15161a', 'plastic', { r2: .010 }); k.pipe([[pivot[0], pivot[1] + .014, pivot[2]], elbow], [.007, .005], '#15161a', 'plastic', { seg: 6 }); k.pipe([from, to], .0055, '#0e0f11', 'rubber', { seg: 6 }); }

export function sportsDetails(add, model) {
  const { wheels, lod } = model.userData, k = add(lod).fixed;
  for (const w of wheels) { const h = w.holder, s = Math.sign(h.position.x), wide = w.front ? .27 : .36; brake(add(h, true).fixed, { r: w.r * .765 * .80, side: s, x: wide / 2 - .105, at: w.front ? 2.3 : .85 }); }
  // door handles, exhaust pipes inside their surrounds, wing bolts, wipers
  for (const s of [1, -1]) {
    k.box(.012, .020, .15, [s * .992, .335, -.16], '#0e0f12', 'gloss', { bevel: .004 });
    k.tube([s * .20, .03, -2.250], [s * .20, .03, -2.273], .052, '#8b8f95', 'chrome', { seg: 28 }); k.tube([s * .20, .03, -2.272], [s * .20, .03, -2.275], .043, '#060607', 'dark', { seg: 24, bevel: .001 });
    for (const z of [-1.90, -2.02]) k.tube([s * .45, .69, z], [s * .45, .715, z], .010, '#8d9297', 'steel', { seg: 8, bevel: .003 });
  }
  wiper(k, [.10, .388, .985], [.30, .425, .90], [-.10, .455, .815], [.52, .435, .86]);
}
