// Distant Yamhill. One opaque, indexed landscape, sharing the near terrain's
// lighting and depth test. Only the index and the narrow join strips change.
import * as THREE from 'three';
import { weathered } from './groundlook.js';
import { FAR_LEAFY } from './woodlook.js';
import { REAL } from './look/look.js';
import { BLEND, GLOW, MELT, airClear, hazeTop } from './skyglow.js';

const SIDE = 64, TILE = 2000, EDGE = 16;
let GRID = 32, ROW = GRID + 1;                 // phones: 16, without the finest ring (createHorizon)
// Up to MELT[1] (skyglow.js) the land melts into the sky; then the fog eases back to its normal range by CEILING, where
// main.js stops drawing them and nothing changes on screen.
const CEILING = 14000;
const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));

export function* decodeFar(buffer, world) {
  const view = new DataView(buffer), count = world.W.tiles.length;
  if (buffer.byteLength !== 8 + count * (4 + SIDE * SIDE * 2) ||
      view.getUint32(0) !== 0x46415231 || view.getUint32(4, true) !== count) throw Error('Invalid FAR1 header');
  let offset = 8;
  for (let i = 0; i < count; i++) {
    const tx = view.getInt16(offset, true), tz = view.getInt16(offset + 2, true);
    if (tx !== world.W.tiles[i][0] || tz !== world.W.tiles[i][1]) throw Error('Far tile order mismatch');
    offset += 4;
    const heights = new Int16Array(buffer, offset, SIDE * SIDE);
    for (let j = 0; j < heights.length; j += SIDE)
      for (let k = j + 1; k < j + SIDE; k++) heights[k] += heights[k - 1];
    offset += heights.byteLength;
    yield { tx, tz, heights };
  }
}

// 32, 16 or 8 cells across. All levels share 16 intervals per edge,
// replaced by the full 500 intervals wherever a real tile touches them.
function buildTile(tile, positions, base, normals = null) {
  const { tx, tz, heights } = tile;
  tile.base = base;
  tile.mid = heights[32 * SIDE + 32] / 4;
  tile.corners = new Uint32Array(4);
  tile.x = tx * TILE - 1000;
  tile.z = tz * TILE - 1000;
  for (let i = 0; i <= GRID; i++) for (let j = 0; j <= GRID; j++) {
    const x = Math.round(j * 62.5 / GRID), z = Math.round(i * 62.5 / GRID);
    const k = z * SIDE + x, p = 3 * (base + i * ROW + j);
    positions[p] = tile.x + Math.min(x * 32, TILE);
    positions[p + 2] = tile.z + Math.min(z * 32, TILE);
    // Lower the first interior row near the join, leaving the shared edge intact.
    const rim = Math.min(i, j, GRID - i, GRID - j) === 1;
    const h = rim ? Math.min(heights[k], heights[k-1], heights[k+1], heights[k-SIDE], heights[k+SIDE]) : heights[k];
    positions[p + 1] = h * .25 - 1;
    if (normals) {                               // the detailed look is smooth
      const l = Math.max(0, x - 1), r = Math.min(SIDE - 1, x + 1), u = Math.max(0, z - 1), d = Math.min(SIDE - 1, z + 1);
      slopeTo(normals, p / 3, (heights[z * SIDE + l] - heights[z * SIDE + r]) * .25 / ((r - l) * 32), (heights[u * SIDE + x] - heights[d * SIDE + x]) * .25 / ((d - u) * 32));
    }
  }
}

function slopeTo(normals, i, x, z) { const k = 127 / Math.hypot(x, 1, z); normals[i * 4] = x * k; normals[i * 4 + 1] = k; normals[i * 4 + 2] = z * k; }

const dx = [1, 0, -1, 0], dz = [0, 1, 0, -1];
let start, along, inward;
function setGrid(n) {
  GRID = n; ROW = n + 1;
  start = [0, GRID, ROW * ROW - 1, GRID * ROW]; along = [1, ROW, -1, -ROW]; inward = [ROW, -1, -ROW, 1];
}
setGrid(GRID);

