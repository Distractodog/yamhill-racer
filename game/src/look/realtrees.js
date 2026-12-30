// The trees of the detailed look (?look=real), in place of treestyles.js: the same trees in the same places. Every block's
// trees are pictures (impostors.js), one draw call a block; those near the camera are left out there and drawn as real
// trees, collected from the blocks as the camera moves: one draw call per shape and level. Each tree changes level by its
// own distance, pixel by pixel.
import * as THREE from 'three';
import { SHAPE_STEP } from '../treeshapes.js';
import { bare, fade, followSeason, SWAP, neutralMaps, loadMaps, swapTime, treeMaterial, windTime } from './foliage.js';
import { SORTED, createImpostors } from './impostors.js';
import { ROLE, SEEN_FROM, WIDTH, solid, treeModel } from './treemodels.js';
import { treeBounds } from '../tilerest.js';

const SHAPES = 24, SHADE_R = 65, STEP = 3, APART = 420, TOGETHER = 700;               // m: how far trees throw a sharp shadow; how far the camera may go before trees are collected again;
// APART: blocks nearer than this are drawn before the land; TOGETHER: farther than this a square kilometre is one
const CAP = { models: 400, shade: 1600, cards: 6000 };
// The trees in view only, the parts the season shows only, and each tree's cards from its near side to its far one: what
// stands behind leaves is then thrown away unlit. For that a tree has an index for each of eight sides it may be seen from,
// without the leaves that hardly show from there (sides.bin, tools/look/bake_sides.mjs), and one with all of them for a
// look from close by, from above or from right below.
const SIDES = SEEN_FROM + 1, WIDER = .08, TURNED = .9985;      // WIDER: room at the edge of the view, a share of the distance, for turns up to TURNED (cosine)
function cardOrder(g, width, side, hidden, bits, at) {
  const { position: p, leafAt, index, source, leaves } = g, a = side / SEEN_FROM * Math.PI * 2, x = Math.sin(a) * width, z = Math.cos(a) * width, list = [], gone = new Set();
  if (bits && side < SEEN_FROM) leaves.forEach((t, i) => { const n = at + side * leaves.length + i; if (!(bits[n >> 3] >> (n & 7) & 1)) gone.add(t); });
  for (let i = 0; i < index.length; i += 3) { const u = index[i], v = index[i + 1], w = index[i + 2]; if (leafAt[u * 4 + 3] !== hidden && !(hidden === ROLE.leaf && leafAt[u * 4 + 3] === ROLE.leafCore) && !gone.has(source[i / 3])) list.push([side < SEEN_FROM ? (p[u * 3] + p[v * 3] + p[w * 3]) * x + (p[u * 3 + 2] + p[v * 3 + 2] + p[w * 3 + 2]) * z : 0, u, v, w]); }
  list.sort((q, r) => r[0] - q[0]); const out = new Uint16Array(list.length * 3); list.forEach((t, i) => { out[i * 3] = t[1]; out[i * 3 + 1] = t[2]; out[i * 3 + 2] = t[3]; }); return new THREE.BufferAttribute(out, 1);
}
const geometry = g => { const o = new THREE.BufferGeometry(); o.setAttribute('position', new THREE.BufferAttribute(g.position, 3)); o.setAttribute('normal', new THREE.BufferAttribute(g.normal, 3)); o.setAttribute('uv', new THREE.BufferAttribute(g.uv, 2)); o.setAttribute('leafAt', new THREE.BufferAttribute(g.leafAt, 4)); for (const k of ['alongU', 'alongV']) o.setAttribute(k, new THREE.BufferAttribute(g[k], 3, true)); o.setIndex(new THREE.BufferAttribute(g.index, 1)); o.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, .5, 0), 1.2); return o; };

