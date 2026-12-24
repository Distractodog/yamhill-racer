// Building kit for a jet's cockpit judged by the view straight ahead: a wide closed shell with rails that run past you, the
// nose ahead of the glare shield, the pilot with a hand on each control, a full-width dashboard and head-up symbols that lie
// on the world. fighterseats.js puts it together. Everything is in metres from the pilot's resting eye:
// +x left, +y up, +z forward. The inside is its own shape (wider and higher than the outside allows), only ever seen from inside.
import * as THREE from 'three';
import { material, mesh, box, rod, batch } from './truckbikeparts.js';
import { linings, strips, mirror, limb, seatedBody, cutOpening, solid } from './cabinkit.js';
import { loft } from './planekit.js';
import { gripHand } from './hands.js';
import { hoops, loftRing, soup } from './airparts.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Display, setNumber } from './dashdisplay.js';
import { aircraftSpeed } from '../units.js';

const lerp = (a, b, t) => a + (b - a) * t;
export const FLOOR = -1.05, BACK = -.68, FRONT = 1.75;
// number table [z, …values] read at z
const at = (table, z) => { let j = 1; while (j < table.length - 1 && z > table[j][0]) j++; const a = table[j - 1], b = table[j], t = Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0]))); return a.map((v, i) => lerp(v, b[i], t)); };
export const hexColor = c => new THREE.Color(c);

// The canopy: [z, half width at the sill, sill height, top height]; `sill` = how high the rail sits, `wide` = half width at the seat.
export function shape({ sill = -.25, wide = .52, top = .27 }) {
  const table = [[BACK, wide - .05, sill, top - .13], [-.2, wide - .01, sill, top - .01], [.4, wide, sill, top], [.85, wide - .02, sill - .01, top - .08], [1.25, wide - .11, sill - .06, .02], [FRONT, .26, -.405, -.355]];
  return {
    table, at: z => at(table, z),
    ring(z, inset = 0) { const [, w, h, t] = at(table, z), d = t - h; return [[0, t], [w * .42, t - d * .04], [w * .80, t - d * .28], [w * .99, t - d * .62], [w, h]].map(([x, y]) => { const l = Math.hypot(x, y - h) || 1; return [x - x / l * inset, y - (y - h) / l * inset, z]; }); },
  };
}

// a group's meshes moved by a matrix and handed on to `to`, so tilted panels still end up in the one merged mesh
export function place(to, matrix, fill) {
  const g = new THREE.Group(); fill(g);
  for (const c of [...g.children]) { c.updateMatrix(); c.matrix.premultiply(matrix).decompose(c.position, c.quaternion, c.scale); to.add(c); }
}
export const tilt = (x, y, z, rx = 0, ry = 0, rz = 0) => new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')).setPosition(x, y, z);

