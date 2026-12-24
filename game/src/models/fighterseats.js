// The fighter's three cockpits, chosen with ?cockpit=a|b|c until Ethan picks one (none: the old one, fightercockpit.js):
//   a "Real seat": side stick, low sills, frameless bubble, wide head-up glass · b "Classic": centre stick, sturdy bow with mirrors,
//   a full panel of dials, screens and warning lights · c "Modern": one wide glowing screen, flight data floating ahead, a helmet's edge.
// The shell, nose, pilot and read-outs come from jetcockpit.js. Metres from the pilot's eye, +x left, +y up, +z forward.
import * as THREE from 'three';
import { material, mesh, box, rod, batch } from './truckbikeparts.js';
import { linings, mirror, limb, solid } from './cabinkit.js';
import { shape, place, tilt, buildShell, buildGlass, buildNose, buildPilot, buildHandle, buildNeedles, litMaterial, flightState, Sheet, rect, disc, ringOn, horizonPane, ladder, floating, shade, seatMaterial, flood, hexColor } from './jetcockpit.js';

// null = the old cockpit. Node tests set globalThis.YR_COCKPIT.
export function cockpitVersion() {
  const v = globalThis.YR_COCKPIT ?? new URLSearchParams(globalThis.location?.search || '').get('cockpit'); return VERSIONS[v?.toLowerCase?.()] ? v.toLowerCase() : null;
}
const mats = o => Object.fromEntries(Object.entries({ floor: '#1c2024', black: '#0f1114', metal: '#a3abb1', key: '#d9d5c2', red: '#c23a2b', yellow: '#e0ac24', seat: '#454c3c', cushion: '#6b7253', suit: '#6d7850', suitLight: '#818c60', dark: '#3c4430', boot: '#1d1a17', belt: '#b5ad8c', paper: '#ece6d2', ...o }).map(([k, c]) => [k, material(c)]));
const clamp01 = v => Math.max(0, Math.min(1, v)), GREEN = '#35e07c', DIM = '#1d5a40';

// ---- instruments used by more than one version; (x, y) on the panel, facing the pilot
const screen = (g, m, x, y, w, h, keys = true) => {                         // bezel with its buttons round a dark glass
  box(g, m.black, w + .030, h + .030, .014, x, y, .001);
  if (keys) for (let i = 0; i < 5; i++) { const u = (i - 2) / 2.6; for (const s of [1, -1]) { box(g, m.metal, .010, .006, .006, x + u * w * .9, y + s * (h / 2 + .0085), -.008); box(g, m.metal, .006, .010, .006, x + s * (w / 2 + .0085), y + u * h * .9, -.008); } }
};
function dial(d, dials, x, y, r, get, { ticks = 9, warn = 1, face = '#0b0e11', rim = '#c6ccd0' } = {}) {
  d.poly(disc(x, y, r), hexColor(rim), -.003); d.poly(disc(x, y, r * .90), hexColor(face), -.004);
  for (let i = 0; i <= ticks; i++) { const a = -(-.75 + i / ticks * 1.5) * Math.PI, c = i / ticks > warn - .001 && warn < 1 ? '#ff5a3c' : '#f3efdc', p = k => [x + Math.sin(a) * r * k, y + Math.cos(a) * r * k]; d.bar(...p(.66), ...p(.84), r * .06, hexColor(c), -.005); }
  dials.push({ x, y, r: r * .9, get });
}
// your aeroplane from above with its missiles and flares counted: goes dark as they are used up
function stores(d, x, y, k, on = GREEN) {
  const c = hexColor(on), z = -.0105, P = pts => pts.map(([u, v]) => [x + u * k, y + v * k]), line = pts => { const p = P(pts); for (let i = 1; i < p.length; i++) d.bar(...p[i - 1], ...p[i], k * .035, c, z); };
  for (const s of [1, -1]) line([[0, 1], [s * .10, .62], [s * .13, .2], [s * .86, -.32], [s * .86, -.48], [s * .15, -.42], [s * .15, -.66], [s * .38, -.86], [s * .38, -.96], [0, -.88]]);
  [.70, .42, -.42, -.70].forEach((u, i) => d.lamp(P([[u - .045, -.42], [u + .045, -.42], [u + .045, .10], [u, .22], [u - .045, .10]]), '#ffd45a', '#20302b', s => s.guided > [0, 2, 3, 1][i], z - .001));
  for (let i = 0; i < 6; i++) d.lamp(rect(x + (2.5 - i) * k * .24, y - k * 1.22, k * .13, k * .13), '#ffa23c', '#2c2a22', s => s.flares > i, z);
}
const words = (d, list, x, y, w, h, z = -.005) => list.forEach(([text, on, get], i) => {                    // a strip of warning lamps: [text, colour, get]
  const cx = x - i * (w + .004); d.lamp(rect(cx, y, w, h), on, '#23272a', get, z); const off = hexColor('#8d9599'), lit = hexColor('#0a0b0c'), size = Math.min(h * .52, w * .88 / (text.length * .75)), t = d.text(text, cx, y - size / 2, size, '#8d9599', z - .001); let was = false;
  d.live.push(s => { const n = !!get(s); if (n !== was) { was = n; for (const b of t) d.paint(b, n ? lit : off); } });
});
const LAMPS = [['STALL', '#ff4a30', s => s.stall], ['PULL UP', '#ff4a30', s => s.pull], ['MISSILE', '#ff4a30', s => s.missile], ['LOCK', '#ffb02c', s => s.locked], ['BRAKE', '#ffb02c', s => s.brake], ['FLAPS', '#46d977', s => s.flaps], ['GEAR', '#46d977', s => s.gear]];
// a compass card that turns with the aircraft
function compass(r, color, letters = r * .2) {
  const d = new Sheet(), c = hexColor(color), S = ['N', 'E', 'S', 'W']; for (let i = 0; i < 36; i++) { const a = i * Math.PI / 18, k = i % 3 ? .93 : .86; d.bar(Math.sin(a) * r, Math.cos(a) * r, Math.sin(a) * r * k, Math.cos(a) * r * k, r * .025, c); }
  S.forEach((t, i) => { const a = -i * Math.PI / 2; d.text(t, Math.sin(a) * r * .68, Math.cos(a) * r * .68 - letters / 2, letters, i ? color : '#ff9a3c'); }); const m = d.build(litMaterial()); m.name = 'compass'; return m;
}
const ownship = (d, x, y, k, color, z = -.008) => { const c = hexColor(color); d.poly([[x, y + k], [x + k * .7, y - k * .7], [x, y - k * .3]], c, z); d.poly([[x, y + k], [x, y - k * .3], [x - k * .7, y - k * .7]], c, z); };

