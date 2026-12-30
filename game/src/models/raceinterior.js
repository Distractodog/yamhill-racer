// The Halcyon LM from the driver's seat (carinside.js): carbon dash with its control box and cables, the wheel with its screen
// and the seat from the car's file; round them a bare carbon tub, padding beside your head, a heavy frame round the
// windscreen, the screen for the view behind, cables and pedals. In the car's own space: metres, +x its left, +z forward, the road at y = 0.
import * as THREE from 'three';
import { Display } from './dashdisplay.js';
import { createHands } from './hands.js';
import { seatedBody } from './cabinkit.js';
import { C, framedMirror, palette, rimOf, seatView, unitWords, upperArms } from './carcabin.js';
import { Kit, liningOf, partOf, thinned } from './carinside.js';

const EYE = [0, .842, .095], HEAD = { yaw: 2.2, up: .8, down: .96, lean: .05, forward: .05 };
const WHEEL = { at: [0, .620, .480], tilt: .40, a: .126, b: .070, n: 4, tube: .0170 };
const CARBON = '#1d1f22', DARK = '#141518', SUEDE = '#17181a', BOLT = '#a9adb0', FLOOR = .115;

function shell(kit, frames) {
  const inside = [0, .55, .2], out = l => thinned(l, .30, .30);
  // frames of the windows: a broad carbon lip with a rubber seal and a ring of bolts
  const frame = (line, push, r) => { const P = out(line).map((p, i) => p.map((v, k) => v + push(p)[k])); kit.paint(CARBON, 'carbon').tube([...P, P[0], P[1]], Array(P.length + 2).fill(r), { seg: 8, ends: false }); return P; };
  const F = frame(frames.front, ([x, y]) => [x * .02, (y - .78) * .06 , -.022], .019); kit.paint('#0a0b0c', 'rubber'); { const P = out(frames.front).map(([x, y, z]) => [x * .985, y + (.78 - y) * .03, z - .008]); kit.tube([...P, P[0], P[1]], Array(P.length + 2).fill(.0085), { seg: 6, ends: false }); }
  kit.paint(BOLT, 'steel'); for (let i = 0; i < F.length; i++) { const a = F[i], b = F[(i + 1) % F.length], n = Math.max(1, Math.round(Math.hypot(...a.map((v, k) => v - b[k])) / .11)); for (let j = 0; j < n; j++) { const p = a.map((v, k) => v + (b[k] - v) * (j + .5) / n), d = [-p[0] * .5, (.78 - p[1]) * .8, -1], l = Math.hypot(...d); kit.knob(p.map((v, k) => v + d[k] / l * .0165), d, [[.0062, 0], [.0055, .0030], [.003, .0036], [0, .0030]], 7); } }
  for (const s of [1, -1]) {
    const P = (x, y, z) => [s * x, y, z], L = frames.side[0].map(([x, y, z]) => [x * s, y, z]);
    frame(L, ([x]) => [-Math.sign(x) * .020, 0, 0], .014); kit.paint('#0a0b0c', 'rubber'); { const Q = out(L).map(([x, y, z]) => [x - s * .012, y, z]); kit.tube([...Q, Q[0], Q[1]], Array(Q.length + 2).fill(.007), { seg: 6, ends: false }); }
    // the tub's side: sill under the window, wall, step at the floor; seams and bolts
    const col = (z, w) => [P(w + .035, .672, z), P(w + .012, .664, z), P(w, .640, z), P(w - .012, .50, z), P(w - .024, .40, z), P(w - .050, .375, z), P(w - .060, .20, z), P(w - .085, FLOOR, z)], zs = [[-.48, .450], [-.25, .458], [0, .462], [.25, .462], [.45, .452], [.62, .425], [.80, .350], [1.02, .290], [1.20, .235]], rows = zs.map(([z, w]) => col(z, w));
    kit.paint(CARBON, 'carbon').sheet(rows[0].map((_, i) => rows.map(r => r[i])), inside);
    kit.paint(BOLT, 'steel'); for (const [y, z, x] of [[.60, -.20, .456], [.60, -.02, .458], [.60, .16, .458], [.60, .34, .456], [.44, -.20, .444], [.44, .20, .446], [.30, -.10, .408], [.30, .30, .408]]) kit.knob(P(x - .0005, y, z), [-s, 0, 0], [[.0068, 0], [.0060, .0032], [.003, .0040], [0, .0034]], 8);
    kit.paint(DARK, 'carbon').tube([P(.446, .545, -.42), P(.452, .545, -.10), P(.450, .540, .30), P(.430, .530, .60)], [[.004, .032], [.004, .032], [.004, .032], [.004, .026]], { wide: [1, 0, 0], seg: 8 });
    // padding beside your head on its carbon arm, seam round it
    kit.paint(SUEDE, 'suede').block([.075, .150, .270], P(.345, .705, -.125), { turn: [0, s * -.10, 0], r: .024, seg: 3, puff: .004 }); kit.paint(CARBON, 'carbon').block([.050, .060, .22], P(.400, .660, -.14), { r: .010, seg: 2 }); kit.sewn([.10, .05, 0, -.05, -.10].map(t => P(.3065 - .10 * t, .705, -.125 + t)), [-s, 0, 0], '#4b4e52', .016);
    // cables in their sleeve, held by clips, with a red plug
    kit.paint('#101113', 'cloth').pipe([P(.415, .585, .60), P(.440, .595, .44), P(.446, .560, .26), P(.436, .470, .08), P(.420, .420, -.12)], .0085, { seg: 8 }); kit.pipe([P(.408, .570, .60), P(.436, .575, .44), P(.444, .540, .26), P(.432, .455, .08), P(.412, .405, -.12)], .0065, { seg: 7 }); kit.paint('#b3231c', 'gloss').tube([P(.4455, .554, .235), P(.4425, .532, .18)], [.0115, .0115], { seg: 12 }); kit.paint('#2b2d31', 'plastic'); for (const [y, z, x] of [[.586, .41, .439], [.505, .14, .440]]) kit.block([.010, .036, .012], P(x + .004, y, z), { r: .002 });
  }
  // plate from the dash to the windscreen, with its raised middle; floor, nose wall, wall behind you
  const w = [.40, .24, .12, .10, 0, -.10, -.12, -.24, -.40], plate = (z, y, k, h) => w.map(x => [x * k, y + (Math.abs(x) < .11 ? h : 0), z - Math.abs(x * k) ** 2 * 1.1]);
  kit.paint('#2a2c2f', 'carbon').sheet([plate(1.075, .628, .95, .004), plate(.95, .624, 1.0, .010), plate(.80, .622, 1.06, .012), plate(.70, .618, 1.07, .010)], [0, 1.4, .2]); kit.paint(BOLT, 'steel'); for (const x of [-.34, -.22, -.07, .07, .22, .34]) kit.knob([x, .634 - (Math.abs(x) > .1 ? .009 : 0), .965 - x * x * 1.0], [0, 1, 0], [[.0065, 0], [.0055, .0030], [0, .0038]], 8);
  kit.paint('#121316', 'plastic'); for (const x of [-.195, .275]) { kit.block([.085, .026, .050], [x, .628, .665], { turn: [.05, 0, 0], r: .007, seg: 2 }); }
  const row = (y, z, h = .47) => [h, h * .5, 0, -h * .5, -h].map(x => [x, y, z]);
  kit.paint(CARBON, 'carbon').sheet([row(.66, 1.20), row(.40, 1.18), row(.22, 1.10), row(FLOOR, .98), row(FLOOR, .4), row(FLOOR, -.45)], inside); kit.sheet([row(FLOOR, -.44), row(.55, -.45), row(.70, -.455), row(.84, -.460, .41), row(.95, -.465, .32), row(1.02, -.47, .20)], inside);
  kit.paint(SUEDE, 'suede').block([.30, .15, .05], [0, .835, -.415], { turn: [-.12, 0, 0], r: .018, seg: 3 });
  // heel plate, two pedals in their frame, drink tube
  kit.paint('#7e8386', 'steel').block([.26, .008, .20], [0, FLOOR + .008, .88], { r: .003, cut: .15 }); for (let i = 0; i < 6; i++) kit.block([.22, .005, .008], [0, FLOOR + .014, .81 + i * .028], { r: 0 }); kit.paint('#8d9295', 'alloy'); for (const x of [-.105, .105, 0]) kit.block([.010, .20, .10], [x, .22, 1.09], { r: .003 });
  for (const s of [1, -1]) { kit.paint('#33363a', 'steel').tube([[s * .055, .14, 1.075], [s * .055, .30, 1.055]], [.009, .009], { seg: 8 }); kit.paint('#a4a9ac', 'steel').block([.074, .110, .010], [s * .055, .305, 1.045], { turn: [.20, 0, 0], r: .004 }); kit.paint('#17181a', 'rubber'); for (let i = 0; i < 4; i++) kit.block([.058, .008, .005], [s * .055, .272 + i * .022, 1.0335 + i * .0044], { turn: [.20, 0, 0], r: 0 }); }
  // steering column, wiper in front of the windscreen, bracket of the screen under the roof with its cable
  kit.paint('#16171a', 'carbon').tube([[0, .614, .525], [0, .578, .66]], [.024, .026], { seg: 16 }); kit.paint('#b48a35', 'steel').tube([[0, .6085, .538], [0, .6063, .543]], [.0265, .0265], { seg: 16, ends: false });
  kit.paint('#0c0d0e', 'rubber').tube([[0, .652, 1.085], [.004, .760, .955], [.008, .880, .750]], [[.007, .005], [.006, .004], [.003, .003]], { wide: [1, 0, 0], seg: 6 });
  kit.paint('#17181a', 'plastic').block([.120, .010, .050], [-.205, .9075, .545], { r: .003 }); kit.block([.012, .040, .030], [-.255, .890, .548], { r: .003 }); kit.block([.012, .040, .030], [-.155, .890, .548], { r: .003 }); kit.paint('#0e0f11', 'rubber').pipe([[-.285, .850, .560], [-.315, .870, .555], [-.325, .895, .520], [-.300, .930, .430]], .0045, { seg: 6 });
  // hatch in the roof with its seam and handle
  kit.paint(DARK, 'carbon').block([.24, .010, .22], [0, .985, .05], { r: .004 }); kit.paint('#a5251d', 'gloss').tube([[-.05, .968, -.01], [-.03, .955, -.01], [.03, .955, -.01], [.05, .968, -.01]], [.005, .005, .005, .005], { seg: 8 });
}

