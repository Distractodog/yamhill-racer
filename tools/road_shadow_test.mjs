// Every mesh that takes shadows needs a normal in its vertex shader (sun.shadow.normalBias): without one the lookup is
// NaN and no shadow falls on it. Packed roads and junctions carry none, so the road material must supply it; track
// builder pieces use another material, so they must carry their own.
//   node tools/road_shadow_test.mjs [tx_tz …]
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { W, loadTile } from './lib/disktile.mjs';
import { tileMeshes } from '../game/src/tilemeshes.js';
import { buildBridgeSteps } from '../game/src/bridges.js';
import { PIECES } from '../game/src/builder/pieces.js';

// the road material's vertex shader as three.js would compile it (the grain picture needs a canvas: a stand-in)
globalThis.document = { createElement: () => ({ getContext: () => ({ createImageData: (w, h) => ({ data: new Uint8ClampedArray(w * h * 4) }), putImageData() {} }) }) };
const { groundMaterial } = await import('../game/src/world.js');
const lambert = THREE.ShaderLib.lambert;
const sh = { uniforms: {}, vertexShader: lambert.vertexShader, fragmentShader: lambert.fragmentShader };
const material = groundMaterial(null); material.onBeforeCompile(sh);
const include = s => s.replace(/^[ \t]*#include +<([\w./]+)>/gm, (_, name) => include(THREE.ShaderChunk[name]));
const full = include(sh.vertexShader);
assert.match(full, /shadowWorldNormal/, 'three.js still offsets the shadow lookup along the normal');
const suppliesNormal = /vec3 objectNormal = vec3\( *0\.0, *1\.0, *0\.0 *\);/.test(full) && !/objectNormal = vec3\( *normal *\)/.test(full);

const V = (a, i) => new THREE.Vector3(a[i], a[i + 1], a[i + 2]);
const flat = (at, i) => { const t = i - i % 9, a = V(at, t); return V(at, t + 3).sub(a).cross(V(at, t + 6).sub(a)).length() < 1e-6; };   // no area: never drawn
const goodNormals = (at, n, what) => {
  assert.ok(n && n.length === at.length, `${what}: no normals`);
  for (let i = 0; i < n.length; i += 3) assert.ok(Math.hypot(n[i], n[i + 1], n[i + 2]) > 0.5 || flat(at, i), `${what}: vertex ${i / 3} has no usable normal`);
};
let roads = 0, bridges = 0;
const check = (r, what) => {
  const a = r.geometry?.attributes;
  if (a) { roads++; if (a.normal) goodNormals(a.position[0], a.normal[0], what); else assert.ok(suppliesNormal, `${what}: no normals, and the road material supplies none: no shadows on it`); }
  r.children.forEach(c => check(c, what));
};
const drain = steps => { let r; while (!(r = steps.next()).done); return r.value; };
for (const name of process.argv.length > 2 ? process.argv.slice(2) : ['10_-6', '2_1', '0_0']) {
  const td = await loadTile(name);
  drain(tileMeshes(td, W)).roads.forEach((r, i) => check(r, `${name} road mesh ${i}`));
  const b = drain(buildBridgeSteps(td, material));
  for (const m of [b?.near, b?.far]) m?.traverse?.(o => { if (o.isMesh) { bridges++; goodNormals(o.geometry.attributes.position.array, o.geometry.attributes.normal?.array, `${name} bridge`); } });
}
assert.ok(roads > 100 && bridges > 0, `too little checked: ${roads} roads, ${bridges} bridges`);
let pieces = 0;
for (const d of PIECES) d.build().traverse(o => { if (o.isMesh) { pieces++; goodNormals(o.geometry.attributes.position.array, o.geometry.attributes.normal?.array, `builder ${d.id}`); } });
console.log(`PASS road shadows: ${roads} road and junction meshes, ${bridges} bridge meshes, ${pieces} builder meshes have a normal for the shadow lookup`);
