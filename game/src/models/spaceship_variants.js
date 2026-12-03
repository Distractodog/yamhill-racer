// Review alternatives only; the active ship model and flight tuning stay in spaceship.js.
// +z nose, metres. Each half is one continuous, closed, faceted lifting surface.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addCockpit } from './cockpit.js';

// z, silhouette half-width, cockpit chine x, engine shoulder x,
// spine y, cockpit chine y, shoulder y, belly depth. The wing is part of these rings.
const DESIGNS = {
  A: { name: 'Arrowhead', gear: [[0, 5], [2.4, -5], [-2.4, -5]], eye: [.85, 4.8],
    glass: [1, 3], engines: 2.25, fin: [7.7, -6.9, 8.7, 2.35, -9.2, 6.6, -10.1],
    rows: [
      [12, 0, 0, 0, 0, 0, 0, 0],
      [7, 2.15, .48, 1.45, .64, .48, .23, .40],
      [4, 3.44, .86, 2.25, 1.12, .88, .40, .68],
      [1, 4.73, .78, 2.9, 1.02, .84, .53, .80],
      [-3, 6.45, .7, 3.2, .92, .82, .68, .90],
      [-7.5, 8.39, .7, 3.3, .90, .88, .88, .90],
      [-10, 7.0, .7, 3.3, .90, .90, .96, .90],
      [-11.5, 5.1, .7, 3.3, .90, .90, .96, .90],
    ] },
  B: { name: 'Interceptor', gear: [[0, 6], [1.8, -4], [-1.8, -4]], eye: [.96, 5.8],
    glass: [1, 3], engines: 2.15, fin: [7.6, -5.7, 8.65, 2.45, -8.5, 5.9, -9.1],
    rows: [
      [12, 0, 0, 0, 0, 0, 0, 0],
      [8, 1.1, .35, .78, .65, .43, .12, .42],
      [5, 1.93, .65, 1.4, 1.30, .88, .25, .72],
      [3, 2.48, .62, 1.8, 1.13, .88, .44, .84],
      [-1, 5.1, .6, 2.35, .82, .70, .96, .92],
      [-6.35, 8.6, .6, 2.5, .85, .82, 1.12, .92],
      [-9.3, 6.1, .6, 2.5, .9, .90, 1.08, .92],
      [-11.5, 3.95, .6, 2.65, .9, .90, 1.02, .92],
    ] },
  C: { name: 'Cranked arrow', gear: [[0, 5], [2.7, -4], [-2.7, -4]], eye: [.85, 4.5],
    glass: [1, 3], engines: 2.3,
    rows: [
      [12, 0, 0, 0, 0, 0, 0, 0],
      [7, 2.1, .52, 1.45, .64, .48, .27, .42],
      [4, 3.36, .98, 2.5, 1.12, .90, .50, .70],
      [2, 4.2, .9, 3.0, 1.05, .90, .62, .82],
      [-1, 6.4, .8, 3.4, 1.0, .90, .78, .90],
      [-4.7, 9.11, .8, 3.5, .96, .94, .94, .90],
      [-8, 7.7, .8, 3.5, .94, .94, .98, .90],
      [-11.5, 5.25, .8, 3.5, .94, .94, .98, .90],
    ] },
};

function ring(row, bottom = false) {
  const [z, w, c, s, h, cy, sy, d] = row;
  return [[0, bottom ? -d : h, z], [c, bottom ? -d : cy, z],
    [s, bottom ? -d * .86 : sy, z], [w, 0, z]];
}
function airframe(d) {
  const tip = d.rows.reduce((a, b) => a[1] > b[1] ? a : b);
  const belly = d.rows.reduce((a, b) => a[7] > b[7] ? a : b);
  const span = Math.max(tip[1], d.fin?.[2] ?? 0);
  const wb = d.gear[0][1] - d.gear[1][1];
  return {
    gear: d.gear, gearH: 1.65, wb, poseK: 2 / wb,
    body: [[0, 0, 12], [0, -d.rows.at(-1)[7], -11.5],
      [-tip[1], 0, tip[0]], [tip[1], 0, tip[0]], [0, -belly[7], belly[0]]],
    half: { x: span, front: 12, back: -12 }, wing: span,
    rotMax: .22, scrapeZ: -6, treeR: 1.8, treeZ: [-9, -6, -3, 0, 3, 6, 9, 12],
    buildingR: 3, authV: 90, maxStepDistance: 2, chaseDistance: 1.7, chaseHeight: 1.8, eye: d.eye,
  };
}
export const SHIP_VARIANT_AIRFRAMES = Object.fromEntries(Object.entries(DESIGNS).map(([id, d]) => [id, airframe(d)]));
export const SHIP_VARIANT_NAMES = Object.fromEntries(Object.entries(DESIGNS).map(([id, d]) => [id, d.name]));

