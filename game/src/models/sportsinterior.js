// The Comet S from the driver's seat (carinside.js): low suede and carbon dash with its screen, open metal gear linkage, suede
// wheel and shell seats from the car's file; round them a bare aluminium tub, carbon door cards and a wall behind the seats.
// In the car's own space: metres, +x its left, +z forward, the road at y = 0.
import * as THREE from 'three';
import { Display } from './dashdisplay.js';
import { createHands } from './hands.js';
import { seatedBody } from './cabinkit.js';
import { C, framedMirror, mirrorOf, palette, rimOf, seatView, unitWords, upperArms } from './carcabin.js';
import { Kit, beltOf, liningOf, pair, partOf, pedal, seals, sill } from './carinside.js';

const EYE = [.315, .930, -.14], HEAD = { yaw: 2.3, up: .8, down: .96, lean: .08, forward: .06 };
const WHEEL = { at: [.315, .700, .175], tilt: .36, a: .160, b: .149, n: 2.3, tube: .0165 }, PANEL = { at: [.315, .7495, .3435], tilt: 0 };
const X = .655, FLOOR = .165, ALU = '#8d9295', SUEDE = '#1f2023', CARBON = '#17181b';

function shell(kit, frames) {
  const belt = beltOf(frames), zs = [.56, .44, .30, .15, 0, -.15, -.30], inside = [0, .7, 0];
  seals(kit, frames, { colour: '#0b0c0e', r: .009, back: .017, only: ['front'] });
  for (const s of [1, -1]) {
    const P = (x, y, z) => [s * x, y, z];
    // the door: carbon card with a suede oval let in, seams, screws, pull strap in a metal eye, small switch pad
    kit.paint(CARBON, 'carbon'); sill(kit, belt, s, zs, X, { drop: .05, back: .012, shape: [[0, 0], [.3, .004], [.8, .002], [1, -.012]] });
    kit.board([[.62, .735], [.40, .722], [0, .728], [-.36, .775], [-.36, .36], [.62, .36]], s * X, s * (X + .014), .004); kit.board([[-.34, .82], [-.62, .82], [-.62, .16], [-.34, .16]], s * (X - .006), s * (X + .014), .004); kit.board([[.92, .76], [.52, .74], [.52, .16], [.92, .16]], s * (X - .004), s * (X + .014), .004);
    const oval = (z, y, a, b, n = 20) => Array.from({ length: n }, (_, i) => { const t = i / n * 2 * Math.PI, c = Math.cos(t), q = Math.sin(t); return [z + Math.sign(c) * Math.abs(c) ** .72 * a, y + Math.sign(q) * Math.abs(q) ** .72 * b + .05 * c * c * c * -1]; });
    kit.paint(SUEDE, 'suede').board(oval(.10, .565, .335, .105), s * (X - .010), s * X, .009); kit.paint('#0e0f11', 'rubber').tube([...oval(.10, .565, .339, .109), ...oval(.10, .565, .339, .109).slice(0, 2)].map(([z, y]) => P(X - .001, y, z)), Array(22).fill(.004), { seg: 6, ends: false });
    kit.sewn(oval(.10, .565, .322, .092, 26).map(([z, y]) => P(X - .0115, y, z)), [-s, 0, 0], '#5d6166', .014);
    kit.paint('#b4b8bb', 'steel'); for (const [z, y] of [[.50, .690], [.34, .700], [.04, .702], [-.26, .715], [-.31, .52], [.52, .44], [-.24, .43]]) kit.knob(P(X, y, z), [-s, 0, 0], [[.0085, 0], [.0078, .0024], [.0045, .0032], [0, .0030]], 10);
    kit.paint('#a5aaad', 'alloy').tube([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13].map(i => { const a = i / 12 * 2 * Math.PI; return P(X - .014, .592 + Math.sin(a) * .036, .31 + Math.cos(a) * .020); }), Array(14).fill(.0042), { seg: 7, ends: false }); kit.paint('#08090a', 'rubber').knob(P(X - .010, .592, .31), [-s, 0, 0], [[.019, 0], [.019, .001], [0, .001]], 16);
    kit.paint('#121316', 'cloth').tube([P(X - .012, .600, .31), P(X - .040, .572, .278), P(X - .046, .530, .240), P(X - .030, .492, .212), P(X - .010, .480, .200)], Array(5).fill([.014, .002]), { wide: [0, .5, 1], seg: 8 });
    // the tub's side: a broad bare box to step over, riveted; carbon end to the front
    kit.paint(ALU, 'steel').board([[.55, .405], [-.60, .405], [-.60, .14], [.55, .14]], s * .505, s * (X + .01), .010); kit.paint('#7c8184', 'steel').board([[.92, .44], [.50, .40], [.50, .14], [.92, .14]], s * .50, s * (X + .01), .006);
    kit.paint('#b9bdc0', 'steel'); for (let i = 0; i < 9; i++) { const z = .50 - i * .13; kit.knob(P(.504, .365, z), [-s, 0, 0], [[.0065, 0], [.0052, .0022], [0, .0032]], 8); if (i % 2) kit.knob(P(.63, .4045, z), [0, 1, 0], [[.0065, 0], [.0052, .0022], [0, .0032]], 8); }
    kit.paint('#6d7275', 'steel').block([.004, .010, 1.1], P(.503, .275, -.02), { r: .001 });
  }
  // floor: metal plates, ribbed step in front of the seats, black mats with their buttons; front wall with its brace
  const line = (y, z, w = .66) => [w, .3, 0, -.3, -w].map(x => [x, y, z]);
  kit.paint('#7f8487', 'steel').sheet([line(.74, .86), line(.46, .84), line(.30, .78), line(FLOOR, .62), line(FLOOR, 0), line(FLOOR, -.62)], inside);
  for (const s of [1, -1]) {
    const x = s * .315; kit.paint('#8f9497', 'alloy'); for (let i = 0; i < 8; i++) kit.block([.36, .007, .0145], [x, FLOOR + .0075, .195 - i * .0195], { r: .0025 });
    kit.paint('#151619', 'carpet').block([.35, .012, .36], [x, FLOOR + .008, .405], { r: .005 }); kit.block([.35, .012, .24], [x, FLOOR + .078, .660], { turn: [-.68, 0, 0], r: .005 }); kit.paint('#0a0b0c', 'rubber'); for (const e of [-.13, .13]) kit.knob([x + e, FLOOR + .014, .26], [0, 1, 0], [[.017, 0], [.016, .003], [.010, .0042], [0, .0036]], 14);
  }
  // middle beam under the gear linkage
  kit.paint(ALU, 'steel').pulled([[-.085, FLOOR - .01], [-.085, .150], [.085, .150], [.085, FLOOR - .01]].map(([x, y], i) => [x, i % 3 ? .172 : y]), -.60, .62, (u, v, x) => [u, v, x], .004, .4);
  for (const s of [1, -1]) { kit.paint('#85898c', 'steel').tube([[s * .100, .47, .62], [s * .098, .20, .40]], [.016, .016], { seg: 12, ends: false }); }
  kit.paint(CARBON, 'carbon').block([.150, .115, .34], [0, .215, -.36], { r: .012, seg: 2 }); kit.paint(SUEDE, 'suede').block([.135, .020, .26], [0, .280, -.37], { r: .009, seg: 2 });
  // hand brake
  kit.paint('#a9adb0', 'alloy').tube([[-.105, .245, -.12], [-.105, .285, .0], [-.105, .305, .05]], [.010, .010, .010], { seg: 10 }); kit.paint('#101113', 'suede').tube([[-.105, .290, .02], [-.105, .330, .115]], [.0145, .0135], { seg: 12 });
  // the wall behind the seats with a small dark window, seat belts' holes
  const W = [[.66, FLOOR - .02], [.655, .70], [.650, .80], [.585, .90], [.515, 1.0], [.32, 1.10], [.10, 1.125]], z = y => -.605 - (y > .8 ? (y - .8) * .12 : 0) * -1;
  kit.paint('#26272a', 'suede').sheet(W.map(([w, y]) => [w, w * .5, 0, -w * .5, -w].map(x => [x, y, z(y)])), [0, .8, .5]);
  kit.paint('#060708', 'gloss').block([.60, .125, .008], [0, .985, -.578], { r: .035, seg: 3 }); kit.paint('#101113', 'rubber').block([.625, .150, .008], [0, .985, -.581], { r: .035, seg: 3 }); kit.paint(CARBON, 'carbon').block([1.26, .060, .030], [0, .79, -.592], { r: .010, seg: 2 });
  // pedals: bare metal; foot rest
  for (const [x, w, h] of [[.420, .054, .060], [.320, .060, .060], [.210, .044, .115]]) pedal(kit, [x, .325, .655], [w, h], { pad: '#8f9598', trim: '#b8bcc0', arm: [.60, .72] }); kit.paint('#8f9497', 'steel').block([.050, .20, .008], [.478, .300, .665], { turn: [.42, 0, 0], r: .003 });
  // stalks behind the wheel; two folded visors, roof seam
  kit.paint('#121316', 'plastic'); for (const s of [1, -1]) kit.tube([[WHEEL.at[0] + s * .045, .700, .245], [WHEEL.at[0] + s * .115, .708, .238], [WHEEL.at[0] + s * .150, .712, .234]], [[.010, .006], [.011, .007], [.008, .006]], { wide: [0, 1, 0], seg: 10 });
  kit.paint('#121316', 'plastic').tube([[WHEEL.at[0], .695, .22], [WHEEL.at[0], .660, .42]], [.030, .034], { seg: 14 });
}

