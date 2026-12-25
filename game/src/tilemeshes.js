// Module workers do not inherit the document import map. Use the same vendored Three URL.
import * as THREE from '../vendor/three/three.module.js';
import { treeCode } from './treeshapes.js';
import { terrainGeometry, TERRAIN_CHUNK, TERRAIN_STEPS } from './terrainmesh.js';
import { roadLODSteps, roadBatches, drawnJunctions, buildJunctions } from './roads.js';
import { mergeRoadBatches, placeRoadBlockSteps } from './meshmerge.js';
import { placeProps } from './props.js';
import { dropProps, signBlocks, stopSigns, tagPaint } from './signs.js';
import { floorOf } from './townbuild.js';
import { drawnTop, planRoofs } from './townroofs.js';
import { townBlocks, footprintMeshes, mergeBlock, shadowFirst, planFootprint, roadContext, streetGrid, farmFinder } from './townmodel.js';

// How high the buildings of a tile are drawn, for the power lines over them: add(building, its plan), then of(building).
// The drawn roofs (townroofs.js) are worked out only for a house that a wire passes. eaves: how far they stand out.
export function roofTops(td, street, roleOf) {
  const plans = new Map(), known = new Map();
  const top = b => {
    const plan = plans.get(b), floor = floorOf(b.pts, td.terrainAt); if (!plan) return floor + 12;
    return plan.kind !== 'church' && plan.parts[0].pts.length > 2 ? Math.max(floor + plan.top, drawnTop(planRoofs(plan, floorOf(plan.parts[0].pts, td.terrainAt), street, roleOf(b)))) : floor + plan.top;
  };
  return { eaves: 0.8, add: (b, plan) => plans.set(b, plan), of: b => { let y = known.get(b); if (y === undefined) known.set(b, y = top(b)); return y; } };
}

// Plain records keep the transfer list independent of Three's object graph.
function packGeometry(g) {
  const attributes = {};
  for (const [name, a] of Object.entries(g.attributes)) attributes[name] = [a.array, a.itemSize, a.normalized];
  const s = g.boundingSphere;
  return { attributes, index: g.index?.array, sphere: s && [s.center.toArray(), s.radius] };
}
export function restoreGeometry({ attributes, index, sphere }) {
  const g = new THREE.BufferGeometry();
  for (const [name, args] of Object.entries(attributes)) g.setAttribute(name, new THREE.BufferAttribute(...args));
  if (index) g.setIndex(new THREE.BufferAttribute(index, 1));
  if (sphere) g.boundingSphere = new THREE.Sphere(new THREE.Vector3().fromArray(sphere[0]), sphere[1]);
  return g;
}
function packRoad(o) {
  return { position: o.position.toArray(), geometry: o.geometry && packGeometry(o.geometry),
    distances: o.levels?.map(l => l.distance), children: (o.levels ? o.levels.map(l => l.object) : o.children).map(packRoad) };
}
export function restoreRoad(r, material) {
  const o = r.geometry ? new THREE.Mesh(restoreGeometry(r.geometry), material) : r.distances ? new THREE.LOD() : new THREE.Group();
  o.position.fromArray(r.position);
  if (r.geometry) o.receiveShadow = true;
  r.children.forEach((child, i) => {
    const m = restoreRoad(child, material);
    if (r.distances) o.addLevel(m, r.distances[i]); else o.add(m);
  });
  return o;
}

function* terrainChunks(out, td, W, heightFor, simple) {
  const HS = W.hstep, HN = W.hn;
  // Shared fine boundaries at every LOD; coarse interiors retain road clearance.
  const CHUNK = TERRAIN_CHUNK, QN = (HN - 1) / 2, STEPS = simple ? [4] : TERRAIN_STEPS;
  for (let i0 = 0; i0 < HN - 1; i0 += CHUNK) for (let j0 = 0; j0 < HN - 1; j0 += CHUNK) {
    const i1 = Math.min(i0 + CHUNK, HN - 1), j1 = Math.min(j0 + CHUNK, HN - 1);
    const levels = [], qi0 = i0 >= QN ? QN : 0, qj0 = j0 >= QN ? QN : 0, quarter = (qi0 ? 2 : 0) + (qj0 ? 1 : 0);
    for (const st of STEPS) {
      const geo = terrainGeometry(td, W, heightFor, i0, j0, i1, j1, st, qi0, qj0);
      levels.push(packGeometry(geo)); yield 'terrain' + st;
    }
    out.chunks.push({ levels, quarter, cx: td.x0 + (j0 + j1) / 2 * HS, cz: td.z0 + (i0 + i1) / 2 * HS, lv: -1 });
  }
}

