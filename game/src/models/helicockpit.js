// The helicopter from the right-hand seat: glass from the roof down to your feet, so the ground shows ahead and below between the pedals. A narrow
// console in the middle carries the dials; the stick is in the right hand, the collective lever in the left, the rotor turns overhead.
// Put together by jetcockpit.js and flightdeck.js; metres from the pilot's eye, +x left, +y up, +z forward.
import * as THREE from 'three';
import { material, mesh, box, rod } from './truckbikeparts.js';
import { limb, strips } from './cabinkit.js';
import { seat, buildSeat, buildHandle, place } from './jetcockpit.js';
import { mirrorAt, room, upperArms } from './flightdeck.js';
import { SMALL_LAMPS, dial, hexColor, horizonPane, rect, ringOn, words } from './flightdials.js';

const SIDE = -.34, MID = -SIDE, other = mirrorAt(MID), BACKZ = -.78, FLOOR = -1.05;
// corners on your (right) side: windscreen, door posts, the nose band under it and the chin window
const CB = [MID, -.430, 1.66], CT = [MID, .43, .82], RB = [-.40, -.440, 1.36], RT = [-.35, .37, .66], DB = [-.57, -.46, .74], DT = [-.50, .345, .42], PB = [-.572, -.462, -.42], PT = [-.52, .345, -.42], QB = [-.572, -.462, BACKZ], QT = [-.52, .345, BACKZ];
const CN = [MID, -.500, 1.70], RN = [-.40, -.515, 1.40], DN = [-.57, -.56, .78], CF = [MID, FLOOR, 1.46], RF = [-.38, FLOOR, 1.20], DF = [-.55, FLOOR, .74], R1 = [MID, .44, .42], R2 = [MID, .44, BACKZ];
const low = p => [p[0], FLOOR, p[2]], both = list => [...list, ...list.map(o => ({ ...o, q: other(o.q) }))];
const PIECES = m => both([
  { q: [CB, RB, RT, CT], hole: [[.018, .015], [.985, .015], [.975, .972], [.020, .972]] },
  { q: [DB, RB, RT, DT], hole: [[.04, .03], [.97, .03], [.95, .965], [.06, .965]] },
  { q: [PB, DB, DT, PT], hole: [[.06, .04], [.975, .04], [.96, .94], [.08, .94]] },
  { q: [QB, PB, PT, QT], mat: m.tub },
  { q: [R1, DT, RT, CT], hole: [[.08, .10], [.88, .10], [.87, .92], [.08, .92]], mat: m.frame },
  { q: [R1, DT, PT, QT, R2], mat: m.roof },
  { q: [CB, RB, RN, CN], mat: m.band, skin: false }, { q: [DB, RB, RN, DN], mat: m.band, skin: false },
  { q: [CF, RF, RN, CN], hole: [[.14, .05], [.95, .05], [.96, .95], [.12, .95]], skin: false }, { q: [DF, RF, RN, DN], hole: [[.10, .12], [.90, .08], [.92, .92], [.12, .90]], skin: false },
  { q: [PB, DB, DN, DF, low(PB)], mat: m.tub, skin: false }, { q: [QB, PB, low(PB), low(QB)], mat: m.tub, skin: false },
  { q: [CF, RF, DF, low(PB), low(QB), [MID, FLOOR, BACKZ]], mat: m.floor, skin: false },
  { q: [QB, QT, R2, [MID, FLOOR, BACKZ], low(QB)], mat: m.tub, skin: false },
]);
const ELBOW_L = [.36, -.46, .10], SHOULDER_L = [.21, -.31, -.27];

