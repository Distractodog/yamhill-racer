// The dirt bike from the rider's eyes: wide bars held high, a crossbar pad, the back of the number plate with a small
// speedometer, hoses over it, the long front fender ahead; your knees round the tank below.
import * as THREE from 'three';
import { mesh, box, rod, hull } from './truckbikeparts.js';
import { Display } from './dashdisplay.js';
import { mirrorGlass } from './mirrors.js';
import { limb, linings, seatedBody } from './cabinkit.js';
import { C, framedMirror, palette, unitWords } from './carcabin.js';
import { barGroup, bikeView, hose, riderArms, riderColours } from './bikeseat.js';

const EYE = [0, 1.02, -.06], HEAD = { yaw: 2.3, up: .9, down: 1.1, lean: .05, forward: .03 };
const METER = { at: [0, .820, .510], tilt: .62 };

export function buildDirtInterior(ud, paint, model) {
  const fixed = new THREE.Group(), { bars, frame, rest } = barGroup(ud), wear = riderColours(ud.rider, { jacket: '#f2f2ee', gloves: '#1d1f24' });
  const m = palette({ gold: '#c9a75c', metal: '#a9b2b9', steel: '#737d86', black: '#17191c', rubber: '#26292d', white: '#f0f0ea', back: '#cfd2cd', dark: '#34383d', suit: '#2c3138', boot: '#e4e4de', knee: '#d9dbd6', red: '#d8402f', knuckle: '#8f959b' });
  // forks and clamps
  for (const s of [1, -1]) {
    limb(frame, m.gold, [s * .092, .70, .478], [s * .092, .20, .625], .027, .027, 8); limb(frame, m.metal, [s * .092, .20, .625], [s * .092, -.18, .72], .019, .019, 6);
    limb(frame, m.red, [s * .092, .703, .477], [s * .092, .712, .474], .014, .014, 6);
    // bar: bent up and back, thick in the middle
    const P = [[.035, .745, .478], [.125, .752, .476], [.225, .805, .468], [.300, .808, .455], [.405, .802, .420]].map(([x, y, z]) => [s * x, y, z]);
    for (let i = 1; i < P.length; i++) limb(frame, i < 3 ? m.gold : m.steel, P[i - 1], P[i], i < 3 ? .0145 : .0125, .0125, 7);
    limb(frame, m.rubber, [s * .285, .808, .458], [s * .412, .8015, .418], .0175, .0175, 8); limb(frame, m.red, [s * .408, .802, .419], [s * .418, .801, .416], .021, .021, 8); limb(frame, m.rubber, [s * .278, .808, .460], [s * .284, .808, .4585], .026, .026, 8);
    box(frame, m.dark, .034, .032, .040, s * .245, .812, .470); rod(frame, m.metal, [s * .250, .812, .490], [s * .285, .812, .520], .007, 5); rod(frame, m.metal, [s * .285, .812, .520], [s * .385, .806, .487], .0065, 5);
    box(frame, m.metal, .030, .040, .050, s * .035, .735, .478);
  }
  box(frame, m.steel, .245, .030, .085, 0, .688, .486, -.25); box(frame, m.steel, .235, .035, .075, 0, .49, .54, -.25); limb(frame, m.metal, [0, .700, .482], [0, .712, .478], .020, .020, 6);
  rod(frame, m.gold, [.150, .757, .474], [-.150, .757, .474], .009, 6); limb(frame, paint, [.112, .757, .474], [-.112, .757, .474], .0235, .0235, 6); for (const s of [1, -1]) limb(frame, m.white, [s * .070, .757, .474], [s * .086, .757, .474], .0248, .0248, 6);
  // number plate: you see its back, folded edges and straps
  const plate = [[.095, .838, .560], [.118, .815, .566], [.105, .62, .606], [.060, .555, .620], [-.060, .555, .620], [-.105, .62, .606], [-.118, .815, .566], [-.095, .838, .560]];
  linings(frame, m.back, [0, .9, 0], [plate]); linings(frame, m.white, [0, .7, 3], [plate.map(([x, y, z]) => [x, y, z + .004])]);
  plate.slice(0, 3).forEach((a, i) => { const b = plate[i + 1]; for (const s of [1, -1]) limb(frame, m.white, [s * a[0], a[1], a[2]], [s * b[0], b[1], b[2]], .006, .006, 5); }); limb(frame, m.white, plate[0], plate[7], .006, .006, 5);
  for (const s of [1, -1]) box(frame, m.dark, .018, .012, .07, s * .055, .80, .535, .2);
  // the long front fender, in your paint, and its dark underside braces
  hull(frame, paint, [[1.30, .040, .728, .742, .034], [1.12, .092, .735, .775, .060], [.84, .105, .690, .745, .070], [.58, .085, .560, .610, .060], [.42, .060, .46, .50, .045]]);
  for (const s of [1, -1]) limb(frame, m.white, [s * .072, .745, .85], [s * .062, .775, 1.11], .006, .004, 4);
  // hoses: brake over the plate on the right, clutch and throttle cables on the left and right
  hose(frame, m.black, [[-.245, .825, .485], [-.215, .868, .545], [-.150, .872, .585], [-.105, .80, .610], [-.100, .55, .640], [-.115, .10, .68]], .0062);
  hose(frame, m.black, [[.245, .825, .485], [.205, .858, .540], [.130, .845, .565], [.085, .76, .555], [.060, .55, .50]], .0052);
  hose(frame, m.steel, [[-.268, .800, .468], [-.190, .752, .515], [-.100, .725, .525], [-.045, .60, .47]], .0048);
  // meter on the bar clamp
  box(frame, m.black, .124, .074, .026, METER.at[0], METER.at[1] - .008, METER.at[2] + .012, METER.tilt); box(frame, m.steel, .03, .05, .02, 0, .770, .530);
  // two small mirrors on stalks, turned to your eye
  const mirrors = [1, -1].map(s => ({ corners: framedMirror(frame, m.black, EYE, [s * .345, .925, .485], .104, .056, [s * .262, .822, .512], m.dark), at: s * -14, half: 13, v: [.16, .86] })), glass = mirrorGlass(mirrors); frame.updateMatrix();
  // you: knees out round the tank, tall boots on the pegs
  const arms = riderArms(fixed, frame, bars, { grip: [.348, .8053, .4375], axis: [-1, .05, .30], elbow: [.430, .700, .165], shoulder: [.205, .840, -.150] }, { sleeve: wear.jacket, glove: wear.gloves, pad: m.knuckle, cuff: m.red }, .0175);
  seatedBody(fixed, { suit: m.suit, dark: m.dark, boot: m.boot, belt: m.black }, { hip: [.115, .47, -.34], knee: [.255, .40, .135], ankle: [.235, -.05, -.10], toe: [.235, -.13, .07], chest: [.84, -.20], width: .185 });
  for (const s of [1, -1]) { limb(fixed, m.knee, [s * .262, .445, .10], [s * .262, .33, .165], .052, .046, 6); limb(fixed, m.red, [s * .262, .37, .150], [s * .262, .355, .158], .052, .052, 6); }
  limb(fixed, wear.jacket, [0, .52, -.30], [0, .85, -.20], .165, .192, 8, .64);
  mesh(fixed, new THREE.CylinderGeometry(.040, .046, .022, 8), m.black, 0, .408, .22); hose(fixed, m.black, [[0, .415, .22], [.02, .47, .27], [.01, .52, .40], [0, .50, .47]], .0045);      // fuel cap and its vent hose

  const d = new Display({ weight: .15 }), ink = C('#0c1512'), pale = C('#a9c2ae'), ghost = C('#9ab39f'), dull = C('#33463b'), red = C('#d23a20');
  d.poly([[-.056, -.031], [.056, -.031], [.056, .031], [-.056, .031]], pale, .001);
  const speed = [0, 1, 2].map(i => d.digit(.048 - i * .0235, -.016, .034, ink, ghost)), gear = d.digit(-.0345, .001, .022, red, ghost), words = unitWords(-.0255, -.0165, .0072, dull, 0, 0);
  const revs = Array.from({ length: 10 }, (_, i) => { const x = .0505 - i * .0112; return { h: d.poly([[x - .0044, .0235], [x + .0044, .0235], [x + .0044, .0285], [x - .0044, .0285]], ghost), on: i > 7 ? red : ink, off: ghost, lit: false }; });
  const lamp = d.poly([[-.052, -.027], [-.030, -.027], [-.030, -.023], [-.052, -.023]], ghost);
  const view = bikeView(ud, { model, eye: EYE, pitch: .12, head: HEAD, fov: 64, hidden: [ud.rider, ud.bars.children[0]], bars, frame, rest, arms, fixed, d, panel: { parent: frame, at: METER.at, tilt: METER.tilt }, speed, gear, words, revs, lamp, mirrorAt: [0, 1.05, -.5] });
  frame.add(glass); return view;
}
