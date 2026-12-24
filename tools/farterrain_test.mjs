import { ASSETS } from './lib/disktile.mjs';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import * as THREE from 'three';
import { createHorizon, decodeFar } from '../game/src/farterrain.js';
import { decodeHeightsV3 } from '../game/src/heightcodec_v3.js';

const read = name => readFileSync(new URL(name, ASSETS));
const W = JSON.parse(read('world.json')), compressed = read('far.bin.gz');
assert.ok(compressed.length + read('far.webp').length <= Math.max(4_000_000, W.tiles.length * 8500));
const data = gunzipSync(compressed);
const bytes = data.buffer.slice(data.byteOffset, data.byteOffset + data.length);
assert.throws(() => [...decodeFar(bytes.slice(0, -2), { W })], /header/);
const corrupt = bytes.slice(0);
new Uint8Array(corrupt)[8] ^= 1;
assert.throws(() => [...decodeFar(corrupt, { W })], /order/);
const tiles = [...decodeFar(bytes, { W })];
assert.equal(tiles.length, W.tiles.length);
for (const [i, { tx, tz, heights }] of tiles.entries()) {
  assert.equal(heights.length, 4096);
  for (const h of heights) assert.ok(h > -100 && h < 6000);
  if (i % 50 && (tx || tz)) continue;
  const raw = gunzipSync(read(`tiles/${tx}_${tz}/height.bin.gz`));
  const real = new Float32Array(decodeHeightsV3(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)));
  for (let z = 0; z < 64; z++) for (let x = 0; x < 64; x++) {
    const k = (Math.min(500, z * 8) + W.hm) * (W.hn + 2 * W.hm) + Math.min(500, x * 8) + W.hm;
    assert.ok(Math.abs(heights[z * 64 + x] / 4 - real[k]) <= .125);
  }
}
console.log('PASS FAR1', tiles.length, 'tiles, real heights, size and corrupt input checks');

// Exercise the actual terrain handoff without a renderer. A single loaded
// centre tile should cut an exact hole and retain every 4 m edge vertex.
const key = (x, z) => x * 1000 + z, group = new THREE.Group();
const raw = gunzipSync(read('tiles/0_0/height.bin.gz'));
const H = new Float32Array(decodeHeightsV3(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)));
const NN = W.hn + W.hm * 2;
const terrainAt = (x, z) => H[((z + 1000) / 4 + W.hm) * NN + (x + 1000) / 4 + W.hm];
const farPicture = { map: { value: null }, rect: { value: new THREE.Vector4() } };
const world = { W, key, farPicture, extent: W.extent, tileGroup: k => k === 0 ? group : undefined,
  tiles: new Map([[0, { x0: -1000, z0: -1000, H, NN, terrainAt }]]) };
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(70, 1, .3, 2200);
scene.fog = new THREE.Fog(0, 250, 1500); scene.background = new THREE.Color(0xa9cbe3);
for (const name of ['sky-sun', 'sky-sun-halo', 'sky-moon', 'night-stars']) {
  const sky = new THREE.Mesh(); sky.name = name; scene.add(sky);
}
globalThis.fetch = async path => new Response(read(path.split('/').pop()));
globalThis.createImageBitmap = async () => ({});
globalThis.requestAnimationFrame = setImmediate;
globalThis.location = { search: '' };
const render = await createHorizon(world, scene);
assert.ok(farPicture.map.value, 'the sharp tiles get the far picture to blend into');
for (const t of tiles) for (let i = 0; i < 64 * 64; i += 37) { // clouds keep above render.high
  const x = t.tx * 2000 - 1000 + (i % 64) * 32, z = t.tz * 2000 - 1000 + (i >> 6) * 32;
  assert.ok(render.high(x, z) >= t.heights[i] / 4 - .01, `land at ${x},${z} reaches above the noted peak`);
}
const sky = scene.getObjectByName('sky-backdrop');
assert.ok(!sky.visible && sky.material.uniforms.sky.value === scene.background && sky.material.uniforms.haze.value === scene.fog.color);
const mesh = scene.getObjectByName('far-terrain'), geo = mesh.geometry;
const original = camera.projectionMatrix.clone();
for (const [y, aerial] of [[300, false], [2200, false], [2200, true], [3000, true], [300, false]]) {
  group.userData.aerial = aerial;
  camera.position.set(0, y, 0);
  render(camera, { settings: { view: 1 } }, { cycle: { out: { look: { near: 250, zenith: [0, 0, 1], glow: [1, 1, 1], shine: 1 }, glow: [0, 1, 0], glowUp: 1 } } }, { render() {
    assert.equal(scene.fog.far, 30000);
    assert.equal(camera.projectionMatrix.elements[14], original.elements[14]);
    assert.equal(group.visible, y === 300 || aerial);
    assert.ok(sky.visible && mesh.visible && geo.drawRange.count <= geo.index.count);
    const p = geo.attributes.position.array, ix = geo.index.array, edge = new Set();
    let area = 0;
    for (let i = 0; i < geo.drawRange.count; i += 3) {
      const a = 3 * ix[i], b = 3 * ix[i + 1], c = 3 * ix[i + 2];
      const twice = (p[b+2]-p[a+2])*(p[c]-p[a]) - (p[b]-p[a])*(p[c+2]-p[a+2]);
      assert.ok(twice > 0);
      area += twice / 2;
      if (group.visible) for (const v of [a, b, c]) {
        const x = p[v], z = p[v+2];
        if (Math.max(Math.abs(x), Math.abs(z)) !== 1000) continue;
        assert.equal(p[v+1], terrainAt(x, z));
        edge.add(x * 10000 + z);
      }
    }
    assert.equal(area, (tiles.length - Number(group.visible)) * W.tile ** 2);
    if (group.visible) assert.equal(edge.size, 2000);
  } });
  assert.ok(group.visible && !mesh.visible && !sky.visible && camera.projectionMatrix.equals(original));
  assert.equal(scene.fog.far, 1500);
}
console.log('PASS full coverage, winding, exact seams, budget, depth spacing and restoration');

