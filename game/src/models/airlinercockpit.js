// The jumbo jet from the captain's seat: a wide flight deck in light grey, thick window posts, six screens under a deep glare shield, the
// autopilot panel in its edge, four thrust levers on the centre console, rows of switches overhead and an empty seat on the right whose yoke
// moves with yours. Put together by jetcockpit.js and flightdeck.js; metres from the pilot's eye, +x left, +y up, +z forward.
import * as THREE from 'three';
import { material, mesh, box, rod } from './truckbikeparts.js';
import { limb, strips } from './cabinkit.js';
import { seat, buildSeat, buildHandle, place, tilt, FLOOR } from './jetcockpit.js';
import { buildYoke, mirrorAt, ramsHorn, room, shieldTop, upperArms } from './flightdeck.js';
import { LAMPS, compass, dial, hexColor, horizonPane, ownship, rect, words } from './flightdials.js';

const SIDE = .43, MID = -SIDE, other = mirrorAt(MID), BACKZ = -1.0, SILL = -.285;
const CB = [MID, -.265, 1.42], CT = [MID, .33, 1.06], LB = [.34, -.265, 1.13], LT = [.31, .29, .84], AB = [.56, SILL, .44], AT = [.50, .29, .38], BB = [.60, SILL, -.36], BT = [.53, .29, -.36], RB = [.60, SILL, BACKZ], RT = [.53, .29, BACKZ], T1 = [MID + .36, .46, .50], T2 = [MID + .36, .46, BACKZ];
const CF = [MID, FLOOR, 1.28], low = p => [p[0], FLOOR, p[2]], both = list => [...list, ...list.map(o => ({ ...o, q: other(o.q) }))];
const PIECES = m => [
  ...both([
    { q: [CB, LB, LT, CT], hole: [[.065, .045], [.945, .045], [.93, .90], [.075, .90]] },
    { q: [AB, LB, LT, AT], hole: [[.07, .06], [.91, .06], [.89, .90], [.08, .90]] },
    { q: [BB, AB, AT, BT], hole: [[.10, .07], [.93, .07], [.92, .90], [.12, .90]] },
    { q: [RB, BB, BT, RT], mat: m.tub },
    { q: [LT, CT, T1], mat: m.roof }, { q: [LT, T1, AT], mat: m.roof }, { q: [AT, T1, T2, RT, BT], mat: m.roof },
    { q: [LB, AB, low(AB), low(LB)], mat: m.tub, skin: false }, { q: [AB, BB, low(BB), low(AB)], mat: m.tub, skin: false }, { q: [BB, RB, low(RB), low(BB)], mat: m.tub, skin: false }, { q: [CB, LB, low(LB), CF], mat: m.floor, skin: false },
    { q: [CF, low(LB), low(AB), low(BB), low(RB), [MID, FLOOR, BACKZ]], mat: m.floor, skin: false },
    { q: [RB, RT, T2, [MID, .46, BACKZ], [MID, FLOOR, BACKZ], low(RB)], mat: m.tub, skin: false },
  ]),
  { q: [CT, T1, other([T1])[0]], mat: m.roof }, { q: [T1, T2, ...other([T2, T1])], mat: m.roof },
];
const HUB = [0, -.350, .575], GRIP = [.172, .062], ELBOW = [.33, -.47, .10], SHOULDER = [.21, -.31, -.27], SKIN = '#b98260', SHIRT = '#e9edf0';

