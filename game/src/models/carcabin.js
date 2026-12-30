// The shared half of a car's inside view (carinside.js cars, tankinterior.js): mirrors, dial faces, needles, and one update
// for wheel, hands, gauges, lamps, night light and dents.
// Its own space (metres): +x the car's left, +y up, +z forward. Built once, on the first look from inside.
import * as THREE from 'three';
import { material, mesh, box, rod, batch } from './truckbikeparts.js';
import { Display, setNumber, createGearbox } from './dashdisplay.js';
import { mirrorGlass } from './mirrors.js';
import { carDamageVersion, deformCabinPoint } from '../cardamage.js';
import { seatForm } from './vehiclelook.js';
import { limb } from './cabinkit.js';
import { speedValue, imperial } from '../units.js';

export const palette = colours => Object.fromEntries(Object.entries(colours).map(([k, c]) => [k, material(c)]));
// a disc or ring facing the driver, leaning back by `tilt`
export function disc(g, mat, r, [x, y, z], tilt = 0, sides = 10, depth = .012) {
  const m = mesh(g, new THREE.CylinderGeometry(r, r, depth, sides).rotateX(Math.PI / 2), mat, x, y, z); m.rotation.x = tilt; return m;
}

// A steering wheel's rim in its own plane (x to the driver's left, y up): a superellipse a × b with exponent n
export const rimOf = ({ a, b = a, n = 2 }) => t => 1 / ((Math.abs(Math.cos(t)) / a) ** n + (Math.abs(Math.sin(t)) / b) ** n) ** (1 / n);

// The driver's upper arms, from the elbows of hands.js to the shoulders. elbow / shoulder: [half distance from x, y, z]
export function upperArms(g, mat, x, elbow, shoulder) {
  for (const s of [1, -1]) { limb(g, mat, [x + s * elbow[0], elbow[1], elbow[2]], [x + s * shoulder[0], shoulder[1], shoulder[2]], .050, .064, 8); mesh(g, new THREE.IcosahedronGeometry(.054, 0), mat, x + s * elbow[0], elbow[1], elbow[2]); }
}

// a mirror glass (w × h) at M that shows the driver the road straight behind; adds its frame, returns the corners
export function framedMirror(g, frame, eye, M, w, h, stalk, housing) {
  const at = new THREE.Vector3(...M), out = new THREE.Vector3(...eye).sub(at).normalize(); out.z -= 1; out.normalize();
  const across = new THREE.Vector3(-out.z, 0, out.x).normalize(), up = new THREE.Vector3().crossVectors(across, out);
  const corner = (x, y, back) => at.clone().addScaledVector(across, x).addScaledVector(up, y).addScaledVector(out, back).toArray();
  const f = box(g, frame, w + .016, h + .014, .018, ...corner(0, 0, -.004)); f.quaternion.setFromRotationMatrix(new THREE.Matrix4().makeBasis(across, up, out.clone().negate()));
  if (housing) { const b = box(g, housing, w + .030, h + .026, .050, ...corner(0, 0, -.036)); b.quaternion.copy(f.quaternion); }
  if (stalk) rod(g, frame, corner(0, .008, -.008), stalk, .008, 5);
  return [corner(w / 2, h / 2, .008), corner(-w / 2, h / 2, .008), corner(-w / 2, -h / 2, .008), corner(w / 2, -h / 2, .008)];
}
// the flat glass on the back of an outside mirror: x range of the left one; ud.sideMirror: where this body has it (carseats.js)
export const mirrorOf = (ud, s, ...own) => ud.sideMirror ? ud.sideMirror(s) : doorMirror(s, ...own);
export const doorMirror = (s, x0, x1, y0, y1, z) => { const l = s > 0 ? x1 : -x0, r = s > 0 ? x0 : -x1; return [[l, y1, z], [r, y1, z], [r, y0, z], [l, y0, z]]; };

