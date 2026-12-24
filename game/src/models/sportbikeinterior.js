// The sport bike from the rider's eyes: tucked low behind a clear bubble, a bright screen with speed, gear and a row of
// revs, silver clamp and gold fork tops, short bars set low at your sides, the painted tank under your chest.
import * as THREE from 'three';
import { mesh, box, rod, hull } from './truckbikeparts.js';
import { Display } from './dashdisplay.js';
import { limb, linings, seatedBody, solid } from './cabinkit.js';
import { C, disc, framedMirror, onPanel, palette, unitWords } from './carcabin.js';
import { barGroup, bikeView, hose, riderArms, riderColours } from './bikeseat.js';

const EYE = [0, .94, .02], HEAD = { yaw: 2.2, up: .9, down: 1.1, lean: .05, forward: .03 };
const SCREEN = { at: [0, .683, .560], tilt: .60 };
// the bubble's edges, front to back: half outlines [x, y, z] from the middle to the side
const BASE = [[0, .575, .930], [.105, .578, .885], [.190, .588, .775], [.275, .590, .640]], MID = [[0, .690, .780], [.095, .686, .755], [.172, .672, .680], [.275, .665, .595]], TOP = [[0, .757, .600], [.090, .756, .590], [.170, .752, .565], [.250, .735, .535]];