// The baked ground already contains the road colours. Keep the same 4 m
// perimeter samples even when the interior has just one 16 m level.
export function* simpleChunks(W, tx, tz, hbuf) {
  const H = new Float32Array(hbuf), NN = W.hn + 2 * W.hm;
  const td = { H, NN, x0: (tx - .5) * W.tile, z0: (tz - .5) * W.tile };
  const out = { chunks: [] };
  yield* terrainChunks(out, td, W, (i, j) => H[i * NN + j], true);
  return out;
}

export function* tileMeshes(td, W, focus) {
  const { H, NN } = td, T = W.tile, HS = W.hstep;
  const out = { chunks: [], roads: [], treeLods: [], buildingLods: [] };
  // near roads, the coarser terrain levels take the lowest height around each vertex, so a big coarse triangle can
  // never bulge up through a road the fine terrain was carved under
  const near = new Uint8Array(NN * NN);
  const markBox = (x0, x1, z0, z1) => {
    const j0 = Math.max(0, Math.floor((x0 - td.gx0) / HS)), j1 = Math.min(NN - 1, Math.ceil((x1 - td.gx0) / HS));
    const i0 = Math.max(0, Math.floor((z0 - td.gz0) / HS)), i1 = Math.min(NN - 1, Math.ceil((z1 - td.gz0) / HS));
    for (let i = i0; i <= i1; i++) near.fill(1, i * NN + j0, i * NN + j1 + 1);
  };
  for (const r of td.roads) for (let k = 0; k < r.n; k += 2) { const m = r.hw + 6; markBox(r.x[k] - m, r.x[k] + m, r.z[k] - m, r.z[k] + m); }
  for (const j of td.renderJunctions) {
    let a0 = Infinity, a1 = -Infinity, b0 = Infinity, b1 = -Infinity;
    for (const q of j.ring) { a0 = Math.min(a0, q[0]); a1 = Math.max(a1, q[0]); b0 = Math.min(b0, q[1]); b1 = Math.max(b1, q[1]); }
    markBox(a0 - 6, a1 + 6, b0 - 6, b1 + 6);
  }
  const dilated = st => {                    // any road-near vertex within st cells (box), separable
    const a = new Uint8Array(NN * NN), b = new Uint8Array(NN * NN);
    for (let i = 0; i < NN; i++) for (let j = 0; j < NN; j++) {
      if (!near[i * NN + j]) continue;
      a.fill(1, i * NN + Math.max(0, j - st), i * NN + Math.min(NN - 1, j + st) + 1);
    }
    for (let i = 0; i < NN; i++) for (let j = 0; j < NN; j++) {
      if (!a[i * NN + j]) continue;
      for (let q = Math.max(0, i - st); q <= Math.min(NN - 1, i + st); q++) b[q * NN + j] = 1;
    }
    return b;
  };
  const lowMask = {};
  for (const st of [2, 4, 8]) { lowMask[st] = dilated(st); yield 'roadmask'; }
  const heightFor = (gi, gj, st) => {         // gi, gj: height-grid indices (with margin)
    if (st === 1 || !lowMask[st][gi * NN + gj]) return H[gi * NN + gj];
    let h = Infinity;
    for (let q = Math.max(0, gi - st); q <= Math.min(NN - 1, gi + st); q++)
      for (let p = Math.max(0, gj - st); p <= Math.min(NN - 1, gj + st); p++) h = Math.min(h, H[q * NN + p]);
    return h;
  };
  yield* terrainChunks(out, td, W, heightFor, false);
  // lane counts and the signs file's stop lines, crossings and arrows, for the paint
  const strips = (td.sourcePaths || []).filter(p => p.pts.length > 1);
  if (strips.length === td.renderRoads.length) strips.forEach((p, i) => { td.renderRoads[i].lanes = p.lanes || 0; });
  tagPaint(td.renderRoads, td.signs?.paint, td.signs?.texts);
  const material = new THREE.MeshBasicMaterial();
  for (const batch of mergeRoadBatches(roadBatches(td.renderRoads))) {
    out.roads.push(packRoad(yield* placeRoadBlockSteps(td, material, batch, roadLODSteps)));
  }
  const junctions = drawnJunctions(td.renderRoads, td.renderJunctions);
  for (let k = 0; k < junctions.length; k += 300) {
    out.roads.push(packRoad(buildJunctions(junctions.slice(k, k + 300), material)));
    yield 'junctions';
  }
  // trees: 250 m chunks, near (full) and far (simple) versions
  const trees = td.trees, nT = td.treeCount, CH = 250, NC = Math.ceil(T / CH), buckets = new Map(), wild = td.plantedFrom ?? nT;
  for (let t = 0; t < wild; t++) {
    const cx = Math.min(NC - 1, Math.floor((trees[t * 4] - td.x0) / CH)), cz = Math.min(NC - 1, Math.floor((trees[t * 4 + 1] - td.z0) / CH));
    const k = (cz * NC + cx) * 2 + trees[t * 4 + 3]; let l = buckets.get(k); if (!l) buckets.set(k, l = []); l.push(t);
  }
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), sc = new THREE.Vector3(), tp = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  let seed = 1 + Math.abs(td.tx * 7919 + td.tz * 104729);
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  const treeMats = new Float32Array(nT * 16);
  out.treeSlots = new Int32Array(nT * 2).fill(-1); // tree index -> chunk index, instance slot
  for (const [k, list] of buckets) {
    const broad = k % 2 === 1, cell = (k / 2) | 0;
    const matrices = new Float32Array(list.length * 16), colors = new Float32Array(list.length * 3);
    list.forEach((t, n) => {
      out.treeSlots[t * 2] = out.treeLods.length; out.treeSlots[t * 2 + 1] = n;
      const x = trees[t * 4], z = trees[t * 4 + 1], h = trees[t * 4 + 2];
      const w = broad ? h * (0.55 + rnd() * 0.2) : h * (0.24 + rnd() * 0.08);
      q.setFromAxisAngle(up, rnd() * Math.PI * 2);
      m4.compose(tp.set(x, td.terrainAt(x, z) - 0.3, z), q, sc.set(w, h, w));
      m4.toArray(matrices, n * 16); m4.toArray(treeMats, t * 16);
      rnd(); rnd();                             // unused numbers: without them every tree's width and turn would change
      treeCode(x, z, h, broad, colors, n * 3);
    });
    out.treeLods.push({ broad, matrices, colors, cx: td.x0 + (cell % NC + 0.5) * CH, cz: td.z0 + (((cell / NC) | 0) + 0.5) * CH });
    yield 'trees';
  }
  // the campus trees with a shape of their own (campusplan.js): one bunch per kind, already in their real colours
  for (const leafy of [0, 1]) {
    const list = Array.from({ length: nT - wild }, (_, i) => wild + i).filter(t => trees[t * 4 + 3] === leafy); if (!list.length) continue;
    const matrices = new Float32Array(list.length * 16), mean = k => list.reduce((s, t) => s + trees[t * 4 + k], 0) / list.length;
    list.forEach((t, n) => {
      out.treeSlots[t * 2] = out.treeLods.length; out.treeSlots[t * 2 + 1] = n;
      const x = trees[t * 4], z = trees[t * 4 + 1], h = trees[t * 4 + 2], w = h * (1 + 0.12 * Math.sin(x * 2.1 + z));
      m4.compose(tp.set(x, td.terrainAt(x, z) - 0.1, z), q.setFromAxisAngle(up, x * 1.3 + z), sc.set(w, h, w));
      m4.toArray(matrices, n * 16); m4.toArray(treeMats, t * 16);
    });
    out.treeLods.push({ planted: true, broad: leafy === 1, matrices, colors: new Float32Array(list.length * 3).fill(1), cx: mean(0), cz: mean(1) });
  }
  out.treeMats = treeMats;
  const roads = roadContext(td.renderRoads), street = streetGrid(td.renderRoads), roleOf = farmFinder(td.buildings, street), tops = roofTops(td, street, roleOf);
  let planned = 0; const names = [];           // names over the shops (townfronts.js)
  for (const cell of townBlocks(td.buildings, focus)) {
    const near = [], far = [];
    for (const b of cell.buildings) {
      const plan = planFootprint(b, roads); tops.add(b, plan);
      const meshes = footprintMeshes(plan, td.terrainAt, street, roleOf(b));
      if (meshes) { near.push(meshes.near); far.push(meshes.far); if (meshes.signs) names.push(...meshes.signs); }
      if (++planned % 8 === 0) yield 'buildings';
    }
    const nearG = mergeBlock(near), farG = mergeBlock(far);
    if (!nearG || !farG) { nearG?.dispose(); farG?.dispose(); continue; }
    const casts = cell.buildings.some(b => b.store) ? shadowFirst(nearG) : undefined;
    out.buildingLods.push({ near: packGeometry(nearG), far: packGeometry(farG), cx: cell.cx, cz: cell.cz, casts });
    yield 'buildings';
  }
  out.props = dropProps(placeProps({ paths: td.sourcePaths, junctions: td.renderJunctions, buildings: td.buildings },
    td.terrainAt, tops.of, tops.eaves), td.signs?.paint.off);
  out.props.stops.push(...stopSigns(td.signs?.paint.s));
  yield 'props';
  out.signs = signBlocks(td.signs?.paint.s, td.signs?.texts, td.terrainAt, names).map(b => ({ ...b, geometry: packGeometry(b.geometry) }));
  yield 'props';
  return out;
}
