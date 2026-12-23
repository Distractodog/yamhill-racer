// Moving grass and crops close to the camera: tufts on open grassland, rows of taller stalks in ripe fields, swaying with
// the wind (wind.js). The ground around the camera is a grid of 6 m squares; a square that comes into range is filled
// once from the world's own data and the graphics card does the rest, so standing still costs nothing on the processor.
// Tufts take the colour of the ground picture under them, and only grow where that picture shows bare grass or crop:
// never on roads, trails, paths, water, roofs or forest floor. Hidden at speed and from the air; none on Low.
import * as THREE from 'three';
import { weathered } from './groundlook.js';

export const CELL = 6;
const FILLS = 5;                        // squares filled per frame at most
const FAST = [45, 75], HIGH = [14, 26]; // m/s and m above ground between which the grass sinks away
const ROW = 1.0;                        // m between crop rows
const PATCHES = [[0, 0], [1.1, 0], [-1.1, 0], [0, 1.1], [0, -1.1]];

function hash(x, z, k) { let n = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(k, 1274126177); n = Math.imul(n ^ n >>> 13, 1103515245); return ((n ^ n >>> 16) >>> 0) / 4294967296; }
// what grows on a ground colour (sRGB bytes): 1 grass, 2 crop, 0 nothing (soil, stone, forest floor)
export function growsOn(r, g, b) {
  if (g > r && g > b * 1.35 && g > 118) return 1;
  if (r >= g && g > r * .8 && b < g * .78 && g > 150) return 2;
  return 0;
}

// Fills `out` (8 numbers a tuft: x, y, z, height, colour packed as 0xrrggbb, the ground's slope east and south, turn) for one square; returns how many tufts it holds, or -1
// while the ground there is not loaded.
export function fillSquare(world, cx, cz, tufts, out, offset) {
  out.fill(0, offset, offset + tufts * 8);
  const x0 = cx * CELL, z0 = cz * CELL, tile = world.views.get(world.key(...world.tileIndex(x0 + CELL / 2, z0 + CELL / 2)));
  const picture = tile?.aerial?.map.image, td = tile?.td;
  if (!picture?.data || !world.loadedAt(x0, z0)) return -1;
  let n = 0;
  for (let i = 0; i < tufts; i++) {
    let x = x0 + CELL * hash(cx, cz, i * 3 + 1);
    const z = z0 + CELL * hash(cx, cz, i * 3 + 2);
    const px = Math.floor((x - td.x0) / 2000 * picture.width), pz = Math.floor((z - td.z0) / 2000 * picture.height);
    if (px < 0 || pz < 0 || px >= picture.width || pz >= picture.height) continue;
    const o = (pz * picture.width + px) * 4, d = picture.data;
    if (d[o + 3]) continue;                                                   // road, roof, water or tree painted here
    const kind = growsOn(d[o], d[o + 1], d[o + 2]); if (!kind) continue;
    if (kind === 2) x = Math.round(x / ROW) * ROW + (hash(cx, cz, i * 3) - .5) * .16;
    if (PATCHES.some(([dx, dz]) => world.surfaceAt(x + dx, z + dz) !== 0)) continue;
    const y = world.terrainAt(x, z);
    if (world.waterLevelAt(x, z) > y - .1 || world.heightAt(x, z) > y + .04) continue;   // a ramp or a placed piece
    const size = hash(cx, cz, i * 3 + 500), k = offset + n * 8;
    out[k] = x; out[k + 1] = y - .02; out[k + 2] = z; out[k + 3] = kind === 2 ? .55 + .25 * size : .16 + .24 * size * size;
    out[k + 4] = d[o] * 65536 + d[o + 1] * 256 + d[o + 2]; out[k + 5] = (world.terrainAt(x + 2, z) - world.terrainAt(x - 2, z)) / 4; out[k + 6] = (world.terrainAt(x, z + 2) - world.terrainAt(x, z - 2)) / 4; out[k + 7] = (kind === 2 ? 10 : 0) + size * 6.28;
    n++;
  }
  return n;
}

function tuftGeometry() {
  const p = [];
  // [turn, lean, height, width]: five blades, each one triangle
  for (const [a, lean, h, w] of [[.2, .22, 1, .085], [1.5, .34, .78, .08], [2.7, .16, .92, .085], [3.9, .36, .7, .08], [5.2, .26, .86, .085]]) {
    const c = Math.cos(a), s = Math.sin(a);
    p.push(-s * w + c * .06, 0, c * w + s * .06, s * w + c * .06, 0, -c * w + s * .06, c * lean, h, s * lean);
  }
  return new THREE.Float32BufferAttribute(p, 3);
}