// ---------------------------------------------------------------- shell: walls, rails, bulkhead, seat, glass
export function buildShell(fixed, S, m, { rail = .075, coaming, consoleTop = -.37, bow = null, rearBow = true }) {
  const Z = [BACK, -.2, .4, .85, 1.25, 1.62], eye = [0, 0, 0];
  const inner = z => { const [, w, h] = S.at(z); return [w - rail * Math.min(1, w / .4), h - .05, z]; }, wallX = z => Math.min(.47, inner(z)[0]);
  const wall = strips(Z.map(z => [inner(z), [wallX(z), h2(S, z), z], [wallX(z), FLOOR, z]])); linings(fixed, m.tub, eye, [...wall, ...wall.map(mirror)]);
  linings(fixed, m.floor, eye, Z.slice(1).map((z, i) => [[wallX(Z[i]), FLOOR, Z[i]], [wallX(z), FLOOR, z], [-wallX(z), FLOOR, z], [-wallX(Z[i]), FLOOR, Z[i]]]));
  const f = inner(1.62); linings(fixed, m.floor, eye, [[f, [f[0], FLOOR, 1.62], [-f[0], FLOOR, 1.62], [-f[0], f[1], 1.62]]]);
  const b = S.at(BACK); linings(fixed, m.tub, eye, [[[b[1], b[2] + .16, BACK], [b[1], b[2], BACK], [wallX(BACK), FLOOR, BACK], [-wallX(BACK), FLOOR, BACK], [-b[1], b[2], BACK], [-b[1], b[2] + .16, BACK]]]);
  // rail: inner lip, padded top, outer edge down to the skin
  const R = strips([BACK, -.2, .15, .4, .62, .85, 1.05, 1.25, 1.5, FRONT].map(z => { const [, w, h] = S.at(z), k = Math.min(1, w / .4); return [[w - rail * k, h - .055, z], [w - (rail - .004) * k, h - .008, z], [w - rail * .55 * k, h + .010, z], [w - .008, h + .010, z], [w + .035, h - .008, z]]; }));
  R.forEach((q, i) => linings(fixed, i % 4 === 0 ? m.railSide : i % 4 === 2 ? m.rail : m.railEdge, [0, 1.2, q[0][2]], [q, mirror(q)]));
  // latches and rivets along the rail
  for (const s of [1, -1]) for (const z of [-.35, .06, .47]) { const [, w, h] = S.at(z); box(fixed, m.black, .020, .016, .085, s * (w - rail * .5), h + .014, z); box(fixed, m.metal, .012, .012, .030, s * (w - rail * .5), h + .024, z + .01); }
  if (coaming) {
    const lip = coaming.lip(S), n = lip.length, up = [1.05, 1.25, 1.5, FRONT].map(z => { const [, w, h] = S.at(z), k = (z - .9) / (FRONT - .9); return lip.map(([x, y], i) => [i === n - 1 ? w - rail * Math.min(1, w / .4) : lerp(x, x * w / .5, k), i === n - 1 ? lerp(h - .03, h + .004, k) : lerp(y, h + .004, Math.min(1, k * 1.1)), z]); });
    const top = strips([lip, ...up]); linings(fixed, m.coaming, [0, 1, .6], [...top, ...top.map(mirror)]);
    const low = lip.map(([x, y, z]) => [x, y - coaming.thick, z + .004]), roll = strips([lip, low]); linings(fixed, m.lip, eye, [...roll, ...roll.map(mirror)]);
    const under = strips([low, low.map(([x, y, z]) => [x, y - .004, z + .10])]); linings(fixed, m.black, [0, -1, .6], [...under, ...under.map(mirror)]);
  }
  // side consoles and their padded armrests
  for (const s of [1, -1]) {
    const h = consoleTop - FLOOR; box(fixed, m.console, .205, h, 1.12, s * .368, FLOOR + h / 2, .20); box(fixed, m.consoleTop, .200, .010, 1.10, s * .368, consoleTop + .004, .20);
    box(fixed, m.pad, .11, .045, .30, s * .405, consoleTop + .028, -.02);
    for (const [k, z] of [.36, .46, .71].entries()) { box(fixed, m.black, .15, .008, .085, s * .372, consoleTop + .012, z); for (const x of [-.045, -.015, .015, .045]) k % 2 ? box(fixed, m.key, .011, .018, .011, s * .372 + x, consoleTop + .022, z) : mesh(fixed, new THREE.CylinderGeometry(.010, .012, .016, 7), m.metal, s * .372 + x, consoleTop + .022, z); }
  }
  for (const s of [1, -1]) for (const z of [.64, .74]) { const [x] = inner(z); box(fixed, m.floor, .010, .060, .080, s * (x - .006), S.at(z)[2] - .100, z); for (const u of [-.024, 0, .024]) for (const v of [-.014, .014]) box(fixed, m.key, .010, .010, .010, s * (x - .013), S.at(z)[2] - .100 + v, z + u); }
  // front bow: a thick frame that ends on the rails; the rear arch sits behind the head
  const arch = (z, wide, deep, mats) => {
    const o = S.ring(z, .006), i = S.ring(z, wide), i2 = S.ring(z + deep, wide), o2 = S.ring(z + deep, .006);
    i[4][1] = o[4][1]; i2[4][1] = o2[4][1]; i[4][0] = o[4][0] - wide; i2[4][0] = o2[4][0] - wide;
    for (const [a, b, mat, to] of [[o, i, mats[0], [0, .02, -.6]], [i, i2, mats[1], [0, 0, z]], [o2, i2, mats[1], [0, 0, 3]]]) { const q = strips([a, b]); linings(fixed, mat, to, [...q, ...q.map(mirror)]); }
  };
  if (bow) arch(bow.z, bow.wide, bow.deep, [m.frame, m.frameDark]);
  if (rearBow) arch(-.42, .045, .05, [m.frame, m.frame]);
  // ejection seat behind and below you
  box(fixed, m.seat, .42, .13, .54, 0, -.90, -.07); box(fixed, m.cushion, .34, .035, .48, 0, -.815, -.06);
  const back = -.16; box(fixed, m.seat, .42, .74, .08, 0, -.47, -.46, back); box(fixed, m.cushion, .31, .52, .035, 0, -.50, -.405, back);
  for (const s of [1, -1]) { box(fixed, m.seat, .035, .20, .46, s * .215, -.84, -.08); box(fixed, m.floor, .05, .95, .06, s * .15, -.43, -.57, back); box(fixed, m.seat, .04, .20, .11, s * .165, -.03, -.44); }
  box(fixed, m.seat, .30, .22, .12, 0, -.03, -.50); box(fixed, m.pad, .27, .18, .05, 0, -.03, -.425); box(fixed, m.red, .10, .02, .012, 0, .088, -.45);
  const loop = [[-.035, -.80, .18], [-.045, -.70, .20], [.045, -.70, .20], [.035, -.80, .18]]; for (let i = 1; i < 4; i++) rod(fixed, i === 2 ? m.yellow : m.black, loop[i - 1], loop[i], .009, 5);
}
const h2 = (S, z) => S.at(z)[2] - .16;