function cabin(t) {
  const { fixed, m } = t, made = room(t, PIECES(m), { depth: .05, tint: 0xa9cbd8 });
  const L = [[.440, SILL, .80], [.34, -.250, .775], [.22, -.232, .765], [MID + .33, -.232, .765], ...other([[MID + .33, -.232, .765], [.22, -.232, .765], [.34, -.250, .775], [.440, SILL, .80]])], foot = L.map(([x], i) => i === 0 ? [.50, SILL + .002, .70] : i === 7 ? other([[.50, SILL + .002, .70]])[0] : [x, -.268, 1.13 + .29 * (1 - Math.min(1, Math.abs(x - MID) / .77))]);
  foot[0] = [.415, -.275, .875]; foot[7] = other([foot[0]])[0]; shieldTop(fixed, m, L, foot, .026);
  // window ledges, side consoles with the tiller, cup holder and map lamp
  for (const s of [1, -1]) {
    const X = x => s > 0 ? x : 2 * MID - x; box(fixed, m.console, .16, .50, 1.30, X(.50), FLOOR + .25, -.25); box(fixed, m.pad, .15, .030, 1.26, X(.495), -.535, -.25); box(fixed, m.ledge, .05, .022, 1.25, X(.555), SILL - .012, -.27);
    mesh(fixed, new THREE.CylinderGeometry(.052, .052, .018, 12), m.black, X(.48), -.485, .28); rod(fixed, m.metal, [X(.48), -.53, .28], [X(.48), -.48, .28], .010, 6); mesh(fixed, new THREE.CylinderGeometry(.036, .030, .05, 9), m.paper, X(.50), -.495, .06);
    box(fixed, m.black, .05, .05, .10, X(.47), .245, .12); rod(fixed, m.black, [X(.42), .285, .70], [X(.46), .285, .42], .010, 5);
  }
  // overhead panel: a sloping dark plate full of switches, knobs and lit squares
  place(fixed, tilt(MID, .385, .51, .09), g => {
    box(g, m.plate, .60, .030, .72, 0, 0, 0); box(g, m.reveal, .64, .040, .020, 0, -.004, .37);
    for (let r = 0; r < 7; r++) { box(g, m.black, .56, .006, .076, 0, -.017, .29 - r * .096); for (let i = 0; i < 9; i++) { const x = (i - 4) * .062, z = .29 - r * .096, k = (i * 5 + r * 3) % 7; if (k === 3) box(g, m.amber, .034, .008, .020, x, -.022, z); else if (k === 5) mesh(g, new THREE.CylinderGeometry(.014, .012, .020, 7), m.key, x, -.030, z); else if (k === 0) box(g, m.green, .034, .008, .020, x, -.022, z); else box(g, m.key, .012, .026, .012, x, -.032, z + (k % 2 ? .008 : -.008)); } }
  });
  // centre console: quadrant with the slots of the levers, radios, and the walk between the seats
  box(fixed, m.console, .36, .46, .62, MID, FLOOR + .23, .52); box(fixed, m.plate, .32, .012, .58, MID, -.584, .52); box(fixed, m.console, .30, .13, .20, MID, -.525, .72, -.18); box(fixed, m.black, .26, .012, .19, MID, -.458, .712, -.18);
  for (const s of [1, -1]) { rod(fixed, m.key, [MID + s * .145, -.50, .70], [MID + s * .145, -.40, .60], .008, 5); box(fixed, m.key, .030, .020, .050, MID + s * .145, -.395, .595); }
  for (let r = 0; r < 4; r++) { box(fixed, m.black, .28, .008, .085, MID, -.576, .56 - r * .10); for (const x of [-.10, -.05, 0, .05, .10]) box(fixed, r % 2 ? m.key : m.amber, .020, .012, .016, MID + x, -.570, .56 - r * .10); }
  // the seats in blue cloth; the door in the back wall; an extinguisher
  buildSeat(fixed, m, 0, { width: .50 }); buildSeat(fixed, m, MID * 2, { width: .50 }); for (const x of [.27, -.27, MID * 2 + .27, MID * 2 - .27]) box(fixed, m.pad, .055, .035, .32, x, -.63, -.18);
  box(fixed, m.ledge, .66, 1.36, .016, MID, -.36, BACKZ + .012); box(fixed, m.tub, .58, 1.28, .016, MID, -.37, BACKZ + .020); box(fixed, m.metal, .03, .10, .03, MID - .23, -.40, BACKZ + .035); box(fixed, m.floor, .16, .16, .010, MID, .06, BACKZ + .03);
  mesh(fixed, new THREE.CylinderGeometry(.045, .045, .26, 8), m.red, MID + .52, -.62, BACKZ + .07);
  for (const s of [1, -1]) box(fixed, m.metal, .11, .12, .02, MID * 2 + s * .14, -.965, 1.10, -.45);
  // epaulettes: four gold bars on each shoulder
  for (const s of [1, -1]) { box(fixed, m.navy, .075, .012, .13, s * .185, -.215, -.27); for (let i = 0; i < 4; i++) box(fixed, m.gold, .077, .014, .010, s * .185, -.214, -.225 - i * .022); }
  upperArms(fixed, m, ELBOW, SHOULDER, [1]); return made;
}
function controls({ group, inside, m, flood }) {
  const colors = { glove: SKIN, pad: SKIN, cuff: '#ffffff', sleeve: SHIRT };
  const yoke = buildYoke(group, inside, flood, { hub: HUB, grip: GRIP, shape: ramsHorn(m, { gx: GRIP[0], gy: GRIP[1], shaft: 0, column: .60 }), on: [1], elbow: ELBOW, colors, gain: 1.5, push: .16, others: [[MID * 2, HUB[1], HUB[2]]] });
  const T = { foot: [MID, -.66, .72], grip: [MID + .010, -.335, .655], axis: [1, .04, 0], elbow: [-.42, -.46, .10], shoulder: [-.21, -.31, -.27], thick: .019, side: -1, colors };
  const lever = buildHandle(group, inside, m, T, (g, to) => { const [, y, z] = T.grip; for (const u of [.105, .036, -.036, -.105]) { limb(g, m.metal, to([MID + u, -.60, .705]), to([MID + u, y, z]), .010, .009, 5); limb(g, m.key, to([MID + u + .024, y, z]), to([MID + u - .024, y, z]), .0185, .0185, 8); } });
  return { stick: yoke.wheel, lever, update() {}, turn(turn, nod, throttle) { yoke.turn(turn, nod); lever.rotation.x = (throttle - .5) * .36; } };
}
const LIST = LAMPS.filter(([name]) => !/MISSILE|LOCK/.test(name)), CYAN = '#58d8ff', W = '#f2f6f7', G = '#4be08a', MAG = '#ff8ae2';
const AIRLINER = {
  name: 'airliner', eye: [2.15, 13.5, SIDE], fov: 64, head: { yaw: 2.3, up: .9, down: .96, lean: .08, forward: .05 }, shield: [-.232, .765], cabin, controls,
  m: { tub: '#c3c9c7', console: '#99a2a6', coaming: '#2f3436', lip: '#565e61', roof: '#eceeea', frame: '#d3d9da', reveal: '#5d6669', ledge: '#d2d5cf', pad: '#33383b', plate: '#4b5458', seat: '#2f4159', cushion: '#4a6283', face: '#a7b0b3', floor: '#2f3439', amber: '#e8a13a', green: '#57b87c', gold: '#e2b647', navy: '#1b2436',
    suit: '#232a39', suitLight: '#2d3648', dark: '#171c27', boot: '#121214', belt: '#dcdedd', sleeve: SHIRT },
  panel: [0, -.262, .885, .16], face: [[.42, -.03], [.34, 0], other([[.34, 0]])[0], other([[.42, -.03]])[0], other([[.42, -.44]])[0], [.42, -.44]].map(p => p.slice(0, 2)),
  pilot: { board: false, pads: false, knee: [.165, -.44, .58] },
  // a short blunt nose, drawn a little higher than it is so that its top shows over the glare shield
  nose: { x: MID, sections: [[4.47, .36, -2.4, -1.62], [4.22, .80, -2.9, -.86], [3.50, 1.20, -3.2, -.50], [2.60, 1.40, -3.3, -.355], [1.80, 1.47, -3.3, -.290], [1.45, 1.47, -3.3, -.283]], tip: 1, cut: [1.9, 12.6, 18.2, -9],
    roof: (() => { const s = strips([1.50, 1.15, .4, -.36, -1.0].map(z => [[z > 1.3 ? .17 : z > 1 ? .37 : z > 0 ? .60 : .645, SILL - .012, z], [.86, -.60, z], [1.08, -1.2, z], [1.16, -2.1, z]])); return [...s, ...s.map(other)]; })(),
    draw({ dark, hoops, deck, flat }) {
      const line = material('#9aa2a6'), black = material('#1d2124'); hoops(line, [2.62, 3.5], .022, { lift: .004 }); flat(line, [deck(-.010, .010, 1.85, 3.5)]);
      for (const s of [1, -1]) { rod(dark, black, [s * .10, -.262, 1.62], [s * .62, -.262, 1.36], .010, 5); rod(dark, black, [s * .10, -.27, 1.62], [s * .06, -.33, 1.66], .010, 5); }
    } },
  build({ fixed, m, on, d, dials, panes }) {
    const S = [.070, -.140, -.345, -.545, -.800, -1.010], w = .190, h = .176, Y = -.142, z = -.010;
    on(g => {
      for (const x of S) { box(g, m.black, w + .016, h + .018, .016, x, Y, .001); }
      box(g, m.plate, .26, .055, .010, MID, -.268, .001); for (const x of [.10, .05, 0, -.05, -.10]) mesh(g, new THREE.CylinderGeometry(.010, .012, .018, 7).rotateX(Math.PI / 2), m.key, MID + x, -.268, -.010);
      box(g, m.metal, .012, .012, .07, -.655, -.135, -.03); mesh(g, new THREE.CylinderGeometry(.024, .024, .016, 10).rotateZ(Math.PI / 2), m.key, -.655, -.135, -.065);       // the gear lever with its little wheel
      for (const x of [.245, -1.185]) mesh(g, new THREE.CylinderGeometry(.050, .054, .012, 14).rotateX(Math.PI / 2), m.black, x, -.115, .002);
    });
    // autopilot panel in the edge of the glare shield, its windows live: speed, course, height
    box(fixed, m.plate, .70, .052, .060, MID, -.240, .775); box(fixed, m.plate, .37, .034, .040, .02, -.244, .772); for (let i = 0; i < 9; i++) mesh(fixed, new THREE.CylinderGeometry(.009, .010, .014, 7).rotateX(Math.PI / 2), m.key, MID + (i - 4) * .078, -.257, .741);
    const q = -.1475, mcp = (x, n, get) => { d.poly(rect(x, .0065, .074, .024), hexColor('#0d1012'), q); d.number(x, -.0020, .017, n, '#ffb53c', get, { z: q - .001 }); };
    mcp(MID + .235, 4, s => s.kmh); mcp(MID + .08, 3, s => s.course); mcp(MID - .08, 4, s => s.up > 0 ? s.up * 60 : 0); mcp(MID - .235, 5, s => s.agl);
    for (const x of S) d.poly(rect(x, Y, w, h), hexColor('#0a1420'), -.0085);
    // flight display: horizon between the speed and height tapes
    const adi = horizonPane(.100, .110, { scale: 7, sky: 0x2f8fdc, ground: 0x86562c }); adi.position.set(S[0], Y + .012, -.0095); panes.attitude = adi; const second = new THREE.Mesh(adi.geometry, adi.material); second.position.set(S[5], Y + .012, -.0095); (panes.more ||= []).push(second);
    const y = hexColor('#ffd23c');
    for (const x of [S[0], S[5]]) {
      d.bar(x + .032, Y + .012, x + .012, Y + .012, .004, y, -.012); d.bar(x - .012, Y + .012, x - .032, Y + .012, .004, y, -.012); d.poly(rect(x, Y + .012, .005, .005), y, -.012);
      for (const s of [1, -1]) { d.poly(rect(x + s * .073, Y + .012, .036, .120), hexColor('#27323c'), -.0095); for (let i = 0; i < 7; i++) d.bar(x + s * .056, Y - .036 + i * .016, x + s * .064, Y - .036 + i * .016, .0018, hexColor(W), -.011); d.poly(rect(x + s * .073, Y + .012, .038, .022), hexColor('#101418'), -.0115); }
      d.number(x + .073, Y + .0055, .013, 3, W, s => Math.min(999, s.speed), { z: -.0125 }); d.number(x - .073, Y + .0055, .0115, 4, W, s => s.agl, { z: -.0125 }); d.number(x, Y - .080, .015, 3, G, s => s.course, { z: -.0125 }); d.text('HDG', x + .036, Y - .078, .008, G, -.0125);
    }
    d.text('KM/H', S[0] + .073, Y + .078, .0065, CYAN, -.0125); d.text('M', S[0] - .073, Y + .078, .0065, CYAN, -.0125);
    // map: compass and own aircraft, the way ahead in magenta
    for (const x of [S[1], S[4]]) { const c = compass(.068, W, .013); c.position.set(x, Y - .004, -.0105); panes.compass.push(c); d.bar(x, Y + .010, x, Y + .060, .0028, hexColor(MAG), -.0115); ownship(d, x, Y - .004, .011, W, -.012); }
    // four engines: bars and a figure each; the second middle screen: a picture of the aircraft with flaps and wheels
    for (let i = 0; i < 4; i++) { const x = S[2] + .063 - i * .042; for (let k = 0; k < 9; k++) d.lamp(rect(x, Y - .035 + k * .0125, .020, .0095), k > 7 ? '#ff9a3c' : G, '#1c2c30', s => s.throttle * 9 > k + .1, -.0105); d.number(x, Y + .066, .011, 3, W, s => s.throttle * 100, { z: -.0115 }); }
    d.text('N', S[2] + .078, Y - .066, .010, CYAN, -.0115); d.text('THRUST', S[2] - .008, Y - .066, .010, CYAN, -.0115);
    const px = S[3], L = (a, b, c, e, t = .0032) => d.bar(px + a, Y + b, px + c, Y + e, t, hexColor(W), -.0115); for (const s of [1, -1]) { L(s * .008, .060, s * .008, -.050); L(s * .008, .024, s * .062, -.012); L(s * .062, -.012, s * .062, -.020); L(s * .062, -.020, s * .008, -.004); L(s * .008, -.040, s * .026, -.054); L(s * .026, -.054, s * .004, -.052); L(s * .008, .060, 0, .070); d.lamp(rect(px + s * .030, Y - .020, .030, .007), '#ffb53c', '#25323a', t => t.flaps, -.0115); d.lamp(rect(px + s * .016, Y - .076, .016, .012), G, '#25323a', t => t.gear, -.0115); }
    d.lamp(rect(px, Y - .076, .010, .012), G, '#25323a', t => t.gear, -.0115); d.text('GEAR', px + .056, Y - .081, .009, CYAN, -.0115);
    dial(d, dials, .245, -.115, .046, s => .5 + s.up / 60, { ticks: 8 }); dial(d, dials, -1.185, -.115, .046, s => .5 + s.up / 60, { ticks: 8 });
    words(d, LIST, .150, -.003, .064, .020, -.139);
  },
};
export const airlinerSeat = paint => seat(AIRLINER, paint);
