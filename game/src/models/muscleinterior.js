// The Talon V8 from the driver's seat (carinside.js): black dash with a brushed metal band, two deep round gauges with a
// small screen between them, leather wheel and seats from the car's file; round them stitched door sides with metal
// handles, speakers, carpet, console with a short gear lever, pedals and rear seats.
// In the car's own space: metres, +x its left, +z forward, the road at y = 0.
import * as THREE from 'three';
import { Display } from './dashdisplay.js';
import { createHands } from './hands.js';
import { seatedBody } from './cabinkit.js';
import { C, dialFace, framedMirror, mirrorOf, needleMesh, palette, rimOf, seatView, unitWords, upperArms } from './carcabin.js';
import { Kit, beltOf, liningOf, pair, partOf, pedal, pleats, seals, sill, tub } from './carinside.js';

const EYE = [.39, 1.165, -.27], HEAD = { yaw: 2.3, up: .8, down: .96, lean: .10, forward: .07 };
const WHEEL = { at: [.395, .850, .255], tilt: .38, a: .1675, n: 2, tube: .0180 }, PANEL = { at: [.395, .880, .4695], tilt: 0 };
const LEATHER = '#26282c', X = .775, FLOOR = .215, METAL = '#aab0b5';

// Round bezels and recessed slats over the three centre outlets in the dash scan.
// Their faces lean back with the silver strip. All three share the cabin kit draw.
function centreStack(kit, dash) {
  // Recess the old uneven lips behind the new barrels. Only the local copy moves.
  const p = dash.geometry.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) - .897;
    if (Math.abs(p.getX(i)) < .173 && Math.abs(y) < .058) p.setZ(i, Math.max(p.getZ(i), .380 + .32 * y));
  }
  const tilt = .32, c = Math.cos(tilt), s = Math.sin(tilt), axis = [0, s, -c];
  for (const x of [-.114, 0, .114]) {
    const at = (h, depth) => [x, .897 + h * c + depth * s, .366 + h * s - depth * c];
    const base = at(0, 0);
    kit.paint('#26292c', 'plastic').knob(base, axis, [[.056, -.072], [.056, -.017], [.054, -.006], [.054, .002], [.052, .005], [.049, .005]], 40);
    kit.paint(METAL, 'steel').knob(base, axis, [[.052, .004], [.052, .009], [.050, .012], [.045, .012], [.043, .010], [.043, .006]], 40);
    kit.paint('#08090a', 'matt').knob(base, axis, [[.044, .010], [.042, .001], [0, .001]], 40);
    for (let j = -2; j <= 2; j++) {
      const h = .014 * j, w = 2 * Math.sqrt(.043 ** 2 - h ** 2);
      kit.paint('#34373a', 'plastic').block([w, .003, .008], at(h, .006), { turn: [tilt - .18, 0, 0], r: .001 });
    }
    kit.paint('#a0a5aa', 'alloy').block([.025, .006, .005], at(0, .011), { turn: [tilt, 0, 0], r: .001 });
  }
  // Matching knobs below the radio, with a small white position mark.
  for (const x of [-.111, .111]) {
    const at = [x, .695, .418], front = [0, 0, -1];
    kit.paint(METAL, 'steel').knob(at, front, [[.025, -.030], [.025, .003], [.023, .005], [.020, .005]], 28);
    kit.paint('#16181b', 'rubber').knob(at, front, [[.021, .004], [.021, .008], [.019, .010], [0, .010]], 28);
    kit.paint('#dadbdd', 'matt').block([.002, .007, .001], [x, .709, .4075], { r: 0 });
  }
}