export function buildGlass(group, S, { tint = 0x9fc4d6, opacity = .045, streaks = true }) {
  const Z = [BACK, -.2, .4, .85, 1.25, FRONT], rings = Z.map(z => { const r = S.ring(z); r.push([r[4][0] + .045, r[4][1] - .012, z]); return r; }), panes = strips(rings), q = (a, b) => [a, b, ...mirror([b, a])], back = S.ring(BACK), front = S.ring(FRONT), low = [[back[4][0], back[4][1] + .15, BACK], ...mirror([[back[4][0], back[4][1] + .15, BACK]])];
  const rear = [low[1], low[0], ...back.slice(0, 4).reverse(), ...mirror(back.slice(1, 4))];
  const clear = new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
  const canopy = linings(group, clear, [0, 0, 0], [...panes, ...panes.map(mirror), rear, q(front[0], front[4])]); canopy.name = 'cabin-glass';
  if (streaks) {
    const R = [[.30, .13], [.50, .04], [.60, .02]].flatMap(([z, w]) => { const [a, b, c, d] = [z, z + w, z + .20, z + .20 + w].map(k => S.ring(k, .006)); return [[c[1], d[1], b[2], a[2]], [a[2], b[2], b[3], a[3]]]; });
    linings(group, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .075, depthWrite: false }), [0, 0, 0], [...R, ...R.map(mirror)]).name = 'cabin-streaks';
  }
  return canopy;
}

