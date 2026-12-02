// Local +z is the nose. All geometry is local, in metres; no textures or lights.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addCockpit } from './cockpit.js';

// Keep the long tail clear when the wheels leave a downhill road crest.
export const SHIP_GEAR_H = 2.4;
export const SHIP_AIRFRAME = {
  gear: [[0, 6], [2.5, -2], [-2.5, -2]], gearH: SHIP_GEAR_H, wb: 8, poseK: 2 / 8,
  body: [[0, 1.3, 13], [0, -.7, -11], [-9, 0, -8.5], [9, 0, -8.5], [0, -1.3, 0]],
  half: { x: 9, front: 13, back: -12 }, rotMax: .22, scrapeZ: -6,
  treeR: 1.8, treeZ: [-9, -6, -3, 0, 3, 6, 9, 12], wing: 9, buildingR: 3,
  authV: 90, maxStepDistance: 2, chaseDistance: 1.7, chaseHeight: 1.8, eye: [1.5, 5],
};

export function buildSpaceshipModel() {
  const root = new THREE.Group(); root.name = 'jet-ship';
  const metal = new THREE.MeshStandardMaterial({ color: '#d6e1e6', metalness: .72, roughness: .32, flatShading: true });
  const trim = new THREE.MeshStandardMaterial({ color: '#364853', metalness: .5, roughness: .3, flatShading: true });
  const glass = new THREE.MeshStandardMaterial({ color: '#071e2b', metalness: .65, roughness: .15, flatShading: true });
  const accent = new THREE.MeshStandardMaterial({ color: '#20b8ca', metalness: .65, roughness: .28, flatShading: true });
  const edge = new THREE.MeshStandardMaterial({ color: '#a0f7ff', emissive: '#32cddd', emissiveIntensity: 1.4 });
  const glow = new THREE.MeshStandardMaterial({ color: '#baffff', emissive: '#58eaff', emissiveIntensity: 2 });
  const add = (parent, geometry, material, x = 0, y = 0, z = 0) => {
    const mesh = new THREE.Mesh(geometry, material); mesh.position.set(x, y, z);
    mesh.castShadow = true; mesh.receiveShadow = true; parent.add(mesh); return mesh;
  };
  const hull = (sections, material) => {
    const rings = sections.map(([z, w, bottom, top]) => [
      [-w, 0, z], [-w * .5, bottom, z], [w * .5, bottom, z],
      [w, 0, z], [w * .45, top, z], [-w * .45, top, z],
    ]);
    const vertices = [], ab = new THREE.Vector3(), ac = new THREE.Vector3();
    const tri = (a, b, c) => {
      ab.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
      ac.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]);
      if (ab.cross(ac).lengthSq() > 1e-12) vertices.push(...a, ...b, ...c);
    };
    for (let i = 1; i < rings.length; i++) for (let j = 0; j < 6; j++) {
      const a = rings[i - 1][j], b = rings[i - 1][(j + 1) % 6], c = rings[i][(j + 1) % 6], d = rings[i][j];
      tri(a, c, b); tri(a, d, c);
    }
    for (let i = 1; i < 5; i++) { tri(rings[0][0], rings[0][i], rings[0][i + 1]); tri(rings.at(-1)[0], rings.at(-1)[i + 1], rings.at(-1)[i]); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); geo.computeVertexNormals();
    return add(root, geo, material);
  };
  // Circular hull rings: a short, blunt ogive joins a long, chunky barrel.
  // Keep the belly above the unchanged gear and immerse the wing roots in the hull.
  const profile = [[13, 0], [12.9, .45], [12.6, .9], [12.1, 1.35],
    [11.4, 1.8], [10.5, 2.2], [9.3, 2.5], [7.8, 2.6],
    [4, 2.6], [0, 2.6], [-5, 2.65], [-8, 2.6], [-11, 2]];
  const segments = 24, positions = [], indices = [];
  for (const [z, radius] of profile) for (let j = 0; j < segments; j++) {
    const angle = j * Math.PI * 2 / segments;
    positions.push(radius * Math.cos(angle), 1.3 + radius * Math.sin(angle), z);
  }
  for (let i = 1; i < profile.length; i++) for (let j = 0; j < segments; j++) {
    const a = (i - 1) * segments + j, b = (i - 1) * segments + (j + 1) % segments;
    const c = i * segments + (j + 1) % segments, d = i * segments + j;
    // The first ring is a single rounded tip; omit its degenerate triangles.
    indices.push(a, d, c);
    if (i > 1) indices.push(a, c, b);
  }
  const aft = positions.length / 3; positions.push(0, 1.3, -11);
  for (let j = 0; j < segments; j++) {
    indices.push(aft, (profile.length - 1) * segments + (j + 1) % segments, (profile.length - 1) * segments + j);
  }
  const bodyGeo = new THREE.BufferGeometry();
  bodyGeo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  bodyGeo.setIndex(indices); bodyGeo.computeVertexNormals();
  const body = add(root, bodyGeo, metal);
  body.name = 'ship-hull';
  const canopy = hull([[8, .04, -.36, -.32], [6, .6, -.35, .8], [4.2, .85, -.3, 1.15],
    [2, .65, -.3, .9], [.7, .04, -.05, .02]], glass);
  canopy.position.y = 3.65; canopy.name = 'ship-canopy';

  // Raised ribbons have their own thickness: no coplanar decals or z-fighting.
  function strip(points, width, material) {
    for (let i = 1; i < points.length; i++) {
      const a = new THREE.Vector3(...points[i - 1]), b = new THREE.Vector3(...points[i]);
      const delta = b.clone().sub(a);
      const mesh = add(root, new THREE.BoxGeometry(width, width, delta.length()), material);
      mesh.position.copy(a).add(b).multiplyScalar(.5);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), delta.normalize());
    }
  }
  function plate(points, material, depth = .24) {
    const shape = new THREE.Shape(points.map(([x, z]) => new THREE.Vector2(x, -z)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 1 });
    geo.rotateX(-Math.PI / 2).translate(0, -depth / 2, 0);
    return add(root, geo, material);
  }
  for (const side of [-1, 1]) {
    // Preserve the crescent wings, with a rounded shoulder instead of a spear tip.
    const outline = [[1.7, 2], [4.2, 1], [6.7, 2.6], [8.2, 4.6],
      [8.45, 4.8], [8.7, 4.8], [8.9, 4.6], [9, 4.3],
      [8, -.5], [7.8, -4.5], [9, -8.5], [6.2, -7.7], [2.3, -9]];
    plate(outline.map(([x, z]) => [side * x, z]), metal);
    strip([[4.3, .18, 1.1], [6.75, .18, 2.7], [8.25, .18, 4.6], [8.5, .18, 4.76], [8.7, .18, 4.76]]
      .map(([x, y, z]) => [side * x, y, z]), .07, edge);
    strip([[8.92, .18, 4.45], [7.92, .18, -.5], [7.72, .18, -4.5], [8.9, .18, -8.4]]
      .map(([x, y, z]) => [side * x, y, z]), .065, accent);
    strip([[5.3, .17, -2.3], [5.7, .17, -5], [6.3, .17, -6.4]]
      .map(([x, y, z]) => [side * x, y, z]), .065, trim);
    // Inboard cyan shoulder inlays follow the round hull, just above its skin.
    strip([[side * 1, 3.76, 7], [side * 1.55, 3.45, 3.5], [side * 1.75, 3.29, 0],
      [side * 2, 3.07, -4], [side * 2, 3.01, -7.5]], .14, accent);
    // Canted dorsal blades; closed wedge geometry rather than aircraft rudders.
    const v = [.06, .5, -4.5, .12, .5, -9.5, .08, 3.2, -8.1, -.08, 3.2, -8.1, -.12, .5, -9.5, -.06, .5, -4.5];
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(v, 3));
    geo.setIndex([0, 1, 2, 5, 3, 4, 0, 2, 3, 0, 3, 5, 1, 4, 3, 1, 3, 2, 0, 5, 4, 0, 4, 1]);
    geo.computeVertexNormals();
    const fin = add(root, geo, trim);
    fin.position.x = side * 2.5; fin.rotation.z = -side * .32;
    const bladeEdge = add(fin, new THREE.BoxGeometry(.055, 4.5, .055), edge, .0, 1.83, -6.3);
    bladeEdge.rotation.x = -.93;
  }
  // Three recessed round engine bells, each with a cool inner core and machined rim.
  add(root, new THREE.BoxGeometry(7.1, 1.25, 2), trim, 0, -.05, -9.65);
  const cores = [];
  function nozzle(x, y, z, radius) {
    add(root, new THREE.CylinderGeometry(radius * .88, radius, 1.9, 16).rotateX(Math.PI / 2), trim, x, y, z + .95);
    add(root, new THREE.TorusGeometry(radius * .9, radius * .12, 4, 20), metal, x, y, z);
    add(root, new THREE.TorusGeometry(radius * .72, radius * .045, 4, 20), edge, x, y, z - .015);
    const core = add(root, new THREE.CylinderGeometry(radius * .6, radius * .6, .08, 16).rotateX(Math.PI / 2), glow, x, y, z + .14);
    core.castShadow = false; cores.push(core);
  }
  for (const x of [-2.35, 0, 2.35]) nozzle(x, -.1, -11.85, 1.03);
  for (const side of [-1, 1]) nozzle(side * 4.5, .05, -8.35, .38);

  // Batch static trim, wings and engine hardware by material. Animated parts remain separate.
  const batches = new Map();
  for (const mesh of [...root.children]) {
    if (!mesh.isMesh || mesh === body || mesh === canopy || cores.includes(mesh)) continue;
    mesh.updateMatrixWorld(true);
    mesh.traverse(o => {
      if (!o.isMesh) return;
      const geo = (o.geometry.index ? o.geometry.toNonIndexed() : o.geometry.clone()).applyMatrix4(o.matrixWorld);
      geo.deleteAttribute('uv');
      if (!batches.has(o.material)) batches.set(o.material, []);
      batches.get(o.material).push(geo);
      o.geometry.dispose();
    });
    root.remove(mesh);
  }
  for (const [material, parts] of batches) {
    const merged = mergeGeometries(parts); add(root, merged, material);
    for (const geo of parts) geo.dispose();
  }
  const gear = new THREE.Group(); root.add(gear);
  const wheels = [];
  const rubber = new THREE.MeshStandardMaterial({ color: '#15191d', roughness: .9, flatShading: true });
  for (const [x, z] of SHIP_AIRFRAME.gear) {
    add(gear, new THREE.BoxGeometry(.18, SHIP_GEAR_H - .85, .22), trim, x, -(SHIP_GEAR_H + .05) / 2, z);
    const holder = new THREE.Group(); holder.position.set(x, -SHIP_GEAR_H + .4, z); gear.add(holder);
    const spin = new THREE.Group(); holder.add(spin);
    add(spin, new THREE.CylinderGeometry(.4, .4, .36, 10).rotateZ(Math.PI / 2), rubber);
    add(spin, new THREE.CylinderGeometry(.22, .22, .38, 8).rotateZ(Math.PI / 2), metal);
    wheels.push({ holder, spin, r: .4, front: wheels.length === 0 });
  }
  let wrecked = false;
  const wreck = on => {
    if (on === wrecked) return; wrecked = on;
    metal.color.set(on ? '#24292d' : '#d6e1e6'); canopy.visible = !on;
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
  root.userData = { cores, glow, gear, wheels, canopy, wreck, syncMesh, blob: [9, 25] };
  addCockpit(root, { style: 'stealth', eye: SHIP_AIRFRAME.eye, width: .55, depth: .8, blockers: [body] });
  return root;
}
