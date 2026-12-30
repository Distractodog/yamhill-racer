// The Yarrow RC from the driver's seat (carinside.js): flocked dash with its display, suede wheel and bucket seats from the
// car's file; round them a bare white shell with a welded cage, carbon door cards, metal floor plates, pedals and an extinguisher.
// In the car's own space: metres, +x its left, +z forward, the road at y = 0.
import * as THREE from 'three';
import { Display, setNumber } from './dashdisplay.js';
import { createHands } from './hands.js';
import { seatedBody } from './cabinkit.js';
import { C, framedMirror, mirrorOf, palette, rimOf, seatView, unitWords, upperArms } from './carcabin.js';
import { Kit, beltOf, liningOf, pair, partOf, seals, sill } from './carinside.js';

const EYE = [.355, 1.165, -.20], HEAD = { yaw: 2.3, up: .8, down: .96, lean: .10, forward: .07 };
const WHEEL = { at: [.355, .925, .335], tilt: .36, a: .164, n: 2, tube: .0155 }, PANEL = { at: [.355, .9625, .5415], tilt: .36 };
const WHITE = '#dfe0dc', X = .70, FLOOR = .205;

function shell(kit, frames) {
  const belt = beltOf(frames), zs = [.66, .5, .35, .2, .05, -.1, -.3, -.5, -.62, -.75, -.95, -1.12, -1.24], inside = [0, .9, 0];
  seals(kit, frames);
  for (const s of [1, -1]) {
    // door: painted top, carbon card, its edge strip, screws, handle, crank and pull strap
    kit.paint(WHITE, 'painted'); sill(kit, belt, s, zs, X, { drop: .085 });
    kit.paint('#141518', 'carbon').board([[.70, .885], [.40, .865], [-.05, .878], [-.56, .895], [-.56, .30], [.70, .30]], s * (X - .003), s * (X + .012), .02);
    kit.paint(WHITE, 'painted').board([[.95, .85], [.5, .86], [-1.62, .965], [-1.62, .2], [.95, .2]], s * (X + .014), s * (X + .03), .004);
    kit.paint('#0d0e10', 'rubber').pipe([[s * (X - .001), .87, -.575], [s * (X - .001), .30, -.575]], .012, { seg: 8 }); kit.pipe([[s * (X - .001), .295, .70], [s * (X - .001), .295, -.57]], .010, { seg: 8 });
    kit.paint('#b9bdc0', 'steel'); for (const [z, y] of [[.36, .80], [.02, .82], [-.30, .83], [-.50, .80], [-.50, .55], [-.50, .36], [-.1, .34], [.3, .34]]) kit.knob([s * X, y, z], [-s, 0, 0], [[.0075, 0], [.0070, .0024], [.004, .0030], [0, .0030]], 8);
    // recessed door handle
    kit.paint('#1c1d20', 'plastic').block([.016, .070, .125], [s * (X - .004), .765, .245], { turn: [.12, 0, 0], r: .007, seg: 2 }); kit.paint('#060708', 'gloss').block([.004, .046, .086], [s * (X - .0122), .765, .252], { turn: [.12, 0, 0], r: .002 }); kit.paint('#2b2d31', 'plastic').block([.012, .022, .080], [s * (X - .016), .770, .262], { turn: [.12, 0, 0], r: .005, seg: 2 });
    // window crank
    kit.paint('#17181a', 'plastic').knob([s * X, .800, .110], [-s, 0, 0], [[.021, 0], [.021, .008], [.013, .014], [.010, .030], [0, .031]], 16); kit.tube([[s * (X - .026), .800, .110], [s * (X - .034), .748, .092], [s * (X - .036), .712, .080]], [[.0085, .0045], [.0075, .0045], [.0085, .0045]], { wide: [0, 0, 1], seg: 10 }); kit.knob([s * (X - .036), .712, .080], [-s, 0, 0], [[.010, 0], [.0125, .006], [.0125, .026], [.009, .030], [0, .030]], 14);
    // strap
    kit.paint('#101113', 'cloth').tube([[s * (X - .003), .655, .02], [s * (X - .022), .620, .002], [s * (X - .046), .570, -.028], [s * (X - .046), .520, -.070], [s * (X - .020), .495, -.110], [s * (X - .003), .488, -.135]], [[.015, .0016], [.015, .0016], [.015, .0016], [.015, .0016], [.015, .0016], [.015, .0016]], { wide: [0, .5, 1], seg: 8 }); kit.paint('#b9bdc0', 'steel'); for (const p of [[.655, .02], [.488, -.135]]) kit.knob([s * (X - .003), ...p], [-s, 0, 0], [[.009, 0], [.008, .004], [0, .005]], 12);
    // the cage: up along the pillar, along the roof, the hoop behind the seats, bars across the door
    const foot = [s * .655, FLOOR + .01, .60], knee = [s * .655, .93, .565], top = [s * .560, 1.262, .125], back = [s * .555, 1.262, -.66], base = [s * .645, FLOOR + .06, -.70], R = .021;
    kit.paint(WHITE, 'painted').pipe([foot, [foot[0], .62, .60], [s * .655, .86, .59], knee, [s * .610, 1.10, .345], [s * .572, 1.235, .165], top, [s * .555, 1.272, .06], [s * .552, 1.275, -.25], [s * .555, 1.270, -.60]], R, { seg: 9, step: .10, ends: 0 });
    kit.pipe([[s * .30, 1.282, -.66], [s * .47, 1.280, -.66], back, [s * .600, 1.215, -.66], [s * .640, .95, -.67], base], R, { seg: 9, step: .10, ends: 0 });
    kit.tube([[s * .655, .74, .585], [s * .648, .30, -.64]], [R * .9, R * .9], { seg: 9, ends: 0 }); kit.tube([[s * .655, .33, .595], [s * .660, .485, .15]], [R * .9, R * .9], { seg: 9, ends: 0 }); kit.tube([[s * .655, .30, .10], [s * .645, .62, -.66]], [R * .85, R * .85], { seg: 9, ends: 0 }); kit.tube([back, [s * .50, .60, -1.38]], [R * .9, R * .9], { seg: 9, ends: 0 });
    kit.board([[.62, .72], [.62, .60], [.52, .655]], s * .651, s * .657, .003);       // gussets
    kit.block([.09, .010, .11], [s * .655, FLOOR + .004, .60], { r: .003 });
    kit.paint('#121315', 'carbon').tube([[s * .652, .555, .235], [s * .650, .405, -.215]], [R + .005, R + .005], { seg: 12 }); kit.paint('#0c0d0e', 'rubber').tube([[s * .653, .575, .29], [s * .652, .560, .245]], [R + .0035, R + .0035], { seg: 12 });
    kit.paint('#0e0f11', 'suede').tube([[s * .5535, 1.272, .02], [s * .552, 1.275, -.25], [s * .555, 1.270, -.56]], [.034, .034, .034], { seg: 14 });          // padding by your head
    kit.paint('#101112', 'rubber'); for (const [y, z, x] of [[.80, .597, .655], [.45, .602, .655], [.26, .601, .655]]) kit.tube([[s * x, y - .004, z], [s * x, y + .004, z]], [R + .003, R + .003], { seg: 9, ends: false }); kit.pipe([[s * .672, .24, .56], [s * .681, .45, .575], [s * .678, .80, .57]], .006, { seg: 6 });
  }
  kit.paint(WHITE, 'painted'); const R = .021; kit.pipe([[.560, 1.262, .125], [.42, 1.285, .115], [0, 1.294, .110], [-.42, 1.285, .115], [-.560, 1.262, .125]], R, { seg: 10, step: .08, ends: 0 }); kit.tube([[.31, 1.282, -.66], [-.31, 1.282, -.66]], [R, R], { seg: 9, ends: 0 });
  kit.tube([[.635, .88, -.675], [-.635, .88, -.675]], [R, R], { seg: 9, ends: 0 }); kit.tube([[.555, 1.25, -.68], [-.63, .34, -.70]], [R * .9, R * .9], { seg: 9, ends: 0 }); kit.tube([[.50, .60, -1.38], [-.50, .60, -1.38]], [R, R], { seg: 9, ends: 0 });
  kit.paint('#0e0f11', 'suede').knob([.22, 1.291, .112], [-1, 0, 0], [[.020, 0], [.030, .001], [.0345, .006], [.0345, .394], [.030, .399], [.020, .400]], 16); kit.paint('#08090a', 'rubber'); for (const x of [.205, .09, -.05, -.165]) kit.tube([[x + .003, 1.2915, .112], [x - .003, 1.2915, .112]], [.0358, .0358], { seg: 14, ends: false });
  // dark strip along the top of the windscreen, and the wipers at its foot
  { const F = frames.front.filter(p => p[1] > 1.31), at = x => F.reduce((b, p) => Math.abs(p[0] - x) < Math.abs(b[0] - x) ? p : b), T = [.55, .42, .28, .14, 0, -.14, -.28, -.42, -.55].map(x => [x, at(x)[1], at(x)[2]]); kit.paint('#0a0b0d', 'gloss').sheet([T.map(([x, y, z]) => [x * 1.02, y - .012, z - .004]), T.map(([x, y, z]) => [x * 1.05, y - .064 + .010 * (1 - (x / .55) ** 2), z + .066])], [0, .9, -.4]); }
  // floor: plates with pressed ribs, tunnel, front wall, back
  kit.paint('#8f9496', 'steel'); for (const s of [1, -1]) { kit.block([.47, .010, .62], [s * .40, FLOOR, .20], { r: .003, cut: .15 }); kit.block([.47, .010, .60], [s * .40, FLOOR - .004, -.42], { r: .003, cut: .15 }); kit.block([.47, .012, .30], [s * .40, FLOOR + .085, .635], { turn: [-.60, 0, 0], r: .003 }); for (let i = 0; i < 5; i++) for (const z of [.36, -.02]) kit.block([.030, .008, .16], [s * (.24 + i * .080), FLOOR + .006, z], { r: 0 }); }
  kit.paint('#5b5f61', 'steel'); for (const s of [1, -1]) for (const z of [.49, -.09]) for (const x of [.19, .40, .61]) kit.knob([s * x, FLOOR + .005, z], [0, 1, 0], [[.008, 0], [.007, .003], [0, .0035]], 10);
  kit.paint(WHITE, 'painted'); const T = [[-.165, FLOOR - .01], [-.135, .34], [-.105, .405], [.105, .405], [.135, .34], [.165, FLOOR - .01]]; kit.pulled(T, -1.0, .80, (u, v, x) => [u, v, x], .03, .5);
  kit.sheet([[.74, .60, .3, 0, -.3, -.60, -.74].map(x => [x, .90, .90]), [.74, .60, .3, 0, -.3, -.60, -.74].map(x => [x, .52, .84]), [.74, .60, .3, 0, -.3, -.60, -.74].map(x => [x, .30, .76]), [.74, .60, .3, 0, -.3, -.60, -.74].map(x => [x, .18, .66])], inside);
  kit.sheet([[.74, 0, -.74].map(x => [x, .92, -1.62]), [.74, 0, -.74].map(x => [x, .34, -1.60]), [.74, 0, -.74].map(x => [x, .33, -.95]), [.74, 0, -.74].map(x => [x, .19, -.80]), [.74, 0, -.74].map(x => [x, .19, .80])], inside);
  for (const s of [1, -1]) kit.sheet([-1.62, -1.55, -1.33, -1.05, -.94].map((z, i) => { const h = [.62, .70, .74, .69, .33][i]; return [[s * .72, h + .02, z], [s * .56, h, z], [s * .53, h - .05, z], [s * .53, .30, z]]; }), inside);
  // foot rest, pedals, wiring, extinguisher
  kit.paint('#9a9fa1', 'steel').block([.085, .20, .008], [.555, .40, .60], { turn: [.42, 0, 0], r: .003 }); for (let i = 0; i < 7; i++) kit.block([.062, .010, .006], [.555, .325 + i * .024, .566 + i * .0107], { turn: [.42, 0, 0], r: 0 });
  for (const [x, w, h] of [[.445, .055, .075], [.350, .062, .075], [.245, .050, .110]]) { kit.paint('#26282b', 'steel').tube([[x, .74, .72], [x, .56, .69], [x, .42, .655]], [.009, .009, .009], { seg: 8 }); kit.paint('#a2a7a9', 'steel').block([w, h, .009], [x, .405, .645], { turn: [.40, 0, 0], r: .0035 }); kit.paint('#1a1b1d', 'rubber'); for (let i = 0; i < 4; i++) for (const e of [-1, 1]) kit.block([.012, .007, .004], [x + e * w * .24, .405 + (i - 1.5) * h * .2, .6385 + (i - 1.5) * h * .078], { turn: [.40, 0, 0], r: 0 }); }
  kit.paint('#111214', 'rubber').pipe([[.62, .72, .74], [.48, .66, .72], [.30, .70, .71], [.15, .62, .70]], .011, { seg: 7 }); kit.pipe([[-.16, .62, .66], [-.34, .72, .70], [-.58, .66, .69], [-.68, .50, .60]], .012, { seg: 7 }); kit.paint('#a51f1a', 'plastic').pipe([[-.15, .60, .67], [-.36, .69, .69], [-.60, .62, .68]], .005, { seg: 6 });
  kit.paint('#b9130f', 'gloss').knob([-.235, .285, .04], [-.10, .06, 1], [[0, -.002], [.040, 0], [.058, .016], [.062, .035], [.062, .275], [.055, .305], [.034, .328], [.018, .335], [.018, .350], [0, .350]], 26); kit.paint('#24262a', 'plastic').block([.030, .034, .052], [-.270, .310, .405], { r: .006, seg: 2 }); kit.paint('#c01a12', 'gloss').tube([[-.268, .334, .39], [-.262, .352, .34], [-.255, .356, .29]], [[.011, .004], [.011, .004], [.010, .004]], { wide: [1, 0, 0], seg: 8 }); kit.paint('#a9aeb0', 'steel'); for (const z of [.10, .27]) { const a = [-.235 - .1 * (z - .04), .285 + .06 * (z - .04), z]; kit.tube([[a[0], a[1], a[2] - .008], [a[0], a[1], a[2] + .008]], [.0645, .0645], { seg: 26, ends: false }); kit.block([.15, .006, .022], [a[0], FLOOR + .010, z], { r: .002 }); } kit.paint('#e9e7de', 'matt').tube([[-.248, .2935, .155], [-.2525, .2965, .235]], [.0628, .0628], { seg: 26, ends: false });
  kit.paint('#d8a21c', 'gloss').knob([-.2725, .311, .432], [0, 0, 1], [[.012, 0], [.012, .006], [0, .007]], 12);
}

