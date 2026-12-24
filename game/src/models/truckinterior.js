// The big truck from the driver's seat: you sit high, the wide hood runs out far below you. A square dash with bolted
// plates, one huge speedometer, a slope-and-lean meter, a radio, a big thin wheel, a tall bent lever, handles on the pillars
// and tall towing mirrors.
import * as THREE from 'three';
import { mesh, box, rod } from './truckbikeparts.js';
import { Display } from './dashdisplay.js';
import { createHands } from './hands.js';
import { limb, linings, seatedBody } from './cabinkit.js';
import { C, dialFace, disc, doorMirror, framedMirror, needleMesh, onPanel, palette, rimMesh, rimOf, seat, seatView, shell, slab, unitWords, upperArms } from './carcabin.js';

const EYE = [.48, 1.365, -.06], HEAD = { yaw: 2.3, up: .8, down: .96, lean: .14, forward: .07 };
const WHEEL = { at: [.48, 1.020, .385], tilt: .56, a: .196, b: .196, n: 2, tube: .0115 }, PANEL = { at: [.48, 1.035, .625], tilt: .34 };
const POD = [-.375, .000, -.030];                                          // the slope-and-lean meter's middle, on the dials' panel
const ZS = { cowl: .86, top: .36, posts: [[-.22, -.36]], glassEnd: -.84, roofEnd: -.90, tail: -1.04 }, X = .965, FLOOR = .045;
// the outside cab (truck.js body()): the raked screen, the straight roof, the upright back window
function section(z) {
  const front = z > ZS.top, t = Math.min(1, Math.max(0, front ? (ZS.cowl - z) / .5 : z < ZS.roofEnd ? (z + 1.04) / .14 : 1)), mix = (a, b) => a + (b - a) * t;
  return { xB: 1.018, yB: .848, xG: mix(front ? .985 : .995, .905), yG: mix(front ? .858 : .88, 1.575), xR: mix(front ? .925 : .93, .852), yR: mix(front ? .866 : .915, 1.655), yC: mix(front ? .870 : .918, 1.672) };
}
// taken away while you sit in it: the painted lid under the dark glass, the roof's underside, the pillars and mirrors made anew here
function cut(p, o) {
  const x = Math.abs(p.x); if (p.z < -1.12 || p.z > .92) return false;
  if (o.material.userData.cosmeticRole === 'body') return x < 1.06 && p.y > .842 && p.y < .858 || x < 1.09 && p.y > .858 && p.y < 1.625 || x < 1 && p.y > 1.56 && p.y < 1.63;
  return !o.material.userData.cosmeticRole && (x > 1.01 && p.y > .92 && p.y < 1.15 && p.z > .45 || x < 1 && p.y > .838 && p.y < .842);
}

