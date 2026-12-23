// Distant Yamhill. One opaque, indexed landscape, sharing the near terrain's
// lighting and depth test. Only the index and the narrow join strips change.
import * as THREE from 'three';
import { weathered } from './groundlook.js';

const SIDE = 64, GRID = 32, ROW = GRID + 1, TILE = 2000, EDGE = 16;
const HILLS = 500, BLEND = '0.32';   // m: height of most hills; sine of the angle the sky takes to clear
// Camera heights (m). From MELT[0] up the land and the horizon haze melt into the flat sky colour, all gone at MELT[1];
// then the fog eases back to its normal range by CEILING, where main.js stops drawing them and nothing changes on screen.
const MELT = [10000, 13500];
const CEILING = 14000;
// The sun's glow (at night the moon's) on the sky and on hazed land alike, so the two still meet without an edge:
// a small bright core, a wide soft halo, and a band along the horizon on its side of the sky.
const GLOW = `uniform vec3 glowColor, glowDir; uniform float glowPower;
vec3 withGlow(vec3 c, vec3 ray) {
  float d = max(dot(ray, glowDir), 0.0), side = 0.5 + 0.5 * dot(normalize(ray.xz + 1e-5), normalize(glowDir.xz + 1e-5));
  float band = exp(-7.0 * abs(ray.y)) * side * side * (1.0 - smoothstep(0.1, 0.6, glowDir.y));
  return mix(c, glowColor, min(0.92, glowPower * (0.45 * pow(d, 60.0) + 0.42 * pow(d, 7.0) + 0.62 * band)));
}`;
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
function buildTile(tile, positions, base) {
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
  }
}

const dx = [1, 0, -1, 0], dz = [0, 1, 0, -1];
const start = [0, GRID, ROW * ROW - 1, GRID * ROW];
const along = [1, ROW, -1, -ROW], inward = [ROW, -1, -ROW, 1];