// ---------------------------------------------------------------- your own nose and shoulders, in the live paint
// Sections [z, half width, bottom, top] tip to windscreen. Its top is a little longer and higher than the outside model's.
const NOSE = [[6.05, .05, -.62, -.540], [5.35, .27, -.95, -.512], [4.35, .50, -1.25, -.482], [3.0, .74, -1.45, -.446], [1.60, .92, -1.6, -.415]];
export function buildNose(group, S, hull, trim, eye, { stripes }) {
  const paint = [], tip = NOSE.slice(0, 2), skin = strips([BACK - .1, -.2, .4, .85, 1.25, 1.62, 1.8].map(z => {
    const [, w, h] = S.at(z), t = Math.min(1, Math.max(0, (z - .4) / 1.3)), x = lerp(.86, .60, t), y = lerp(h - .055, -.62, t * t);
    return [[w + .033, h - .008, z], [x, y, z], [x + .02, y - .10, z], [.72, -.95, z]];
  }));
  const top = linings(new THREE.Group(), hull.material, [0, 9, .4], [...skin, ...skin.map(mirror)]).geometry;
  // the rest of the outside hull, with everything under the cockpit taken out
  const body = cutOpening(hull.geometry, [[.95, 1.25], [.95, 4.3], [-.95, 4.3], [-.95, 1.25]], .05).translate(0, -eye[0], -eye[1]);
  paint.push(soup(loft(NOSE.slice(1))), soup(top), soup(body));
  const shell = new THREE.Mesh(mergeGeometries(paint), hull.material); shell.name = 'cabin-hull'; shell.receiveShadow = hull.receiveShadow; group.add(shell);
  // grey radome and probe, dark panel lines and hatches
  const dark = new THREE.Group(), m = { radome: material('#5d656d'), line: material('#8b939a'), probe: material('#2a2e36'), matt: material('#2b3036') }, ring = loftRing(NOSE);
  mesh(dark, loft(tip), m.radome); const probe = mesh(dark, new THREE.CylinderGeometry(.010, .022, .55, 5), m.probe, 0, -.575, 6.28); probe.rotation.x = Math.PI / 2;
  mesh(dark, hoops(ring, [5.32], .05), m.probe); mesh(dark, hoops(ring, [4.62, 3.62, 2.72, 2.02], .022, { lift: .003 }), m.line);
  const deck = (x0, x1, z0, z1, lift) => [[x0, z0], [x0, z1], [x1, z1], [x1, z0]].map(([u, z]) => { const r = ring(z), k = r[2][0]; return [u * k, r[2][1] + lift, z]; });
  linings(dark, m.line, [0, 9, 3], [deck(-.52, -.47, 2.02, 4.62, .003), deck(.47, .52, 2.02, 4.62, .003), deck(-.05, .05, 4.62, 5.3, .003)]);
  if (stripes === 'matt') linings(dark, m.matt, [0, 9, 3], [deck(-.55, .55, 1.7, 3.0, .006), deck(-.55, .55, 3.0, 4.35, .006), deck(-.55, .55, 4.35, 5.0, .006)]);
  for (const s of [1, -1]) { const r = ring(3.1); box(dark, m.probe, .012, .045, .10, s * r[2][0] * .86, r[2][1] + .02, 3.1); }   // little air-data vanes
  batch(dark); const plain = dark.children[0]; plain.name = 'cabin-nose'; group.add(plain);
  // orange, in the trim paint of the Garage
  const bands = [];
  if (stripes !== 'arrow') for (const [z0, z1] of [[1.62, 3.0], [3.0, 4.35], [4.35, 5.28]]) for (const s of [1, -1]) bands.push(deck(s * .66, s * .90, z0, z1, .006));
  if (stripes === 'arrow') { bands.push(deck(-.13, .13, 1.7, 3.0, .006), deck(-.13, .13, 3.0, 4.2, .006)); for (const s of [1, -1]) { const e = deck(0, s * .95, 3.55, 4.05, .008), g = deck(0, s * .95, 3.75, 4.3, .008); bands.push([g[1], [e[1][0], e[1][1], 4.02], e[3], g[3]]); } }
  const band = linings(group, trim, [0, 9, 3], bands); band.name = 'cabin-trim'; band.castShadow = false;
  return shell;
}

