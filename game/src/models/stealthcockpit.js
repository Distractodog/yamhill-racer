// The stealth fighter from the pilot's seat: dark faceted nose with saw-toothed seams, a canopy bow and sills whose edges are cut
// like a saw, side stick, one wide cool-blue screen and flight data that floats ahead. Put together by jetcockpit.js; metres from the eye.
import { seatForm } from './vehiclelook.js';
import * as THREE from 'three';
import { material, mesh, box } from './truckbikeparts.js';
import { linings, mirror } from './cabinkit.js';
import { seat, BACK } from './jetcockpit.js';
import { GREEN, LAMPS, Sheet, compass, hexColor, horizonPane, ladder, ownship, rect, stores, words } from './flightdials.js';

const BOW = { z: .62, wide: .040, deep: .05 };
// teeth on the glass: along the front of the bow, and up from both sills
function sawtooth(fixed, S, mat) {
  const at = (z, u) => { const r = S.ring(z, .004), L = r.slice(1).map((p, i) => Math.hypot(p[0] - r[i][0], p[1] - r[i][1])), all = L.reduce((a, b) => a + b); let l = u * all, i = 0; while (i < L.length - 1 && l > L[i]) l -= L[i++]; const t = l / L[i]; return r[i].map((v, k) => v + (r[i + 1][k] - v) * t); };
  const teeth = [], bow = (u, inset) => { const p = at(BOW.z + BOW.deep, u), l = Math.hypot(p[0], p[1] - .02); return [p[0] * (1 - inset / l), p[1] - (p[1] - .02) * inset / l, p[2]]; }, N = 12;
  const root = seatForm('teeth') || .006, back = root > .006 ? .002 : 0; for (let i = 0; i < N; i++) teeth.push([bow(i / N, BOW.wide - root), bow((i + 1) / N, BOW.wide - root), bow((i + .5) / N, BOW.wide + .012)].map(p => [p[0], p[1], p[2] + back]));
  for (let z0 = BACK + .30; z0 < 1.15; z0 += .11) teeth.push([at(z0, 1), at(z0 + .11, 1), at(z0 + .055, .965)]);
  linings(fixed, mat, [0, 0, 0], [...teeth, ...teeth.map(mirror)]);
}
// from above: kite wings, canted tails, missiles inside the body
const SHAPE = { outline: [[0, 1], [.17, .45], [.32, .12], [.92, -.44], [.80, -.62], [.36, -.60], [.54, -.90], [.32, -1.0], [0, -.86]], at: [.24, .09, -.09, -.24], low: -.50 };

