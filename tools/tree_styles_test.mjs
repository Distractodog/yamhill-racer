// The trees of the woods (treeshapes.js, treestyles.js): node tools/tree_styles_test.mjs [tiles]
// The shape depends on the tree's place, height and kind alone; all three sets grow in every wood and every shape is
// used; every level's tables are sound; trunks stand in the middle, where the solid trunk is; seasons know leaves from
// needles and bark; the worker agrees; stumps and falling tops get the right shape.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import * as THREE from 'three';
import { W, loadTile } from './lib/disktile.mjs';
import { tileMeshes } from '../game/src/tilemeshes.js';
import { treeBounds } from '../game/src/tilerest.js';
import { createTileWorkers } from '../game/src/tileworkers.js';
import { TREE_SETS, TREE_SHAPES, SHAPE_STEP, isLeafy, treeCode, treeShape, treeTable } from '../game/src/treeshapes.js';
import { createTrees, treeGeometry } from '../game/src/treestyles.js';
const drain = steps => { let r; do { r = steps.next(); } while (!r.done); return r.value; };
assert.equal(TREE_SETS.length, 3); assert.equal(TREE_SHAPES.length, 24); assert.equal(new Set(TREE_SHAPES).size, 24);

// ---- the tables
const count = {};
for (const [level, next] of [['near', 'middle'], ['plain', 'far'], ['middle', 'far'], ['far']]) {
  const t = treeTable(level, next); count[level] = t.faces.map(f => f.length / 3);
  assert(t.data.every(Number.isFinite)); assert.deepEqual(t.data, treeTable(level, next).data);
  const looks = new Set(t.shapes.map(s => JSON.stringify(s.points)));
  assert.equal(looks.size, 24, `${level}: no two shapes are the same`);
  t.shapes.forEach((s, n) => {
    assert.deepEqual(s.faces, t.faces[isLeafy(n) ? 1 : 0], `${level}: all shapes of a kind share their faces`);
    for (const p of s.points) {
      assert(p[1] >= -.13 && p[1] <= 1.05 && Math.hypot(p[0], p[2]) < .72, `${level} ${TREE_SHAPES[n]} within its size: ${p}`);
      const [r, g, b] = p.slice(3), leaf = r > b * 1.05 && g > r;      // groundlook.js: what takes the season's colour
      if (!isLeafy(n)) assert(!leaf, 'needles and bark keep their colour');
    }
    if (isLeafy(n)) assert(s.points.filter(p => p[3] > p[5] * 1.05 && p[4] > p[3]).length >= 6, 'leaves change with the season');
    if (level === 'near') {                                             // the foot of the trunk: a ring round x = z = 0
      const foot = s.points.filter(p => p[1] === 0), mean = k => foot.reduce((a, p) => a + p[k], 0) / foot.length;
      assert(foot.length >= 5 && Math.abs(mean(0)) < 1e-6 && Math.abs(mean(2)) < 1e-6);
    }
  });
}
assert(count.near[0] <= 105 && count.near[1] <= 125, 'no tree pays for a heavy shape');
assert(count.plain[0] <= 62 && count.plain[1] <= 60 && count.far.every(n => n <= 8), 'Low draws no more than the two old trees did');
console.log('PASS tables, triangles (needle, leafy):', JSON.stringify(count));

