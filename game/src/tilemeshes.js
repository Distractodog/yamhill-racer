// Module workers do not inherit the document import map. Use the same vendored Three URL.
import * as THREE from '../vendor/three/three.module.js';
import { REAL } from './look/look.js';
import { shareCorners } from './look/roadkinds.js';
import { mergeGeometries } from '../vendor/three/addons/utils/BufferGeometryUtils.js';
import { treeCode } from './treeshapes.js';
import { terrainGeometry, TERRAIN_CHUNK, TERRAIN_STEPS } from './terrainmesh.js';
import { FAR_AT as ROAD_FAR_AT, roadLODSteps, roadBatches, drawnJunctions, buildJunctions } from './roads.js';
import { mergeRoadBatches, placeRoadBlockSteps } from './meshmerge.js';
import { clearGates, yardSites } from './look/yards.js';
import { placeProps } from './props.js';
import { riverDetail } from './riverdetail.js';
import { flatNormals, waterInput, waterMesh } from './watermesh.js';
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
// once: the arrays are let go when the graphics card has them (phones; world.js forget)
function letGo() { this.array = null; }
export function restoreGeometry({ attributes, index, sphere }, once = false) {
  const g = new THREE.BufferGeometry();
  for (const [name, args] of Object.entries(attributes)) g.setAttribute(name, new THREE.BufferAttribute(...args));
  if (index) g.setIndex(new THREE.BufferAttribute(index, 1));
  if (once) for (const a of [...Object.values(g.attributes), g.index]) a?.onUpload(letGo);
  if (sphere) g.boundingSphere = new THREE.Sphere(new THREE.Vector3().fromArray(sphere[0]), sphere[1]);
  return g;
}
// Phones (W.lite): the same triangles with every shared corner kept once and 2-byte colours, a third of the bytes.
function weld(g) {
  const P = g.attributes.position.array, C = g.attributes.color.array, n = P.length / 3;
  let size = 1024; while (size < n * 2) size *= 2;
  const slots = new Int32Array(size).fill(-1), bits = new Int32Array(P.buffer, P.byteOffset, P.length), first = new Uint32Array(n), index = new Uint32Array(n);
  const colour = new Uint16Array(n * 4); let m = 0;
  for (let i = 0; i < n; i++) {
    const a = i * 3, r = Math.round(Math.min(1, C[a]) * 65535), v = Math.round(Math.min(1, C[a + 1]) * 65535), b = Math.round(Math.min(1, C[a + 2]) * 65535);
    let h = Math.imul(bits[a], 73856093) ^ Math.imul(bits[a + 1], 19349663) ^ Math.imul(bits[a + 2], 83492791) ^ Math.imul(r + v * 7 + b * 31, 2654435761); h = (h ^ h >>> 15) & size - 1;
    for (;; h = h + 1 & size - 1) {
      const k = slots[h]; if (k < 0) break;
      const f = first[k] * 3, c = k * 4;
      if (bits[f] === bits[a] && bits[f + 1] === bits[a + 1] && bits[f + 2] === bits[a + 2] && colour[c] === r && colour[c + 1] === v && colour[c + 2] === b) break;
    }
    if (slots[h] < 0) { const c = m * 4; slots[h] = m; first[m] = i; colour[c] = r; colour[c + 1] = v; colour[c + 2] = b; colour[c + 3] = 65535; m++; }
    index[i] = slots[h];
  }
  const position = new Float32Array(m * 3); for (let k = 0, o = 0; k < m; k++) { const f = first[k] * 3; position[o++] = P[f]; position[o++] = P[f + 1]; position[o++] = P[f + 2]; }
  const out = new THREE.BufferGeometry(); out.boundingSphere = g.boundingSphere;
  out.setAttribute('position', new THREE.BufferAttribute(position, 3)); out.setAttribute('color', new THREE.BufferAttribute(colour.slice(0, m * 4), 4, true));
  out.setIndex(new THREE.BufferAttribute(m < 65536 ? new Uint16Array(index) : index, 1)); return out;
}
// ... and a junction is drawn with the nearest block of roads, not all of a tile's at any distance.
function joinJunctions(lods, junctions, material) {
  const own = lods.map(() => []);
  for (const j of junctions) {
    let best = 0, d = Infinity;
    lods.forEach((l, i) => { const q = Math.hypot(l.position.x - j.c[0], l.position.z - j.c[1]); if (q < d) { d = q; best = i; } });
    own[best].push(j);
  }
  lods.forEach((lod, i) => lod.levels.forEach(({ object }, far) => {
    const parts = [object.geometry]; if (own[i].length) parts.push(buildJunctions(own[i], material, far > 0).geometry);
    const joined = parts.length > 1 ? mergeGeometries(parts) : parts[0]; joined.computeBoundingSphere(); object.geometry = weld(joined);
  }));
}
function packRoad(o) {
  return { position: o.position.toArray(), geometry: o.geometry && packGeometry(REAL && o.geometry.attributes.lane && !o.geometry.index ? shareCorners(o.geometry) : o.geometry),
    distances: o.levels?.map(l => l.distance), children: (o.levels ? o.levels.map(l => l.object) : o.children).map(packRoad) };
}
// phone: { roadNear, roadFar } moves the change to the plain version closer and ends the road at roadFar (graphics.js PHONE)
export function restoreRoad(r, material, phone = null) {
  const o = r.geometry ? new THREE.Mesh(restoreGeometry(r.geometry, !!phone), material) : r.distances ? new THREE.LOD() : new THREE.Group();
  o.position.fromArray(r.position);
  if (r.geometry) o.receiveShadow = true;
  r.children.forEach((child, i) => {
    const m = restoreRoad(child, material, phone);
    if (r.distances) o.addLevel(m, r.distances[i] && phone ? r.distances[i] - ROAD_FAR_AT + phone.roadNear : r.distances[i]); else o.add(m);
  });
  if (phone && r.distances) o.addLevel(new THREE.Object3D(), Math.max(...r.distances) - ROAD_FAR_AT + phone.roadFar);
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

// Phones keep the detailed houses of the nearest blocks only: the tile brings the plain ones and which buildings (ids)
// stand in each block, and world.js makes a block's detailed ones when the vehicle comes near.
const housesOf = td => td.buildings.filter(b => !b.campusPart).map(b => b.landmarkPart ? { pts: b.pts, landmarkPart: true } : b);
export function* nearHouses(td, ids) {
  let c = td.houseContext;
  if (!c) {
    const list = housesOf(td), roads = roadContext(td.renderRoads); yield;
    const street = streetGrid(td.renderRoads); yield;
    c = td.houseContext = { list, roads, street, roleOf: farmFinder(list, street) }; yield;
  }
  const near = []; let stores = false;
  for (const id of ids) {
    const b = c.list[id], meshes = footprintMeshes(planFootprint(b, c.roads), td.terrainAt, c.street, c.roleOf(b));
    if (meshes) { near.push(meshes.near); meshes.far?.dispose(); stores ||= !!b.store; }
    yield;
  }
  const g = mergeBlock(near); if (!g) return null;
  yield;
  const casts = stores ? shadowFirst(g) : undefined;
  return { geometry: restoreGeometry(packGeometry(g), true), casts };
}

function closeBlock(buildings, order) {
  let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
  for (const b of buildings) for (const [x, z] of b.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  return { ids: buildings.map(b => order.get(b)), box: [x0, z0, x1, z1] };
}

export function* tileMeshes(td, W, focus) {
  const { H, NN } = td, T = W.tile, HS = W.hstep; td.lite = W.lite;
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
  const water = waterMesh(td.water === undefined ? waterInput(td, W) : td.water, td, W);
  if (water) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(water, 3));
    const sky=new Uint8Array(water.length/3).fill(255);
    for (const [cx,cz,u,v,m] of td.channel?.pipes || []) for (let i=0;i<water.length;i+=3) {
      const x=water[i]-cx, z=water[i+2]-cz;
      if (Math.abs(z*u-x*v)>3) continue;
      const depth=m-Math.abs(x*u+z*v);
      if (depth>0) sky[i/3]=255-Math.min(245,Math.round(100*depth));
    }
    g.setAttribute('riverSky',new THREE.BufferAttribute(sky,1,true));
    g.setAttribute('normal', new THREE.BufferAttribute(flatNormals(water), 3)); g.computeBoundingSphere(); out.water = packGeometry(g);
  }
  yield 'water';
  // lane counts and the signs file's stop lines, crossings and arrows, for the paint
  const strips = (td.sourcePaths || []).filter(p => p.pts.length > 1);
  if (strips.length === td.renderRoads.length) strips.forEach((p, i) => { td.renderRoads[i].lanes = p.lanes || 0; });
  tagPaint(td.renderRoads, td.signs?.paint, td.signs?.texts);
  // Matching the corners also marks the ends where worn snow meets a junction.
  let junctions = drawnJunctions(td.renderRoads, td.renderJunctions);
  const material = new THREE.MeshBasicMaterial();
  const blocks = [];
  for (const batch of mergeRoadBatches(roadBatches(td.renderRoads))) {
    const block = yield* placeRoadBlockSteps(td, material, batch, roadLODSteps);
    if (W.lite) blocks.push(block); else out.roads.push(packRoad(block));
  }
  if (blocks.length) { joinJunctions(blocks, junctions, material); junctions = []; out.roads.push(...blocks.map(packRoad)); yield 'junctions'; }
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
  const ids = W.lite && new Map(td.buildings.filter(b => !b.campusPart).map((b, i) => [b, i]));
  const order = REAL && !W.lite && new Map(td.buildings.map((b, i) => [b, i]));      // (look/closetown.js: which houses a block holds, and where)
  if (order) street.occupied = yardSites(td.buildings);
  let planned = 0; const names = [];           // names over the shops (townfronts.js)
  for (const cell of townBlocks(td.buildings, focus)) {
    const near = [], far = [];
    if (order) street.paving = [];
    for (const b of cell.buildings) {
      const plan = planFootprint(b, roads); tops.add(b, plan);
      const meshes = footprintMeshes(plan, td.terrainAt, street, roleOf(b));
      if (meshes) { near.push(meshes.near); far.push(meshes.far); if (meshes.signs) names.push(...meshes.signs); }
      if (++planned % 8 === 0) yield 'buildings';
    }
    if (ids) {
      near.forEach(g => g?.dispose()); const farG = mergeBlock(far);
      if (farG) out.buildingLods.push({ ids: cell.buildings.map(b => ids.get(b)), far: packGeometry(farG), cx: cell.cx, cz: cell.cz });
      yield 'buildings'; continue;
    }
    const nearG = mergeBlock(near), farG = mergeBlock(far);
    if (!nearG || !farG) { nearG?.dispose(); farG?.dispose(); continue; }
    const casts = cell.buildings.some(b => b.store) ? shadowFirst(nearG) : undefined;
    out.buildingLods.push({ near: packGeometry(nearG), far: packGeometry(farG), cx: cell.cx, cz: cell.cz, casts, ...(order && { close: { ...closeBlock(cell.buildings, order), paving: street.paving } }) });
    yield 'buildings';
  }
  out.props = dropProps(placeProps({ paths: td.sourcePaths, junctions: td.renderJunctions, buildings: td.buildings },
    td.terrainAt, tops.of, tops.eaves), td.signs?.paint.off);
  if (order) out.props.fences = clearGates(out.props.fences, out.buildingLods);
  out.props.stops.push(...stopSigns(td.signs?.paint.s));
  yield 'props';
  out.signs = signBlocks(td.signs?.paint.s, td.signs?.texts, td.terrainAt, names).map(b => ({ ...b, geometry: packGeometry(b.geometry) }));
  yield 'props';
  if (td.channel) yield* riverDetail(td,out,packGeometry);
  return out;
}