// ================================================================ the versions
const VERSIONS = {
  a: {
    fov: 64, eye: [1.0, 2.2], shape: { sill: -.255, wide: .53, top: .28 }, stripes: 'edges', consoleTop: -.375, glass: { tint: 0xc9a964, opacity: .035 },
    m: { tub: '#7b8991', console: '#6a767e', consoleTop: '#3a4349', coaming: '#23282c', lip: '#59626a', rail: '#aab3b9', railSide: '#7a858c', railEdge: '#cdd4d8', pad: '#33393d', frame: '#8a949a', frameDark: '#5a646a', face: '#7d8a92', suit: '#6b774b', suitLight: '#84915d', dark: '#414a2f' },
    lip: S => { const [, w, h] = S.at(.88); return [[0, -.212, .83], [.21, -.214, .835], [.30, -.240, .85], [w - .07, h - .035, .88]]; }, lipThick: .022,
    panel: [0, -.232, .895, .24], face: [[0, 0], [.25, -.01], [.465, -.075], [.465, -.42], [0, -.42]],
    colors: { glove: '#a9ad84', pad: '#d0b077', cuff: '#59653c', sleeve: '#76834f' },
    stick: { foot: [-.335, -.375, .61], grip: [-.335, -.232, .615], axis: [.10, 1, .08], elbow: [-.42, -.325, .07], shoulder: [-.21, -.30, -.27], thick: .021, gain: [.85, .75] },
    lever: { foot: [.345, -.56, .61], grip: [.345, -.262, .615], axis: [-1, .05, 0], elbow: [.42, -.325, .07], shoulder: [.21, -.30, -.27], thick: .023, gain: .30 },
    build({ fixed, m, on, d, dials, float, panes }) {
      // two screens, the data panel between them, the horizon on the pedestal between the knees
      on(g => {
        for (const x of [.195, -.195]) screen(g, m, x, -.138, .158, .146);
        box(g, m.console, .175, .125, .030, 0, -.075, .004); box(g, m.black, .150, .045, .010, 0, -.045, -.014);
        for (let r = 0; r < 3; r++) for (let i = 0; i < 6; i++) box(g, i === 5 ? m.yellow : m.key, .016, .010, .008, (i - 2.5) * .024, -.085 - r * .016, -.014);
        screen(g, m, 0, -.225, .130, .120, false);
        for (const s of [1, -1]) { box(g, m.black, .105, .190, .010, s * .372, -.215, .002); for (let r = 0; r < 4; r++) for (const u of [-.033, 0, .033]) (r + s) % 2 ? box(g, r === 1 ? m.red : m.key, .010, .022, .016, s * .372 + u, -.185 - r * .042, -.010) : mesh(g, new THREE.CylinderGeometry(.011, .013, .016, 8).rotateX(Math.PI / 2), m.metal, s * .372 + u, -.185 - r * .042, -.010); }
      });
      for (const x of [.195, -.195]) d.poly(rect(x, -.138, .158, .146), hexColor('#06201c'), -.0085);
      const p = compass(.062, '#46d98a'); p.position.set(.195, -.138, -.011); panes.compass.push(p); ringOn(d, .195, -.138, .034, .0016, '#1f7a55', 24, -.010); ownship(d, .195, -.138, .013, '#eafff2', -.012); d.number(.252, -.086, .014, 3, GREEN, s => s.course, { z: -.010 });
      stores(d, -.195, -.133, .054); d.lamp(rect(-.145, -.078, .044, .016), GREEN, '#183329', s => s.ready, -.010); d.text('READY', -.145, -.0825, .009, '#04120c', -.011);
      d.speed(.036, -.054, .019, '#ffb53c', { unit: .009, below: false, z: -.021 });
      const adi = horizonPane(.130, .120, { scale: 8 }); adi.position.set(0, -.225, -.009); panes.attitude = adi; d.bar(.040, -.225, .012, -.225, .004, hexColor('#ffd23c'), -.011); d.bar(-.012, -.225, -.040, -.225, .004, hexColor('#ffd23c'), -.011); d.poly(rect(0, -.225, .006, .006), hexColor('#ffd23c'), -.011);
      dial(d, dials, .345, -.085, .040, s => s.throttle, { warn: .88 }); dial(d, dials, -.345, -.085, .040, s => .5 + s.up / 120);
      words(d, LAMPS.slice(0, 4), .254, -.036, .042, .017, -.012); words(d, LAMPS.slice(4), -.137, -.036, .055, .017, -.012);
      // ---- head-up unit: a boxy projector on the shield and one big slightly tinted glass on two arms
      box(fixed, m.black, .19, .030, .20, 0, -.218, .985); box(fixed, m.console, .130, .008, .10, 0, -.200, .94); const D = 1.02, W = .215, TOP = .078, LOW = -.200;
      for (const s of [1, -1]) { rod(fixed, m.black, [s * .09, -.215, 1.0], [s * W, -.185, D], .009, 5); rod(fixed, m.frameDark, [s * W, -.19, D], [s * (W - .012), TOP, D + .02], .0055, 5); }
      rod(fixed, m.frameDark, [-(W - .012), TOP, D + .02], [W - .012, TOP, D + .02], .0028, 4);
      const pane = new THREE.Mesh(solid([[W, LOW, D], [W - .012, TOP, D + .02], [-(W - .012), TOP, D + .02], [W, LOW, D], [-(W - .012), TOP, D + .02], [-W, LOW, D]].flat()), new THREE.MeshBasicMaterial({ color: 0x1f6b4c, transparent: true, opacity: .16, depthWrite: false, side: THREE.DoubleSide }));
      pane.name = 'cabin-hud'; pane.renderOrder = 4;
      const l = ladder(D, [W - .014, -.15, TOP - .008], { color: '#4dff9a', reach: .13, gap: .026, long: .072 }); panes.ladder = l; float.add(pane, ...l.meshes);
      const h = panes.hud = new Sheet(), box4 = (x, y, w, hh) => { for (const s of [1, -1]) { h.bar(x - w / 2, y + s * hh / 2, x + w / 2, y + s * hh / 2, .0015, hexColor('#4dff9a')); h.bar(x + s * w / 2, y - hh / 2, x + s * w / 2, y + hh / 2, .0015, hexColor('#4dff9a')); } };
      const H = '#4dff9a'; h.speed(.165, -.012, .024, H, { unit: .013 }); box4(.165, 0, .076, .036); h.number(-.165, -.012, .024, 4, H, s => s.agl); box4(-.165, 0, .076, .036); h.text('M', -.165, -.036, .013, H);
      h.number(0, .050, .017, 3, H, s => s.course); h.text('THR', .182, -.078, .013, H); h.number(.140, -.078, .014, 3, H, s => s.throttle * 100); h.text('G', -.140, -.078, .013, H); h.tenths(-.168, -.078, .014, H, s => Math.abs(s.g));
      h.lamp([[-.118, .001], [-.126, .001], [-.122, .016]], H, '#000000', s => s.up > 2); h.lamp([[-.118, -.001], [-.126, -.001], [-.122, -.016]], H, '#000000', s => s.up < -2); panes.hudAt = D;
    },
  },
  b: {
    fov: 68, eye: [1.0, 2.2], shape: { sill: -.205, wide: .54, top: .31 }, stripes: 'matt', consoleTop: -.36, bow: { z: .62, wide: .055, deep: .06 }, glass: { opacity: .04 },
    m: { tub: '#86a49f', console: '#94b0ab', consoleTop: '#39433f', coaming: '#1d2022', lip: '#54483a', rail: '#93aaa5', railSide: '#7d9590', railEdge: '#b9cbc7', pad: '#4b3d31', frame: '#b4cbc6', frameDark: '#7d9590', face: '#a9c2bd', suit: '#59654a', suitLight: '#74815e', dark: '#363f2c', seat: '#5a4635', cushion: '#7a5f45' },
    lip: S => { const [, w, h] = S.at(.95); return [[0, -.226, .90], [.24, -.225, .905], [.37, -.231, .92], [w - .07, h - .035, .95]]; }, lipThick: .030,
    panel: [0, -.243, .965, .20], face: [[0, .01], [.30, .005], [.475, -.005], [.475, -.44], [0, -.44]],
    colors: { glove: '#c48d50', pad: '#7d5128', cuff: '#e3d9bd', sleeve: '#6a7755' },
    stick: { foot: [0, -.80, .62], grip: [-.004, -.335, .600], axis: [-.10, 1, -.12], elbow: [-.345, -.310, .05], shoulder: [-.21, -.31, -.27], thick: .022, gain: [.42, .24] },
    lever: { foot: [.385, -.60, .61], grip: [.385, -.278, .615], axis: [-1, .05, 0], elbow: [.42, -.310, .07], shoulder: [.21, -.31, -.27], thick: .024, gain: .28 },
    build({ fixed, m, S, on, d, dials, float, panes }) {
      const R = .046;
      on(g => {
        for (const x of [.215, -.215]) screen(g, m, x, -.185, .150, .140);
        box(g, m.black, .165, .165, .012, 0, -.138, .001); box(g, m.black, .64, .032, .014, 0, -.036, -.006);
        for (const s of [1, -1]) for (const y of [-.098, -.205, -.312]) mesh(g, new THREE.CylinderGeometry(R + .008, R + .012, .014, 14).rotateX(Math.PI / 2), m.black, s * .375, y, .004);
        // toggle switches with guards, screws at the corners
        for (let i = 0; i < 12; i++) { const x = (i - 5.5) * .050; box(g, m.black, .030, .040, .006, x, -.305, -.002); box(g, i % 4 === 1 ? m.red : m.metal, .008, .024, .018, x, -.302 + (i % 3 ? .006 : -.006), -.012); }
        for (const x of [.45, -.45, .305, -.305]) for (const y of [-.055, -.26]) box(g, m.metal, .009, .009, .004, x, y, -.003);
        rod(g, m.metal, [.305, -.110, 0], [.305, -.145, -.05], .006, 5); mesh(g, new THREE.CylinderGeometry(.015, .015, .020, 8).rotateZ(Math.PI / 2), m.red, .305, -.150, -.055);
        box(g, m.yellow, .030, .030, .020, -.305, -.125, -.010); box(g, m.black, .018, .018, .010, -.305, -.125, -.024);
      });
      words(d, LAMPS, .270, -.036, .086, .022, -.0145);
      const adi = horizonPane(.145, .145, { round: true, scale: 7 }); adi.position.set(0, -.138, -.0075); panes.attitude = adi; ringOn(d, 0, -.138, .079, .009, '#d5dadb', 32, -.009);
      const y = hexColor('#ffcf3a'); d.bar(.055, -.138, .018, -.138, .005, y, -.010); d.bar(-.018, -.138, -.055, -.138, .005, y, -.010); d.bar(.018, -.138, 0, -.149, .004, y, -.010); d.bar(0, -.149, -.018, -.138, .004, y, -.010);
      for (const x of [.215, -.215]) d.poly(rect(x, -.185, .150, .140), hexColor('#071f16'), -.0085);
      const p = compass(.058, '#58e08a'); p.position.set(.215, -.180, -.011); panes.compass.push(p); ownship(d, .215, -.180, .013, '#f3fff0', -.012); d.number(.262, -.135, .013, 3, GREEN, s => s.course, { z: -.010 });
      stores(d, -.215, -.172, .050); d.lamp(rect(-.168, -.126, .034, .013), GREEN, '#183329', s => s.ready, -.010); d.text('READY', -.168, -.1293, .0065, '#04120c', -.011);
      // round dials left and right, each with its figure
      dial(d, dials, .375, -.098, R, s => (s.unit === 2 ? s.speed * 12.35 : s.speed * (s.unit ? 1.609 : 1)) / 2400, { warn: .85 }); dial(d, dials, -.375, -.098, R, s => s.agl % 1000 / 1000, { ticks: 10 });
      dial(d, dials, .375, -.205, R, s => s.throttle, { warn: .88 }); dial(d, dials, -.375, -.205, R, s => .5 + s.up / 120); dial(d, dials, .375, -.312, R, s => clamp01(s.g / 10), { warn: .85 }); dial(d, dials, -.375, -.312, R, s => s.course / 360, { ticks: 12 });
      d.speed(.375, -.128, .013, '#fff4d8', { unit: .0055, z: -.007 }); d.number(-.375, -.128, .013, 4, '#fff4d8', s => s.agl, { z: -.007 }); d.number(.375, -.235, .011, 3, '#fff4d8', s => s.throttle * 100, { z: -.007 }); d.number(-.375, -.235, .011, 3, '#fff4d8', s => Math.abs(s.up), { z: -.007 });
      // ---- gun sight: a small round glass on the shield
      box(fixed, m.black, .12, .024, .10, 0, -.220, 1.0); for (const s of [1, -1]) rod(fixed, m.black, [s * .052, -.215, 1.0], [s * .052, -.028, 1.02], .0045, 5);
      mesh(fixed, new THREE.TorusGeometry(.055, .0045, 5, 20), m.black, 0, 0, 1.02);
      const g = panes.hud = new Sheet(); ringOn(g, 0, 0, .030, .0018, '#ff9a3c', 24); g.poly(disc(0, 0, .003, 8), hexColor('#ff9a3c')); for (const a of [0, 1, 2, 3]) g.bar(Math.sin(a * Math.PI / 2) * .030, Math.cos(a * Math.PI / 2) * .030, Math.sin(a * Math.PI / 2) * .040, Math.cos(a * Math.PI / 2) * .040, .0018, hexColor('#ff9a3c')); panes.hudAt = 1.02;
      // ---- on the bow: three mirrors, a grab handle each side, a compass box
      const top = S.ring(.62, .055), backView = horizonPane(1, 1, { lines: false, scale: 5, sky: 0x9cc7e6, ground: 0x4f7a35 }).material; panes.mirror = backView.uniforms;
      const mirrorBox = (x, y, w, h, tx, tz) => place(fixed, tilt(x, y, .585, .10, tx, tz), g => { box(g, m.black, w, h, .030, 0, 0, .012); box(g, m.metal, .020, .030, .020, 0, h * .5, .020); }),
        mirrorGlass = (x, y, w, h, tx, tz) => { const q = new THREE.Mesh(new THREE.PlaneGeometry(w - .014, h - .014), backView); q.name = 'mirror-glass'; q.applyMatrix4(tilt(x, y, .585, .10, tx, tz).multiply(tilt(0, 0, -.0045))); float.add(q); }, both = (...a) => { mirrorBox(...a); mirrorGlass(...a); };
      both(0, top[0][1] - .020, .16, .052, 0, 0); for (const s of [1, -1]) both(s * .325, top[2][1] - .035, .13, .052, s * -.32, s * -.50);
      for (const s of [1, -1]) { const a = S.ring(.60, .062), p0 = a[3], p1 = a[4], q = t => [s * (p0[0] + (p1[0] - p0[0]) * t - .012), p0[1] + (p1[1] - p0[1]) * t, .600], off = v => [v[0] - s * .040, v[1], v[2] - .03]; const A = q(.12), B = q(.62); rod(fixed, m.yellow, off(A), off(B), .011, 6); rod(fixed, m.black, A, off(A), .010, 5); rod(fixed, m.black, B, off(B), .010, 5); }
    },
  },
  c: {
    fov: 64, eye: [1.03, 2.2], shape: { sill: -.265, wide: .53, top: .29 }, stripes: 'arrow', consoleTop: -.385, glass: { tint: 0xb98a3e, opacity: .05 },
    m: { tub: '#454d54', console: '#333a41', consoleTop: '#1f2428', coaming: '#15181b', lip: '#2b3238', rail: '#454e56', railSide: '#2b3137', railEdge: '#a9b4bd', pad: '#1b1f23', frame: '#3a4249', frameDark: '#262c31', face: '#2c3338', key: '#6f7a83', suit: '#59646e', suitLight: '#77838e', dark: '#2f363d', belt: '#d9742c', seat: '#23282c', cushion: '#363d43', paper: '#59646e' },
    lip: S => { const [, w, h] = S.at(.88); return [[0, -.215, .84], [.20, -.217, .845], [.36, -.236, .86], [w - .07, h - .030, .88]]; }, lipThick: .010,
    panel: [0, -.232, .885, .26], face: [[0, 0], [.36, -.018], [.465, -.060], [.465, -.42], [0, -.42]],
    colors: { glove: '#c9ced2', pad: '#e07a2c', cuff: '#30373d', sleeve: '#65717c' },
    stick: { foot: [-.335, -.385, .62], grip: [-.335, -.245, .625], axis: [.10, 1, .08], elbow: [-.42, -.335, .07], shoulder: [-.21, -.30, -.27], thick: .021, gain: [.85, .75] },
    lever: { foot: [.345, -.56, .62], grip: [.345, -.268, .625], axis: [-1, .05, 0], elbow: [.42, -.335, .07], shoulder: [.21, -.30, -.27], thick: .023, gain: .30 },
    build({ fixed, m, on, d, dials, float, panes }) {
      const W = .335, TOP = -.022, LOW = -.262, H = TOP - LOW, CY = (TOP + LOW) / 2, z = -.0095, L = '#0a3f5c', CY1 = '#35d6ff', cols = [.245, 0, -.245];
      on(g => { box(g, m.black, W * 2 + .030, H + .026, .016, 0, CY, .002); box(g, m.railSide, W * 2 + .040, .004, .010, 0, LOW - .016, -.002); for (const s of [1, -1]) box(g, m.belt, .006, .040, .006, s * .420, -.150, -.002); });
      d.poly(rect(0, CY, W * 2, H), hexColor('#062033'), -.0068); d.poly(rect(0, TOP - .011, W * 2, .022), hexColor('#0d4a6b'), -.0076); for (const x of [.122, -.122]) d.bar(x, TOP - .022, x, LOW, .002, hexColor('#1b7fae'), -.0080);
      words(d, LAMPS, .287, TOP - .011, .0915, .016, -.0085);
      // horizon and map share the middle; engine left, weapons right
      const adi = horizonPane(.236, .118, { scale: 6.5, sky: 0x1187d8, ground: 0x9a5a22 }); adi.position.set(0, TOP - .084, z); panes.attitude = adi; const w = hexColor('#ffffff'); d.bar(.050, TOP - .084, .016, TOP - .084, .004, w, -.012); d.bar(-.016, TOP - .084, -.050, TOP - .084, .004, w, -.012); d.poly(rect(0, TOP - .084, .005, .005), w, -.012);
      const p = compass(.046, CY1); p.position.set(0, TOP - .194, -.011); panes.compass.push(p); ownship(d, 0, TOP - .194, .012, '#ffffff', -.012); d.number(.088, TOP - .182, .014, 3, '#ffffff', s => s.course, { z: -.010 }); d.text('HDG', .088, TOP - .202, .009, CY1, -.010); d.tenths(-.088, TOP - .182, .014, '#ffffff', s => Math.abs(s.g), { z: -.010 }); d.text('G', -.088, TOP - .202, .009, CY1, -.010);
      const X = cols[0] + .054, Y = cols[0] - .052; d.speed(X, TOP - .066, .029, '#ffffff', { unit: .012, z: -.010 }); d.number(Y, TOP - .066, .029, 4, '#ffffff', s => s.agl, { z: -.010 }); d.text('ALT M', Y, TOP - .087, .012, CY1, -.010);
      d.text('THR', X + .016, TOP - .118, .012, CY1, -.010); d.number(X - .026, TOP - .119, .015, 3, '#ffffff', s => s.throttle * 100, { z: -.010 }); d.blocks(cols[0] + .080, TOP - .140, -.0118, 0, .0092, .022, 14, u => u > .84 ? '#ff8a2c' : CY1, L, s => s.throttle, -.010);
      for (const sgn of [1, -1]) for (let i = 0; i < 3; i++) { const x = Y + .018 - i * .016, y = TOP - .112; d.lamp([[x + .006, y], [x - .006, y], [x, y + sgn * .012]], '#ffffff', L, s => s.up * sgn > [2, 20, 60][i], -.010 - (sgn > 0 ? 0 : .0004)); }
      stores(d, cols[2], TOP - .096, .054, CY1); d.lamp(rect(cols[2] + .066, TOP - .040, .048, .018), GREEN, L, s => s.ready, -.010); d.text('READY', cols[2] + .066, TOP - .0445, .009, '#04120c', -.011); d.lamp(rect(cols[2] - .058, TOP - .040, .048, .018), '#ff5a3c', L, s => s.locked, -.010); d.text('LOCK', cols[2] - .058, TOP - .0445, .009, '#04121c', -.011);
      // ---- flight data floating ahead, no glass and no frame
      const D = 1.35, C = '#19f08c', l = ladder(D, [.27, -.20, .17], { color: C, reach: .24, gap: .040, long: .095 }); panes.ladder = l; float.add(...l.meshes);
      const h = panes.hud = new Sheet(), c = hexColor(C), side = (x, s) => { h.bar(x, -.075, x, .100, .0024, c); for (let i = 0; i < 8; i++) h.bar(x, -.075 + i * .025, x + s * (i % 2 ? .010 : .018), -.075 + i * .025, .0020, c); };
      side(.300, 1); side(-.300, -1); h.speed(.365, .002, .032, C, { unit: .017 }); h.number(-.365, .002, .032, 4, C, s => s.agl); h.text('M', -.365, -.028, .017, C); h.number(0, .205, .020, 3, C, s => s.course); h.text('G', -.332, -.068, .017, C); h.tenths(-.372, -.068, .018, C, s => Math.abs(s.g));
      h.text('THR', .392, -.068, .017, C); h.number(.338, -.068, .018, 3, C, s => s.throttle * 100); h.lamp([[-.318, .022], [-.306, .022], [-.312, .044]], C, '#000000', s => s.up > 2); h.lamp([[-.318, .020], [-.306, .020], [-.312, -.002]], C, '#000000', s => s.up < -2);
      for (const s of [1, -1]) { h.bar(s * .012, .188, 0, .196, .0022, c); } panes.hudAt = D;
      panes.helmet = true;
    },
  },
};