function landscape(tiles, world, positions, texture, skyColor, melt, haze, glow) {
  const byKey = new Map();
  for (const tile of tiles) {
    tile.key = world.key(tile.tx, tile.tz);
    byKey.set(tile.key, tile);
    delete tile.heights;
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
  const indices = new Uint32Array(Math.max(600000, tiles.length * 480 + 360000));
  const index = new THREE.BufferAttribute(indices, 1).setUsage(THREE.DynamicDrawUsage);
  geo.setAttribute('position', pos);
  geo.setIndex(index);
  const mat = new THREE.MeshLambertMaterial({ map: texture, flatShading: true });
  const [left, top, right, bottom] = world.extent;
  mat.onBeforeCompile = shader => {
    shader.uniforms.farRect = { value: new THREE.Vector4(left, top, right - left, bottom - top) };
    shader.vertexShader = 'uniform vec4 farRect;\n' + shader.vertexShader.replace('#include <uv_vertex>',
      '#include <uv_vertex>\n vMapUv = (position.xz - farRect.xy) / farRect.zw;');
    shader.uniforms.sky = { value: skyColor }; shader.uniforms.melt = melt; shader.uniforms.haze = { value: haze }; Object.assign(shader.uniforms, glow);
    // after the fog, in screen colours, the same as the backdrop below: hazed land keeps matching it all the way
    shader.fragmentShader = `uniform vec3 sky, haze; uniform float melt;\n${GLOW}\n` + shader.fragmentShader.replace('#include <fog_fragment>',
      'vec3 ray = normalize((vec4(-vViewPosition, 0.0) * viewMatrix).xyz);\n gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(withGlow(haze, ray), 1.0)).rgb, smoothstep(fogNear, fogFar, vFogDepth));\n gl_FragColor.rgb = mix(gl_FragColor.rgb, linearToOutputTexel(vec4(sky, 1.0)).rgb, melt);');
  };
  const mesh = new THREE.Mesh(geo, weathered(mat, 'far'));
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
        } else next = i === segments ? tile.corners[(side + 1) % 4] : corner + stride * i * GRID / EDGE;
        triangle(a, b, next); a = next;
      }
    }
  }

  function rebuild() {
    n = 0; vertex = fixed;
    for (let t = 0; t < tiles.length; t++) {
      const tile = tiles[t], step = tile.step;
      if (!step) continue;
      for (let i = step; i < GRID - step; i += step) for (let j = step; j < GRID - step; j += step) {
        const a = tile.base + i * ROW + j, b = a + ROW * step;
        triangle(a, b, a + step); triangle(a + step, b, b + step);
      }
      for (let s = 0; s < 4; s++) tile.corners[s] = cornerVertex(tile, s);
      for (let s = 0; s < 4; s++) strip(tile, s, step);
    }
    geo.setDrawRange(0, n);
    index.clearUpdateRanges(); index.addUpdateRange(0, n); index.needsUpdate = true;
    if (vertex > fixed) {
      pos.clearUpdateRanges(); pos.addUpdateRange(fixed * 3, (vertex - fixed) * 3); pos.needsUpdate = true;
    }
  }
  const hidden = [];
  function restore() {
    for (let i = 0; i < hidden.length; i++) hidden[i].visible = true;
    hidden.length = 0;
  }
  function update(at, low) {
    let dirty = false;
    for (let i = 0; i < tiles.length; i++) {
      const tile = tiles[i], x = tile.tx * TILE - at.x, z = tile.tz * TILE - at.z;
      const d = x*x + z*z;
      // Streaming also holds look-ahead, race and recently passed tiles.
      // Replace their entire groups atomically, including roads and trees.
      const group = world.tileGroup(tile.key);
      let step = d < 4000**2 ? 1 : !low && d < 9000**2 ? 2 : 4;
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
  return { mesh, update, restore };
}

// The sky behind everything: the fog colour at and below the horizon, blending up to the sky colour, so fully hazed
// land has no edge. One screen-filling triangle, drawn first. `low` is the height (sine of the angle) where the blend
// starts; up to there fogged hills can stand in front. The colours are the live scene ones, set by atmosphere.js.
function backdrop(scene, melt, zenith, glow) {
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 1, 3, -1, 1, -1, 3, 1], 3));
  const low = { value: 0 };
  const mat = new THREE.ShaderMaterial({ depthTest: false, depthWrite: false, fog: false, toneMapped: false,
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
  mesh.name = 'sky-backdrop'; mesh.frustumCulled = false; mesh.renderOrder = -1000; mesh.visible = false;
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
  const [buffer, bitmap] = await Promise.all([
    fetch('./assets/far.bin.gz').then(r => new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()),
    fetch('./assets/far.webp').then(r => r.blob()).then(b => createImageBitmap(b)),
  ]);
  const texture = new THREE.Texture(bitmap);
  texture.anisotropy = 4; texture.flipY = false; texture.colorSpace = THREE.SRGBColorSpace; texture.needsUpdate = true;
  world.farPicture.map.value = texture; { const [l, t, r, b] = world.extent; world.farPicture.rect.value.set(l, t, r - l, b - t); }
  const tiles = [], peaks = new Map(), positions = new Float32Array(3 * (world.W.tiles.length * ROW * ROW + 500 * 64));
  let since = performance.now();
  for (const tile of decodeFar(buffer, world)) {
    notePeaks(peaks, tile); buildTile(tile, positions, tiles.length * ROW * ROW); tiles.push(tile);
    if (performance.now() - since > 2) { await nextFrame(); since = performance.now(); }
  }
  const melt = { value: 0 }, zenith = { value: new THREE.Color() };
  const glow = { glowColor: { value: new THREE.Color() }, glowDir: { value: new THREE.Vector3(0, 1, 0) }, glowPower: { value: 0 } };
  const land = landscape(tiles, world, positions, texture, scene.background, melt, scene.fog.color, glow);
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
  const range = [0, 30000, 15000, 7000][Number(new URLSearchParams(location.search).get('haze'))] || 30000;
  const high = highest(peaks);
  return Object.assign(render, { high });
  function render(camera, graphics, atmosphere, space) {
    const fog = scene.fog, original = fog.far, now = atmosphere.cycle.out;
    zenith.value.setRGB(...now.look.zenith); glow.glowColor.value.setRGB(...now.look.glow); glow.glowDir.value.fromArray(now.glow);
    const clear = THREE.MathUtils.smoothstep(atmosphere.cycle.out.look.near, 80, 180);
    glow.glowPower.value = now.look.shine * now.glowUp * clear;
    const low = graphics.level === 'low';
    const reach = low ? Math.min(5000, range * graphics.settings.view) : range * graphics.settings.view;
    const y = camera.position.y;
    melt.value = THREE.MathUtils.smoothstep(y, MELT[0], MELT[1]);
    fog.far += (reach - original) * clear * (1 - THREE.MathUtils.smoothstep(y, MELT[1], CEILING));
    land.update(camera.position, low);
    land.mesh.visible = sky.mesh.visible = true;
    // Thick haze hides hills close by, which stand higher in the view
    sky.low.value = THREE.MathUtils.clamp((HILLS - y) / fog.far, .025, .2);
    // Perspective depth = A + B / distance. Shift only A so the far
    // plane reaches past the map diagonal. B (depth spacing at every
    // road, decal and vehicle) stays identical. The implicit near plane
    // moves out by <0.06 mm. Restore before any other view or picking.
    const p = camera.projectionMatrix.elements, old = p[10];
    p[10] = p[14] / 80000 - 1;
    camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    try { space.render(camera); }
    finally {
      p[10] = old; camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
      land.restore(); land.mesh.visible = sky.mesh.visible = false; fog.far = original;
    }
  }
}
