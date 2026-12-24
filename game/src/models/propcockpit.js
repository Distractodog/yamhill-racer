// The prop plane from the left seat: a small high-wing trainer. Cream walls and brown leather, a full-width panel with the six round dials
// everyone learns on, a yoke in the left hand and the throttle in the right, the cowling and the turning propeller ahead, the wing overhead.
// Put together by jetcockpit.js and flightdeck.js; metres from the pilot's eye, +x left, +y up, +z forward.
import * as THREE from 'three';
import { material, mesh, box, rod } from './truckbikeparts.js';
import { limb } from './cabinkit.js';
import { seat, buildSeat, buildHandle, FLOOR } from './jetcockpit.js';
import { buildYoke, mirrorAt, ramsHorn, room, shieldTop, upperArms } from './flightdeck.js';
import { SMALL_LAMPS, LAMPS, compass, dial, hexColor, horizonPane, ownship, rect, ringOn, words } from './flightdials.js';

const SIDE = .27, MID = -SIDE, other = mirrorAt(MID), BACKZ = -1.0;
// corners on your side: windscreen foot and top, door post, rear post
const WF = [.31, -.30, 1.22], WT = [.30, .33, .86], DS = [.33, -.385, -.28], DT = [.30, .33, -.28], RS = [.30, -.36, BACKZ], RT = [.26, .25, BACKZ];
const low = p => [p[0], FLOOR, p[2]], both = list => [...list, ...list.map(o => ({ ...o, q: other(o.q) }))];
const PIECES = m => [
  { q: [WF, other([WF])[0], other([WT])[0], WT], hole: [[.035, .02], [.965, .02], [.955, .90], [.045, .90]] },
  ...both([
    { q: [DS, WF, WT, DT], hole: [[.05, .05], [.93, .04], [.945, .90], [.05, .90]] },
    { q: [RS, DS, DT, RT], hole: [[.12, .16], [.92, .08], [.92, .88], [.16, .80]] },
    { q: [DS, WF, low(WF), low(DS)], mat: m.tub, skin: false }, { q: [RS, DS, low(DS), low(RS)], mat: m.tub, skin: false },
  ]),
  { q: [WT, DT, ...other([DT, WT])], mat: m.roof }, { q: [DT, RT, ...other([RT, DT])], mat: m.roof },
  { q: [[RS[0], -.10, BACKZ], other([[RS[0], -.10, BACKZ]])[0], other([RT])[0], RT], hole: [[.10, .10], [.90, .10], [.86, .80], [.14, .80]] },
  { q: [[RS[0], -.10, BACKZ], RS, low(RS), ...other([low(RS), RS, [RS[0], -.10, BACKZ]])], mat: m.tub, skin: false },
  { q: [low(RS), low(DS), low(WF), ...other([low(WF), low(DS), low(RS)])], mat: m.floor, skin: false },
  { q: [WF, low(WF), ...other([low(WF), WF])], mat: m.floor, skin: false },
];
const HUB = [0, -.343, .575], GRIP = [.168, .062], ELBOW = [.265, -.47, .10], SHOULDER = [.20, -.31, -.27], SKIN = '#c08a66', SHIRT = '#4f7396';

