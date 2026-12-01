// Local +z is the nose. All geometry is local, in metres; no textures or lights.
import * as THREE from 'three';

// Keep the long tail clear when the wheels leave a downhill road crest.
export const SHIP_GEAR_H = 2.4;
export const SHIP_AIRFRAME = {
  gear: [[0, 6], [2.5, -2], [-2.5, -2]], gearH: SHIP_GEAR_H, wb: 8, poseK: 2 / 8,
  body: [[0, 0, 13], [0, -.7, -11], [-9, 0, -8.5], [9, 0, -8.5], [0, -.9, 0]],
  half: { x: 9, front: 13, back: -12 }, rotMax: .22, scrapeZ: -6,
  treeR: 1.8, treeZ: [-9, -6, -3, 0, 3, 6, 9, 12], wing: 9, buildingR: 3,
  authV: 90, maxStepDistance: 2, chaseDistance: 1.7, chaseHeight: 1.8, eye: [1.5, 5],
};

export function buildSpaceshipModel() {
  const root = new THREE.Group(); root.name = 'jet-ship';
  const metal = new THREE.MeshStandardMaterial({ color: '#c8ccd3', metalness: .5, roughness: .3, flatShading: true });
  const trim = new THREE.MeshStandardMaterial({ color: '#364853', metalness: .5, roughness: .3, flatShading: true });
  const glass = new THREE.MeshStandardMaterial({ color: '#071e2b', metalness: .65, roughness: .15, flatShading: true });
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
    const vertices = [], tri = (a, b, c) => vertices.push(...a, ...b, ...c);
    for (let i = 1; i < rings.length; i++) for (let j = 0; j < 6; j++) {
      const a = rings[i - 1][j], b = rings[i - 1][(j + 1) % 6], c = rings[i][(j + 1) % 6], d = rings[i][j];
      tri(a, c, b); tri(a, d, c);
    }
    for (let i = 1; i < 5; i++) { tri(rings[0][0], rings[0][i], rings[0][i + 1]); tri(rings.at(-1)[0], rings.at(-1)[i + 1], rings.at(-1)[i]); }
    const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3)); geo.computeVertexNormals();
    return add(root, geo, material);
  };
  hull([[13, .015, -.01, .01], [8, 1, -.45, .55], [2, 2.3, -.9, 1], [-5, 2.7, -1, .8], [-11, 1.8, -.65, .5]], metal);
  const canopy = hull([[7.8, .12, 0, .1], [5, .85, 0, .85], [1.6, .9, 0, .8], [.5, .15, 0, .05]], glass);
  canopy.position.y = .7;
  for (const side of [-1, 1]) {
    const shape = new THREE.Shape([[.7, 8], [2.5, 1], [9, -8.5], [7.2, -10], [1.2, -8]].map(([x, z]) => new THREE.Vector2(side * x, z)));
    const wing = new THREE.ExtrudeGeometry(shape, { depth: .32, bevelEnabled: false, curveSegments: 1 });
    wing.rotateX(Math.PI / 2).translate(0, .16, 0); add(root, wing, metal);
    const fin = add(root, new THREE.ConeGeometry(1.7, 3.6, 3), trim, side * 4, 1.25, -7.5);
    fin.scale.set(.15, 1, 1.3); fin.rotation.z = -side * .35;
  }
  const cores = [];
  for (const x of [-2.4, 0, 2.4]) {
    add(root, new THREE.CylinderGeometry(.85, .65, 2.5, 8).rotateX(Math.PI / 2), trim, x, -.1, -10.5);
    const core = add(root, new THREE.CylinderGeometry(.52, .52, .12, 8).rotateX(Math.PI / 2), glow, x, -.1, -11.79);
    core.castShadow = false; cores.push(core);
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
    metal.color.set(on ? '#24292d' : '#c8ccd3'); canopy.visible = !on;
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
  return root;
}
