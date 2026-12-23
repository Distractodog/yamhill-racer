// Every mesh that takes shadows needs a normal in its vertex shader (sun.shadow.normalBias): without one the lookup is
// NaN and no shadow falls on it. Packed roads and junctions carry none, so the road material must supply it; the open
// ground carries edgeNormal, which its material must use, at every level and on simple far tiles; track builder pieces
// use another material, so they must carry their own.
//   node tools/road_shadow_test.mjs [tx_tz …]
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { W, loadTile } from './lib/disktile.mjs';
import { simpleChunks, tileMeshes } from '../game/src/tilemeshes.js';
import { buildBridgeSteps } from '../game/src/bridges.js';
import { PIECES } from '../game/src/builder/pieces.js';

// the road material's vertex shader as three.js would compile it (the grain picture needs a canvas: a stand-in)
globalThis.document = { createElement: () => ({ getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) }) };
const { groundMaterial } = await import('../game/src/world.js');
const lambert = THREE.ShaderLib.lambert;
const include = s => s.replace(/^[ \t]*#include +<([\w./]+)>/gm, (_, name) => include(THREE.ShaderChunk[name]));
const vertexShader = material => {
  const sh = { uniforms: {}, vertexShader: lambert.vertexShader, fragmentShader: lambert.fragmentShader };
  material.onBeforeCompile(sh);
  const full = include(sh.vertexShader);
  assert.match(full, /shadowWorldNormal/, 'three.js still offsets the shadow lookup along the normal');
  return full;
};
const material = groundMaterial(null), full = vertexShader(material);
const suppliesNormal = /vec3 objectNormal = vec3\( *0\.0, *1\.0, *0\.0 *\);/.test(full) && !/objectNormal = vec3\( *normal *\)/.test(full);

// the ground's last word on objectNormal, before anything reads it, is its edgeNormal
const ground = vertexShader(groundMaterial(new THREE.Texture(), W.tile, 250)), read = ground.indexOf('transformedNormal = objectNormal');
assert.ok(read > 0 && /attribute vec3 edgeNormal;/.test(ground), 'the ground shader has the expected parts');
assert.equal([...ground.slice(0, read).matchAll(/objectNormal = ([^;]+);/g)].map(m => m[1]).filter(e => !e.includes('skin')).at(-1), 'normalize(edgeNormal)',
  'the ground material takes no usable normal: no sun shadows on grass, fields and dirt');

const V = (a, i) => new THREE.Vector3(a[i], a[i + 1], a[i + 2]);
const flat = (at, i) => { const t = i - i % 9, a = V(at, t); return V(at, t + 3).sub(a).cross(V(at, t + 6).sub(a)).length() < 1e-6; };   // no area: never drawn
const goodNormals = (at, n, what) => {
  assert.ok(n && n.length === at.length, `${what}: no normals`);
  for (let i = 0; i < n.length; i += 3) assert.ok(Math.hypot(n[i], n[i + 1], n[i + 2]) > 0.5 || flat(at, i), `${what}: vertex ${i / 3} has no usable normal`);
};
let roads = 0, bridges = 0, grounds = 0;
const checkGround = (chunks, what) => {
  for (const c of chunks) c.levels.forEach((g, lv) => {
    const at = g.attributes.position[0], n = g.attributes.edgeNormal?.[0]; grounds++;
    assert.ok(n && n.length === at.length, `${what} level ${lv}: no edgeNormal`);
    for (let i = 0; i < n.length; i += 3) if (!(n[i + 1] > 0 && Number.isFinite(n[i] + n[i + 1] + n[i + 2]))) assert.fail(`${what} level ${lv}: vertex ${i / 3} has no usable normal`);
  });
};
const check = (r, what) => {
  const a = r.geometry?.attributes;
  if (a) { roads++; if (a.normal) goodNormals(a.position[0], a.normal[0], what); else assert.ok(suppliesNormal, `${what}: no normals, and the road material supplies none: no shadows on it`); }
  r.children.forEach(c => check(c, what));
};
const drain = steps => { let r; while (!(r = steps.next()).done); return r.value; };
for (const name of process.argv.length > 2 ? process.argv.slice(2) : ['10_-6', '2_1', '0_0']) {
  const td = await loadTile(name);
  const pack = drain(tileMeshes(td, W));
  pack.roads.forEach((r, i) => check(r, `${name} road mesh ${i}`));
  checkGround(pack.chunks, `${name} ground`);
  checkGround(drain(simpleChunks(W, ...name.split('_').map(Number), td.H.buffer)).chunks, `${name} far ground`);
  const b = drain(buildBridgeSteps(td, material));
  for (const m of [b?.near, b?.far]) m?.traverse?.(o => { if (o.isMesh) { bridges++; goodNormals(o.geometry.attributes.position.array, o.geometry.attributes.normal?.array, `${name} bridge`); } });
}
assert.ok(roads > 100 && bridges > 0 && grounds > 100, `too little checked: ${roads} roads, ${bridges} bridges, ${grounds} ground meshes`);
let pieces = 0;
for (const d of PIECES) d.build().traverse(o => { if (o.isMesh) { pieces++; goodNormals(o.geometry.attributes.position.array, o.geometry.attributes.normal?.array, `builder ${d.id}`); } });
console.log(`PASS road and ground shadows: ${roads} road and junction meshes, ${grounds} ground meshes, ${bridges} bridge meshes, ${pieces} builder meshes have a normal for the shadow lookup`);
