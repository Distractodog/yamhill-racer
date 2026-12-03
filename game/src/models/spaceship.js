// Interceptor: the game spaceship.
// +z nose, metres. Each half is one continuous, closed, faceted lifting surface.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addCockpit } from './cockpit.js';

// z, silhouette half-width, cockpit chine x, engine shoulder x,
// spine y, cockpit chine y, shoulder y, belly depth. The wing is part of these rings.
const DESIGN = { name: 'Interceptor', gear: [[0, 6], [2.15, -1.25], [-2.15, -1.25]], eye: [.96, 5.8],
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
    ] };

function ring(row, bottom = false) {
  const [z, w, c, s, h, cy, sy, d] = row;
  return [[0, bottom ? -d : h, z], [c, bottom ? -d : cy, z],
    [s, bottom ? -d * .86 : sy, z], [w, 0, z]];
}
function airframe(d) {
  const tip = d.rows.reduce((a, b) => a[1] > b[1] ? a : b);
  // Keep a separate belly contact near the centre; equal-depth tail rows must not replace it.
  const belly = d.rows.reduce((a, b) => a[7] >= b[7] ? a : b);
  const span = Math.max(tip[1], d.fin?.[2] ?? 0);
  const wb = d.gear[0][1] - d.gear[1][1];
  return {
    gear: d.gear, gearH: SHIP_GEAR_H, wb, poseK: 2 / wb,
    // Contacts follow the drawn underside; short gear clears it at the limited ground rotation.
    body: [[0, 0, 12], [d.rows.at(-2)[1], 0, d.rows.at(-2)[0]],
      [-tip[1], 0, tip[0]], [tip[1], 0, tip[0]], [belly[3], -belly[7] * .86, belly[0]]],
    half: { x: span, front: 12, back: -12 }, wing: span,
    rotMax: .14, scrapeZ: -6, treeR: 1.8, treeZ: [-9, -6, -3, 0, 3, 6, 9, 12],
    buildingR: 3, authV: 90, maxStepDistance: 2, chaseDistance: 1.7, chaseHeight: 1.8, eye: d.eye,
  };
}
// Compact landing stance; aft main gear and limited rotation protect the swept tail.
export const SHIP_GEAR_H = 2.15;
export const SHIP_AIRFRAME = airframe(DESIGN);

export function buildSpaceshipModel() {
  const d = DESIGN, air = SHIP_AIRFRAME;
  const root = new THREE.Group(); root.name = 'jet-ship';
  const metal = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: .62, roughness: .30, flatShading: true });
  const trim = new THREE.MeshStandardMaterial({ color: '#293e4b', metalness: .6, roughness: .32, flatShading: true });
  const silver = new THREE.MeshStandardMaterial({ color: '#dae5e9', metalness: .65, roughness: .30, flatShading: true });
  const glass = new THREE.MeshStandardMaterial({ color: '#092c3b', metalness: .72, roughness: .18, flatShading: true });
  const edge = new THREE.MeshStandardMaterial({ color: '#a9faff', emissive: '#26cddd', emissiveIntensity: 1.4 });
  const accent = new THREE.MeshStandardMaterial({ color: '#168eaa', emissive: '#39e6ff', emissiveIntensity: 2.5 });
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
        const dark = !bottom && ((j === 2 && i === d.rows.length - 1) || (j === 1 && i >= 5));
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
  // Slim luminous rails sit clear of the knife edge and canopy to avoid z-fighting. Batch all static
  // detail below; there is no geometry creation or scene traversal during flight.
  function rail(points, material = accent, width = .08) {
    for (let i = 1; i < points.length; i++) {
      const a = new THREE.Vector3(...points[i - 1]), b = new THREE.Vector3(...points[i]);
      const delta = b.clone().sub(a);
      const mesh = add(root, new THREE.CylinderGeometry(width / 2, width / 2, delta.length(), 4), material);
      mesh.position.copy(a).add(b).multiplyScalar(.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize());
    }
  }
  for (const side of [-1, 1]) {
    rail(d.rows.slice(0, 6).map(([z, w]) => [side * w, .05, z]));
    // Cyan outlines the flush glazing without covering its faces.
    rail(d.rows.slice(1, 4).map(row => [side * row[2], row[5] + .045, row[0]]), accent, .055);
  }
  for (const row of [d.rows[d.glass[0]], d.rows[d.glass[1]]]) {
    rail([[-row[2], row[5] + .045, row[0]], [0, row[4] + .045, row[0]],
      [row[2], row[5] + .045, row[0]]], accent, .055);
  }
  // Closed six-vertex wedge fins turn upward at the swept wing tips.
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
  const [x, z, tx, ty, tz, bx, bz] = d.fin;
  for (const side of [-1, 1]) fin([[side * x, .04, z], [side * tx, ty, tz], [side * bx, .06, bz]], .10);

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
    const strutTop = -.7, axleY = -air.gearH + .4;
    add(gear, new THREE.CylinderGeometry(.20, .23, strutTop - axleY, 6), silver, x, (strutTop + axleY) / 2, z);
    const door = add(gear, new THREE.BoxGeometry(.12, .65, .85), trim, x + (x < 0 ? -.32 : .32), -1.05, z);
    door.rotation.z = x < 0 ? -.12 : .12;
    const holder = new THREE.Group(); holder.position.set(x, -air.gearH + .4, z); gear.add(holder);
    const spin = new THREE.Group(); holder.add(spin);
    // Batch each tyre/hub pair into one mesh, keeping one animated axle per physics wheel.
    const offsets = x === 0 ? [0] : [-.32, .32];
    for (const [radius, width, material] of [[.4, .36, rubber], [.22, .38, silver]]) {
      const parts = offsets.map(dx => new THREE.CylinderGeometry(radius, radius, width, 10)
        .rotateY(Math.PI / 10).rotateZ(Math.PI / 2).translate(dx, 0, 0));
      add(spin, mergeGeometries(parts), material); parts.forEach(g => g.dispose());
    }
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
  root.userData = { cores, glow, gear, wheels, canopy, wreck, syncMesh, blob: [air.wing, 24], airframe: air };
  addCockpit(root, { style: 'stealth', eye: air.eye, width: .5, depth: .8, blockers: [body] });
  return root;
}
