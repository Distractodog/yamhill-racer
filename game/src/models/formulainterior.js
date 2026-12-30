// The race car from the driver's seat: an open tub. The real nose, front wing, wheels and suspension are the outside
// model's own, ahead of you; built here are the raised, padded cockpit sides and the deck they join in, the halo, a small wheel full of buttons with the gear,
// speed and shift lights on it, two mirrors on stalks, your legs and arms. `cut` takes the outside's closed lid, helmet,
// halo and mirrors away while you sit in it.
import * as THREE from 'three';
import { mesh, box, rod } from './truckbikeparts.js';
import { Display } from './dashdisplay.js';
import { createHands } from './hands.js';
import { limb, linings, seatedBody, solid, strips, mirror } from './cabinkit.js';
import { C, disc, framedMirror, palette, rimOf, seatView, unitWords, upperArms } from './carcabin.js';

import { seatForm } from './vehiclelook.js';

function slab(g, mat, pts, x0, x1) {
  const shape = new THREE.Shape(); pts.forEach(([z, y], i) => i ? shape.lineTo(-z, y) : shape.moveTo(-z, y));
  const e = new THREE.ExtrudeGeometry(shape, { depth: x1 - x0, bevelEnabled: false, steps: 1 }); e.rotateY(Math.PI / 2); e.translate(x0, 0, 0); return mesh(g, e, mat);
}
function rimMesh(parent, mat, shape, from = 0, to = 1, N = 32, M = 6) {
  const fine = seatForm('rim', rimOf(shape), shape.tube, from, to, mat); if (fine) return mesh(parent, fine, mat);
  const rim = rimOf(shape), p = [], at = (i, j) => { const a = i / N * 2 * Math.PI, b = j / M * 2 * Math.PI, r = rim(a) + Math.cos(b) * shape.tube; return [Math.cos(a) * r, Math.sin(a) * r, Math.sin(b) * shape.tube * 1.15]; };
  for (let i = Math.round(from * N); i < Math.round(to * N); i++) for (let j = 0; j < M; j++) { const A = at(i, j), B = at(i + 1, j), C = at(i + 1, j + 1), D = at(i, j + 1); p.push(...A, ...B, ...C, ...A, ...C, ...D); }
  return mesh(parent, solid(p), mat);
}

const EYE = [0, .590, -.07], HEAD = { yaw: 2.2, up: .8, down: .96, lean: .07, forward: .04 };
const WHEEL = { at: [0, .292, .385], tilt: .42, a: .132, b: .078, n: 4, tube: .0135 };
// the tub's flat top (formula.js TUB): z, half width of the flat, its height
const TOP = [[.55, .165, .22], [.47, .172, .226], [.34, .183, .236], [.15, .20, .25], [-.06, .20, .259], [-.20, .20, .266], [-.30, .20, .27]];
export const HOLE = [0, .120, .176, .206, .208, .202, .182];
// the raised cockpit sides, up to your shoulders beside you, drawn only from the inside: z, half width and height of the padded edge, foot of the outer skin on the tub's side
export const SIDES = [[.55, .222, .290, .262, .095], [.47, .236, .298, .268, .100], [.34, .250, .314, .272, .105], [.15, .262, .366, .278, .115], [-.06, .270, .445, .282, .125], [-.20, .272, .470, .284, .130], [-.30, .266, .470, .284, .130], [-.42, .235, .330, .270, .150]];
// the deck that joins them ahead of the wheel and runs down into the nose: z, half width, edge and middle height, foot of its flank
const DECK = [[.55, .240, .284, .302, .262, .095], [.70, .205, .254, .270, .250, .070], [.90, .165, .192, .203, .225, .030], [1.24, .110, .060, .064, .170, .010]];
export const lid = p => p.z > -.301 && p.z < .56 && Math.abs(p.x) < .175 && p.y > .205 && !(p.z < -.205 && p.y > .34) && !(p.z < -.21 && p.y < .24)
  || p.y > .275 && p.z > -.37 && p.z < .70 && Math.abs(p.x) > .165 && Math.abs(p.x) < .30 || p.z > .38 && p.z < .70 && Math.abs(p.x) < .04 && p.y > .205
  || Math.abs(p.x) > .27 && Math.abs(p.x) < .54 && p.y > .20 && p.z > .355 && p.z < .46
  || Math.abs(p.x) > .174 && Math.abs(p.x) < .262 && p.y > .195 && p.y < .275 && p.z > -.301 && p.z < .56;      // the tub's shoulder, inside the raised sides

