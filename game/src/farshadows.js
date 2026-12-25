// Shadows of hills, woods and buildings beyond the sharp ones around the vehicle (those reach 60 m). One coarse depth
// picture from the sun over a few hundred metres around the camera, drawn only when the camera has moved on or the sun
// has turned, a few meshes per frame into a spare picture that is swapped in when complete: no long frame, and between
// two pictures nothing moves, so nothing shimmers. The world's materials read it (groundlook.js). Off on Low.
import * as THREE from 'three';
import { NO_SHADE, shadeUniforms } from './groundlook.js';

const DEPTH = 4000;                         // m each way along the light: hills far outside the picture still reach into it
const TURN = Math.cos(.35 * Math.PI / 180); // a new picture once the light has turned this far
const TRIANGLES = 90000, DRAWS = 26;        // most drawn in one frame
const SINK = 1.6;                           // m the ground is lowered as a caster, so it does not shade itself
const FADE = [700, 1000];                   // m above ground where the shade fades out: from there the picture is too small

export function createFarShadows({ renderer, world }) {
  const material = new THREE.MeshBasicMaterial({ colorWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: 2.5, polygonOffsetUnits: 8 });
  const scene = new THREE.Scene(), camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, DEPTH * 2);
  scene.matrixWorldAutoUpdate = false;
  const stands = new WeakMap(), sphere = new THREE.Sphere(), right = new THREE.Vector3(), up = new THREE.Vector3(), back = new THREE.Vector3();
  const light = new THREE.Vector3(), centre = new THREE.Vector3(), bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
  let targets = [], size = 0, radius = 0, front = -1, queue = null, at = 0, wait = 0, strength = 0, tiles = -1;
  const made = { x: Infinity, z: Infinity, light: new THREE.Vector3() }, next = { x: 0, z: 0, light: new THREE.Vector3(), matrix: new THREE.Matrix4() };
  const stats = { pictures: 0, frames: 0, meshes: 0 };

  function release() { for (const t of targets) { t.depthTexture.dispose(); t.dispose(); } targets = []; front = -1; queue = null; shadeUniforms.farShadeMap.value = NO_SHADE; shadeUniforms.farShade.value = strength = 0; }
  function resize(px, r) {
    if (px === size && r === radius) return;
    release(); size = px; radius = r;
    if (!px) return;
    for (let i = 0; i < 2; i++) {
      const depth = new THREE.DepthTexture(px, px, THREE.UnsignedIntType);
      depth.compareFunction = THREE.LessEqualCompare; depth.minFilter = depth.magFilter = THREE.LinearFilter;
      targets.push(new THREE.WebGLRenderTarget(px, px, { format: THREE.RedFormat, depthTexture: depth, generateMipmaps: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }));
    }
    made.x = Infinity;
  }
  // a stand-in that shares the mesh's geometry and instances, so the drawn scene is left alone
  function stand(mesh, sink = 0) {
    let s = stands.get(mesh);
    if (!s) {
      if (!mesh.geometry.boundingSphere) mesh.geometry.computeBoundingSphere();
      const own = mesh.userData.stand?.(material) || { geometry: mesh.geometry, material };      // trees with shapes (treestyles.js)
      s = mesh.isInstancedMesh ? new THREE.InstancedMesh(own.geometry, own.material, 0) : new THREE.Mesh(mesh.geometry, material);
      if (mesh.isInstancedMesh) { s.instanceMatrix = mesh.instanceMatrix; if (mesh.userData.stand) s.instanceColor = mesh.instanceColor; s.count = mesh.count; s.boundingSphere = mesh.boundingSphere; }
      mesh.updateWorldMatrix(true, false); s.matrixAutoUpdate = s.matrixWorldAutoUpdate = false;
      s.matrixWorld.copy(mesh.matrixWorld); s.matrixWorld.elements[13] -= sink; s.frustumCulled = false;
      const g = own.geometry; s.userData.triangles = (g.index ? g.index.count : g.attributes.position.count) / 3 * (mesh.isInstancedMesh ? mesh.count : 1);
      stands.set(mesh, s);
    }
    return s;
  }
  // is the mesh inside the picture (seen along the light)?
  function add(mesh, sink) {
    if (!mesh?.geometry) return;
    const s = stand(mesh, sink); sphere.copy(s.boundingSphere || mesh.geometry.boundingSphere).applyMatrix4(s.matrixWorld);
    const c = sphere.center.sub(centre);
    if (Math.abs(c.dot(right)) < radius + sphere.radius && Math.abs(c.dot(up)) < radius + sphere.radius) queue.push(s);
  }
  function begin(x, z) {
    light.copy(next.light); back.copy(light);
    right.set(0, 1, 0).cross(back).normalize(); up.crossVectors(back, right);
    // whole texels only, so two pictures under the same light agree exactly where they overlap
    const texel = 2 * radius / size, y = world.terrainAt(x, z) || 0;
    centre.set(x, y, z);
    const a = Math.round(centre.dot(right) / texel) * texel, b = Math.round(centre.dot(up) / texel) * texel, c = Math.round(centre.dot(back) / 50) * 50;
    centre.set(0, 0, 0).addScaledVector(right, a).addScaledVector(up, b).addScaledVector(back, c);
    camera.left = camera.bottom = -radius; camera.right = camera.top = radius; camera.updateProjectionMatrix();
    camera.matrixAutoUpdate = camera.matrixWorldAutoUpdate = false;
    camera.matrixWorld.makeBasis(right, up, back).setPosition(centre.x + back.x * DEPTH, centre.y + back.y * DEPTH, centre.z + back.z * DEPTH);
    camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    next.matrix.multiplyMatrices(bias, camera.projectionMatrix).multiply(camera.matrixWorldInverse);
    next.x = x; next.z = z; queue = []; at = 0;
    for (const v of world.views.values()) {
      for (const c of v.chunks) add(c.levels[Math.max(0, c.lv)], SINK);
      if (v.simple) continue;
      for (const l of v.treeLods) add(l.far);
      for (const l of v.buildingLods) add(l.far);
      for (const l of v.campusLods) add(l.far);
      for (const m of v.solids) add(m);
    }
  }
  function draw() {
    const target = targets[1 - Math.max(0, front)], first = at === 0;
    let triangles = 0; scene.children.length = 0;
    while (at < queue.length && scene.children.length < DRAWS && (triangles < TRIANGLES || !scene.children.length)) { const s = queue[at++]; triangles += s.userData.triangles; scene.children.push(s); }
    const was = renderer.getRenderTarget(), auto = renderer.autoClear;
    renderer.setRenderTarget(target); renderer.autoClear = false;
    if (first) renderer.clear(true, true, false);
    renderer.render(scene, camera);
    renderer.setRenderTarget(was); renderer.autoClear = auto; scene.children.length = 0;
    stats.frames++;
    if (at < queue.length) return;
    front = 1 - Math.max(0, front); stats.pictures++; stats.meshes = queue.length; queue = null;
    shadeUniforms.farShadeMap.value = target.depthTexture; shadeUniforms.farShadeMatrix.value.copy(next.matrix);
    made.x = next.x; made.z = next.z; made.light.copy(next.light); wait = .2;
  }
  return {
    stats,
    // shown: the player is in the valley (not in space or on Earth); level: graphics.settings
    update(dt, eye, sunDirection, level, shown) {
      resize(shown ? level.farShadow || 0 : 0, level.farShadowRadius || 0);
      if (!size) return;
      const above = eye.y - world.terrainAt(eye.x, eye.z), want = front < 0 || !Number.isFinite(above) ? 0 : 1 - THREE.MathUtils.smoothstep(above, FADE[0], FADE[1]);
      strength = want < strength ? Math.max(want, strength - dt * 2) : Math.min(want, strength + dt * 1.5);
      shadeUniforms.farShade.value = strength;
      wait -= dt;
      if (queue) { draw(); return; }
      if (wait > 0 || above > FADE[1] || !world.loadedAt(eye.x, eye.z)) return;
      const far = Math.hypot(eye.x - made.x, eye.z - made.z) > radius * .16;
      if (far || made.light.dot(sunDirection) < TURN || tiles !== world.viewsVersion()) {
        tiles = world.viewsVersion(); next.light.copy(sunDirection).normalize(); begin(eye.x, eye.z);
      }
    },
    dispose: release,
  };
}
