// The showroom: the player's vehicle, live, on a real road of the map (a panorama taken in the game, assets/ui/road.webp).
// It stands behind the start screen and the Garage and is drawn with the game's own renderer, so there is no second WebGL
// context; main.js draws either this or the world, never both. Nothing here runs while driving.
import * as THREE from 'three';
import { handheld } from './device.js';
import { onModel, modelReady } from './models/vehiclelook.js';
import { CARS } from './models/picturecar.js';

const ROAD = -1.493;                        // the way the lane runs there (the game's yaw)
const SUN = new THREE.Vector3(-.69, .51, .4).normalize();       // late afternoon
const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');

// Where the camera stands. turn: degrees round the vehicle from its nose (+ = its left side) · up: metres per metre of
// distance · near: distance in vehicle lengths · x, y: where the vehicle sits in the window (-1..1, right and up)
export const VIEWS = {
  home: { turn: -43, up: .092, near: .99, x: .13, y: .16 },
  garage: { turn: 43, up: .135, near: 1.08, x: .19, y: .21 },
  paint: { turn: 52, up: .22, near: 1.3, x: -.2, y: .02 },
};

export function createFrontStage({ renderer, cosmetics, film = 0, base = './assets/' }) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color('#12151a');
  const camera = new THREE.PerspectiveCamera(30, 1, .1, 400);
  const map = { value: null }, origin = { value: new THREE.Vector3() };
  // every ray goes to the flat road or to a far sphere round the point the picture was taken from
  const dome = new THREE.Mesh(new THREE.SphereGeometry(300, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, toneMapped: false, uniforms: { map, origin },
    vertexShader: 'varying vec3 at; void main() { vec4 w = modelMatrix * vec4(position, 1.0); at = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }',
    fragmentShader: `varying vec3 at; uniform sampler2D map; uniform vec3 origin;
void main() {
  vec3 d = normalize(at - cameraPosition), from = cameraPosition - origin;
  // The houses are across the street. Intersect the ground only up to that distance
  // so their walls stay upright as the camera rises and moves around the car.
  float r = origin.y > 5.0 ? 300.0 : 21.0;
  float b = dot(from, d), t = -b + sqrt(max(0.0, b * b - dot(from, from) + r * r));
  if (d.y < 0.0) t = min(t, -cameraPosition.y / d.y);
  vec3 p = normalize(from + d * t);
  vec2 uv = vec2(atan(p.z, p.x) * 0.15915494 + 0.5, asin(clamp(p.y, -1.0, 1.0)) * 0.31830989 + 0.5);
  gl_FragColor = vec4(textureLod(map, uv, 0.0).rgb, 1.0);
  #include <colorspace_fragment>
}` }));
  dome.frustumCulled = false; dome.renderOrder = -10; dome.visible = false; scene.add(dome);
  const k = film ? 2.3 : 1, sun = new THREE.DirectionalLight('#ffe2ae', 3.1 * k), sky = new THREE.HemisphereLight('#d7edff', '#867975', film ? 1.75 : 1.6);
  sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024); sun.shadow.bias = -.0004; sun.shadow.normalBias = .03; sun.shadow.radius = 3;
  const back = new THREE.DirectionalLight('#daecff', 1.4 * k); back.position.set(5, 3, -4);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShadowMaterial({ color: '#081527', opacity: .69 }));
  floor.receiveShadow = true;
  // the soft shade right under it
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, toneMapped: false,
    vertexShader: 'varying vec2 at; void main() { at = position.xz * 2.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying vec2 at; void main() { vec2 q = max(abs(at) - 0.42, 0.0) / 0.58; gl_FragColor = vec4(0.05, 0.035, 0.03, 0.8 * pow(max(0.0, 1.0 - dot(q, q)), 1.7)); }' }));
  shade.position.y = .012; floor.position.y = .01;
  const turntable = new THREE.Group(); turntable.rotation.y = ROAD;
  turntable.add(shade); scene.add(sun, sun.target, sky, back, floor, turntable);

  let model = null, shownKind = '', shownType = '', stale = true, room = '', length = 4.6, height = 1.2, wide = 2, time = 0, since = 0;
  let view = { ...VIEWS.home }, want = view, drag = null, spin = 0, lift = 0, zoom = 1, on = false;
  const box = new THREE.Box3(), part = new THREE.Box3(), v = new THREE.Vector3(), size = new THREE.Vector2();

  // Only fetch the apron once an aircraft is shown. Keep the road for paint reflections in both views.
  const pictures = new Map(), requests = new Map();
  function load(name = 'road') {
    if (!requests.has(name)) requests.set(name, new THREE.TextureLoader().loadAsync(`${base}ui/${name}${handheld ? '-small' : ''}.webp`).then(t => {
      t.colorSpace = THREE.SRGBColorSpace; t.mapping = THREE.EquirectangularReflectionMapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping;
      pictures.set(name, t);
      if (name === 'road') {
        const maker = new THREE.PMREMGenerator(renderer);
        scene.environment = maker.fromEquirectangular(t).texture; scene.environmentIntensity = film ? 1.55 : 1;
        maker.dispose();
      }
      backdrop();
    }).catch(error => console.warn('Showroom panorama unavailable', error)));
    return requests.get(name);
  }
  function backdrop() {
    const air = shownKind === 'jet';
    map.value = pictures.get(air ? 'apron' : 'road');
    dome.visible = !!map.value;
    // Offset the projection centre by half a lane. The apron was captured from higher up.
    origin.value.set(0, air ? 10 : 1.5, air ? 0 : 1.8);
    turntable.rotation.y = air ? 2.322 - Math.PI : ROAD;
  }
  // the vehicle as the player painted it; its size is measured from what is drawn (hidden wreck pieces do not count)
  function measure() {
    if (!model) return;
    model.position.set(0, 0, 0); turntable.updateMatrixWorld(true); const inverse = new THREE.Matrix4().copy(turntable.matrixWorld).invert(); box.makeEmpty();
    model.traverseVisible(o => { if (!o.isMesh || !o.geometry) return; if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); box.union(part.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld).applyMatrix4(inverse)); });
    if (box.isEmpty()) return;
    box.getSize(v); wide = v.x; height = v.y; length = Math.max(v.z, v.x * .8, v.y * 1.6);
    model.position.set(-(box.min.x + box.max.x) / 2, -box.min.y, -(box.min.z + box.max.z) / 2);
    const air = shownKind === 'jet';
    shade.scale.set(wide * (air ? .54 : 1.32), 1, v.z * (air ? .89 : 1.2));
    const r = Math.max(v.x, v.z) * .75; sun.position.copy(SUN).multiplyScalar(r * 4); floor.scale.setScalar(r * 9);
    Object.assign(sun.shadow.camera, { left: -r, right: r, top: r, bottom: -r, near: r, far: r * 8 }); sun.shadow.camera.updateProjectionMatrix();
  }
  function show(kind, type) {
    let next; try { next = cosmetics.createPreview(kind, type); } catch (error) { console.warn('Showroom', error); return; }
    if (next !== model) { if (model) turntable.remove(model); model = next; turntable.add(model); spin = lift = 0; zoom = 1; since = performance.now(); }
    shownKind = kind; shownType = type; stale = false;
    if (kind === 'jet') load('apron');
    backdrop();
    measure();
  }
  function aim(name, over = {}) { want = { ...(VIEWS[name] || VIEWS.home), ...over }; spin = lift = 0; zoom = 1; }
  function place(dt) {
    const ease = calm?.matches || dt === 0 ? 1 : 1 - Math.exp(-dt * 7);
    for (const key of ['turn', 'up', 'near', 'x', 'y']) view[key] += (want[key] - view[key]) * ease;
    time += dt; const sway = calm?.matches || drag ? 0 : Math.sin(time * .22) * 5;
    const a = turntable.rotation.y + (view.turn + sway) * Math.PI / 180 + spin, tall = camera.aspect < 1.5 ? 1.5 / camera.aspect : 1, d = length * view.near * (shownKind === 'jet' ? .65 : 1) * zoom * tall / Math.tan(camera.fov * Math.PI / 360) * .5 + wide * .4;
    camera.position.set(Math.sin(a) * d, Math.max(.35, height * .5 + d * Math.max(.02, view.up + lift)), Math.cos(a) * d);
    dome.position.copy(camera.position);
    camera.lookAt(0, height * .46, 0); camera.near = d / 60; camera.far = 420; camera.updateMatrixWorld();
    // shift the picture, not the camera: the vehicle keeps its shape wherever it stands in the window
    const w = size.x, h = size.y; camera.setViewOffset(w, h, -view.x * w * .5, view.y * h * .5, w, h);
  }
  // A car whose own shape is still on its way is not shown as a rough block, and the materials of a new vehicle are made
  // ready beside the game (a second each on some computers): it appears when it can be drawn at once.
  const prepared = new Set(); let preparing = '';
  function prepare(key) {
    preparing = key; const tone = renderer.toneMapping; if (film) renderer.toneMapping = THREE.CustomToneMapping;
    try { return renderer.compileAsync(model, camera, scene).catch(() => {}).then(() => { prepared.add(key); preparing = ''; }); } finally { renderer.toneMapping = tone; }
  }
  function here() {
    if (!model) return false;
    const key = `${shownKind}/${shownType}`; if (prepared.has(key) || performance.now() - since > 15000) return true;
    if (!preparing && (shownKind !== 'car' || !CARS[shownType] || modelReady('car', shownType))) prepare(key);
    return false;
  }
  const api = {
    scene, camera, load,
    get ready() { return dome.visible; }, get active() { return on; }, get kind() { return shownKind; }, get type() { return shownType; }, get model() { return model; },
    // where: a VIEWS name, or '' while driving · the vehicle to show. Called every frame; it only works when something changed
    look(where, kind, type) {
      on = !!where; if (!on) { room = ''; drag = null; return; }
      if (!requests.size) load();
      if (stale || kind !== shownKind || type !== shownType) show(kind, type);
      if (where !== room) { room = where; aim(where); }
    },
    // an element a finger or the mouse turns the vehicle on
    handle(el) {
      el.addEventListener('pointerdown', e => { if (e.button > 0 || !on) return; drag = { id: e.pointerId, x: e.clientX, y: e.clientY }; el.setPointerCapture?.(e.pointerId); });
      el.addEventListener('pointermove', e => { if (drag?.id !== e.pointerId) return; spin -= (e.clientX - drag.x) * .008; lift = Math.min(.7, Math.max(-.2, lift + (e.clientY - drag.y) * .003)); drag.x = e.clientX; drag.y = e.clientY; });
      for (const type of ['pointerup', 'pointercancel']) el.addEventListener(type, () => { drag = null; });
      el.addEventListener('wheel', e => { e.preventDefault(); zoom = Math.min(1.5, Math.max(.62, zoom * Math.exp(e.deltaY * .0008))); }, { passive: false });
    },
    draw(dt) {
      renderer.getSize(size); const aspect = size.x / size.y; if (camera.aspect !== aspect) camera.aspect = aspect;
      place(dt); turntable.visible = here();
      const tone = renderer.toneMapping, exposure = renderer.toneMappingExposure;
      if (film) { renderer.toneMapping = THREE.CustomToneMapping; renderer.toneMappingExposure = film; }
      try { renderer.setRenderTarget(null); renderer.render(scene, camera); } finally { renderer.toneMapping = tone; renderer.toneMappingExposure = exposure; }
    },
  };
  cosmetics.subscribe?.(() => { stale = true; }); onModel(() => { stale = true; });      // a new paint, or a finer shape arrived
  return api;
}
