// Earth building looks (game/src/earth/buildings.js, ?bstyle=A|B|C), no browser:
//   roof inference (gable along the long axis, hip when near square, flat + parapet otherwise, church, tower crown),
//   colours (OSM colour first, palette by seed: the same every build), stacked parts (render_min_height: drawn, no
//   collision), the collision boxes the same in every look, window data on the walls, and per look the building
//   mesh of a dense synthetic cell, a synthetic suburb and the real Paris cell (tools/fixtures/earth/paris):
//   triangles, vertices and CPU ms of the whole cell build.
//   node tools/earth_buildings_test.mjs
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, writeFileSync, rmSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as THREE from 'three';
import { buildingMaterial } from '../game/src/earth/earthworld.js';
import { planOf, parseColour, seedOf, rgbOf, insetPoly, WIN, BSTYLES, FLOOR } from '../game/src/earth/buildings.js';
import { buildCell, cpuMs } from '../game/src/earth/cellbuild.js';
import { processVectorTile, LAYERS } from '../game/src/earth/features.js';
import { makeFrame } from '../game/src/earth/geo.js';
import { decodeVectorTile } from '../game/src/vendor/mvt.js';
import { PARIS } from './earth_paris_fixture.mjs';

const rect = (x0, z0, x1, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
const B = (pts, h, more = {}) => ({ pts, h, minH: 0, colour: null, seed: 12345, use: '', shop: false, worship: false, ...more });
const G = 30, flat = () => G;
const cellOf = (buildings, bstyle = 'A', sample = flat) => buildCell({ ci: 0, cj: 0, sample, tiles: [{ roads: [], buildings, water: [], woods: [] }], bstyle });
const ys = m => { const out = []; for (let i = 1; i < m.position.length; i += 3) out.push(m.position[i]); return out; };
const tagsOf = m => { const s = new Set(); for (let i = 3; i < m.color.length; i += 4) s.add(m.color[i] >> 5); return s; };

// ---------------------------------------------------------------- 1. roof inference
{
  const p = (b, s) => planOf(b, s);
  const gable = p(B(rect(0, 0, 12, 8), 5));
  assert.equal(gable.kind, 'house'); assert.equal(gable.roof.type, 'gable');
  assert.ok(Math.abs(Math.abs(gable.box.ax) - 1) < 1e-9 && Math.abs(gable.box.L - 12) < 1e-9 && Math.abs(gable.box.W - 8) < 1e-9, 'ridge along the long (x) axis');
  assert.ok(gable.roof.rise >= 2 && gable.roof.rise <= 3.5, `ridge ${gable.roof.rise}`);
  assert.equal(p(B(rect(0, 0, 12, 8).map(([x, z]) => [z, x]), 5)).box.ax ** 2 < 1e-9, true, 'turned house: ridge along z');
  assert.equal(p(B(rect(0, 0, 10, 10), 5)).roof.type, 'hip', 'near-square house: hipped');
  assert.equal(p(B(rect(0, 0, 12, 8), 6, { use: 'residential' })).roof.type !== 'flat', true, 'house in a residential area');
  assert.equal(p(B(rect(0, 0, 12, 8), 15)).roof.type, 'flat', 'over 3 storeys: flat');
  assert.equal(p(B(rect(0, 0, 20, 20), 6, { use: 'residential' })).roof.type, 'flat', '400 m²: flat');
  for (const more of [{ use: 'commercial' }, { shop: true }, { use: 'industrial' }, { use: 'school' }]) {
    assert.equal(p(B(rect(0, 0, 12, 8), 5, more)).roof.type, 'flat', JSON.stringify(more));
  }
  assert.equal(p(B(rect(0, 0, 40, 70), 8)).kind, 'ind', 'a big low shed');
  const church = p(B(rect(0, 0, 30, 14), 18, { worship: true }));
  assert.ok(church.kind === 'church' && church.roof.type === 'gable' && church.roof.rise > 3.5, 'church: steep gable');
  const tower = p(B(rect(0, 0, 30, 30), 120));
  assert.ok(tower.kind === 'com' && tower.crown && tower.win === WIN.GLASS_ROWS, 'tower: crown, glass');
  assert.ok(!p(B(rect(0, 0, 30, 30), 120, { minH: 10 })).crown, 'a part in the air: no crown');
  const L = [[0, 0], [12, 0], [12, 5], [6, 5], [6, 10], [0, 10]];
  assert.notEqual(p(B(L, 5)).roof.type, 'flat', 'L-shaped house: pitched');
  assert.ok(Math.abs(p(B(rect(0, 0, 12, 8), 5), 'C').roof.rise / gable.roof.rise - 1.3) < 1e-9, 'C: steeper roofs');
  assert.equal(p(B(rect(0, 0, 12, 8), 5), 'A').win, WIN.ROWS);
  assert.equal(p(B(rect(0, 0, 12, 8), 5), 'B').win, WIN.GRID);
  assert.equal(p(B(rect(0, 0, 12, 8), 5, { shop: true }), 'B').win, WIN.GRID_SHOP);
  assert.equal(p(B(rect(0, 0, 12, 8), 5), 'C').win, WIN.INSET);
  assert.ok(insetPoly(rect(0, 0, 10, 10), 1) && !insetPoly(rect(0, 0, 10, 1.5), 1), 'inset: folds refused');
  console.log('roof inference: ok');
}

// ---------------------------------------------------------------- 2. roof geometry on a flat cell
{
  const house = B(rect(100, 100, 112, 108), 5), hip = B(rect(200, 100, 210, 110), 5);
  for (const s of BSTYLES) {
    const c = cellOf([house, hip], s), m = c.meshes.buildings, y = ys(m);
    const plan = planOf(house, s), eave = Math.max(G + 5 - plan.roof.rise, G + 2.6), ridge = eave + plan.roof.rise;
    // the gable ridge: the highest vertices of the first house lie on its centre line (z = 104)
    const ridgeZ = [];
    for (let i = 0; i < m.position.length; i += 3) {
      if (m.position[i] + c.x0 < 150 && Math.abs(m.position[i + 1] - ridge) < 1e-3) ridgeZ.push(m.position[i + 2] + c.z0);
    }
    assert.ok(ridgeZ.length >= 2 && ridgeZ.every(z => Math.abs(z - 104) < 1e-3), `${s}: ridge on the centre line (${ridgeZ})`);
    assert.ok(Math.max(...y) <= ridge + 1.2 && Math.max(...y) >= ridge - 1e-3, `${s}: top ${Math.max(...y)} ridge ${ridge}`);
    // collision: the same boxes in every look, the footprint's
    assert.deepEqual(c.buildings.map(b => [b.base, b.top]), [[G - 0.3, G + 5], [G - 0.3, G + 5]]);
  }
  // flat roof + parapet; tower crown
  const block = B(rect(0, 0, 30, 20), 15, { use: 'residential' }), tower = B(rect(300, 0, 330, 30), 100);
  const c = cellOf([block, tower]), y = ys(c.meshes.buildings);
  assert.ok(y.some(v => Math.abs(v - (G + 15.45)) < 1e-3), 'A parapet 0.45 m above the flat roof');
  assert.ok(y.some(v => Math.abs(v - (G + 100 - 7)) < 1e-3) && Math.max(...y) <= G + 100.5, 'tower: crown ledge 7 m down');
  console.log('roof geometry: ok');
}

// ---------------------------------------------------------------- 3. colours: OSM colour, deterministic palette
{
  assert.equal(parseColour('#ff0000'), 0xff0000); assert.equal(parseColour('#abc'), 0xaabbcc); assert.equal(parseColour('White'), 0xf2f2ee);
  assert.equal(parseColour('nope'), null); assert.equal(parseColour(undefined), null);
  const red = planOf(B(rect(0, 0, 12, 8), 5, { colour: 0xff0000 }));
  assert.deepEqual(red.wall, [0.8, 0.04, 0.04], 'OSM colour, linear, clamped');
  assert.deepEqual(rgbOf(0x808080).map(v => +v.toFixed(4)), [0.2159, 0.2159, 0.2159], 'sRGB → linear');
  const walls = new Set();
  for (let i = 0; i < 60; i++) {
    const b = B(rect(0, 0, 12, 8), 5, { seed: seedOf(1000 + i) });
    assert.deepEqual(planOf(b), planOf({ ...b }), 'same seed, same plan'); walls.add(planOf(b).wall.join());
  }
  assert.ok(walls.size >= 5, `palette used (${walls.size} colours)`);
  assert.equal(seedOf(123456789012), seedOf(123456789012)); assert.notEqual(seedOf(1), seedOf(2)); assert.notEqual(seedOf(7, 0), seedOf(7, 1));
  // two builds of a cell: byte-identical meshes
  const list = Array.from({ length: 40 }, (_, i) => B(rect(i * 20, 0, i * 20 + 10 + i % 5, 8 + i % 3), 4 + i % 9, { seed: seedOf(i) }));
  for (const s of BSTYLES) {
    const a = cellOf(list, s).meshes.buildings, b = cellOf(list, s).meshes.buildings;
    for (const k of ['position', 'color', 'normal', 'wuv', 'index']) assert.deepEqual(a[k], b[k], `${s} ${k} stable`);
  }
  console.log('colours: ok');
}

// ---------------------------------------------------------------- 4. stacked parts, window data
{
  const base = B(rect(0, 0, 40, 30), 20, { use: 'commercial' }), upper = B(rect(5, 5, 35, 25), 60, { minH: 20, seed: 9 });
  const bridge = B(rect(40, 10, 50, 14), 12, { minH: 6, seed: 10 });
  const c = cellOf([base, upper, bridge]), m = c.meshes.buildings, y = ys(m);
  assert.equal(c.buildings.length, 1, 'only the ground part collides');
  assert.ok(y.some(v => Math.abs(v - (G + 20)) < 1e-3) && Math.max(...y) >= G + 60 && Math.max(...y) < G + 61, 'the upper part from 20 m to 60 m');
  let under = 0;
  for (let i = 0; i < m.position.length; i += 3) if (Math.abs(m.position[i + 1] - (G + 6)) < 1e-3 && m.normal[i / 3 * 4 + 1] < -100) under++;
  assert.ok(under >= 3, 'a bridge part has an underside');
  // walls carry window data: tag pattern, storeys, coordinates within range
  const tags = tagsOf(m);
  assert.ok(tags.has(WIN.ROWS) && !tags.has(WIN.GRID), `A: window rows (${[...tags]})`);
  const storeys = new Set(); for (let i = 3; i < m.normal.length; i += 4) storeys.add(m.normal[i]);
  assert.ok(storeys.has(Math.floor((20 - 0.35 + 0.3 - 0.72 * FLOOR) / FLOOR) + 1), `storeys under the 20 m roof (${[...storeys]})`);
  assert.ok(m.wuv && m.wuv.length === m.position.length / 3 * 2);
  for (const [s, want] of [['B', WIN.GRID_SHOP], ['C', WIN.INSET_SHOP]]) assert.ok(tagsOf(cellOf([base], s).meshes.buildings).has(want), `${s}: shopfront`);
  console.log('stacked parts, window data: ok');
}

// ---------------------------------------------------------------- 5. per look: dense cells, the real Paris cell
const report = [];
function measure(name, tiles, sample) {
  const out = {};
  for (const s of BSTYLES) {
    buildCell({ ci: 0, cj: 0, sample, tiles, bstyle: s });         // warm up
    let ms = Infinity, c;
    for (let k = 0; k < 2; k++) { const t = cpuMs(); c = buildCell({ ci: 0, cj: 0, sample, tiles, bstyle: s }); ms = Math.min(ms, cpuMs() - t); }
    const m = c.meshes.buildings;
    out[s] = { tris: m.index.length / 3, verts: m.position.length / 3, ms, boxes: c.buildings.map(b => `${b.base},${b.top},${b.pts.length}`).join(';') };
    report.push(`${name} ${s}: ${c.buildings.length} buildings, ${out[s].tris} tris, ${out[s].verts} verts, cell ${ms.toFixed(0)} ms CPU`);
  }
  assert.ok(out.A.boxes === out.B.boxes && out.B.boxes === out.C.boxes, `${name}: collision boxes the same in every look`);
  assert.ok(out.A.tris <= out.B.tris && out.B.tris <= out.C.tris, `${name}: A ≤ B ≤ C triangles`);
  return out;
}
{
  // the dense city cell of earth_world_test: 4096 footprints of 16 × 16 m, 8–27 m tall
  const buildings = [];
  for (let j = -16; j < 16; j++) for (let k = -16; k < 16; k++) for (const [ox, oz] of [[12, 12], [34, 12], [12, 34], [34, 34]]) {
    const x = k * 60 + ox, z = j * 60 + oz; buildings.push(B(rect(x, z, x + 16, z + 16), 8 + (j * 7 + k) % 20, { seed: seedOf(j * 64 + k) }));
  }
  measure('dense city', [{ roads: [], buildings, water: [], woods: [] }], flat);
  // a suburb (Newberg-like): 4096 detached houses 9–14 × 7–10 m on a slope, residential
  const houses = [];
  for (let j = -32; j < 32; j++) for (let k = -32; k < 32; k++) {
    const x = k * 30 + 5, z = j * 30 + 5, s = seedOf(j * 99 + k);
    houses.push(B(rect(x, z, x + 9 + s % 6, z + 7 + (s >> 4) % 4), 4 + (s >> 8) % 4, { seed: s, use: 'residential' }));
  }
  const slope = (x, z) => 50 + 0.03 * x + 0.02 * z;
  const sub = measure('suburb', [{ roads: [], buildings: houses, water: [], woods: [] }], slope);
  assert.ok(sub.A.tris > 4096 * 10, 'suburb: pitched roofs');
}
{
  // the real Paris tiles round the Eiffel Tower (flat ground: features only)
  const dir = new URL('./fixtures/earth/paris/', import.meta.url), frame = makeFrame(PARIS.lat, PARIS.lon), tiles = [];
  let parts = 0, coloured = 0, shops = 0, uses = 0, all = 0;
  for (const f of readdirSync(dir).filter(f => f.startsWith('vector_'))) {
    const [, , x, y] = f.replace('.pbf', '').split('_').map(Number);
    let bytes = readFileSync(new URL(f, dir)); if (bytes[0] === 0x1f) bytes = gunzipSync(bytes);
    const t = processVectorTile(decodeVectorTile(new Uint8Array(bytes), LAYERS), x, y, frame, flat);
    for (const b of t.buildings) { all++; parts += b.minH >= 2; coloured += b.colour != null; shops += b.shop; uses += !!b.use; }
    tiles.push(t);
  }
  assert.ok(parts > 0 && coloured > 0 && shops > 0 && uses > 0, `Paris context: ${all} footprints, ${parts} raised parts, ${coloured} OSM colours, ${shops} with shops, ${uses} in a landuse area`);
  report.push(`Paris: ${all} footprints, ${parts} raised parts, ${coloured} with an OSM colour, ${shops} with a shop / office, ${uses} in a landuse area`);
  const paris = measure('Paris cell 0,0', tiles, flat);
  const before = tiles.flatMap(t => t.buildings).filter(b => !(b.minH >= 2));
  assert.ok(paris.A.boxes.split(';').length <= before.length, 'raised parts never collide');
}
// ---------------------------------------------------------------- 6. the material: its shader edits land, the GLSL compiles
{
  const mat = buildingMaterial(), sh = { uniforms: {}, vertexShader: THREE.ShaderLib.lambert.vertexShader, fragmentShader: THREE.ShaderLib.lambert.fragmentShader };
  mat.onBeforeCompile(sh);
  assert.ok(sh.uniforms.townNight && /vWuv = wuv/.test(sh.vertexShader) && /earthWindows\(bCol\)/.test(sh.fragmentShader) &&
    /totalEmissiveRadiance \+= bGlow/.test(sh.fragmentShader) && /vec3 earthWindows/.test(sh.fragmentShader), 'building shader edits applied');
  // the window function alone as an ES fragment shader, when glslc (shaderc) is installed
  const fn = sh.fragmentShader.slice(sh.fragmentShader.indexOf('float bHash'), sh.fragmentShader.indexOf('}', sh.fragmentShader.lastIndexOf('return warm')) + 1);
  const file = join(tmpdir(), `earth-windows-${process.pid}.frag`);
  writeFileSync(file, `#version 310 es\nprecision highp float;\nlayout(binding = 0) uniform U { float townNight; };\nlayout(location = 0) in vec2 vWuv;
layout(location = 1) in float vTag;\nlayout(location = 2) in float vStoreys;\n${fn}\nlayout(location = 0) out vec4 o;
void main() { vec3 c = vec3(0.5); vec3 g = earthWindows(c); o = vec4(c + g, 1.0); }\n`);
  const r = spawnSync('glslc', ['-fshader-stage=frag', file, '-o', '/dev/null'], { encoding: 'utf8' });
  if (r.error) report.push('window shader: glslc not installed, GLSL not compiled');
  else { assert.equal(r.status, 0, `window shader: ${r.stderr}`); report.push('window shader: compiles (glslc, GLSL ES 3.1)'); }
  rmSync(file, { force: true });
}
for (const line of report) console.log(line);
console.log('earth buildings test: PASS');
