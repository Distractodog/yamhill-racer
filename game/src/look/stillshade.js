// The sharp sun shadows without drawing every house and tree into them in every frame. What stands still (the land's tiles
// and its trees) goes into a picture of its own, made anew when the vehicle has gone STEP metres, when the land has changed
// and every AGE seconds; each frame adds only what moves (vehicles, falling trees, broken parts), after putting the still
// picture back where it stood a frame ago: copying all of it would cost as much as drawing it.
// Between two such pictures the shadows of the land do not move at all, so their edges are calmer than before.
import * as THREE from '../../vendor/three/three.module.js';

const STEP = 3.5, AGE = .4, TURN = Math.cos(.12 * Math.PI / 180), FEW = 3;      // FEW: pictures that last fewer frames than this are not worth a copy

export function stillShade({ renderer, scene, sun }) {
  const pass = renderer.shadowMap, whole = pass.render, gl = renderer.getContext(), state = renderer.state;
  const middle = new THREE.Vector3(), made = new THREE.Vector3(1e9, 0, 0), way = new THREE.Vector3(), madeWay = new THREE.Vector3(), shift = new THREE.Vector3(), keepSun = new THREE.Matrix4(), keepAim = new THREE.Matrix4();
  let cache = null, key = '', at = -1e9, frames = 0, plain = 0, land = null, last = null;
  const stats = { made: 0, copied: 0, whole: 0, share: 0 };
  // where on the picture something that moves was drawn, in pixels: x0, y0, x1, y1
  const spot = [0, 0, 0, 0], ball = new THREE.Sphere(), all = size => { spot[0] = spot[1] = 0; spot[2] = spot[3] = size; }, none = () => { spot[0] = spot[1] = 1e9; spot[2] = spot[3] = -1; };
  let stale = true;                                  // the whole picture has to be put back
  function mark(object, geometry, size) {
    if (!object.frustumCulled) return all(size);
    if (object.boundingSphere !== undefined) { if (!object.boundingSphere) object.computeBoundingSphere(); ball.copy(object.boundingSphere); } else { if (!geometry.boundingSphere) geometry.computeBoundingSphere(); ball.copy(geometry.boundingSphere); }
    ball.applyMatrix4(object.matrixWorld); const view = sun.shadow.camera, r = ball.radius / (view.right - view.left) * size + 4, c = ball.center.applyMatrix4(view.matrixWorldInverse).applyMatrix4(view.projectionMatrix);
    const x = (c.x * .5 + .5) * size, y = (c.y * .5 + .5) * size; if (!(r < size)) return all(size);
    spot[0] = Math.min(spot[0], x - r); spot[1] = Math.min(spot[1], y - r); spot[2] = Math.max(spot[2], x + r); spot[3] = Math.max(spot[3], y + r);
  }
  // the part of the scene a pass sees: three.js only asks for these three
  const some = children => ({ visible: true, layers: scene.layers, children });
  const isLand = o => !!o.userData.landKey, still = o => o.userData.still === true;
  const drop = () => { cache?.dispose(); cache = null; key = ''; stale = true; };
  // the sun as it stood over the picture's middle: the vehicle may have gone on a little since
  function from(middleThen, draw) {
    const a = sun.matrixWorld, b = sun.target.matrixWorld; keepSun.copy(a); keepAim.copy(b); shift.copy(middleThen).sub(middle);
    for (const m of [a, b]) { m.elements[12] += shift.x; m.elements[13] += shift.y; m.elements[14] += shift.z; }
    try { draw(); } finally { a.copy(keepSun); b.copy(keepAim); }
  }
  pass.render = function (lights, world, camera) {
    const shadow = sun.shadow; land = land?.parent === scene ? land : scene.children.find(isLand) || null;
    if (!pass.enabled || (!pass.autoUpdate && !pass.needsUpdate)) return;
    if (!stillShade.on || world !== scene || lights.length !== 1 || lights[0] !== sun || !land || !land.visible) { stale = true; if (cache && !pass.enabled) drop(); return whole.call(pass, lights, world, camera); }
    middle.setFromMatrixPosition(sun.target.matrixWorld); way.setFromMatrixPosition(sun.matrixWorld).sub(middle).normalize();
    const now = performance.now() / 1000, size = shadow.mapSize.x, next = `${land.userData.landKey()}|${size}|${camera.layers.mask}`;
    const old = !cache || cache.width !== size || key !== next || middle.distanceTo(made) > STEP || way.dot(madeWay) < TURN || now - at > AGE;
    frames++;
    if (old) {
      // fast: nearly every frame needs a new one anyway. Then as three.js does it, for a while
      if (cache && now - at < AGE && frames <= FEW) plain = 20; frames = 0; key = next; at = now; made.copy(middle); madeWay.copy(way);
    }
    if (plain > 0) { plain--; stats.whole++; key = ''; stale = true; return whole.call(pass, lights, world, camera); }
    if (!shadow.map || shadow.map.width !== size) { key = ''; stale = true; stats.whole++; return whole.call(pass, lights, world, camera); }
    if (old) {
      if (cache?.width !== size) { cache?.dispose(); cache = new THREE.WebGLRenderTarget(size, size, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter }); }
      const map = shadow.map; shadow.map = cache; stats.made++; stale = true;
      try { from(made, () => whole.call(pass, lights, some(land.children.filter(still)), camera)); } finally { shadow.map = map; }
    }
    const target = renderer.getRenderTarget(), clear = renderer.clear, direct = renderer.renderBufferDirect;
    if (stale || shadow.map !== last) all(size); stale = false; last = shadow.map;
    const [x0, y0, x1, y1] = spot.map((v, i) => Math.max(0, Math.min(size, i < 2 ? Math.floor(v) : Math.ceil(v)))); stats.share = x1 > x0 && y1 > y0 ? (x1 - x0) * (y1 - y0) / size / size : 0;
    if (stats.share) {
      renderer.setRenderTarget(shadow.map);
      state.bindFramebuffer(gl.READ_FRAMEBUFFER, renderer.properties.get(cache).__webglFramebuffer); state.bindFramebuffer(gl.DRAW_FRAMEBUFFER, renderer.properties.get(shadow.map).__webglFramebuffer);
      gl.disable(gl.SCISSOR_TEST); state.setScissorTest(false); gl.blitFramebuffer(x0, y0, x1, y1, x0, y0, x1, y1, gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT, gl.NEAREST);
      state.bindFramebuffer(gl.READ_FRAMEBUFFER, null); renderer.setRenderTarget(target);
    }
    stats.copied++; none();
    const moving = []; for (const o of scene.children) if (o === land) moving.push(some(land.children.filter(c => !still(c)))); else moving.push(o);
    renderer.clear = () => {}; renderer.renderBufferDirect = function (view, world, geometry, material, object, part) { mark(object, geometry, size); return direct.call(this, view, world, geometry, material, object, part); };
    try { from(made, () => whole.call(pass, lights, some(moving), camera)); } finally { renderer.clear = clear; renderer.renderBufferDirect = direct; }
  };
  stillShade.stats = stats; return { stats, drop };
}
stillShade.on = !/[?&]stillshade=0\b/.test(location.search);