// ---------------------------------------------------------------- the pilot
export function buildPilot(fixed, m, { knee = [.165, -.365, .60], hip = [.10, -.66, -.10] } = {}) {
  for (const s of [1, -1]) { box(fixed, m.metal, .11, .12, .02, s * .155, -.965, 1.16, -.45); rod(fixed, m.metal, [s * .155, -1.0, 1.17], [s * .155, FLOOR, 1.36], .012, 5); }
  seatedBody(fixed, m, { hip, knee, ankle: [.155, -.98, .98], toe: [.155, -.90, 1.13], chest: [-.33, -.27] });
  const dir = new THREE.Vector3(knee[0] - hip[0], knee[1] - hip[1], knee[2] - hip[2]), pitch = -Math.atan2(dir.y, Math.hypot(dir.x, dir.z)), yaw = Math.atan2(dir.x, dir.z);
  // knee pads and, on the left thigh, the pilot's note board: what you see of your own legs without looking down
  for (const s of [1, -1]) place(fixed, tilt(s * knee[0], knee[1], knee[2], pitch, s * yaw), g => {
    limb(g, m.suitLight, [0, -.004, -.12], [0, -.002, -.015], .069, .068, 8); box(g, m.dark, .144, .014, .014, 0, .030, -.125); box(g, m.belt, .05, .012, .05, -s * .02, .066, -.06);
    if (s > 0) { box(g, m.black, .115, .010, .155, 0, .074, -.215); box(g, m.paper, .100, .004, .130, 0, .081, -.215); for (const z of [-.17, -.195, -.22, -.245]) box(g, m.dark, .070, .002, .004, .004, .0835, z); }
  });
}
// A control with its gloved hand, forearm and upper arm: one mesh that turns about its foot.
export function buildHandle(group, mat, m, { foot, grip, axis, elbow, shoulder, side, thick, colors, gain }, extra) {
  const pivot = new THREE.Group(), g = new THREE.Group(), to = p => p.map((v, i) => v - foot[i]); pivot.position.set(...foot); pivot.add(g);
  extra(g, to); gripHand(g, { at: to(grip), axis, elbow: to(elbow), shoulder: to(shoulder), side, thick, colors });
  // a stitched back plate and a turned-up cuff with a light edge, so the glove reads at a glance
  batch(g); g.children[0].material.dispose(); g.children[0].material = mat; flood(g.children[0].geometry, foot); group.add(pivot); pivot.gain = gain; return pivot;
}

