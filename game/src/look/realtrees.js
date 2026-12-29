// The trees of the detailed look (?look=real), in place of treestyles.js: the same trees in the same places. Every block's
// trees are pictures (impostors.js), one draw call a block; those near the camera are left out there and drawn as real
// trees, collected from the blocks as the camera moves: one draw call per shape and level. Each tree changes level by its
// own distance, pixel by pixel.
import * as THREE from 'three';
import { SHAPE_STEP } from '../treeshapes.js';
import { fades, followSeason, loadMaps, treeMaterial, treePass, windTime } from './foliage.js';
import { SORTED, createImpostors } from './impostors.js';
import { treeModel } from './treemodels.js';
import { treeBounds } from '../tilerest.js';

const SHAPES = 24, SHADE_R = 65, STEP = 3, APART = 420, TOGETHER = 700;               // m: how far trees throw a sharp shadow; how far the camera may go before trees are collected again;
// APART: blocks nearer than this are drawn before the land, and in two passes if chosen (treePass, foliage.js); TOGETHER: farther than this a square kilometre is one
const CAP = { near: 260, mid: 1500, shade: 1600, cards: 6000 };
const geometry = g => { const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(g.position, 3)); o.setAttribute('normal', new THREE.BufferAttribute(g.normal, 3)); o.setAttribute('uv', new THREE.BufferAttribute(g.uv, 2)); o.setAttribute('leafAt', new THREE.BufferAttribute(g.leafAt, 4)); o.setIndex(new THREE.BufferAttribute(g.index, 1)); o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .5, 0), 1.2); return o; };