// ---- the mix, on real tiles
globalThis.self = {}; await import('../game/src/tileworker.js');
globalThis.Worker = class { postMessage(m) { self.postMessage = (value, transfer) => this.onmessage({ data: structuredClone(value, { transfer }) }); self.onmessage({ data: structuredClone(m) }); } };
const names = process.argv.length > 2 ? process.argv.slice(2) : ['-1_8', '16_2'], all = Array(24).fill(0), tall = [0, 0, 0], short = [0, 0, 0], choice = createHash('sha256');
for (const name of names) {
  const td = await loadTile(name), made = drain(tileMeshes(td, W)), trees = td.trees, wild = td.plantedFrom ?? td.treeCount, stands = new Map(), code = new Float32Array(3);
  for (const l of made.treeLods) assert(treeBounds(l.matrices).radius > 0);
  for (let t = 0; t < wild; t++) {
    const [x, z, h, b] = trees.subarray(t * 4, t * 4 + 4), broad = b > 0, n = treeShape(x, z, h, broad), set = n >> 3;
    const l = made.treeLods[made.treeSlots[t * 2]], slot = made.treeSlots[t * 2 + 1];
    assert.equal(isLeafy(n), broad); all[n]++; choice.update(String.fromCharCode(65 + n));
    if (!broad && h >= 25) tall[set]++; if (!broad && h <= 12) short[set]++;
    // the drawn trunk is on the solid one, the height is the tree's own
    assert.equal(l.matrices[slot * 16 + 12], Math.fround(x)); assert.equal(l.matrices[slot * 16 + 14], Math.fround(z)); assert(Math.abs(l.matrices[slot * 16 + 5] - h) < 1e-3);
    treeCode(x, z, h, broad, code, 0); assert.equal(code[0], l.colors[slot * 3], 'the shadow and the tree have the same shape');
    assert.equal(Math.floor(code[0] / SHAPE_STEP), n); assert(code[0] - n * SHAPE_STEP > .3 && code[0] - n * SHAPE_STEP < 2);
    const key = Math.floor(x / 250) + '_' + Math.floor(z / 250); let s = stands.get(key); if (!s) stands.set(key, s = [0, 0, 0]); s[set]++;
  }
  const big = [...stands.values()].filter(s => s[0] + s[1] + s[2] >= 150).map(s => s.map(n => n / (s[0] + s[1] + s[2])));
  for (const s of big) assert(Math.min(...s) >= .06, `every stand holds all three sets: ${s}`);
  // asked again in another order: neighbours do not matter
  for (let t = wild - 1; t >= 0; t -= 97) { const [x, z, h, b] = trees.subarray(t * 4, t * 4 + 4), n = treeShape(x, z, h, b > 0); assert.equal(n, Math.floor(made.treeLods[made.treeSlots[t * 2]].colors[made.treeSlots[t * 2 + 1] * 3] / SHAPE_STEP)); }
  assert.deepEqual(await createTileWorkers().meshes(td, W), made, 'worker = local');
  console.log('PASS', name, wild, 'trees; share of the bare set over', big.length, 'stands of 250 m:', big.length ? `${Math.min(...big.map(s => s[2])).toFixed(2)}..${Math.max(...big.map(s => s[2])).toFixed(2)}` : '-');
}
const sum = a => a.reduce((x, y) => x + y, 0), pct = a => a.map((n, i) => `${TREE_SETS[i]} ${(100 * n / sum(a)).toFixed(0)}%`).join(', '), sets = [0, 1, 2].map(s => sum(all.slice(s * 8, s * 8 + 8)));
console.log('shares:', pct(sets), '| firs over 25 m:', pct(tall), '| firs under 12 m:', pct(short)); console.log(TREE_SHAPES.map((s, i) => `${s} ${all[i]}`).join(', '));
if (process.argv.length === 2) {
  assert(all.every(n => n > 0), 'every shape is used'); assert(sets.every(n => n > sum(sets) * .2 && n < sum(sets) * .5), 'all three sets in earnest');
  assert(tall[2] > tall[0] && tall[2] > tall[1] && short[2] < short[0] && short[2] < short[1], 'bare trunks are mostly tall');
  assert([3, 11, 19].reduce((a, n) => a + all[n], 0) < sum(all) * .02, 'dead trees are rare');
  assert.equal(choice.digest('hex').slice(0, 16), '3d8f52f03cb1830b', 'the same tree has the same shape in every version players may meet in');
}

// ---- levels, falling tops
const s = createTrees({ sway: m => m, finish: m => m }), colour = new THREE.Color(1.1 + 22 * SHAPE_STEP, .9, .8);
assert.equal(s.whole.length, 24); assert.equal(s.top(colour), s.whole[22]); assert(Math.abs(colour.r - 1.1) < 1e-9);
const lod = { broad: 1, near: { material: null }, far: { material: s.material } };
s.show(lod, 100, 420, Infinity, false); assert(lod.near.visible && !lod.far.visible && lod.near.geometry === s.levels.near.geometry[1]);
s.show(lod, 500, 420, Infinity, false); assert(!lod.near.visible && lod.far.visible && lod.far.geometry === s.levels.middle.geometry[1]);
s.show(lod, 900, 420, Infinity, false); assert.equal(lod.far.geometry, s.levels.far.geometry[1]);
s.show(lod, 700, 250, 600, true); assert(!lod.near.visible && !lod.far.visible);
for (const name of ['full broad fir', 'full oak']) assert(treeGeometry(name).attributes.position.count > 200, 'the track builder has its trees');
console.log('PASS levels, falling tops, builder trees');
