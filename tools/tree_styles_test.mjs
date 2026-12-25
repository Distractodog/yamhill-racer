// The tree styles (?trees=a|b|c, treeshapes.js): node tools/tree_styles_test.mjs [tiles]
// Same trees, places, sizes and slots as without the parameter; the shape depends on the tree alone; every level's
// tables are sound; trunks stand in the middle; seasons know leaves from needles and bark; the worker agrees; stumps
// and falling tops get the right shape.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { W, loadTile } from './lib/disktile.mjs';
import { tileMeshes } from '../game/src/tilemeshes.js';
import { treeBounds } from '../game/src/tilerest.js';
import { createTileWorkers } from '../game/src/tileworkers.js';
import { TREE_STYLES, TREE_SHAPES, SHAPE_STEP, treeCode, treeShape, treeStyle, treeTable } from '../game/src/treeshapes.js';
import { createTreeStyle } from '../game/src/treestyles.js';
const drain = steps => { let r; do { r = steps.next(); } while (!r.done); return r.value; };
assert.deepEqual(['', '?trees=b', '?x=1&trees=c', '?trees=d', '?trees=ab', '?mytrees=a'].map(treeStyle), [null, 'b', 'c', null, null, null]);

for (const style of TREE_STYLES) {
  const count = {};
  for (const [level, next] of [['near', 'middle'], ['plain', 'far'], ['middle', 'far'], ['far']]) {
    const t = treeTable(style, level, next); count[level] = t.faces.map(f => f.length / 3);
    assert(t.data.every(Number.isFinite)); assert.deepEqual(t.data, treeTable(style, level, next).data);
    t.shapes.forEach((s, n) => {
      assert.deepEqual(s.faces, t.faces[n < 4 ? 0 : 1], `${style} ${level}: all shapes of a kind share their faces`);
      for (const p of s.points) {
        assert(p[1] >= -.13 && p[1] <= 1.05 && Math.hypot(p[0], p[2]) < .72, `${style} ${level} ${TREE_SHAPES[n]} within its size: ${p}`);
        const [r, g, b] = p.slice(3), leaf = r > b * 1.05 && g > r;      // groundlook.js: what takes the season's colour
        if (n < 4) assert(!leaf, 'needles and bark keep their colour');
      }
      if (n > 3) assert(s.points.filter(p => p[3] > p[5] * 1.05 && p[4] > p[3]).length >= 6, 'leaves change with the season');
      if (level === 'near') {                                             // the foot of the trunk: a ring round x = z = 0
        const foot = s.points.filter(p => p[1] === 0), mean = k => foot.reduce((a, p) => a + p[k], 0) / foot.length;
        assert(foot.length >= 5 && Math.abs(mean(0)) < 1e-6 && Math.abs(mean(2)) < 1e-6);
      }
    });
  }
  assert(count.plain[0] <= 62 && count.plain[1] <= 60 && count.far.every(n => n <= 8), 'Low draws no more than before');
  console.log('PASS', style, 'triangles (needle, leafy):', JSON.stringify(count));
}

globalThis.self = {}; await import('../game/src/tileworker.js');
globalThis.Worker = class { postMessage(m) { self.postMessage = (value, transfer) => this.onmessage({ data: structuredClone(value, { transfer }) }); self.onmessage({ data: structuredClone(m) }); } };
for (const name of process.argv.length > 2 ? process.argv.slice(2) : ['-1_8', '16_2']) {
  const td = await loadTile(name), before = drain(tileMeshes(td, W)), trees = td.trees, wild = td.plantedFrom ?? td.treeCount;
  for (const style of TREE_STYLES) {
    const S = { ...W, treeStyle: style }, after = drain(tileMeshes(td, S)), seen = Array(8).fill(0);
    assert.deepEqual(after.treeSlots, before.treeSlots); assert.deepEqual(after.treeMats, before.treeMats);
    for (const [i, l] of after.treeLods.entries()) {
      assert.deepEqual(l.matrices, before.treeLods[i].matrices);
      const ball = treeBounds(l.matrices); assert(ball.radius > 0);
    }
    const code = new Float32Array(3);
    for (let t = 0; t < wild; t++) {
      const [x, z, h, broad] = trees.subarray(t * 4, t * 4 + 4), n = treeShape(style, x, z, h, broad > 0), l = after.treeLods[after.treeSlots[t * 2]], k = after.treeSlots[t * 2 + 1] * 3;
      assert(broad ? n > 3 : n < 4); seen[n]++;
      treeCode(style, x, z, h, broad > 0, code, 0); assert.equal(code[0], l.colors[k], 'the shadow and the tree have the same shape');
      assert.equal(Math.floor(l.colors[k] / SHAPE_STEP), n); assert(code[0] - n * SHAPE_STEP > .3 && code[0] - n * SHAPE_STEP < 2);
    }
    assert(seen.every(n => n > 0) || wild < 5000, 'every shape is used'); assert(seen[3] < (seen[0] + seen[1] + seen[2]) * .04, 'dead trees are rare');
    assert.deepEqual(await createTileWorkers().meshes(td, S), after, 'worker = local');
    console.log('PASS', name, style, wild, 'trees:', TREE_SHAPES.map((s, i) => `${s} ${seen[i]}`).join(', '));
  }
}
const s = createTreeStyle('b', { sway: m => m, finish: m => m }), colour = new THREE.Color(1.1 + 6 * SHAPE_STEP, .9, .8);
assert.equal(s.top(colour), s.whole[6]); assert(Math.abs(colour.r - 1.1) < 1e-9);
const lod = { broad: 1, near: { material: null }, far: { material: s.material } };
s.show(lod, 100, 420, Infinity, false); assert(lod.near.visible && !lod.far.visible && lod.near.geometry === s.levels.near.geometry[1]);
s.show(lod, 500, 420, Infinity, false); assert(!lod.near.visible && lod.far.visible && lod.far.geometry === s.levels.middle.geometry[1]);
s.show(lod, 900, 420, Infinity, false); assert.equal(lod.far.geometry, s.levels.far.geometry[1]);
s.show(lod, 700, 250, 600, true); assert(!lod.near.visible && !lod.far.visible);
console.log('PASS levels, falling tops');