// Climbing: unchanged to 10 km, all sky colour by 13.5 km, normal fog again by 14 km where main.js stops drawing it; no steps.
const { melt } = sky.material.uniforms;
let was = 0, wasFar = 30000;
for (let y = 9000; y <= 14000; y += 20) {
  camera.position.set(0, y, 0);
  render(camera, { settings: { view: 1 } }, { cycle: { out: { look: { near: 250, zenith: [0, 0, 1], glow: [1, 1, 1], shine: 1 }, glow: [0, 1, 0], glowUp: 1 } } }, { render() {
    const m = melt.value, far = scene.fog.far;
    assert.ok(m >= was && m - was < .01 && far <= wasFar, `smooth at ${y} m`);
    if (y <= 10000) assert.equal(m, 0);
    if (y >= 13500) assert.equal(m, 1); else assert.equal(far, 30000);
    if (y === 14000) assert.equal(far, 1500);
    was = m; wasFar = far;
  } });
}
camera.position.set(0, 300, 0);
console.log('PASS smooth fade to the plain sky between 10 and 14 km');

for (const [option, range] of [[1, 30000], [2, 15000], [3, 7000]]) {
  globalThis.location.search = `?haze=${option}`;
  const horizonScene = new THREE.Scene();
  for (const sky of scene.children.filter(o => o.name.startsWith('sky-') || o.name === 'night-stars')) horizonScene.add(sky.clone());
  horizonScene.fog = new THREE.Fog(0, 250, 1500);
  const renderHorizon = await createHorizon(world, horizonScene);
  renderHorizon(camera, { settings: { view: 1 } }, { cycle: { out: { look: { near: 250, zenith: [0, 0, 1], glow: [1, 1, 1], shine: 1 }, glow: [0, 1, 0], glowUp: 1 } } }, { render() {
    assert.equal(horizonScene.fog.far, range, `haze option ${option}`);
  } });
}
console.log('PASS haze options 1, 2 and 3');
