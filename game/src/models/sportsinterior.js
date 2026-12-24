// The sports car from the driver's seat: a low cowl with a small binnacle, driver-facing gauges, a centre console and a
// squared-off wheel held by gloved hands. Body space (metres): +x the car's left, +y up, +z forward. Built once, on the
// first look from inside (interiors.js); every frame only moves the wheel, the hands and the needle.
import * as THREE from 'three';
import { material, mesh, box, rod, batch } from './truckbikeparts.js';
import { Display, setNumber, createGearbox } from './dashdisplay.js';
import { createHands } from './hands.js';
import { mirrorGlass } from './mirrors.js';
import { carDamageVersion, deformCarPoint } from '../cardamage.js';
import { cabinLining } from './sportscar.js';
import { speedValue, imperial } from '../units.js';

const EYE = [.34, .62, -.40], PITCH = .035, LOCK = 1.72;                  // rad: the wheel at full steering
const WHEEL = { at: [.34, .392, .13], tilt: .36, a: .168, b: .150, n: 3.2, tube: .0135 };
const PANEL = { at: [.34, .428, .36], tilt: .24 };
// the rim is a rounded rectangle: distance from the hub at an angle
const rim = angle => 1 / ((Math.abs(Math.cos(angle)) / WHEEL.a) ** WHEEL.n + (Math.abs(Math.sin(angle)) / WHEEL.b) ** WHEEL.n) ** (1 / WHEEL.n);

function steeringWheel(parent, m) {
  const N = 32, M = 6, p = [], at = (i, j) => { const a = i / N * 2 * Math.PI, b = j / M * 2 * Math.PI, r = rim(a) + Math.cos(b) * WHEEL.tube; return [Math.cos(a) * r, Math.sin(a) * r, Math.sin(b) * WHEEL.tube * 1.15]; };
  const ring = (from, to) => { p.length = 0; for (let i = from; i < to; i++) for (let j = 0; j < M; j++) { const A = at(i, j), B = at(i + 1, j), C = at(i + 1, j + 1), D = at(i, j + 1); p.push(...A, ...B, ...C, ...A, ...C, ...D); } const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); return g; };
  // a red centre mark at the top of the rim, leather grips
  mesh(parent, ring(9, N + 7), m.leather); mesh(parent, ring(7, 9), m.red);
  for (const s of [1, -1]) { rod(parent, m.metal, [s * .034, -.006, .012], [s * (WHEEL.a - .01), .004, .004], .0095, 5); box(parent, m.dark, .05, .024, .016, s * .068, .002, -.002); box(parent, m.red, .012, .010, .006, s * .084, .003, -.012); box(parent, m.metal, .010, .010, .006, s * .062, .003, -.012); }
  rod(parent, m.metal, [0, -.02, .012], [0, -WHEEL.b + .008, .004], .010, 5);
  const hub = mesh(parent, new THREE.CylinderGeometry(.045, .050, .030, 6).rotateX(Math.PI / 2), m.dark, 0, 0, -.004); hub.rotation.z = Math.PI / 6;
  mesh(parent, new THREE.CylinderGeometry(.020, .020, .006, 6).rotateX(Math.PI / 2), m.metal, 0, 0, -.021);
}