export function buildShipVariant(id) {
  const d = DESIGNS[id];
  if (!d) throw new RangeError(`Unknown ship variant: ${id}`);
  const air = SHIP_VARIANT_AIRFRAMES[id];
  const root = new THREE.Group(); root.name = 'jet-ship';
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .62, roughness: .30, flatShading: true });
  const trim = new THREE.MeshStandardMaterial({ color: '#293e4b', metalness: .6, roughness: .32, flatShading: true });
  const silver = new THREE.MeshStandardMaterial({ color: '#dae5e9', metalness: .65, roughness: .30, flatShading: true });
  const glass = new THREE.MeshStandardMaterial({ color: '#092c3b', metalness: .72, roughness: .18, flatShading: true });
  const edge = new THREE.MeshStandardMaterial({ color: '#a9faff', emissive: '#26cddd', emissiveIntensity: 1.4 });
  const glow = new THREE.MeshStandardMaterial({ color: '#c8ffff', emissive: '#58eaff', emissiveIntensity: 2 });
  const add = (parent, geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z);
    mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
  };
  // Face colours are converted from sRGB once. No overlays on the skin: canopy and
  // dark control surfaces replace metal faces, sharing their exact boundary vertices.
  const skin = { p: [], c: [] }, windows = { p: [], c: [] };
  const ab = new THREE.Vector3(), ac = new THREE.Vector3();
  function triangle(bucket, a, b, c, hex, up) {
    ab.fromArray(b).sub(new THREE.Vector3(...a)); ac.fromArray(c).sub(new THREE.Vector3(...a));
    const n = ab.cross(ac);
    if (n.lengthSq() < 1e-12) return;
    if (up && n.y * up < 0) [b, c] = [c, b];
    bucket.p.push(...a, ...b, ...c);
    const color = new THREE.Color(hex); // three's hex input is sRGB, working space is linear.
    for (let i = 0; i < 3; i++) bucket.c.push(color.r, color.g, color.b);
  }
  for (const side of [-1, 1]) for (let i = 1; i < d.rows.length; i++) {
    for (const bottom of [false, true]) {
      const a = ring(d.rows[i - 1], bottom).map(p => [p[0] * side, p[1], p[2]]);
      const b = ring(d.rows[i], bottom).map(p => [p[0] * side, p[1], p[2]]);
      for (let j = 0; j < 3; j++) {
        const canopy = !bottom && j === 0 && i > d.glass[0] && i <= d.glass[1];
        const bucket = canopy ? windows : skin;
        const dark = !bottom && ((j === 2 && i === d.rows.length - 1) || (id === 'B' && j === 1 && i >= 5));
        const color = bottom ? 0x8396a1 : dark ? 0x344d5b : j === 0 ? 0xe8edef : j === 1 ? 0xc9d6dd : 0xb9cbd4;
        triangle(bucket, a[j], b[j], b[j + 1], color, bottom ? -1 : 1);
        triangle(bucket, a[j], b[j + 1], a[j + 1], color, bottom ? -1 : 1);
      }
    }
  }
  const engineX = [-d.engines, 0, d.engines, -d.rows.at(-1)[1] * .85, d.rows.at(-1)[1] * .85];
  const radii = [.68, .72, .68, .18, .18];
  // Actual apertures in the aft bulkhead. The bells are recessed into the same hull,
  // with open throats and luminous cores behind the rims, not stuck onto a box.
  const upper = ring(d.rows.at(-1)), lower = ring(d.rows.at(-1), true);
  const outline = [...upper, ...lower.slice(0, -1).reverse(),
    ...lower.slice(1).map(p => [-p[0], p[1], p[2]]),
    ...upper.slice(0, -1).reverse().map(p => [-p[0], p[1], p[2]])];
  // Remove the duplicate centre at closure for triangulation.
  outline.pop();
  const contour = outline.map(p => new THREE.Vector2(p[0], p[1]));
  const holes = engineX.map((x, i) => Array.from({ length: 16 }, (_, j) => {
    const t = j * Math.PI * 2 / 16;
    return new THREE.Vector2(x + Math.cos(t) * radii[i], Math.sin(t) * radii[i]);
  }));
  const points = [...contour, ...holes.flat()];
  for (const face of THREE.ShapeUtils.triangulateShape(contour, holes)) {
    const pts = face.map(i => [points[i].x, points[i].y, -11.5]);
    // Tail normal faces aft (-z).
    if (new THREE.Vector3().subVectors(new THREE.Vector3(...pts[1]), new THREE.Vector3(...pts[0]))
      .cross(new THREE.Vector3().subVectors(new THREE.Vector3(...pts[2]), new THREE.Vector3(...pts[0]))).z > 0) pts.reverse();
    triangle(skin, ...pts, 0x344d5b);
  }
  function surface(bucket, material, name) {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(bucket.p, 3));
    if (material.vertexColors) geo.setAttribute('color', new THREE.Float32BufferAttribute(bucket.c, 3));
    geo.computeVertexNormals();
    const mesh = add(root, geo, material); mesh.name = name; return mesh;
  }
  const body = surface(skin, metal, 'ship-hull');
  const canopy = surface(windows, glass, 'ship-canopy');
  // Thin inset-looking rails sit 3 cm clear of the knife edge. Batch all static
  // detail below; there is no geometry creation or scene traversal during flight.
  function rail(points, material = edge, width = .045) {
    for (let i = 1; i < points.length; i++) {
      const a = new THREE.Vector3(...points[i - 1]), b = new THREE.Vector3(...points[i]);
      const delta = b.clone().sub(a);
      const mesh = add(root, new THREE.CylinderGeometry(width / 2, width / 2, delta.length(), 4), material);
      mesh.position.copy(a).add(b).multiplyScalar(.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    }
  }
  for (const side of [-1, 1]) {
    rail(d.rows.slice(0, 6).map(([z, w]) => [side * w, .03, z]));
    // A narrow seam frames the flush glazing; the spine is intentionally unbroken.
    rail(d.rows.slice(1, 4).map(row => [side * row[2], row[5] + .025, row[0]]), silver, .035);
  }
  // Closed six-vertex wedge fins. C uses a single dorsal sail; A/B turn the wing
  // edge upward with shallow canted tips, carrying the same swept edge treatment.
  function fin(points, width) {
    const f = { p: [], c: [] };
    const verts = [-1, 1].flatMap(s => points.map(p => [p[0] + s * width / 2, p[1], p[2]]));
    const faces = [[0, 2, 1], [3, 4, 5], [0, 1, 4], [0, 4, 3], [1, 2, 5], [1, 5, 4], [2, 0, 3], [2, 3, 5]];
    // Orient each face away from the wedge centroid (works for either cant).
    const centre = new THREE.Vector3(); verts.forEach(p => centre.add(new THREE.Vector3(...p))); centre.divideScalar(6);
    for (const face of faces) {
      const [a, b, c] = face.map(i => new THREE.Vector3(...verts[i]));
      const normal = b.clone().sub(a).cross(c.clone().sub(a));
      if (normal.dot(a.clone().add(b).add(c).divideScalar(3).sub(centre)) < 0) [face[1], face[2]] = [face[2], face[1]];
      triangle(f, ...face.map(i => verts[i]), 0xc9d6dd);
    }
    surface(f, metal, 'ship-fin'); rail([points[0], points[1]], edge, .055);
  }
  if (d.fin) {
    const [x, z, tx, ty, tz, bx, bz] = d.fin;
    for (const side of [-1, 1]) fin([[side * x, .04, z], [side * tx, ty, tz], [side * bx, .06, bz]], .10);
  } else fin([[0, .95, -2.3], [0, 2.65, -7.8], [0, .94, -10.9]], .16);

  const cores = [];
  engineX.forEach((x, i) => {
    const r = radii[i];
    const bell = new THREE.CylinderGeometry(r, r * .87, .40, 16, 1, true).rotateX(Math.PI / 2);
    // Interior must be visible through the opening; hardware is a thin double-sided shell.
    const shell = add(root, bell, trim, x, 0, -11.70); shell.material.side = THREE.DoubleSide;
    add(root, new THREE.TorusGeometry(r * .94, .045, 4, 16), silver, x, 0, -11.92);
    add(root, new THREE.TorusGeometry(r * .80, .022, 4, 16), edge, x, 0, -11.94);
    const core = add(root, new THREE.CylinderGeometry(r * .54, r * .54, .035, 16).rotateX(Math.PI / 2), glow, x, 0, -11.78);
    core.castShadow = false; cores.push(core);
  });
  // Only body, canopy, glow cores and gear need individual identities.
  const batches = new Map();
  for (const mesh of [...root.children]) {
    if (mesh === body || mesh === canopy || cores.includes(mesh)) continue;
    mesh.updateMatrix();
    const geo = (mesh.geometry.index ? mesh.geometry.toNonIndexed() : mesh.geometry.clone()).applyMatrix4(mesh.matrix);
    geo.deleteAttribute('uv');
    if (!batches.has(mesh.material)) batches.set(mesh.material, []);
    batches.get(mesh.material).push(geo); mesh.geometry.dispose(); root.remove(mesh);
  }
  for (const [material, parts] of batches) {
    add(root, mergeGeometries(parts), material); parts.forEach(g => g.dispose());
  }
  const gear = new THREE.Group(); gear.name = 'ship-gear'; root.add(gear);
  const wheels = [], rubber = new THREE.MeshStandardMaterial({ color: '#15191d', roughness: .9, flatShading: true });
  for (const [x, z] of air.gear) {
    add(gear, new THREE.CylinderGeometry(.075, .075, .9, 6), silver, x, -.93, z);
    const holder = new THREE.Group(); holder.position.set(x, -air.gearH + .4, z); gear.add(holder);
    const spin = new THREE.Group(); holder.add(spin);
    add(spin, new THREE.CylinderGeometry(.4, .4, .36, 10).rotateY(Math.PI / 10).rotateZ(Math.PI / 2), rubber);
    add(spin, new THREE.CylinderGeometry(.22, .22, .38, 8).rotateZ(Math.PI / 2), silver);
    wheels.push({ holder, spin, r: .4, front: wheels.length === 0 });
  }
  let wrecked = false;
  const wreck = on => {
    if (wrecked === on) return; wrecked = on;
    metal.color.set(on ? '#293238' : '#ffffff'); canopy.visible = !on;
  };
  function syncMesh(dt) {
    const m = this.mesh, ud = m.userData;
    m.position.copy(this.renderPos); m.quaternion.copy(this.renderQuat);
    const thrust = this.burning ? 0 : Math.max(0, Math.min(1, this.throttle || 0));
    ud.glow.emissiveIntensity = this.burning ? 0 : .4 + 4 * thrust;
    ud.glow.emissive.set(this.inSpace ? '#b5d6ff' : '#58eaff');
    for (const core of ud.cores) core.scale.setScalar((this.inSpace ? 1.5 : 1) * (.65 + .35 * thrust));
    ud.gear.scale.y = Math.max(.01, this.gear); ud.gear.visible = this.gear > .02;
    for (let i = 0; i < ud.wheels.length; i++) {
      ud.wheels[i].spin.rotation.x = this.wheels[i]?.spin || 0;
      if (ud.wheels[i].front) ud.wheels[i].holder.rotation.y = -this.steer * .5;
    }
  }
  root.userData = { cores, glow, gear, wheels, canopy, wreck, syncMesh, blob: [air.wing, 24], variant: id, airframe: air };
  addCockpit(root, { style: 'stealth', eye: air.eye, width: .5, depth: .8, blockers: [body] });
  return root;
}