// ---------------------------------------------------------------- live read-outs
// unlit colours, black = nothing there
export function litMaterial(o = {}) {
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false, ...o });
  mat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'if ( max( vColor.r, max( vColor.g, vColor.b ) ) < .004 ) discard;\n#include <color_fragment>'); };
  mat.customProgramCacheKey = () => 'cockpit-lit'; return mat;
}
const OFF = new THREE.Color(0, 0, 0);
// What all instruments show, worked out once: state.read(v, env)
export function flightState() {
  const s = { speed: 0, mach: false, unit: 0, alt: 0, agl: 0, up: 0, g: 1, throttle: 0, heading: 0, course: 0, bank: 0, pitch: 0, guided: 4, flares: 6, ready: true, locked: false, gear: false, flaps: false, brake: false, stall: false, pull: false, missile: false };
  return Object.assign(s, { read(v, env) {
    const q = v.renderQuat, a = aircraftSpeed(v.vel.length(), s.mach); s.mach = a.inMach; s.speed = s.mach ? Math.round(a.value * 100) : a.value; s.unit = s.mach ? 2 : a.unit === 'mph' ? 1 : 0;
    s.alt = Math.max(0, v.renderPos.y); s.agl = v.agl ?? s.alt; s.up = v.vel.y; s.g = v.gLoad ?? 1; s.throttle = v.throttle ?? 0;
    s.heading = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)); s.course = Math.round((Math.PI - s.heading) / Math.PI * 180 + 360) % 360;
    s.bank = Math.atan2(2 * (q.x * q.y + q.w * q.z), 1 - 2 * (q.x * q.x + q.z * q.z)); s.pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (q.y * q.z - q.w * q.x))));
    const w = env?.weapons; if (w) { s.guided = w.guided.stores.guided; s.flares = w.guided.stores.flares; s.locked = w.guided.lock.locked; s.ready = !(w.core.cooldown > 0); s.missile = !!w.guided.warning; }
    s.gear = v.gear > .5; s.flaps = v.flaps > 0; s.brake = (v.speedBrake || 0) > .1; s.stall = !!v.stall; s.pull = !!v.pullUp;
  } });
}
// A flat sheet of live numbers, words, bars and lamps. x is to the pilot's LEFT as everywhere; each read-out keeps its own update.
export class Sheet extends Display {
  constructor() { super(); this.live = []; }
  text(text, x, y, h, color, z = 0) { const long = (text.length * 3 - 1) * h / 4; return this.word(text, x + long / 2, y, h, hexColor(color), z); }
  // digits centred on x; get(state) → whole number, or null for none
  number(x, y, h, count, color, get, { z = 0, off = OFF, every = 6 } = {}) {
    const on = hexColor(color), step = h * .68, d = Array.from({ length: count }, (_, i) => this.digit(x + (count - 1) / 2 * step - i * step, y, h, on, off, z)); let tick = 0;
    this.live.push(s => { if (tick++ % every) return; const n = get(s); if (n === null) for (const q of d) this.setDigit(q, ' '); else setNumber(this, d, n); }); return d;
  }
  // a figure with one decimal, the point at x
  tenths(x, y, h, color, get, o = {}) { this.number(x + h * .56, y, h, 1, color, s => Math.min(9, Math.floor(get(s) + .05)), o); this.number(x - h * .40, y, h, 1, color, s => Math.round(get(s) * 10) % 10, o); this.poly(rect(x + h * .10, y + h * .06, h * .15, h * .15), hexColor(color), o.z); }
  // speed in the player's units, with the point of the Mach number and the right unit beside or below it
  speed(x, y, h, color, { unit = h * .5, below = true, z = 0 } = {}) {
    this.number(x, y, h, 4, color, s => s.mach ? null : s.speed, { z }); const on = hexColor(color), dot = this.poly(rect(x + h * .34, y + h * .07, h * .16, h * .16), OFF, z);
    for (const [at, ten] of [[.74, 100], [-.10, 10], [-.78, 1]]) this.number(x + h * at, y, h, 1, color, s => s.mach ? Math.floor(s.speed / ten) % 10 : null, { z: z - .0004 }); let was = -1;
    const words = ['KM/H', 'MPH', 'MACH'].map(t => this.text(t, below ? x : x - h * 2.3, below ? y - unit * 1.75 : y, unit, '#000000', z));
    this.live.push(s => { if (s.unit === was) return; was = s.unit; words.forEach((w, i) => w.forEach(b => this.paint(b, i === was ? on : OFF))); this.paint(dot, was === 2 ? on : OFF); });
  }
  lamp(poly, on, off, get, z = 0) { const a = hexColor(on), b = hexColor(off), h = this.poly(poly, b, z); let was = false; this.live.push(s => { const n = !!get(s); if (n !== was) { was = n; this.paint(h, n ? a : b); } }); return h; }
  // n blocks from (x, y), step (dx, dy), size w × h, lit up to get(state) 0..1
  blocks(x, y, dx, dy, w, h, n, on, off, get, z = 0) { for (let i = 0; i < n; i++) this.lamp(rect(x + dx * i, y + dy * i, w, h), typeof on === 'function' ? on(i / n) : on, off, s => get(s) * n > i + .02, z); }
  update(s) { for (let i = 0; i < this.live.length; i++) this.live[i](s); this.flush(); }
}
export const rect = (x, y, w, h) => [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]];
export const disc = (x, y, r, n = 20) => Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * 2 * Math.PI) * r, y + Math.sin(i / n * 2 * Math.PI) * r]);
export function ringOn(d, x, y, r, w, color, n = 24, z = 0, from = 0, to = Math.PI * 2) { for (let i = 0; i < n; i++) { const a = lerp(from, to, i / n), b = lerp(from, to, (i + 1) / n); d.poly([[x + Math.sin(a) * r, y + Math.cos(a) * r], [x + Math.sin(b) * r, y + Math.cos(b) * r], [x + Math.sin(b) * (r - w), y + Math.cos(b) * (r - w)], [x + Math.sin(a) * (r - w), y + Math.cos(a) * (r - w)]], hexColor(color), z); } }

