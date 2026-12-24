// The fighter from the pilot's seat: side stick, low sills, a frameless bubble and a wide head-up glass over the white and orange nose.
// Put together by jetcockpit.js; metres from the pilot's eye, +x left, +y up, +z forward.
import * as THREE from 'three';
import { material, mesh, box, rod } from './truckbikeparts.js';
import { solid } from './cabinkit.js';
import { seat } from './jetcockpit.js';
import { GREEN, LAMPS, Sheet, compass, dial, disc, floating, hexColor, horizonPane, ladder, ownship, rect, ringOn, screen, stores, words } from './flightdials.js';

export const STRIPE = [.66, .90];                                          // the nose's orange bands: from and to, as parts of its flat top's half width

const FIGHTER = {
  name: 'fighter', fov: 64, eye: [1.0, 2.2], shape: { sill: -.255, wide: .53, top: .28 }, consoleTop: -.375, glass: { tint: 0xc9a964, opacity: .035 },
  m: { tub: '#7b8991', console: '#6a767e', consoleTop: '#3a4349', coaming: '#23282c', lip: '#59626a', rail: '#aab3b9', railSide: '#7a858c', railEdge: '#cdd4d8', pad: '#33393d', frame: '#8a949a', frameDark: '#5a646a', face: '#7d8a92', suit: '#6b774b', suitLight: '#84915d', dark: '#414a2f' },
  lip: S => { const [, w, h] = S.at(.88); return [[0, -.212, .83], [.21, -.214, .835], [.30, -.240, .85], [w - .07, h - .035, .88]]; }, lipThick: .022,
  panel: [0, -.232, .895, .24], face: [[0, 0], [.25, -.01], [.465, -.075], [.465, -.42], [0, -.42]],
  colors: { glove: '#a9ad84', pad: '#d0b077', cuff: '#59653c', sleeve: '#76834f' },
  stick: { foot: [-.335, -.375, .61], grip: [-.335, -.232, .615], axis: [.10, 1, .08], elbow: [-.42, -.325, .07], shoulder: [-.21, -.30, -.27], thick: .021, gain: [.85, .75] },
  lever: { foot: [.345, -.56, .61], grip: [.345, -.262, .615], axis: [-1, .05, 0], elbow: [.42, -.325, .07], shoulder: [.21, -.30, -.27], thick: .023, gain: .30 },
  // Its top is a little longer and higher than the outside model's; the orange bands lie where fighter.js paints them (STRIPE).
  nose: { sections: [[6.05, .05, -.62, -.540], [5.35, .27, -.95, -.512], [4.35, .50, -1.25, -.482], [3.0, .74, -1.45, -.446], [1.60, .92, -1.6, -.415]], cut: [.95, 1.25, 4.3], draw({ dark, bands, ring, deck, tip, hoops, flat }) {
    const line = material('#8b939a'), probe = material('#2a2e36'); tip(material('#5d656d')); mesh(dark, new THREE.CylinderGeometry(.010, .022, .55, 5), probe, 0, -.575, 6.28).rotation.x = Math.PI / 2;
    hoops(probe, [5.32], .05); hoops(line, [4.62, 3.62, 2.72, 2.02], .022, { lift: .003 }); flat(line, [deck(-.52, -.47, 2.02, 4.62), deck(.47, .52, 2.02, 4.62), deck(-.05, .05, 4.62, 5.3)]);
    for (const s of [1, -1]) { const r = ring(3.1)[2]; box(dark, probe, .012, .045, .10, s * r[0] * .86, r[1] + .02, 3.1); }     // little air-data vanes
    for (const [z0, z1] of [[1.62, 3.0], [3.0, 4.35], [4.35, 5.28]]) for (const s of [1, -1]) bands.push(deck(s * STRIPE[0], s * STRIPE[1], z0, z1, .006));
  } },
  build({ fixed, m, on, d, dials, float, panes }) {
    // two screens, the data panel between them, the horizon on the pedestal between the knees
    on(g => {
      for (const x of [.195, -.195]) screen(g, m, x, -.147, .158, .142);
      box(g, m.console, .175, .105, .030, 0, -.097, .004); box(g, m.black, .150, .040, .010, 0, -.072, -.014); box(g, m.black, .565, .032, .014, 0, -.0365, -.004);
      for (let r = 0; r < 2; r++) for (let i = 0; i < 6; i++) box(g, i === 5 ? m.yellow : m.key, .016, .010, .008, (i - 2.5) * .024, -.108 - r * .016, -.014);
      screen(g, m, 0, -.225, .130, .120, false);
      for (const s of [1, -1]) { box(g, m.black, .105, .190, .010, s * .372, -.215, .002); for (let r = 0; r < 4; r++) for (const u of [-.033, 0, .033]) (r + s) % 2 ? box(g, r === 1 ? m.red : m.key, .010, .022, .016, s * .372 + u, -.185 - r * .042, -.010) : mesh(g, new THREE.CylinderGeometry(.011, .013, .016, 8).rotateX(Math.PI / 2), m.metal, s * .372 + u, -.185 - r * .042, -.010); }
    });
    for (const x of [.195, -.195]) d.poly(rect(x, -.147, .158, .142), hexColor('#06201c'), -.0085);
    const p = compass(.062, '#46d98a'); p.position.set(.195, -.138, -.011); panes.compass.push(p); ringOn(d, .195, -.138, .034, .0016, '#1f7a55', 24, -.010); ownship(d, .195, -.138, .013, '#eafff2', -.012); d.number(.252, -.086, .014, 3, GREEN, s => s.course, { z: -.010 });
    stores(d, -.195, -.133, .054); d.lamp(rect(-.145, -.078, .044, .016), GREEN, '#183329', s => s.ready, -.010); d.text('READY', -.145, -.0825, .009, '#04120c', -.011);
    d.speed(.036, -.081, .019, '#ffb53c', { unit: .009, below: false, z: -.021 });
    const adi = horizonPane(.130, .120, { scale: 8 }); adi.position.set(0, -.225, -.009); panes.attitude = adi; d.bar(.040, -.225, .012, -.225, .004, hexColor('#ffd23c'), -.011); d.bar(-.012, -.225, -.040, -.225, .004, hexColor('#ffd23c'), -.011); d.poly(rect(0, -.225, .006, .006), hexColor('#ffd23c'), -.011);
    dial(d, dials, .345, -.085, .040, s => s.throttle, { warn: .88 }); dial(d, dials, -.345, -.085, .040, s => .5 + s.up / 120);
    words(d, LAMPS, .234, -.0365, .074, .024, -.0125);
    // ---- head-up unit: a boxy projector on the shield and one big slightly tinted glass on two arms
    box(fixed, m.black, .19, .030, .20, 0, -.218, .985); box(fixed, m.console, .130, .008, .10, 0, -.200, .94); const D = 1.02, W = .215, TOP = .078, LOW = -.200;
    for (const s of [1, -1]) { rod(fixed, m.black, [s * .09, -.215, 1.0], [s * W, -.185, D], .009, 5); rod(fixed, m.frameDark, [s * W, -.19, D], [s * (W - .012), TOP, D + .02], .0055, 5); }
    rod(fixed, m.frameDark, [-(W - .012), TOP, D + .02], [W - .012, TOP, D + .02], .0028, 4);
    const pane = new THREE.Mesh(solid([[W, LOW, D], [W - .012, TOP, D + .02], [-(W - .012), TOP, D + .02], [W, LOW, D], [-(W - .012), TOP, D + .02], [-W, LOW, D]].flat()), new THREE.MeshBasicMaterial({ color: 0x0c2a22, transparent: true, opacity: .34, depthWrite: false, side: THREE.DoubleSide }));
    pane.name = 'cabin-hud'; pane.renderOrder = 4;
    const l = ladder(D, [W - .014, -.15, TOP - .008], { color: '#5cff9f', reach: .092, gap: .026, long: .066 }); panes.ladder = l; float.add(pane, ...l.meshes);
    const h = panes.hud = new Sheet({ weight: .18, outline: true }), box4 = (x, y, w, hh) => { for (const s of [1, -1]) { h.bar(x - w / 2, y + s * hh / 2, x + w / 2, y + s * hh / 2, .0026, hexColor('#5cff9f')); h.bar(x + s * w / 2, y - hh / 2, x + s * w / 2, y + hh / 2, .0026, hexColor('#5cff9f')); } };
    const H = '#5cff9f'; h.speed(.154, -.015, .030, H, { unit: .014 }); box4(.154, 0, .092, .046); h.number(-.154, -.015, .030, 4, H, s => s.agl); box4(-.154, 0, .092, .046); h.text('M', -.154, -.0395, .014, H);
    h.number(0, .046, .022, 3, H, s => s.course); h.text('THR', .180, -.082, .014, H); h.number(.130, -.083, .018, 3, H, s => s.throttle * 100); h.text('G', -.128, -.082, .014, H); h.tenths(-.164, -.083, .018, H, s => Math.abs(s.g));
    h.lamp([[-.096, .002], [-.106, .002], [-.101, .018]], H, '#000000', s => s.up > 2); h.lamp([[-.096, -.002], [-.106, -.002], [-.101, -.018]], H, '#000000', s => s.up < -2); panes.hudAt = D;
  },
};
export const fighterSeat = paint => seat(FIGHTER, paint);