function cabin(t) {
  const { fixed, m } = t, made = room(t, PIECES(m), { tint: 0xa8d0de, opacity: .05, depth: .025 });
  // the console: a slim foot from the floor, the pod with the dials on it, radios between the seats
  box(fixed, m.console, .20, .62, .15, MID, -.76, 1.04, -.10); box(fixed, m.console, .22, .30, .95, MID, FLOOR + .15, .45); box(fixed, m.plate, .19, .012, .80, MID, -.745, .42);
  for (let r = 0; r < 4; r++) { box(fixed, m.black, .17, .010, .10, MID, -.738, .70 - r * .13); for (const x of [-.055, -.018, .018, .055]) box(fixed, (r + x * 100) % 3 > 1 ? m.key : m.amber, .018, .014, .016, MID + x, -.732, .70 - r * .13); }
  // hood over the pod
  place(fixed, new THREE.Matrix4(), g => { box(g, m.coaming, .40, .022, .20, MID, -.215, .975); for (const s of [1, -1]) box(g, m.coaming, .022, .27, .16, MID + s * .206, -.354, .985); box(g, m.coaming, .42, .27, .025, MID, -.354, 1.055); });
  // door handles and pockets, a grab bar, an overhead switch strip beside the skylights
  for (const s of [-1, 1]) { const X = x => s < 0 ? x : 2 * MID - x; box(fixed, m.pad, .05, .04, .40, X(-.555), -.60, .12); box(fixed, m.metal, .018, .022, .12, X(-.56), -.52, .40); box(fixed, m.pad, .03, .20, .36, X(-.575), -.84, .10); }
  box(fixed, m.plate, .15, .030, .40, MID, .415, .55, .06); for (let i = 0; i < 4; i++) for (const x of [-.04, 0, .04]) box(fixed, i === 1 ? m.amber : m.key, .012, .022, .014, MID + x, .393, .68 - i * .085);
  // seats in dark blue cloth with red belts, the far seat empty; its pedals
  buildSeat(fixed, m); buildSeat(fixed, m, MID * 2); for (const s of [1, -1]) { box(fixed, m.belt, .045, .60, .010, MID * 2 + s * .10, -.48, -.345, -.14); box(fixed, m.metal, .09, .10, .02, MID * 2 + s * .13, -.965, 1.02, -.45); }
  // back wall: a padded panel, the first-aid box and an extinguisher
  box(fixed, m.pad, 1.30, .52, .018, MID, -.72, BACKZ + .012); box(fixed, m.paper, .24, .17, .06, MID, -.16, BACKZ + .035); box(fixed, m.red, .024, .10, .008, MID, -.16, BACKZ + .068); box(fixed, m.red, .10, .024, .008, MID, -.16, BACKZ + .068); mesh(fixed, new THREE.CylinderGeometry(.04, .04, .24, 8), m.red, MID, -.60, BACKZ + .06);
  upperArms(fixed, { sleeve: m.suit }, ELBOW_L, SHOULDER_L, [1]); return made;
}
function controls({ group, inside, m }) {
  const colors = { glove: '#cfc6ae', pad: '#8a6a45', cuff: '#1f3a5c', sleeve: '#2f5480' };
  const C = { foot: [0, -.92, .50], grip: [-.006, -.330, .560], axis: [-.10, 1, -.06], elbow: [-.36, -.42, .08], shoulder: [-.21, -.31, -.27], thick: .021, side: -1, colors };
  const stick = buildHandle(group, inside, m, C, (g, to) => { const [x, y, z] = C.grip; rod(g, m.metal, [0, 0, 0], to([0, -.62, .60]), .013, 6); rod(g, m.metal, to([0, -.62, .60]), to([x, y - .06, z]), .013, 6); mesh(g, new THREE.CylinderGeometry(.045, .065, .06, 8), m.black, 0, .02, 0); limb(g, m.black, to([x + .007, y - .07, z + .004]), to([x - .005, y + .052, z - .003]), .020, .022, 7); box(g, m.red, .014, .012, .014, ...to([x - .004, y + .062, z - .012])); });
  const L = { foot: [.20, -.86, -.16], grip: [.195, -.368, .525], axis: [-.30, .82, .48], elbow: ELBOW_L, shoulder: SHOULDER_L, thick: .023, side: 1, colors };
  const lever = buildHandle(group, inside, m, L, (g, to) => { const [x, y, z] = L.grip, a = [-.30, .82, .48], q = k => to([x + a[0] * k, y + a[1] * k, z + a[2] * k]); rod(g, m.metal, [0, 0, 0], q(-.12), .016, 7); limb(g, m.black, q(-.12), q(.055), .022, .024, 8); box(g, m.red, .012, .014, .012, ...q(.062)); });
  let roll = 0, pitch = 0, up = 0;
  return { stick, lever, turn() {}, update(v) {
    const J = v.input?.jet; roll += ((J?.roll || 0) - roll) * .12; pitch += ((J?.pitch || 0) - pitch) * .12; up += ((J?.thr || 0) - up) * .10;
    stick.rotation.z = roll * .26; stick.rotation.x = -pitch * .18; lever.rotation.x = -up * .09;
  } };
}
const CREAM = '#fff3d6', LIST = ['ROTOR', 'SINK', 'TILT', 'LOW', 'SPEED'].map(k => SMALL_LAMPS[k]);
const HELI = {
  name: 'heli', eye: [.65, .80, SIDE], fov: 66, head: { yaw: 2.3, up: .96, down: .96, lean: .06, forward: .05 }, shield: [-.217, .885], cabin, controls,
  m: { tub: '#8f9aa0', console: '#59646b', coaming: '#23282c', roof: '#b9c0c2', frame: '#3a4348', reveal: '#2a3135', band: '#c9cfd1', plate: '#3b444a', pad: '#2b3034', seat: '#27384d', cushion: '#3d5878', face: '#2b3237', floor: '#4d565b', amber: '#e8a13a', suit: '#2f5480', suitLight: '#3b669a', dark: '#1f3a5c', boot: '#2a211b', belt: '#b5322d', metal: '#b9c0c5' },
  panel: [MID, -.227, .915, .14], face: [[.195, 0], [-.195, 0], [-.195, -.262], [.195, -.262]],
  pilot: { board: false, pads: false, feet: -.09, knee: [.190, -.405, .60] },
  nose: { x: 0, sections: null, cut: [1.2, .02, 3, -9],
    roof: (() => {
      // the band of the nose under the windscreen, as wide and round as outside, and the flanks under the doors
      const top = [[MID, -.440, 1.68], [-.40, -.452, 1.39], [-.60, -.455, .76], [-.61, -.465, -.42], [-.61, -.465, -.80]], out = [[MID, -.415, 2.12], [-.26, -.440, 1.92], [-.62, -.52, 1.0], [-.63, -.62, -.42], [-.63, -.62, -.80]], under = [[MID, -.56, 2.05], [-.26, -.57, 1.86], [-.62, -.66, 1.0], [-.60, -1.3, -.42], [-.60, -1.3, -.80]], s = strips([top, out, under]); return [...s, ...s.map(other)];
    })(),
    draw({ dark }) {
      const line = material('#8d9599'), black = material('#24282c'); for (const s of [1, -1]) rod(dark, black, [MID + s * .06, -.432, 1.71], [MID + s * .46, -.436, 1.50], .008, 5); box(dark, black, .06, .03, .08, MID, -.420, 1.95); rod(dark, line, [MID, -.43, 2.05], [MID, -.43, 2.45], .010, 5);
    } },
  build({ m, on, d, dials, panes }) {
    const R = .055, X = [.122, 0, -.122], Y = [-.086, -.199], n = -.009;
    on(g => { for (const x of X) for (const y of Y) mesh(g, new THREE.CylinderGeometry(R + .002, R + .006, .010, 14).rotateX(Math.PI / 2), m.black, x, y, .003); });
    dial(d, dials, X[0], Y[0], R, s => s.kmh / 300, { ticks: 6, warn: .84 }); d.speed(X[0], Y[0] - .036, .014, CREAM, { unit: .0065, z: n });
    const adi = horizonPane(R * 1.84, R * 1.84, { round: true, scale: 9 }); adi.position.set(X[1], Y[0], -.006); panes.attitude = adi; ringOn(d, X[1], Y[0], R, .006, '#c6ccd0', 28, -.008); const y = hexColor('#ffcf3a'); d.bar(.034, Y[0], .012, Y[0], .004, y, -.010); d.bar(-.012, Y[0], -.034, Y[0], .004, y, -.010); d.poly(rect(0, Y[0], .005, .005), y, -.010);
    dial(d, dials, X[2], Y[0], R, s => s.agl % 1000 / 1000, { ticks: 10 }); d.number(X[2], Y[0] - .036, .014, 4, CREAM, s => s.agl, { z: n }); d.text('M', X[2], Y[0] - .046, .0065, CREAM, n);
    dial(d, dials, X[0], Y[1], R, s => s.rotor * .85, { ticks: 8, warn: .95 }); d.text('ROTOR', X[0], Y[1] - .032, .0085, CREAM, n);
    dial(d, dials, X[1], Y[1], R, s => s.course / 360, { ticks: 12 }); d.number(X[1], Y[1] - .036, .014, 3, CREAM, s => s.course, { z: n });
    dial(d, dials, X[2], Y[1], R, s => .5 + s.up / 30, { ticks: 6 }); d.text('CLIMB', X[2], Y[1] - .032, .0085, CREAM, n);
    words(d, LIST, .148, -.014, .070, .019, -.008);
  },
};
export const heliSeat = paint => seat(HELI, paint);
