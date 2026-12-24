// The stunt plane from its single seat: a bubble with nothing in the way, a stick between the knees, a small carbon panel with the few dials
// aerobatics needs, bare steel tubes along light walls, the long cowling ahead and the striped wings left and right.
// Put together by jetcockpit.js; metres from the pilot's eye, +x left, +y up, +z forward.
import * as THREE from 'three';
import { material, mesh, box, rod } from './truckbikeparts.js';
import { limb } from './cabinkit.js';
import { seat } from './jetcockpit.js';
import { LAMPS, SMALL_LAMPS, dial, hexColor, horizonPane, rect, words } from './flightdials.js';

const WHITE = '#f6f6f2', LIST = [LAMPS[0], LAMPS[1], SMALL_LAMPS['OVER G'], LAMPS[4], LAMPS[5]];
const STUNT = {
  name: 'stunt', fov: 65, eye: [.78, -1.45], shape: { sill: -.275, wide: .50, top: .34 }, consoleTop: -.40, rearBow: false, bulkhead: .16, plain: true, glass: { tint: 0xcfe6f2, opacity: .03 },
  m: { tub: '#c9cdd0', rail: '#3a3f45', railSide: '#22262a', railEdge: '#e8e8e6', coaming: '#1b1d20', lip: '#c22a30', face: '#4a525a', carbon: '#1a1c1f', seat: '#26292d', cushion: '#b3282e', floor: '#5c6268', tube: '#d9dcde', pad: '#26292d',
    suit: '#b92a30', suitLight: '#e9e6df', dark: '#8f1f25', boot: '#26292d', belt: '#23262a', metal: '#b9c0c5' },
  lip: S => { const [, w, h] = S.at(.86); return [[0, -.232, .80], [.20, -.236, .805], [.32, -.285, .83], [w - .07, h - .045, .86]]; }, lipThick: .009,
  panel: [0, -.250, .855, .20], face: [[0, 0], [.21, -.004], [.335, -.055], [.43, -.10], [.43, -.40], [0, -.40]],
  colors: { glove: '#e9e6df', pad: '#23262a', cuff: '#e9e6df', sleeve: '#b92a30' }, pilot: { board: false, knee: [.185, -.41, .56] },
  stick: { foot: [0, -.86, .54], grip: [-.004, -.315, .530], axis: [-.10, 1, -.10], elbow: [-.345, -.40, .05], shoulder: [-.21, -.32, -.27], thick: .021, gain: [.62, .34] },
  lever: { foot: [.405, -.60, .52], grip: [.375, -.335, .565], axis: [-1, .05, 0], elbow: [.40, -.40, .05], shoulder: [.21, -.32, -.27], thick: .023, gain: .34 },
  grips: { lever(g, m, to, { grip: [x, y, z], foot, thick }) { rod(g, m.metal, to(foot), to([x, y, z]), .009, 6); limb(g, m.black, to([x + .050, y, z]), to([x - .050, y, z]), thick - .002, thick - .002, 9); } },
  nose: { steep: true, k: .55, tip: 1, sections: [[4.07, .30, -1.08, -.53], [3.65, .44, -1.20, -.40], [2.45, .48, -1.28, -.325], [1.77, .475, -1.28, -.40]], cut: [.7, -2.45, 2.7, -.2],
    skin(z, [, w, h]) { return [[w + .010, h + .006, z], [Math.max(.515, w + .055), h - .035, z], [.505, -.78, z], [.40, -1.24, z]]; },
    draw({ dark, hoops, flat, deck, ring }) {
      const line = material('#8d9296'), black = material('#24272e'); hoops(line, [2.80], .016, { lift: .003 }); flat(line, [deck(-.012, .012, 1.72, 3.62)]);
      for (const s of [1, -1]) for (const z of [2.86, 3.10, 3.34, 3.58]) { const r = ring(z)[2]; box(dark, line, .022, .006, .022, s * r[0] * .90, r[1] + .003, z); }
      for (const s of [1, -1]) for (const z of [3.00, 3.08, 3.16]) flat(black, [deck(s * .35, s * .68, z, z + .04, .004)]);
    } },
  build({ fixed, m, on, d, dials, panes }) {
    // steel tubes along the walls, the way these aircraft are really built
    for (const s of [1, -1]) { const x = s * .415; rod(fixed, m.tube, [x, -.42, -.60], [x, -.42, .82], .014, 6); rod(fixed, m.tube, [x, -.96, -.60], [x, -.96, 1.20], .014, 6); for (const [a, b] of [[-.60, -.12], [-.12, .36], [.36, .82]]) { rod(fixed, m.tube, [x, -.96, a], [x, -.42, b], .011, 6); rod(fixed, m.tube, [x, -.96, b], [x, -.42, b], .011, 6); } }
    box(fixed, m.black, .05, .06, .16, .425, -.44, .52); box(fixed, m.red, .022, .012, .05, -.405, -.37, .30); rod(fixed, m.red, [-.40, -.40, .30], [-.40, -.37, .30], .006, 5);
    // red shoulder straps of the harness, wide enough to be seen at the lower edge
    for (const s of [1, -1]) rod(fixed, m.metal, [s * .02, -.60, .06], [s * .05, -.60, .06], .02, 6);
    on(g => {
      for (const [x, y, r] of [[.165, -.097, .062], [-.165, -.097, .062], [.295, -.155, .044], [-.295, -.155, .044], [.165, -.215, .046], [-.165, -.215, .046]]) mesh(g, new THREE.CylinderGeometry(r + .004, r + .010, .014, 16).rotateX(Math.PI / 2), m.carbon, x, y, .003);
      box(g, m.black, .172, .185, .020, 0, -.124, .001); box(g, m.red, .012, .034, .018, .072, -.262, -.008); for (const x of [.030, -.004, -.038, -.072]) { box(g, m.black, .024, .036, .008, x, -.262, -.002); box(g, m.key, .010, .022, .018, x, -.258, -.010); }
    });
    // left and right the two that matter most: load and speed; the small screen between them
    const G = [.165, -.097, .062], V = [-.165, -.097, .062], z = -.010;
    dial(d, dials, ...G, s => (s.g + 6) / 16, { ticks: 8, rim: '#d8272f' }); d.text('G', G[0], G[1] - .034, .013, WHITE, z); d.tenths(G[0], G[1] - .054, .014, WHITE, s => Math.min(9.9, Math.abs(s.g)), { z });
    dial(d, dials, ...V, s => s.kmh / 480, { ticks: 8, warn: .88, rim: '#e8e8e6' }); d.speed(V[0], V[1] - .040, .017, WHITE, { unit: .007, z });
    dial(d, dials, .295, -.155, .044, s => .2 + s.throttle * .7, { ticks: 7, warn: .88 }); d.text('RPM', .295, -.181, .008, WHITE, z); dial(d, dials, -.295, -.155, .044, s => s.agl % 1000 / 1000, { ticks: 10 }); d.number(-.295, -.185, .012, 4, WHITE, s => s.agl, { z });
    dial(d, dials, .165, -.215, .046, s => .3 + s.throttle * .45, { ticks: 5 }); d.text('OIL', .165, -.242, .008, WHITE, z); dial(d, dials, -.165, -.215, .046, s => .5 + s.up / 80, { ticks: 8 }); d.text('CLIMB', -.165, -.242, .007, WHITE, z);
    const adi = horizonPane(.150, .100, { scale: 8, sky: 0x2b8fd6, ground: 0x7a4a28 }); adi.position.set(0, -.090, -.0105); panes.attitude = adi; const y = hexColor('#ffd23c');
    d.bar(.046, -.090, .014, -.090, .004, y, -.013); d.bar(-.014, -.090, -.046, -.090, .004, y, -.013); d.poly(rect(0, -.090, .006, .006), y, -.013);
    d.poly(rect(0, -.171, .150, .064), hexColor('#101820'), -.0105); d.number(.036, -.176, .022, 4, '#5fe0ff', s => s.agl, { z: -.012 }); d.text('M', .036, -.194, .009, '#5fe0ff', -.012); d.number(-.040, -.176, .022, 3, '#5fe0ff', s => s.course, { z: -.012 }); d.text('HDG', -.040, -.194, .009, '#5fe0ff', -.012);
    words(d, LIST, .150, -.0195, .071, .019, -.009); box(fixed, m.carbon, .39, .008, .05, 0, -.236, .84);
  },
};
export const stuntSeat = paint => seat(STUNT, paint);
