// Small parts the detailed look adds to each vehicle, in the old model's own space. add(place) → Parts by paint role;
// what is given to `fixed` keeps its own colour. See partskit.js for the tools.
import * as THREE from 'three';
import { rider, posed, trunk } from './riders.js';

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

// ---- bikes
const lodOf = group => group.children.find(o => o.isLOD);
// a brake disc of a bike: drilled ring on a carrier with arms; R outside, r inside
export function bikeDisc(k, { x, R, r, hub = .05, arms = 5, carrier = '#39414a' }) {
  k.turned([[r, x - .0025], [R, x - .0025], [R, x + .0025], [r, x + .0025], [r, x - .0025]].reverse(), 56, '#aab0b5', 'steel', { hard: .8 });
  for (const s of [1, -1]) for (let i = 0; i < 40; i++) { const a = i / 40 * Math.PI * 2 + (i % 4) * .035, q = r + (R - r) * [.2, .42, .63, .84][i % 4]; k.panel([0, 1, 2, 3, 4, 5].map(j => [x + s * .0029, q * Math.cos(a) + .0038 * Math.cos(j * Math.PI / 3), q * Math.sin(a) + .0038 * Math.sin(j * Math.PI / 3)]), [s, 0, 0], '#17191c', 'iron'); }
  for (let i = 0; i < arms; i++) { const a = i / arms * Math.PI * 2; k.tube([x, hub * .8 * Math.cos(a), hub * .8 * Math.sin(a)], [x, (r + .006) * Math.cos(a + .25), (r + .006) * Math.sin(a + .25)], .0085, carrier, 'iron', { r2: .006, seg: 8 }); k.tube([x - .006, (r + .006) * Math.cos(a + .25), (r + .006) * Math.sin(a + .25)], [x + .006, (r + .006) * Math.cos(a + .25), (r + .006) * Math.sin(a + .25)], .009, '#c9a24a', 'gold', { seg: 10, bevel: .002 }); }
  k.tube([x - .006, 0, 0], [x + .006, 0, 0], hub, carrier, 'iron', { seg: 24, bevel: .002 });
}
export function caliper(k, x, y, z, turn = 0, color = '#bfa05b') { k.moved(new THREE.Matrix4().makeRotationX(turn).setPosition(x, y, z), () => { k.box(.050, .094, .046, [0, 0, 0], color, 'gold', { bevel: .010 }); for (const s of [1, -1]) { for (const q of [-.022, .022]) k.tube([s * .023, q, 0], [s * .0275, q, 0], .014, '#8b7237', 'gold', { seg: 14, bevel: .002 }); k.tube([s * .022, s * .044, 0], [s * .029, s * .044, 0], .006, '#6b7076', 'steel', { seg: 6 }); } }); }
// a chain round two sprockets in the plane x: front [y, z, r], rear [y, z, r]
export function chain(k, x, [y0, z0, r0], [y1, z1, r1], teeth = true) {
  const L = Math.hypot(y1 - y0, z1 - z0), run = Math.atan2(y1 - y0, z1 - z0), lean = Math.asin((r1 - r0) / L), line = [], turn = (cy, cz, r, a, b, n) => { for (let i = 0; i <= n; i++) { const w = a + (b - a) * i / n; line.push([x, cy + r * Math.sin(w), cz + r * Math.cos(w)]); } }, H = Math.PI / 2;
  turn(y0, z0, r0, run + Math.PI + H - 0 + lean - Math.PI, run + Math.PI + H + Math.PI - lean - Math.PI + 0, 12); turn(y1, z1, r1, run - H - lean, run + H + lean, 18); line.push(line[0]);
  for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i], d = Math.hypot(b[1] - a[1], b[2] - a[2]); if (d < 1e-4) continue; const n = Math.max(1, Math.round(d / .032)), up = Math.atan2(b[1] - a[1], b[2] - a[2]); for (let j = 0; j < n; j++) { const e = (j + .5) / n; k.box(.013, .013, d / n * .94, [x, a[1] + (b[1] - a[1]) * e, a[2] + (b[2] - a[2]) * e], '#6f7378', 'chain', { rx: -up, bevel: 0 }); } }
  if (teeth) for (const [y, z, r] of [[y0, z0, r0], [y1, z1, r1]]) k.moved(new THREE.Matrix4().makeTranslation(x, y, z), () => k.turned([[r - .02, -.003], [r + .004, -.003], [r + .004, .003], [r - .02, .003]].reverse(), 32, '#8d9297', 'steel', { hard: .8 }));
}
export function bubble(k, sections, color = '#101a22') {
  const n = 22, rows = sections.map(([z, w, b, t]) => Array.from({ length: n + 1 }, (_, i) => { const a = Math.PI * i / n, c = Math.cos(a), s = Math.sin(a); return [Math.sign(c) * w * Math.abs(c) ** .72, b + (t - b) * s ** .72, z]; }));
  const fine = []; for (let i = 0; i < rows.length - 1; i++) for (let q = 0; q < 3; q++) { const e = q / 3, P = j => rows[Math.max(0, Math.min(rows.length - 1, j))]; fine.push(rows[i].map((_, m) => [0, 1, 2].map(x => { const a = P(i - 1)[m][x], b = P(i)[m][x], c = P(i + 1)[m][x], d = P(i + 2)[m][x]; return .5 * (2 * b + (c - a) * e + (2 * a - 5 * b + 4 * c - d) * e * e + (3 * b - a - 3 * c + d) * e * e * e); }))); } fine.push(rows.at(-1));
  k.skin(fine.map(r => [...r, ...r.slice(1, -1).reverse().map(([x, y, z]) => [x * .985, y - .004, z])]), color, 'glass'); k.pipe(fine.at(-1), .005, '#0c0d0f', 'rubber', { seg: 6 });
  for (const s of [0, 1]) for (const i of [3, 8, 12]) { const p = fine[i][s ? n - 1 : 1]; k.ball(p, [.006, .006, .006], '#8d9297', 'steel', { seg: 8 }); }
}
export function sportBikeDetails(add, model) {
  const { wheels, body = model.userData.lightMount, bars, rider: man } = { ...model.userData }, k = add(lodOf(body)).fixed;
  for (const w of wheels) { const x = w.front ? .075 : .105, d = add(lodOf(w.spin), true).fixed, h = add(w.holder, true).fixed; for (const s of w.front ? [1, -1] : [1]) { bikeDisc(d, { x: s * x, R: .176, r: .122 }); caliper(h, s * (x + .002), .10, -.12, -.88); } if (!w.front) d.turned([[.075, -.112], [.112, -.112], [.112, -.107], [.075, -.107]].reverse(), 40, '#8d9297', 'steel', { hard: .8 }); }
  chain(k, .165, [-.075, -.27, .040], [-.20, -.73, .100]);
  // the bubble: smoked, bent over the dials, with a dark edge and screws
  bubble(k, [[.915, .135, .492, .508], [.84, .165, .500, .585], [.74, .190, .510, .670], [.62, .207, .520, .748], [.50, .210, .520, .762], [.41, .204, .520, .736]]);
  // engine cover with its bolts, screen edge, seat seam, plate and rear lights' housing, tank cap
  for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; k.tube([.150, -.055 + .11 * Math.cos(a), -.06 + .11 * Math.sin(a)], [.157, -.055 + .11 * Math.cos(a), -.06 + .11 * Math.sin(a)], .007, '#54585e', 'steel', { seg: 6 }); }
  for (let i = 0; i < 6; i++) { const a = i / 6 * Math.PI * 2; k.tube([.040 * Math.cos(a), .578, .08 + .040 * Math.sin(a)], [.040 * Math.cos(a), .583, .08 + .040 * Math.sin(a)], .005, '#3a3e44', 'steel', { seg: 6 }); }
  const near = lodOf(man).levels[0].object, head = near.getObjectByName('rider-head'), M = new THREE.Matrix4().makeTranslation(0, -.40, .34), r = posed(add(near, true), M);
  rider(r, { style: 'road', anchor: add(head, true).helmet, hip: [.13, .47, -.46], knee: [.355, .25, .035], ankle: [.37, -.01, -.31], foot: [.38, -.065, -.19], boot: { long: .27, high: .10, wide: .11 }, shoulder: [.20, .72, .03], elbow: [.35, .58, .27], hand: [.37, .545, .49], neck: [[0, .70, .06], [0, .77, .14], .085], head: [0, .80, .20],
    torso: [[.13, .185, .60, .79], [.02, .198, .575, .800], [-.12, .180, .555, .790], [-.34, .160, .49, .71], [-.52, .155, .42, .60]], leg: [.082, .080, .058], arm: [.070, .066, .050] });
  trunkHump(r.fixed); for (const z of [-.02, -.12, -.22]) r.trim.pipe([[.150, .735 + z * .25, z], [.100, .797 + z * .3, z - .004]], .004, null, 'satin', { seg: 6 });
}
const trunkHump = k => trunk(k, [[-.02, .060, .74, .815], [-.12, .090, .72, .838], [-.24, .086, .68, .805], [-.33, .050, .67, .745]], '#1b1e23', 'satin', { seg: 20, steps: 4 });
