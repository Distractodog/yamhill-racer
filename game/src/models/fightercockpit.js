// The fighter from the pilot's seat: a closed cockpit built to size inside the outside model. Tub, side consoles, ejection
// seat, glare shield with a head-up glass, bubble canopy with its bows, the pilot's own body, and a hand each on stick
// and throttle. The instruments themselves come from cockpit.js. Model space: +x left, +y up, +z forward, metres.
import * as THREE from 'three';
import { material, mesh, box, rod, batch } from './truckbikeparts.js';
import { linings, strips, mirror, limb, seatedBody, cutOpening, solid } from './cabinkit.js';
import { gripHand } from './hands.js';
import { sectionAt } from './airparts.js';

export const FIGHTER_EYE = [.93, 2.36];                                    // height, forward: the pilot helmet's eyes
const K = Math.tan(Math.PI / 8), AT = [FIGHTER_EYE[0], FIGHTER_EYE[1]], FACE = 3.055, FLOOR = -.12;
const PANEL = { y: -.302, box: [.158, .166, -.305], screen: [.142, .146], keys: [.028, .013, .006, -.373], horizon: .057, bezel: .062,
  wings: .045, post: [.018, -.311], rings: [.028, .055], axes: [.124, .116], returns: [[.02, .027], [-.03, -.017], [0, 0]], dial: .056, top: -.222 };

export function fighterCabin({ HULL, GLASS, hull }) {
  return { panel: PANEL, head: { yaw: 2.35, up: .96, down: .96, lean: .10, forward: .07 }, fov: 62, shield: [.745, 3.0],
    build: () => build(HULL, GLASS, hull) };
}

// the hull's top surface at (x, z), and the canopy's half outline at z from the sill (where glass meets hull) up to the top
function hullTop(HULL, x, z) { const [, w, b, t] = sectionAt(HULL, z), h = (t - b) / 2, c = (t + b) / 2, f = Math.max(0, (Math.abs(x) - w * K) / (w - w * K)); return t - f * (h - h * K); }
function canopyAt(HULL, GLASS, z, inset = 0) {
  const [, w, b, t] = sectionAt(GLASS, z), c = (t + b) / 2, h = (t - b) / 2, ring = [[0, t], [w * K, t], [w, c + h * K], [w, c - h * K], [w * K, b]], out = [];
  for (let i = 0; i < ring.length; i++) {
    const [x, y] = ring[i];
    if (y > hullTop(HULL, x, z)) { out.push([x, y]); continue; }
    let lo = 0, hi = 1; const [px, py] = ring[i - 1];
    for (let k = 0; k < 30; k++) { const m = (lo + hi) / 2, qx = px + (x - px) * m, qy = py + (y - py) * m; if (qy > hullTop(HULL, qx, z)) lo = m; else hi = m; }
    out.push([px + (x - px) * lo, py + (y - py) * lo]); break;
  }
  while (out.length < 5) out.push(out.at(-1));
  if (inset) for (const p of out) { const d = Math.hypot(p[0], p[1] - c) || 1; p[0] -= p[0] / d * inset; p[1] -= (p[1] - c) / d * inset; }
  return out.map(([x, y]) => [x, y, z]);                                    // top centre … sill
}