// old: createTrees of treestyles.js, which still stands in for the woods in the coarse shadow picture (farshadows.js)
export async function createRealTrees(old, renderer) {
  await loadMaps(); followSeason();
  const all = Array.from({ length: SHAPES }, (_, n) => n), near = all.map(n => geometry(treeModel(n, true))), mid = all.map(n => geometry(treeModel(n, false)));
  const far = createImpostors(renderer, near); far.takeAll();
  const two = treePass(renderer) === 'two', made = stage => ({ near: treeMaterial({ detail: true, level: 'near', stage }), mid: treeMaterial({ level: 'mid', stage }) }), materials = made(two ? 'light' : 'whole'), first = two ? made('depth') : null, blockMaterial = two ? far.light : far.once, ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide, alphaTest: .5 });
  const group = new THREE.Group(); group.name = 'real-trees';
  const pool = (geo, material, cap, order) => { const m = new THREE.InstancedMesh(geo, material, cap); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = order; m.matrixAutoUpdate = false; group.add(m); return m; };
  // two passes: the depth of the same trees, drawn before everything else that is solid, from the very same numbers
  const ahead = (m, material, order) => { if (!two) { m.renderOrder = order; return m; } const d = new THREE.InstancedMesh(m.geometry, material, 1); d.instanceMatrix = m.instanceMatrix; d.instanceColor = m.instanceColor; d.receiveShadow = true; d.frustumCulled = false; d.renderOrder = order; d.matrixAutoUpdate = false; m.userData.first = d; group.add(d); return m; };
  const pools = { near: near.map(g => ahead(pool(g, materials.near, CAP.near, 2), first?.near, -20)), mid: mid.map(g => ahead(pool(g, materials.mid, CAP.mid, 2), first?.mid, -19)), shade: null, cards: ahead(pool(far.geometry, two ? far.lightHere : far.onceHere, CAP.cards, 2), far.firstHere, -18.5) };
  { const m = pools.shade = pool(far.geometry, ghost, CAP.shade, 0); m.castShadow = true; m.receiveShadow = m.visible = false; m.customDepthMaterial = far.shade; m.userData.many = 0;
    m.onBeforeShadow = (_, __, ___, camera) => { m.count = m.userData.many; far.sunWay.value.setFromMatrixColumn(camera.matrixWorld, 2).normalize(); }; m.onAfterShadow = () => { m.count = 0; }; }
  const put = (m, i, from, k, colors) => { m.instanceMatrix.array.set(from.subarray(k * 16, k * 16 + 16), i * 16); const s = Math.floor(colors[k * 3] / SHAPE_STEP); m.instanceColor.array[i * 3] = colors[k * 3] - s * SHAPE_STEP; m.instanceColor.array[i * 3 + 1] = colors[k * 3 + 1]; m.instanceColor.array[i * 3 + 2] = colors[k * 3 + 2]; };
  const send = (m, n) => { for (const [a, w] of [[m.instanceMatrix, 16], [m.instanceColor, 3]]) { a.clearUpdateRanges(); if (n) { a.addUpdateRange(0, n * w); a.needsUpdate = true; } } };
  const at = { x: Infinity, y: 0, z: 0, version: -1, shade: null }, stats = { near: 0, mid: 0, shade: 0, collected: 0 }; let dirty = true, dropped = 0;

  // The nearest trees come first, in their own order and in the blocks': leaves behind leaves are then thrown away unseen.
  const found = []; let many = 0;
  // The woods far off, a square kilometre in one: made from its blocks when first needed, one at a time
  let waiting = false;
  function join(views, cam) {
    waiting = false; let made = 0;
    for (const v of views.values()) {
      if (v.simple || !v.detail.visible) continue;
      if (!v.woods) { v.woods = [0, 1, 2, 3].map(q => ({ x: v.td.x0 + 500 + (q & 1) * 1000, z: v.td.z0 + 500 + (q >> 1) * 1000, lods: [], mesh: null, on: false })); for (const l of v.treeLods) { const q = v.woods[(l.cx >= v.td.x0 + 1000 ? 1 : 0) + (l.cz >= v.td.z0 + 1000 ? 2 : 0)]; q.lods.push(l); l.square = q; } }
      for (const q of v.woods) {
        if (q.lods.length < 2) continue;
        const d = Math.hypot(Math.max(0, Math.abs(q.x - cam.x) - 640), Math.max(0, Math.abs(q.z - cam.z) - 640)), on = d > (q.on ? TOGETHER : TOGETHER + 60);
        if (on && !q.mesh) {
          if (made++) { waiting = true; continue; }
          const n = q.lods.reduce((a, l) => a + l.near.count, 0), mats = new Float32Array(n * 16), colors = new Float32Array(n * 3); let at = 0;
          for (const l of q.lods) { mats.set(l.near.instanceMatrix.array, at * 16); colors.set(l.near.instanceColor.array, at * 3); at += l.near.count; }
          q.mesh = new THREE.InstancedMesh(far.geometry, far.once, 1); q.mesh.count = n; q.mesh.instanceMatrix = new THREE.InstancedBufferAttribute(mats, 16); q.mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3); q.mesh.boundingSphere = treeBounds(mats); q.mesh.receiveShadow = true; q.mesh.renderOrder = 1.1; q.mesh.matrixAutoUpdate = q.mesh.matrixWorldAutoUpdate = false; v.detail.add(q.mesh);
        }
        q.on = on; if (q.mesh) q.mesh.visible = on && d < reachFar; if (on) for (const l of q.lods) l.near.visible = false;
      }
    }
  }
  let reachFar = Infinity;
  // From 350 km/h on fewer and fewer trees are models, from 550 none: nobody sees them then, and the land ahead needs the time
  let calm = 1, last = 0; const was = { x: 0, z: 0 };
  function pace(cam) {
    const now = performance.now(), dt = Math.min(.25, (now - last) / 1000), v = Math.hypot(cam.x - was.x, cam.z - was.z) / Math.max(dt, .004); last = now; was.x = cam.x; was.z = cam.z;
    if (v < 1200) calm += Math.max(-dt * 3, Math.min(dt * .7, Math.min(1, Math.max(.02, (153 - v) / 56)) - calm));      // (more is a jump, not a drive)
  }
  // a near block's depth pass, there only while it is near
  function firstOf(m) {
    const d = new THREE.InstancedMesh(far.geometry, far.first, 1); d.count = m.count; d.instanceMatrix = m.instanceMatrix; d.instanceColor = m.instanceColor; d.receiveShadow = true; d.renderOrder = -18; d.matrixAutoUpdate = d.matrixWorldAutoUpdate = false;
    Object.defineProperty(d, 'boundingSphere', { get: () => m.boundingSphere, set() {} }); m.add(d); return m.userData.first = d;
  }
  // the kind of tree that stands nearest is drawn first
  const lead = (m, d) => { (m.userData.first || m).renderOrder = -20 + Math.min(d, 900) / 1000; };
  const many1 = (m, n) => { for (const o of [m, m.userData.first]) if (o) { o.count = n; o.visible = n > 0; } };
  function collect(views, cam) {
    const rNear = fades.near.value.y + STEP, rMid = fades.mid.value.y + STEP, rAll = Math.max(rMid, SORTED + STEP), after = fades.mid.value.x - STEP, from = fades.near.value.x - STEP, n = new Int32Array(SHAPES), k = new Int32Array(SHAPES); dropped = many = 0;
    for (const v of views.values()) {
      if (v.simple || !v.detail.visible) continue;
      for (const l of v.treeLods) {
        if (!l.real || !l.near.visible) continue;
        const ex = Math.max(0, Math.abs(l.cx - cam.x) - 125), ez = Math.max(0, Math.abs(l.cz - cam.z) - 125); const away = Math.hypot(ex, ez); const front = l.near.userData.first || (!two && l.near.userData.close ? l.near : null); if (front) front.renderOrder = -18 + away / 1000;
        if (ex > rAll + 5 || ez > rAll + 5) continue;
        const mats = l.near.instanceMatrix.array, colors = l.near.instanceColor.array;
        for (let i = 0, o = 0; i < l.near.count; i++, o += 16) {
          const dx = mats[o + 12] - cam.x, dz = mats[o + 14] - cam.z, h = mats[o + 5]; if (!h || dx > rAll || dx < -rAll || dz > rAll || dz < -rAll) continue;
          const d = Math.hypot(dx, mats[o + 13] + h * .5 - cam.y, dz); if (d > rAll) continue;
          const t = found[many] ||= { d: 0, i: 0, mats: null, colors: null }; many++; t.d = d; t.i = i; t.mats = mats; t.colors = colors;
        }
      }
    }
    for (let i = many; i < found.length; i++) { found[i].d = Infinity; found[i].mats = found[i].colors = null; }
    found.sort((p, q) => p.d - q.d);
    let q = 0; const cards = pools.cards;
    for (let j = 0; j < many; j++) {
      const { d, i, mats, colors } = found[j], s = Math.floor(colors[i * 3] / SHAPE_STEP);
      if (d < rNear) { if (!n[s]) lead(pools.near[s], d); if (n[s] < CAP.near) put(pools.near[s], n[s]++, mats, i, colors); else dropped++; }
      if (d > after) { if (q < CAP.cards) { cards.instanceMatrix.array.set(mats.subarray(i * 16, i * 16 + 16), q * 16); cards.instanceColor.array.set(colors.subarray(i * 3, i * 3 + 3), q++ * 3); } else dropped++; }
      if (d > from && d < rMid) { if (!k[s]) lead(pools.mid[s], d); if (k[s] < CAP.mid) put(pools.mid[s], k[s]++, mats, i, colors); else dropped++; }
    }
    stats.cards = q; many1(cards, q); send(cards, q);
    stats.near = stats.mid = 0; stats.collected++;
    for (const s of all) { many1(pools.near[s], n[s]); many1(pools.mid[s], k[s]); stats.near += n[s]; stats.mid += k[s]; send(pools.near[s], n[s]); send(pools.mid[s], k[s]); }
  }
  return {
    ...old, geometries: [...old.geometries, far.geometry], real: true, pass: two ? 'two' : 'one', group, stats, pools, far, whole: near, windTime,
    get dropped() { return dropped; },
    // one of each kind, compiled before the start
    standing: () => [[near[0], materials.near], [mid[0], materials.mid], ...(two ? [[near[0], first.near], [mid[0], first.mid], [far.geometry, far.first], [far.geometry, far.light]] : []), [far.geometry, far.once]].map(([g, m]) => { const o = new THREE.InstancedMesh(g, m, 1); o.setColorAt(0, new THREE.Color(1, 1, 1)); o.receiveShadow = true; return o; }),
    topMaterial: () => { const m = treeMaterial({ detail: true, alone: true }); return m; },
    top(color) { const s = Math.floor(color.r / SHAPE_STEP); color.r -= s * SHAPE_STEP; return near[s]; },
    block(matrices, colors) {
      const m = new THREE.InstancedMesh(far.geometry, far.once, matrices.length / 16); m.instanceMatrix.array = matrices; m.instanceColor = new THREE.InstancedBufferAttribute(colors, 3); m.receiveShadow = true; m.renderOrder = 1.1; return m;
    },
    // the campus trees with a shape of their own become the look's young firs and poplars, as wide as they were
    plant(pack, td) {
      for (const l of pack.treeLods) {
        if (!l.planted) continue;
        const shape = l.broad ? 7 : 1, k = l.broad ? .55 : .33, scale = (a, o) => { for (const i of [0, 1, 2, 8, 9, 10]) a[o + i] *= k; };
        l.planted = false; l.colors.forEach((_, i) => { l.colors[i] = i % 3 ? 1 : 1 + shape * SHAPE_STEP; }); for (let o = 0; o < l.matrices.length; o += 16) scale(l.matrices, o);
      }
      for (let t = td.plantedFrom ?? td.treeCount; t < td.treeCount; t++) { const leafy = td.trees[t * 4 + 3] > 0, k = leafy ? .55 : .33, o = t * 16; for (const i of [0, 1, 2, 8, 9, 10]) pack.treeMats[o + i] *= k; }
    },
    changed() { dirty = true; },
    show(lod, d, nearR, farR) {
      const m = lod.near, close = d < APART; reachFar = farR; m.visible = d < farR && !(lod.square?.on && lod.square.mesh); if (two) { if (close) (m.userData.first || firstOf(m)).visible = true; else if (m.userData.first) { m.userData.first.removeFromParent(); m.userData.first = null; } }
      if (m.userData.close !== close) { m.userData.close = close; m.material = close ? blockMaterial : far.once; m.renderOrder = !close ? 1.1 : two ? 2 : -18 + d / 1000; }
    },
    scale(k) { this.size = k; dirty = true; },                // for measuring (tools)
    range(nearR) {
      // how far real trees stand, in m: with all their twigs, and with fewer; past that they are pictures. By the level's own
      // reach for trees (graphics.js treeNear): Low 250, Medium 300, High 420, Ultra 700
      const [near, mid] = nearR < 280 ? [-1, 15] : nearR < 360 ? [-1, 32] : nearR < 600 ? [26, 62] : [58, 155], k = (this.size || 1) * calm;
      fades.near.value.set(near < 0 ? -2 : near * .8 * k, near < 0 ? -1 : near * k); fades.mid.value.set(mid * .84 * k, mid * k);
    },
    update(views, cam, version) {
      pace(cam); const busy = calm < .5;
      const was = far.bare; far.bare = followSeason(); if (was !== undefined && was !== far.bare) far.retake(); far.work();
      if (!busy) if (waiting || dirty || at.version !== version || Math.hypot(cam.x - at.x, cam.z - at.z) >= STEP) join(views, cam);
      if (!dirty && at.version === version && Math.hypot(cam.x - at.x, cam.y - at.y, cam.z - at.z) < STEP) return;
      at.x = cam.x; at.y = cam.y; at.z = cam.z; at.version = version; dirty = false; collect(views, cam);
    },
    // the trees that throw a sharp shadow round the vehicle; off: none
    shadows(views, p, on) {
      let n = 0; const m = pools.shade;
      if (on) for (const v of views.values()) for (const l of v.treeLods) {
        if (!l.real || Math.abs(l.cx - p.x) > 130 + SHADE_R || Math.abs(l.cz - p.z) > 130 + SHADE_R) continue;
        const mats = l.near.instanceMatrix.array, colors = l.near.instanceColor.array;
        for (let i = 0, o = 0; i < l.near.count; i++, o += 16) { if (!mats[o + 5] || Math.hypot(mats[o + 12] - p.x, mats[o + 14] - p.z) > SHADE_R) continue; if (n < CAP.shade) { m.instanceMatrix.array.set(mats.subarray(o, o + 16), n * 16); m.instanceColor.array.set(colors.subarray(i * 3, i * 3 + 3), n++ * 3); } }
      }
      m.userData.many = stats.shade = n; m.visible = n > 0; send(m, n);
    },
  };
}
