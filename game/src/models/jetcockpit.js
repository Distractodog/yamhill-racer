// Building kit for an aircraft's cockpit judged by the view straight ahead: a wide closed shell with rails that run past you, your
// own nose ahead of the glare shield, the pilot with a hand on each control and a full-width dashboard. A cockpit is one description
// (fightercockpit.js, stealthcockpit.js, blackbirdcockpit.js) handed to seat(); its instruments come from flightdials.js.
// Everything is in metres from the pilot's resting eye: +x left, +y up, +z forward. The inside is its own shape (wider and higher
// than the outside allows), only ever seen from inside.
import * as THREE from 'three';
import { material, mesh, box, rod, batch } from './truckbikeparts.js';
import { linings, strips, mirror, limb, seatedBody, cutOpening, solid } from './cabinkit.js';
import { loft } from './planekit.js';
import { gripHand, joint } from './hands.js';
import { insideLook, seatForm } from './vehiclelook.js';
import { hoops, loftRing, sectionAt, tube, soup } from './airparts.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildNeedles, litMaterial, flightState, Sheet, floating } from './flightdials.js';

const lerp = (a, b, t) => a + (b - a) * t;
export const FLOOR = -1.05, BACK = -.68, FRONT = 1.75;
// number table [z, …values] read at z
const at = (table, z) => { let j = 1; while (j < table.length - 1 && z > table[j][0]) j++; const a = table[j - 1], b = table[j], t = Math.min(1, Math.max(0, (z - a[0]) / (b[0] - a[0]))); return a.map((v, i) => lerp(v, b[i], t)); };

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
export function buildShell(fixed, S, m, { rail = .075, coaming, consoleTop = -.37, bow = null, rearBow = true, bulkhead = .16, plain = false }) {
  const Z = [BACK, -.2, .4, .85, 1.25, 1.62], eye = [0, 0, 0];
  const inner = z => { const [, w, h] = S.at(z); return [w - rail * Math.min(1, w / .4), h - .05, z]; }, wallX = z => Math.min(.47, inner(z)[0]);
  const wall = strips(Z.map(z => [inner(z), [wallX(z), h2(S, z), z], [wallX(z), FLOOR, z]])); linings(fixed, m.tub, eye, [...wall, ...wall.map(mirror)]);
  linings(fixed, m.floor, eye, Z.slice(1).map((z, i) => [[wallX(Z[i]), FLOOR, Z[i]], [wallX(z), FLOOR, z], [-wallX(z), FLOOR, z], [-wallX(Z[i]), FLOOR, Z[i]]]));
  const f = inner(1.62); linings(fixed, m.floor, eye, [[f, [f[0], FLOOR, 1.62], [-f[0], FLOOR, 1.62], [-f[0], f[1], 1.62]]]);
  const b = S.at(BACK); linings(fixed, m.tub, eye, [[[b[1], b[2] + bulkhead, BACK], [b[1], b[2], BACK], [wallX(BACK), FLOOR, BACK], [-wallX(BACK), FLOOR, BACK], [-b[1], b[2], BACK], [-b[1], b[2] + bulkhead, BACK]]]);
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
  // side consoles and their padded armrests (plain: a light aircraft has bare walls and a simple seat instead)
  if (!plain) for (const s of [1, -1]) {
    const h = consoleTop - FLOOR; box(fixed, m.console, .205, h, 1.12, s * .368, FLOOR + h / 2, .20); box(fixed, m.consoleTop, .200, .010, 1.10, s * .368, consoleTop + .004, .20);
    box(fixed, m.pad, .11, .045, .30, s * .405, consoleTop + .028, -.02);
    for (const [k, z] of [.36, .46, .71].entries()) { box(fixed, m.black, .15, .008, .085, s * .372, consoleTop + .012, z); for (const x of [-.045, -.015, .015, .045]) k % 2 ? box(fixed, m.key, .011, .018, .011, s * .372 + x, consoleTop + .022, z) : mesh(fixed, new THREE.CylinderGeometry(.010, .012, .016, 7), m.metal, s * .372 + x, consoleTop + .022, z); }
  }
  if (!plain) for (const s of [1, -1]) for (const z of [.64, .74]) { const [x] = inner(z); box(fixed, m.floor, .010, .060, .080, s * (x - .006), S.at(z)[2] - .100, z); for (const u of [-.024, 0, .024]) for (const v of [-.014, .014]) box(fixed, m.key, .010, .010, .010, s * (x - .013), S.at(z)[2] - .100 + v, z + u); }
  // front bow: a thick frame that ends on the rails; the rear arch sits behind the head
  const arch = (z, wide, deep, mats) => {
    const o = S.ring(z, .006), i = S.ring(z, wide), i2 = S.ring(z + deep, wide), o2 = S.ring(z + deep, .006);
    i[4][1] = o[4][1]; i2[4][1] = o2[4][1]; i[4][0] = o[4][0] - wide; i2[4][0] = o2[4][0] - wide;
    for (const [a, b, mat, to] of [[o, i, mats[0], [0, .02, -.6]], [i, i2, mats[1], [0, 0, z]], [o2, i2, mats[1], [0, 0, 3]]]) { const round = r => seatForm('curve', r) || r, q = strips([round(a), round(b)]); linings(fixed, mat, to, [...q, ...q.map(mirror)]); }
  };
  if (bow) arch(bow.z, bow.wide, bow.deep, [m.frame, m.frameDark]);
  if (rearBow) arch(-.42, .045, .05, [m.frame, m.frame]);
  if (plain) { buildSeat(fixed, m); return; }
  // ejection seat behind and below you
  box(fixed, m.seat, .42, .13, .54, 0, -.90, -.07); box(fixed, m.cushion, .34, .035, .48, 0, -.815, -.06);
  const back = -.16; box(fixed, m.seat, .42, .74, .08, 0, -.47, -.46, back); box(fixed, m.cushion, .31, .52, .035, 0, -.50, -.405, back);
  for (const s of [1, -1]) { box(fixed, m.seat, .035, .20, .46, s * .215, -.84, -.08); box(fixed, m.floor, .05, .95, .06, s * .15, -.43, -.57, back); box(fixed, m.seat, .04, .20, .11, s * .165, -.03, -.44); }
  box(fixed, m.seat, .30, .22, .12, 0, -.03, -.50); box(fixed, m.pad, .27, .18, .05, 0, -.03, -.425); box(fixed, m.red, .10, .02, .012, 0, .088, -.45);
  const loop = [[-.035, -.80, .18], [-.045, -.70, .20], [.045, -.70, .20], [.035, -.80, .18]]; for (let i = 1; i < 4; i++) rod(fixed, i === 2 ? m.yellow : m.black, loop[i - 1], loop[i], .009, 5);
}
const h2 = (S, z) => S.at(z)[2] - .16;
// a simple upholstered seat at x (0 = yours): cushion, back, headrest
export function buildSeat(fixed, m, x = 0, { width = .44, back = -.14 } = {}) {
  box(fixed, m.seat, width, .10, .52, x, -.92, -.06); box(fixed, m.cushion, width - .08, .045, .46, x, -.85, -.05); box(fixed, m.floor, width - .14, .10, .36, x, -1.0, -.08);
  box(fixed, m.seat, width, .66, .075, x, -.50, -.46, back); box(fixed, m.cushion, width - .11, .54, .04, x, -.53, -.405, back); for (const s of [1, -1]) box(fixed, m.seat, .06, .52, .07, x + s * (width / 2 - .03), -.53, -.40, back);
  box(fixed, m.cushion, .25, .17, .08, x, -.095, -.505, back); box(fixed, m.seat, .29, .12, .05, x, -.16, -.53, back);
}

