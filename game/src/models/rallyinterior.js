// The rally car from the driver's seat: a bare painted shell with a white roll cage that follows the pillars, a suede
// wheel, a tall gear lever and the hydraulic handbrake beside it, a co-driver's bucket seat with pace notes, trip meter
// and stage clock, and mud on the floor and the edges of the windscreen.
import * as THREE from 'three';
import { mesh, box, rod } from './truckbikeparts.js';
import { Display, setNumber } from './dashdisplay.js';
import { createHands } from './hands.js';
import { limb, linings, seatedBody } from './cabinkit.js';
import { C, disc, mirrorOf, framedMirror, onPanel, palette, rimMesh, rimOf, seat, seatView, shell, slab, unitWords, upperArms } from './carcabin.js';

const EYE = [.39, .795, -.26], HEAD = { yaw: 2.3, up: .8, down: .96, lean: .10, forward: .07 };
const WHEEL = { at: [.39, .535, .245], tilt: .30, a: .152, n: 2, tube: .0135 }, PANEL = { at: [.39, .540, .455], tilt: .26 };
const TRIP = [-.330, .020, -.024];                                         // trip meter's middle, on the instrument panel
const ZS = { cowl: .80, top: .08, posts: [[-.25, -.33]], glassEnd: -1.02, roofEnd: -1.44, tail: -1.60 }, X = .815, FLOOR = -.27;