function cabin(t) {
  const { fixed, m } = t, made = room(t, PIECES(m), { tint: 0xbfd6dc });
  const L = [[.31, -.245, .76], [.21, -.196, .735], [-.25, -.196, .735], [-.40, -.235, .75], [-.85, -.245, .77]], foot = L.map(([x], i) => [x, -.298, 1.215]);
  shieldTop(fixed, m, L, foot, .013);
  // doors: padded armrest, handle, pocket, window ledge
  for (const [x, s] of [[.31, 1], [other([[.31, 0, 0]])[0][0], -1]]) {
    box(fixed, m.pad, .05, .045, .46, x - s * .020, -.56, .22); box(fixed, m.metal, .016, .020, .10, x - s * .012, -.47, .46); box(fixed, m.trimwood, .012, .05, .95, x - s * .004, -.435, .22, -.055); box(fixed, m.pad, .03, .16, .34, x - s * .012, -.80, .20);
  }
  // sun visors on their rail, a dome light, the hand strap, the whisky compass on the windscreen
  rod(fixed, m.metal, [.27, .292, .80], [other([[.27, 0, 0]])[0][0], .292, .80], .006, 5);
  for (const x of [.0, MID * 2]) box(fixed, m.visor, .34, .012, .13, x, .295, .725, .16);
  box(fixed, m.reveal, .12, .018, .12, MID, .32, .30); box(fixed, m.black, .075, .062, .055, MID, .262, .875); box(fixed, m.paper, .050, .018, .004, MID, .262, .846); for (let i = 0; i < 5; i++) box(fixed, i === 2 ? m.red : m.black, .003, .012, .004, MID + (i - 2) * .010, .262, .843);
  rod(fixed, m.black, [MID, .285, .875], [MID, .325, .875], .008, 5);
  // seats, the lever between them, the fuel handle on the floor
  buildSeat(fixed, m); buildSeat(fixed, m, MID * 2);
  box(fixed, m.console, .12, .16, .60, MID, FLOOR + .08, .20); box(fixed, m.red, .10, .020, .024, MID, FLOOR + .175, .34); rod(fixed, m.metal, [MID + .02, FLOOR + .1, -.05], [MID + .02, -.74, .14], .012, 6); box(fixed, m.black, .03, .03, .09, MID + .02, -.735, .16);
  // the other seat's pedals; your upper left arm
  for (const s of [1, -1]) box(fixed, m.metal, .10, .11, .02, MID * 2 + s * .13, -.965, 1.12, -.45);
  upperArms(fixed, m, ELBOW, SHOULDER, [1]); return made;
}
function controls({ group, inside, m, flood }) {
  const colors = { glove: SKIN, pad: SKIN, cuff: '#e9e4d6', sleeve: SHIRT };
  const yoke = buildYoke(group, inside, flood, { hub: HUB, grip: GRIP, shape: ramsHorn(m, { gx: GRIP[0], gy: GRIP[1], shaft: [0, -.20, .24] }), on: [1], elbow: ELBOW, colors, gain: 1.7, push: .16, others: [[MID * 2, HUB[1], HUB[2]]] });
  const T = { foot: [MID - .015, -.62, .74], grip: [MID - .015, -.330, .665], axis: [1, .05, 0], elbow: [-.40, -.47, .10], shoulder: [-.21, -.31, -.27], thick: .019, side: -1, colors, gain: -.42 };
  const lever = buildHandle(group, inside, m, T, (g, to) => { const [x, y, z] = T.grip; limb(g, m.metal, to([x, y - .235, z + .055]), to([x, y, z]), .009, .009, 6); limb(g, m.black, to([x + .046, y, z]), to([x - .046, y, z]), .0185, .0185, 8); });
  return { stick: yoke.wheel, lever, update() {}, turn(turn, nod, throttle) { yoke.turn(turn, nod); lever.rotation.x = (throttle - .5) * .30; } };
}
const LIST = [LAMPS[0], LAMPS[1], SMALL_LAMPS.SINK, LAMPS[4], LAMPS[5]], CREAM = '#fff3d6';
const PROP = {
  name: 'prop', eye: [.74, .25, SIDE], fov: 64, head: { yaw: 2.3, up: .9, down: .96, lean: .05, forward: .04 }, shield: [-.196, .735], cabin, controls,
  m: { tub: '#cdbf9f', console: '#8b7a62', coaming: '#3a2c23', lip: '#6b4c35', roof: '#f6eedb', frame: '#efe5cc', reveal: '#a8997a', visor: '#9a7353', trimwood: '#7a4a2a', pad: '#8a5a3a', seat: '#74472c', cushion: '#a5683f', face: '#5b5148', plate: '#2b2927',
    suit: '#3d5272', suitLight: '#4c648a', dark: '#2b3b54', boot: '#6a4327', belt: '#2a2a2c', floor: '#4b4038', sleeve: SHIRT, metal: '#b9bdbf' },
  panel: [0, -.215, .80, .12], face: [[.31, -.02], [.21, .008], [-.25, .008], [-.40, -.025], [-.85, -.03], [-.85, -.42], [.31, -.42]],
  pilot: { board: true, pads: false, knee: [.165, -.43, .58] },
  // the outside hull itself is the nose: nothing to redraw but the deck between it and the windscreen
  nose: { sections: null, x: 0, cut: [.75, -.80, 1.5, .02], roof: (() => { const a = [.16, -.322, 1.95], b = [.30, -.44, 1.95], c = [.36, -.55, 1.20], f = [.33, -.305, 1.21]; return [[f, a, ...other([a, f])], [f, a, b, c], other([f, a, b, c])]; })(),
    draw({ dark }) {
      const line = material('#8e9296'), black = material('#2a2e36');
      for (const x of [MID + .02, MID - .02]) box(dark, line, .003, .003, .76, x, -.306, 1.58, .029); for (const s of [1, -1]) for (const z of [1.42, 1.70]) box(dark, black, .03, .004, .05, MID + s * .30, -.309 - (z - 1.21) * .026, z);
      rod(dark, line, [MID + .28, -.34, 1.30], [MID + .28, -.15, 1.34], .006, 5);
    } },
  build({ fixed, m, on, d, dials, panes }) {
    const R = .056, six = [[.125, -.088], [0, -.088], [-.125, -.088], [.125, -.206], [0, -.206], [-.125, -.206]];
    on(g => {
      box(g, m.plate, .405, .262, .010, 0, -.146, .001);
      for (const [x, y] of six) for (const [u, v] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) box(g, m.metal, .006, .006, .004, x + u * .049, y + v * .049, -.005);
      // radios in the middle, a wooden strip and the glove box on the far side
      box(g, m.plate, .165, .270, .014, -.305, -.150, .001); for (const y of [-.062, -.112, -.162]) { box(g, m.black, .150, .042, .008, -.305, y, -.009); for (const s of [1, -1]) mesh(g, new THREE.CylinderGeometry(.009, .010, .016, 8).rotateX(Math.PI / 2), m.metal, -.305 + s * .064, y, -.018); }
      box(g, m.trimwood, .39, .150, .010, -.635, -.250, .001); box(g, m.metal, .05, .012, .012, -.635, -.200, -.008); box(g, m.plate, .39, .10, .008, -.635, -.095, .001);
      for (let i = 0; i < 6; i++) { box(g, m.black, .020, .030, .006, .175 - i * .034, -.285, -.004); box(g, i ? m.key : m.red, .012, .018, .014, .175 - i * .034, -.283, -.010); }
      box(g, m.black, .010, .050, .014, .255, -.285, -.004);
    });
    const n = -.009, dl = (i, get, o) => dial(d, dials, ...six[i], R, get, o), label = (t, i, dy = -.024) => d.text(t, six[i][0], six[i][1] + dy, .009, CREAM, n);
    // air speed with its coloured arcs, horizon, height; turn, course, climb
    const arc = (x, y, a, b, c) => ringOn(d, x, y, R * .90, .006, c, 10, -.0055, (.75 - 1.5 * b) * Math.PI, (.75 - 1.5 * a) * Math.PI);
    dl(0, s => s.kmh / 320, { ticks: 8 }); arc(...six[0], .28, .62, '#3fae5a'); arc(...six[0], .62, .85, '#e6b62e'); arc(...six[0], .85, .90, '#e2402c'); d.speed(six[0][0], six[0][1] - .036, .014, CREAM, { unit: .0065, z: n });
    const adi = horizonPane(R * 1.84, R * 1.84, { round: true, scale: 9, sky: 0x3b8fcb, ground: 0x8a5a30 }); adi.position.set(six[1][0], six[1][1], -.006); panes.attitude = adi; ringOn(d, ...six[1], R, .006, '#c6ccd0', 28, -.008);
    const y = hexColor('#ffcf3a'), [ax, ay] = six[1]; d.bar(ax + .036, ay, ax + .012, ay, .004, y, -.010); d.bar(ax - .012, ay, ax - .036, ay, .004, y, -.010); d.poly(rect(ax, ay, .005, .005), y, -.010);
    dl(2, s => s.agl % 1000 / 1000, { ticks: 10 }); d.number(six[2][0], six[2][1] - .036, .014, 4, CREAM, s => s.agl, { z: n }); d.text('M', six[2][0], six[2][1] - .047, .0065, CREAM, n);
    dl(3, s => .5 - s.bank / 2.4, { ticks: 6 }); label('TURN', 3); dl(5, s => .5 + s.up / 30, { ticks: 8 }); label('CLIMB', 5);
    const [cx, cy] = six[4]; ringOn(d, cx, cy, R, .006, '#c6ccd0', 28, -.004); d.poly(Array.from({ length: 20 }, (_, i) => [cx + Math.cos(i / 10 * Math.PI) * R * .9, cy + Math.sin(i / 10 * Math.PI) * R * .9]), hexColor('#0b0e11'), -.004);
    const card = compass(.047, '#f3efdc', .012); card.position.set(cx, cy, -.006); panes.compass.push(card); ownship(d, cx, cy, .012, '#ff9a3c', -.009);
    // engine speed and two small gauges by the door and beyond the radios
    dial(d, dials, .255, -.105, .044, s => .2 + s.throttle * .7, { ticks: 7, warn: .9 }); d.text('RPM', .255, -.131, .008, CREAM, n);
    dial(d, dials, .255, -.205, .034, s => s.throttle, { ticks: 5, warn: .9 }); dial(d, dials, -.50, -.095, .036, s => .25 + s.throttle * .45, { ticks: 5 }); dial(d, dials, -.60, -.095, .036, s => .3 + s.throttle * .3, { ticks: 5 });
    d.number(-.305, -.071, .018, 3, '#ffa63c', s => s.course, { z: -.0145 }); d.number(-.305, -.121, .018, 4, '#ffa63c', () => 1228, { z: -.0145 }); d.number(-.305, -.171, .018, 4, '#ffa63c', s => s.kmh, { z: -.0145 });
    words(d, LIST, .152, -.0175, .072, .018, -.008);
  },
};
export const propSeat = paint => seat(PROP, paint);
