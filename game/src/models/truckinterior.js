// The Nomad X from the driver's seat (carinside.js): metal dash with its instrument, centre screen, switch panel and levers,
// suede wheel and bucket seats from the car's file; round them bare dusty metal, a black tube cage with padding, window nets,
// a switch box under the roof, pressed floor plates and pedals. In the car's own space: metres, +x its left, +z forward, the road at y = 0.
import * as THREE from 'three';
import { Display } from './dashdisplay.js';
import { createHands } from './hands.js';
import { seatedBody } from './cabinkit.js';
import { C, framedMirror, mirrorOf, palette, rimOf, seatView, unitWords, upperArms } from './carcabin.js';
import { Kit, beltOf, liningOf, pair, partOf, seals, sill } from './carinside.js';

const EYE = [.36, 1.345, .02], HEAD = { yaw: 2.3, up: .8, down: .96, lean: .12, forward: .07 };
const WHEEL = { at: [.36, 1.070, .475], tilt: .36, a: .164, n: 2, tube: .0165 }, PANEL = { at: [.353, 1.127, .686], tilt: 0 };
const X = .705, FLOOR = .455, METAL = '#6f706d', TUBE = '#1b1c1f', PAD = '#0f1012', R = .021;

function shell(kit, frames) {
  const belt = beltOf(frames), zs = [.52, .40, .25, .10, 0, -.10, -.16], inside = [0, 1.0, .1];
  seals(kit, frames, { colour: '#0c0d0f', r: .011, back: .015 });
  const strap = (a, b, w = .011) => kit.tube([a, b], [[w, .0016], [w, .0016]], { wide: [0, .5, 1], seg: 4 });
  for (const s of [1, -1]) {
    const P = (x, y, z) => [s * x, y, z];
    // the door: folded metal top, bare panel with pressed frame, pull handle, latch; metal beside the feet and behind the door
    kit.paint(METAL, 'steel'); sill(kit, belt, s, zs, X, { drop: .06 }); kit.board([[.60, 1.075], [.30, 1.070], [-.28, 1.125], [-.28, .36], [.60, .36]], s * X, s * (X + .014), .004); kit.board([[1.02, 1.16], [.56, 1.09], [.56, .36], [1.02, .36]], s * (X - .003), s * (X + .014), .004); kit.board([[-.16, 1.13], [-.31, 1.14], [-.31, .36], [-.16, .36]], s * (X - .003), s * (X + .014), .004);
    kit.paint('#5d5e5c', 'steel').board([[.50, .960], [-.10, .985], [-.10, .56], [.50, .56]], s * (X - .010), s * X, .008); kit.paint('#4e504f', 'steel').board([[.46, .925], [-.06, .945], [-.06, .60], [.46, .60]], s * (X - .013), s * (X - .008), .006);
    kit.paint('#a4a8a9', 'steel'); for (const [z, y] of [[.48, .985], [.20, 1.0], [-.08, 1.02], [-.13, .80], [-.13, .58], [.20, .535], [.48, .535], [.53, .78], [.62, 1.02], [.62, .80], [.62, .55]]) kit.knob(P(X - .003, y, z), [-s, 0, 0], [[.0085, 0], [.0078, .003], [.0045, .0045], [0, .0045]], 6);
    kit.paint('#17181a', 'cloth').tube([P(X - .014, .900, .36), P(X - .042, .886, .31), P(X - .050, .876, .22), P(X - .042, .884, .13), P(X - .014, .900, .08)], Array(5).fill([.014, .003]), { wide: [0, 1, 0], seg: 8 }); kit.paint('#26282b', 'plastic').block([.020, .050, .100], P(X - .016, 1.030, .26), { r: .006, seg: 2 }); kit.paint('#a9adae', 'alloy').tube([P(X - .032, 1.030, .235), P(X - .040, 1.034, .300)], [[.006, .012], [.005, .010]], { wide: [0, 1, 0], seg: 8 });
    // the cage: foot, along the windscreen's post, along the roof, hoop behind the seats, bars across the door
    const post = [[.652, FLOOR, .86], [.655, .80, .845], [.652, 1.08, .805], [.618, 1.215, .700], [.580, 1.370, .560], [.548, 1.480, .420], [.532, 1.532, .300], [.528, 1.546, .10], [.530, 1.540, -.12], [.534, 1.530, -.222]].map(p => P(...p));
    kit.paint(TUBE, 'gloss').pipe(post, R, { seg: 10, step: .12, ends: 0 }); kit.pipe([P(.30, 1.550, -.228), P(.46, 1.545, -.228), P(.538, 1.510, -.228), P(.585, 1.40, -.228), P(.648, 1.12, -.232), P(.655, .80, -.234), P(.652, FLOOR, -.234)], R, { seg: 10, step: .12, ends: 0 });
    kit.tube([P(.653, .94, .82), P(.655, .60, -.215)], [R * .9, R * .9], { seg: 10, ends: 0 }); kit.tube([P(.653, .52, .845), P(.655, .73, .28)], [R * .9, R * .9], { seg: 10, ends: 0 }); kit.tube([P(.655, 1.055, .79), P(.652, 1.075, -.22)], [R * .8, R * .8], { seg: 9, ends: 0 });
    kit.tube([P(.548, 1.480, .420), P(.20, 1.548, -.225)], [R * .8, R * .8], { seg: 9, ends: 0 });
    // welds, clamps, padding tied on
    kit.paint('#55585b', 'steel'); for (const [y, z] of [[.94, .82], [.52, .845]]) kit.knob(P(.653, y, z), [0, -.3, -1], [[.026, 0], [.024, .010], [.020, .016]], 12); kit.block([.10, .012, .12], P(.652, FLOOR + .006, .855), { r: .003 }); kit.tube([P(.641, 1.128, .768), P(.628, 1.178, .729)], [R * 1.5, R * 1.25], { seg: 14, ends: .2 }); kit.block([.10, .012, .10], P(.650, FLOOR + .006, -.225), { r: .003 });
    kit.paint(PAD, 'rubber').pipe([P(.531, 1.534, .275), P(.528, 1.546, .10), P(.529, 1.543, -.06), P(.531, 1.538, -.17)], .036, { seg: 14, step: .12, ends: .2 }); kit.tube([P(.607, 1.258, .662), P(.572, 1.400, .530)], [.034, .034], { seg: 14, ends: .2 });
    kit.paint('#2a2c2f', 'plastic'); for (const [a, b] of [[[.528, 1.545, .11], [.528, 1.546, .10]], [[.5295, 1.5425, -.05], [.5295, 1.542, -.06]], [[.599, 1.290, .632], [.597, 1.297, .625]], [[.580, 1.367, .561], [.578, 1.374, .554]]]) kit.tube([P(...a), P(...b)], [.0372, .0372], { seg: 14, ends: false });
    // the net in the rear half of the window
    const at = (t, z) => P(.700 - .088 * t, 1.130 + .350 * t, z); kit.paint('#131416', 'cloth'); for (let i = 0; i < 6; i++) strap(at(0, .135 - i * .056), at(1, .135 - i * .056)); kit.paint('#1a1b1e', 'cloth'); for (let i = 0; i < 6; i++) { const t = .03 + i * .188; kit.tube([at(t, .145), at(t, -.155)], [[.0016, .011], [.0016, .011]], { wide: [1, 0, 0], seg: 4 }); }
    kit.paint('#8f9395', 'steel').tube([at(1.01, .16), at(1.01, -.17)], [.005, .005], { seg: 7 }); kit.tube([at(-.02, .16), at(-.02, -.17)], [.005, .005], { seg: 7 });
  }
  // cage across: header with its padding, hoop, cross behind the seats; a thin strut down to the dash
  kit.paint(TUBE, 'gloss').pipe([[.548, 1.480, .420], [.40, 1.505, .432], [0, 1.514, .440], [-.40, 1.505, .432], [-.548, 1.480, .420]], R, { seg: 10, step: .12, ends: 0 }); kit.tube([[.31, 1.550, -.228], [-.31, 1.550, -.228]], [R, R], { seg: 10, ends: 0 }); kit.tube([[.60, 1.36, -.235], [-.648, .62, -.24]], [R * .9, R * .9], { seg: 9, ends: 0 }); kit.tube([[.645, 1.12, -.236], [-.645, 1.12, -.236]], [R * .9, R * .9], { seg: 9, ends: 0 });
  kit.tube([[-.075, 1.510, .440], [-.085, 1.190, .800]], [.0125, .0125], { seg: 10, ends: 0 }); kit.paint(PAD, 'rubber'); kit.tube([[.45, 1.497, .428], [.17, 1.510, .437]], [.034, .034], { seg: 14, ends: .2 }); kit.tube([[-.17, 1.510, .437], [-.45, 1.497, .428]], [.034, .034], { seg: 14, ends: .2 }); kit.paint('#2a2c2f', 'plastic'); for (const x of [.38, .24, -.24, -.38]) kit.tube([[x + .004, 1.5035 + (Math.abs(x) < .3 ? .004 : -.002), .433], [x - .004, 1.5035 + (Math.abs(x) < .3 ? .004 : -.002), .433]], [.0355, .0355], { seg: 14, ends: false });
  // switch box under the roof
  kit.paint('#1d1e21', 'plastic').block([.215, .055, .235], [0, 1.520, .235], { turn: [-.10, 0, 0], r: .006, seg: 2 }); const dn = (x, z) => [x, 1.4925 - (z - .235) * -.10, z]; kit.paint('#a9adae', 'steel'); for (const x of [-.096, .096]) for (const z of [.135, .335]) kit.knob(dn(x, z), [0, -1, 0], [[.007, 0], [.006, .003], [0, .004]], 8);
  for (const [x, c] of [[.060, '#b3261e'], [.020, '#a9adae'], [-.020, '#a9adae'], [-.060, '#a9adae']]) { kit.paint('#a9adae', 'steel').knob(dn(x, .165), [0, -1, 0], [[.011, 0], [.010, .005], [.006, .006], [.0045, .008]], 12); kit.paint(c, c === '#b3261e' ? 'gloss' : 'steel').tube([dn(x, .165), [x, dn(x, .165)[1] - .030, .152]], [.0035, .0050], { seg: 8 }); } kit.paint('#0c0d0f', 'plastic').knob(dn(.045, .255), [0, -1, 0], [[.026, 0], [.025, .012], [.016, .016], [0, .016]], 18); kit.knob(dn(-.045, .255), [0, -1, 0], [[.026, 0], [.025, .012], [.016, .016], [0, .016]], 18);
  // floor: pressed plates over the frame, sides of the tunnel, front wall, back wall with its window
  const wide = [.72, .36, 0, -.36, -.72], row = (y, z) => wide.map(x => [x, y, z]);
  kit.paint('#5e5d59', 'steel').sheet([row(1.16, 1.03), row(.90, 1.03), row(.64, 1.0), row(.50, .95), row(FLOOR, .80), row(FLOOR, .3), row(FLOOR, -.29)], inside);
  kit.paint('#77766f', 'steel'); for (const s of [1, -1]) { kit.block([.42, .008, .50], [s * .425, FLOOR + .005, .45], { r: .003, cut: .15 }); for (let i = 0; i < 4; i++) kit.block([.046, .010, .34], [s * (.285 + i * .092), FLOOR + .010, .45], { r: 0 }); kit.block([.42, .008, .20], [s * .425, FLOOR + .068, .855], { turn: [-.62, 0, 0], r: .003 }); }
  kit.paint('#6a6b68', 'steel').pulled([[-.205, FLOOR - .01], [-.180, .600], [.180, .600], [.205, FLOOR - .01]], -.29, .56, (u, v, x) => [u, v, x], .010, .4); kit.pulled([[-.205, FLOOR - .01], [-.185, .700], [.185, .700], [.205, FLOOR - .01]], .55, 1.02, (u, v, x) => [u, v, x], .010, .4);
  kit.paint('#a4a8a9', 'steel'); for (const s of [1, -1]) for (const z of [.40, .20, 0]) kit.knob([s * .165, .600, z], [0, 1, 0], [[.0075, 0], [.0065, .003], [0, .004]], 8);
  kit.paint('#4b4c4b', 'steel').sheet([row(FLOOR - .01, -.275), row(.80, -.275), [.70, .35, 0, -.35, -.70].map(x => [x, 1.215, -.275])], inside);
  { const half = [[0, 1.605], [.30, 1.60], [.50, 1.585], [.605, 1.51], [.665, 1.35], [.72, 1.19], [.36, 1.19], [0, 1.19]], hole = [[0, 1.487], [.25, 1.484], [.375, 1.478], [.405, 1.450], [.430, 1.335], [.442, 1.255], [.30, 1.240], [0, 1.236]], ring = (h, z) => [...h, ...h.slice(1, -1).reverse().map(([x, y]) => [-x, y]), h[0]].map(([x, y]) => [x, y, z]); kit.sheet([ring(half, -.272), ring(hole, -.276)], inside); }
  // from the dash up to the foot of the windscreen
  { const F = frames.front.filter(p => p[1] < 1.28), xs = [.700, .655, .56, .42, .28, .14, 0, -.14, -.28, -.42, -.56, -.655, -.700], at = x => F.reduce((b, p) => Math.abs(p[0] - x) < Math.abs(b[0] - x) ? p : b); kit.paint('#1d1e20', 'plastic').sheet([xs.map(x => { const p = at(x); return [x, p[1] - .004, p[2] - .008]; }), xs.map(x => [x, Math.abs(x) > .6 ? 1.176 : 1.150, at(x)[2] - .10]), xs.map(x => [x, Math.abs(x) > .69 ? 1.166 : 1.140, at(x)[2] - .24])], [0, 1.6, .1]); }
  // pedals on their box, foot rest with raised ribs, hoses and wires, radio lead
  for (const [x, w, h] of [[.460, .056, .070], [.360, .062, .070], [.250, .048, .115]]) { kit.paint('#232528', 'steel').tube([[x, .86, .985], [x, .70, .965], [x, .600, .930]], [.009, .009, .009], { seg: 8 }); kit.paint('#9ca0a1', 'steel').block([w, h, .009], [x, .580, .915], { turn: [.42, 0, 0], r: .0035 }); kit.paint('#1a1b1d', 'rubber'); for (let i = 0; i < 4; i++) kit.block([w * .8, .007, .005], [x, .580 + (i - 1.5) * h * .21, .9085 + (i - 1.5) * h * .088], { turn: [.42, 0, 0], r: 0 }); }
  kit.paint('#8e8f8b', 'steel').block([.095, .23, .008], [.575, .560, .880], { turn: [.42, 0, 0], r: .003 }); for (let i = 0; i < 7; i++) kit.block([.070, .009, .006], [.575, .475 + i * .027, .8375 + i * .012], { turn: [.42, 0, 0], r: 0 });
  kit.paint('#a89f8c', 'steel').pipe([[.610, 1.02, .82], [.628, .82, .80], [.622, .60, .76], [.632, .43, .70], [.640, .415, .30]], .009, { seg: 8 }); kit.paint('#a5271f', 'plastic').pipe([[.590, 1.02, .84], [.600, .86, .83], [.585, .66, .86], [.560, .52, .90]], .0055, { seg: 6 }); kit.paint('#101113', 'rubber').pipe([[-.25, .98, .84], [-.40, .92, .86], [-.58, .97, .84], [-.64, 1.02, .80]], .011, { seg: 7 });
  kit.paint('#0c0d0e', 'rubber').pipe(Array.from({ length: 73 }, (_, i) => { const t = i / 72, a = i * Math.PI / 3; return [-.128 - .030 * Math.sin(t * Math.PI) + Math.cos(a) * .008, .935 - .16 * Math.sin(t * Math.PI) - .10 * t, .545 - .02 * t + Math.sin(a) * .008]; }), .0032, { seg: 5, step: .012 });
}