// the helmet's edge: a soft dark rim fixed to the corners of the picture, whichever way the head turns
function helmetEdge() {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false, vertexShader: 'varying vec2 at; void main() { at = position.xy; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'varying vec2 at; void main() { vec2 p = abs(at) * vec2(1.0, at.y > 0.0 ? 1.0 : .86); float r = pow(pow(p.x, 3.6) + pow(p.y, 3.6), 1.0 / 3.6), a = smoothstep(1.095, 1.16, r) * .66 + smoothstep(.98, 1.14, r) * .16; if (a < .005) discard; gl_FragColor = vec4(.012, .014, .017, a); }' }));
  m.name = 'helmet-edge'; m.frustumCulled = false; m.renderOrder = 20; return m;
}

export function fighterSeat(key, { hull, trim }) {
  const V = VERSIONS[key]; return { own: true, version: key, eye: V.eye, fov: V.fov, head: { yaw: 2.35, up: .96, down: .96, lean: .10, forward: .05 }, shield: [V.eye[0] + V.lip(shape(V.shape))[0][1], V.eye[1] + V.lip(shape(V.shape))[0][2]], build: root => build(V, root, hull, trim) };
}

function build(V, root, hull, trim) {
  const group = new THREE.Group(), fixed = new THREE.Group(), S = shape(V.shape), m = mats(V.m); group.name = 'fighter-cabin';
  buildShell(fixed, S, m, { coaming: { lip: V.lip, thick: V.lipThick }, consoleTop: V.consoleTop, bow: V.bow });
  buildPilot(fixed, m);
  // the dashboard: one plate from wall to wall under the glare shield
  const [px, py, pz, lean] = V.panel, T = tilt(px, py, pz, lean), panel = new THREE.Group(); panel.applyMatrix4(T);
  const on = fill => place(fixed, T, fill), apply = p => new THREE.Vector3(...p).applyMatrix4(T).toArray(), half = V.face.map(([x, y]) => apply([x, y, .004]));
  linings(fixed, m.face, [0, 0, 0], [half, mirror(half)]);
  const d = new Sheet(), dials = [], panes = { compass: [], attitude: null, ladder: null, hud: null }, float = new THREE.Group();
  V.build({ fixed, m, S, on, d, dials, float, panes });
  batch(fixed); const body = fixed.children[0]; shade(body.geometry); const inside = seatMaterial(body.material); flood(body.geometry); body.name = 'cabin-body'; group.add(body);

  const G = V.colors, K = V.stick, Q = V.lever, stick = buildHandle(group, inside, m, { ...K, side: -1, colors: G }, (g, to) => {
    const [x, y, z] = K.grip, a = new THREE.Vector3(...K.axis).normalize(), q = t => to([x + a.x * t, y + a.y * t, z + a.z * t]);
    rod(g, m.metal, [0, 0, 0], q(-.06), .014, 7); mesh(g, new THREE.CylinderGeometry(.040, .055, .045, 8), m.black, 0, .018, 0);
    limb(g, m.black, q(-.075), q(.046), K.thick - .001, K.thick + .001, 7); limb(g, m.black, q(.040), q(.070), .025, .020, 7); const t = q(.073); box(g, m.red, .012, .010, .012, t[0] + .008, t[1], t[2] - .006); box(g, m.key, .010, .010, .010, t[0] - .010, t[1], t[2]);
  });
  const lever = buildHandle(group, inside, m, { ...Q, side: 1, colors: G }, (g, to) => {
    const [x, y, z] = Q.grip; box(g, m.metal, .022, y - Q.foot[1] - .02, .030, ...to([x, (y + Q.foot[1]) / 2, z])); limb(g, m.black, to([x + .062, y, z]), to([x - .062, y, z]), Q.thick - .001, Q.thick - .001, 8);
    const e = to([x - .066, y, z]); box(g, m.black, .020, .056, .062, ...e); box(g, m.red, .006, .014, .014, e[0] - .012, e[1] + .012, e[2] - .010); box(g, m.key, .006, .010, .010, e[0] - .012, e[1] - .012, e[2] + .008);
  });

  const shell = buildNose(group, S, hull, trim, V.eye, { stripes: V.stripes }), canopy = buildGlass(group, S, V.glass), nose = group.getObjectByName('cabin-nose'), band = group.getObjectByName('cabin-trim');
  const lit = litMaterial(), sheet = d.build(lit); sheet.name = 'cockpit-sheet'; panel.add(sheet, panes.attitude, ...panes.compass);
  const needles = dials.length ? buildNeedles(dials) : null; if (needles) panel.add(needles);
  if (panes.hud) float.add(...floating(panes.hud, panes.hudAt)); if (panes.helmet) group.add(helmetEdge());
  group.add(panel, float); group.traverse(o => { o.castShadow = false; });

  const state = flightState(), A = panes.attitude.material.uniforms, U = panes.ladder?.uniforms, B = panes.mirror, streaks = group.getObjectByName('cabin-streaks').material, glow = inside.userData.glow, hudFront = float.getObjectByName('hud-numbers'); let turn = 0, nod = 0;
  return {
    group, glass: [canopy], shell, stick, lever, body: inside, needles, attitude: panes.attitude,
    show() { shell.material = hull.material; band.material = trim; },
    update(v, env) {
      state.read(v, env); d.update(state); panes.hud?.update(state); needles?.userData.turn(state);
      A.bank.value = state.bank; A.pitch.value = state.pitch; if (U) { U.bank.value = state.bank; U.pitch.value = state.pitch; }
      if (B) { B.bank.value = state.bank; B.pitch.value = .03 - state.pitch; }
      for (let i = 0; i < panes.compass.length; i++) panes.compass[i].rotation.z = state.heading - Math.PI;
      const J = v.mesh?.userData; if (!J?.aileronL) return;                  // the hands go where jet.js put the control surfaces
      turn += (J.aileronL.rotation.x - turn) * .25; nod += (-J.elevator.rotation.x - nod) * .25;
      stick.rotation.z = turn * K.gain[0]; stick.rotation.x = -nod * K.gain[1]; lever.rotation.x = ((v.throttle ?? 0) - .5) * Q.gain;
    },
    setNight(n) { glow.value = n; streaks.opacity = .075 * (1 - .75 * n); lit.color.setScalar(1 - .12 * n); A.dim.value = 1 - .35 * n; if (U) U.dim.value = 1 - .25 * n; if (B) B.dim.value = 1 - .93 * n; if (hudFront) hudFront.material.color.setScalar(1 - .25 * n); },
  };
}