function dashboard(g, m, paint) {
  const poly = (pts, x0, x1, mat) => {                                    // a side outline [z, y] drawn out along x
    const shape = new THREE.Shape(); pts.forEach(([z, y], i) => i ? shape.lineTo(-z, y) : shape.moveTo(-z, y));
    const e = new THREE.ExtrudeGeometry(shape, { depth: x1 - x0, bevelEnabled: false, steps: 1 }); e.rotateY(Math.PI / 2); e.translate(x0, 0, 0); return mesh(g, e, mat);
  };
  // low pad, falling toward the windscreen; the lower dash steps back over the knees
  poly([[.90, .372], [.56, .408], [.42, .396], [.385, .366], [.40, .325], [.90, .30]], -.83, .83, m.pad);
  poly([[.90, .30], [.41, .326], [.46, .20], [.56, .08], [.90, .08]], -.83, .83, m.lower);
  // painted blade across the passenger's side and a trim line under it
  box(g, paint, .86, .022, .012, -.385, .345, .386, -.45); box(g, m.metal, .86, .005, .012, -.385, .330, .388);
  for (const x of [.70, .06, -.10, -.68]) {                              // six-sided vents
    mesh(g, new THREE.CylinderGeometry(.036, .036, .02, 6).rotateX(Math.PI / 2), m.metal, x, .300, .405); mesh(g, new THREE.CylinderGeometry(.030, .030, .02, 6).rotateX(Math.PI / 2), m.black, x, .300, .402);
    for (const y of [-.012, 0, .012]) box(g, m.dark, .05, .004, .006, x, .300 + y, .391);
  }
  // binnacle: a thin hood over the gauges, open to the driver
  const [px, py, pz] = PANEL.at;
  poly([[pz + .16, py + .042], [pz + .02, py + .073], [pz - .05, py + .069], [pz - .05, py + .063], [pz + .02, py + .064], [pz + .10, py + .02]], px - .150, px + .150, m.pad);
  for (const s of [1, -1]) poly([[pz + .15, py + .04], [pz + .02, py + .070], [pz - .045, py + .066], [pz - .01, py - .07], [pz + .08, py - .08]], px + s * .150 - .006, px + s * .150 + .006, m.pad);
  const back = box(g, m.black, .292, .135, .012, px, py, pz + .014); back.rotation.x = PANEL.tilt;
  rod(g, m.dark, [WHEEL.at[0], WHEEL.at[1] - .012, WHEEL.at[2] + .02], [px, py - .10, pz + .06], .026, 6);
  for (const s of [1, -1]) { const q = box(g, m.dark, .020, .060, .006, WHEEL.at[0] + s * .118, WHEEL.at[1] + .006, WHEEL.at[2] + .035, WHEEL.tilt); q.rotation.z = -s * .22; }     // shift paddles
  // centre console: rises from the tunnel to the dash
  poly([[.44, .30], [.36, .28], [.08, .10], [-.10, .07], [-.62, .07], [-.62, -.2], [.44, -.2]], -.135, .135, m.lower);
  for (const s of [1, -1]) poly([[.42, .315], [.35, .30], [.07, .118], [-.11, .088], [-.60, .088], [-.60, .07], [-.10, .066], [.08, .096], [.36, .276], [.42, .29]], s * .135 - .008, s * .135 + .008, m.metal);
  const slope = Math.atan2(.18, .28), on = (x, along, up) => [x, .28 - along * Math.sin(slope) + up * Math.cos(slope), .36 - along * Math.cos(slope) - up * Math.sin(slope)];
  const flat = (mat, w, h, d, x, along, up = 0) => box(g, mat, w, h, d, ...on(x, along, up), -slope);
  flat(m.black, .205, .012, .125, 0, .085, .006); flat(m.dark, .22, .02, .03, 0, .185, .006);
  for (const x of [-.08, -.048, -.016, .016, .048, .08]) flat(m.metal, .018, .018, .012, x, .185, .014);
  flat(m.red, .05, .022, .036, 0, .245, .012); flat(m.black, .024, .010, .020, 0, .245, .026);                                     // start button under its cover
  box(g, m.dark, .05, .05, .075, 0, .105, -.02); rod(g, m.metal, [0, .12, -.02], [0, .175, -.005], .009, 6); box(g, m.dark, .034, .036, .040, 0, .188, .0);
  box(g, m.pad, .20, .035, .34, 0, .09, -.42);
  // doors: pad on top, armrest, painted insert, pull strap
  for (const s of [1, -1]) {
    box(g, m.pad, .05, .03, 1.02, s * .835, .418, .10); box(g, m.lower, .03, .34, 1.10, s * .825, .24, .12);
    box(g, m.pad, .10, .05, .50, s * .775, .20, -.10); box(g, paint, .008, .035, .62, s * .806, .315, .06); box(g, m.metal, .010, .006, .62, s * .806, .290, .06);
    box(g, m.red, .012, .022, .13, s * .800, .262, .28); box(g, m.metal, .012, .020, .07, s * .803, .345, .36);
  }
  for (const [x, w] of [[.255, .035], [.335, .055], [.425, .035]]) box(g, m.metal, w, .07, .012, x, -.06, .70, -.4);
}

