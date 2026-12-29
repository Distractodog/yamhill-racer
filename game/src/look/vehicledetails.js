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
  for (const s of [1, -1]) mirrorShell(add(lod).body, s, [.995, .5235, .762, .13, .082, .155]);
  wiper(k, [.10, .388, .985], [.30, .425, .90], [-.10, .455, .815], [.52, .435, .86]);
}

// ---- bikes
const lodOf = group => group.children.find(o => o.isLOD);
// a brake disc of a bike: drilled ring on a carrier with arms; R outside, r inside
export function bikeDisc(k, { x, R, r, hub = .05, arms = 5, carrier = '#39414a', lite = false }) {
  if (lite) { k.turned([[r, x - .0025], [R, x - .0025], [R, x + .0025], [r, x + .0025], [r, x - .0025]].reverse(), 28, '#aab0b5', 'steel', { hard: .8 }); return k.tube([x - .006, 0, 0], [x + .006, 0, 0], hub, carrier, 'iron', { seg: 12, bevel: 0 }); }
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
export function sportBikeDetails(add, model, lite) {
  if (lite) { for (const w of model.userData.wheels) { const d = add(lodOf(w.spin), true).fixed; for (const s of w.front ? [1, -1] : [1]) bikeDisc(d, { x: s * (w.front ? .075 : .105), R: .176, r: .122, lite }); } return; }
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

// ---- the everyday cars: standing brakes, a real exhaust end, round lamps
// (as deep as a picture can be: nearly flat, so that the lit lens of lights.js still lies over it, but its light is that of
// a chrome bowl round a bright lens)
export function roundLamp(k, [x, y, z, r], lens = '#f4f6f8') {
  const N = 36, ring = (q, dz, tilt) => Array.from({ length: N + 1 }, (_, i) => { const a = i / N * Math.PI * 2, c = Math.cos(a), s = Math.sin(a); return [[x + c * r * q, y + s * r * q, z + dz], [c * Math.sin(tilt), s * Math.sin(tilt), Math.cos(tilt)]]; });
  k.paint('#aeb4ba', 'chrome'); k.strip(ring(1, 0, 1.2), ring(.95, .0012, .2)); k.strip(ring(.95, .0012, -.3), ring(.90, .0008, -1.0)); k.paint('#8d959d', 'chrome'); k.strip(ring(.90, .0008, -1.25), ring(.58, .0004, -.75));
  k.paint('#0d0f12', 'gloss'); k.strip(ring(.58, .0010, .5), ring(.52, .0012, -.4)); k.paint(lens, 'bulb'); k.strip(ring(.52, .0008, 1.05), ring(.30, .0012, .6)); k.strip(ring(.30, .0012, .6), ring(.001, .0014, 0));
}
// a door mirror's housing round its glass (which looks back from z - d / 2)
export function mirrorShell(k, s, [x, y, z, w, h, d]) {
  const back = z - d / 2, ring = (dz, q, drop = 0) => Array.from({ length: 28 }, (_, i) => { const a = i / 28 * Math.PI * 2, c = Math.cos(a), t = Math.sin(a), r = Math.pow(Math.abs(c) ** 5 + Math.abs(t) ** 5, -.2) * q; return [s * x + c * r * w / 2, y + t * r * h / 2 + drop, back + dz]; });
  k.skin([ring(0, .955), ring(.004, .99), ring(.014, 1), ring(d * .45, 1), ring(d * .68, .95, -.001), ring(d * .86, .80, -.003), ring(d * .97, .52, -.005), ring(d, .22, -.006)], null, 'paint');
}
export function roadDetails(add, model, { share, exhaust = [], colour = '#3a3e44', lamps = [], front = [], mirrors, screen }) {
  const { wheels, bodyPivot, lights } = model.userData, near = lodOf(bodyPivot).levels[0].object, k = add(near).fixed, z = lights.lens.head[0][0][2] - .0028;
  for (const w of wheels) brake(add(w.holder).fixed, { r: w.r * share * .80, side: Math.sign(w.holder.position.x), x: (w.hubWidth - .01) / 2 - .105, at: w.front ? 2.3 : .85, color: colour });
  for (const [x, y, r, end] of exhaust) { k.tube([x, y, end + .10], [x, y, end], r * 1.04, '#a9aeb3', 'chrome', { seg: 28, bevel: .004 }); k.tube([x, y, end + .010], [x, y, end - .001], r * .80, '#060607', 'dark', { seg: 24, bevel: .001 }); }
  if (screen) { const [y0, z0, y1, z1] = screen, P = (x, t, up = .012 + (screen[4] || 0)) => [x, y0 + (y1 - y0) * t + up, z0 + (z1 - z0) * t]; for (const x of [.16, -.52]) wiper(k, P(x, .03, -.004), P(x + .16, .10, .020), P(x - .12, .10), P(x + .46, .135)); }
  for (const l of lamps) roundLamp(k, l); for (const s of [1, -1]) { for (const [x, y, r] of front) roundLamp(k, [s * x, y, z, r]); if (mirrors) mirrorShell(add(near).body, s, mirrors); }
}

export function dirtBikeDetails(add, model, lite) {
  if (lite) { for (const w of model.userData.wheels) bikeDisc(add(lodOf(w.spin), true).fixed, { x: .084, R: w.front ? .134 : .118, r: w.front ? .100 : .088, hub: .045, carrier: '#8d9297', lite }); return; }
  const { wheels, lightMount: body, rider: man } = model.userData, k = add(lodOf(body)).fixed;
  for (const w of wheels) { const d = add(lodOf(w.spin), true).fixed; bikeDisc(d, { x: .084, R: w.front ? .134 : .118, r: w.front ? .100 : .088, hub: .045, arms: 6, carrier: '#8d9297' }); if (!w.front) k.moved(new THREE.Matrix4().makeTranslation(0, w.holder.position.y, w.holder.position.z), () => caliper(k, .086, .06, .10, 1.0, '#8d9297')); }
  chain(k, .137, [-.12, -.20, .036], [-.20, -.73, .088]);
  // the engine: cooling fins round the cylinder, head, plug, cover bolts, carburettor, kick start
  const lean = new THREE.Matrix4().makeRotationX(-.2).setPosition(0, .035, .10); k.moved(lean, () => { for (let i = 0; i < 8; i++) k.box(.184, .007, .176, [0, -.068 + i * .0185, 0], '#8b9097', 'iron', { bevel: .002 }); k.box(.12, .035, .12, [0, .090, 0], '#5f666d', 'iron', { bevel: .008 }); k.tube([0, .10, .03], [0, .145, .05], .012, '#1b1d20', 'rubber', { seg: 10 }); });
  for (const s of [1, -1]) { k.turned([[.096, s * .150], [.090, s * .158], [.040, s * .160], [.001, s * .160]][s < 0 ? 'slice' : 'reverse'](), 30, '#7b828a', 'steel', { hard: .7 }); }
  k.at = null; for (const s of [1, -1]) k.moved(new THREE.Matrix4().makeTranslation(0, -.12, -.06), () => { for (let i = 0; i < 7; i++) { const a = i / 7 * Math.PI * 2; k.tube([s * .134, .092 * Math.cos(a), .092 * Math.sin(a)], [s * .142, .092 * Math.cos(a), .092 * Math.sin(a)], .007, '#4e545b', 'steel', { seg: 6 }); } });
  k.pipe([[-.145, -.13, -.10], [-.165, -.02, -.13], [-.185, .02, -.13], [-.215, .02, -.12]], .010, '#8d9297', 'steel', { smooth: 1 });
  // the rear spring round its damper
  k.pipe(Array.from({ length: 64 }, (_, i) => { const e = i / 63, a = e * Math.PI * 12; return [.046 * Math.cos(a), .20 - e * .27 + .046 * Math.sin(a) * .5, -.21 - e * .185 - .046 * Math.sin(a) * .85]; }), .0065, '#d8a21c', 'gloss', { seg: 6 });
  const person = man.children[0], I = new THREE.Matrix4(), M = new THREE.Matrix4().makeRotationX(-.12).multiply(new THREE.Matrix4().makeTranslation(0, -.42, .2)), parts = add(person, true);
  const u = posed(parts, I); u.jacket; rider(posed(parts, M), { style: 'cross', upright: u, hip: [.11, .40, -.25], knee: [.22, .12, .05], ankle: [.23, -.14, -.13], foot: [.23, -.13, -.075], boot: { long: .235, high: .115, wide: .100 }, shoulder: [.16, .82, -.05], elbow: [.26, .62, .19], hand: [.32, .515, .47], neck: [[0, .83, .03], [0, .95, .08], .060], head: [0, 1.04, .09],
    torsoUp: [[.015, .130, -.155, .05], [.14, .138, -.152, .09], [.30, .160, -.140, .125], [.42, .172, -.120, .128], [.475, .115, -.080, .085]], leg: [.076, .068, .052], arm: [.062, .058, .046] });
  // roost guard: a ribbed plate over chest and back, a belt
  const v = posed(parts, I).fixed; for (const [z, w, f] of [[.108, .118, 1], [-.128, .112, -1]]) { v.ball([0, .325, z - f * .018], [w, .105, .046], '#1b1c20', 'satin', { seg: 26 }); for (let i = 0; i < 3; i++) v.box(w * (1.1 - i * .2), .010, .012, [0, .345 - i * .035, z + f * .0265], '#3a3d43', 'satin', { bevel: .003 }); }
  trunk({ skin: (R, c, m) => v.skin(R.map(r => r.map(([x, y, z]) => [x, z, y])), c, m) }, [[.030, .140, -.162, .062], [.066, .142, -.161, .073]], '#1b1c20', 'leather', { slim: 1, square: 2.7, seg: 24, steps: 1 });
}

// ---- the big ones
export const oldSpokes = model => model.userData.wheels.map(w => lodOf(w.spin));      // (wheelkit.js makes them)
export function truckDetails(add, model) {
  const { wheels, bodyPivot } = model.userData, p = add(lodOf(bodyPivot)), k = p.fixed;
  for (const s of [1, -1]) {
    // lamps with bowls behind the light bars, tow hooks, mud flaps, steps' tread, tail pipe
    roundLamp(k, [s * 1.00, .515, 2.712, .085]);
    k.pipe([[s * .62, -.02, 2.72], [s * .62, -.02, 2.765], [s * .62, .02, 2.785], [s * .62, .06, 2.765], [s * .62, .06, 2.72]], .013, '#b3261c', 'gloss', { smooth: 1, seg: 10 });
    for (let i = 0; i < 12; i++) k.box(.19, .008, .035, [s * 1.215, -.148, -.88 + i * .15], '#6a7077', 'steel', { bevel: .002 });
    for (const w of wheels) if (Math.sign(w.holder.position.x) === s) { const h = w.holder.position; k.moved(new THREE.Matrix4().makeTranslation(h.x, h.y, h.z), () => k.tube([-s * .24, 0, 0], [-s * .34, 0, 0], .11, '#4b5158', 'iron', { seg: 20 })); }
    k.pipe([[s * .30, -.20, -1.6], [s * .30, -.20, -2.4], [s * .46, -.16, -2.72]], .042, '#b4b9be', 'chrome', { smooth: 2, seg: 18 }); k.tube([s * .447, -.163, -2.70], [s * .461, -.160, -2.722], .034, '#060607', 'dark', { seg: 18, bevel: .001 });
  }
  k.tube([0, .795, -2.68], [0, .795, -2.683], .02, '#8d9297', 'chrome', { seg: 16 }); wiper(k, [.62, .878, .857], [.35, .938, .812], [.06, .938, .827], [.66, 1.028, .767]); wiper(k, [-.18, .878, .857], [-.42, .938, .812], [-.72, .938, .827], [-.12, 1.028, .767]);
  k.pipe([[-.98, .82, .95], [-.985, 1.30, .93], [-.99, 1.62, .90]], [.006, .0025], '#15161a', 'plastic', { seg: 6 });
}

// a tank's track: links with rubber pads, pins and guide teeth along a closed line [z, y] (inside of the belt)
function trackLinks(k, x, line, wide, plain) {
  const n = line.length, len = line.map((a, i) => Math.hypot(line[(i + 1) % n][0] - a[0], line[(i + 1) % n][1] - a[1])), all = len.reduce((a, b) => a + b), N = Math.round(all / .152), step = all / N; let i = 0, d = 0;
  for (let q = 0; q < N; q++) { let at = (q + .5) * step; for (i = 0, d = 0; d + len[i] < at; d += len[i++]); const a = line[i], b = line[(i + 1) % n], e = (at - d) / len[i], z = a[0] + (b[0] - a[0]) * e, y = a[1] + (b[1] - a[1]) * e, turn = Math.atan2(b[1] - a[1], b[0] - a[0]);
    if (plain && plain(z, y)) continue; k.moved(new THREE.Matrix4().makeRotationX(-turn).setPosition(x, y, z), () => {      // here z runs along the belt and −y looks outward (the line goes round forward below)
      k.box(wide, .040, step * .80, [0, 0, 0], '#4d4f47', 'worn', { bevel: .008 }); for (const s of [1, -1]) k.box(wide * .40, .030, step * .56, [s * wide * .235, -.030, 0], '#1c1d1b', 'rubber', { bevel: 0 });
      k.box(wide + .024, .026, .024, [0, .002, step / 2], '#5a5c53', 'worn', { bevel: 0 }); k.box(.035, .055, step * .36, [0, .042, 0], '#4d4f47', 'worn', { bevel: 0 }); }); }
}
export function tankDetails(add, model) {
  const { wheels, bodyPivot, turret, barrel } = model.userData;
  for (const w of wheels.slice(2)) {
    const track = w.holder.children.find(o => o.isGroup && o !== w.spin), k = add(track, true).fixed, s = Math.sign(w.holder.position.x), x = s * 1.617;
    trackLinks(k, x, [[-2.50, -.735], [2.50, -.735], [2.80, -.60], [2.965, -.385], [2.965, -.035], [2.80, .19], [2.50, .305], [-2.50, .305], [-2.80, .19], [-2.965, -.035], [-2.965, -.385], [-2.80, -.60]], .56, (z, y) => y > .28 && Math.abs(z) < 2.3); k.box(.54, .05, 4.7, [x, .305, 0], '#2b2c28', 'dark', { bevel: .01 });
    // the two end wheels: toothed sprockets
    for (const z of [-2.65, 2.65]) k.moved(new THREE.Matrix4().makeTranslation(x, -.215, z), () => { for (const q of [1, -1]) { k.turned([[.001, q * .215], [.07, q * .215], [.08, q * .185], [.20, q * .150], [.24, q * .205], [.29, q * .205], [.29, q * .120], [.10, q * .110]][q > 0 ? 'reverse' : 'slice'](), 32, '#3f4433', 'armour', { hard: .8 }); for (let i = 0; i < 12; i++) { const a = i / 12 * Math.PI * 2; k.box(.030, .055, .050, [q * .16, .305 * Math.cos(a), .305 * Math.sin(a)], '#5a5c52', 'worn', { rx: a, bevel: .008 }); if (i % 2) k.tube([q * .20, .15 * Math.cos(a), .15 * Math.sin(a)], [q * .172, .15 * Math.cos(a), .15 * Math.sin(a)], .014, '#5a5c52', 'worn', { seg: 6 }); } } k.tube([-.12, 0, 0], [.12, 0, 0], .11, '#2b2c28', 'dark', { seg: 20 }); });
    // road wheels: rubber tyre, dished steel, bolts
    for (const h of track.children) { if (!h.isGroup) continue; const r = add(h, true), f = r.fixed; f.turned([[.33, -.21], [.42, -.21], [.43, -.195], [.43, -.035], [.33, -.03]].reverse(), 32, '#1d1e1c', 'rubber', { hard: .5 }); f.turned([[.33, .03], [.43, .035], [.43, .195], [.42, .21], [.33, .21]].reverse(), 32, '#1d1e1c', 'rubber', { hard: .5 });
      for (const q of [1, -1]) { r.wheels.turned([[.334, q * .20], [.31, q * .222], [.285, q * .220], [.26, q * .165], [.14, q * .180], [.125, q * .222], [.07, q * .230], [.001, q * .232]][q > 0 ? 'slice' : 'reverse'](), 32, null, 'armour', { hard: .84 }); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; f.tube([q * .170, .20 * Math.cos(a), .20 * Math.sin(a)], [q * .186, .20 * Math.cos(a), .20 * Math.sin(a)], .015, '#5a5c52', 'worn', { seg: 6, bevel: 0 }); } } }
  }
  const near = add(lodOf(bodyPivot)), k = near.fixed, t = near.trim;
  for (const s of [1, -1]) {
    // skirts' bolts, tow cable, lamp guards, a jerrycan and tools on the track guard
    for (let i = 0; i < 9; i++) k.tube([s * 1.972, .585, -2.6 + i * .65], [s * 1.985, .585, -2.6 + i * .65], .018, '#5a5c52', 'worn', { seg: 6, bevel: .004 });
    k.pipe([[s * 1.45, .765, 2.2], [s * 1.52, .765, 1.2], [s * 1.46, .765, .2], [s * 1.53, .765, -.9], [s * 1.47, .765, -2.0]], .016, '#5d5e57', 'worn', { smooth: 2, seg: 8 }); for (const z of [2.2, -2.0]) k.ring && k.moved(new THREE.Matrix4().makeRotationZ(Math.PI / 2).setPosition(s * (z > 0 ? 1.45 : 1.47), .765, z + Math.sign(z) * .05), () => k.ring(.045, .014, 0, 18, '#5d5e57', 'worn', 8));
    k.pipe([[s * .92, .17, 2.90], [s * .92, .40, 2.93], [s * 1.18, .40, 2.93], [s * 1.18, .17, 2.90]], .011, '#3f4433', 'armour', { smooth: 1, seg: 8 }); t.box(.30, .20, .42, [s * 1.72, .845, -2.15], null, 'armour', { bevel: .02 }); k.box(.05, .02, .44, [s * 1.72, .95, -2.15], '#2b2c28', 'dark', { bevel: .004 });
  }
  k.tube([1.68, .79, -.2], [1.68, .79, .75], .018, '#6b5233', 'cloth', { seg: 10 }); k.box(.16, .018, .24, [1.68, .79, .86], '#4d4f47', 'worn', { bevel: .004 }); t.box(.55, .10, .60, [-.56, .745, 1.25], null, 'armour', { bevel: .02 }); for (const s of [.2, -.2]) k.tube([-.56 + s, .80, 1.50], [-.56 + s, .80, 1.60], .022, '#4d4f47', 'worn', { seg: 10 });
  const top = add(lodOf(turret)).fixed; for (let i = 0; i < 10; i++) { const a = i / 10 * Math.PI * 2; top.tube([.46 + .33 * Math.cos(a), .93, -.35 + .33 * Math.sin(a)], [.46 + .33 * Math.cos(a), .945, -.35 + .33 * Math.sin(a)], .016, '#5a5c52', 'worn', { seg: 6 }); }
  top.pipe([[.34, 1.005, -.20], [.34, 1.045, -.20], [.58, 1.045, -.20], [.58, 1.005, -.20]], .011, '#5a5c52', 'worn', { smooth: 1, seg: 8 }); for (const s of [1, -1]) for (const z of [.35, -.75]) top.pipe([[s * .86, .815, z], [s * .86, .865, z], [s * .86, .865, z - .22], [s * .86, .79, z - .22]], .011, '#5a5c52', 'worn', { smooth: 1, seg: 8 });
  const g = add(barrel).fixed; for (const z of [.95, 2.35, 3.2]) g.tube([0, 0, z], [0, 0, z + .05], .103, '#3f4433', 'armour', { seg: 28, bevel: .006 });
}