export function buildTruckInterior(ud, paint, model) {
  const fixed = new THREE.Group(), roof = new THREE.Group(), soft = new THREE.Group(), column = new THREE.Group(), controls = new THREE.Group();
  const m = palette({ roof: '#cfd1cc', rail: '#a4a8a6', post: '#8d9396', pad: '#2f3337', face: '#a3aaad', lower: '#6d757a', door: '#7f878b', floor: '#34373a', trunk: '#50565b', cloth: '#59626b', insert: '#8794a0', dark: '#24272a', black: '#0f1113', metal: '#c2c7ca', bolt: '#51575b',
    suit: '#3f5878', boot: '#6b4527', belt: '#1f2124', red: '#cf3a2a', yellow: '#e2b32c', shirt: '#a5382e' });
  const { pane, inn } = shell(fixed, roof, m, { at: section, eye: EYE, zs: ZS, X, floor: FLOOR, foot: .75, well: { z: -.80, x: .955, y: .30 }, dash: [.80, .905], bands: [[.60, m.pad], [.26, m.door], [FLOOR, m.trunk]], post: .018 });
  for (const s of [1, -1]) linings(fixed, paint, [0, 9, 0], [[[s * 1.012, .851, .87], [s * 1.045, .851, .87], [s * 1.045, .851, -1.04], [s * 1.012, .851, -1.04]]]);      // the body's shoulder under the side windows
  // dash: a tall square front of bolted plates under a thick pad
  slab(fixed, m.pad, [[.82, .885], [.68, .965], [.555, .965], [.535, .955], [.535, .940], [.82, .86]], -X, X);
  slab(fixed, m.face, [[.82, .86], [.548, .952], [.548, .740], [.82, .70]], -X, X); slab(fixed, m.lower, [[.82, .74], [.565, .742], [.63, .50], [.82, .50]], -X, X);
  for (const [x0, x1] of [[.955, .740], [.215, -.215], [-.235, -.945]]) { const w = x0 - x1, x = (x0 + x1) / 2; box(fixed, m.lower, w, .165, .012, x, .845, .546); box(fixed, m.face, w - .016, .149, .012, x, .845, .543); for (const s of [1, -1]) for (const y of [.908]) disc(fixed, m.bolt, .0085, [x + s * (w / 2 - .020), y, .534], 0, 4, .008); }
  // passenger: a heavy grab bar over the glove box
  box(fixed, m.pad, .50, .085, .012, -.60, .815, .535); for (const x of [-.36, -.84]) box(fixed, m.metal, .036, .050, .060, x, .895, .515); rod(fixed, m.dark, [-.345, .895, .485], [-.855, .895, .485], .019, 7);
  for (const x of [.850, .150, -.150]) { box(fixed, m.black, .105, .070, .016, x, .895, .536); for (const y of [-.013, .013]) box(fixed, m.metal, .098, .006, .012, x, .895 + y, .528, .4); }
  // instrument box: a flat-topped steel box with side cheeks
  const [px, py, pz] = PANEL.at;
  slab(fixed, m.pad, [[pz + .10, py - .11], [pz + .075, py + .010], [pz + .040, py + .085], [pz - .055, py + .092], [pz - .055, py + .076], [pz + .034, py + .074], [pz + .03, py - .11]], px - .215, px + .215);
  for (const s of [1, -1]) slab(fixed, m.pad, [[pz + .09, py - .11], [pz + .070, py + .010], [pz + .037, py + .085], [pz - .052, py + .090], [pz - .052, py + .045], [pz - .015, py - .11]], px + s * .215 - .009, px + s * .215 + .009);
  box(fixed, m.black, .42, .170, .012, px, py, pz + .016, PANEL.tilt);
  // slope-and-lean meter in its own square box on the dash
  const at = (x, y, z) => onPanel(PANEL, POD[0] + x, POD[1] + y, POD[2] + z); box(fixed, m.pad, .272, .150, .070, ...at(0, 0, .042), PANEL.tilt); box(fixed, m.black, .256, .134, .012, ...at(0, 0, .0085), PANEL.tilt); for (const x of [-.129, .129]) for (const y of [.068]) disc(fixed, m.metal, .007, at(x, y, .004), PANEL.tilt, 5, .008);
  // radio, big knobs, covered switches, then the floor console with the tall lever
  box(fixed, m.black, .215, .058, .020, 0, .842, .538); for (const x of [-.088, .088]) disc(fixed, m.metal, .017, [x, .842, .520], 0, 8, .026); for (const x of [-.045, -.022, 0]) box(fixed, m.insert, .016, .012, .008, x, .826, .526);
  for (const [i, k] of ['red', 'yellow', 'yellow', 'red', 'yellow'].entries()) { const x = .115 - i * .0575; box(fixed, m.dark, .036, .040, .010, x, .782, .535); box(fixed, m[k], .020, .026, .022, x, .784, .524, .35); }
  slab(fixed, m.trunk, [[.70, .50], [.58, .46], [.50, .36], [-.44, .34], [-.44, FLOOR], [.70, FLOOR]], -.150, .150); mesh(fixed, new THREE.CylinderGeometry(.034, .080, .085, 8), m.black, .02, .395, .30);
  limb(fixed, m.metal, [.02, .40, .30], [.020, .70, .300], .012, .011, 7); limb(fixed, m.metal, [.020, .70, .300], [.036, 1.030, .455], .011, .010, 7); mesh(fixed, new THREE.IcosahedronGeometry(.038, 0), m.black, .037, 1.056, .466); disc(fixed, m.metal, .015, [.040, 1.073, .436], .75, 7, .004);
  limb(fixed, m.metal, [-.075, .36, .23], [-.075, .56, .27], .009, .009, 6); mesh(fixed, new THREE.IcosahedronGeometry(.024, 0), m.yellow, -.075, .57, .272);
  box(fixed, m.cloth, .28, .10, .42, 0, .395, -.28); for (const x of [-.05, .05]) disc(fixed, m.black, .040, [x, .362, .08], Math.PI / 2, 6);
  for (const s of [1, -1]) {
    // doors: armrest with a steel pull, window crank, speaker, pocket, a plate in your paint
    box(fixed, m.pad, .10, .060, .52, s * (X - .050), .575, .06); limb(fixed, m.metal, [s * (X - .045), .640, .46], [s * (X - .045), .640, .28], .012, .012, 6); for (const z of [.46, .28]) limb(fixed, m.metal, [s * (X - .045), .640, z], [s * X, .640, z], .011, .011, 5);
    box(fixed, paint, .010, .075, .98, s * (X - .003), .735, .10); for (const z of [.55, .10, -.34]) { const q = disc(fixed, m.bolt, .008, [s * (X - .009), .735, z], 0, 4, .006); q.rotation.set(0, Math.PI / 2, 0); }
    { const q = disc(fixed, m.dark, .095, [s * (X - .004), .36, .50], 0, 10); q.rotation.set(0, Math.PI / 2, 0); } box(fixed, m.pad, .035, .15, .50, s * (X - .018), .20, .06);
    // thick handles on the pillars
    const on = (z, up) => { const a = inn(z, 'G', s), b = inn(z, 'R', s); return [(a[0] + b[0]) / 2 - s * .050 * up, (a[1] + b[1]) / 2 - .046 * up, z]; }; limb(fixed, m.black, on(.70, 1), on(.50, 1), .0165, .0165, 7); for (const z of [.70, .50]) limb(fixed, m.metal, on(z, 1), on(z, 0), .016, .020, 6);
    box(roof, m.rail, .40, .014, .16, s * .45, 1.612, .22, .04); rod(fixed, m.dark, [s * .815, 1.545, -.04], [s * .815, 1.545, -.24], .014, 6); for (const z of [-.04, -.24]) box(fixed, m.metal, .024, .060, .022, s * .820, 1.565, z);
    box(fixed, m.belt, .050, .52, .006, s * .885, 1.22, -.345); seat(fixed, { cloth: m.cloth, insert: m.insert, dark: m.dark }, [s * .48, .500, -.46], { w: .54, tall: .66, base: .30 });
    // towing mirror: a tall housing on two arms
    box(fixed, m.pad, .236, .400, .060, s * 1.195, 1.125, .963); box(fixed, m.metal, .222, .386, .006, s * 1.195, 1.125, .932); for (const y of [.990, 1.235]) limb(fixed, m.pad, [s * 1.022, y > 1.1 ? .98 : .885, .875], [s * 1.10, y, .965], .014, .014, 5);
  }
  box(fixed, m.cloth, 1.66, .13, .20, 0, .46, -.87); box(fixed, m.cloth, 1.66, .50, .09, 0, .75, -.935);                                                                                                       // back bench
  box(roof, m.post, .46, .055, .20, 0, 1.612, .12); for (const x of [-.13, .13]) box(roof, m.roof, .09, .010, .10, x, 1.582, .12);
  // you
  seatedBody(fixed, { suit: m.suit, dark: m.dark, boot: m.boot, belt: m.belt }, { x: EYE[0], hip: [.105, .580, -.27], knee: [.155, .665, .235], ankle: [.115, .13, .50], toe: [.105, .10, .64], chest: [1.035, -.245], width: .190 });
  upperArms(fixed, m.shirt, EYE[0], [.262, .820, .040], [.200, 1.035, -.215]);
  rod(fixed, m.dark, [WHEEL.at[0], WHEEL.at[1] - .012, WHEEL.at[2] + .012], [px, .86, .60], .032, 6); for (const [x, w] of [[.37, .06], [.51, .10], [.62, .07]]) box(fixed, m.metal, w, .10, .014, x, .19, .70, -.5);
  for (const s of [1, -1]) rod(fixed, m.dark, [WHEEL.at[0] + s * .03, WHEEL.at[1] - .055, WHEEL.at[2] + .045], [WHEEL.at[0] + s * .165, WHEEL.at[1] - .02, WHEEL.at[2] + .075], .006, 5);

  // wheel: big and thin, three round steel spokes, a small horn button
  column.position.set(...WHEEL.at); column.rotation.x = WHEEL.tilt; column.add(controls); rimMesh(controls, m.black, WHEEL, 0, 1, 32, 5);
  for (const a of [0, Math.PI, -Math.PI / 2]) for (const e of [-1, 1]) { const c = Math.cos(a), n = Math.sin(a), r = WHEEL.a - .006, o = e * .010; rod(controls, m.metal, [c * .034 - n * o, n * .034 + c * o, .022], [c * r - n * o, n * r + c * o, .002], .0050, 5); }
  mesh(controls, new THREE.CylinderGeometry(.050, .056, .030, 10).rotateX(Math.PI / 2), m.dark, 0, 0, .012); mesh(controls, new THREE.CylinderGeometry(.030, .030, .010, 8).rotateX(Math.PI / 2), m.red, 0, 0, -.007);
  const hands = createHands({ rim: rimOf(WHEEL), rest: .36, elbows: [[.262, -.33, -.24], [-.262, -.33, -.24]], thick: WHEEL.tube, colors: { glove: '#d2a45c', pad: '#8a6231', sleeve: '#a5382e', cuff: '#2f3337' } });

  // dials: revs, the huge speedometer with the number in it, engine heat
  const d = new Display(), white = C('#f7f6ee'), off = C('#15181a'), amber = C('#ffb02e'), green = C('#54e08a'), dull = C('#a4adb2'), red = C('#ff4a34'), ring = C('#c2c7ca'), face = C('#0b0f13'), R = .074, r = .046, SX = .140;
  dialFace(d, 0, 0, R, { n: 5, sub: 5, ink: white, ring }); dialFace(d, SX, -.012, r, { n: 5, sub: 1, red: 4, ink: white, ring }); dialFace(d, -SX, -.012, r, { n: 4, sub: 1, red: 4, ink: white, ring, numbers: false });
  const speed = [0, 1, 2].map(i => d.digit(.0225 - i * .0165, -.052, .024, amber, face, -.004)), gear = d.digit(SX + .006, -.049, .020, amber, face, -.004), words = unitWords(.0125, -.0655, .0080, dull, -.004, .002);
  d.word('TEMP', -SX + .017, .010, .0085, dull, -.004); d.word('C', -SX + .030, -.041, .008, dull, -.004); d.word('H', -SX - .025, -.041, .008, red, -.004);
  const arrow = s => d.poly([[s * .098, .066], [s * .084, .074], [s * .084, .058]], off, -.003), lamp = d.poly([[-.150, .054], [-.128, .054], [-.128, .062], [-.150, .062]], off, -.003);
  // slope and lean: the truck from the side and from behind against a scale
  const S = POD, tilt = []; for (const [i, sx] of [.064, -.064].entries()) {
    const q = Array.from({ length: 16 }, (_, k) => [S[0] + sx + Math.sin(k / 8 * Math.PI) * .056, S[1] + .006 + Math.cos(k / 8 * Math.PI) * .056]); d.poly(q, C('#173026'), S[2]);
    for (let k = -4; k <= 4; k++) for (const s of [1, -1]) { const a = k * Math.PI / 18, c = s * Math.cos(a), n = Math.sin(a), o = k % 2 ? .048 : .044; d.bar(S[0] + sx + c * o, S[1] + .006 + n * o, S[0] + sx + c * .053, S[1] + .006 + n * .053, .0018, Math.abs(k) === 4 ? red : white, S[2] - .001); }
    d.word(i ? 'LEAN' : 'SLOPE', S[0] + sx + (i ? .0165 : .0215), S[1] - .063, .0085, dull, S[2] - .001);
    const t = new Display(), b = (pts, c) => t.poly(pts, c);
    if (i) { b([[-.022, -.004], [.022, -.004], [.022, .010], [-.022, .010]], amber); b([[-.017, .010], [.017, .010], [.014, .024], [-.014, .024]], amber); b([[-.013, .012], [.013, .012], [.011, .021], [-.011, .021]], C('#173026')); for (const s of [1, -1]) b([[s * .015, -.016], [s * .025, -.016], [s * .025, .001], [s * .015, .001]], white); }
    else { b([[-.031, -.004], [.031, -.004], [.031, .007], [-.031, .007]], amber); b([[-.012, .007], [.013, .007], [.007, .020], [-.012, .020]], amber); for (const x of [-.019, .019]) b(Array.from({ length: 8 }, (_, k) => [x + Math.sin(k / 4 * Math.PI) * .0095, -.007 + Math.cos(k / 4 * Math.PI) * .0095]), white); }
    const o = t.build(new THREE.MeshBasicMaterial({ vertexColors: true })); o.name = i ? 'lean' : 'slope'; o.position.set(S[0] + sx, S[1] + .004, S[2] - .003); tilt.push(o);
  }
  // the radio's channel
  const line = palette({ a: '#ffb04a' }); for (const y of [.836, .850]) box(soft, line.a, .040, .0030, .003, .040, y, .5265); box(soft, line.a, 1.90, .003, .003, 0, .9425, .5445); for (const s of [1, -1]) box(soft, line.a, .003, .004, .50, s * (X - .003), .612, .06);
  const heatNeedle = needleMesh(-SX, -.012, r, '#ff8a3a'), f = new THREE.Vector3(), side = new THREE.Vector3(); let heat = .25;
  const view = seatView({ ud, model, eye: EYE, pitch: .125, head: HEAD, fov: 60, pane, cut, fixed, roof, roofColour: m.roof.color, soft, column, controls, hands, lock: 2.0, d, panel: { at: PANEL.at, tilt: PANEL.tilt }, speed, gear, words, rim: WHEEL,
    needles: [{ mesh: needleMesh(0, 0, R, '#ff8a3a'), show: 'speed', full: 500 }, { mesh: needleMesh(SX, -.012, r, '#ff8a3a'), show: 'revs' }], arrows: { 1: arrow(1), [-1]: arrow(-1) }, lamp,
    mirrorAt: [0, 1.45, -1.3], mirrors: [{ corners: framedMirror(fixed, m.black, EYE, [.269, 1.430, .455], .180, .052, [.247, 1.64, .345]), at: 0, half: 15, v: [.16, .86] }, { corners: doorMirror(1, 1.092, 1.298, .940, 1.310, .9275), at: -22, half: 7, v: [.02, .98] }, { corners: doorMirror(-1, 1.092, 1.298, .940, 1.310, .9275), at: 22, half: 7, v: [.02, .98] }],
    skin: (x, y, z) => Math.abs(x) > .93 || y > 1.60 || z > .74 && y > .5,
    extra(v, env, _, dt) {
      heat += ((.35 + .3 * (env.input?.throttle || 0)) - heat) * Math.min(1, dt * .15); heatNeedle.rotation.z = (heat - .5) * Math.PI * 1.5;
      const q = v.renderQuat; if (!q) return; f.set(0, 0, 1).applyQuaternion(q); side.set(1, 0, 0).applyQuaternion(q);
      tilt[0].rotation.z = -Math.asin(Math.max(-1, Math.min(1, f.y))); tilt[1].rotation.z = Math.asin(Math.max(-1, Math.min(1, side.y)));
    } });
  view.display.mesh.add(heatNeedle, ...tilt); return view;
}