export function buildGlass(group, S, { tint = 0x9fc4d6, opacity = .045, streaks = true }) {
  const Z = [BACK, -.2, .4, .85, 1.25, FRONT], rings = Z.map(z => { const r = S.ring(z); r.push([r[4][0] + .045, r[4][1] - .012, z]); return r; }), panes = strips(rings), q = (a, b) => [a, b, ...mirror([b, a])], back = S.ring(BACK), front = S.ring(FRONT), low = [[back[4][0], back[4][1] + .15, BACK], ...mirror([[back[4][0], back[4][1] + .15, BACK]])];
  const rear = [low[1], low[0], ...back.slice(0, 4).reverse(), ...mirror(back.slice(1, 4))];
  const clear = new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide });
  const canopy = linings(group, clear, [0, 0, 0], [...panes, ...panes.map(mirror), rear, [...front.slice(0, 5), ...mirror(front.slice(1, 5)).reverse()]]); canopy.name = 'cabin-glass';
  if (streaks) {
    const R = [[.30, .13], [.50, .04], [.60, .02]].flatMap(([z, w]) => { const [a, b, c, d] = [z, z + w, z + .20, z + .20 + w].map(k => S.ring(k, .006)); return [[c[1], d[1], b[2], a[2]], [a[2], b[2], b[3], a[3]]]; });
    linings(group, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .075, depthWrite: false }), [0, 0, 0], [...R, ...R.map(mirror)]).name = 'cabin-streaks';
  }
  return canopy;
}

