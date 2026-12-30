// The Drifter 69 from the driver's seat (carinside.js): black vinyl dash with four round gauges and a wood strip, thin wheel
// with drilled spokes and pleated seats from the car's file; round them black door sides with chrome, window cranks, sun
// visors, carpet, pedals, a bent chrome gear lever with a ball, and a rear bench.
// In the car's own space: metres, +x its left, +z forward, the road at y = 0.
import * as THREE from 'three';
import { Display } from './dashdisplay.js';
import { armsAt, createHands, rimOn } from './hands.js';
import { seatedBody } from './cabinkit.js';
import { C, dialFace, framedMirror, mirrorOf, needleMesh, palette, seatView, unitWords } from './carcabin.js';
import { doorGlass } from './mirrorshapes.js';
import { Kit, beltOf, liningOf, pair, partOf, pedal, pleats, rolls, seals, sill, tub } from './carinside.js';

const EYE = [.37, 1.195, -.17], HEAD = { yaw: 2.3, up: .8, down: .96, lean: .10, forward: .07 };
const WHEEL = { at: [.37, .895, .385], tilt: .36, a: .182, b: .189, n: 2, tube: .0118 }, GAUGES = [.4512, .3158, .5866, .1805], PANEL = { at: [.3835, .9216, .5585], tilt: 0 };
const VINYL = '#25272a', X = .748, FLOOR = .245;