export function buildRallyInterior(ud, paint, model) {
  const fixed = new THREE.Group(), roof = new THREE.Group(), soft = new THREE.Group(), column = new THREE.Group(), controls = new THREE.Group(), at = ud.section;
  const m = palette({ roof: '#a9afb4', rail: '#8d949a', post: '#9aa1a7', pad: '#2f3237', carbon: '#3c4046', trunk: '#70767c', floor: '#8b9197', cloth: '#24272c', insert: '#4b5058', shellBack: '#c02d25', dark: '#24262a', black: '#0e1013', metal: '#aeb5bb',
    cage: '#e2e5e6', mud: '#7a5532', mud2: '#5e3f24', splash: '#ffd196', paper: '#ece6d2', red: '#c9342a', yellow: '#f0b92c', suit: '#2b4678', boot: '#191b1e', belt: '#c9342a' });
  const { pane, inn } = shell(fixed, roof, m, { at, eye: EYE, zs: ZS, X, floor: FLOOR, foot: .70, well: { z: -.63, x: .585, y: .375 }, dash: [.66, .474], bands: [[.16, paint], [.13, m.metal], [FLOOR, m.carbon]], post: .014 });
  // dash: one flat black shelf with a square edge, open underneath, the cage's bar in front of it
  slab(fixed, m.pad, [[.67, .474], [.40, .488], [.375, .478], [.380, .425], [.67, .40]], -X, X);
  slab(fixed, m.carbon, [[.67, .40], [.420, .425], [.440, .33], [.67, .30]], -X, X);
  // instrument box right ahead
  const [px, py, pz] = PANEL.at;
  box(fixed, m.dark, .272, .128, .060, px, py, pz + .042, PANEL.tilt); box(fixed, m.pad, .30, .012, .125, px, py + .071, pz + .004, -.06); box(fixed, m.dark, .10, .10, .05, px, py - .10, pz + .06);
  // middle: switch plate turned to the driver, with guarded toggles and the red master switch
  box(fixed, m.carbon, .30, .165, .022, .01, .425, .392, .30); box(fixed, m.metal, .31, .006, .028, .01, .508, .418, .30);
  for (let i = 0; i < 6; i++) { const x = .115 - i * .042; box(fixed, i % 3 ? m.dark : m.yellow, .026, .030, .010, x, .388, .369, .30); rod(fixed, m.metal, [x, .388, .366], [x, .404, .344], .0045, 5); }
  for (const [x, mat] of [[.090, m.red], [.045, m.metal], [0, m.metal]]) disc(fixed, mat, .014, [x, .343, .355], .3, 8, .016);
  disc(fixed, m.red, .024, [-.085, .347, .356], .3, 8, .020); box(fixed, m.metal, .010, .040, .010, -.085, .345, .343, .3);
  // trip meter and stage clock on the co-driver's side of it, on a bracket
  box(fixed, m.dark, .212, .092, .040, ...onPanel(PANEL, TRIP[0], TRIP[1], TRIP[2] + .023), PANEL.tilt); box(fixed, m.metal, .05, .06, .03, PANEL.at[0] + TRIP[0], .495, .47);
  // pace notes: a ring-bound pad on a board, big enough to glance at
  { const board = new THREE.Group(), put = o => { o.updateMatrix(); o.applyMatrix4(turn); fixed.add(o); }, turn = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(.62, -.20, 0, 'YXZ')).setPosition(-.172, .540, .405).scale(new THREE.Vector3(.86, .86, .86));
    box(board, m.metal, .275, .195, .008, 0, 0, .006); box(board, m.paper, .245, .170, .006, 0, -.004, 0); for (let i = 0; i < 9; i++) box(board, m.dark, .008, .016, .012, .108 - i * .027, .084, -.003);
    const ink = new Display(); [['L', 4], ['R', 3], ['L', 5]].forEach(([ch, n], i) => { const y = .038 - i * .050; ink.word(ch, .098, y, .030, C('#000'), -.0045); const g = ink.digit(.052, y, .030, C('#000'), C('#000'), -.0045); for (const [k, h] of Object.entries(g.s)) if (!{ 4: 'fgbc', 3: 'abgcd', 5: 'afgcd' }[n].includes(k)) for (let v = h[0] * 3; v < (h[0] + h[1]) * 3; v++) ink.p[v] = 0; ink.bar(.020, y + .004, -.030 - i * .012, y + .022, .0045, C('#000'), -.0045); ink.bar(-.050, y + .013, -.094, y + .013, .0045, C('#000'), -.0045); });
    const pos = []; for (let i = 0; i < ink.p.length; i += 9) if (Math.hypot(ink.p[i], ink.p[i + 1], ink.p[i + 2]) > 1e-9) pos.push(...ink.p.slice(i, i + 9)); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals(); mesh(board, g, m.black);
    for (const o of [...board.children]) put(o); }
  // tunnel with the tall gear lever and the long handbrake, both a hand away from the wheel
  slab(fixed, m.metal, [[.70, .06], [.10, -.02], [-1.0, -.06], [-1.0, FLOOR], [.70, FLOOR]], -.10, .10);
  box(fixed, m.dark, .13, .05, .17, .04, .02, .25); rod(fixed, m.metal, [.050, .03, .27], [.004, .500, .345], .012, 6); mesh(fixed, new THREE.IcosahedronGeometry(.031, 1), m.yellow, .003, .526, .349); limb(fixed, m.dark, [.050, .03, .27], [.038, .15, .29], .045, .018, 6);
  rod(fixed, m.metal, [-.060, .02, .22], [-.045, .32, .275], .014, 6); limb(fixed, m.red, [-.045, .32, .275], [-.032, .490, .305], .021, .019, 7); limb(fixed, m.dark, [-.032, .490, .305], [-.031, .506, .308], .024, .024, 7);
  // roll cage: along the pillars, round the roof, crosses in the doors and behind the seats. Nothing crosses the glass ahead.
  const tube = (a, b, r = .021) => limb(b[1] > .5 ? roof : fixed, m.cage, a, b, r, r, 6), roofY = .845;
  for (const s of [1, -1]) {
    const P = (z, dx = .030, dy = .028) => { const a = inn(z, 'G', s), b = inn(z, 'R', s); return [(a[0] + b[0]) / 2 - s * dx, (a[1] + b[1]) / 2 - dy, z]; }, foot = [s * .775, .10, .64], knee = P(.70), top = [s * .665, .872, .035], back = [s * .665, roofY + .015, -.44];
    tube(foot, knee); tube(knee, top, .016); tube(top, back); tube(back, [s * .725, .43, -.44]); tube([s * .725, .43, -.44], [s * .745, FLOOR, -.44]);
    tube([s * .775, .33, .60], [s * .755, -.08, -.42], .018); tube([s * .775, -.06, .60], [s * .755, .33, -.42], .018); tube(back, [s * .54, .40, -1.36], .019);
    for (const q of [knee, top, back]) mesh(roof, new THREE.IcosahedronGeometry(.027, 0), m.cage, ...q);
    if (s > 0) { tube(top, [-top[0], top[1], top[2]], .016); tube(back, [-back[0], back[1], back[2]]); tube([back[0], .46, -.44], [-back[0], .46, -.44], .018); tube([s * .54, .40, -1.36], [-.54, .40, -1.36], .018); }
    tube(back, [-s * .725, -.10, -.455], .018);
    // doors: pull strap, window slider, net pocket with a bottle
    box(fixed, m.red, .010, .020, .16, s * (X - .012), .30, .02); box(fixed, m.dark, .02, .17, .36, s * (X - .012), -.16, .16);
    seat(fixed, { cloth: m.cloth, insert: s > 0 ? m.insert : m.insert, dark: m.metal }, [s * .39, .07, -.60], { base: .16, tall: .66, w: .50, wings: .09, head: false });
    box(fixed, m.shellBack, .40, .60, .02, s * .39, .37, -.79, -.24);
    for (const e of [1, -1]) { box(fixed, m.cloth, .055, .19, .17, s * .39 + e * .16, .71, -.655, -.24); if (s < 0) box(fixed, m.belt, .050, .50, .008, -.39 + e * .085, .36, -.612, -.24); }
  }
  // vent in the roof, lamp on a stalk for the notes, extinguisher, spare wheel in the back
  box(fixed, m.dark, .30, .030, .20, 0, .899, -.10); for (const z of [-.14, -.08, -.02]) box(fixed, m.metal, .26, .010, .014, 0, .882, z - .02, .5);
  limb(fixed, m.red, [-.13, .02, -.56], [.13, .02, -.56], .055, .055, 9); box(fixed, m.black, .03, .06, .05, .15, .04, -.56);
  { const w = mesh(fixed, new THREE.CylinderGeometry(.31, .31, .20, 14), m.black, 0, -.13, -1.16); w.rotation.z = .02; mesh(fixed, new THREE.CylinderGeometry(.19, .19, .21, 10), m.yellow, 0, -.13, -1.16); }
  // mud: clods on the floor plates and splashes round the edge of the windscreen
  for (const [x, z, r] of [[.42, .32, .10], [.28, .45, .08], [.52, .50, .07], [-.40, .35, .12], [-.30, .52, .08], [-.52, .16, .07], [.34, .12, .06]]) { const q = mesh(fixed, new THREE.IcosahedronGeometry(r, 0), x > 0 ? m.mud : m.mud2, x, FLOOR + .004, z); q.scale.set(1.2, .12, .8); q.rotation.y = x * 9; }
  { const a = z => at(z), on = (x, z) => { const f = a(z), k = Math.min(1, Math.abs(x) / f.xR); return [x, f.yC + (f.yR - f.yC) * k - .010, z]; }, splash = [];
    for (const [x, z, r, n] of [[.80, .74, .050, 7], [.72, .72, .040, 6], [.60, .73, .030, 6], [.55, .655, .016, 5], [.47, .72, .022, 5], [-.80, .73, .060, 7], [-.70, .70, .050, 6], [-.56, .70, .040, 7], [-.62, .56, .024, 6], [-.42, .72, .046, 7], [-.36, .62, .024, 6], [-.27, .70, .030, 7], [-.22, .60, .012, 5], [-.12, .73, .026, 6], [-.44, .52, .016, 5], [-.50, .44, .012, 5], [-.30, .53, .010, 5], [-.55, .16, .024, 6], [-.44, .13, .014, 5]])
      splash.push(Array.from({ length: n }, (_, i) => { const t = i / n * 2 * Math.PI, q = r * (.75 + .45 * Math.abs(Math.sin(t * 2.3 + x * 11))); return on(Math.max(-.83, Math.min(.83, x + Math.cos(t) * q)), Math.min(.785, z + Math.sin(t) * q * .85)); }));
    linings(fixed, m.splash, EYE, splash); }
  // you, belted in
  seatedBody(fixed, { suit: m.suit, dark: m.dark, boot: m.boot, belt: m.belt }, { x: EYE[0], hip: [.10, .15, -.45], knee: [.135, .24, .04], ankle: [.095, -.115, .46], toe: [.085, -.08, .59], chest: [.55, -.45], width: .18 });
  upperArms(fixed, m.suit, EYE[0], [.235, .385, -.195], [.19, .56, -.42]);
  rod(fixed, m.metal, [WHEEL.at[0], WHEEL.at[1] - .012, WHEEL.at[2] + .02], [px, py - .13, pz + .10], .022, 6);
  for (const s of [1, -1]) box(fixed, m.carbon, .050, .085, .005, WHEEL.at[0] + s * .105, WHEEL.at[1] + .020, WHEEL.at[2] + .045, WHEEL.tilt);     // shift paddles
  for (const x of [.28, .39, .49]) { box(fixed, m.metal, .065, .085, .010, x, -.09, .63, -.4); rod(fixed, m.metal, [x, -.06, .64], [x, .16, .68], .007, 5); }

  // wheel: flat, suede, a yellow mark at the top, three bare metal spokes
  column.position.set(...WHEEL.at); column.rotation.x = WHEEL.tilt; column.add(controls);
  const suede = palette({ s: '#3b3d42' }).s; rimMesh(controls, suede, WHEEL, 9 / 32, 1 + 7 / 32); rimMesh(controls, m.yellow, { ...WHEEL, tube: WHEEL.tube * 1.03 }, 7 / 32, 9 / 32);
  for (const t of [0, Math.PI, -Math.PI / 2]) { const c = Math.cos(t), n = Math.sin(t), q = box(controls, m.metal, WHEEL.a - .02, .030, .005, c * WHEEL.a * .55, n * WHEEL.a * .55, .010); q.rotation.z = t; for (const k of [.075, .110]) disc(controls, m.black, .0085, [c * k, n * k, .0065], 0, 6, .004); }
  mesh(controls, new THREE.CylinderGeometry(.044, .048, .030, 8).rotateX(Math.PI / 2), m.dark, 0, 0, 0); disc(controls, m.yellow, .020, [0, 0, -.017], 0, 8, .004);
  for (const s of [1, -1]) disc(controls, s > 0 ? m.red : m.metal, .009, [s * .062, -.030, .006], 0, 7, .014);
  const hands = createHands({ rim: rimOf(WHEEL), elbows: [[.235, -.27, -.33], [-.235, -.27, -.33]], thick: WHEEL.tube, colors: { glove: '#e9b93a', pad: '#22252a', sleeve: '#2b4678', cuff: '#d7dbe0' } });

  // read-outs: shift lamps along the top, the gear huge in the middle, speed left and engine speed as a bar
  const d = new Display(), white = C('#eef4f8'), off = C('#13181c'), amber = C('#ffb02e'), red = C('#ff3b2c'), green = C('#3dff7c'), dull = C('#8b98a5'), lit = 14, revs = [];
  d.poly([[-.126, -.054], [.126, -.054], [.126, .054], [-.126, .054]], C('#070a0d'), .004);
  for (let i = 0; i < lit; i++) { const x = .112 - i * .0172, on = i < 6 ? green : i < 10 ? amber : red; revs.push({ h: d.poly([[x - .006, .034], [x + .006, .034], [x + .006, .046], [x - .006, .046]], off), on, off, lit: false }); }
  const gear = d.digit(0, -.044, .066, amber, C('#15110a')), speed = [0, 1, 2].map(i => d.digit(.0985 - i * .0265, -.030, .036, white, off)), arrow = s => d.poly([[s * .048, .014], [s * .034, .022], [s * .034, .006]], off, -.001), lamp = d.poly([[-.112, .012], [-.092, .012], [-.092, .022], [-.112, .022]], off);
  const words = unitWords(.098, -.047, .0105, dull, 0, .006);
  d.word('RPM', -.052, -.047, .0105, dull); const rpm = [0, 1].map(i => d.digit(-.060 - i * .0255, -.030, .034, white, off));
  // trip meter (km) over the stage clock, red numbers
  const T = TRIP, dim = C('#240a08'), trip = [0, 1, 2, 3].map(i => d.digit(T[0] + .018 - i * .0225 - (i > 1 ? .006 : 0), T[1] + .006, .029, red, dim, T[2])), clock = [0, 1, 2, 3].map(i => d.digit(T[0] + .018 - i * .0225 - (i > 1 ? .006 : 0), T[1] - .034, .029, amber, dim, T[2]));
  d.poly([[T[0] + .100, T[1] - .040], [T[0] - .100, T[1] - .040], [T[0] - .100, T[1] + .042], [T[0] + .100, T[1] + .042]], C('#070a0d'), T[2] + .002);
  const dot = (x, y, c) => d.poly([[x - .002, y - .002], [x + .002, y - .002], [x + .002, y + .002], [x - .002, y + .002]], c, T[2]); dot(T[0] - .0175, T[1] + .008, red); dot(T[0] - .0175, T[1] - .014, amber); dot(T[0] - .0175, T[1] - .026, amber); d.word('TRIP', T[0] + .092, T[1] + .014, .010, dull, T[2]); d.word('TIME', T[0] + .092, T[1] - .026, .010, dull, T[2]);
  const line = palette({ a: '#ff5a3a', b: '#ffd27a' }); for (let i = 0; i < 6; i++) box(soft, line.a, .014, .003, .002, .115 - i * .042, .4075, .372); box(soft, line.b, .24, .003, .003, -.47, .613, .455);
  let way = 0, time = 0, shownWay = -1, shownTime = -1, shownRpm = -1;
  return seatView({ ud, model, eye: EYE, pitch: .075, head: HEAD, fov: 60, pane, fixed, roof, roofColour: m.roof.color, soft, column, controls, hands, lock: 1.72, d, panel: PANEL, speed, gear, words, revs, rim: WHEEL, arrows: { 1: arrow(1), [-1]: arrow(-1) }, lamp,
    mirrorAt: [0, .84, -1.0], mirrors: [{ corners: framedMirror(fixed, m.black, EYE, [.085, .800, .215], .175, .048, [.085, .862, .205]), at: 0, half: 15, v: [.16, .86] }, { corners: mirrorOf(ud, 1, .968, 1.112, .531, .609, .586), at: -25, half: 10 }, { corners: mirrorOf(ud, -1, .968, 1.112, .531, .609, .586), at: 25, half: 10 }],
    skin: (x, y, z) => Math.abs(x) > .755 || z > .60 && y > .2,
    extra(v, env, d, dt) {
      way += v.vel.length() * dt / 1000; time += dt; const w = Math.floor(way * 100) % 10000, t = Math.floor(time) % 6000, r = Math.min(99, Math.round((env.engine?.rpm || 0) / 100));
      if (w !== shownWay) { shownWay = w; for (let i = 3, n = w; i >= 0; i--) { d.setDigit(trip[i], n % 10); n = Math.floor(n / 10); } }
      if (t !== shownTime) { shownTime = t; let n = Math.floor(t / 60) * 100 + t % 60; for (let i = 3; i >= 0; i--) { d.setDigit(clock[i], n % 10); n = Math.floor(n / 10); } }
      if (r !== shownRpm) { shownRpm = r; setNumber(d, rpm, r); }
    } });
}