export function buildSportBikeInterior(ud, paint, model) {
  const fixed = new THREE.Group(), { bars, frame, rest } = barGroup(ud), wear = riderColours(ud.rider, { jacket: '#f2f2ee', gloves: '#1d1f24' });
  const m = palette({ black: '#15171a', carbon: '#2f343a', dark: '#3d434a', silver: '#c3c9ce', metal: '#8b949c', gold: '#c9a24a', rubber: '#202327', white: '#eceeea', red: '#d8372b', suit: '#24282e', panel: '#50575f', lip: '#e3edf2', boot: '#e9e9e4', knuckle: '#a7adb3' });
  // clamp, fork tops and clip-ons turn with the bars
  linings(frame, m.silver, [0, 3, 0], [[[.158, .655, .505], [.060, .655, .470], [-.060, .655, .470], [-.158, .655, .505], [-.145, .655, .560], [.145, .655, .560]]]); linings(frame, m.metal, [0, .60, 0], [[[.158, .655, .505], [.060, .655, .470], [.060, .620, .470], [.158, .620, .505]], [[-.158, .655, .505], [-.060, .655, .470], [-.060, .620, .470], [-.158, .620, .505]], [[.060, .655, .470], [-.060, .655, .470], [-.060, .620, .470], [.060, .620, .470]]]);
  for (const s of [1, -1]) {
    limb(frame, m.gold, [s * .130, .690, .522], [s * .130, .40, .60], .029, .029, 8); limb(frame, m.red, [s * .130, .690, .522], [s * .130, .698, .520], .016, .016, 6);
    limb(frame, m.dark, [s * .130, .672, .520], [s * .235, .706, .505], .0165, .0145, 7); limb(frame, m.dark, [s * .235, .706, .505], [s * .425, .690, .445], .0145, .0135, 7);
    limb(frame, m.rubber, [s * .275, .7030, .4924], [s * .405, .6920, .4513], .0180, .0180, 8); limb(frame, m.silver, [s * .405, .692, .4513], [s * .432, .690, .4430], .020, .017, 8);
    box(frame, m.black, .040, .042, .046, s * .238, .708, .505); box(frame, s > 0 ? m.white : m.red, .012, .010, .008, s * .238, .722, .480);
    rod(frame, m.silver, [s * .240, .706, .530], [s * .285, .702, .555], .008, 5); rod(frame, m.silver, [s * .285, .702, .555], [s * .405, .692, .515], .007, 5);
  }
  mesh(frame, new THREE.CylinderGeometry(.020, .022, .016, 8), m.dark, 0, .660, .492); box(frame, m.black, .004, .008, .020, 0, .669, .492);
  limb(frame, m.dark, [-.185, .745, .535], [-.185, .775, .530], .017, .019, 7); limb(frame, m.dark, [-.215, .712, .515], [-.185, .750, .534], .006, .006, 5);                     // brake fluid pot
  hose(frame, m.black, [[-.185, .748, .545], [-.175, .70, .575], [-.150, .60, .58]], .0055); hose(frame, m.black, [[.250, .720, .520], [.200, .725, .565], [.140, .66, .575], [.120, .55, .57]], .0055);
  // screen on its bracket and the dark inner cowl round it
  box(fixed, m.black, .232, .128, .020, ...onPanel(SCREEN, 0, -.002, .012), SCREEN.tilt); box(fixed, m.dark, .222, .008, .026, ...onPanel(SCREEN, 0, .064, .008), SCREEN.tilt); for (const s of [1, -1]) disc(fixed, m.metal, .006, onPanel(SCREEN, s * .108, -.058, -.001), SCREEN.tilt, 6, .004);
  for (const s of [1, -1]) { const f = ([x, y, z]) => [s * x, y, z];
    linings(fixed, m.carbon, [0, 1.2, 0], [[[0, .600, .80], [.10, .600, .78], [.10, .640, .60], [0, .640, .60]].map(f), [[.10, .640, .60], [.10, .600, .78], [.185, .592, .76], [.250, .592, .60], [.225, .612, .52]].map(f)]);
    linings(fixed, paint, [0, 2, 0], [[[0, .583, .93], [.110, .586, .885], [.10, .602, .78], [0, .602, .80]].map(f), [[.110, .586, .885], [.200, .592, .775], [.185, .594, .76], [.10, .602, .78]].map(f), [[.200, .594, .775], [.310, .545, .700], [.332, .515, .50], [.262, .596, .60], [.250, .596, .62]].map(f), [[.262, .596, .60], [.332, .515, .50], [.300, .500, .42], [.235, .612, .52]].map(f)]); }
  // bubble: clear, with a dark edge
  const row = r => [...r.slice(1).reverse(), ...r.map(([x, y, z]) => [-x, y, z])], rows = [BASE, MID, TOP].map(row), O = [0, TOP[0][1] - .055, TOP[0][2]], p = [];
  for (let j = 1; j < 3; j++) for (let i = 1; i < rows[0].length; i++) { const a = rows[j - 1][i - 1], b = rows[j - 1][i], c = rows[j][i], e = rows[j][i - 1]; for (const v of [a, b, c, a, c, e]) p.push(v[0] - O[0], v[1] - O[1], v[2] - O[2]); }
  const bubble = new THREE.Mesh(solid(p), new THREE.MeshLambertMaterial({ color: '#cfe8f4', transparent: true, opacity: .25, depthWrite: false, side: THREE.DoubleSide, flatShading: true })); bubble.name = 'interior-windscreen'; bubble.position.set(...O); bubble.renderOrder = 2;
  const edge = [rows[0][0], rows[1][0], ...rows[2], rows[1].at(-1), rows[0].at(-1)]; hose(fixed, m.black, [...edge.slice(0, 3)], .0045); hose(fixed, m.black, [...edge.slice(-3)], .0045); hose(fixed, m.lip, rows[2], .0045); for (const s of [1, -1]) for (const q of [MID[3], BASE[2]]) mesh(fixed, new THREE.IcosahedronGeometry(.007, 0), m.silver, s * q[0], q[1] + .003, q[2] - .004);
  // mirrors on the cowl, turned to your eye
  const mirrors = [1, -1].map(s => ({ corners: framedMirror(fixed, m.black, EYE, [s * .405, .815, .665], .140, .062, null, paint), at: s * -15, half: 13, v: [.16, .86] })); for (const s of [1, -1]) limb(fixed, m.black, [s * .268, .590, .625], [s * .385, .800, .690], .013, .010, 5);
  // the tank: broad shoulders in your paint, a black pad and the filler cap
  hull(fixed, paint, [[.445, .085, .52, .662, .050], [.33, .150, .42, .672, .085], [.10, .245, .30, .625, .145], [-.14, .225, .25, .545, .140], [-.33, .14, .25, .37, .09]]);
  linings(fixed, m.carbon, [0, 3, 0], [[[.055, .633, .10], [-.055, .633, .10], [-.060, .555, -.13], [.060, .555, -.13]]]); const cap = mesh(fixed, new THREE.CylinderGeometry(.050, .054, .016, 10), m.silver, 0, .661, .235); cap.rotation.x = -.2; mesh(fixed, new THREE.CylinderGeometry(.030, .030, .008, 8), m.dark, 0, .672, .233).rotation.x = -.2;
  // you: arms down to the bars, knees against the tank
  const arms = riderArms(fixed, frame, bars, { grip: [.340, .6975, .4720], axis: [-1, .085, .316], elbow: [.395, .600, .200], shoulder: [.200, .755, -.110] }, { sleeve: wear.jacket, glove: wear.gloves, pad: m.knuckle, cuff: m.red }, .0180);
  seatedBody(fixed, { suit: m.suit, dark: m.panel, boot: m.boot, belt: m.black }, { hip: [.130, .47, -.44], knee: [.345, .36, .06], ankle: [.355, .00, -.30], toe: [.375, -.07, -.12], chest: [.76, -.17], width: .180 });
  limb(fixed, wear.jacket, [0, .52, -.42], [0, .77, -.16], .155, .186, 8, .66); for (const s of [1, -1]) box(fixed, m.white, .024, .080, .120, s * .420, .34, .05);

  // the screen: revs across the top, speed big, gear in its own box
  const d = new Display({ weight: .15 }), white = C('#f4f9ff'), off = C('#10202b'), back = C('#0a1720'), cyan = C('#38d2f5'), amber = C('#ffb52e'), red = C('#ff3b2c'), dull = C('#8fb4c4'), revs = [];
  d.poly([[-.104, -.052], [.104, -.052], [.104, .054], [-.104, .054]], back, .001); d.poly([[-.098, -.045], [-.042, -.045], [-.042, .024], [-.098, .024]], C('#143242'));
  for (let i = 0; i < 20; i++) { const x = .0965 - i * .0101, h = .008 + i * .00035; revs.push({ h: d.poly([[x - .0040, .034], [x + .0040, .034], [x + .0040, .034 + h], [x - .0040, .034 + h]], off), on: i > 16 ? red : i > 12 ? amber : cyan, off, lit: false }); }
  const speed = [0, 1, 2].map(i => d.digit(.093 - i * .037, -.028, .053, white, back)), gear = d.digit(-.0560, -.036, .052, amber, C('#143242'), -.001), words = unitWords(.0155, -.045, .0110, dull, 0, 0), lamp = d.poly([[.075, -.046], [.093, -.046], [.093, -.039], [.075, -.039]], off);
  const arrow = s => d.poly([[s * .062 + s * .010, -.0425], [s * .062, -.0370], [s * .062, -.0480]], off), arrows = { 1: arrow(.55), [-1]: arrow(.18) };
  const view = bikeView(ud, { model, eye: EYE, pitch: .08, head: HEAD, fov: 64, hidden: [ud.rider, ud.bars.children.find(o => o.isLOD)], cut, bars, frame, rest, arms, fixed, d, panel: { at: SCREEN.at, tilt: SCREEN.tilt }, speed, gear, words, revs, lamp, arrows, mirrorAt: [0, .98, -.4], mirrors, still: 2 });
  view.group.add(bubble); return view;
}
// the outside's closed dark screen, its small dash and its mirrors: the ones above stand in their place
function cut(p, o) {
  if (o.material.userData.cosmeticRole) return false;
  return p.y > .475 && p.z > .36 && p.z < .93 && Math.abs(p.x) < .222 || Math.abs(p.x) > .20 && p.y > .50 && p.z > .54 && p.z < .70 || Math.abs(p.x) < .07 && p.y > .56 && p.z > 0 && p.z < .15;
}