// a chrome door mirror: a lip round the glass, a rounded shell, a foot on the door's edge
function doorMirror(kit, s) {
  const line = doorGlass('classic', s), n = line.length, mid = [0, 1, 2].map(k => line.reduce((a, p) => a + p[k], 0) / n);
  const row = ([out, z]) => line.map(([x, y, q]) => { const u = x - mid[0], v = y - mid[1], l = Math.hypot(u, v); return [x + u / l * out, y + v / l * out, q + z]; });
  kit.paint('#d5d8da', 'chrome').skin([[-.0006, .002], [.0008, -.0045], [.0036, -.0060], [.0068, -.0035], [.0078, .004], [.0074, .016], [.0030, .030], [-.0100, .041], [-.0260, .046]].map(row).concat([line.map(() => [mid[0], mid[1], mid[2] + .047])]));
  kit.tube([[mid[0] - s * .004, mid[1] - .030, mid[2] + .022], [mid[0] - s * .018, .925, mid[2] + .030], [mid[0] - s * .070, .895, mid[2] + .040]], [.0085, .0075, .0095], { seg: 12 }); kit.knob([mid[0] - s * .072, .888, mid[2] + .040], [0, 1, 0], [[.019, -.004], [.019, .004], [.012, .010], [0, .012]], 16);
}
function shell(kit, frames) {
  for (const s of [1, -1]) doorMirror(kit, s);
  const belt = beltOf(frames), zs = [.545, .4, .25, .1, -.1, -.3, -.5, -.65, -.80, -.93];
  seals(kit, frames, { colour: '#0d0e10', r: .010 });
  for (const s of [1, -1]) {
    // the door: rolled top, chrome line, lying pleats, lower panel, kick strip
    kit.paint(VINYL, 'leather'); sill(kit, belt, s, zs, X, { drop: .075, shape: [[0, 0], [.18, .008], [.55, .008], [.88, -.004], [1, -.026]] });
    kit.board([[.66, .885], [-.535, .885], [-.535, .30], [.66, .30]], s * X, s * (X + .012), .003); kit.board([[-.545, .90], [-1.40, .98], [-1.40, .30], [-.545, .30]], s * X, s * (X + .012), .003); kit.board([[1.0, .90], [.655, .90], [.655, .20], [1.0, .20]], s * (X - .004), s * (X + .012), .003);
    rolls(kit, s, X - .002, [-.50, .60, .575, .845], 6, .010); rolls(kit, s, X - .002, [-1.30, -.58, .575, .845], 6, .010);
    kit.paint('#212326', 'leather').block([.022, .235, 1.10], [s * X, .440, .05], { r: .010, seg: 2 });
    kit.paint('#d5d8da', 'chrome'); for (const y of [.860, .566]) kit.tube([[s * (X - .006), y, .62], [s * (X - .006), y, -.52]], [.0035, .0035], { seg: 6 }); kit.tube([[s * (X - .006), .860, -.56], [s * (X - .006), .860, -1.34]], [.0035, .0035], { seg: 6 }); kit.block([.004, .030, 1.10], [s * (X - .012), .312, .05], { r: .001 });
    // vent window catch, lock knob, window crank with its ball, door handle over the arm rest
    kit.knob([s * (X + .010), .935, -.44], [0, 1, 0], [[.0045, 0], [.0045, .026], [.0065, .030], [.0060, .040], [0, .042]], 10);
    kit.knob([s * (X - .010), .800, .345], [-s, 0, 0], [[.019, 0], [.018, .005], [.010, .008], [.010, .022], [.014, .025], [.014, .036], [.010, .039], [0, .039]], 14);
    kit.knob([s * (X - .010), .640, .235], [-s, 0, 0], [[.021, 0], [.020, .006], [.012, .012], [.011, .026], [0, .028]], 16); kit.tube([[s * (X - .032), .640, .235], [s * (X - .040), .690, .213], [s * (X - .044), .742, .190]], [[.0085, .0040], [.0070, .0040], [.0085, .0040]], { wide: [0, 0, 1], seg: 8 }); kit.paint('#101113', 'plastic').knob([s * (X - .044), .742, .190], [-s, 0, 0], [[.007, 0], [.0085, .006], [.0125, .014], [.0120, .024], [.007, .030], [0, .031]], 12);
    kit.paint('#d5d8da', 'chrome').block([.012, .040, .100], [s * (X - .010), .665, -.02], { r: .005, seg: 2 }); kit.tube([[s * (X - .020), .672, .012], [s * (X - .034), .672, -.010], [s * (X - .036), .670, -.062]], [[.012, .0035], [.012, .0035], [.010, .0035]], { wide: [0, 1, 0], seg: 8 });
    kit.paint(VINYL, 'leather').tube([[s * (X - .028), .585, -.02], [s * (X - .038), .592, -.07], [s * (X - .038), .592, -.34], [s * (X - .028), .585, -.40]], [[.030, .024], [.036, .030], [.036, .030], [.028, .022]], { wide: [1, 0, 0], seg: 12 }); kit.paint('#d5d8da', 'chrome').tube([[s * (X - .040), .562, -.06], [s * (X - .040), .562, -.35]], [.004, .004], { seg: 6 });
    // sun visor with its chrome rod; coat hook
    kit.paint('#2a2c2f', 'leather').block([.54, .016, .145], [s * .335, 1.340, .315], { turn: [.03, 0, 0], r: .008, seg: 2 }); kit.paint('#cfd2d4', 'chrome').tube([[s * .63, 1.340, .392], [s * .060, 1.343, .392]], [.0045, .0045], { seg: 7 }); kit.knob([s * .63, 1.340, .392], [0, 1, 0], [[.012, -.004], [.012, .010], [0, .012]], 10);
    kit.paint('#d5d8da', 'chrome').block([.045, .005, 1.10], [s * .725, FLOOR + .045, .05], { r: .002 });
  }
  tub(kit, { low: FLOOR, front: .74, back: -.80, wide: X + .01, tunnel: [[.20, FLOOR], [.165, .33], [.115, .405], [.05, .420], [0, .422]], shelf: [[1.005, -1.30], [1.10, -1.72]], colour: '#1f2023' });
  // rubber mats, gear lever: chrome plate, ribbed boot, bent lever, black ball
  kit.paint('#1a1b1d', 'rubber'); for (const s of [1, -1]) { kit.block([.36, .008, .42], [s * .41, FLOOR + .006, .42], { r: .003 }); for (let i = 0; i < 9; i++) kit.block([.30, .004, .012], [s * .41, FLOOR + .012, .26 + i * .04], { r: 0 }); }
  const G = [.02, .422, .165]; kit.paint('#d5d8da', 'chrome').block([.150, .006, .190], [0, G[1] + .004, G[2]], { r: .002, cut: .1 }); for (const x of [-.066, .066]) for (const z of [-.086, 0, .086]) kit.knob([x, G[1] + .006, G[2] + z], [0, 1, 0], [[.004, 0], [.0035, .002], [0, .0025]], 8);
  kit.paint('#121315', 'rubber'); for (const [w, h] of [[.112, .010], [.092, .024], [.074, .038], [.056, .052], [.040, .064]]) kit.block([w, .010, w * 1.2], [0, G[1] + h, G[2]], { r: .004, seg: 2 });
  kit.paint('#d5d8da', 'chrome').pipe([[0, G[1] + .062, G[2]], [.004, G[1] + .110, G[2] + .004], [.022, G[1] + .160, G[2] - .022], [.030, G[1] + .225, G[2] - .040]], .0062, { seg: 9 }); kit.paint('#0d0e10', 'gloss').ball([.031, G[1] + .245, G[2] - .044], [.0255, .0255, .0255], 20);
  // pedals, column, mirror foot
  pedal(kit, [.300, .400, .690], [.075, .050]); pedal(kit, [.435, .400, .690], [.070, .050]); kit.paint('#141517', 'rubber').block([.055, .165, .010], [.205, .385, .715], { turn: [.55, 0, 0], r: .004 }); kit.paint('#c9ccce', 'chrome').block([.061, .171, .006], [.205, .384, .720], { turn: [.55, 0, 0], r: .003 }); kit.paint('#0d0e0f', 'rubber'); for (let i = 0; i < 7; i++) kit.block([.044, .005, .004], [.205, .385 + (i - 3) * .021, .7085 + (i - 3) * .0129], { turn: [.55, 0, 0], r: 0 });
  kit.paint('#d5d8da', 'chrome').tube([[.575, .815, .505], [.500, .835, .455]], [.0045, .0035], { seg: 7 }); kit.paint('#111214', 'plastic').knob([.575, .815, .505], [1, -.27, .66], [[.007, -.010], [.009, .004], [.006, .012], [0, .013]], 10);
  kit.paint('#d5d8da', 'chrome').block([.060, .014, .034], [0, 1.328, .405], { r: .005, seg: 2 });
  // rear bench
  kit.paint(VINYL, 'leather'); pleats(kit, [[.36, -.80, .004], [.54, -.79, .010], [.575, -.84, .016], [.560, -1.02, .016], [.545, -1.19, .010], [.58, -1.21, .010], [.76, -1.25, .016], [.95, -1.29, .016], [1.000, -1.33, .010], [.98, -1.40, .004]], .60, 14);
}