export function buildTruckInterior(ud, paint, model, file) {
  const fixed = new THREE.Group(), soft = new THREE.Group(), column = new THREE.Group(), controls = new THREE.Group(), kit = new Kit();
  const m = palette({ suit: '#4d555c', dark: '#1f2124', boot: '#4a3626', belt: '#a5382e', black: '#0f1113', metal: '#a4a9ac' });
  shell(kit, file.frames); const lining = liningOf(file, [['#6c6a64', 'steel'], ['#3c3d3c', 'steel'], ['#5d5e5c', 'steel']]);
  const dash = partOf(file, 'dash', { surface: 'plastic', shiny: [.42, .55] }), seats = pair(partOf(file, 'seat', { surface: 'cloth' }), [1, -1].map(s => new THREE.Matrix4().makeTranslation(s * EYE[0], .455, -.262)));
  kit.paint('#2b2d30', 'steel'); for (const s of [1, -1]) for (const e of [1, -1]) kit.block([.035, .060, .40], [s * EYE[0] + e * .185, .430, .0], { r: .004 });
  seatedBody(fixed, { suit: m.suit, dark: m.dark, boot: m.boot, belt: m.belt }, { x: EYE[0], hip: [.095, .715, -.075], knee: [.140, .835, .350], ankle: [.090, .505, .715], toe: [.080, .555, .830], chest: [1.125, -.080], width: .175 });
  upperArms(fixed, m.suit, EYE[0], [.235, .930, .080], [.185, 1.120, -.080]);
  column.position.set(...WHEEL.at); column.rotation.x = WHEEL.tilt; column.add(controls); kit.paint('#17181b', 'steel').tube([[WHEEL.at[0], 1.058, .505], [WHEEL.at[0], .975, .80]], [.022, .022], { seg: 14 });
  const wheel = partOf(file, 'wheel', { surface: 'suede', shiny: [.45, .8] }), hands = createHands({ rim: rimOf(WHEEL), elbows: [[.235, -.25, -.36], [-.235, -.25, -.36]], thick: WHEEL.tube, colors: { glove: '#a88452', pad: '#6e4c25', sleeve: '#4d555c', cuff: '#2f3337' } });

  // the instrument: engine speed as an arc of bars over the speed and the gear
  const d = new Display({ weight: .145 }), ink = C('#e9f2ea'), night = C('#070b0d'), faint = C('#1a2326'), dull = C('#8d9a96'), red = C('#ff4030'), W = .0620, H = .0400, revs = [], lit = 21;
  d.poly([[-W, -H], [W, -H], [W, H * .62], [W * .80, H], [-W * .80, H], [-W, H * .62]], C('#2a2d30'), .0015); d.poly([[-W + .003, -H + .003], [W - .003, -H + .003], [W - .003, H * .60], [W * .78, H - .003], [-W * .78, H - .003], [-W + .003, H * .60]], night, .0008);
  for (let i = 0; i < lit; i++) { const a = -.92 + 1.84 * i / (lit - 1), at = r => [-Math.sin(a) * r * 1.22, -.0365 + Math.cos(a) * r], n = [Math.cos(a) * .0014, Math.sin(a) * .0014], big = i % 3 === 0, p = at(big ? .0560 : .0590), q = at(.0690), on = i > 17 ? red : ink; revs.push({ h: d.poly([[p[0] + n[0], p[1] + n[1]], [p[0] - n[0], p[1] - n[1]], [q[0] - n[0], q[1] - n[1]], [q[0] + n[0], q[1] + n[1]]], faint), on, off: faint, lit: false }); }
  const speed = [0, 1, 2].map(i => d.digit(.0310 - i * .0200, -.0245, .0275, ink, C('#0e1416'))), gear = d.digit(-.0400, -.0245, .0275, C('#ffc24a'), night), words = unitWords(.0520, -.0345, .0055, dull, -.0002, .0032); d.word('GEAR', -.0330, -.0345, .0050, dull);
  const dark = C('#101719'), lamp = d.poly([[.004, -.0350], [-.004, -.0350], [-.004, -.0310], [.004, -.0310]], dark);
  return seatView({ ud, model, eye: EYE, pitch: .105, head: HEAD, fov: 60, fixed, soft, column, controls, hands, lock: 2.0, d, panel: PANEL, speed, gear, words, revs, rim: WHEEL, lamp,
    lining, roofColour: '#4a4945', glow: .6, ready: [dash, seats, kit.mesh()], turning: [wheel],
    mirrorAt: [0, 1.45, -1.3], mirrors: [{ corners: framedMirror(fixed, m.black, EYE, [.075, 1.432, .455], .200, .052, [.075, 1.505, .440]), at: 0, half: 15, v: [.16, .86] }, { corners: mirrorOf(ud, 1), at: -22, half: 7, v: [.02, .98] }, { corners: mirrorOf(ud, -1), at: 22, half: 7, v: [.02, .98] }],
    skin: (x, y, z) => Math.abs(x) > .62 || y > 1.45 || z > .82 });
}
buildTruckInterior.file = 'truck';
