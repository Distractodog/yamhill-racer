// The Halcyon from the driver's seat: one seat in the middle of a low closed canopy. A bare carbon tub, the small wheel
// full of buttons with the gear, speed and shift lights on it, your legs in the nose, a mirror picture at each side of the
// dash and one over the windscreen.
import * as THREE from 'three';
import { mesh, box, rod } from './truckbikeparts.js';
import { Display } from './dashdisplay.js';
import { createHands } from './hands.js';
import { limb, seatedBody, solid } from './cabinkit.js';
import { C, disc, framedMirror, palette, rimMesh, rimOf, seat, seatView, shell, slab, unitWords, upperArms } from './carcabin.js';

const EYE = [0, .425, -.02], HEAD = { yaw: 2.2, up: .8, down: .96, lean: .05, forward: .05 };
const WHEEL = { at: [0, .165, .43], tilt: .42, a: .132, b: .078, n: 4, tube: .0135 };
const ZS = { cowl: 1.00, top: .30, posts: [[-.12, -.20]], glassEnd: -.32, roofEnd: -.36, tail: -.44 }, X = .425, FLOOR = -.38;
// the canopy's cross sections: z, half width and height of the belt, the glass's top, the roof's edge, the roof's middle
const CANOPY = [[1.10, .30, .105, .29, .115, .16, .165, .185], [1.00, .37, .110, .355, .130, .22, .215, .235], [.70, .455, .115, .38, .290, .27, .365, .395], [.30, .480, .120, .365, .430, .25, .515, .555], [0, .480, .125, .365, .440, .25, .535, .580], [-.36, .450, .150, .350, .430, .24, .530, .575], [-.44, .440, .160, .340, .420, .24, .520, .565]];
function section(z) {
  let i = 1; while (i < CANOPY.length - 1 && z < CANOPY[i][0]) i++; const a = CANOPY[i - 1], b = CANOPY[i], t = Math.min(1, Math.max(0, (a[0] - z) / (a[0] - b[0]))), v = k => a[k] + (b[k] - a[k]) * t;
  return { xB: v(1), yB: v(2), xG: v(3), yG: v(4), xR: v(5), yR: v(6), yC: v(7) };
}