// ---------------------------------------------------------------- your own nose and shoulders, in the live paint
// nose: { sections: tip to windscreen, chine: false → eight-sided [z, half width, bottom, top], true → six-sided with a sharp edge
//   [z, half width, bottom, edge height, top]; tip: how many sections are a plain-coloured radome; skin(z, rail) → outline from the rail down;
//   cut: [half width, back, front] of the outside hull taken out, model metres; roof: outlines of an opaque roof's outer skin;
//   draw(tools): marks on it. x: the hull's middle beside your seat; k: how boxy its section is; sections: null = the outside hull itself is the nose. tools.dark takes plain meshes, tools.bands outlines in the trim paint. }
const chineRing = ([z, w, low, edge, top]) => [[w, edge, z], [w * .48, top, z], [-w * .48, top, z], [-w, edge, z], [-w * .58, low, z], [w * .58, low, z]];
const usualSkin = (z, [, w, h]) => { const t = Math.min(1, Math.max(0, (z - .4) / 1.3)), x = lerp(.86, .60, t), y = lerp(h - .055, -.62, t * t); return [[w + .033, h - .008, z], [x, y, z], [x + .02, y - .10, z], [.72, -.95, z]]; };
export function buildNose(group, S, { hull, trim }, eye, { sections, chine = false, tip = 1, skin = usualSkin, cut, roof = [], draw, x = 0, k, steep = false, around = [] }) {
  const paint = [], body = chine ? q => tube(q.map(chineRing)) : q => loft(q, k), ring = !sections ? null : chine ? z => chineRing(sectionAt(sections, z)) : loftRing(sections, k), corner = chine ? 1 : 2;
  const sides = !skin ? [] : strips([BACK - .1, -.2, .4, .85, 1.25, 1.62, 1.8].map(z => skin(z, S.at(z))));
  if (sections) paint.push(soup(body(sections.slice(Math.max(0, tip - 1)))).translate(x, 0, 0));
  if (roof.length || sides.length && !steep) paint.push(soup(linings(new THREE.Group(), hull.material, [0, 9, .4], [...(steep ? [] : [...sides, ...sides.map(mirror)]), ...roof]).geometry));
  if (steep) for (const s of [1, -1]) paint.push(soup(linings(new THREE.Group(), hull.material, [s * 9, 1, .4], s > 0 ? sides : sides.map(mirror)).geometry));
  // the outside of a room's own walls faces away from you; steep: so do sides that go straight down
  for (const p of around) { const c = p[0].map((_, i) => p.reduce((s, q) => s + q[i], 0) / p.length * 30); paint.push(soup(linings(new THREE.Group(), hull.material, c, [p]).geometry)); }
  // the rest of the outside hull, with everything under the cockpit taken out
  const [w, from, to, over = .05] = cut; paint.push(soup(cutOpening(hull.geometry, [[w, from], [w, to], [-w, to], [-w, from]], over).translate(-(eye[2] || 0), -eye[0], -eye[1])));
  const shell = new THREE.Mesh(mergeGeometries(paint), hull.material); shell.name = 'cabin-hull'; shell.receiveShadow = hull.receiveShadow; group.add(shell);
  // marks: deck(u0, u1, z0, z1) lies on the flat top (u: parts of its half width), slope(...) on the left face beside it (0 top … 1 edge)
  const dark = new THREE.Group(), bands = [], quad = (at, u0, u1, z0, z1, lift) => [[u0, z0], [u0, z1], [u1, z1], [u1, z0]].map(([u, z]) => at(u, z, lift));
  const onTop = (u, z, lift) => { const r = ring(z)[corner]; return [u * r[0], r[1] + lift, z]; }, onSide = (u, z, lift) => { const r = ring(z), a = r[corner], b = r[corner - 1]; return [lerp(a[0], b[0], u) + lift * .7, lerp(a[1], b[1], u) + lift, z]; };
  draw({ dark, bands, ring, onTop, onSide, deck: (u0, u1, z0, z1, lift = .003) => quad(onTop, u0, u1, z0, z1, lift), slope: (u0, u1, z0, z1, lift = .003) => quad(onSide, u0, u1, z0, z1, lift),
    tip: mat => mesh(dark, body(sections.slice(0, tip + 1)), mat), hoops: (mat, zs, width, o) => mesh(dark, hoops(ring, zs, width, { soft: 0, ...o }), mat), flat: (mat, polys) => linings(dark, mat, [0, 9, 3], polys) });
  batch(dark); const plain = dark.children[0]; plain.name = 'cabin-nose'; plain.position.x = x; group.add(plain);
  if (!bands.length) return shell;                                        // no stripe outside where you can see it
  const band = linings(group, trim, [0, 9, 3], bands); band.name = 'cabin-trim'; band.position.x = x; return shell;
}