export function buildSportsInterior(ud, paint, model, file) {
  const fixed = new THREE.Group(), soft = new THREE.Group(), column = new THREE.Group(), controls = new THREE.Group(), kit = new Kit();
  const m = palette({ suit: '#46525f', dark: '#24272b', boot: '#1a1b1e', belt: '#8c2a1e', black: '#0e0f12', metal: '#b0b5b9' });
  shell(kit, file.frames); const lining = liningOf(file, [['#2b2c30', 'suede'], ['#222327', 'suede'], ['#1b1c1f', 'carbon']]);
  const dash = partOf(file, 'dash', { surface: 'suede', shiny: [.50, .80] }), seats = pair(partOf(file, 'seat', { surface: 'suede' }), [1, -1].map(s => new THREE.Matrix4().makeTranslation(s * EYE[0], .180, -.565)));
  seatedBody(fixed, { suit: m.suit, dark: m.dark, boot: m.boot, belt: m.belt }, { x: EYE[0], hip: [.090, .365, -.245], knee: [.125, .480, .165], ankle: [.080, .270, .545], toe: [.075, .325, .660], chest: [.725, -.300], width: .165 });
  upperArms(fixed, m.suit, EYE[0], [.225, .580, -.150], [.175, .745, -.300]);
  column.position.set(...WHEEL.at); column.rotation.x = WHEEL.tilt; column.add(controls);
  const wheel = partOf(file, 'wheel', { surface: 'suede', shiny: [.60, .5] }), hands = createHands({ rim: rimOf(WHEEL), elbows: [[.225, -.24, -.30], [-.225, -.24, -.30]], thick: WHEEL.tube, colors: { glove: '#33363b', pad: '#5b2018', sleeve: '#46525f', cuff: '#566473' } });

  // the screen: engine speed as a rising row of bars along the top, red at the end; speed large, the gear in its box beside it
  const d = new Display({ weight: .13 }), ink = C('#f2f6fa'), dull = C('#8b969f'), night = C('#04070b'), faint = C('#17202a'), red = C('#ff3b30'), blue = C('#86cdf2'), W = .0735, H = .0355, revs = [], lit = 26;
  d.poly([[-W, -H], [W, -H], [W, H], [-W, H]], night, .001);
  for (let i = 0; i < lit; i++) { const x = W * .93 - i * .00530, t = i / (lit - 1), y = .0135 + .0070 * Math.sin(t * 1.5), h = .0060 + .0070 * t, on = t > .82 ? red : ink; revs.push({ h: d.poly([[x, y], [x - .0038, y], [x - .0038, y + h], [x, y + h]], faint), on, off: faint, lit: false }); }
  d.poly([[W * .93, .0105], [-W * .93, .0105], [-W * .93, .0112], [W * .93, .0112]], dull);
  const speed = [0, 1, 2].map(i => d.digit(.0440 - i * .0245, -.0215, .0300, ink, C('#0b1118'))), gear = d.digit(-.0480, -.0205, .0270, blue, night), words = unitWords(.0580, -.0315, .0062, dull, -.0002, .0035);
  for (const [a, b] of [[[-.0320, -.0250], [-.0640, -.0250]], [[-.0320, .0085], [-.0640, .0085]]]) d.poly([[a[0], a[1]], [b[0], b[1]], [b[0], b[1] + .0009], [a[0], a[1] + .0009]], dull); for (const x of [-.0320, -.0640]) d.poly([[x, -.0250], [x - .0009, -.0250], [x - .0009, .0094], [x, .0094]], dull);
  d.word('GEAR', -.0405, -.0325, .0050, dull);
  const dark = C('#0d131a'), lamp = d.poly([[.004, -.0325], [-.004, -.0325], [-.004, -.0285], [.004, -.0285]], dark), arrow = s => d.poly([[s * .0700, -.0300], [s * .0630, -.0265], [s * .0630, -.0335]], dark);
  return seatView({ ud, model, eye: EYE, pitch: .075, head: HEAD, fov: 60, fixed, soft, column, controls, hands, lock: 1.72, d, panel: PANEL, speed, gear, words, revs, rim: WHEEL, lamp, arrows: { 1: arrow(1), [-1]: arrow(-1) },
    lining, roofColour: '#2a2b2f', ready: [dash, seats, kit.mesh()], turning: [wheel],
    mirrorAt: [0, .98, -.9], mirrors: [{ corners: framedMirror(fixed, m.black, EYE, [0, 1.015, .275], .190, .050, [0, 1.085, .330]), at: 0, half: 15, v: [.16, .86] }, { corners: mirrorOf(ud, 1), at: -25, half: 10 }, { corners: mirrorOf(ud, -1), at: 25, half: 10 }],
    skin: (x, y, z) => Math.abs(x) > .58 || y > 1.02 || z > .62 });
}
buildSportsInterior.file = 'sports';
