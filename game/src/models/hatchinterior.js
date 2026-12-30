// The hatchback from the driver's seat: a friendly small family car. Soft charcoal dash top over a pale lower half, a
// band in the car's own colour, two round dials, a small screen on the dash, light cloth seats and a rear bench.
import * as THREE from 'three';
import { mesh, box, rod } from './truckbikeparts.js';
import { Display } from './dashdisplay.js';
import { createHands } from './hands.js';
import { limb, seatedBody } from './cabinkit.js';
import { seatForm } from './vehiclelook.js';
import { C, dialFace, disc, mirrorOf, framedMirror, needleMesh, onPanel, palette, rimMesh, rimOf, seat, seatView, shell, slab, unitWords, upperArms } from './carcabin.js';

const EYE = [.39, .795, -.24], HEAD = { yaw: 2.3, up: .8, down: .96, lean: .12, forward: .07 };
const WHEEL = { at: [.39, .520, .285], tilt: .36, a: .160, b: .152, n: 2.2, tube: .0125 }, PANEL = { at: [.39, .555, .475], tilt: .30 };
const SCREEN = [-.345, .030, -.040];                                       // the small screen's middle, on the dials' panel
const ZS = { cowl: .80, top: .08, posts: [[-.25, -.33]], glassEnd: -1.02, roofEnd: -1.44, tail: -1.60 }, X = .815, FLOOR = -.27;

