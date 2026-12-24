// The SR-71 from the pilot's seat: narrow three-cornered windows in a heavy black frame, a long black nose with sharp edges, centre stick,
// twin throttles, a wall of round dials under one lit Mach and height counter, and a silver and orange pressure suit with bulky gloves.
// Put together by jetcockpit.js; metres from the pilot's eye, +x left, +y up, +z forward.
import * as THREE from 'three';
import { material, mesh, box, rod } from './truckbikeparts.js';
import { linings, limb, mirror, strips } from './cabinkit.js';
import { seat, BACK } from './jetcockpit.js';
import { LAMPS, dial, disc, hexColor, horizonPane, rect, ringOn, words } from './flightdials.js';

// The frame's corners on the left side. Front pane: B C A0 A1; side: F2 G2 G1 F1; all else is roof and pillars.
const A0 = [0, .30, .80], A1 = [.22, .30, .74], B = [.47, -.27, .98], C = [0, -.42, 1.62], F1 = [.38, .285, .66], F2 = [.505, -.23, .80], G2 = [.49, -.215, -.42], G1 = [.28, .33, -.42];
const TOP = [0, .36, -.42], H1 = [.36, .24, BACK - .012], H2 = [.485, -.215, BACK - .012], HT = [0, .29, BACK - .012];
const FACETS = [{ q: [B, C, A0, A1], hole: [[.06, .05], [.985, .05], [.965, .90], [.10, .90]] }, { q: [F2, G2, G1, F1], hole: [[.07, .12], [.74, .12], [.17, .84], [.07, .84]] }];
const ROOF = [[A0, A1, F1, G1, TOP], [A1, B, F2, F1], [TOP, G1, H1, HT], [G1, G2, H2, H1]];
const on4 = ([a, b, c, d], [u, v]) => a.map((_, k) => (a[k] * (1 - u) + b[k] * u) * (1 - v) + (d[k] * (1 - u) + c[k] * u) * v);
const outward = (p, by) => { const l = Math.hypot(...p); return p.map(v => v * (1 + by / l)); };

const SKIN = [...ROOF, ...FACETS.flatMap(({ q, hole }) => { const h = hole.map(uv => on4(q, uv)); return strips([[...q, q[0]], [...h, h[0]]]); })].map(p => p.map(v => outward(v, .06)));      // the roof from outside
// the deck between the windscreen's foot and the nose, over the end of the glare shield
const DECK = [...strips([[[.47, -.222, 1.0], [.36, -.215, 1.13], [.235, -.225, 1.30], [.10, -.285, 1.50], [0, -.325, 1.62]], [[.52, -.222, 1.0], [.48, -.236, 1.125], [.44, -.25, 1.25], [.36, -.32, 1.50], [0, -.385, 1.78]]]), [[.36, -.32, 1.50], [.28, -.385, 1.78], [0, -.385, 1.78]]];

function windows({ fixed, group, m }) {
  const eye = [0, 0, 0], both = polys => [...polys, ...polys.map(mirror)], panes = [];
  linings(fixed, m.frame, eye, both(ROOF)); linings(fixed, m.frame, eye, [[HT, H1, H2, ...mirror([H2, H1])]]);
  for (const { q, hole } of FACETS) {
    const h = hole.map(uv => on4(q, uv)), mid = h[0].map((_, k) => h.reduce((s, p) => s + p[k], 0) / 4), out = h.map(p => outward(p.map((v, k) => v + (mid[k] - v) * .035), .04)), loop = a => [...a, a[0]]; panes.push(out);
    linings(fixed, m.frame, eye, both(strips([loop(q), loop(h)])));
    const reveal = strips([loop(h), loop(out)]); linings(fixed, m.reveal, eye, both(reveal));
    // rivets along the frame
    const inch = h.map((p, i) => p.map((v, k) => v + (q[i][k] - v) * .45)); for (let i = 0; i < 4; i++) for (const t of [.12, .37, .62, .87]) { const p = inch[i].map((v, k) => (v + (inch[(i + 1) % 4][k] - v) * t) * .994); for (const s of [1, -1]) box(fixed, m.rivet, .007, .007, .007, s * p[0], p[1], p[2]); }
  }
  // a lamp and a handle under the roof
  box(fixed, m.reveal, .10, .030, .06, 0, .285, .48); for (const s of [1, -1]) { rod(fixed, m.yellow, [s * .27, .255, .40], [s * .27, .255, .18], .009, 5); for (const z of [.40, .18]) rod(fixed, m.black, [s * .27, .255, z], [s * .28, .33, z], .008, 4); }
  const glass = linings(group, new THREE.MeshBasicMaterial({ color: 0x9fb6c4, transparent: true, opacity: .05, depthWrite: false, side: THREE.DoubleSide }), eye, both(panes)); glass.name = 'cabin-glass'; return glass;
}

