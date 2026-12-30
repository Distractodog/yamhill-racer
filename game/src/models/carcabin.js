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

// A round-cornered mirror (glass w × h) at M that shows the driver the road straight behind: adds its housing, one shell with a
// lip round the glass, and returns the glass's outline for mirrorGlass. frame: the lip; housing: the shell behind it (deeper,
// in that colour); taper: how much narrower the foot is than the top
const CORNER = 5;
export function framedMirror(g, frame, eye, M, w, h, stalk, housing = null, taper = .08) {
  const at = new THREE.Vector3(...M), out = new THREE.Vector3(...eye).sub(at).normalize(); out.z -= 1; out.normalize();
  const across = new THREE.Vector3(-out.z, 0, out.x).normalize(), up = new THREE.Vector3().crossVectors(across, out), r = h * .36, line = [];
  const point = (x, y, back) => new THREE.Vector3().copy(at).addScaledVector(across, x).addScaledVector(up, y).addScaledVector(out, back);
  for (const [sx, sy, from] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= CORNER; i++) { const a = (from + i / CORNER) * Math.PI / 2, y = sy * (h / 2 - r) + Math.sin(a) * r, x = sx * (w / 2 - r) + Math.cos(a) * r; line.push([x * (1 - taper * (.5 - y / h)), y, Math.cos(a), Math.sin(a)]); }
  // the shell: outline after outline, [how far outside the glass, how far before it], from the wall round the glass to the back
  const shell = (mat, rows, close) => {
    const p = [], n = [], put = (i, j) => { const [d, b] = rows[j], [x, y, c, s] = line[(i + line.length) % line.length]; return point(x + c * d, y + s * d, b); };
    const face = (a, b, c) => { const m = b.clone().sub(a).cross(c.clone().sub(a)).normalize(); for (const q of [a, b, c]) { p.push(q.x, q.y, q.z); n.push(m.x, m.y, m.z); } };
    for (let j = 1; j < rows.length; j++) for (let i = 0; i < line.length; i++) { const a = put(i, j - 1), b = put(i + 1, j - 1), c = put(i + 1, j), d = put(i, j); face(a, d, c); face(a, c, b); }
    if (close) { const j = rows.length - 1, m = point(0, 0, rows[j][1] - .002); for (let i = 0; i < line.length; i++) face(m, put(i + 1, j), put(i, j)); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); return mesh(g, geo, mat);
  };
  const deep = housing ? -.046 : -.024, lip = [[-.0005, -.002], [.0010, .0035], [.0035, .0050], [.0068, .0035], [.0080, -.001]], back = [[.0080, -.001], [.0082, deep * .4], [.0045, deep * .75], [-h * .12, deep]];
  if (housing) { shell(frame, lip); shell(housing, back, true); } else shell(frame, [...lip, ...back.slice(1)], true);
  if (stalk) rod(g, frame, point(0, 0, deep * .8).toArray(), stalk, .008, 7);
  return line.map(([x, y]) => point(x, y, 0).toArray());
}
// the glass in the housing of an outside mirror: s = 1 the left one (carseats.js)
export const mirrorOf = (ud, s) => ud.sideMirror(s);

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
  let glass = null; if (o.mirrors) { glass = mirrorGlass(o.mirrors, o.eye); group.add(glass); }
  // a dent takes the cabin's skin along, so the body never comes through it
  const at = new THREE.Vector3(), move = []; let dents = 0;
  if (o.skin) for (const c of skins) { const a = c.geometry.attributes.position, list = []; for (let i = 0; i < a.count; i++) if (c === lining || o.skin(a.getX(i), a.getY(i), a.getZ(i))) list.push(i); move.push({ a, list, rest: a.array.slice(), c }); }
  for (const c of [o.pane, glass]) if (c && o.skin) { const a = c.geometry.attributes.position, list = []; for (let i = c === glass ? glass.userData.parts[o.still ?? 1] ?? a.count : 0; i < a.count; i++) list.push(i); move.push({ a, list, rest: a.array.slice(), c }); }
  function moveSkins() { for (const { a, list, rest, c } of move) { for (const i of list) { deformCabinPoint(model, at.fromArray(rest, i * 3)); a.setXYZ(i, at.x, at.y, at.z); } a.needsUpdate = true; c.geometry.computeBoundingSphere(); } }

  const gearbox = createGearbox(), off = C('#141c22'), green = C('#3dff7c'), revs = o.revs || [], needles = o.needles || [], signal = { node: null };
  let shownSpeed = -1, unit = null, shownRevs = -1, dark = -1, turn = 0, beams = null, wheelTurn = NaN;
  return {
    group, controls, hands, needles: needles.map(n => n.mesh), display: d, pitch: o.pitch, eye: new THREE.Vector3(...o.eye), hidden: o.hidden || [], shell: [], glass: o.pane ? [o.pane] : [], head: o.head, fov: o.fov, open: o.open, cut: o.cut, rim: o.rim,
    mirrorAt: o.mirrorAt && new THREE.Vector3(...o.mirrorAt), readout: { get speed() { return shownSpeed; }, get gear() { return o.gear?.shown; }, get unit() { return unit ? 'mph' : 'km/h'; } },
    // env: { dt, night 0..1, lights: on?, input, engine: the engine sound's state or null }
    update(v, env = idle) {
      const dt = env.dt ?? 1 / 60, wheel = (v.steer || 0) * lock, night = env.night || 0;
      if (wheel !== wheelTurn) { wheelTurn = wheel; controls.rotation.z = wheel; } hands?.update(wheel, dt);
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