export function buildHatchInterior(ud, paint, model) {
  const fixed = new THREE.Group(), roof = new THREE.Group(), soft = new THREE.Group(), column = new THREE.Group(), controls = new THREE.Group();
  const m = palette({ roof: '#c9c6bd', rail: '#a9a69e', post: '#bdb9b0', pad: '#454a51', lower: '#b9b5aa', trunk: '#5d6066', floor: '#4a4c50', cloth: '#8f9aa5', insert: '#d3d6d4', dark: '#2c3036', black: '#101316', metal: '#a9b0b7',
    suit: '#5a6f86', boot: '#e4e1d8', belt: '#3a3e44', leather: '#33373d', cream: '#dcd8cc' });
  const { pane } = shell(fixed, roof, m, { at: ud.section, eye: EYE, zs: ZS, X, floor: FLOOR, foot: .72, well: { z: -.70, x: .585, y: .335 }, dash: [.66, .478], bands: [[.27, m.lower], [.10, m.cloth], [FLOOR, m.lower]] });
  // dash: a soft rounded top, the painted band, the pale lower half with a shelf
  slab(fixed, m.pad, [[.67, .478], [.52, .505], [.40, .500], [.362, .490], [.362, .478], [.67, .44]], -X, X);
  slab(fixed, m.lower, [[.67, .44], [.374, .440], [.386, .33], [.46, .16], [.67, .16]], -X, X);
  box(fixed, paint, X * 2, .050, .02, 0, .452, .372, 0); box(fixed, m.metal, X * 2, .005, .012, 0, .425, .366);
  for (const x of [.735, .115, -.115, -.735]) { disc(fixed, m.metal, .040, [x, .446, .360], 0, 14); disc(fixed, m.black, .032, [x, .446, .356], 0, 14); box(fixed, m.metal, .056, .006, .006, x, .446, .349); box(fixed, m.metal, .006, .056, .006, x, .446, .349); }
  slab(fixed, m.dark, [[.60, .335], [.379, .345], [.384, .325], [.60, .315]], -.72, -.20);                                    // glove shelf
  box(fixed, m.cream, .15, .010, .075, -.50, .351, .43);                                                                   // a folded map on it
  // binnacle: a soft eyebrow over the two dials
  const [px, py, pz] = PANEL.at;
  slab(fixed, m.pad, [[pz + .14, py - .03], [pz + .05, py + .070], [pz - .035, py + .076], [pz - .060, py + .066], [pz + .03, py + .060], [pz + .06, py - .06]], px - .165, px + .165);
  for (const s of [1, -1]) slab(fixed, m.pad, [[pz + .12, py - .05], [pz + .05, py + .066], [pz - .045, py + .070], [pz + .00, py - .07]], px + s * .165 - .007, px + s * .165 + .007);
  box(fixed, m.black, .33, .135, .012, px, py, pz + .016, PANEL.tilt);
  // small screen standing on the dash's middle
  box(fixed, m.black, .216, .130, .016, ...onPanel(PANEL, SCREEN[0], SCREEN[1], SCREEN[2] + .012), PANEL.tilt); box(fixed, m.dark, .08, .06, .04, PANEL.at[0] + SCREEN[0], .510, .470);
  // knobs for the heating, gear lever with a round knob, handbrake, cup holders
  for (const x of [-.075, 0, .075]) { disc(fixed, m.dark, .024, [x, .315, .374], -.28, 10, .03); box(fixed, m.cream, .004, .018, .004, x, .322, .357); }
  slab(fixed, m.lower, [[.46, .20], [.40, .19], [.16, .02], [-.52, .02], [-.52, FLOOR], [.46, FLOOR]], -.115, .115);
  limb(fixed, m.dark, [0, .03, .06], [0, .075, .06], .055, .030, 8); rod(fixed, m.metal, [0, .06, .06], [0, .175, .035], .008, 6); mesh(fixed, new THREE.IcosahedronGeometry(.028, 1), m.cream, 0, .195, .032);
  rod(fixed, m.dark, [-.055, .04, -.36], [-.055, .125, -.13], .016, 6); for (const z of [-.10, -.19]) { disc(fixed, m.black, .036, [.045, .024, z], Math.PI / 2, 10); }
  box(fixed, m.cloth, .20, .06, .26, 0, .075, -.42);
  // doors: armrest, handle, window switches, pocket, loudspeaker
  for (const s of [1, -1]) {
    box(fixed, m.pad, .075, .045, .46, s * (X - .035), .235, .02); box(fixed, m.metal, .016, .024, .10, s * (X - .010), .325, .30); box(fixed, m.dark, .03, .012, .09, s * (X - .045), .262, .14);
    box(fixed, m.pad, .03, .13, .46, s * (X - .015), -.10, .10); const q = disc(fixed, m.dark, .062, [s * (X - .004), .00, .46], 0, 12); q.rotation.set(0, Math.PI / 2, 0);
    box(fixed, m.dark, .016, .012, .13, s * .735, .868, -.40);
    seat(fixed, { cloth: m.cloth, insert: m.insert, dark: m.dark }, [s * .39, .09, -.62], { base: .16, tall: .58 });
    box(roof, m.post, .30, .008, .13, s * .39, .893, -.02, .05);                                                           // sun visors
    box(fixed, m.belt, .045, .42, .006, s * .765, .62, -.29); limb(fixed, m.metal, [s * .76, .815, -.29], [s * .745, .815, -.29], .022, .022, 8);
  }
  // rear bench with three headrests, the parcel shelf behind it
  box(fixed, m.cloth, 1.14, .15, .46, 0, .06, -.98, -.08); box(fixed, m.cloth, 1.14, .52, .12, 0, .32, -1.25, -.22);
  for (const x of [-.36, 0, .36]) { box(fixed, m.insert, .27, .02, .38, x, .142, -.97, -.08); box(fixed, m.insert, .27, .40, .02, x, .33, -1.185, -.22); box(fixed, m.cloth, .22, .12, .08, x, .62, -1.31, -.18); }
  box(fixed, m.pad, 1.52, .02, .24, 0, .485, -1.425);
  for (const z of [-.06, -.62]) box(roof, m.rail, 1.42, .008, .012, 0, z > -.3 ? .899 : .890, z);
  box(fixed, m.dark, .11, .012, .08, 0, .902, -.20); box(fixed, m.cream, .06, .006, .05, 0, .895, -.20);
  // you
  seatedBody(fixed, { suit: m.suit, dark: m.dark, boot: m.boot, belt: m.belt }, { x: EYE[0], hip: [.10, .15, -.45], knee: [.13, .235, .06], ankle: [.095, -.115, .47], toe: [.085, -.11, .60], chest: [.54, -.44], width: .175 });
  upperArms(fixed, m.suit, EYE[0], [.235, .365, -.155], [.185, .545, -.41]);
  rod(fixed, m.dark, [WHEEL.at[0], WHEEL.at[1] - .012, WHEEL.at[2] + .02], [px, py - .12, pz + .04], .030, 6);
  for (const s of [1, -1]) box(fixed, m.dark, .11, .012, .014, WHEEL.at[0] + s * .10, WHEEL.at[1] - .004, WHEEL.at[2] + .055).rotation.z = s * .12;       // stalks
  for (const [x, w] of [[.29, .05], [.40, .07], [.50, .05]]) box(fixed, m.metal, w, .07, .012, x, -.10, .66, -.4);

  // wheel: round, three spokes and a friendly fat centre
  column.position.set(...WHEEL.at); column.rotation.x = WHEEL.tilt; column.add(controls); rimMesh(controls, m.leather, WHEEL);
  if (!seatForm('centre', controls, { rim: rimOf(WHEEL), hub: [.062, .054], y: -.004, spokes: [-.20, Math.PI + .20, -Math.PI / 2], wide: .016, pad: m.dark, metal: m.metal, dark: m.black, keys: [[-.20, .092, [m.dark, m.metal]], [Math.PI + .20, .092, [m.dark, m.metal]]] })) {
  for (const s of [1, -1]) { const q = box(controls, m.dark, .12, .034, .016, s * .092, -.030, .006); q.rotation.z = -s * .32; const k = box(controls, m.metal, .030, .016, .006, s * .088, -.028, -.005); k.rotation.z = -s * .32; }
  box(controls, m.dark, .040, .11, .014, 0, -.090, .008); const hub = mesh(controls, new THREE.CylinderGeometry(.056, .062, .030, 10).rotateX(Math.PI / 2), m.dark, 0, 0, -.002); hub.scale.y = .86;
  mesh(controls, new THREE.CylinderGeometry(.018, .018, .006, 8).rotateX(Math.PI / 2), m.metal, 0, 0, -.020);
  }
  const hands = createHands({ rim: rimOf(WHEEL), elbows: [[.235, -.27, -.33], [-.235, -.27, -.33]], thick: WHEEL.tube, colors: { glove: '#d9a27e', pad: '#c48c69', sleeve: '#5a6f86', cuff: '#e4e1d8' } });

  // dials: speed (hundreds) on the left as read, revs on the right, gear and the lamps between them
  const d = new Display(), white = C('#f1f5fb'), off = C('#141c22'), amber = C('#ffc36a'), dull = C('#8b98a5'), R = .050, DX = .083;
  dialFace(d, DX, 0, R, { n: 5, sub: 2 }); dialFace(d, -DX, 0, R, { n: 7, sub: 1, red: 6 });
  const speed = [0, 1, 2].map(i => d.digit(DX + .0112 - i * .0112, -.041, .0152, amber, C('#0b0f13'), -.004)), gear = d.digit(0, .010, .026, white, off, -.003);
  const arrow = s => d.poly([[s * .019, -.030], [s * .007, -.022], [s * .007, -.038]], off, -.003), lamp = d.poly([[-.009, -.050], [.009, -.050], [.009, -.043], [-.009, -.043]], off, -.003);
  // the small screen: a map, north up, with an arrow the way you drive
  const S = SCREEN, scr = (pts, c, z = 0) => d.poly(pts.map(([x, y]) => [S[0] + x, S[1] + y]), C(c), S[2] - z);
  scr([[-.098, -.055], [.098, -.055], [.098, .055], [-.098, .055]], '#1d3a33'); scr([[-.030, -.055], [.004, -.055], [-.004, .055], [-.034, .055]], '#2d5a49', .001);
  for (const [x, w] of [[.078, .030], [.040, .030]]) scr([[x - w / 2, .034], [x + w / 2, .034], [x + w / 2, .048], [x - w / 2, .048]], x > .05 ? '#ffb14d' : '#6fb9d8', .002);
  scr([[-.088, -.047], [-.060, -.047], [-.060, -.037], [-.088, -.037]], '#d9e4e8', .002);
  const words = unitWords(DX + .013, -.024, .0075, dull, -.004, .002);
  const road = (a, b, w) => d.bar(S[0] + a[0], S[1] + a[1], S[0] + b[0], S[1] + b[1], w, C('#d8d3b8'), S[2] - .0015); road([.090, -.030], [-.004, .002], .008); road([-.004, .002], [-.092, .022], .008); road([-.004, .002], [.012, -.052], .005);
  const mark = new Display(); mark.poly([[0, .021], [.013, -.013], [0, -.006], [-.013, -.013]], C('#ff6a3a')); const arrow3 = mark.build(new THREE.MeshBasicMaterial({ vertexColors: true })); arrow3.name = 'map-arrow'; arrow3.position.set(S[0] - .004, S[1] + .002, S[2] - .004);
  const f = new THREE.Vector3(), view = seatView({ ud, model, eye: EYE, pitch: .075, head: HEAD, fov: 60, pane, fixed, roof, roofColour: m.roof.color, soft: lights(soft), column, controls, hands, lock: 1.72, d, panel: { at: [PANEL.at[0], PANEL.at[1] - .005, PANEL.at[2]], tilt: PANEL.tilt }, speed, gear, words, rim: WHEEL,
    needles: [{ mesh: needleMesh(DX, 0, R), show: 'speed', full: 500 }, { mesh: needleMesh(-DX, 0, R), show: 'revs' }], arrows: { 1: arrow(1), [-1]: arrow(-1) }, lamp,
    mirrorAt: [0, .84, -1.0], mirrors: [{ corners: framedMirror(fixed, m.black, EYE, [.110, .800, .215], .165, .050, [.110, .862, .205]), at: 0, half: 15, v: [.16, .86] }, { corners: mirrorOf(ud, 1, .968, 1.112, .531, .609, .586), at: -25, half: 10 }, { corners: mirrorOf(ud, -1, .968, 1.112, .531, .609, .586), at: 25, half: 10 }],
    skin: (x, y, z) => Math.abs(x) > .755 || y > .84 || z > .60 && y > .2,
    extra(v) { if (v.renderQuat) { f.set(0, 0, 1).applyQuaternion(v.renderQuat); arrow3.rotation.z = -Math.atan2(f.x, -f.z); } } });
  view.display.mesh.add(arrow3); return view;
  function lights(g) { const line = palette({ a: '#ffcf8a', b: '#9fd0e6' }); for (const x of [-.075, 0, .075]) box(g, line.b, .012, .003, .002, x, .350, .374); for (const s of [1, -1]) box(g, line.a, .003, .003, .50, s * (X - .003), .268, .06); return g; }
}