function shell(kit, frames) {
  const belt = beltOf(frames), zs = [.31, .18, .05, -.1, -.3, -.5, -.7, -.9, -1.08, -1.21], up = [0, 0, 1];
  seals(kit, frames, { colour: '#0c0d0f', r: .010 });
  for (const s of [1, -1]) {
    const P = (x, y, z) => [s * x, y, z];
    // the door: soft top falling in to the card, a second roll below, speaker, handle in its bowl, switches, arm rest with a grip
    kit.paint('#292b2f', 'dash'); sill(kit, belt, s, zs, X, { drop: .11, shape: [[0, 0], [.18, .008], [.55, .006], [.85, -.010], [1, -.050]] });
    kit.paint(LEATHER, 'leather').board([[.62, .86], [-.66, .875], [-.66, .27], [.62, .27]], s * X, s * (X + .012), .003); kit.board([[-.67, .90], [-1.45, .99], [-1.45, .27], [-.67, .27]], s * X, s * (X + .012), .003); kit.board([[1.0, .95], [.30, .93], [.30, .20], [1.0, .20]], s * (X - .002), s * (X + .015), .003);
    kit.block([.030, .110, .84], P(X - .002, .762, -.10), { turn: [.05, 0, 0], r: .014, seg: 2 }); kit.sewn([.30, .2, .1, 0, -.1, -.2, -.3, -.4, -.5].map(z => P(X - .0185, .712 - .05 * (z + .10), z)), [-s, 0, 0], '#8d9094', .017); kit.sewn([.30, .2, .1, 0, -.1, -.2, -.3, -.4, -.5].map(z => P(X - .0185, .803 - .05 * (z + .10), z)), [-s, 0, 0], '#8d9094', .017);
    kit.paint('#212327', 'leather').tube([P(X - .004, .560, .42), P(X - .024, .578, .30), P(X - .046, .592, .10), P(X - .052, .598, -.10), P(X - .052, .598, -.34), P(X - .030, .590, -.46)], [[.020, .030], [.032, .034], [.046, .036], [.052, .036], [.052, .034], [.030, .030]], { wide: [1, 0, 0], seg: 14 });
    kit.paint(METAL, 'alloy').tube([P(X - .070, .612, .235), P(X - .098, .640, .16), P(X - .103, .645, .04), P(X - .092, .628, -.05)], [[.011, .008], [.013, .009], [.013, .009], [.010, .008]], { wide: [0, 1, 0], seg: 10 });
    kit.paint('#0d0e10', 'gloss').block([.050, .006, .115], P(X - .052, .6335, -.17), { r: .003 }); kit.paint('#26282c', 'plastic'); for (const z of [-.135, -.175]) for (const x of [.036, .066]) kit.block([.018, .008, .026], P(X - x, .638, z), { r: .003 });
    kit.paint('#101114', 'plastic').block([.016, .070, .165], P(X - .012, .765, .135), { turn: [.05, 0, 0], r: .007, seg: 2 }); kit.paint('#050607', 'gloss').block([.004, .048, .105], P(X - .0215, .765, .125), { turn: [.05, 0, 0], r: .002 }); kit.paint(METAL, 'chrome').block([.012, .024, .092], P(X - .026, .769, .122), { turn: [.05, 0, 0], r: .005, seg: 2 });
    for (const [y, z, r] of [[.790, .275, .040], [.420, .330, .078]]) { kit.paint(METAL, 'chrome').knob(P(X - .002, y, z), [-s, 0, 0], [[r + .005, 0], [r + .004, .005], [r, .006]], 26); kit.paint('#0c0d0f', 'cloth').knob(P(X - .002, y, z), [-s, 0, 0], [[r, .0045], [r * .6, .0065], [0, .007]], 26); }
    kit.paint('#1e2023', 'plastic').block([.018, .15, .70], P(X - .004, .345, -.20), { r: .008, seg: 2 }); kit.paint(METAL, 'alloy').block([.050, .006, 1.05], P(.755, FLOOR + .045, -.10), { r: .002 });
    // speaker in the windscreen post, visor, vents by the dash
    kit.paint('#34363a', 'felt').block([.46, .016, .110], P(.335, 1.287, .070), { turn: [.14, 0, 0], r: .009, seg: 2 });
  }
  tub(kit, { low: FLOOR, front: .60, back: -.92, wide: X + .01, tunnel: [[.19, FLOOR], [.165, .33], [.145, .36], [.05, .365], [0, .366]], shelf: [[1.02, -1.36], [1.10, -1.84]], colour: '#1e2023' });
  // console: arm rest with its seams, sides, cup holders are in the dash's own part; short lever in a stitched boot
  kit.paint('#26282c', 'plastic').block([.285, .19, .52], [0, .352, -.36], { r: .014, seg: 2 }); kit.paint(LEATHER, 'leather').block([.250, .050, .33], [0, .462, -.42], { r: .018, seg: 3 }); for (const e of [-.104, .104]) kit.sewn([-.27, -.32, -.37, -.42, -.47, -.52, -.565].map(z => [e, .4875, z]), [0, 1, 0], '#8d9094', .017);
  const G = [0, .462, .285]; kit.paint(METAL, 'chrome').knob([0, G[1] - .008, G[2]], [0, 1, -.35], [[.066, 0], [.066, .008], [.060, .011], [.056, .008]], 30); kit.paint('#121315', 'leather').knob([0, G[1] - .006, G[2]], [0, 1, -.25], [[.057, 0], [.052, .012], [.040, .028], [.026, .056], [.019, .084], [.016, .090], [0, .091]], 14);
  for (let k = 0; k < 4; k++) { const a = k * Math.PI / 2 + .78, q = t => [Math.cos(a) * t, 0, Math.sin(a) * t]; kit.sewn([[.053, .012], [.041, .030], [.027, .058], [.020, .084]].map(([r, h]) => [q(r)[0], G[1] - .006 + h, G[2] + q(r)[2] - h * .25]), [Math.cos(a), .3, Math.sin(a)], '#8d9094', .010); }
  kit.paint(METAL, 'chrome').tube([[0, G[1] + .075, G[2] - .021], [0, G[1] + .150, G[2] - .040]], [.0085, .0075], { seg: 14 }); kit.paint('#0f1012', 'gloss').knob([0, G[1] + .128, G[2] - .034], [0, 1, -.25], [[.013, 0], [.020, .010], [.0265, .028], [.0265, .044], [.022, .056]], 24); kit.paint(METAL, 'chrome').knob([0, G[1] + .182, G[2] - .048], [0, 1, -.25], [[.0225, 0], [.018, .006], [.010, .009], [0, .010]], 24);
  kit.paint('#1c1d20', 'leather').tube([[.095, .452, .10], [.095, .492, .00], [.095, .506, -.06]], [.013, .015, .012], { seg: 12 });       // hand brake
  // pedals: metal faces with rubber bars; foot rest
  for (const [x, w, h] of [[.500, .058, .055], [.385, .062, .055], [.270, .046, .115]]) pedal(kit, [x, .365, .585], [w, h], { pad: '#9fa5a9', trim: '#6e7478' }); kit.paint('#17181a', 'rubber').block([.070, .19, .010], [.655, .355, .60], { turn: [.50, 0, 0], r: .004 }); for (let i = 0; i < 6; i++) kit.block([.056, .009, .006], [.655, .355 + (i - 2.5) * .026, .5925 + (i - 2.5) * .0142], { turn: [.50, 0, 0], r: 0 });
  // stalks on the column, sensor box behind the mirror
  kit.paint('#121316', 'plastic'); for (const s of [1, -1]) kit.tube([[WHEEL.at[0] + s * .045, .858, .345], [WHEEL.at[0] + s * .115, .868, .335], [WHEEL.at[0] + s * .150, .872, .330]], [[.010, .006], [.011, .007], [.008, .006]], { wide: [0, 1, 0], seg: 10 });
  kit.block([.10, .030, .10], [0, 1.268, .150], { turn: [.45, 0, 0], r: .012, seg: 2 });
  // rear seats
  kit.paint(LEATHER, 'leather'); for (const s of [1, -1]) pleats(kit, [[.34, -.90, .004], [.50, -.89, .012], [.535, -.94, .022], [.505, -1.12, .022], [.485, -1.29, .012], [.53, -1.32, .012], [.72, -1.36, .022], [.90, -1.41, .022], [.985, -1.45, .012], [.97, -1.52, .004]], .285, 3, s * .32);
}