export function buildRaceInterior(ud, paint, model) {
  const fixed = new THREE.Group(), roof = new THREE.Group(), soft = new THREE.Group(), column = new THREE.Group(), controls = new THREE.Group();
  const m = palette({ carbon: '#3a3d43', carbon2: '#565a61', tub: '#4a4e55', dark: '#26282d', black: '#0d0f12', pad: '#33373e', metal: '#a4abb2', suit: '#e3e6ea', boot: '#23262b', belt: '#c9342a', red: '#e0392c', yellow: '#f2c41a', green: '#3fae5a', blue: '#3b7fd0', white: '#eef0f2' });
  const { pane } = shell(fixed, roof, { roof: m.tub, rail: m.carbon2, post: m.carbon, pad: m.pad, trunk: m.dark, floor: m.dark }, { at: section, eye: EYE, zs: ZS, X, floor: FLOOR, foot: 1.42, well: { z: -.30, x: .40, y: .02 }, dash: [.66, .085], bands: [[-.02, m.carbon2], [-.06, m.metal], [FLOOR, m.carbon]], post: .016 });
  // dash: a low carbon beam across the tub, a hood over the wheel's column, a switch panel on each side
  slab(fixed, m.pad, [[.67, .085], [.56, .098], [.535, .088], [.545, .045], [.67, .02]], -X, X);
  slab(fixed, m.carbon, [[.67, .02], [.560, .045], [.600, -.06], [.67, -.08]], -X, X);
  for (const s of [1, -1]) {
    box(fixed, m.carbon2, .13, .085, .014, s * .315, .020, .553, .3); for (const [i, k] of ['red', 'yellow', 'blue', 'white', 'green', 'metal'].entries()) disc(fixed, m[k], .0085, [s * (.270 + (i % 3) * .042), .038 - Math.floor(i / 3) * .036, .541], .3, 7, .014);
    // side pads at your shoulders, a tube along the tub's edge, a net, the door's pull
    box(fixed, m.pad, .07, .16, .30, s * .335, .27, -.24); limb(fixed, m.carbon2, [s * .395, .075, .52], [s * .400, .085, -.26], .018, .018, 7); box(fixed, m.red, .010, .018, .12, s * (X - .012), .030, .20); box(fixed, m.dark, .016, .13, .34, s * (X - .012), -.20, .16);
    box(fixed, m.belt, .042, .012, .17, s * .070, .135, -.125, -.5);
  }
  disc(fixed, m.red, .016, [-.200, .040, .545], .3, 8, .022);                                                        // master switch
  box(roof, m.pad, .20, .012, .10, 0, .535, -.02); box(roof, m.carbon, .012, .010, .52, 0, .548, .02);                   // roof hatch and its rib
  box(roof, m.tub, .92, .56, .02, 0, .32, -.395);                                                                       // no window behind you
  // seat: a deep shell in the middle, and the wall behind it
  seat(fixed, { cloth: m.dark, insert: m.pad, dark: m.carbon }, [0, -.255, -.26], { w: .46, tall: .52, lean: .42, wings: .10, head: false, base: .06 }); box(fixed, m.pad, .26, .13, .06, 0, .30, -.345, -.10);
  // you: legs into the nose, arms tucked in
  seatedBody(fixed, { suit: m.suit, dark: m.carbon2, boot: m.boot, belt: m.belt }, { x: 0, hip: [.085, -.215, -.10], knee: [.105, -.005, .42], ankle: [.075, -.215, .90], toe: [.070, -.135, 1.02], chest: [.155, -.15], width: .165 });
  upperArms(fixed, m.suit, 0, [.150, .010, .100], [.150, .155, -.125]);
  rod(fixed, m.carbon, [0, WHEEL.at[1] - .008, WHEEL.at[2] + .02], [0, .055, .62], .020, 6); for (const s of [1, -1]) box(fixed, m.metal, .055, .10, .012, s * .075, -.205, 1.10);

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
  const hands = createHands({ rim: rimOf(WHEEL), rest: .02, grips: true, elbows: [[.150, -.215, -.265], [-.150, -.215, -.265]], thick: WHEEL.tube, colors: { glove: '#f1f0ea', pad: '#e0392c', sleeve: '#e3e6ea', cuff: '#e0392c' } });

  // the screen on the wheel turns with it: shift lights, a big gear, speed
  const d = new Display(), white = C('#f1f5fb'), off = C('#12171b'), green = C('#3dff7c'), red = C('#ff3b2c'), blue = C('#5a86ff'), amber = C('#ffc02e'), dull = C('#8b98a5'), lit = 15, revs = [];
  for (let i = 0; i < lit; i++) { const x = .0545 - i * .0078, on = i < 5 ? green : i < 10 ? red : blue; revs.push({ h: d.poly([[x - .0028, .042], [x + .0028, .042], [x + .0028, .050], [x - .0028, .050]], off), on, off, lit: false }); }
  d.poly([[-.058, -.026], [.058, -.026], [.058, .037], [-.058, .037]], C('#0a1622'), .001);
  const gear = d.digit(-.0160, -.020, .050, amber, C('#101c26')), speed = [0, 1, 2, 3].map(i => d.digit(.0495 - i * .0137, .004, .019, white, C('#101c26'))), lamp = d.poly([[-.055, -.020], [-.041, -.020], [-.041, -.013], [-.055, -.013]], off);
  // engine speed as a stair of bars at the right
  const stair = Array.from({ length: 6 }, (_, i) => { const x = -.0375 - i * .0036; return d.poly([[x - .0013, .002], [x + .0013, .002], [x + .0013, .010 + i * .0040], [x - .0013, .010 + i * .0040]], C('#1a3140')); }), words = unitWords(.046, -.014, .0085, dull, 0, .003);
  const line = palette({ a: '#ff4a38' }); for (const s of [1, -1]) box(soft, line.a, .003, .003, .34, s * .386, .086, .10);
  let steps = -1;
  // mirrors: a picture at each end of the dash, one under the roof
  const small = s => ({ corners: framedMirror(fixed, m.black, EYE, [s * .300, .140, .560], .120, .062, [s * .300, .085, .575]), at: s * -20, half: 11, v: [.12, .90] });
  return seatView({ ud, model, eye: EYE, pitch: .055, head: HEAD, fov: 62, pane, fixed, roof, roofColour: m.tub.color, soft, column, controls, hands, lock: 1.2, d, panel: { parent: controls, at: [0, .026, -.0145] }, speed, gear, words, revs, rim: WHEEL, lamp, mirrorAt: [0, .62, -1.1],
    mirrors: [{ corners: framedMirror(fixed, m.black, EYE, [0, .452, .335], .150, .036, [0, .52, .33]), at: 0, half: 15, v: [.16, .86] }, small(1), small(-1)], still: 3, skin: (x, y, z) => Math.abs(x) > .39 || z > .9,
    extra(v, env, d) { let n = 0; for (const r of revs) if (r.lit) n++; n = Math.round(n / lit * 6); if (n !== steps) { steps = n; for (let i = 0; i < 6; i++) d.paint(stair[i], i < n ? green : off); } } });
}