export function buildSportsInterior(ud, paint, model) {
  const group = new THREE.Group(), fixed = new THREE.Group(), column = new THREE.Group(), controls = new THREE.Group(); group.add(fixed, column);
  const m = { pad: material('#43484f'), lower: material('#6a6f78'), leather: material('#2b2e33'), dark: material('#30343a'), black: material('#0c0e11'), metal: material('#8d949c'), red: material('#b3342a') };
  dashboard(fixed, m, paint);
  mesh(fixed, cabinLining(), Object.assign(material('#ffffff'), { vertexColors: true })).name = 'lining';
  // inside mirror on a stalk from the windscreen's top, turned toward the driver
  const M = [.0, .655, .105], yaw = .32, across = [Math.cos(yaw), 0, -Math.sin(yaw)], corner = (x, y, back) => [M[0] + across[0] * x - Math.sin(yaw) * back * -1, M[1] + y, M[2] + across[2] * x - Math.cos(yaw) * back];
  const frame = box(fixed, m.black, .218, .062, .016, M[0], M[1], M[2] + .004); frame.rotation.y = yaw; rod(fixed, m.black, [0, .665, .11], [0, .705, .085], .007, 5);
  const [sx0, sx1] = [.940, 1.050], side = s => { const a = [s * (s > 0 ? sx1 : sx0), .5555, .682], b = [s * (s > 0 ? sx0 : sx1), .5555, .682], c = [b[0], .4935, .651], d = [a[0], .4935, .651]; return [a, b, c, d]; };
  const glass = mirrorGlass([{ corners: [corner(.102, .025, .008), corner(-.102, .025, .008), corner(-.102, -.025, .008), corner(.102, -.025, .008)], at: 0, half: 17, v: [.16, .86] },
    { corners: side(1), at: -25, half: 10 }, { corners: side(-1), at: 25, half: 10 }]); group.add(glass);
  // the side glasses (all but the first six corners) go with a dented door mirror
  const glassAt = glass.geometry.attributes.position, rest = glassAt.array.slice(), corner_ = new THREE.Vector3(); let dents = 0;
  function moveGlass() {
    for (let i = 6; i < glassAt.count; i++) { deformCarPoint(model, corner_.fromArray(rest, i * 3)); glassAt.setXYZ(i, corner_.x, corner_.y, corner_.z); }
    glassAt.needsUpdate = true; glass.geometry.computeBoundingSphere();
  }
  // static parts share one draw; lining keeps its own vertex colours
  const lining = fixed.children.find(o => o.name === 'lining'); fixed.remove(lining); batch(fixed); fixed.add(lining);

  column.position.set(...WHEEL.at); column.rotation.x = WHEEL.tilt; column.add(controls); steeringWheel(controls, m); batch(controls);
  const hands = createHands({ rim, elbows: [[.235, -.27, -.33], [-.235, -.27, -.33]], thick: WHEEL.tube }); column.add(hands.group);

  // gauges: x to the driver's left, facing the driver
  const c = h => new THREE.Color(h), white = c('#f1f5fb'), off = c('#141c22'), amber = c('#ffae4a'), red = c('#ff3b2c'), green = c('#3dff7c'), dull = c('#8b98a5'), d = new Display();
  const TX = .076, R = .049, z = -.004, lit = 27, revs = [];
  d.poly([[-.142, -.062], [.142, -.062], [.142, .058], [-.142, .058]], c('#070b0f'), 0);
  for (let i = 0; i < lit; i++) {                                          // rev counter: a ring of bars, the last ones red
    const a = -Math.PI * .75 + i / (lit - 1) * Math.PI * 1.5, s = -Math.sin(a), k = Math.cos(a), hot = i >= lit - 4;
    revs.push({ h: d.bar(TX + s * R, k * R, TX + s * R * 1.16, k * R * 1.16, .0052, hot ? c('#4a120d') : off, z), on: hot ? red : i > lit - 9 ? amber : white, off: hot ? c('#4a120d') : off, lit: false });
  }
  for (let i = 0; i < 9; i++) { const a = -Math.PI * .75 + i / 8 * Math.PI * 1.5, s = -Math.sin(a), k = Math.cos(a); d.bar(TX + s * R * .84, k * R * .84, TX + s * R * .94, k * R * .94, .0026, i > 6 ? red : dull, z); }
  const gear = d.digit(TX, -.0245, .049, amber, c('#17130c'), z);
  const speed = [0, 1, 2, 3].map(i => d.digit(.0045 - i * .0315, -.021, .049, white, c('#10171c'), z));
  const arrow = s => d.poly([[-.043 + s * .062, .046], [-.043 + s * .046, .055], [-.043 + s * .046, .037]], off, z), arrows = { 1: arrow(1), [-1]: arrow(-1) };
  const lamp = d.poly([[-.052, .041], [-.034, .041], [-.034, .051], [-.052, .051]], off, z);
  const glow = new THREE.MeshBasicMaterial({ vertexColors: true }), panel = d.build(glow); panel.position.set(...PANEL.at); panel.position.z -= .004; panel.rotation.x = PANEL.tilt; group.add(panel);
  const words = ['KM/H', 'MPH'].map((text, i) => { const w = new Display(); w.word(text, -.030 - i * .008, -.046, .0125, dull, z); return w.build(glow); }); panel.add(...words);
  const needle = new THREE.Mesh(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute([-.0022, R * .55, 0, 0, R * 1.02, 0, .0022, R * .55, 0], 3)), new THREE.MeshBasicMaterial({ color: '#ff5a3a', side: THREE.DoubleSide }));
  needle.position.set(TX, 0, -.008); panel.add(needle);
  // console screen, switch marks and a thin light line along dash and doors, brighter in the dark
  const soft = new THREE.Group(), line = material('#ff4a38'), cool = material('#9fd0e6'), teal = material('#1e5668');
  const slope = Math.atan2(.18, .28), on = (x, along, up) => [x, .28 - along * Math.sin(slope) + up * Math.cos(slope), .36 - along * Math.cos(slope) - up * Math.sin(slope)];
  const strip = (mat, w, dd, x, along, up) => box(soft, mat, w, .002, dd, ...on(x, along, up), -slope);
  strip(teal, .185, .105, 0, .085, .013); for (const [x, a, w, h] of [[.045, .055, .07, .004], [.045, .072, .05, .004], [.045, .089, .06, .004], [-.045, .088, .058, .058]]) strip(cool, w, h, x, a, .0145);
  strip(teal, .040, .040, -.045, .088, .0155); for (const x of [-.08, -.048, -.016, .016, .048, .08]) strip(cool, .010, .003, x, .172, .024);
  box(soft, line, .86, .0025, .004, -.385, .3255, .381); for (const s of [1, -1]) box(soft, line, .003, .003, .62, s * .8035, .284, .06);
  batch(soft); const backlight = new THREE.MeshBasicMaterial({ vertexColors: true }); for (const o of soft.children) { o.material.dispose(); o.material = backlight; } group.add(soft);

  const gearbox = createGearbox(), solids = [fixed.children[0].material, controls.children[0].material], idle = {};
  let shownSpeed = -1, unit = null, shownRevs = -1, dark = -1, turn = 0, beams = null, wheelTurn = NaN;
  const signal = { node: null };
  return {
    group, controls, hands, needles: [needle], display: d, pitch: PITCH, mirrorAt: new THREE.Vector3(0, .70, -1.0), eye: new THREE.Vector3(...EYE),
    hidden: ud.cabin ? [ud.cabin.occupants] : [], readout: { get speed() { return shownSpeed; }, get gear() { return gear.shown; }, get unit() { return unit ? 'mph' : 'km/h'; } },
    // env: { dt, night 0..1, lights: on?, input, engine: the engine sound's state or null }
    update(v, env = idle) {
      const dt = env.dt ?? 1 / 60, wheel = -(v.steer || 0) * LOCK;
      if (wheel !== wheelTurn) { wheelTurn = wheel; controls.rotation.z = wheel; hands.update(wheel); }
      const version = carDamageVersion(model); if (version !== dents) { dents = version; moveGlass(); }
      const speedNow = speedValue(v.vel.length()), box = gearbox(v, env.input, dt, env.engine), miles_ = imperial();
      if (speedNow !== shownSpeed) { shownSpeed = speedNow; setNumber(d, speed, speedNow); }
      d.setDigit(gear, typeof box.gear === 'string' ? box.gear : GEARS[box.gear]);
      if (unit !== miles_) { unit = miles_; words[0].visible = !miles_; words[1].visible = miles_; }
      const bars = Math.round(box.revs * lit);
      if (bars !== shownRevs) { shownRevs = bars; for (let i = 0; i < lit; i++) { const r = revs[i], want = i < bars; if (r.lit !== want) { r.lit = want; d.paint(r.h, want ? r.on : r.off); } } }
      needle.rotation.z = (Math.min(1, box.revs) - .5) * Math.PI * 1.5;
      const side = (signal.node ||= ud.lightMount?.getObjectByName('signal-state'))?.position.z || 0;
      if (side !== turn) { turn = side; d.paint(arrows[1], side > .5 ? green : off); d.paint(arrows[-1], side < -.5 ? green : off); }
      if (beams !== !!env.lights) { beams = !!env.lights; d.paint(lamp, beams ? green : off); }
      d.flush();
      // dash light: gauges always lit, a touch softer at night; switch marks and light lines come up with the headlights
      const want = beams ? Math.min(1, .35 + (env.night || 0)) : 0;
      if (want !== dark) {
        dark = dark < 0 || !dt ? want : Math.abs(want - dark) < .01 ? want : dark + (want - dark) * Math.min(1, dt * 5);
        glow.color.setScalar(1 - .22 * dark); backlight.color.setScalar(.28 + .72 * dark); for (const s of solids) s.emissive.setRGB(.012 * dark, .009 * dark, .010 * dark);
      }
    },
  };
}
const GEARS = [' ', '1', '2', '3', '4', '5', '6', '7', '8', '9'];
