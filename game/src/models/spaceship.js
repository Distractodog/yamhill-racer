// Local +z is the nose. All geometry is local, in metres; no textures or lights.
import * as THREE from 'three';

export const SHIP_SKID_H = 2.1;
export const SHIP_SKIDS = [[-1.2, 5], [1.2, 5], [-2.5, -6], [2.5, -6]];

export function buildSpaceshipModel() {
  const root = new THREE.Group(); root.name = 'jet-ship';
  const metal = new THREE.MeshStandardMaterial({ color: '#c6d4df', metalness: .9, roughness: .25, flatShading: true });
  const trim = new THREE.MeshStandardMaterial({ color: '#364853', metalness: .9, roughness: .3, flatShading: true });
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
  for (const [x, z] of SHIP_SKIDS) {
    add(gear, new THREE.BoxGeometry(.16, 1.25, .2), trim, x, -1.35, z);
    const skid = add(gear, new THREE.BoxGeometry(.65, .25, 2.8), metal, x, -SHIP_SKID_H + .125, z);
    // Cosmetics and contact shadows use the same holder/spin contract as helicopter skids.
    const spin = new THREE.Group(); skid.add(spin);
    wheels.push({ holder: skid, spin, r: .125, front: wheels.length < 2 });
  }
  let wrecked = false;
  const wreck = on => {
    if (on === wrecked) return; wrecked = on;
    metal.color.set(on ? '#24292d' : '#c6d4df'); canopy.visible = !on;
  };
  function syncMesh(dt) {
    const m = this.mesh, ud = m.userData;
    m.position.copy(this.renderPos); m.quaternion.copy(this.renderQuat);
    const thrust = this.burning ? 0 : Math.max(0, Math.min(1, this.throttle || 0));
    ud.glow.emissiveIntensity = this.burning ? 0 : .4 + 4 * thrust;
    for (const core of ud.cores) core.scale.setScalar(.65 + .35 * thrust);
    const want = this.grounded || this.landedOn || (!this.inSpace && this.agl < 25) ? 1 : 0;
    this.gear += (want - this.gear) * Math.min(1, dt * 5);
    ud.gear.scale.y = Math.max(.01, this.gear); ud.gear.visible = this.gear > .02;
  }
  root.userData = { cores, glow, gear, wheels, canopy, wreck, syncMesh, blob: [9, 25] };
  return root;
}