// a point on (or `z` behind) a read-out panel { at, tilt }, in the panel's own x / y
export const onPanel = ({ at: [px, py, pz], tilt }, x, y, z = 0) => [px + x, py + y * Math.cos(tilt) - z * Math.sin(tilt), pz + y * Math.sin(tilt) + z * Math.cos(tilt)];
export const C = h => new THREE.Color(h);
// marks of a round dial on a Display: ticks, numbers 0…n and a red end
export function dialFace(d, x, y, r, { n = 6, sub = 2, red = 99, ink = C('#f1f5fb'), hot = C('#ff4a34'), face = C('#0b0f13'), ring = C('#8b98a5'), numbers = true, z = -.002 } = {}) {
  const spot = (a, k) => [x - Math.sin(a) * r * k, y + Math.cos(a) * r * k], circle = (k, col, zz) => d.poly(Array.from({ length: 20 }, (_, i) => spot(i / 10 * Math.PI, k)), col, zz);
  circle(1.06, ring, z + .001); circle(1, face, z);
  for (let i = 0; i <= n * sub; i++) { const a = (i / (n * sub) - .5) * Math.PI * 1.5, big = i % sub === 0, col = i / sub >= red ? hot : ink; d.bar(...spot(a, big ? .80 : .87), ...spot(a, .96), big ? r * .05 : r * .03, col, z - .001); if (big && numbers) { const [u, v] = spot(a, .62), h = r * .20; const g = d.digit(u, v - h / 2, h, col, face, z - .001); d.setDigit(g, i / sub); } }
}
export function needleMesh(x, y, r, colour = '#ff5a3a', z = -.006, tail = .18) {
  const w = r * .045, m = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-w, -r * tail, 0, 0, r * .88, 0, w, -r * tail, 0], 3)), new THREE.MeshBasicMaterial({ color: colour, side: THREE.DoubleSide })); m.position.set(x, y, z); return m;
}

