// The riders of the bikes in the detailed look: round limbs with folds at the joints, a suit with seams and armour, a real
// helmet. Joints and thicknesses come from the old model's pose, so hands, knees and boots are where they were.
//   rider(k, pose): k = place of parts by paint role (vehicles.js add()), pose in the bike's own frame, see below
import * as THREE from 'three';

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
// everything given to k goes through the matrix
export const posed = (k, matrix) => new Proxy({}, { get: (_, role) => { const p = k[role]; p.at = matrix; return p; } });

// a closed skin through cross sections [z, half width, bottom, top], egg shaped, with round ends
export function trunk(k, sections, color, surface, { seg = 28, steps = 5, square = 2.5, slim = .82 } = {}) {
  const n = sections.length, at = t => { const i = Math.min(n - 2, Math.floor(t)), e = t - i, P = q => sections[Math.max(0, Math.min(n - 1, q))], [a, b, c, d] = [P(i - 1), P(i), P(i + 1), P(i + 2)]; return b.map((v, j) => .5 * (2 * v + (c[j] - a[j]) * e + (2 * a[j] - 5 * v + 4 * c[j] - d[j]) * e * e + (3 * v - a[j] - 3 * c[j] + d[j]) * e * e * e)); };
  const rows = [], N = (n - 1) * steps; for (let i = 0; i <= N; i++) rows.push([at(i / steps), 1]);
  const cap = (s, dir) => [.35, .7, .92].map(q => { const [z, w, b, t] = s; return [[z + dir * Math.min(.035, w * .3) * Math.sin(q * Math.PI / 2) , w, b, t], Math.cos(q * Math.PI / 2)]; });
  const dir = Math.sign(sections[0][0] - sections.at(-1)[0]), all = [...cap(sections[0], dir).reverse(), ...rows, ...cap(sections.at(-1), -dir)];
  k.skin(all.map(([[z, w, b, t], q]) => Array.from({ length: seg }, (_, i) => { const a = i / seg * Math.PI * 2, c = Math.cos(a), s = Math.sin(a), r = Math.pow(Math.abs(c) ** square + Math.abs(s) ** square, -1 / square) * q, y = s * r; return [c * r * w * (y > 0 ? 1 - (1 - slim) * y : 1), (b + t) / 2 + y * (t - b) / 2, z]; })), color, surface);
}
// an arm or a leg: a → joint → b, rounded at the joint, with folds in the bend
function limb(k, a, joint, b, [r0, r1, r2], color, surface, folds = 3, bend = k, dark = color) {
  k.pipe([a, mix(a, joint, .45), mix(a, joint, .86), mix(joint, b, .10), mix(joint, b, .5), b], [r0 * .92, r0 * 1.04, r1, r1, (r1 + r2) / 2 * 1.04, r2], color, surface, { smooth: 2, seg: 18 });
  for (let i = 0; i < folds; i++) { const p = mix(a, joint, .74 + i * .10), d = new THREE.Vector3(...joint).sub(new THREE.Vector3(...a)).normalize(), m = new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(1, 0, 0), d)).setPosition(...p); bend.moved(m, () => bend.ring(r1 * .99, r1 * .09, 0, 18, dark, surface, 5)); }
}
function glove(k, [x, y, z], s, long, arm) {      // a fist round the grip, thumb below, cuff toward the elbow
  k.ball([x, y - .004, z - .035], [.046, .040, .052], null, 'leather', { seg: 18 });
  for (let i = 0; i < 4; i++) { const fx = x + s * (-.030 + i * .021); k.pipe([[fx, y + .020, z - .030], [fx, y + .040, z + .004], [fx, y + .028, z + .038], [fx, y + .002, z + .044], [fx, y - .018, z + .030]], .0125, null, 'leather', { smooth: 1, seg: 8 }); }
  k.pipe([[x - s * .036, y - .004, z - .036], [x - s * .048, y - .020, z], [x - s * .030, y - .026, z + .024]], .013, null, 'leather', { smooth: 1, seg: 8 });
  k.tube([x, y - .004, z - .040], long, .048, null, 'leather', { r2: arm * 1.36, seg: 20, bevel: .010 });
}
function boot(k, [x, y, z], { long, high, wide, color, sole = '#0c0d0f', heel = -.45 }) {      // middle of the foot, toe toward +z
  const L = long / 2, W = wide / 2, H = high / 2;
  trunk(at(k, x, 0, 0), [[z + L, W * .62, y - H * .88, y - H * .05], [z + L * .72, W * .92, y - H * .92, y + H * .30], [z, W * .92, y - H * .92, y + H * .72], [z + L * heel, W * .95, y - H * .92, y + H * 1.05], [z - L, W * .80, y - H * .9, y + H * .9]], color, 'leather', { seg: 20, steps: 3 });
  k.box(wide * .98, high * .16, long * .98, [x, y - H * .93, z], sole, 'rubber', { bevel: .006 }); k.box(wide * .92, high * .20, long * .26, [x, y - H * .98, z - L * .66], sole, 'rubber', { bevel: .005 });
}
const at = (k, x, y, z) => { const m = new THREE.Matrix4().makeTranslation(x, y, z); return { skin: (...a) => k.moved(m, () => k.skin(...a)) }; };