function landscape(tiles, world, positions, texture, leafy, skyColor, melt, haze, glow, normals) {
  const lite = world.W.lite, blocks = [];          // phones: squares of 16 km, drawn only when in view
  const byKey = new Map();
  for (const tile of tiles) {
    tile.key = world.key(tile.tx, tile.tz);
    byKey.set(tile.key, tile);
    delete tile.heights;
  }
  if (lite) {
    const of = t => Math.floor(t.tz / 8) * 4096 + Math.floor(t.tx / 8);
    tiles.sort((a, b) => of(a) - of(b));
    for (const tile of tiles) {
      let b = blocks.at(-1); if (b?.key !== of(tile)) blocks.push(b = { key: of(tile), box: new THREE.Box3(), sphere: new THREE.Sphere(), start: 0, count: 0 });
      tile.block = b; const p = new THREE.Vector3();
      for (let k = tile.base; k < tile.base + ROW * ROW; k++) b.box.expandByPoint(p.fromArray(positions, k * 3));
    }
    for (const b of blocks) b.box.expandByScalar(60).getBoundingSphere(b.sphere);
  }
  function real(tx, tz) {
    const key = world.key(tx, tz);
    return byKey.get(key)?.step === 0 ? world.tiles.get(key) : null;
  }
  const geo = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(positions, 3);
  // The outer grid costs 160 triangles per square (8 cells per side,
  // stitched to 16 edge segments). The two denser rings have fixed radii.
  // Reserve headroom for those and up to 64 full-resolution edge strips.
  const indices = new Uint32Array(Math.max(600000, tiles.length * 480 + (lite ? 250000 : 360000)));
  const index = new THREE.BufferAttribute(indices, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pos);
  const nor = normals && new THREE.BufferAttribute(normals, 4, true); if (nor) geo.setAttribute('farNormal', nor);
  geo.setIndex(index);
  const mat = new THREE.MeshLambertMaterial({ map: texture, flatShading: true });
  const [left, top, right, bottom] = world.extent;
  mat.onBeforeCompile = shader => {
    shader.uniforms.farRect = { value: new THREE.Vector4(left, top, right - left, bottom - top) };
    shader.vertexShader = 'uniform vec4 farRect;\n' + shader.vertexShader.replace('#include <uv_vertex>',
      '#include <uv_vertex>\n vMapUv = (position.xz - farRect.xy) / farRect.zw;');
    shader.uniforms.sky = { value: skyColor }; shader.uniforms.melt = melt; shader.uniforms.haze = { value: haze }; Object.assign(shader.uniforms, glow);
    shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n woodFar(diffuseColor.rgb, 1.0, texture2D(farLeafy, vMapUv).r);').replace('void main() {', 'uniform sampler2D farLeafy;\nvoid main() {'); shader.uniforms.farLeafy = { value: leafy };;
    // after the fog, in screen colours, the same as the backdrop below: hazed land keeps matching it all the way
    shader.fragmentShader = `uniform vec3 sky, haze; uniform float melt;\n${GLOW}\n` + shader.fragmentShader.replace('#include <fog_fragment>',
      'vec3 ray = normalize((vec4(-vViewPosition, 0.0) * viewMatrix).xyz);\n gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(withGlow(haze, ray), 1.0)).rgb, smoothstep(fogNear, fogFar, vFogDepth));\n gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(sky, 1.0)).rgb, melt);');
  };
  const look = weathered(mat, 'far'), mesh = new THREE.Mesh(geo, lite ? [look] : look);
  mesh.name = 'far-terrain';
  mesh.frustumCulled = false;
  const fixed = tiles.length * ROW * ROW;
  let n, vertex;

  // A real corner can touch three different far tiles, even diagonally.
  function cornerVertex(tile, side) {
    const v = tile.base + start[side];
    const x = positions[v * 3], z = positions[v * 3 + 2];
    const tx = (x - 1000) / TILE, tz = (z - 1000) / TILE;
    const near = real(tx, tz) || real(tx+1, tz) || real(tx, tz+1) || real(tx+1, tz+1);
    if (!near) return v;
    pos.setXYZ(vertex, x, near.terrainAt(x, z), z);
    if (normals) normals.copyWithin(vertex * 4, v * 4, v * 4 + 4);
    return vertex++;
  }
  function triangle(a, b, c) {
    indices[n++] = a; indices[n++] = b; indices[n++] = c;
  }
  // Walk the two polylines clockwise, advancing whichever side comes
  // next. Adjacent strips share the corner-to-first-interior diagonal.
  function strip(tile, side, step) {
    const ux = dx[side], uz = dz[side];
    const near = real(tile.tx + uz, tile.tz - ux);
    const corner = tile.base + start[side], stride = along[side];
    const cells = GRID / step, segments = near ? 500 : EDGE;
    let a = tile.corners[side], b = corner + step * (stride + inward[side]);
    for (let i = 0, j = 1; i < segments || j < cells - 1;) {
      if (j < cells - 1 && (j + .5) * segments < (i + .5) * cells) {
        triangle(a, b, b + stride * step);
        b += stride * step; j++;
      } else {
        i++;
        let next;
        if (near && i < segments) {
          next = vertex++;
          const x = positions[corner * 3] + ux * i * 4, z = positions[corner * 3 + 2] + uz * i * 4;
          const h = near.H[((z - near.z0) / 4 + world.W.hm) * near.NN + (x - near.x0) / 4 + world.W.hm];
          pos.setXYZ(next, x, h, z);
          if (normals) { const k = ((z - near.z0) / 4 + world.W.hm) * near.NN + (x - near.x0) / 4 + world.W.hm, H = near.H; slopeTo(normals, next, (H[k - 2] - H[k + 2]) / 16, (H[k - 2 * near.NN] - H[k + 2 * near.NN]) / 16); }
        } else next = i === segments ? tile.corners[(side + 1) % 4] : corner + stride * i * GRID / EDGE;
        triangle(a, b, next); a = next;
      }
    }
  }

  function rebuild() {
    n = 0; vertex = fixed;
    for (let t = 0; t < tiles.length; t++) {
      const tile = tiles[t], step = tile.step;
      if (lite && tile.block !== tiles[t - 1]?.block) tile.block.start = n;
      if (lite) tile.block.count = n - tile.block.start;
      if (!step) continue;
      for (let i = step; i < GRID - step; i += step) for (let j = step; j < GRID - step; j += step) {
        const a = tile.base + i * ROW + j, b = a + ROW * step;
        triangle(a, b, a + step); triangle(a + step, b, b + step);
      }
      for (let s = 0; s < 4; s++) tile.corners[s] = cornerVertex(tile, s);
      for (let s = 0; s < 4; s++) strip(tile, s, step);
      if (lite) tile.block.count = n - tile.block.start;
    }
    geo.setDrawRange(0, n);
    index.clearUpdateRanges(); index.addUpdateRange(0, n); index.needsUpdate = true;
    if (vertex > fixed) {
      pos.clearUpdateRanges(); pos.addUpdateRange(fixed * 3, (vertex - fixed) * 3); pos.needsUpdate = true;
      if (nor) { nor.clearUpdateRanges(); nor.addUpdateRange(fixed * 4, (vertex - fixed) * 4); nor.needsUpdate = true; }
    }
  }
  const hidden = [];
  function restore() {
    for (let i = 0; i < hidden.length; i++) hidden[i].visible = true;
    hidden.length = 0;
  }
  function update(at, low, covered = false) {
    if (covered) {
      for (let i = 0; i < tiles.length; i++) { const group = world.tileGroup(tiles[i].key); if (group?.visible) { group.visible = false; hidden.push(group); } }
      return;
    }
    let dirty = false;
    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i], x = tile.tx * TILE - at.x, z = tile.tz * TILE - at.z;
      const d = x*x + z*z;
      // Streaming also holds look-ahead, race and recently passed tiles.
      // Replace their entire groups atomically, including roads and trees.
      const group = world.tileGroup(tile.key);
      let step = lite ? (d < (low ? 3500 : 5500)**2 ? 1 : 2) : d < 4000**2 ? 1 : !low && d < 9000**2 ? 2 : 4;
      if (group?.visible) {
        const rx = Math.max(0, Math.abs(x) - 1000), rz = Math.max(0, Math.abs(z) - 1000);
        // The near tile may be a single textured terrain level. Keep it
        // directly below the camera at altitude, with the same stitched edges.
        const dy = group.userData?.aerial ? 0 : Math.max(0, at.y - tile.mid);
        const radius = (tile.step === 0 ? 1550 : 1350) * (low ? .7 : 1);
        if (rx*rx + rz*rz + dy*dy < radius*radius) step = 0;
        else { group.visible = false; hidden.push(group); }
      }
      if (tile.step !== step) { tile.step = step; dirty = true; }
    }
    if (dirty) rebuild();
  }
  // Phones: the squares in view that are not wholly behind the haze (there the land has exactly the backdrop's colour).
  const frustum = new THREE.Frustum(), matrix = new THREE.Matrix4(), at = new THREE.Vector3(), groups = [];
  function cull(camera, reach) {
    if (!lite) return;
    camera.updateMatrixWorld();
    frustum.setFromProjectionMatrix(matrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    let used = 0, last = null;
    for (const b of blocks) {
      if (!b.count) continue;
      const seen = frustum.intersectsSphere(b.sphere) && frustum.intersectsBox(b.box) && -at.copy(b.sphere.center).applyMatrix4(camera.matrixWorldInverse).z - b.sphere.radius < reach;
      if (!seen) continue;
      if (last && last.start + last.count === b.start) { last.count += b.count; continue; }
      last = groups[used++] ||= { start: 0, count: 0, materialIndex: 0 }; last.start = b.start; last.count = b.count;
    }
    geo.groups.length = 0; for (let i = 0; i < used; i++) geo.groups.push(groups[i]);
  }
  return { mesh, update, restore, cull };
}

// The sky behind everything: the fog colour at and below the horizon, blending up to the sky colour, so fully hazed
// land has no edge. One screen-filling triangle at the far end of the depth, drawn after everything solid, so only
// where sky is seen. `low` is the height (sine of the angle) where the blend
// starts; up to there fogged hills can stand in front. The colours are the live scene ones, set by atmosphere.js.
const SKY_LAST = 1000;
function backdrop(scene, melt, zenith, glow) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 1, 3, -1, 1, -1, 3, 1], 3));
  const low = { value: 0 };
  const mat = new THREE.ShaderMaterial({ depthWrite: false, fog: false, toneMapped: false,
    uniforms: { sky: { value: scene.background }, haze: { value: scene.fog.color }, zenith, low, melt, ...glow },
    vertexShader: `varying vec3 ray;
void main() {
  ray = vec3(position.x / projectionMatrix[0][0], position.y / projectionMatrix[1][1], -1.0) * mat3(viewMatrix);
  gl_Position = vec4(position, 1.0);
}`,
    // half a colour step of noise either way hides the bands of a soft 8-bit gradient
    fragmentShader: `uniform vec3 sky, haze, zenith; uniform float low, melt; varying vec3 ray;
${GLOW}
void main() {
  vec3 to = normalize(ray);
  gl_FragColor = vec4(withGlow(mix(mix(haze, sky, smoothstep(low, low + ${BLEND}, to.y)), zenith, 0.85 * smoothstep(low + 0.12, 1.0, to.y)), to), 1.0);
  #include <colorspace_fragment>
  gl_FragColor.rgb += (fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0;
  gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(sky, 1.0)).rgb, melt);
}` });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'sky-backdrop'; mesh.frustumCulled = false; mesh.renderOrder = SKY_LAST; mesh.visible = false;
  mesh.raycast = () => {};
  scene.add(mesh);
  return { mesh, low };
}