export function buildMuscleInterior(ud, paint, model, file) {
  const fixed = new THREE.Group(), soft = new THREE.Group(), column = new THREE.Group(), controls = new THREE.Group(), kit = new Kit();
  const m = palette({ suit: '#23262b', dark: '#1b1c1f', boot: '#17181b', belt: '#8b1f1c', black: '#0f1012', metal: '#b2b8bc' });
  shell(kit, file.frames); const lining = liningOf(file, [['#34363a', 'felt'], ['#2d2f33', 'felt'], ['#232529', 'plastic']]);
  const dash = partOf(file, 'dash', { surface: 'dash', shiny: [.50, .55] }), seats = pair(partOf(file, 'seat', { surface: 'leather' }), [1, -1].map(s => new THREE.Matrix4().makeTranslation(s * EYE[0], .235, -.79)));
  centreStack(kit, dash);
  seatedBody(fixed, { suit: m.suit, dark: m.dark, boot: m.boot, belt: m.belt }, { x: EYE[0], hip: [.095, .535, -.37], knee: [.140, .650, .060], ankle: [.090, .315, .450], toe: [.080, .365, .560], chest: [.945, -.370], width: .175 });
  upperArms(fixed, m.suit, EYE[0], [.235, .740, -.150], [.185, .950, -.370]);
  column.position.set(...WHEEL.at); column.rotation.x = WHEEL.tilt; column.add(controls);
  const wheel = partOf(file, 'wheel', { surface: 'leather', shiny: [.42, .9] }), hands = createHands({ rim: rimOf(WHEEL), elbows: [[.235, -.24, -.33], [-.235, -.24, -.33]], thick: WHEEL.tube, colors: { glove: '#d9a27e', pad: '#c48c69', sleeve: '#23262b', cuff: '#2d3138' } });

  // engine speed left, road speed right (hundreds), as in the real one; between them a screen with the exact speed and the gear
  const d = new Display({ weight: .13 }), ink = C('#f1f4f6'), dull = C('#8f989f'), face = C('#07080a'), R = .0545, ring = C('#15171a'), SX = .135, blue = C('#7fc4e8'), dark = C('#101316');
  dialFace(d, SX, 0, R, { n: 7, sub: 2, red: 6, ink, ring, face }); dialFace(d, -SX, 0, R, { n: 9, sub: 2, ink, ring, face });
  const S = .0135; d.poly([[-.058, -.020], [.058, -.020], [.058, .040], [-.058, .040]], C('#050709'), S);
  const speed = [0, 1, 2].map(i => d.digit((1 - i) * .0215 + .0135, -.0045, .0290, ink, C('#0a0d10'), S - .002)), gear = d.digit(-.0405, -.0045, .0290, blue, C('#0a0d10'), S - .002), words = unitWords(.0230, -.0145, .0060, dull, S - .002, .0035);
  d.word('GEAR', -.0315, -.0145, .0050, dull, S - .002); d.poly([[-.0265, -.0145], [-.0275, -.0145], [-.0275, .0270], [-.0265, .0270]], C('#2a3036'), S - .002);
  const lamp = d.poly([[-.004, .0365], [.004, .0365], [.004, .0320], [-.004, .0320]], dark, S - .002), arrow = s => d.poly([[s * .052, .0342], [s * .044, .0385], [s * .044, .0300]], dark, S - .002);
  return seatView({ ud, model, eye: EYE, pitch: .09, head: HEAD, fov: 60, fixed, soft, column, controls, hands, lock: 1.72, d, panel: PANEL, speed, gear, words, rim: WHEEL, lamp, arrows: { 1: arrow(1), [-1]: arrow(-1) },
    needles: [{ mesh: needleMesh(-SX, 0, R, '#ff4a34'), show: 'speed', full: 900 }, { mesh: needleMesh(SX, 0, R, '#ff4a34'), show: 'revs' }],
    lining, roofColour: '#2a2c30', ready: [dash, seats, kit.mesh()], turning: [wheel],
    mirrorAt: [0, 1.2, -.9], mirrors: [{ corners: framedMirror(fixed, m.black, EYE, [0, 1.215, .105], .235, .056, [0, 1.262, .150]), at: 0, half: 15, v: [.16, .86] }, { corners: mirrorOf(ud, 1), at: -25, half: 10 }, { corners: mirrorOf(ud, -1), at: 25, half: 10 }],
    skin: (x, y, z) => Math.abs(x) > .66 || y > 1.18 || z > .58 });
}
buildMuscleInterior.file = 'muscle';