const IVORY = '#fff0cf', LIST = LAMPS.filter(([name]) => !/MISSILE|LOCK/.test(name));
const BLACKBIRD = {
  name: 'blackbird', fov: 64, head: { yaw: 2.2, up: .8, down: .96, lean: .08, forward: .05 }, shape: { sill: -.215, wide: .53, top: .30 }, consoleTop: -.37, rearBow: false, bulkhead: .05, windows,
  m: { tub: '#4d5653', console: '#3f4845', consoleTop: '#1d2120', coaming: '#101213', lip: '#33383a', rail: '#2a2e30', railSide: '#1d2022', railEdge: '#565e62', pad: '#26292a', frame: '#2b3034', reveal: '#596269', rivet: '#6d757a', face: '#66706c', seat: '#3a3f3d', cushion: '#6a4a34',
    suit: '#c3c8cb', suitLight: '#dd7a2f', dark: '#8b9298', belt: '#dd7a2f', boot: '#e2e4e2', metal: '#b4bbbf' },
  lip: S => { const [, w, h] = S.at(.88); return [[0, -.213, .84], [.24, -.208, .845], [.36, -.225, .86], [w - .07, h - .030, .88]]; }, lipThick: .020,
  panel: [0, -.225, .895, .20], face: [[0, .004], [.30, 0], [.465, -.045], [.465, -.42], [0, -.42]],
  colors: { glove: '#e4e6e4', pad: '#dd7a2f', cuff: '#aeb5ba', sleeve: '#c3c8cb' }, pilot: { board: false, knee: [.175, -.385, .58] },
  stick: { foot: [0, -.80, .62], grip: [-.004, -.375, .590], axis: [-.10, 1, -.12], elbow: [-.355, -.345, .04], shoulder: [-.21, -.32, -.27], thick: .025, size: 1.22, gain: [.42, .24] },
  lever: { foot: [.375, -.60, .61], grip: [.375, -.285, .610], axis: [-1, .05, 0], elbow: [.42, -.330, .05], shoulder: [.21, -.32, -.27], thick: .025, size: 1.22, gain: .28 },
  grips: {
    lever(g, m, to, { grip: [x, y, z], foot, thick }) {                       // one throttle for each engine, side by side
      for (const u of [.030, -.034]) { box(g, m.metal, .016, y - foot[1] - .02, .026, ...to([x + u, (y + foot[1]) / 2, z])); limb(g, m.black, to([x + u + .029, y, z]), to([x + u - .029, y, z]), thick - .001, thick - .001, 8); }
      const e = to([x - .068, y, z]); box(g, m.red, .010, .020, .026, ...e);
    },
  },
  nose: { chine: true, tip: 1, sections: [[7.8, .03, -.70, -.600, -.540], [5.8, .42, -1.0, -.68, -.505], [3.4, .76, -1.2, -.76, -.455], [1.6, 1.05, -1.4, -.80, -.415]], cut: [1.1, 5.8, 11.6],
    skin(z, [, w, h]) { const t = Math.min(1, Math.max(0, (z - .4) / 1.4)); return [[w + .033, h - .008, z], [.72 - .12 * t, h - .10 - .11 * t, z], [1.22 - .18 * t, -.80, z], [1.0, -1.1, z]]; },
    roof: [...SKIN, ...DECK, ...[...SKIN, ...DECK].map(mirror)],
    draw({ bands, tip, hoops, flat, deck, slope }) {
      const line = material('#59636b'); tip(material('#2c3036')); hoops(line, [5.0, 4.1, 3.0, 2.2], .024, { lift: .003 }); flat(line, [deck(-.05, .05, 2.2, 3.4), deck(-.05, .05, 3.4, 5.0)]);
      for (const [a, b] of [[1.7, 3.4], [3.4, 5.6]]) { const e = slope(.80, 1, a, b, .004); bands.push(e, mirror(e)); }                          // the lighter band round the wing's edge, as outside
    } },
  build({ fixed, m, on, d, dials, panes }) {
    const R = .041, wall = [[.312, -.077, R], [.312, -.170, R], [.405, -.118, R], [.405, -.211, R], [-.312, -.077, R], [-.312, -.170, R], [-.405, -.118, R], [-.405, -.211, R], [.205, -.222, R], [-.205, -.222, R], [.205, -.108, .066], [-.205, -.108, .066]];
    on(g => {
      for (const [x, y, r] of wall) { mesh(g, new THREE.CylinderGeometry(r + .004, r + .009, .014, 14).rotateX(Math.PI / 2), m.black, x, y, .006); for (const [u, v] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) if (r < .05) box(g, m.metal, .006, .006, .004, x + u * r * .92, y + v * r * .92, -.003); }
      box(g, m.black, .262, .086, .022, 0, -.0885, -.002); box(g, m.black, .150, .150, .012, 0, -.196, .001); box(g, m.black, .39, .028, .016, 0, -.0295, -.003);
      for (let i = 0; i < 14; i++) { const x = (i - 6.5) * .058; box(g, m.black, .026, .034, .006, x, -.300, -.002); box(g, i % 5 === 2 ? m.red : m.metal, .008, .022, .018, x, -.297 + (i % 3 ? .006 : -.006), -.012); }
    });
    words(d, LIST, .150, -.0295, .071, .021, -.0125);
    // ---- Mach and height, the two numbers this aircraft is about
    const z = -.0145; d.text('MACH', .068, -.0615, .010, '#ffb35a', z); d.text('HEIGHT M', -.060, -.0615, .010, '#ffb35a', z); d.weight = .16;
    d.mach(.068, -.116, .046, IVORY, { z }); d.number(-.058, -.1125, .036, 5, IVORY, s => s.agl, { z }); d.weight = .13;
    const adi = horizonPane(0.116, .116, { round: true, scale: 8, sky: 0x9fb4bd, ground: 0x2a2523 }); adi.position.set(0, -.192, -.0075); panes.attitude = adi; ringOn(d, 0, -.192, .065, .009, '#c9cfd0', 28, -.009);
    const y = hexColor('#ff8a2c'); d.bar(.048, -.192, .016, -.192, .005, y, -.010); d.bar(-.016, -.192, -.048, -.192, .005, y, -.010); d.poly(rect(0, -.192, .006, .006), y, -.010);
    // ---- the wall of dials: large Mach left, large height right
    dial(d, dials, .205, -.108, .066, s => s.machNow / 3.5, { ticks: 14, warn: .93 }); dial(d, dials, -.205, -.108, .066, s => s.agl / 10000, { ticks: 10 });
    d.text('MACH', .205, -.148, .010, IVORY, -.007); d.text('KM', -.205, -.148, .010, IVORY, -.007);
    const small = (i, get, o) => dial(d, dials, wall[i][0], wall[i][1], R, get, o);
    small(0, s => s.kmh / 3600, { warn: .93 }); d.speed(wall[0][0], wall[0][1] - .024, .012, IVORY, { unit: .006, z: -.007 });
    small(1, s => .5 + s.up / 240); small(2, s => s.throttle, { warn: .88 }); small(3, s => .12 + s.throttle * .74, { warn: .88 });
    small(4, s => s.agl % 1000 / 1000, { ticks: 10 }); small(5, s => s.g / 8, { ticks: 8, warn: .8 }); small(6, s => s.throttle * .97, { warn: .88 }); small(7, s => .10 + s.throttle * .72, { warn: .88 });
    small(8, s => s.course / 360, { ticks: 12 }); small(9, s => .08 + s.throttle * .5, { ticks: 6 });
    // orange bands on the suit, a hose from the chest
    for (const s of [1, -1]) limb(fixed, m.suitLight, [s * .137, -.520, .23], [s * .141, -.505, .27], .083, .081, 7);
    rod(fixed, m.reveal, [.10, -.36, -.02], [.24, -.52, .12], .022, 7); rod(fixed, m.reveal, [.24, -.52, .12], [.27, -.72, .10], .022, 7);
  },
};
export const blackbirdSeat = (paint, eye) => seat({ ...BLACKBIRD, eye }, paint);