// pose: { hip, knee, ankle, shoulder, elbow, hand (x for the left side), foot: [x, y, z], boot: { long, high, wide },
//   torso: sections, neck: [a, b, r], head: [x, y, z], radii, style: 'road' | 'cross', legs: 'fixed' | role, leg radii, arm radii }
export function rider(k, p) {
  const side = (v, s) => [v[0] * s, v[1], v[2]], leg = p.style === 'road' ? ['#1b1e23', 'fixed'] : [null, 'jacket'];
  if (p.torso) trunk(k.jacket, p.torso, null, p.style === 'road' ? 'leather' : 'cloth');
  // (an upright one: sections from the hips up, [height, half width, back, front], in the frame of `upright`)
  else { const j = p.upright.jacket; j.moved(new THREE.Matrix4().set(1, 0, 0, 0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0, 0, 1), () => trunk(j, p.torsoUp, null, 'cloth', { square: 2.7, slim: 1 })); }
  k[p.style === 'road' ? 'jacket' : 'fixed'].pipe(p.neck.slice(0, 2), p.neck[2], p.style === 'road' ? null : '#1b1c20', 'leather', { seg: 18 });
  for (const s of [1, -1]) {
    const [hip, knee, ankle, sh, el, hand] = ['hip', 'knee', 'ankle', 'shoulder', 'elbow', 'hand'].map(n => side(p[n], s));
    limb(k[leg[1]], hip, knee, ankle, p.leg, leg[0], p.style === 'road' ? 'leather' : 'cloth'); k[leg[1]].ball(hip, [p.leg[0] * 1.05, p.leg[0] * 1.05, p.leg[0] * 1.05], leg[0], p.style === 'road' ? 'leather' : 'cloth', { seg: 20 });
    limb(k.jacket, sh, el, mix(el, hand, .80), p.arm, null, p.style === 'road' ? 'leather' : 'cloth', 3, ...(p.style === 'road' ? [k.fixed, '#1b1e23'] : [])); k.jacket.ball(sh, [p.arm[0] * 1.22, p.arm[0] * 1.18, p.arm[0] * 1.2], null, p.style === 'road' ? 'leather' : 'cloth', { seg: 20 });
    glove(k.gloves, hand, s, mix(hand, el, .36), p.arm[2]); const foot = side(p.foot, s); boot(k.fixed, foot, { ...p.boot, color: p.style === 'road' ? '#15171b' : '#1d1f24' });
    // boot shaft with its buckles or zip, knee and elbow guards
    k.fixed.pipe([[foot[0], foot[1] + p.boot.high * .2, foot[2] - p.boot.long * .28], mix(ankle, knee, .16), mix(ankle, knee, p.style === 'road' ? .46 : .80)], [p.leg[2] * 1.02, p.leg[2] * 1.06, p.style === 'road' ? p.leg[2] * 1.20 : p.leg[1] * 1.14], p.style === 'road' ? '#15171b' : '#1d1f24', 'leather', { smooth: 1, seg: 18 });
    const guard = (part, [x, y, z], d, r, w) => part.ball([x + d[0] * r * .52, y + d[1] * r * .52, z + d[2] * r * .52], w, '#1b1c20', 'satin', { seg: 18 });
    if (p.style === 'road') { k.trim.box(.022, .070, .092, [knee[0] + s * p.leg[1] * .96, knee[1] - .004, knee[2] + .012], null, 'satin', { bevel: .010, rz: s * .12 }); k.fixed.ball([sh[0] + s * .040, sh[1] + .026, sh[2] + .006], [.058, .060, .064], '#1b1e23', 'satin', { seg: 20 }); }
    else { guard(k.fixed, knee, [s * .15, .2, 1], p.leg[1], [.050, .070, .036]); guard(k.fixed, el, [s * .8, 0, -.7], p.arm[1], [.040, .046, .044]); for (const e of [.16, .30]) { const q = mix(ankle, knee, e); k.fixed.box(.016, .024, .075, [q[0] + s * p.leg[2] * 1.06, q[1], q[2]], '#8b9097', 'steel', { bevel: .004 }); } }
  }
  helmet(k, p.head, p.style, p.anchor);
}
function helmet(k, [x, y, z], style, h) {
  const R = [.175, .184, .200]; if (style === 'cross') R.splice(0, 3, .168, .182, .186); const shell = h || k.helmet;
  // (the head has a place of its own on the road bike: `h` counts from its middle)
  const c = h ? [0, 0, 0] : [x, y, z];
  shell.ball(c, R, null, 'paint', { seg: 44 });
  const o = [x, y, z], pt = (a, b, q = 1.004) => [o[0] + Math.sin(a) * Math.cos(b) * R[0] * q, o[1] + Math.sin(b) * R[1] * q, o[2] + Math.cos(a) * Math.cos(b) * R[2] * q];
  if (style === 'road') {
    k.fixed.ball(o, R.map(v => v * 1.010), '#131a20', 'glass', { seg: 56, cut: [.375, .605], around: [-1.32, 1.32] });
    k.fixed.pipe(Array.from({ length: 41 }, (_, i) => { const a = i / 40 * Math.PI * 2; return pt(1.34 * Math.cos(a) * (1 - .03 * Math.abs(Math.sin(a))), .025 + .385 * Math.sign(Math.sin(a)) * Math.abs(Math.sin(a)) ** .35, 1.004); }), .0045, '#0c0d0f', 'rubber', { seg: 6 });
    k.helmet.ball([o[0], o[1] - .095, o[2] + .100], [.112, .060, .098], null, 'paint', { seg: 32 }); k.fixed.box(.060, .016, .02, [o[0], o[1] - .094, o[2] + .192], '#0c0d0f', 'grille', { bevel: .004 });
    for (const s of [1, -1]) { k.trim.tube([o[0] + s * .166, o[1] + .008, o[2] + .015], [o[0] + s * .181, o[1] + .008, o[2] + .015], .022, null, 'satin', { seg: 20, bevel: .004 }); k.fixed.box(.030, .010, .042, [o[0] + s * .066, o[1] + .142, o[2] + .100], '#0c0d0f', 'dark', { rx: .50, rz: -s * .32, bevel: .004 }); }
    k.helmet.skin([[-.205, .030, .010], [-.175, .060, .035], [-.10, .078, .052]].map(([dz, w, h2]) => Array.from({ length: 16 }, (_, i) => { const a = i / 16 * Math.PI * 2; return [o[0] + Math.cos(a) * w, o[1] + .085 + Math.sin(a) * h2 - (dz + .1) * -.35, o[2] + dz]; })), null, 'paint');
  } else {
    // motocross: goggles in the opening, chin guard standing forward, a peak
    k.fixed.ball([o[0], o[1] - .006, o[2] + .012], [R[0] * .97, R[1] * .80, R[2] * 1.02], '#101114', 'dark', { seg: 36, cut: [.36, .66], around: [-1.12, 1.12] });
    k.fixed.ball([o[0], o[1], o[2] + .040], [.140, .082, .166], '#1b1d21', 'rubber', { seg: 36, cut: [.26, .74], around: [-1.0, 1.0] }); k.fixed.ball([o[0], o[1] + .002, o[2] + .049], [.128, .070, .164], '#1c3340', 'glass', { seg: 36, cut: [.27, .73], around: [-.86, .86] });
    k.fixed.pipe(Array.from({ length: 25 }, (_, i) => { const a = 1.0 + i / 24 * (Math.PI * 2 - 2.0); return [o[0] + Math.sin(a) * R[0] * 1.012, o[1] + .004, o[2] + Math.cos(a) * R[2] * 1.012]; }), [.010, .010], '#1d1f24', 'cloth', { seg: 6 });
    const bar = Array.from({ length: 17 }, (_, i) => { const a = -1.35 + 2.7 * i / 16, f = Math.cos(a); return [[o[0] + Math.sin(a) * .148, o[1] - .100 - .006 * f, o[2] + .075 + Math.max(0, f) * .152], .036 + .006 * f, .018]; });
    k.helmet.skin(bar.map(([q, h2, w], i) => { const a = -1.35 + 2.7 * i / 16, d = [Math.sin(a), 0, Math.cos(a)]; return Array.from({ length: 12 }, (_, j) => { const b = j / 12 * Math.PI * 2; return [q[0] + d[0] * Math.cos(b) * w, q[1] + Math.sin(b) * h2, q[2] + d[2] * Math.cos(b) * w]; }); }), null, 'paint');
    for (const s of [-.03, 0, .03]) k.fixed.box(.014, .034, .012, [o[0] + s, o[1] - .106, o[2] + .243], '#0c0d0f', 'dark', { bevel: .003 });
    const peak = Array.from({ length: 6 }, (_, i) => { const e = i / 5; return Array.from({ length: 18 }, (_, j) => { const a = j / 18 * Math.PI * 2, w = .124 - .018 * e, c = Math.cos(a); return [o[0] + c * w, o[1] + .118 + .034 * (1 - c * c) - .012 * e * e + Math.sin(a) * .008, o[2] + .055 + e * .200]; }); });
    k.helmet.skin(peak, null, 'paint');
  }
}