export function buildFormulaInterior(ud, _, model) {
  const fixed = new THREE.Group(), soft = new THREE.Group(), column = new THREE.Group(), controls = new THREE.Group();
  const m = palette({ carbon: '#3a3d43', carbon2: '#565a61', tub: '#4a4e55', dark: '#26282d', black: '#0d0f12', pad: '#33373e', metal: '#a4abb2', suit: '#e3e6ea', boot: '#23262b', belt: '#c9342a', red: '#e0392c', yellow: '#f2c41a', green: '#3fae5a', blue: '#3b7fd0', white: '#eef0f2' });
  // the opening's rim in the car's own paint: the outside keeps it as vertex colours, so this follows its first vertex
  const skin = palette({ p: '#ffffff' }).p, rim = new THREE.Group(); skin.userData.cosmeticRole = 'seat-rim';
  const near = []; ud.lod.levels[0].object.traverse(o => { if (o.isMesh) near.push(o); }); const live = near[0].geometry.attributes.color;
  for (const s of [1, -1]) {
    const out = [s * 3, 1.5, 0], foot = i => { const j = Math.min(i, TOP.length - 1); return [Math.max(0, HOLE[j] - .010), TOP[j][2] - .030]; };
    linings(rim, skin, out, strips(SIDES.map(([z, w, y, fw, fy]) => [[s * fw, fy, z], [s * (w + .020), y - .016, z]])));
    linings(rim, skin, [0, 1.5, 0], strips(SIDES.map(([z, w, y], i) => { const [x, h] = foot(i); return [[s * (w - .016), y - .036, z], [s * x, h, z]]; })));
    linings(rim, skin, [0, 3, .8], strips(DECK.map(([z, w, y, mid]) => [[0, mid, z], [s * w, y, z]]))); linings(rim, skin, [s * 3, 1, .8], strips(DECK.map(([z, w, y, , fw, fy]) => [[s * w, y, z], [s * fw, fy, z]])));
    // the dark padding along the top, and across in front of you
    linings(fixed, m.pad, out, strips(SIDES.map(([z, w, y]) => [[s * (w + .020), y - .016, z], [s * (w + .012), y + .008, z]])));
    linings(fixed, m.pad, [0, 1.5, 0], strips(SIDES.map(([z, w, y]) => [[s * (w + .012), y + .008, z], [s * (w - .014), y + .008, z], [s * (w - .028), y - .010, z], [s * (w - .026), y - .034, z], [s * (w - .016), y - .040, z]])));
    linings(fixed, m.pad, [0, 1.5, -.2], [[[0, .312, .552], [s * .234, .298, .552], [s * .210, .272, .530], [0, .286, .530]], [[0, .286, .530], [s * .210, .272, .530], [s * .200, .200, .548], [0, .200, .548]], [[0, .312, .552], [s * .234, .298, .552], [s * .236, .280, .585], [0, .294, .585]]]);
  }
  linings(rim, skin, [0, 3, 0], [[[.05, .2715, -.30], [.20, .27, -.30], [.20, .265, -.40], [.05, .265, -.40]], [[-.05, .2715, -.30], [-.20, .27, -.30], [-.20, .265, -.40], [-.05, .265, -.40]]]);
  for (const c of [...rim.children]) fixed.add(c);
  // the tub's walls down to the floor
  const wall = s => TOP.map(([z, , y], i) => { const h = Math.max(0, HOLE[i] - .010), w = z > .4 ? .19 : .235; return [[s * h, y - .030, z], [s * w, .10, z], [s * (w - .04), -.12, z], [s * .15, -.295, z]]; });
  for (const s of [1, -1]) linings(fixed, m.tub, [0, .16, 0], strips(wall(s).slice(1)));
  // footwell: a dark tunnel to the pedals under the nose
  const tunnel = [.47, .85, 1.18].map((z, i) => { const w = [.19, .165, .135][i], t = [.196, .115, .045][i]; return [[-w * .8, -.295, z], [-w, -.05, z], [-w * .7, t, z], [w * .7, t, z], [w, -.05, z], [w * .8, -.295, z]]; });
  linings(fixed, m.dark, [0, -.06, 0], [...strips(tunnel), tunnel[2], [[-.12, .196, .47], [.12, .196, .47], [.133, .196, .47], [.133, .19, .47]]]);
  linings(fixed, m.dark, [0, .16, 0], [[[-.12, .244, .47], [.12, .244, .47], [.133, .196, .47], [-.133, .196, .47]], [[.12, .244, .47], [.19, .10, .47], [.19, -.05, .47], [.133, .196, .47]], [[-.12, .244, .47], [-.19, .10, .47], [-.19, -.05, .47], [-.133, .196, .47]]]);
  linings(fixed, m.dark, [0, 1, 0], [[[-.16, -.294, 1.18], [.16, -.294, 1.18], [.16, -.294, -.30], [-.16, -.294, -.30]]]);
  linings(fixed, m.carbon, [0, .2, 1], [[[-.186, .255, -.298], [.186, .255, -.298], [.235, .10, -.298], [.15, -.295, -.298], [-.15, -.295, -.298], [-.235, .10, -.298]]]);
  // headrest round the back of the helmet and a low screen lip ahead of the opening
  box(fixed, m.pad, .28, .13, .055, 0, .325, -.262, -.10); for (const s of [1, -1]) { box(fixed, m.pad, .050, .150, .17, s * .212, .365, -.205); }
  linings(fixed, m.carbon, [0, 1, -1], [[[-.13, .232, .49], [.13, .232, .49], [.085, .268, .56], [-.085, .268, .56]]]); linings(fixed, m.carbon, [0, 0, 2], [[[-.13, .232, .49], [.13, .232, .49], [.085, .268, .56], [-.085, .268, .56]]]);
  // halo: a thin blade in the middle, the hoop over and past you, its mounts behind
  const hoop = [[0, .772, .52], [.115, .780, .475], [.215, .782, .345], [.272, .772, .15], [.290, .735, -.06], [.285, .62, -.22], [.262, .27, -.345]];
  for (const s of [1, -1]) for (let i = 1; i < hoop.length; i++) { const f = ([x, y, z]) => [s * x, y, z]; limb(fixed, m.carbon, f(hoop[i - 1]), f(hoop[i]), .0225, .0225, 8); mesh(fixed, new THREE.IcosahedronGeometry(.0235, 1), m.carbon, ...f(hoop[i])); }
  slab(fixed, m.carbon, [[.70, .185], [.60, .20], [.535, .60], [.500, .770], [.535, .785], [.585, .62], [.665, .33], [.76, .185]], -.0060, .0060);
  box(fixed, m.yellow, .0125, .022, .003, 0, .742, .512, .2);
  // mirrors on stalks, clear of the front wheels
  const mirrors = [1, -1].map(s => { const M = [s * .485, .468, .60]; rod(fixed, m.carbon, [s * .245, .195, .53], [s * .44, .440, .625], .009, 5); rod(fixed, m.carbon, [s * .24, .205, .43], [s * .42, .445, .62], .007, 5);
    return { corners: framedMirror(fixed, m.black, EYE, M, .142, .048, null, skin), at: s * -17, half: 12, v: [.16, .86] }; });
  // you: legs into the nose, arms tucked in
  seatedBody(fixed, { suit: m.suit, dark: m.carbon2, boot: m.boot, belt: m.belt }, { x: 0, hip: [.085, -.13, -.16], knee: [.090, .080, .36], ankle: [.065, -.13, .82], toe: [.060, -.05, .94], chest: [.30, -.20], width: .165 });
  for (const s of [1, -1]) box(fixed, m.belt, .042, .012, .17, s * .070, .300, -.150, -.5);
  upperArms(fixed, m.suit, 0, [.112, .150, .075], [.118, .300, -.175]);
  rod(fixed, m.carbon, [0, WHEEL.at[1] - .008, WHEEL.at[2] + .02], [0, .185, .62], .020, 6); box(fixed, m.carbon, .26, .05, .12, 0, .195, .50);
  for (const s of [1, -1]) { box(fixed, m.metal, .030, .10, .012, s * .055, -.12, 1.0); }
  // side switches on the tub, a red kill switch
  for (const [i, k] of ['red', 'yellow', 'blue'].entries()) disc(fixed, m[k], .010, [.184, .215, .20 - i * .035], 0, 7, .012).rotation.y = Math.PI / 2;

  // the wheel: a flat carbon plate between two grips, buttons and dials round a small screen
  column.position.set(...WHEEL.at); column.rotation.x = WHEEL.tilt; column.add(controls);
  const plate = (mat, pts, z) => { const p = []; for (let i = 1; i < pts.length - 1; i++) p.push(...pts[0], z, ...pts[i + 1], z, ...pts[i], z); const g = solid(p); mesh(controls, g, mat); };
  const body = [[.108, .058], [.088, .078], [-.088, .078], [-.108, .058], [-.098, -.058], [-.066, -.082], [.066, -.082], [.098, -.058]]; plate(m.carbon2, body, -.004); plate(m.carbon, [...body].reverse(), .012);
  for (const s of [1, -1]) rimMesh(controls, m.dark, WHEEL, s > 0 ? -5 / 32 : 11 / 32, s > 0 ? 6 / 32 : 22 / 32); rimMesh(controls, m.dark, WHEEL, 22 / 32, 27 / 32);
  box(controls, m.black, .124, .080, .010, 0, .026, -.008);
  const knob = (k, x, y, r, z = -.010) => disc(controls, m[k], r, [x, y, z], 0, 8, .014);
  for (const [k, x, y] of [['red', .080, .056], ['green', .080, .032], ['yellow', .084, .008], ['blue', -.080, .056], ['yellow', -.080, .032], ['white', -.084, .008], ['white', .040, -.066], ['red', -.040, -.066]]) knob(k, x, y, .0085);
  for (const [k, x, y, r] of [['blue', .056, -.036, .0150], ['red', -.056, -.036, .0150], ['metal', 0, -.044, .0170]]) { knob('black', x, y, r * 1.2); knob(k, x, y, r, -.013); box(controls, m.white, .003, r, .004, x, y + r * .5, -.021); }
  for (const s of [1, -1]) box(controls, m.metal, .058, .030, .004, s * .070, .036, .034);                                              // shift paddles behind it
  const hands = createHands({ rim: rimOf(WHEEL), rest: .02, grips: true, elbows: [[.112, -.215, -.215], [-.112, -.215, -.215]], thick: WHEEL.tube, colors: { glove: '#f1f0ea', pad: '#e0392c', sleeve: '#e3e6ea', cuff: '#e0392c' } });

  // the screen on the wheel turns with it: shift lights, a big gear, speed
  const d = new Display(), white = C('#f1f5fb'), off = C('#12171b'), green = C('#3dff7c'), red = C('#ff3b2c'), blue = C('#5a86ff'), amber = C('#ffc02e'), dull = C('#8b98a5'), lit = 15, revs = [];
  for (let i = 0; i < lit; i++) { const x = .0545 - i * .0078, on = i < 5 ? green : i < 10 ? red : blue; revs.push({ h: d.poly([[x - .0028, .042], [x + .0028, .042], [x + .0028, .050], [x - .0028, .050]], off), on, off, lit: false }); }
  d.poly([[-.058, -.026], [.058, -.026], [.058, .037], [-.058, .037]], C('#0a1622'), .001);
  const gear = d.digit(-.0160, -.020, .050, amber, C('#101c26')), speed = [0, 1, 2, 3].map(i => d.digit(.0495 - i * .0137, .004, .019, white, C('#101c26'))), lamp = d.poly([[-.055, -.020], [-.041, -.020], [-.041, -.013], [-.055, -.013]], off);
  // engine speed as a stair of bars at the right
  const stair = Array.from({ length: 6 }, (_, i) => { const x = -.0375 - i * .0036; return d.poly([[x - .0013, .002], [x + .0013, .002], [x + .0013, .010 + i * .0040], [x - .0013, .010 + i * .0040]], C('#1a3140')); }), words = unitWords(.046, -.014, .0085, dull, 0, .003);
  const line = palette({ a: '#ff4a38' }); for (const s of [1, -1]) box(soft, line.a, .003, .003, .20, s * .170, .238, .08);
  let steps = -1;
  const view = seatView({ ud, model, eye: EYE, pitch: .135, head: HEAD, fov: 62, open: true, cut: lid, fixed, soft, column, controls, hands, lock: 1.2, d, panel: { parent: controls, at: [0, .026, -.0145] }, speed, gear, words, revs, rim: WHEEL, lamp, mirrorAt: [0, .62, -1.1], mirrors, still: 2,
    extra(v, env, d) {
      if (skin.color.r !== live.getX(0) || skin.color.g !== live.getY(0) || skin.color.b !== live.getZ(0)) skin.color.setRGB(live.getX(0), live.getY(0), live.getZ(0));
      let n = 0; for (const r of revs) if (r.lit) n++; n = Math.round(n / lit * 6); if (n !== steps) { steps = n; for (let i = 0; i < 6; i++) d.paint(stair[i], i < n ? green : off); }
    } });
  return view;
}