export function createGrass({ scene, world, wind }) {
  const uniforms = { grassEye: { value: new THREE.Vector3() }, grassPress: { value: new THREE.Vector3() }, grassReach: { value: 1 }, grassAmount: { value: 0 }, grassWind: { value: new THREE.Vector2() }, grassTime: { value: 0 } };
  const material = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>
      attribute vec4 tuftAt; attribute vec4 tuftLook; varying vec3 vTuft;
      uniform vec3 grassEye, grassPress; uniform float grassReach, grassAmount, grassTime, snowCover; uniform vec2 grassWind;`)
      .replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3(-tuftLook.y, 1.0, -tuftLook.z));')      // lit like the ground it stands on
      .replace('#include <begin_vertex>', `
      float crop = step(9.0, tuftLook.w), turn = tuftLook.w, away = distance(tuftAt.xz, grassEye.xz);
      float tall = tuftAt.w * grassAmount * (1.0 - smoothstep(grassReach * 0.6, grassReach, away)) * (1.0 - 0.6 * snowCover)
        * smoothstep(grassPress.z, grassPress.z + 0.9, distance(tuftAt.xz, grassPress.xy));      // pressed down under the vehicle
      mat2 spin = mat2(cos(turn), sin(turn), -sin(turn), cos(turn));
      vec2 flat_ = spin * position.xz * mix(tuftAt.w * 1.5 + 0.12, 0.34, crop) * step(0.02, tall);
      float gust = 0.5 + 0.5 * sin(grassTime * 1.9 - dot(tuftAt.xz, grassWind) * 0.035 + sin(dot(tuftAt.xz, vec2(0.11, 0.17))) * 1.5);
      vec2 push = (grassWind * (0.012 + 0.05 * gust) + 0.03 * vec2(sin(grassTime * 2.3 + tuftAt.x * 1.7), cos(grassTime * 2.0 + tuftAt.z * 1.9))) * position.y * position.y * min(1.0, tall * 1.6);
      vec3 transformed = tuftAt.xyz + vec3(flat_.x + push.x, position.y * tall, flat_.y + push.y);
      vTuft = pow(vec3(floor(tuftLook.x / 65536.0), mod(floor(tuftLook.x / 256.0), 256.0), mod(tuftLook.x, 256.0)) / 255.0, vec3(2.2)) * mix(0.84, 1.24, position.y);`);
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vTuft;')
      .replace('#include <map_fragment>', 'diffuseColor.rgb *= vTuft;')
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\nnormal = normalize(vNormal);');
  };
  weathered(material, 'grass');
  let mesh = null, n = 0, tufts = 0, held = null, filled = null, version = -1, amount = 0, missing = 0;
  const windAt = { x: 0, y: 0, z: 0, speed: 0 };
  function clear() { if (!mesh) return; scene.remove(mesh); mesh.geometry.dispose(); mesh = null; held = null; }
  function build(level) {
    clear(); if (!level) { tufts = 0; return; }
    n = Math.ceil(level.radius * 2 / CELL) + 1; tufts = level.tufts;
    const g = new THREE.InstancedBufferGeometry(), data = new THREE.InstancedInterleavedBuffer(new Float32Array(n * n * tufts * 8), 8);
    data.setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', tuftGeometry()); g.setAttribute('tuftAt', new THREE.InterleavedBufferAttribute(data, 4, 0)); g.setAttribute('tuftLook', new THREE.InterleavedBufferAttribute(data, 4, 4));
    g.instanceCount = n * n * tufts;
    mesh = new THREE.Mesh(g, material); mesh.name = 'grass'; mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.raycast = () => {}; mesh.visible = false; scene.add(mesh);
    held = new Float64Array(n * n * 2).fill(NaN); filled = data; uniforms.grassReach.value = level.radius;
  }
  let settings;
  return {
    get mesh() { return mesh; }, get amount() { return amount; }, get missing() { return missing; },
    // eye: the camera; car: the vehicle's position, wide: half its size (m); speed: its speed (m/s); shown: in the valley and playing
    update(dt, time, eye, car, wide, speed, level, shown) {
      if (settings !== level) { settings = level; build(level); }
      if (!mesh) return;
      const above = eye.y - world.terrainAt(eye.x, eye.z);
      const want = !shown || !Number.isFinite(above) ? 0 : (1 - THREE.MathUtils.smoothstep(speed, FAST[0], FAST[1])) * (1 - THREE.MathUtils.smoothstep(above, HIGH[0], HIGH[1]));
      amount = shown ? amount + Math.max(-dt * 2, Math.min(dt * 1.5, want - amount)) : 0;
      uniforms.grassAmount.value = amount; mesh.visible = amount > .01;
      if (!mesh.visible && want <= 0) return;
      if (version !== world.placedPiecesRevision) { version = world.placedPiecesRevision; held.fill(NaN); }
      uniforms.grassPress.value.set(car.x, car.z, eye.y - above > car.y - 4 ? wide : 0); uniforms.grassEye.value.copy(eye); uniforms.grassTime.value = time % 3600;
      wind.sample(eye.x, eye.y + 10, eye.z, windAt); uniforms.grassWind.value.set(windAt.x, windAt.z);
      const ex = Math.floor(eye.x / CELL), ez = Math.floor(eye.z / CELL), half = n >> 1;
      let left = FILLS; missing = 0;
      // nearest squares first: ring by ring outwards
      for (let ring = 0; ring <= half; ring++) for (let i = -ring; i <= ring; i++) for (let j = -ring; j <= ring; j += Math.abs(i) === ring ? 1 : ring * 2 || 1) {
        const cx = ex + i, cz = ez + j, slot = ((cz % n + n) % n) * n + (cx % n + n) % n;
        if (held[slot * 2] === cx && held[slot * 2 + 1] === cz) continue;
        if (left <= 0) { missing++; continue; }
        left--;
        const found = fillSquare(world, cx, cz, tufts, filled.array, slot * tufts * 8);
        filled.addUpdateRange(slot * tufts * 8, tufts * 8); filled.needsUpdate = true;
        if (found >= 0) { held[slot * 2] = cx; held[slot * 2 + 1] = cz; } else held[slot * 2] = NaN;
      }
    },
    dispose: clear,
  };
}