// old: createTrees of treestyles.js, which still stands in for the woods in the coarse shadow picture (farshadows.js)
// the same trees one by one, for the builder's pieces (racepieces.js)
export const grown = { whole: null, top() { const m = treeMaterial({ alone: true }); m.clone = () => { const c = grown.top(); c.opacity = m.opacity; return c; }; return m; } };
export async function createRealTrees(old, renderer) {
  neutralMaps(renderer); followSeason();
  const all = Array.from({ length: SHAPES }, (_, n) => n), raw = all.map(n => treeModel(n)), whole = raw.map(geometry);
  // where each tree's part of the table begins; a table that does not fit these trees is not used
  let bits = null, end = 0; const starts = raw.map(g => { const at = end; end += g.leaves.length * SEEN_FROM; return at; });
  try { const answer = await fetch('assets/look/sides.bin'), b = answer.ok && new Uint8Array(await answer.arrayBuffer()); if (b.length === Math.ceil(end / 8)) bits = b; else console.warn('sides.bin does not fit the trees: tools/look/bake_sides.mjs'); } catch (e) { console.warn('sides.bin', e.message); }
  grown.whole = whole;
  const far = createImpostors(renderer, whole); let photographed = false;
  const material = treeMaterial(), closed = treeMaterial({ body: true }), ghost = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide, alphaTest: .5 });
  const group = new THREE.Group(); group.name = 'real-trees';
  const pool = (geo, material, cap, order) => { const m = new THREE.InstancedMesh(geo, material, cap); m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.instanceColor.setUsage(THREE.DynamicDrawUsage); m.geometry.setAttribute('swap', m.userData.swap = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1)); m.userData.swap.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.receiveShadow = true; m.renderOrder = order; m.matrixAutoUpdate = false; group.add(m); return m; };
  // one pool for each shape and side; its index is made when it is first needed in a season
  const sided = whole.flatMap((g, n) => Array.from({ length: SIDES }, (_, side) => {
    const o = new THREE.BufferGeometry(); for (const k in g.attributes) o.setAttribute(k, g.attributes[k]); o.boundingSphere = g.boundingSphere; o.setIndex(g.index);
    const m = pool(o, material, CAP.models, 2), leafy = (n & 7) > 3; m.visible = false;
    m.userData.orders = {}; m.userData.make = hidden => cardOrder(raw[n], WIDTH[leafy ? 1 : 0], side, hidden, (n & 7) === 3 || leafy && hidden === ROLE.leaf ? null : bits, starts[n]); return m;
  }));
  // and one for each shape with what has no holes, drawn first of all: it hides most of what stands behind
  const bodies = whole.map((g, n) => {
    const o = new THREE.BufferGeometry(), { index, leafAt } = raw[n], list = []; for (const k in g.attributes) o.setAttribute(k, g.attributes[k]); o.boundingSphere = g.boundingSphere;
    for (let i = 0; i < index.length; i += 3) if (solid(leafAt[index[i] * 4 + 3])) list.push(index[i], index[i + 1], index[i + 2]);
    o.setIndex(new THREE.BufferAttribute(new Uint16Array(list), 1)); const m = pool(o, closed, CAP.models, -30); m.visible = false; return m;
  });
  const dressed = m => { const hidden = bare.value > .5 ? ROLE.leaf : ROLE.bare; if (m.userData.hidden !== hidden) { m.userData.hidden = hidden; m.geometry.setIndex(m.userData.orders[hidden] ||= m.userData.make(hidden)); } };
  const pools = { models: sided, bodies, shade: null, cards: pool(far.geometry.clone(), far.onceHere, CAP.cards, -18.5) };
  { const m = pools.shade = pool(far.geometry.clone(), ghost, CAP.shade, 0); m.castShadow = true; m.receiveShadow = m.visible = false; m.customDepthMaterial = far.shade; m.userData.many = 0;
    m.onBeforeShadow = (_, __, ___, camera) => { m.count = m.userData.many; far.sunWay.value.setFromMatrixColumn(camera.matrixWorld, 2).normalize(); }; m.onAfterShadow = () => { m.count = 0; }; }
  const put = (m, i, from, k, colors, swap) => { m.userData.swap.array[i] = swap; m.instanceMatrix.array.set(from.subarray(k * 16, k * 16 + 16), i * 16); const s = Math.floor(colors[k * 3] / SHAPE_STEP); m.instanceColor.array[i * 3] = colors[k * 3] - s * SHAPE_STEP; m.instanceColor.array[i * 3 + 1] = colors[k * 3 + 1]; m.instanceColor.array[i * 3 + 2] = colors[k * 3 + 2]; };
  const send = (m, n) => { for (const [a, w] of [[m.instanceMatrix, 16], [m.instanceColor, 3], [m.userData.swap, 1]]) { a.clearUpdateRanges(); if (n) { a.addUpdateRange(0, n * w); a.needsUpdate = true; } } };
  const at = { x: Infinity, y: 0, z: 0, version: -1, shade: null }, stats = { models: 0, shade: 0, collected: 0 }; let dirty = true, dropped = 0;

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
          q.mesh = new THREE.InstancedMesh(far.plain, far.once, 1); q.mesh.count = n; q.mesh.instanceMatrix = new THREE.InstancedBufferAttribute(mats, 16); q.mesh.instanceColor = new THREE.InstancedBufferAttribute(colors, 3); q.mesh.boundingSphere = treeBounds(mats); q.mesh.receiveShadow = true; q.mesh.renderOrder = 1.1; q.mesh.matrixAutoUpdate = q.mesh.matrixWorldAutoUpdate = false; v.detail.add(q.mesh);
        }
        q.on = on; if (q.mesh) q.mesh.visible = on && d < reachFar; if (on) for (const l of q.lods) l.near.visible = false;
      }
    }
  }
  let reachFar = Infinity; const began = performance.now() / 1000 - 10;
  // From 350 km/h on fewer and fewer trees are models, from 550 none: nobody sees them then, and the land ahead needs the time
  let calm = 1, last = 0; const was = { x: 0, z: 0 };
  function pace(cam) {
    const now = performance.now(), dt = Math.min(.25, (now - last) / 1000), v = Math.hypot(cam.x - was.x, cam.z - was.z) / Math.max(dt, .004); last = now; was.x = cam.x; was.z = cam.z;
    if (v < 1200) calm += Math.max(-dt * 3, Math.min(dt * .35, Math.min(1, Math.max(.02, (153 - v) / 56)) - calm));      // (more is a jump, not a drive)
  }
  // the kind of tree that stands nearest is drawn first
  const lead = (m, d, first = -20) => { m.renderOrder = first + Math.min(d, 900) / 1000; };
  const many1 = (m, n) => { m.count = n; m.visible = n > 0; };
  function collect(views, cam) {
    const rAll = Math.max(fade.value.y, SORTED) + STEP; many = 0;
    for (const v of views.values()) {
      if (v.simple || !v.detail.visible) continue;
      for (const l of v.treeLods) {
        if (!l.real || !l.near.visible) continue;
        const ex = Math.max(0, Math.abs(l.cx - cam.x) - 125), ez = Math.max(0, Math.abs(l.cz - cam.z) - 125); const away = Math.hypot(ex, ez); if (l.near.userData.close) l.near.renderOrder = -18 + away / 1000;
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
  }
  // of these, the ones in view, by level, shape and side
  const planes = new THREE.Frustum(), matrix = new THREE.Matrix4(), way = new THREE.Vector3(), looked = new THREE.Vector3(), used = new Int32Array(SHAPES * SIDES), usedBodies = new Int32Array(SHAPES); let lens = 0;
  function pick(d, i, mats, colors, shape, cam, swap) {
    const o = i * 16, dx = cam.x - mats[o + 12], dz = cam.z - mats[o + 14], away = Math.hypot(dx, dz), h = mats[o + 5], up = (cam.y - mats[o + 13] - h * .5) / away;
    const whole = up > .7 || up < -1 || away < Math.hypot(mats[o], mats[o + 2]) + h * .3, side = whole ? SEEN_FROM : Math.round(Math.atan2(dx * mats[o] + dz * mats[o + 2], dz * mats[o] - dx * mats[o + 2]) / (Math.PI * 2) * SEEN_FROM + SEEN_FROM) % SEEN_FROM;
    const n = shape * SIDES + side, m = pools.models[n], at = used[n];
    if (at >= CAP.models) { dropped++; return; }
    if (!at) lead(m, d); used[n]++; put(m, at, mats, i, colors, swap);
    const body = pools.bodies[shape], k = usedBodies[shape]; if (d < fade.value.x + STEP && k < CAP.models) { if (!k) lead(body, d, -30); usedBodies[shape]++; put(body, k, mats, i, colors, swap); }
  }
  // Which trees stand nearly wholly behind nearer ones: a coarse picture of what is covered, filled from the front. A tree of
  // which less than SEEN shows is drawn as its picture, for of those few spots nobody can tell which it is.
  // Not one nearer than CLOSE (m): there a picture looks blurred through the smallest gap.
  const GX = 96, GY = 54, cover = new Float32Array(GX * GY), SEEN = .12, CLOSE = 46, clip = new THREE.Vector4();
  function shows(mats, o, shape) {
    const h = mats[o + 5], x = mats[o + 12], y = mats[o + 13], z = mats[o + 14], w = Math.hypot(mats[o], mats[o + 2]), E = matrix.elements, { rows, widths } = far.outlines[shape]; let all = 0, open = 0;
    clip.set(x, y + h * .5, z, 1).applyMatrix4(matrix); if (clip.w < 6) return 1;                  // right at the camera: always itself
    const sx = w * far.reach[shape] * lensX / clip.w * GX / 2, sy = .56 * h * lensY / clip.w * GY / 2, mx = (clip.x / clip.w + 1) * GX / 2, my = (clip.y / clip.w + 1) * GY / 2, Y = [-1, rows[0], rows[1], 1];
    const y0 = Math.max(0, Math.ceil(my - sy - .5)), y1 = Math.min(GY - 1, Math.floor(my + sy - .5));
    for (let j = y0; j <= y1; j++) {
      const t = (j + .5 - my) / sy; let q = 0; while (q < 2 && t > Y[q + 1]) q++; const f = (t - Y[q]) / (Y[q + 1] - Y[q]), half = (widths[q] + (widths[q + 1] - widths[q]) * f) * sx, inner = half * .72, a = Math.max(0, Math.ceil(mx - half - .5)), b = Math.min(GX - 1, Math.floor(mx + half - .5));
      for (let i = a; i <= b; i++) { const k = j * GX + i; all++; open += 1 - cover[k]; if (Math.abs(i + .5 - mx) < inner) cover[k] += (1 - cover[k]) * .85; }
    }
    return all ? open / all : 1;
  }
  let lensX = 1, lensY = 1, again = Infinity, fills = 0;
  // Whether each tree is its picture for standing behind others, and since when: [since (foliage.js swap), last fill it was in view]
  const states = new WeakMap();
  function swapOf(mats, i, seen) {
    let s = states.get(mats); if (!s) states.set(mats, s = new Float32Array(mats.length / 8)); const k = i * 2, now = swapTime.value, was = s[k] > 0;
    if (s[k + 1] !== fills - 1) s[k] = seen < SEEN ? .001 : 0;                       // new in view: as it should be, at once
    else if (was ? seen > SEEN * 1.7 : seen < SEEN) { const done = Math.min(SWAP, now - Math.abs(s[k])), from = s[k] === 0 ? now : now - (SWAP - done); s[k] = was ? -from : from; }
    else if (s[k] < 0 && now + s[k] >= SWAP) s[k] = 0;
    s[k + 1] = fills; if (s[k] && now - Math.abs(s[k]) < SWAP) again = Math.min(again, Math.abs(s[k]) + SWAP + .02);
    return s[k];
  }
  function fill(cam, view) {
    cover.fill(0); again = Infinity; fills++; if (view) { lensX = view.projectionMatrix.elements[0]; lensY = view.projectionMatrix.elements[5]; } stats.hidden = 0;
    const until = fade.value.y + STEP, after = fade.value.x - STEP; dropped = 0; used.fill(0); usedBodies.fill(0);
    if (view) planes.setFromProjectionMatrix(matrix.copy(view.matrixWorld).invert().premultiply(view.projectionMatrix));
    let q = 0; const cards = pools.cards, P = planes.planes;
    for (let j = 0; j < many; j++) {
      const { d, i, mats, colors } = found[j], o = i * 16;
      if (view) { const h = mats[o + 5], x = mats[o + 12], y = mats[o + 13] + h * .5, z = mats[o + 14], r = -(h * .62 + STEP + d * WIDER); let seen = true; for (let k = 0; k < 4 && seen; k++) { const e = P[k]; seen = e.normal.x * x + e.normal.y * y + e.normal.z * z + e.constant > r; } if (!seen) continue; }
      const s = Math.floor(colors[i * 3] / SHAPE_STEP);
      const swap = d < until ? swapOf(mats, i, view ? Math.max(shows(mats, o, s), d < CLOSE ? 1 : 0) : 1) : 0; if (swap > 0) stats.hidden++;
      if (d < until && !(swap > 0 && swapTime.value - swap >= SWAP)) pick(d, i, mats, colors, s, cam, swap);
      if (d > after || swap) { if (q < CAP.cards) { cards.instanceMatrix.array.set(mats.subarray(o, o + 16), q * 16); cards.instanceColor.array.set(colors.subarray(i * 3, i * 3 + 3), q * 3); cards.userData.swap.array[q++] = swap; } else dropped++; }
    }
    stats.cards = q; many1(cards, q); send(cards, q); stats.filled = (stats.filled || 0) + 1;
    pools.bodies.forEach((m, n) => { const c = usedBodies[n]; if (c || m.count) { many1(m, c); send(m, c); } });
    stats.models = 0; pools.models.forEach((m, n) => { const c = used[n]; stats.models += c; if (c || m.count) { if (c) dressed(m); many1(m, c); send(m, c); } });
  }
  // has the view turned (or its angle changed) since the trees in it were picked?
  const turned = view => { if (!view) { const was = lens; lens = 0; return was !== 0; } view.updateMatrixWorld(); const e = view.projectionMatrix.elements, l = e[0] + e[5] * 7; view.getWorldDirection(way); if (l === lens && way.dot(looked) > TURNED) return false; lens = l; looked.copy(way); return true; };
  return {
    ...old, geometries: [...old.geometries, far.geometry, far.plain], real: true, view: null,      // view: the camera the trees near by are picked for; null: all round (a mirror looks back)
    group, stats, pools, far, whole, windTime,
    async loadPictures() {
      await loadMaps(renderer);
      far.bare = followSeason();
      far.takeAll();
      photographed = true;
    },
    get dropped() { return dropped; },
    // one of each kind, compiled before the start
    standing: () => [[whole[0], material], [whole[0], closed], [far.geometry, far.once]].map(([g, m]) => { const o = new THREE.InstancedMesh(g, m, 1); o.setColorAt(0, new THREE.Color(1, 1, 1)); o.receiveShadow = true; return o; }),
    topMaterial: () => { const m = treeMaterial({ alone: true }); return m; },
    top(color) { const s = Math.floor(color.r / SHAPE_STEP); color.r -= s * SHAPE_STEP; return whole[s]; },
    block(matrices, colors) {
      const m = new THREE.InstancedMesh(far.plain, far.once, matrices.length / 16); m.instanceMatrix.array = matrices; m.instanceColor = new THREE.InstancedBufferAttribute(colors, 3); m.receiveShadow = true; m.renderOrder = 1.1; return m;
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
      const m = lod.near, close = d < APART; reachFar = farR; m.visible = d < farR && !(lod.square?.on && lod.square.mesh);
      if (m.userData.close !== close) { m.userData.close = close; m.geometry = close ? far.geometry : far.plain; m.renderOrder = close ? -18 + d / 1000 : 1.1; }
    },
    scale(k) { this.size = k; dirty = true; },                // for measuring (tools)
    range(nearR) {
      // how far real trees stand, in m; past that they are pictures. By the level's own reach for trees (graphics.js treeNear):
      // Low 250, Medium 300, High 420, Ultra 700
      const until = (nearR < 280 ? 15 : nearR < 360 ? 32 : nearR < 600 ? 62 : 155) * (this.size || 1) * calm; fade.value.set(until * .84, until);
    },
    update(views, cam, version) {
      if (!photographed) return;
      swapTime.value = performance.now() / 1000 - began; pace(cam); const busy = calm < .5;
      const was = far.bare; far.bare = followSeason(); if (was !== undefined && was !== far.bare) { far.retake(); dirty = true; } far.work();
      if (!busy) if (waiting || dirty || at.version !== version || Math.hypot(cam.x - at.x, cam.z - at.z) >= STEP) join(views, cam);
      const moved = dirty || at.version !== version || Math.hypot(cam.x - at.x, cam.y - at.y, cam.z - at.z) >= STEP, view = this.view, round = turned(view);
      if (moved) { at.x = cam.x; at.y = cam.y; at.z = cam.z; at.version = version; dirty = false; stats.collected++; collect(views, cam); }
      if (moved || round || swapTime.value > again) fill(cam, view);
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