// The land's highest points on a 500 m grid, each the highest within 1.5 km, blended in between: what clouds must clear.
export function notePeaks(peaks, { tx, tz, heights }) {
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) {
    let h = -Infinity;
    for (let a = i * 16; a < i * 16 + 16; a++) for (let b = j * 16; b < j * 16 + 16; b++) h = Math.max(h, heights[a * SIDE + b]);
    peaks.set((tx * 4 + j - 2) * 65536 + (tz * 4 + i - 2), h / 4);
  }
}
export function highest(peaks) {
  const wide = new Map(), at = (x, z) => {
    const key = x * 65536 + z; let h = wide.get(key);
    if (h === undefined) { h = 0; for (let a = -3; a <= 3; a++) for (let b = -3; b <= 3; b++) h = Math.max(h, peaks.get((x + a) * 65536 + z + b) ?? 0); wide.set(key, h); }
    return h;
  };
  return (x, z) => {
    const u = x / 500 - .5, v = z / 500 - .5, a = Math.floor(u), b = Math.floor(v), f = u - a, g = v - b;
    return (at(a, b) * (1 - f) + at(a + 1, b) * f) * (1 - g) + (at(a, b + 1) * (1 - f) + at(a + 1, b + 1) * f) * g;
  };
}

export async function createHorizon(world, scene) {
  setGrid(world.W.lite ? 16 : 32);
  const [buffer, bitmap, woods] = await Promise.all([
    fetch('./assets/far.bin.gz').then(r => new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()),
    // phones: half as wide, a quarter of its 90 MB
    fetch('./assets/far.webp').then(r => r.blob()).then(b => world.W.lite ? createImageBitmap(b, { resizeWidth: 2048, resizeHeight: 2048, resizeQuality: 'high' }) : createImageBitmap(b)),
    // how leafy the woods are, a byte each 250 m (tools/build_far_woods.mjs); without it all are the same mixture
    fetch('./assets/far-woods.bin.gz').then(r => new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()).catch(() => null),
  ]);
  const [w, h] = [2, 3].map(i => (world.extent[i] - world.extent[i - 2]) / 250); let leafy = FAR_LEAFY;
  if (woods?.byteLength === w * h) { leafy = new THREE.DataTexture(new Uint8Array(woods), w, h, THREE.RedFormat); leafy.magFilter = leafy.minFilter = THREE.LinearFilter; leafy.unpackAlignment = 1; leafy.needsUpdate = true; if (world.farPicture.leafy) world.farPicture.leafy.value = leafy; }
  const texture = new THREE.Texture(bitmap);
  texture.anisotropy = 4; texture.flipY = false; texture.colorSpace = THREE.SRGBColorSpace; texture.needsUpdate = true;
  world.farPicture.map.value = texture; { const [l, t, r, b] = world.extent; world.farPicture.rect.value.set(l, t, r - l, b - t); }
  const tiles = [], peaks = new Map(), positions = new Float32Array(3 * (world.W.tiles.length * ROW * ROW + 500 * 64)), normals = REAL ? new Int8Array(positions.length / 3 * 4) : null;
  let since = performance.now();
  for (const tile of decodeFar(buffer, world)) {
    notePeaks(peaks, tile); buildTile(tile, positions, tiles.length * ROW * ROW, normals); tiles.push(tile);
    if (performance.now() - since > 2) { await nextFrame(); since = performance.now(); }
  }
  const melt = { value: 0 }, zenith = { value: new THREE.Color() };
  const glow = { glowColor: { value: new THREE.Color() }, glowDir: { value: new THREE.Vector3(0, 1, 0) }, glowPower: { value: 0 } };
  const land = landscape(tiles, world, positions, texture, leafy, scene.background, melt, scene.fog.color, glow, normals);
  land.mesh.visible = false;
  scene.add(land.mesh);
  const sky = backdrop(scene, melt, zenith, glow);
  // Keep the angular sizes of the sky sprites, but depth-test them at infinity.
  for (const name of ['sky-sun', 'sky-sun-halo', 'sky-moon', 'night-stars']) {
    const material = scene.getObjectByName(name).material;
    material.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader.replace('#include <project_vertex>',
        '#include <project_vertex>\n gl_Position.z = gl_Position.w;');
    };
    material.needsUpdate = true;
  }
  // Past the far side of the map from its edge (89 km on the 1,740 square map).
  const farPlane = Math.max(80000, (world.W.rim?.r || 0) * 2 + 10000);
  const range = [0, 30000, 15000, 7000][Number(new URLSearchParams(location.search).get('haze'))] || 30000;
  const high = highest(peaks); let guide;
  return Object.assign(render, { high });
  function render(camera, graphics, atmosphere, space) {
    const fog = scene.fog, original = fog.far, now = atmosphere.cycle.out;
    zenith.value.setRGB(...now.look.zenith); glow.glowColor.value.setRGB(...now.look.glow); glow.glowDir.value.fromArray(now.glow);
    const clear = airClear(now.look.near);
    glow.glowPower.value = now.look.shine * now.glowUp * clear;
    const low = graphics.level === 'low';
    const reach = low ? Math.min(5000, range * graphics.settings.view) : range * graphics.settings.view;
    const y = camera.position.y;
    melt.value = THREE.MathUtils.smoothstep(y, MELT[0], MELT[1]);
    fog.far += (reach - original) * clear * (1 - THREE.MathUtils.smoothstep(y, MELT[1], CEILING));
    // Over a closed cloud cover no land is drawn at all.
    const covered = !!atmosphere.sheet?.hides(y);
    land.update(camera.position, low, covered);
    land.mesh.visible = !covered; sky.mesh.visible = true;
    // (the line that shows the way up to space leaves no depth: the sky goes under it)
    guide ||= scene.getObjectByName('space-climb-guide'); sky.mesh.renderOrder = guide?.visible ? -SKY_LAST : SKY_LAST;
    sky.low.value = hazeTop(y, fog.far);
    // Perspective depth = A + B / distance. Shift only A so the far
    // plane reaches past the map diagonal. B (depth spacing at every
    // road, decal and vehicle) stays identical. The implicit near plane
    // moves out by <0.06 mm. Restore before any other view or picking.
    const p = camera.projectionMatrix.elements, old = p[10];
    p[10] = p[14] / farPlane - 1;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    land.cull(camera, fog.far);
    try { space.render(camera); }
    finally {
      p[10] = old; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      land.restore(); land.mesh.visible = sky.mesh.visible = false; fog.far = original;
    }
  }
}