function build(HULL, GLASS, hull) {
  const group = new THREE.Group(), fixed = new THREE.Group(); group.name = 'fighter-cabin';
  const m = { tub: material('#5b646c'), dark: material('#22262b'), black: material('#121518'), pad: material('#3a3f45'), frame: material('#6d757d'), seat: material('#4b5138'), cushion: material('#5d6547'),
    metal: material('#8d959c'), key: material('#c9c5ae'), red: material('#b03a2c'), yellow: material('#d8a928'), suit: material('#5c6647'), boot: material('#25211d'), belt: material('#8f8a72') };
  const eye = [0, ...AT], sill = z => canopyAt(HULL, GLASS, z).at(-1);
  // ---- tub: from the sill down the side walls to the floor, footwell and firewall ahead, bulkhead behind
  const Z = [1.56, 2.1, 2.6, FACE, 3.5, 3.92], wallX = z => z <= FACE ? .455 : .455 - (z - FACE) * .13;
  const under = z => { const [x] = sill(z), out = x + .03; return [out, hullTop(HULL, out, z) - .012, z]; };
  const wall = z => { const s = under(z), x = wallX(z); return [s, [x, hullTop(HULL, x, z) - .06, z], [x, FLOOR, z]]; }, L = strips(Z.map(wall));
  linings(fixed, m.tub, eye, [...L, ...L.map(mirror)]);
  linings(fixed, m.dark, eye, Z.slice(1).map((z, i) => [[wallX(Z[i]), FLOOR, Z[i]], [wallX(z), FLOOR, z], [-wallX(z), FLOOR, z], [-wallX(Z[i]), FLOOR, Z[i]]]));
  const front = wall(3.92), back = wall(1.56), rear = canopyAt(HULL, GLASS, 1.56, .012);
  linings(fixed, m.black, eye, [[...front, ...mirror(front).reverse()], [[-.45, .345, FACE], [.45, .345, FACE], [.36, .345, 3.92], [-.36, .345, 3.92]]]);
  linings(fixed, m.pad, eye, [[...back, ...mirror(back).reverse()], [...rear, ...mirror(rear).reverse()], [back[0], rear.at(-1), ...mirror([rear.at(-1), back[0]])]]);
  // ---- canopy rail on the sill, bows (front with a padded inner edge, rear), handles
  const rail = z => { const [x, y] = sill(z), o = x + .012; return [[x - .038, y - .05, z], [x - .036, y - .004, z], [x - .012, y + .006, z], [o, hullTop(HULL, o, z) - .004, z]]; };
  const R = strips([1.56, 1.9, 2.3, 2.6, 2.85, FACE, 3.3, 3.6].map(rail)); linings(fixed, m.frame, [0, 1.3, 2.4], [...R, ...R.map(mirror)]);
  for (const [z, r, mat] of [[2.84, .015, m.frame], [1.60, .022, m.frame]]) {
    const arch = canopyAt(HULL, GLASS, z, r + .012); for (const pts of [arch, mirror(arch)]) for (let i = 1; i < pts.length; i++) if (pts[i][1] < pts[i - 1][1] - .001 || pts[i][0] !== pts[i - 1][0]) rod(fixed, mat, pts[i - 1], pts[i], r, 6);
  }
  for (const s of [1, -1]) { const p = canopyAt(HULL, GLASS, 2.84, .040)[2]; rod(fixed, m.black, [s * (p[0] - .012), p[1] - .10, 2.805], [s * (p[0] - .012), p[1] + .01, 2.805], .010, 5); }
  box(fixed, m.yellow, .012, .022, .10, -sill(2.72)[0] + .05, sill(2.72)[1] - .045, 2.72);                      // canopy release
  // ---- glare shield: out to the sills and forward under the windscreen; the panel under its lip
  const shield = [[3.0, .318, .30, .665, .235, .745], [3.35, 0, .235, .640, .16, .685], [3.92, 0, .05, .50, .025, .505]].map(([z, , a, ay, b, by]) => { const s = under(z); return [[s[0], s[1] + .006, z], [a, ay, z], [b, by, z], [0, by + .008, z]]; });
  const G = strips(shield); linings(fixed, m.dark, eye, [...G, ...G.map(mirror)]);
  const lip = [[.300, .640, 2.995], [.235, .720, 2.995], [0, .728, 2.995]], over = shield[0].slice(1).map(p => [p[0], p[1], 2.995]);
  const lipFace = strips([lip, over]); linings(fixed, m.pad, eye, [...lipFace, ...lipFace.map(mirror)]);
  const inner = strips([lip, lip.map(([x, y]) => [x, y, FACE])]); linings(fixed, m.black, [0, .55, 3.02], [...inner, ...inner.map(mirror)]);
  const u = under(FACE), half = [[0, .745], [.235, .742], [.305, .66], [u[0], u[1]], [.455, hullTop(HULL, .455, FACE) - .06], [.455, .34], [0, .34]].map(([x, y]) => [x, y, FACE]);
  linings(fixed, m.tub, eye, [half, mirror(half)]);
  // knee panels beside the pedestal, switches, landing gear handle
  box(fixed, m.dark, .15, .49, .30, 0, .12, FACE + .14); box(fixed, m.black, .11, .10, .012, 0, .455, FACE - .006);
  for (const [i, y] of [.48, .455, .43].entries()) for (const x of [-.036, -.012, .012, .036]) box(fixed, i === 1 && x > .02 ? m.red : m.key, .013, .012, .008, x, y, FACE - .014);
  for (const s of [1, -1]) { box(fixed, m.black, .16, .09, .010, s * .322, .395, FACE - .006); for (let i = 0; i < 6; i++) box(fixed, m.key, .010, .022, .014, s * (.270 + i % 3 * .050), .417 - (i > 2 ? .044 : 0), FACE - .016); }
  rod(fixed, m.metal, [.255, .47, FACE], [.255, .44, FACE - .07], .007, 5); mesh(fixed, new THREE.CylinderGeometry(.018, .018, .022, 8).rotateZ(Math.PI / 2), m.red, .255, .436, FACE - .078);
  // ---- head-up glass on the shield
  const H = [[.085, .752, 3.055], [.085, .915, 3.145]]; for (const s of [1, -1]) rod(fixed, m.black, [s * H[0][0], H[0][1] - .02, H[0][2]], [s * H[1][0], H[1][1], H[1][2]], .0045, 4);
  box(fixed, m.black, .19, .030, .15, 0, .748, 3.09);
  // ---- side consoles: throttle quadrant left, radios and lights right
  for (const s of [1, -1]) {
    box(fixed, m.tub, .175, .42, 1.0, s * .372, .085, 2.555); box(fixed, m.dark, .165, .012, .98, s * .372, .300, 2.555);
    box(fixed, m.pad, .16, .05, .36, s * .375, .325, 2.24);                                                     // elbow pad
    for (const [k, z] of [2.50, 2.60, 2.88, 2.97].entries()) {
      if (s > 0 && k < 2) continue;
      box(fixed, m.black, .13, .010, .080, s * .378, .310, z); for (const x of [-.04, 0, .04]) k % 2 ? box(fixed, m.key, .010, .018, .010, s * .378 + x, .322, z) : mesh(fixed, new THREE.CylinderGeometry(.011, .013, .016, 7), m.metal, s * .378 + x, .322, z);
    }
    box(fixed, m.frame, .012, .10, .22, s * .447, .37, 2.75); for (const z of [2.69, 2.75, 2.81]) box(fixed, m.key, .008, .020, .010, s * .438, .375, z);
    for (const z of [2.0, 2.45, 2.9]) box(fixed, m.frame, .012, .36, .022, s * .449, .15, z);                       // wall frames
  }
  box(fixed, m.black, .030, .014, .34, .372, .311, 2.66);                                                         // throttle slot
  // ---- ejection seat: pan, back, side guards, headrest with the parachute box, firing handle, guide rails
  box(fixed, m.seat, .40, .13, .50, 0, .045, 2.27); box(fixed, m.cushion, .33, .035, .46, 0, .125, 2.28);
  const lean = -.16; box(fixed, m.seat, .40, .72, .08, 0, .46, 1.93, lean); box(fixed, m.cushion, .30, .50, .035, 0, .42, 1.985, lean);
  for (const s of [1, -1]) { box(fixed, m.seat, .035, .20, .46, s * .205, .11, 2.26); box(fixed, m.dark, .05, .95, .06, s * .15, .50, 1.80, lean); box(fixed, m.seat, .04, .20, .13, s * .165, .905, 1.96); }
  box(fixed, m.seat, .30, .20, .16, 0, .905, 1.88); box(fixed, m.pad, .27, .17, .05, 0, .905, 1.985); box(fixed, m.red, .10, .02, .012, 0, 1.012, 1.955);
  const loop = [[-.035, .13, 2.53], [-.045, .235, 2.55], [.045, .235, 2.55], [.035, .13, 2.53]]; for (let i = 1; i < 4; i++) rod(fixed, i === 2 ? m.yellow : m.black, loop[i - 1], loop[i], .009, 5);
  // ---- the pilot: legs to the rudder pedals, torso, upper arms
  for (const s of [1, -1]) { box(fixed, m.metal, .11, .12, .02, s * .155, .005, 3.40, -.45); rod(fixed, m.metal, [s * .155, -.03, 3.41], [s * .155, FLOOR, 3.62], .012, 5); }
  seatedBody(fixed, m, { hip: [.095, .215, 2.17], knee: [.175, .285, 2.70], ankle: [.155, -.035, 3.20], toe: [.155, .055, 3.36], chest: [.62, 2.10] });
  batch(fixed);
  const inside = fixed.children[0].material; inside.emissive.setHex(0x0c0e10); group.add(fixed);

  // ---- stick with the right hand, throttle with the left: each one mesh, turned about its base
  const handle = (at, elbow, shoulder, s, build) => {
    const pivot = new THREE.Group(), g = new THREE.Group(); pivot.position.set(...at); pivot.add(g); build(g, p => p.map((v, i) => v - at[i]), elbow, shoulder, s);
    batch(g); g.children[0].material.dispose(); g.children[0].material = inside; group.add(pivot); return pivot;
  };
  const colors = { glove: '#59624a', pad: '#3a4031', cuff: '#4a5240', sleeve: '#5c6647' };
  const stick = handle([0, .02, 2.84], [-.29, .34, 2.36], [-.19, .555, 2.10], -1, (g, to, elbow, shoulder) => {
    rod(g, m.dark, [0, 0, 0], to([0, .335, 2.735]), .015, 6); mesh(g, new THREE.CylinderGeometry(.045, .06, .05, 8), m.black, 0, -.02, 0);
    const grip = limb(g, m.black, to([0, .325, 2.738]), to([0, .455, 2.712]), .019, .021, 7); box(g, m.black, .05, .035, .05, ...to([0, .468, 2.706])); box(g, m.red, .012, .012, .012, ...to([.012, .488, 2.700]));
    gripHand(g, { at: to([0, .395, 2.724]), axis: [0, .98, -.2], elbow: to(elbow), shoulder: to(shoulder), side: -1, thick: .020, colors }); return grip;
  });
  const lever = handle([.372, .20, 2.66], [.365, .365, 2.24], [.19, .555, 2.10], 1, (g, to, elbow, shoulder) => {
    rod(g, m.metal, [0, .08, 0], to([.372, .365, 2.66]), .010, 5); limb(g, m.black, to([.322, .375, 2.66]), to([.422, .375, 2.66]), .021, .021, 7);
    gripHand(g, { at: to([.372, .375, 2.66]), axis: [-1, 0, 0], elbow: to(elbow), shoulder: to(shoulder), side: 1, thick: .021, colors });
  });

  // ---- your own hull with the cockpit opening, in the live paint
  const cut = [1.56, 1.9, 2.6, 3.3, 3.6, 3.96].map(z => { const [x] = sill(z); return [x + .008, z]; });
  const shell = new THREE.Mesh(cutOpening(hull.geometry, [...cut, ...cut.map(([x, z]) => [-x, z]).reverse()], .3), hull.material);
  shell.name = 'cabin-hull'; shell.position.copy(hull.position); shell.receiveShadow = hull.receiveShadow; group.add(shell);
  // ---- glass: the canopy above the sill, and the head-up plate
  const panes = strips([1.5, 1.9, 2.6, 3.3, 4.0].map(z => canopyAt(HULL, GLASS, z)));
  const clear = new THREE.MeshBasicMaterial({ color: 0x9fc4d6, transparent: true, opacity: .045, depthWrite: false, side: THREE.DoubleSide });
  const canopy = linings(group, clear, eye, [...panes, ...panes.map(mirror)]); canopy.name = 'cabin-glass';
  // faint streaks of light on the glass beside and above the head: it is there, and never in the way
  const streaks = [[1.98, .10], [2.16, .035], [2.50, .06]].flatMap(([z, w]) => { const a = canopyAt(HULL, GLASS, z, .006), b = canopyAt(HULL, GLASS, z + w, .006), c = canopyAt(HULL, GLASS, z + .22, .006), d = canopyAt(HULL, GLASS, z + .22 + w, .006); return [[c[1], d[1], b[2], a[2]], [a[2], b[2], b[3], a[3]]]; });
  linings(group, new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: .07, depthWrite: false }), eye, [...streaks, ...streaks.map(mirror)]).name = 'cabin-streaks';
  const hud = new THREE.Mesh(solid([H[0], H[1], [-.085, .915, 3.145], H[0], [-.085, .915, 3.145], [-.085, .752, 3.055]].flat()), new THREE.MeshBasicMaterial({ color: 0x7fe0b4, transparent: true, opacity: .07, depthWrite: false, side: THREE.DoubleSide }));
  hud.name = 'cabin-hud'; group.add(hud);
  group.traverse(o => { o.castShadow = false; });
  const day = new THREE.Color(0x0c0e10), dusk = new THREE.Color(0x1d150c); let turn = 0, nod = 0;
  return {
    group, glass: [canopy], shell, stick, lever, body: inside,
    show() { shell.material = hull.material; },                              // the Garage may have given the hull another paint
    update(v) {
      const J = v.mesh?.userData; if (!J?.aileronL) return;                     // the stick goes where jet.js put the control surfaces
      turn += (J.aileronL.rotation.x - turn) * .25; nod += (-J.elevator.rotation.x - nod) * .25;
      stick.rotation.z = turn * .55; stick.rotation.x = -nod * .45; lever.rotation.x = (((v.throttle ?? 0) - .5) * .34);
    },
    setNight(night) { inside.emissive.copy(day).lerp(dusk, night); },
  };
}