export function buildRallyInterior(ud, paint, model, file) {
  const fixed = new THREE.Group(), soft = new THREE.Group(), column = new THREE.Group(), controls = new THREE.Group(), kit = new Kit();
  const m = palette({ suit: '#3d444d', dark: '#24262a', boot: '#191b1e', belt: '#8c1a16', black: '#0e1013', metal: '#aeb5bb' });
  shell(kit, file.frames); const lining = liningOf(file, [[WHITE, 'painted'], [WHITE, 'painted'], [WHITE, 'painted']]);
  const dash = partOf(file, 'dash', { surface: 'felt', shiny: [.50, .85] }), seats = pair(partOf(file, 'seat', { surface: 'cloth' }), [1, -1].map(s => new THREE.Matrix4().makeTranslation(s * EYE[0], .275, -.52)));
  kit.paint('#3a3d40', 'steel'); for (const s of [1, -1]) for (const e of [1, -1]) kit.block([.035, .070, .42], [s * EYE[0] + e * .20, .242, -.25], { r: .004 });
  seatedBody(fixed, { suit: m.suit, dark: m.dark, boot: m.boot, belt: m.belt }, { x: EYE[0], hip: [.095, .535, -.30], knee: [.140, .655, .125], ankle: [.090, .325, .485], toe: [.080, .375, .600], chest: [.945, -.300], width: .175 });
  upperArms(fixed, m.suit, EYE[0], [.235, .770, -.100], [.185, .950, -.300]);

  column.position.set(...WHEEL.at); column.rotation.x = WHEEL.tilt; column.add(controls);
  const wheel = partOf(file, 'wheel', { surface: 'suede' }), hub = new Kit(); hub.paint('#0f1012', 'plastic').knob([0, 0, .004], [0, 0, -1], [[0, 0], [.0105, 0], [.0115, .002], [.0115, .010], [.009, .0125], [0, .0125]].reverse(), 20); hub.paint('#17181b', 'plastic').knob([0, 0, .004], [0, 0, 1], [[.040, 0], [.036, .020], [.024, .030], [.024, .14], [0, .14]], 24);
  const hands = createHands({ rim: rimOf(WHEEL), elbows: [[.235, -.25, -.36], [-.235, -.25, -.36]], thick: WHEEL.tube, colors: { glove: '#33363b', pad: '#7a1512', sleeve: '#3d444d', cuff: '#4b535d' } });

  // the display: dark figures on a lit grey-green ground. Engine speed as a rising row of bars, speed large, the gear beside it
  const d = new Display({ weight: .145 }), ink = C('#11160f'), pale = C('#a7b19f'), faint = C('#98a290'), W = .0605, H = .0335, revs = [], lit = 22;
  d.poly([[-W, -H], [W, -H], [W, H - .004], [W * .9, H], [-W * .9, H], [-W, H - .004]], pale, .001);
  for (let i = 0; i < lit; i++) { const x = W * .92 - i * .00535, t = i / (lit - 1), y = .0125 + .0060 * Math.sin(t * 1.5), h = .0075 + .0055 * t; revs.push({ h: d.poly([[x, y], [x - .0040, y], [x - .0040, y + h], [x, y + h]], faint), on: ink, off: faint, lit: false }); }
  const speed = [0, 1, 2].map(i => d.digit(.0420 - i * .0225, -.0225, .0300, ink, faint)), gear = d.digit(-.0400, -.0225, .0300, ink, pale), words = unitWords(.0540, -.0315, .0058, ink, -.0002, .0035);
  d.poly([[-.0265, -.0290], [-.0275, -.0290], [-.0275, .0095], [-.0265, .0095]], ink); d.word('GEAR', -.0325, -.0315, .0050, ink);
  const lamp = d.poly([[-.0575, -.0310], [-.0515, -.0310], [-.0515, -.0275], [-.0575, -.0275]], faint);
  const view = seatView({ ud, model, eye: EYE, pitch: .10, head: HEAD, fov: 60, fixed, soft, column, controls, hands, lock: 1.72, d, panel: PANEL, speed, gear, words, revs, rim: WHEEL, lamp,
    glow: .45, lining, roofColour: '#6f7371', ready: [dash, seats, kit.mesh()], turning: [wheel, hub.mesh('inside-hub')],
    mirrorAt: [0, 1.2, -.9], mirrors: [{ corners: framedMirror(fixed, m.black, EYE, [0, 1.212, .205], .200, .056, [0, 1.285, .200], m.black), at: 0, half: 15, v: [.16, .86] }, { corners: mirrorOf(ud, 1), at: -25, half: 10 }, { corners: mirrorOf(ud, -1), at: 25, half: 10 }],
    skin: (x, y, z) => Math.abs(x) > .60 || y > 1.15 || z > .62 });
  return view;
}
buildRallyInterior.file = 'rally';
