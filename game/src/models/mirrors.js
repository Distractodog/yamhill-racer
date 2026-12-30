// Working mirrors for first-person views: ONE small wide picture to the rear, shared by the inside and the side mirrors
// (each shows its own part of it), drawn RATE times a second, only on High and Ultra and only from the driver's seat.
// Reduced on purpose: no shadow pass, short sight that ends in the fog, no far landscape, not your own car.
import * as THREE from 'three';

export const MIRROR_W = 640, MIRROR_H = 152, RATE = 12, SIGHT = 230, WIDE = 66;          // px, px, 1/s, m, degrees across
const _sky = new THREE.Color(), HALF = Math.tan(THREE.MathUtils.degToRad(WIDE / 2)), HIGH = HALF * MIRROR_H / MIRROR_W;
// the surface: that picture (already in screen colours), or `plain` where mirrors are off
const uniforms = { map: { value: null }, on: { value: 0 }, plain: { value: new THREE.Color('#8b9aa5') } };
let shared = null;
export function mirrorMaterial() {
  return shared ||= new THREE.ShaderMaterial({ uniforms, name: 'mirror',
    vertexShader: 'varying vec2 vAt; void main() { vAt = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: 'uniform sampler2D map; uniform float on; uniform vec3 plain; varying vec2 vAt; void main() { gl_FragColor = vec4(mix(plain * (.8 + .35 * vAt.y), texture2D(map, vAt).rgb, on), 1.); }' });
}
// Every mirror glass of a view in one mesh. list: [{ ring: the glass's outline, points in order round it; at, half: the middle
// and half width of what it shows, in degrees from straight behind (+ = the car's right) }]; eye: the driver's.
// What you see across the glass is laid out by the angle from your eye, the same scale both ways, left and right as in a
// mirror; half is made less where the glass is too tall for the picture. mesh.userData.parts: each one's first corner.
export function mirrorGlass(list, eye) {
  const p = [], uv = [], parts = [], V = a => new THREE.Vector3(...a), E = V(eye), rad = THREE.MathUtils.DEG2RAD;
  for (const { ring, at, half } of list) {
    const P = ring.map(V), mid = P.reduce((m, q) => m.add(q), V([0, 0, 0])).divideScalar(P.length), f = mid.clone().sub(E).normalize(), r = f.clone().cross(V([0, 1, 0])).normalize(), u = r.clone().cross(f), d = new THREE.Vector3();
    const seen = q => { d.subVectors(q, E); const l = d.dot(f); return [d.dot(r) / l, d.dot(u) / l]; }, all = P.map(seen), k = Math.min(half * rad / Math.max(...all.map(q => Math.abs(q[0]))), HIGH * .96 * Math.cos((Math.abs(at) + half) * rad) / Math.max(...all.map(q => Math.abs(q[1]))));
    const put = (q, [a, b]) => { const t = at * rad + a * k; p.push(q.x, q.y, q.z); uv.push(.5 - Math.tan(t) / HALF / 2, .5 + b * k / Math.cos(t) / HIGH / 2); };     // the rear view, left and right swapped
    let area = 0; all.forEach(([a, b], i) => { const [c, e] = all[(i + 1) % all.length]; area += a * e - b * c; }); parts.push(p.length / 3);
    P.forEach((q, i) => { const j = (i + 1) % P.length, [m, n] = area > 0 ? [i, j] : [j, i]; put(mid, [0, 0]); put(P[m], all[m]); put(P[n], all[n]); });
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
  const m = new THREE.Mesh(g, mirrorMaterial()); m.name = 'mirror-glass'; m.userData.parts = parts; return m;
}

// clouds: the closed cloud layer (cloudcover.js). The mirrors see it only low over the land, where it is all haze: that
// colour stands in for it, so the picture costs no more than under a clear sky.
export function createMirrors({ renderer, scene, clouds = null }) {
  let target = null, wait = 0, model = null, seat = null;
  const camera = new THREE.PerspectiveCamera(2 * THREE.MathUtils.radToDeg(Math.atan(HIGH)), MIRROR_W / MIRROR_H, .5, SIGHT);
  camera.zoom = .02;                                                     // never put in the projection: THREE.LOD divides distances by it, so roads use their light far mesh here
  const turn = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -.035);      // a little down, at the road
  const api = {
    enabled: true, draws: 0, triangles: 0, pictures: 0, get target() { return target; }, camera,
    // interior: the view the driver sits in, if it has mirrors (interior.mirrorAt), else null
    frame(dt, mesh, interior, level) {
      const wanted = !!interior?.mirrorAt, on = wanted && api.enabled && (level === 'high' || level === 'ultra');
      if (!wanted) { model = null; return; }
      uniforms.on.value = on ? 1 : 0;
      if (!on) { if (scene.fog) uniforms.plain.value.copy(scene.fog.color).convertLinearToSRGB(); if (target) { target.dispose(); target = uniforms.map.value = null; } wait = 0; return; }
      wait -= dt; if (wait > 0 && model === mesh) return;
      wait = Math.max(0, wait + 1 / RATE); model = mesh; seat = interior; api.draw();
    },
    draw() {
      if (!model) return;
      if (!target) {
        target = new THREE.WebGLRenderTarget(MIRROR_W, MIRROR_H, { generateMipmaps: false }); target.texture.colorSpace = THREE.SRGBColorSpace;
        target.isXRRenderTarget = true;                                  // drawn with the screen's own shaders and colours, so nothing is compiled again
        uniforms.map.value = target.texture;
      }
      const mount = seat.mount; mount.updateWorldMatrix(true, false);
      camera.position.copy(seat.mirrorAt).applyMatrix4(mount.matrixWorld); camera.quaternion.setFromRotationMatrix(mount.matrixWorld).multiply(turn);
      camera.updateMatrixWorld();                                        // a camera looks along its -z: with the car's own turn that is backward
      const fog = scene.fog, far = fog?.far, near = fog?.near, was = renderer.getRenderTarget(), shadow = renderer.shadowMap.autoUpdate, auto = scene.matrixWorldAutoUpdate, shown = model.visible, under = clouds?.under, lid = !!under?.visible;
      try {
        if (fog) { fog.far = Math.min(far, SIGHT * .96); fog.near = Math.min(near, SIGHT * .3); }
        renderer.shadowMap.autoUpdate = false; scene.matrixWorldAutoUpdate = false; model.visible = false;
        if (lid) { under.visible = false; if (fog && scene.background?.isColor) { _sky.copy(scene.background); scene.background.lerp(fog.color, clouds.cover); } }
        renderer.setRenderTarget(target); renderer.render(scene, camera);
        api.draws = renderer.info.render.calls; api.triangles = renderer.info.render.triangles; api.pictures++;
      } finally {
        renderer.setRenderTarget(was); if (fog) { fog.far = far; fog.near = near; }
        renderer.shadowMap.autoUpdate = shadow; scene.matrixWorldAutoUpdate = auto; model.visible = shown;
        if (lid) { under.visible = true; if (fog && scene.background?.isColor) scene.background.copy(_sky); }
      }
    },
  };
  return api;
}