// KM/H and MPH in one mesh, one of them shown; the right end as read stays put when the word gets shorter by `step`
export function unitWords(x, y, h, colour, z = 0, step = 0) { const w = new Display(); w.word('KM/H', x, y, h, colour, z); const split = w.p.length / 3; w.word('MPH', x - step, y, h, colour, z); return { mesh: w.build(null), split, total: w.p.length / 3 }; }
const GEARS = [' ', '1', '2', '3', '4', '5', '6', '7', '8', '9'], idle = {};
// Puts the pieces together and returns what interiors.js needs. o:
//   ud, model, eye, pitch, head, fov, hidden, pane, mirrorAt, mirrors: [mirrorGlass entries] (the first `still` stay when dented)
//   fixed, roof, soft (lights that come up in the dark), column { at, tilt }, controls (turns), hands, lock (rad)
//   d: Display; panel: { parent, at, tilt }; speed: [digits]; gear: digit; words: unitWords(); revs: [{ h, on, off }]
//   needles: [{ mesh, show: 'speed'|'revs', full }]; arrows: { 1, -1 } and lamp: handles; extra(v, env, d): more read-outs
//   skin(x, y, z): does this inside point follow a dent? glow: how strong the night light is (1) ready / turning: finished meshes for the cabin / for the wheel (carinside.js)
export function seatView(o) {
  const { ud, model, d, fixed, roof, soft, column, controls, hands, lock } = o, group = new THREE.Group(); group.add(fixed, column);
  batch(fixed); batch(controls); const solids = [...fixed.children, ...controls.children].filter(c => c.isMesh && !c.material.userData.cosmeticRole).map(c => c.material), skins = fixed.children.slice();
  const warm = new THREE.Color(); let lining = null; if (roof) { batch(roof); lining = roof.children[0]; seatForm('roof', lining); lining.material.emissive = new THREE.Color(); warm.copy(o.roofColour); fixed.add(lining); skins.push(lining); }
  if (o.lining) { lining = o.lining; lining.userData.roof = true; warm.set(o.roofColour); fixed.add(lining); skins.push(lining); }
  // finished pieces (carinside.js): the cabin's own, and what turns with the wheel
  for (const c of o.ready || []) { fixed.add(c); skins.push(c); solids.push(c.material); } for (const c of o.turning || []) { controls.add(c); solids.push(c.material); }
  if (hands) column.add(hands.group);
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true }), panel = d.build(glow); panel.position.set(...o.panel.at); panel.rotation.x = o.panel.tilt || 0; (o.panel.parent || group).add(panel);
  if (o.words) { o.words.mesh.material = glow; panel.add(o.words.mesh); } for (const n of o.needles || []) (n.parent || panel).add(n.mesh);
  let backlight = null; if (soft) { batch(soft); backlight = new THREE.MeshBasicMaterial({ vertexColors: true }); for (const c of soft.children) { c.material.dispose(); c.material = backlight; } group.add(soft); }
  if (o.pane) group.add(o.pane);
  let glass = null; if (o.mirrors) { glass = mirrorGlass(o.mirrors); group.add(glass); }
  // a dent takes the cabin's skin along, so the body never comes through it
  const at = new THREE.Vector3(), move = []; let dents = 0;
  if (o.skin) for (const c of skins) { const a = c.geometry.attributes.position, list = []; for (let i = 0; i < a.count; i++) if (c === lining || o.skin(a.getX(i), a.getY(i), a.getZ(i))) list.push(i); move.push({ a, list, rest: a.array.slice(), c }); }
  for (const c of [o.pane, glass]) if (c && o.skin) { const a = c.geometry.attributes.position, list = []; for (let i = c === glass ? (o.still ?? 1) * 6 : 0; i < a.count; i++) list.push(i); move.push({ a, list, rest: a.array.slice(), c }); }
  function moveSkins() { for (const { a, list, rest, c } of move) { for (const i of list) { deformCabinPoint(model, at.fromArray(rest, i * 3)); a.setXYZ(i, at.x, at.y, at.z); } a.needsUpdate = true; c.geometry.computeBoundingSphere(); } }

  const gearbox = createGearbox(), off = C('#141c22'), green = C('#3dff7c'), revs = o.revs || [], needles = o.needles || [], signal = { node: null };
  let shownSpeed = -1, unit = null, shownRevs = -1, dark = -1, turn = 0, beams = null, wheelTurn = NaN;
  return {
    group, controls, hands, needles: needles.map(n => n.mesh), display: d, pitch: o.pitch, eye: new THREE.Vector3(...o.eye), hidden: o.hidden || [], shell: [], glass: o.pane ? [o.pane] : [], head: o.head, fov: o.fov, open: o.open, cut: o.cut, rim: o.rim,
    mirrorAt: o.mirrorAt && new THREE.Vector3(...o.mirrorAt), readout: { get speed() { return shownSpeed; }, get gear() { return o.gear?.shown; }, get unit() { return unit ? 'mph' : 'km/h'; } },
    // env: { dt, night 0..1, lights: on?, input, engine: the engine sound's state or null }
    update(v, env = idle) {
      const dt = env.dt ?? 1 / 60, wheel = (v.steer || 0) * lock, night = env.night || 0;
      if (wheel !== wheelTurn) { wheelTurn = wheel; controls.rotation.z = wheel; hands?.update(wheel); }
      const version = carDamageVersion(model); if (version !== dents) { dents = version; if (move.length) moveSkins(); }
      const speedNow = speedValue(v.vel.length()), drive = gearbox(v, env.input, dt, env.engine), miles = imperial();
      if (speedNow !== shownSpeed) { shownSpeed = speedNow; if (o.speed) setNumber(d, o.speed, speedNow); }
      if (o.gear) d.setDigit(o.gear, typeof drive.gear === 'string' ? drive.gear : GEARS[drive.gear]);
      if (unit !== miles) { unit = miles; if (o.words) { const { mesh: w, split, total } = o.words; w.geometry.setDrawRange(miles ? split : 0, miles ? total - split : split); } }
      const bars = Math.round(drive.revs * revs.length);
      if (bars !== shownRevs) { shownRevs = bars; for (let i = 0; i < revs.length; i++) { const r = revs[i], want = i < bars; if (r.lit !== want) { r.lit = want; d.paint(r.h, want ? r.on : r.off); } } }
      for (let i = 0; i < needles.length; i++) { const n = needles[i]; n.mesh.rotation.z = (Math.min(1, n.show === 'revs' ? drive.revs : speedNow / n.full) - .5) * Math.PI * 1.5; }
      if (o.arrows) { const side = (signal.node ||= ud.lightMount?.getObjectByName('signal-state'))?.position.z || 0; if (side !== turn) { turn = side; d.paint(o.arrows[1], side > .5 ? green : off); d.paint(o.arrows[-1], side < -.5 ? green : off); } }
      if (beams !== !!env.lights) { beams = !!env.lights; if (o.lamp) d.paint(o.lamp, beams ? green : off); }
      o.extra?.(v, env, d, dt);
      d.flush();
      // gauges always lit, a touch softer at night; switch marks and light lines come up with the headlights
      const want = beams ? Math.min(1, .35 + night) : 0;
      if (want !== dark) {
        dark = dark < 0 || !dt ? want : Math.abs(want - dark) < .01 ? want : dark + (want - dark) * Math.min(1, dt * 5);
        glow.color.setScalar(1 - .22 * dark); backlight?.color.setScalar(.34 + .66 * dark); { const k = dark * (o.glow ?? 1); for (const s of solids) s.emissive.setRGB(.014 * k, .012 * k, .012 * k); }
      }
      lining?.material.emissive.copy(warm).multiplyScalar(.36 * (1 - .85 * night));            // the roof looks down and gets no sky light: it glows a little
    },
  };
}