export function buildRaceInterior(ud, paint, model, file) {
  const fixed = new THREE.Group(), soft = new THREE.Group(), column = new THREE.Group(), controls = new THREE.Group(), kit = new Kit();
  const m = palette({ suit: '#c9ced4', dark: '#2a2c30', boot: '#1c1d20', belt: '#a82a20', black: '#0d0f12', metal: '#a4abb2', glove: '#e4e3dd', pad: '#b9302a' });
  shell(kit, file.frames); const lining = liningOf(file, [['#26282b', 'carbon'], ['#212326', 'carbon'], ['#1d1f22', 'carbon']]);
  const dash = partOf(file, 'dash', { surface: 'plastic', shiny: [.55, .5] }), seat = partOf(file, 'seat', { surface: 'suede' }); seat.geometry.translate(0, .125, -.405);
  seatedBody(fixed, { suit: m.suit, dark: m.dark, boot: m.boot, belt: m.belt }, { x: 0, hip: [.085, .285, -.03], knee: [.105, .455, .460], ankle: [.070, .215, .90], toe: [.060, .285, 1.005], chest: [.650, -.055], width: .165 });
  upperArms(fixed, m.suit, 0, [.200, .455, .150], [.165, .660, -.050]);
  column.position.set(...WHEEL.at); column.rotation.x = WHEEL.tilt; column.add(controls);
  const wheel = partOf(file, 'wheel', { surface: 'plastic', shiny: [.90, .3] }), hands = createHands({ rim: rimOf(WHEEL), rest: .02, grips: true, elbows: [[.200, -.215, -.265], [-.200, -.215, -.265]], thick: WHEEL.tube, colors: { glove: '#e4e3dd', pad: '#b9302a', sleeve: '#c9ced4', cuff: '#b9302a' } });

  // the screen on the wheel turns with it: shift lights along the top, speed left, a big gear, coloured fields beside them
  const d = new Display({ weight: .13 }), white = C('#f1f5fb'), off = C('#14191d'), green = C('#3dff7c'), red = C('#ff3b2c'), blue = C('#5a86ff'), amber = C('#ffc02e'), dull = C('#93a0ab'), night = C('#04070a'), lit = 15, revs = [], W = .0470, H = .0265;
  d.poly([[-W, -H], [W, -H], [W, H], [-W, H]], night, .001);
  for (let i = 0; i < lit; i++) { const x = W * .92 - i * .00618, on = i < 5 ? green : i < 10 ? red : blue; revs.push({ h: d.poly([[x - .0022, .0310], [x + .0022, .0310], [x + .0022, .0352], [x - .0022, .0352]], off, -.004), on, off, lit: false }); }
  const speed = [0, 1, 2, 3].map(i => d.digit(.0435 - i * .0150, -.0035, .0220, white, C('#0b1116'))), gear = d.digit(-.0215, -.0100, .0310, amber, C('#0b1116')), words = unitWords(.0435, -.0125, .0056, dull, -.0002, .003), lamp = d.poly([[-.0435, -.0225], [-.0335, -.0225], [-.0335, -.0190], [-.0435, -.0190]], off);
  for (const [x0, x1, y, c] of [[.0435, .0230, -.0220, '#2a6fb0'], [.0210, .0010, -.0220, '#c99a1c'], [-.0010, -.0310, -.0220, '#2f8f4a']]) d.poly([[x0, y], [x1, y], [x1, y + .0050], [x0, y + .0050]], C(c));
  const stair = Array.from({ length: 6 }, (_, i) => { const y = -.0140 + i * .0062; return d.poly([[-.0350, y], [-.0435, y], [-.0435, y + .0046], [-.0350, y + .0046]], C('#142028')); });
  let steps = -1;
  const small = s => ({ corners: framedMirror(fixed, m.black, EYE, [s * .338, .712, .580], .092, .050, [s * .350, .670, .590]), at: s * -20, half: 11, v: [.12, .90] });
  return seatView({ ud, model, eye: EYE, pitch: .060, head: HEAD, fov: 62, fixed, soft, column, controls, hands, lock: 1.2, d, panel: { parent: controls, at: [0, .026, -.0325] }, speed, gear, words, revs, rim: WHEEL, lamp, mirrorAt: [0, 1.0, -1.2],
    lining, roofColour: '#1f2123', ready: [dash, seat, kit.mesh()], turning: [wheel],
    mirrors: [{ corners: framedMirror(fixed, m.black, EYE, [-.205, .848, .555], .135, .062, [-.205, .895, .550], m.black), at: 0, half: 15, v: [.16, .86] }, small(1), small(-1)], still: 3, skin: (x, y, z) => Math.abs(x) > .40 || y > .92 || z > .9,
    extra(v, env, d) { let n = 0; for (const r of revs) if (r.lit) n++; n = Math.round(n / lit * 6); if (n !== steps) { steps = n; for (let i = 0; i < 6; i++) d.paint(stair[i], i < n ? green : off); } } });
}
buildRaceInterior.file = 'race';