export function buildClassicInterior(ud, paint, model, file) {
  const fixed = new THREE.Group(), soft = new THREE.Group(), column = new THREE.Group(), controls = new THREE.Group(), kit = new Kit();
  const m = palette({ suit: '#37435a', dark: '#2a3346', boot: '#3a2a1e', belt: '#1d1e21', black: '#0e0f11', metal: '#b5babd' });
  shell(kit, file.frames); const lining = liningOf(file, [['#303235', 'felt'], ['#26282b', 'leather'], ['#232528', 'leather']]);
  const dash = partOf(file, 'dash', { surface: 'dash', shiny: [.52, .95] }), seats = pair(partOf(file, 'seat', { surface: 'leather', shiny: [.60, .9] }), [1, -1].map(s => new THREE.Matrix4().makeTranslation(s * EYE[0], .262, -.57)));
  seatedBody(fixed, { suit: m.suit, dark: m.dark, boot: m.boot, belt: m.belt }, { x: EYE[0], hip: [.095, .575, -.27], knee: [.140, .675, .170], ankle: [.090, .345, .560], toe: [.080, .395, .670], chest: [.980, -.270], width: .175 });
  column.position.set(...WHEEL.at); column.rotation.x = WHEEL.tilt; column.add(controls);
  const wheel = partOf(file, 'wheel', { surface: 'leather', shiny: [.40, .95] }), hub = new Kit(); hub.paint('#111214', 'plastic').knob([0, 0, .010], [0, 0, 1], [[.036, 0], [.036, .030], [.030, .036], [.030, .19], [0, .19]], 24);
  const hands = createHands({ rim: rimOn(wheel, WHEEL), ...armsAt(WHEEL, EYE[0], [.235, .770, -.080], [.185, .985, -.270]), colors: { glove: '#6a4a32', pad: '#53381f', sleeve: '#404d66', cuff: '#2f394c' } });

  // the four gauges, left to right: fuel, speed (hundreds, and the exact number in the little window), engine speed with the gear, heat
  const d = new Display({ weight: .15 }), ink = C('#efe9d8'), dull = C('#b9b3a2'), face = C('#0a0b0c'), box = C('#1c1d1f'), R = .0405, at = GAUGES.map(x => x - PANEL.at[0]), ring = C('#1d1e20');
  dialFace(d, at[0], 0, R, { n: 9, sub: 2, ink, ring, face }); dialFace(d, at[1], 0, R, { n: 6, sub: 2, red: 5, ink, ring, face }); for (const x of at.slice(2)) dialFace(d, x, 0, R, { n: 4, sub: 1, ink: dull, ring, face, numbers: false });
  const windowAt = (x, w) => d.poly([[x - w, -.0325], [x + w, -.0325], [x + w, -.0165], [x - w, -.0165]], box, -.0032), Z = -.0042; windowAt(at[0], .0175); windowAt(at[1], .0085);
  const speed = [0, 1, 2].map(i => d.digit(at[0] + (1 - i) * .0108, -.0307, .0122, ink, box, Z)), gear = d.digit(at[1], -.0307, .0122, ink, box, Z), words = unitWords(at[0] + .0075, .0098, .0042, dull, Z, .0025);
  d.word('GEAR', at[1] + .0050, .0098, .0036, dull, Z); d.word('FUEL', at[2] + .0065, -.0230, .0045, dull, Z); d.word('TEMP', at[3] + .0065, -.0230, .0045, dull, Z);
  const lamp = d.poly([[at[1] - .0030, .0205], [at[1] + .0030, .0205], [at[1] + .0030, .0165], [at[1] - .0030, .0165]], face, Z), arrow = s => { const x = at[0] + s * .0065, y = .0190; return d.poly([[x + s * .0045, y], [x, y + .0030], [x, y - .0030]], face, Z); };
  const idle = at.slice(2).map((x, i) => { const n = needleMesh(x, 0, R, '#d9562a'); n.rotation.z = [-.75, .35][i]; return n; });
  const view = seatView({ ud, model, eye: EYE, pitch: .10, head: HEAD, fov: 60, fixed, soft, column, controls, hands, lock: 1.72, d, panel: PANEL, speed, gear, words, rim: WHEEL, lamp, arrows: { 1: arrow(1), [-1]: arrow(-1) },
    needles: [{ mesh: needleMesh(at[0], 0, R, '#d9562a'), show: 'speed', full: 900 }, { mesh: needleMesh(at[1], 0, R, '#d9562a'), show: 'revs' }],
    lining, roofColour: '#26282b', ready: [dash, seats, kit.mesh()], turning: [wheel, hub.mesh('inside-hub')],
    mirrorAt: [0, 1.2, -.9], mirrors: [{ ring: framedMirror(fixed, m.black, EYE, [0, 1.248, .365], .235, .055, [0, 1.325, .405]), at: 0, half: 15 }, { ring: mirrorOf(ud, 1), at: -16, half: 11 }, { ring: mirrorOf(ud, -1), at: 16, half: 11 }],
    skin: (x, y, z) => Math.abs(x) > .64 || y > 1.22 || z > .70 });
  d.mesh.add(...idle); return view;
}
buildClassicInterior.file = 'classic';
