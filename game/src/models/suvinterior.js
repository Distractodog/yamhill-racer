// The SUV from the driver's seat: you sit high over a broad hood. An upright, chunky dash in two leathers with grab
// handles, a big screen with compass and height above the sea, a thick wheel, handles on the pillars, five seats.
import * as THREE from 'three';
import { mesh, box, rod } from './truckbikeparts.js';
import { Display, setNumber } from './dashdisplay.js';
import { seatForm } from './vehiclelook.js';
import { createHands } from './hands.js';
import { limb, seatedBody } from './cabinkit.js';
import { C, dialFace, disc, doorMirror, framedMirror, needleMesh, onPanel, palette, rimMesh, rimOf, seat, seatView, shell, slab, unitWords, upperArms } from './carcabin.js';

const EYE = [.47, .930, .000], HEAD = { yaw: 2.3, up: .8, down: .96, lean: .14, forward: .07 };
const WHEEL = { at: [.47, .632, .515], tilt: .34, a: .176, b: .166, n: 2.3, tube: .0160 }, PANEL = { at: [.47, .636, .722], tilt: .27 };
const SCREEN = [-.415, .030, -.080];                                       // the big screen's middle, on the dials' panel
const ZS = { cowl: .98, top: .40, posts: [[-.20, -.30], [-1.00, -1.12]], glassEnd: -1.78, roofEnd: -1.95, tail: -2.07 }, X = 1.00, FLOOR = -.44;