const STEALTH = {
  name: 'stealth', fov: 64, eye: [.90, 2.3], shape: { sill: -.255, wide: .53, top: .29 }, consoleTop: -.38, bow: BOW, glass: { tint: 0xa88a4a, opacity: .055 },
  m: { tub: '#3b454e', console: '#2b333b', consoleTop: '#1a1f24', coaming: '#14181b', lip: '#33404a', rail: '#4b5862', railSide: '#2a323a', railEdge: '#8d9ca8', pad: '#171b1f', frame: '#46525c', frameDark: '#222a31', teeth: '#2b343c', face: '#222a31', key: '#6d8290', suit: '#4a5866', suitLight: '#66788a', dark: '#28323b', belt: '#8fa3ae', seat: '#1d2328', cushion: '#2e373f', paper: '#8fa3ae' },
  lip: S => { const [, w, h] = S.at(.88); return [[0, -.213, .84], [.16, -.215, .845], [.36, -.240, .86], [w - .07, h - .030, .88]]; }, lipThick: .010,
  panel: [0, -.226, .885, .26], face: [[0, 0], [.36, -.018], [.465, -.060], [.465, -.42], [0, -.42]],
  colors: { glove: '#a9b7c2', pad: '#3fa7b8', cuff: '#222a31', sleeve: '#566676' },
  stick: { foot: [-.335, -.38, .62], grip: [-.335, -.240, .625], axis: [.10, 1, .08], elbow: [-.42, -.330, .07], shoulder: [-.21, -.30, -.27], thick: .021, gain: [.85, .75] },
  lever: { foot: [.345, -.56, .62], grip: [.345, -.263, .625], axis: [-1, .05, 0], elbow: [.42, -.330, .07], shoulder: [.21, -.30, -.27], thick: .023, gain: .30 },
  // flat top, one sharp facet down to the edge that runs back into the wing
  nose: { chine: true, tip: 0, sections: [[5.5, .04, -.74, -.65, -.585], [4.0, .52, -1.0, -.70, -.505], [2.8, .82, -1.2, -.74, -.455], [1.6, 1.08, -1.4, -.76, -.415]], cut: [1.15, 1.2, 6.7],
    skin(z, [, w, h]) { const t = Math.min(1, Math.max(0, (z - .4) / 1.4)); return [[w + .033, h - .008, z], [1.24 - .18 * t, -.76, z], [1.0, -1.15, z]]; },
    draw({ bands, onTop, onSide, hoops, flat }) {
      const seam = material('#7f8d99'), dim = material('#2a3138'); hoops(dim, [4.72], .02, { lift: .003 });
      const saw = (z, n, w, from = -1) => { const q = []; for (let i = 0; i < n; i++) { const u = from + (1 - from) * i / n, v = u + (1 - from) / n, k = i % 2 ? -.09 : .09; q.push([onTop(u, z - k, .004), onTop(v, z + k, .004), onTop(v, z + k + w, .004), onTop(u, z - k + w, .004)]); } return q; };
      flat(seam, [...saw(3.55, 6, .030), ...saw(2.45, 8, .026)]);
      const edge = [[1.7, 2.8], [2.8, 4.0], [4.0, 5.4]].map(([a, b]) => [onSide(.93, a, .003), onSide(.93, b, .003), onSide(1, b, .003), onSide(1, a, .003)]); flat(seam, [...edge, ...edge.map(mirror)]);
      bands.push([onTop(-1, 1.6, .005), onTop(1, 1.6, .005), onTop(.55, 1.95, .005), onTop(0, 2.15, .005), onTop(-.55, 1.95, .005)]);      // the raised rim round the canopy, pointed in front
    } },
  build({ fixed, m, S, on, d, float, panes }) {
    sawtooth(fixed, S, m.teeth);
    const W = .335, TOP = -.022, LOW = -.262, H = TOP - LOW, CY = (TOP + LOW) / 2, z = -.0095, L = '#0b3342', CY1 = '#5fd9ea', cols = [.245, 0, -.245];
    on(g => { box(g, m.black, W * 2 + .030, H + .026, .016, 0, CY, .002); box(g, m.railSide, W * 2 + .040, .004, .010, 0, LOW - .016, -.002); for (const s of [1, -1]) box(g, m.belt, .006, .040, .006, s * .420, -.150, -.002); });
    d.poly(rect(0, CY, W * 2, H), hexColor('#04161f'), -.0068); d.poly(rect(0, TOP - .011, W * 2, .022), hexColor('#0b2c3a'), -.0076); for (const x of [.122, -.122]) d.bar(x, TOP - .022, x, LOW, .002, hexColor('#2b7f92'), -.0080);
    words(d, LAMPS, .287, TOP - .011, .0915, .020, -.0085);
    // horizon and map share the middle; engine left, weapons right
    const adi = horizonPane(.236, .118, { scale: 6.5, sky: 0x1b6f96, ground: 0x4d4a45 }); adi.position.set(0, TOP - .084, z); panes.attitude = adi; const w = hexColor('#ffffff'); d.bar(.050, TOP - .084, .016, TOP - .084, .004, w, -.012); d.bar(-.016, TOP - .084, -.050, TOP - .084, .004, w, -.012); d.poly(rect(0, TOP - .084, .005, .005), w, -.012);
    const p = compass(.046, CY1); p.position.set(0, TOP - .194, -.011); panes.compass.push(p); ownship(d, 0, TOP - .194, .012, '#ffffff', -.012); d.number(.088, TOP - .182, .014, 3, '#ffffff', s => s.course, { z: -.010 }); d.text('HDG', .088, TOP - .202, .009, CY1, -.010); d.tenths(-.088, TOP - .182, .014, '#ffffff', s => Math.abs(s.g), { z: -.010 }); d.text('G', -.088, TOP - .202, .009, CY1, -.010);
    const X = cols[0] + .054, Y = cols[0] - .052; d.speed(X, TOP - .066, .029, '#ffffff', { unit: .012, z: -.010 }); d.number(Y, TOP - .066, .029, 4, '#ffffff', s => s.agl, { z: -.010 }); d.text('ALT M', Y, TOP - .087, .012, CY1, -.010);
    d.text('THR', X + .016, TOP - .118, .012, CY1, -.010); d.number(X - .026, TOP - .119, .015, 3, '#ffffff', s => s.throttle * 100, { z: -.010 }); d.blocks(cols[0] + .080, TOP - .140, -.0118, 0, .0092, .022, 14, u => u > .84 ? '#ff8a2c' : CY1, L, s => s.throttle, -.010);
    for (const sgn of [1, -1]) for (let i = 0; i < 3; i++) { const x = Y + .018 - i * .016, y = TOP - .112; d.lamp([[x + .006, y], [x - .006, y], [x, y + sgn * .012]], '#ffffff', L, s => s.up * sgn > [2, 20, 60][i], -.010 - (sgn > 0 ? 0 : .0004)); }
    stores(d, cols[2], TOP - .096, .054, CY1, SHAPE); d.lamp(rect(cols[2] + .066, TOP - .040, .048, .018), GREEN, L, s => s.ready, -.010); d.text('READY', cols[2] + .066, TOP - .0445, .009, '#04120c', -.011); d.lamp(rect(cols[2] - .058, TOP - .040, .048, .018), '#ff5a3c', L, s => s.locked, -.010); d.text('LOCK', cols[2] - .058, TOP - .0445, .009, '#04121c', -.011);
    // ---- flight data floating ahead, no glass and no frame
    const D = 1.35, C = '#c4fbff', l = ladder(D, [.27, -.20, .17], { color: C, reach: .24, gap: .040, long: .095 }); panes.ladder = l; float.add(...l.meshes);
    const h = panes.hud = new Sheet({ weight: .18, outline: true }), c = hexColor(C), side = (x, s) => { h.bar(x, -.075, x, .100, .0032, c); for (let i = 0; i < 8; i++) h.bar(x, -.075 + i * .025, x + s * (i % 2 ? .010 : .018), -.075 + i * .025, .0028, c); };
    side(.300, 1); side(-.300, -1); h.speed(.365, .002, .032, C, { unit: .017 }); h.number(-.365, .002, .032, 4, C, s => s.agl); h.text('M', -.365, -.028, .017, C); h.number(0, .205, .020, 3, C, s => s.course); h.text('G', -.332, -.068, .017, C); h.tenths(-.372, -.068, .018, C, s => Math.abs(s.g));
    h.text('THR', .392, -.068, .017, C); h.number(.338, -.068, .018, 3, C, s => s.throttle * 100); h.lamp([[-.318, .022], [-.306, .022], [-.312, .044]], C, '#000000', s => s.up > 2); h.lamp([[-.318, .020], [-.306, .020], [-.312, -.002]], C, '#000000', s => s.up < -2);
    for (const s of [1, -1]) { h.bar(s * .012, .188, 0, .196, .0032, c); } panes.hudAt = D;
  },
};
export const stealthSeat = paint => seat(STEALTH, paint);