// artificial horizon on a pane w × h, `scale` radians per metre; a thin white horizon and a pitch line every 10 degrees
export function horizonPane(w, h, { round = false, lines = true, scale = 7, sky = 0x2f86c4, ground = 0x8a5a30 } = {}) {
  const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { bank: { value: 0 }, pitch: { value: 0 }, dim: { value: 1 }, sky: { value: new THREE.Color(sky) }, ground: { value: new THREE.Color(ground) } },
    vertexShader: 'varying vec2 at; void main() { at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 at; uniform float bank, pitch, dim; uniform vec3 sky, ground;
      void main() { float u = dot(at, vec2(cos(bank), -sin(bank))) * ${scale.toFixed(3)}, h = dot(at, vec2(sin(bank), cos(bank))) * ${scale.toFixed(3)} + pitch, px = fwidth(h) + 1e-5;
        vec3 c = mix(ground * (1.0 - .35 * clamp(-h * 1.6, 0.0, 1.0)), sky * (1.0 - .45 * clamp(h * 1.6, 0.0, 1.0)), smoothstep(-px, px, h));
        float k = abs(fract(h / .17453 + .5) - .5) * .17453, wide = abs(fract(h / .34907 + .5) - .5) < .25 ? .22 : .12;
        ${lines ? '' : '//'} c = mix(c, vec3(.9), (1.0 - smoothstep(px * .5, px * 1.3, k)) * step(abs(u), wide) * step(.05, abs(h)));
        ${lines ? '' : '//'} c = mix(c, vec3(1.0), 1.0 - smoothstep(px, px * 2.0, abs(h)));
        gl_FragColor = vec4(c * dim, 1.0);
        #include <colorspace_fragment>
      }` });
  const m = new THREE.Mesh(round ? new THREE.CircleGeometry(w / 2, 28) : new THREE.PlaneGeometry(w, h), mat); m.name = 'attitude'; return m;
}
// Head-up symbols at distance D that lie on the world: horizon and pitch lines, clipped to a window [half width, bottom, top].
export function ladder(D, window, { color, reach = 1, step = 5, gap = .035, long = .11 }) {
  const d = new Display(), c = hexColor(color), rad = Math.PI / 180;
  const figure = (n, x, y) => { for (const [i, c] of [...'abcdefg'].entries()) if (!({ 0: 'g', 1: 'adefg', 2: 'cf', 3: 'ef', 4: 'ade', 5: 'be', 6: 'b', 7: 'defg', 8: '', 9: 'e' })[n].includes(c)) { const [u, v, w, z] = [[0, 1, 1, 1], [1, 1, 1, .5], [1, .5, 1, 0], [0, 0, 1, 0], [0, .5, 0, 0], [0, 1, 0, .5], [0, .5, 1, .5]][i]; d.bar(x + .0025 - u * .005, y + v * .010, x + .0025 - w * .005, y + z * .010, .0014, hexColor(color)); } };
  for (let a = -90; a <= 90; a += Math.abs(a) >= 30 && a !== -30 ? 10 : step) {
    const y = a * rad * D; if (!a) { for (const s of [1, -1]) d.bar(s * gap, 0, s * reach, 0, .0022, c); continue; }
    for (const s of [1, -1]) {
      if (a > 0) d.bar(s * gap, y, s * long, y, .0017, c); else for (let i = 0; i < 3; i++) { const l = (long - gap) / 3; d.bar(s * (gap + l * i), y, s * (gap + l * (i + .6)), y, .0017, c); }
      d.bar(s * long, y, s * long, y - Math.sign(a) * .008, .0017, c);
      const t = String(Math.abs(a)); [...t].forEach((ch, i) => figure(+ch, s * (long + .010 + t.length * .003) + ((t.length - 1) / 2 - i) * .008, y - .005));
    }
  }
  const uniforms = { bank: { value: 0 }, pitch: { value: 0 }, box: { value: new THREE.Vector3(...window) }, dim: { value: 1 } };
  const make = (shadow) => new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexColors: true,
    vertexShader: `uniform float bank, pitch; varying vec2 at; varying vec3 tone; void main() { tone = color; vec2 q = vec2(position.x, position.y - pitch * ${D.toFixed(3)}); float c = cos(bank), s = sin(bank);
      at = vec2(q.x * c + q.y * s, -q.x * s + q.y * c); ${shadow ? 'at += vec2(-.0011, -.0011);' : ''} gl_Position = projectionMatrix * modelViewMatrix * vec4(at, position.z${shadow ? ' + .002' : ''}, 1.0); }`,
    fragmentShader: `uniform vec3 box; uniform float dim; varying vec2 at; varying vec3 tone; void main() { if (max(tone.r, max(tone.g, tone.b)) < .004 || abs(at.x) > box.x || at.y < box.y || at.y > box.z) discard;
      ${shadow ? 'gl_FragColor = vec4(0.0, .05, .03, .42);' : 'gl_FragColor = vec4(tone * dim, .96);'}
      #include <colorspace_fragment>
    }` });
  const front = d.build(make(false)), back = new THREE.Mesh(front.geometry, make(true)); front.name = 'hud-ladder'; back.name = 'hud-ladder-shade'; front.renderOrder = 6; back.renderOrder = 5;
  for (const m of [front, back]) { m.position.z = D; m.frustumCulled = false; } return { meshes: [back, front], uniforms };
}
// a sheet in front of the eye with a thin dark shade behind every stroke, so it reads against a pale sky
export function floating(sheet, D) {
  const front = sheet.build(litMaterial({ transparent: true, depthWrite: false })), dark = litMaterial({ transparent: true, depthWrite: false, opacity: .42 }), was = dark.onBeforeCompile;
  dark.onBeforeCompile = s => { was(s); s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = vec3( 0.0, .05, .03 );\n#include <opaque_fragment>'); }; dark.customProgramCacheKey = () => 'cockpit-shade';
  const back = new THREE.Mesh(front.geometry, dark); front.name = 'hud-numbers'; back.name = 'hud-numbers-shade'; front.position.z = D; back.position.set(-.0011, -.0011, D + .002); front.renderOrder = 6; back.renderOrder = 5;
  for (const m of [front, back]) m.frustumCulled = false; return [back, front];
}
// needles: [{ x, y, r, get(state) → 0..1, from, sweep }] on one instanced mesh
export function buildNeedles(dials) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([.07, -.18, 0, 0, .80, 0, -.07, -.18, 0], 3));
  const n = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0xfff0d0, side: THREE.DoubleSide, fog: false }), dials.length), M = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), k = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
  n.name = 'cockpit-needles'; n.frustumCulled = false; n.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  n.userData.turn = s => { for (let i = 0; i < dials.length; i++) { const d = dials[i]; p.set(d.x, d.y, -.010); k.setScalar(d.r); q.setFromAxisAngle(Z, (Math.max(0, Math.min(1, d.get(s))) - .5) * Math.PI * 1.5); M.compose(p, q, k); n.setMatrixAt(i, M); } n.instanceMatrix.needsUpdate = true; };
  return n;
}
// Night: warm light from the dashboard that fades with the distance from it (baked per vertex), on top of a faint fill by day.
const LAMP = [0, -.34, .80];
export function flood(geometry, [x, y, z] = [0, 0, 0]) {
  const p = geometry.attributes.position, f = new Float32Array(p.count);
  for (let i = 0; i < p.count; i++) { const d = Math.hypot((p.getX(i) + x - LAMP[0]) * .75, p.getY(i) + y - LAMP[1], p.getZ(i) + z - LAMP[2]); f[i] = Math.exp(-d * d * 7); }
  geometry.setAttribute('flood', new THREE.BufferAttribute(f, 1));
}
export function seatMaterial(mat) {
  const glow = mat.userData.glow = { value: 0 };
  mat.onBeforeCompile = s => {
    s.uniforms.glow = glow; s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float flood; varying float vFlood;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFlood = flood;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float glow; varying float vFlood;').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += vColor.rgb * mix( vec3( .10, .11, .12 ), vec3( 1.0, .62, .30 ) * vFlood * .62, glow );');
  };
  mat.customProgramCacheKey = () => 'cockpit-seat'; return mat;
}
// deepens the colours of a merged mesh toward the floor: the footwell is dark, the rails are not
export function shade(geometry, from = -.42, to = -.95, least = .30) {
  const p = geometry.attributes.position, c = geometry.attributes.color;
  for (let i = 0; i < p.count; i += 3) for (let k = 0; k < 3; k++) { const j = i + k, f = lerp(1, least, Math.min(1, Math.max(0, (from - p.getY(j)) / (from - to)))); c.setXYZ(j, c.getX(j) * f, c.getY(j) * f, c.getZ(j) * f); }
}