// ---------------------------------------------------------------- the pilot
export function buildPilot(fixed, m, { board = true, pads = true, feet = 0, knee = [.165, -.365, .60], hip = [.10, -.66, -.10] } = {}) {
  for (const s of [1, -1]) { box(fixed, m.metal, .11, .12, .02, s * .155, -.965, 1.16 + feet, -.45); rod(fixed, m.metal, [s * .155, -1.0, 1.17 + feet], [s * .155, FLOOR, 1.36 + feet * 2], .012, 5); }
  seatedBody(fixed, m, { hip, knee, ankle: [.155, -.98, .98 + feet], toe: [.155, -.90, 1.13 + feet], chest: [-.33, -.27] });
  const dir = new THREE.Vector3(knee[0] - hip[0], knee[1] - hip[1], knee[2] - hip[2]), pitch = -Math.atan2(dir.y, Math.hypot(dir.x, dir.z)), yaw = Math.atan2(dir.x, dir.z);
  // knee pads and, on the left thigh, the pilot's note board: what you see of your own legs without looking down
  if (pads) for (const s of [1, -1]) place(fixed, tilt(s * knee[0], knee[1], knee[2], pitch, s * yaw), g => {
    if (!seatForm('kneepad', g, m, s)) { limb(g, m.suitLight, [0, -.004, -.12], [0, -.002, -.015], .069, .068, 8); box(g, m.dark, .144, .014, .014, 0, .030, -.125); box(g, m.belt, .05, .012, .05, -s * .02, .066, -.06); }
    if (s > 0 && board) { box(g, m.black, .115, .010, .155, 0, .074, -.215); box(g, m.paper, .100, .004, .130, 0, .081, -.215); for (const z of [-.17, -.195, -.22, -.245]) box(g, m.dark, .070, .002, .004, .004, .0835, z); }
  });
}
// A control that turns about its foot, with a gloved hand on it, and the arm from there to a shoulder that stays: turn(x, z).
export function buildHandle(group, mat, m, { foot, grip, axis, elbow, shoulder, side, thick, colors, gain, size }, extra) {
  const pivot = new THREE.Group(), g = new THREE.Group(), to = p => p.map((v, i) => v - foot[i]); pivot.position.set(...foot); pivot.add(g);
  extra(g, to); const wrist = new THREE.Vector3(...gripHand(g, { at: to(grip), axis, elbow: to(elbow), side, thick, colors, size })), arms = new THREE.Group(), arm = joint(arms, material(colors.sleeve), { elbow, shoulder, size }), at = new THREE.Vector3();
  batch(g); g.children[0].material.dispose(); g.children[0].material = mat; flood(g.children[0].geometry, foot); group.add(pivot, arms); pivot.gain = gain;
  arms.name = 'arms'; arms.traverse(o => { if (o.isMesh) { o.material.dispose(); o.material = mat; flood(o.geometry, elbow); } });
  pivot.turn = (x, z) => { pivot.rotation.x = x; pivot.rotation.z = z; pivot.updateMatrix(); arm.reach(at.copy(wrist).applyMatrix4(pivot.matrix)); }; pivot.turn(0, 0); return pivot;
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

// ---------------------------------------------------------------- one description → a cockpit for addCockpit()
// V: { name, eye: [height, forward] in the model, fov, head?, m: colours, shape, lip, lipThick, consoleTop, bow, rearBow, bulkhead: how far the back wall stands over the sill, glass, nose, pilot,
//   panel: [x, y, z, lean], face: its left outline, colors: gloves and sleeves, stick and lever: { foot, grip, axis, elbow, shoulder, thick, size, gain },
//   grips?: { stick, lever } own handle shapes, windows?(tools) → glass mesh in place of the bubble, build(tools): instruments and extras,
//   cabin?(tools) → { glass, skin }: a whole room of its own in place of shape and lip (flightdeck.js), with shield: [y, z] of the glare shield's edge,
//   controls?(tools) → { stick, lever, update(vehicle), turn(turn, nod, throttle) } in place of a stick and a lever }
const COLORS = { floor: '#1c2024', black: '#0f1114', metal: '#a3abb1', key: '#d9d5c2', red: '#c23a2b', yellow: '#e0ac24', seat: '#454c3c', cushion: '#6b7253', suit: '#6d7850', suitLight: '#818c60', dark: '#3c4430', boot: '#1d1a17', belt: '#b5ad8c', paper: '#ece6d2' };
const HEAD = { yaw: 2.35, up: .96, down: .96, lean: .10, forward: .05 };
export function seat(V, paint) {
  const lip = V.shield ? [0, ...V.shield] : V.lip(shape(V.shape))[0];
  return { eye: V.eye, fov: V.fov, head: V.head || HEAD, shield: [V.eye[0] + lip[1], V.eye[1] + lip[2]], build: () => insideLook(`jet/${V.name}`, () => build(V, paint)) };
}
const GRIPS = {
  stick(g, m, to, { grip: [x, y, z], axis, thick }) {
    const a = new THREE.Vector3(...axis).normalize(), q = t => to([x + a.x * t, y + a.y * t, z + a.z * t]);
    rod(g, m.metal, [0, 0, 0], q(-.06), .014, 7); mesh(g, new THREE.CylinderGeometry(.040, .055, .045, 8), m.black, 0, .018, 0);
    limb(g, m.black, q(-.075), q(.046), thick - .001, thick + .001, 7); limb(g, m.black, q(.040), q(.070), thick + .004, thick - .001, 7);
    const t = q(.073); box(g, m.red, .012, .010, .012, t[0] + .008, t[1], t[2] - .006); box(g, m.key, .010, .010, .010, t[0] - .010, t[1], t[2]);
  },
  lever(g, m, to, { grip: [x, y, z], foot, thick }) {
    box(g, m.metal, .022, y - foot[1] - .02, .030, ...to([x, (y + foot[1]) / 2, z])); limb(g, m.black, to([x + .062, y, z]), to([x - .062, y, z]), thick - .001, thick - .001, 8);
    const e = to([x - .066, y, z]); box(g, m.black, .020, .056, .062, ...e); box(g, m.red, .006, .014, .014, e[0] - .012, e[1] + .012, e[2] - .010); box(g, m.key, .006, .010, .010, e[0] - .012, e[1] - .012, e[2] + .008);
  },
};
function build(V, paint) {
  seatForm('middle', -(V.eye[2] || 0));
  const group = new THREE.Group(), fixed = new THREE.Group(), S = V.cabin ? null : shape(V.shape), m = Object.fromEntries(Object.entries({ ...COLORS, ...V.m }).map(([k, c]) => [k, material(c)])); group.name = `${V.name}-cabin`;
  const room = V.cabin?.({ fixed, group, m }); if (!room) buildShell(fixed, S, m, { plain: V.plain, coaming: { lip: V.lip, thick: V.lipThick }, consoleTop: V.consoleTop, bow: V.bow, rearBow: V.rearBow, bulkhead: V.bulkhead });
  buildPilot(fixed, m, V.pilot);
  // the dashboard: one plate from wall to wall under the glare shield
  const [px, py, pz, lean] = V.panel, T = tilt(px, py, pz, lean), panel = new THREE.Group(); panel.applyMatrix4(T);
  const on = fill => place(fixed, T, fill), apply = p => new THREE.Vector3(...p).applyMatrix4(T).toArray(), half = V.face.map(([x, y]) => apply([x, y, .004]));
  linings(fixed, m.face, [0, 0, 0], room ? [half] : [half, mirror(half)]);
  const d = new Sheet(), dials = [], panes = { compass: [], attitude: null, ladder: null, hud: null }, float = new THREE.Group();
  V.build({ fixed, m, S, on, d, dials, float, panes }); const canopy = room ? room.glass : V.windows ? V.windows({ fixed, group, S, m }) : buildGlass(group, S, V.glass);
  seatForm('dials', { fixed, dials, d, at: T });
  batch(fixed); const body = fixed.children[0]; shade(body.geometry); const inside = seatMaterial(body.material); flood(body.geometry); body.name = 'cabin-body'; group.add(body);
  const own = V.controls?.({ group, inside, m, flood }), handle = (k, side) => buildHandle(group, inside, m, { ...V[k], side, colors: V.colors }, (g, to) => (V.grips?.[k] || GRIPS[k])(g, m, to, V[k])), stick = own ? own.stick : handle('stick', -1), lever = own ? own.lever : handle('lever', 1);
  const shell = buildNose(group, S, paint, V.eye, room ? { skin: null, ...V.nose, around: room.skin } : V.nose), band = group.getObjectByName('cabin-trim');
  const lit = litMaterial(), sheet = d.build(lit); sheet.name = 'cockpit-sheet'; panel.add(sheet, panes.attitude, ...panes.compass, ...(panes.more || []));
  const needles = dials.length ? buildNeedles(dials) : null; if (needles) panel.add(needles);
  if (panes.hud) float.add(...floating(panes.hud, panes.hudAt));
  group.add(panel); if (float.children.length) group.add(float); group.traverse(o => { o.castShadow = false; });

  const state = flightState(), A = panes.attitude.material.uniforms, U = panes.ladder?.uniforms, streaks = group.getObjectByName('cabin-streaks')?.material, glow = inside.userData.glow, hudFront = float.getObjectByName('hud-numbers'); let turn = 0, nod = 0;
  return {
    group, glass: [canopy], shell, stick, lever, body: inside, needles, attitude: panes.attitude, state, sheet: d,
    show() { shell.material = paint.hull.material; if (band) band.material = paint.trim; },
    update(v, env) {
      state.read(v, env); d.update(state); panes.hud?.update(state); needles?.userData.turn(state);
      A.bank.value = state.bank; A.pitch.value = state.pitch; if (U) { U.bank.value = state.bank; U.pitch.value = state.pitch; }
      for (let i = 0; i < panes.compass.length; i++) panes.compass[i].rotation.z = state.heading - Math.PI;
      const J = v.mesh?.userData; if (own) own.update(v); if (!J?.aileronL) return;                  // the hands go where jet.js put the control surfaces
      turn += (J.aileronL.rotation.x - turn) * .25; nod += (-J.elevator.rotation.x - nod) * .25;
      if (own) { own.turn(turn, nod, v.throttle ?? 0); return; }
      stick.turn(-nod * V.stick.gain[1], turn * V.stick.gain[0]); lever.turn(((v.throttle ?? 0) - .5) * V.lever.gain, 0);
    },
    setNight(n) { glow.value = n; if (streaks) streaks.opacity = .075 * (1 - .75 * n); lit.color.setScalar(1 - .12 * n); A.dim.value = 1 - .35 * n; if (U) U.dim.value = 1 - .25 * n; if (hudFront) hudFront.material.color.setScalar(1 - .25 * n); },
  };
}