export function buildSuvInterior(ud, paint, model) {
  const fixed = new THREE.Group(), roof = new THREE.Group(), soft = new THREE.Group(), column = new THREE.Group(), controls = new THREE.Group();
  const m = palette({ roof: '#d2c8b4', rail: '#a99e8a', post: '#c2b7a2', pad: '#4b3a2f', lower: '#c09a6c', trunk: '#55504a', floor: '#3f3c39', cloth: '#b98f60', insert: '#d8b88c', dark: '#2b2b2d', black: '#101214', metal: '#b4b6b6', wood: '#7a5233',
    suit: '#4f6047', boot: '#5b3d26', belt: '#33322f', leather: '#3a2c23' });
  const { pane, inn } = shell(fixed, roof, m, { at: ud.section, eye: EYE, zs: ZS, X, floor: FLOOR, foot: .90, well: { z: -.86, x: .84, y: .36 }, dash: [.86, .560], bands: [[.36, m.pad], [.06, m.lower], [FLOOR, m.pad]], post: .030 });
  // dash: a tall upright face, dark leather over tan, with a wooden beam and square vents
  slab(fixed, m.pad, [[.87, .560], [.70, .580], [.605, .578], [.580, .560], [.580, .535], [.87, .50]], -X, X);
  slab(fixed, m.lower, [[.87, .50], [.590, .535], [.600, .30], [.64, .16], [.87, .16]], -X, X);
  slab(fixed, m.lower, [[.668, .584], [.612, .588], [.574, .566], [.574, .538], [.668, .54]], -X, X); box(fixed, m.wood, X * 2, .008, .016, 0, .583, .674);
  box(fixed, m.wood, X * 2, .034, .014, 0, .508, .588); box(fixed, m.metal, X * 2, .006, .016, 0, .488, .588);
  for (const x of [-.40, -.84]) box(fixed, m.metal, .030, .075, .030, x, .425, .585); rod(fixed, m.dark, [-.40, .420, .555], [-.84, .420, .555], .017, 6);     // passenger's grab bar
  for (const x of [.88, .165, -.165, -.93]) { box(fixed, m.metal, .105, .080, .02, x, .500, .577); box(fixed, m.black, .090, .066, .02, x, .500, .573); for (const y of [-.011, .011]) box(fixed, m.metal, .088, .005, .008, x, .500 + y, .562); }
  // instrument hood: square and solid
  const [px, py, pz] = PANEL.at;
  slab(fixed, m.pad, [[pz + .13, py - .10], [pz + .11, py + .040], [pz + .03, py + .084], [pz - .055, py + .084], [pz - .055, py + .070], [pz + .025, py + .070], [pz + .06, py - .10]], px - .195, px + .195);
  for (const s of [1, -1]) slab(fixed, m.pad, [[pz + .12, py - .10], [pz + .105, py + .038], [pz + .03, py + .081], [pz - .050, py + .081], [pz - .020, py - .10]], px + s * .195 - .011, px + s * .195 + .011);
  box(fixed, m.black, .38, .155, .012, px, py, pz + .016, PANEL.tilt);
  // the middle: a big screen in a frame, a row of fat knobs, the tall console with two grab handles
  box(fixed, m.dark, .33, .180, .034, ...onPanel(PANEL, SCREEN[0], SCREEN[1], .0185 + SCREEN[2]), PANEL.tilt); box(fixed, m.metal, .334, .006, .038, ...onPanel(PANEL, SCREEN[0], SCREEN[1] + .092, .0185 + SCREEN[2]), PANEL.tilt);
  box(fixed, m.dark, .30, .085, .03, 0, .400, .600, -.03); for (const x of [-.105, -.035, .035, .105]) { disc(fixed, m.metal, .026, [x, .405, .577], 0, 8, .034); box(fixed, m.dark, .006, .034, .010, x, .405, .558); }
  slab(fixed, m.pad, [[.66, .34], [.57, .335], [.40, .16], [-.50, .15], [-.50, FLOOR], [.60, FLOOR]], -.165, .165); slab(fixed, m.lower, [[.555, .325], [.395, .168], [-.06, .163], [-.06, .152], [.40, .152], [.555, .30]], -.135, .135);
  for (const s of [1, -1]) { rod(fixed, m.metal, [s * .180, .365, .585], [s * .180, .200, .39], .015, 6); for (const [y, z] of [[.350, .57], [.210, .405]]) box(fixed, m.dark, .05, .03, .03, s * .168, y, z); }
  box(fixed, m.dark, .075, .05, .10, .02, .185, .27); rod(fixed, m.metal, [.02, .20, .27], [.02, .285, .245], .014, 6); box(fixed, m.leather, .055, .060, .070, .02, .315, .235); box(fixed, m.metal, .057, .008, .072, .02, .335, .232);
  box(fixed, m.cloth, .27, .075, .36, 0, .215, -.28); for (const x of [-.055, .055]) disc(fixed, m.black, .040, [x - .01, .166, .095], Math.PI / 2, 6);
  for (const s of [1, -1]) {
    // doors: broad armrest, upright pull handle, big loudspeaker, map pocket, strip of your paint
    box(fixed, m.cloth, .11, .060, .60, s * (X - .055), .315, .04); box(fixed, m.metal, .030, .15, .030, s * (X - .035), .40, .40); box(fixed, m.dark, .04, .014, .14, s * (X - .06), .350, .20);
    box(fixed, paint, .010, .030, .98, s * (X - .003), .400, .30); box(fixed, m.pad, .035, .17, .56, s * (X - .018), -.20, .20); const q = disc(fixed, m.dark, .082, [s * (X - .004), -.02, .62], 0, 12); q.rotation.set(0, Math.PI / 2, 0);
    // handles on the pillars and over the doors, visors, belts
    const on = (z, up) => { const a = inn(z, 'G', s), b = inn(z, 'R', s); return [(a[0] + b[0]) / 2 - s * .032 * up, (a[1] + b[1]) / 2 - .038 * up, z]; }; limb(fixed, m.leather, on(.72, 1), on(.54, 1), .012, .012, 6); for (const z of [.72, .54]) limb(fixed, m.leather, on(z, 1), on(z, .3), .014, .016, 6);
    for (const z of [-.02, -.70]) { rod(fixed, m.dark, [s * .905, .955, z - .10], [s * .905, .955, z + .10], .012, 5); for (const e of [1, -1]) box(fixed, m.dark, .03, .03, .018, s * .915, .965, z + e * .10); }
    box(roof, m.post, .38, .012, .15, s * .46, 1.028, .27, .03); box(fixed, m.belt, .050, .42, .006, s * .935, .74, -.25); limb(fixed, m.metal, [s * .94, .935, -.25], [s * .92, .935, -.25], .024, .024, 8);
    seat(fixed, { cloth: m.cloth, insert: m.insert, dark: m.dark }, [s * .47, .175, -.40], { w: .54, tall: .62, base: .26 });
    seat(fixed, { cloth: m.cloth, insert: m.insert, dark: m.dark }, [s * .44, .16, -1.36], { w: .62, tall: .58 });
  }
  box(fixed, m.pad, .92, .012, .62, 0, 1.032, -.42); box(fixed, m.dark, .84, .012, .54, 0, 1.028, -.42);      // glass roof with its blind shut
  box(fixed, m.dark, .20, .020, .13, 0, 1.030, .10); for (const x of [-.05, .05]) box(fixed, m.insert, .05, .008, .06, x, 1.017, .10);
  // you
  seatedBody(fixed, { suit: m.suit, dark: m.dark, boot: m.boot, belt: m.belt }, { x: EYE[0], hip: [.105, .25, -.20], knee: [.145, .325, .31], ankle: [.10, -.20, .66], toe: [.09, -.22, .80], chest: [.655, -.19], width: .185 });
  upperArms(fixed, m.suit, EYE[0], [.245, .455, .09], [.195, .66, -.16]);
  rod(fixed, m.dark, [WHEEL.at[0], WHEEL.at[1] - .012, WHEEL.at[2] + .02], [px, py - .13, pz + .02], .036, 6);
  for (const s of [1, -1]) box(fixed, m.dark, .12, .016, .016, WHEEL.at[0] + s * .115, WHEEL.at[1] - .006, WHEEL.at[2] + .060).rotation.z = s * .12;
  for (const [x, w] of [[.38, .07], [.50, .09]]) box(fixed, m.metal, w, .09, .014, x, -.18, .84, -.4);

  // wheel: thick, two-colour, four spokes and a broad pad
  column.position.set(...WHEEL.at); column.rotation.x = WHEEL.tilt; column.add(controls);
  rimMesh(controls, m.leather, WHEEL, 0, 1); rimMesh(controls, m.cloth, { ...WHEEL, tube: WHEEL.tube * 1.04 }, 7 / 32, 9 / 32 + .0001);
  if (!seatForm('centre', controls, { rim: rimOf(WHEEL), hub: [.074, .060], y: -.004, spokes: [.08, Math.PI - .08, -Math.PI * .34, -Math.PI * .66], wide: .018, pad: m.leather, metal: m.metal, dark: m.black, keys: [[.08, .106, [m.dark, m.metal]], [Math.PI - .08, .106, [m.dark, m.metal]]] })) {
  for (const s of [1, -1]) { const u = box(controls, m.leather, .115, .036, .018, s * .108, .010, .006); u.rotation.z = s * .10; const l = box(controls, m.metal, .125, .022, .012, s * .078, -.085, .010); l.rotation.z = -s * .92 + Math.PI; box(controls, m.metal, .034, .020, .006, s * .100, .010, -.006); }
  const hub = mesh(controls, new THREE.CylinderGeometry(.070, .078, .036, 6).rotateX(Math.PI / 2).rotateZ(Math.PI / 6), m.leather, 0, -.004, -.004); hub.scale.y = .80; box(controls, m.metal, .050, .016, .006, 0, 0, -.025);
  }
  const hands = createHands({ rim: rimOf(WHEEL), elbows: [[.245, -.29, -.34], [-.245, -.29, -.34]], thick: WHEEL.tube, colors: { glove: '#8a5f3a', pad: '#5f3f26', sleeve: '#4f6047', cuff: '#8f8a63' } });

  // square dials with a tall number between them
  const d = new Display(), white = C('#fff6e6'), off = C('#171513'), amber = C('#ffb765'), dull = C('#a79a86'), R = .054, DX = .118;
  dialFace(d, DX, 0, R, { n: 7, sub: 1, ink: white, ring: C('#b4a488') }); dialFace(d, -DX, 0, R, { n: 6, sub: 1, red: 5, ink: white, ring: C('#b4a488') });
  const speed = [0, 1, 2].map(i => d.digit(.0235 - i * .0235, .004, .032, white, off, -.002)), gear = d.digit(-DX, -.044, .020, amber, C('#0b0f13'), -.004);
  const arrow = s => d.poly([[s * .040, -.050], [s * .024, -.041], [s * .024, -.059]], off, -.003), lamp = d.poly([[-.012, -.054], [.012, -.054], [.012, -.045], [-.012, -.045]], off, -.003);
  const words = unitWords(.019, -.020, .0105, dull, -.003, .003);
  // the big screen: compass at the left as read, height above the sea and how far the car leans, in degrees, at the right
  const S = SCREEN, scr = (pts, c, z = 0) => d.poly(pts.map(([x, y]) => [S[0] + x, S[1] + y]), C(c), S[2] - z);
  scr([[-.152, -.078], [.152, -.078], [.152, .078], [-.152, .078]], '#16211f'); scr([[-.146, .060], [.146, .060], [.146, .074], [-.146, .074]], '#24413b', .001);
  const CX = S[0] + .078, CY = S[1] - .010; d.poly(Array.from({ length: 20 }, (_, i) => [CX + Math.sin(i / 10 * Math.PI) * .056, CY + Math.cos(i / 10 * Math.PI) * .056]), C('#22463e'), S[2] - .001); d.poly([[CX - .010, CY - .014], [CX, CY + .022], [CX + .010, CY - .014]], amber, S[2] - .004);
  const high = [0, 1, 2, 3].map(i => d.digit(S[0] - .032 - i * .024, S[1] + .006, .034, white, C('#16211f'), S[2] - .002)); d.word('ALT', S[0] - .024, S[1] + .046, .0095, dull, S[2] - .002); d.word('M', S[0] - .128, S[1] + .012, .0095, dull, S[2] - .002);
  const card = new Display(); 'NESW'.split('').forEach((ch, i) => { const a = i * Math.PI / 2; card.word(ch, -Math.sin(a) * .043 + .0045, Math.cos(a) * .043 - .0065, .013, i ? white : C('#ff6a4a')); }); for (let i = 0; i < 24; i++) if (i % 6) { const a = i * Math.PI / 12; card.bar(-Math.sin(a) * .046, Math.cos(a) * .046, -Math.sin(a) * .052, Math.cos(a) * .052, .002, dull); }
  const rose = card.build(new THREE.MeshBasicMaterial({ vertexColors: true })); rose.name = 'compass'; rose.position.set(CX, CY, S[2] - .003);
  const lean = [0, 1].map(i => d.digit(S[0] - .080 - i * .024, S[1] - .052, .034, amber, C('#16211f'), S[2] - .002)), mark = s => d.poly([[S[0] - .056 + s * .024, S[1] - .036], [S[0] - .056 + s * .010, S[1] - .026], [S[0] - .056 + s * .010, S[1] - .046]], off, S[2] - .002), sides = { 1: mark(1), [-1]: mark(-1) }; d.word('LEAN', S[0] - .024, S[1] - .012, .0095, dull, S[2] - .002);
  const line = palette({ a: '#ffca8a' }); box(soft, line.a, 1.98, .003, .003, 0, .4835, .578); for (const s of [1, -1]) box(soft, line.a, .003, .004, .60, s * (X - .003), .352, .04); for (const x of [-.105, -.035, .035, .105]) box(soft, line.a, .003, .014, .003, x, .414, .5515);
  let shownHigh = -1, shownLean = NaN; const f = new THREE.Vector3(), up = new THREE.Vector3();
  const view = seatView({ ud, model, eye: EYE, pitch: .085, head: HEAD, fov: 60, pane, fixed, roof, roofColour: m.roof.color, soft, column, controls, hands, lock: 1.72, d, panel: { at: [PANEL.at[0], PANEL.at[1] - .005, PANEL.at[2]], tilt: PANEL.tilt }, speed, gear, words, rim: WHEEL,
    needles: [{ mesh: needleMesh(DX, 0, R, '#ff9a3a'), show: 'speed', full: 700 }, { mesh: needleMesh(-DX, 0, R, '#ff9a3a'), show: 'revs' }], arrows: { 1: arrow(1), [-1]: arrow(-1) }, lamp,
    mirrorAt: [0, .98, -1.4], mirrors: [{ corners: framedMirror(fixed, m.black, EYE, [.185, .942, .465], .172, .052, [.185, .998, .46]), at: 0, half: 15, v: [.16, .86] }, { corners: doorMirror(1, 1.195, 1.376, .578, .687, .781), at: -25, half: 10 }, { corners: doorMirror(-1, 1.195, 1.376, .578, .687, .781), at: 25, half: 10 }],
    skin: (x, y, z) => Math.abs(x) > .93 || y > .96 || z > .80 && y > .2,
    extra(v) {
      const q = v.renderQuat; if (!q) return; f.set(0, 0, 1).applyQuaternion(q); up.set(1, 0, 0).applyQuaternion(q);
      rose.rotation.z = -Math.atan2(f.x, -f.z);
      const a = Math.round(Math.asin(Math.max(-1, Math.min(1, up.y))) * 57.3); if (a !== shownLean) { shownLean = a; setNumber(d, lean, Math.abs(a)); d.paint(sides[1], a < 0 ? amber : off); d.paint(sides[-1], a > 0 ? amber : off); }
      const y = Math.round(Math.max(0, v.renderPos?.y || 0)); if (y !== shownHigh) { shownHigh = y; setNumber(d, high, y); }
    } });
  view.display.mesh.add(rose); return view;
}
