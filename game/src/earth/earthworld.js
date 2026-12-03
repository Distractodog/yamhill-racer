// A drivable area anywhere on Earth, built in the player's browser from free worldwide data (earthsource.js).
// createEarthWorld returns a world with the same query interface the vehicles use on Yamhill (data.js makeWorld,
// space/planetworld.js), plus group / update(cameraPos) / spawnPoint() / credits / dispose(). Cells (CELL m) stream
// around the player: built in a module worker when possible, nearest first plus ahead along the velocity (at aircraft
// speed the cells under the next 14 s of track first, more builds at once; wanted cells are never dropped); 5×5 shown,
// fine mesh on the 3×3 nearest, built cells cached in memory. Yamhill's world is untouched.
import * as THREE from 'three';
import { trunkRadius, BRIDGE_CLIMB } from '../data.js';
import { CELL, REACH, makeFrame, cellOf } from './geo.js';
import { createEarthSource, CREDITS, URLS } from './earthsource.js';
import { buildCell, gridHeight, deckHeight, S, N, NR, SR, NB, BUCKET, hash, linear } from './cellbuild.js';

export { CREDITS, URLS };
const V = N + 1, SHOW = 2, FINE = 1, DROP = 3, KEEP = 36, AHEAD_S = 6;
// fast (aircraft): the cells along the next LOOK_S s of the track come first, with more builds at once
const MAX_BUILDS = 2, FAST_BUILDS = 4, FAST = 120, LOOK_S = 14, TELEPORT = 3000;
const EMPTY = Object.freeze([]), absent = () => -Infinity, zero = () => 0, no = () => false;
const key = (ci, cj) => (ci + 512) * 1024 + (cj + 512);
const inReach = (ci, cj) => Math.abs(ci * CELL) <= REACH && Math.abs(cj * CELL) <= REACH;

// shared render resources
let shared = null;
function sharedAssets() {
  if (shared) return shared;
  const tree = (crown, trunkH, rgb) => {
    const parts = [[crown, rgb], [new THREE.CylinderGeometry(0.03, 0.045, trunkH, 5).translate(0, trunkH / 2, 0), linear(0x5a4632)]];
    const pos = [], nor = [], col = [];
    for (const [g, c] of parts) {
      const n = g.index ? g.toNonIndexed() : g.clone(); n.computeVertexNormals();
      pos.push(...n.attributes.position.array); nor.push(...n.attributes.normal.array);
      for (let i = 0; i < n.attributes.position.count; i++) col.push(...c);
      g.dispose(); n.dispose();
    }
    const out = new THREE.BufferGeometry();
    out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    out.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    return out;
  };
  shared = {
    conifer: tree(new THREE.ConeGeometry(0.26, 0.82, 6).translate(0, 0.59, 0), 0.25, linear(0x35552e)),
    broad: tree(new THREE.IcosahedronGeometry(0.34, 0).translate(0, 0.62, 0), 0.35, linear(0x4d7134)),
    ground: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    roads: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    buildings: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    trees: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    water: new THREE.MeshLambertMaterial({ color: 0x3d6e86, transparent: true, opacity: 0.82, depthWrite: false }),
  };
  return shared;
}

function geometry(m) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  if (m.normal) g.setAttribute('normal', new THREE.BufferAttribute(m.normal, 3));
  else g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(m.position.length).fill(0).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
  if (m.color) g.setAttribute('color', new THREE.BufferAttribute(m.color, 3));
  if (m.uv) g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2));
  if (m.index) g.setIndex(new THREE.BufferAttribute(m.index, 1));
  g.computeBoundingSphere();
  return g;
}

// three.js objects for a built cell (positions are relative to the cell origin, so GPU floats stay small)
function cellGroup(c, texture) {
  const A = sharedAssets(), group = new THREE.Group(), disposables = [];
  group.name = `earth-cell-${c.ci}_${c.cj}`; group.position.set(c.x0, 0, c.z0);
  let ground = A.ground;
  if (texture) {
    const tex = new THREE.Texture(texture);
    tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.anisotropy = 4; tex.needsUpdate = true;
    ground = new THREE.MeshLambertMaterial({ map: tex, flatShading: true });
    disposables.push(tex, ground, { dispose: () => texture.close?.() });
  }
  const mesh = (m, mat, name) => {
    if (!m.position.length) return null;
    const g = geometry(m), o = new THREE.Mesh(g, mat); o.name = name; disposables.push(g);
    o.receiveShadow = true; group.add(o); return o;
  };
  const fine = mesh(c.meshes.fine, ground, 'earth-ground');
  const coarse = mesh(c.meshes.coarse, ground, 'earth-ground-far');
  mesh(c.meshes.roads, A.roads, 'earth-roads');
  if (c.meshes.bridges) mesh(c.meshes.bridges, A.roads, 'earth-bridges');
  const b = mesh(c.meshes.buildings, A.buildings, 'earth-buildings'); if (b) b.castShadow = true;
  mesh(c.meshes.water, A.water, 'earth-water');
  const n = c.trees.length / 4, counts = [0, 0];
  for (let i = 0; i < n; i++) counts[c.trees[i * 4 + 3] ? 1 : 0]++;
  const inst = [A.conifer, A.broad].map((g, k) => {
    if (!counts[k]) return null;
    const o = new THREE.InstancedMesh(g, A.trees, counts[k]); o.name = 'earth-trees'; o.castShadow = true;
    group.add(o); return o;
  });
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), p = new THREE.Vector3(), s = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  const at = [0, 0];
  for (let i = 0; i < n; i++) {
    const x = c.trees[i * 4], z = c.trees[i * 4 + 1], h = c.trees[i * 4 + 2], k = c.trees[i * 4 + 3] ? 1 : 0;
    q.setFromAxisAngle(up, hash(Math.round(x), Math.round(z), 11) * Math.PI * 2);
    inst[k].setMatrixAt(at[k]++, m4.compose(p.set(x - c.x0, c.treeY[i] - 0.2, z - c.z0), q, s.setScalar(h)));
  }
  for (const o of inst) if (o) { o.instanceMatrix.needsUpdate = true; o.computeBoundingSphere(); }
  return { group, fine, coarse, dispose() { for (const d of disposables) d.dispose(); } };
}

export async function createEarthWorld(options) {
  const { lat, lon, name = '', fetchImpl = globalThis.fetch.bind(globalThis), decodeImage, imagery = true, log = console.warn } = options;
  const frame = makeFrame(lat, lon);
  const useWorker = options.useWorker ?? (typeof Worker !== 'undefined' && !('fetchImpl' in options));
  const group = new THREE.Group(); group.name = 'earth-world';
  const cells = new Map();            // key → { ci, cj, state: 'queued'|'building'|'ready', data, view, waiters }
  let source = null, worker = null, nextId = 1; const jobs = new Map();

  // ---------------------------------------------------------------- building (worker, else this thread)
  function inline() {
    source ??= createEarthSource({ frame, fetchImpl, decodeImage, imagery, log });
    return source;
  }
  if (useWorker) {
    try {
      worker = new Worker(new URL('./earthworker.js', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data: m }) => {
        const job = jobs.get(m.id); if (!job) return;
        jobs.delete(m.id);
        if (m.type === 'cell') job.resolve({ cell: m.cell, texture: m.texture }); else job.reject(new Error(m.message));
      };
      worker.onerror = e => {
        // a worker that can't load (old browser, blocked module worker): build here instead
        log(`earth: worker failed (${e?.message || 'error'}), building on the main thread`);
        e?.preventDefault?.(); worker?.terminate(); worker = null;
        for (const [, job] of jobs) inline().buildCellData(job.ci, job.cj).then(job.resolve, job.reject);
        jobs.clear();
      };
      worker.postMessage({ type: 'init', lat, lon, imagery });
    } catch (e) { worker = null; log(`earth: no module worker (${e?.message || e})`); }
  }
  function requestBuild(ci, cj) {
    if (!worker) return inline().buildCellData(ci, cj);
    return new Promise((resolve, reject) => {
      const id = nextId++; jobs.set(id, { resolve, reject, ci, cj });
      worker.postMessage({ type: 'build', id, ci, cj });
    });
  }

  let building = 0, queue = [], disposed = false;
  function finish(c, data, texture) {
    c.state = 'ready'; c.data = data; c.used = performance.now();
    const t0 = performance.now();
    try { c.view = cellGroup(data, texture); data.meshMs = performance.now() - t0; } catch (e) { log(`earth: cell mesh ${c.ci},${c.cj}: ${e?.message || e}`); c.view = null; }
    for (const w of c.waiters) w(c); c.waiters.length = 0;
    tiles.set(c.k, { ci: c.ci, cj: c.cj });
    replan = true;
  }
  function start(c) {
    c.state = 'building'; building++;
    requestBuild(c.ci, c.cj).then(({ cell, texture }) => {
      building--; if (disposed) { texture?.close?.(); return; }
      finish(c, cell, texture);
      pump();
    }, e => {
      // never leave a hole: a flat cell at the last known ground level
      building--; if (disposed) return;
      log(`earth: cell ${c.ci},${c.cj} failed (${e?.message || e}), flat fallback`);
      const y = lastCell ? lastCell.data.H[lastCell.data.H.length >> 1] : 0;
      finish(c, buildCell({ ci: c.ci, cj: c.cj, sample: () => y, tiles: [] }), null);
      pump();
    });
  }
  function pump() { const max = Math.hypot(vx, vz) > FAST ? FAST_BUILDS : MAX_BUILDS; while (building < max && queue.length) start(queue.shift()); }
  function ensure(ci, cj) {
    const k = key(ci, cj); let c = cells.get(k);
    if (!c) cells.set(k, c = { k, ci, cj, state: 'new', data: null, view: null, waiters: [], used: 0 });
    return c;
  }

  // ---------------------------------------------------------------- streaming
  const tiles = new Map();            // loaded cells (light records; roofs.js only reads .size / .buildings)
  let pci = NaN, pcj = NaN, aci = NaN, acj = NaN, replan = true;
  let lx = NaN, lz = NaN, lt = 0, vx = 0, vz = 0;
  function plan(x, z) {
    const ax = x + Math.max(-2 * CELL, Math.min(2 * CELL, vx * AHEAD_S)), az = z + Math.max(-2 * CELL, Math.min(2 * CELL, vz * AHEAD_S));
    const want = new Map();
    const add = (ci, cj, d) => { if (!inReach(ci, cj)) return; const k = key(ci, cj); if (!(want.get(k) <= d)) want.set(k, d); };
    for (let dj = -SHOW; dj <= SHOW; dj++) for (let di = -SHOW; di <= SHOW; di++) {
      const ci = pci + di, cj = pcj + dj;
      add(ci, cj, Math.hypot(ci * CELL - x, cj * CELL - z));
    }
    const [bi, bj] = cellOf(ax, az);
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
      const ci = bi + di, cj = bj + dj;
      add(ci, cj, 0.6 * Math.hypot(ci * CELL - ax, cj * CELL - az));
    }
    // the cells under the track ahead, nearest first, ahead of everything to the side
    const speed = Math.hypot(vx, vz);
    if (speed > 5) {
      const T = speed > FAST ? LOOK_S : AHEAD_S, dt = CELL / 4 / speed;
      for (let t = 0; t <= T; t += dt) {
        const [ci, cj] = cellOf(x + vx * t, z + vz * t);
        add(ci, cj, 0.25 * speed * t);
      }
    }
    queue = [];
    for (const [k, d] of want) {
      const c = ensure((k >> 10) - 512, (k & 1023) - 512);
      if (c.state === 'new' || c.state === 'queued') { c.state = 'queued'; c.prio = d; queue.push(c); }    }
    for (const c of cells.values()) if (c.state === 'queued' && !want.has(c.k)) c.state = 'new';
    queue.sort((a, b) => a.prio - b.prio);
    // show / hide / level of detail; drop the far cache
    const ready = [];
    for (const c of cells.values()) {
      if (c.state !== 'ready') continue;
      const d = Math.max(Math.abs(c.ci - pci), Math.abs(c.cj - pcj));
      if (c.view) {
        const show = d <= SHOW;
        if (show && !c.view.group.parent) group.add(c.view.group); else if (!show && c.view.group.parent) group.remove(c.view.group);
        if (c.view.fine) c.view.fine.visible = d <= FINE || !c.view.coarse;
        if (c.view.coarse) c.view.coarse.visible = !(d <= FINE);
      }
      if (d <= SHOW) c.used = performance.now();
      if (d > DROP && !want.has(c.k)) ready.push(c);
    }
    if (tiles.size > KEEP) {
      ready.sort((a, b) => a.used - b.used);
      for (const c of ready.slice(0, tiles.size - KEEP)) {
        c.view?.dispose(); if (c.view?.group.parent) group.remove(c.view.group);
        cells.delete(c.k); tiles.delete(c.k); if (lastCell === c) lastCell = null; if (cache === c) cache = null;
      }
    }
    pump();
  }
  function update(p) {
    if (disposed || !p) return;
    try {
      const x = p.x, z = p.z, now = performance.now();
      if (Number.isFinite(lx) && now > lt) {
        const dt = (now - lt) / 1000;
        if (dt > 0.05) {
          const k = Math.min(1, dt / 0.5);
          if (Math.hypot(x - lx, z - lz) > TELEPORT) vx = vz = 0;   // placed somewhere else: no velocity
          else { vx += ((x - lx) / dt - vx) * k; vz += ((z - lz) / dt - vz) * k; }
          lx = x; lz = z; lt = now;
        }
      } else { lx = x; lz = z; lt = now; }
      const [ci, cj] = cellOf(x, z);
      const look = Math.hypot(vx, vz) > FAST ? LOOK_S : AHEAD_S, [ai, aj] = cellOf(x + vx * look, z + vz * look);
      if (ci !== pci || cj !== pcj || ai !== aci || aj !== acj || replan) {
        pci = ci; pcj = cj; aci = ai; acj = aj; replan = false;
        plan(x, z);
      }
    } catch (e) { log(`earth: update ${e?.message || e}`); }
  }

  // ---------------------------------------------------------------- queries (the vehicle physics contract)
  let cache = null, lastCell = null;
  function cellAt(x, z) {
    if (cache && x >= cache.data.x0 && x < cache.data.x0 + CELL && z >= cache.data.z0 && z < cache.data.z0 + CELL) return cache;
    const c = cells.get(key(...cellOf(x, z)));
    if (c?.state === 'ready') { cache = lastCell = c; return c; }
    return null;
  }
  // unloaded ground holds the nearest edge of the last loaded cell (the vehicles also hold their last loaded spot)
  function terrainAt(x, z) {
    const c = cellAt(x, z) || lastCell; if (!c) return 0;
    return gridHeight(c.data.H, V, c.data.x0, c.data.z0, S, x, z);
  }
  // the ground the vehicles ride: terrain, or a bridge deck within reach of y
  function heightAt(x, z, y) {
    const c = cellAt(x, z) || lastCell; if (!c) return 0;
    const g = gridHeight(c.data.H, V, c.data.x0, c.data.z0, S, x, z);
    if (!c.data.decks?.length || c !== cache) return g;
    const k = Math.min(NB - 1, Math.max(0, Math.floor((x - c.data.x0) / BUCKET))), j = Math.min(NB - 1, Math.max(0, Math.floor((z - c.data.z0) / BUCKET)));
    return Math.max(g, deckHeight(c.data.decks, c.data.deckIndex, j * NB + k, x, z, y ?? Infinity, BRIDGE_CLIMB));
  }
  function normalAt(x, z, out = new THREE.Vector3(), y) {
    const c = cellAt(x, z) || lastCell; if (!c) return out.set(0, 1, 0);
    const h0 = c.data.decks?.length && c === cache ? heightAt(x, z, y) : -Infinity;
    if (h0 > terrainAt(x, z) + 0.01) {
      // on a bridge deck: its own slope (a probe past the deck edge counts as level)
      const e = 0.5, at = (px, pz) => { const h = heightAt(px, pz, y); return h < h0 - 0.3 ? h0 : h; };
      return out.set(at(x - e, z) - at(x + e, z), 2 * e, at(x, z - e) - at(x, z + e)).normalize();
    }
    const { H, x0, z0 } = c.data;
    const fx = Math.min(Math.max((x - x0) / S, 0), N - 1e-6), fz = Math.min(Math.max((z - z0) / S, 0), N - 1e-6);
    const ix = Math.floor(fx), iz = Math.floor(fz), i = iz * V + ix, b = H[i + 1], cc = H[i + V];
    if (fx - ix + fz - iz <= 1) { const a = H[i]; return out.set((a - b) / S, 1, (a - cc) / S).normalize(); }
    const d = H[i + V + 1]; return out.set((cc - d) / S, 1, (b - d) / S).normalize();
  }
  function surfaceAt(x, z) {
    const c = cellAt(x, z); if (!c) return 0;
    const k = Math.min(NR - 1, Math.floor((x - c.data.x0) / SR)), j = Math.min(NR - 1, Math.floor((z - c.data.z0) / SR));
    return c.data.surf[j * NR + k];
  }
  function waterLevelAt(x, z) {
    const c = cellAt(x, z); if (!c) return -Infinity;
    const k = Math.min(N - 1, Math.floor((x - c.data.x0) / S)), j = Math.min(N - 1, Math.floor((z - c.data.z0) / S));
    const w = c.data.water[j * N + k]; return w === w ? w : -Infinity;
  }
  // calls fn(cellRecord, bucket) for the buckets of loaded cells overlapping the square (x ± r, z ± r)
  function buckets(x, z, r, fn) {
    const [a0, b0] = cellOf(x - r, z - r), [a1, b1] = cellOf(x + r, z + r);
    for (let cj = b0; cj <= b1; cj++) for (let ci = a0; ci <= a1; ci++) {
      const c = cells.get(key(ci, cj)); if (c?.state !== 'ready') continue;
      const { x0, z0 } = c.data, clamp = v => Math.min(NB - 1, Math.max(0, Math.floor(v / BUCKET)));
      const k0 = clamp(x - r - x0), k1 = clamp(x + r - x0), j0 = clamp(z - r - z0), j1 = clamp(z + r - z0);
      if (x + r < x0 || x - r >= x0 + CELL || z + r < z0 || z - r >= z0 + CELL) continue;
      for (let j = j0; j <= j1; j++) for (let k = k0; k <= k1; k++) fn(c, j * NB + k);
    }
  }
  function treesNear(x, z, r, cb) {
    buckets(x, z, r, (c, bi) => {
      const { trees, treeIndex: { start, items } } = c.data;
      for (let n = start[bi]; n < start[bi + 1]; n++) {
        const t = items[n], h = trees[t * 4 + 2], broad = trees[t * 4 + 3];
        cb(trees[t * 4], trees[t * 4 + 1], trunkRadius(h, broad), h, broad, c.k * 4096 + t);
      }
    });
  }
  const _b = [], _seen = new Set();
  function buildingsNear(x, z, r = 40) {
    _b.length = 0; _seen.clear();
    buckets(x, z, r, (c, bi) => {
      const { buildings, buildingIndex: { start, items } } = c.data;
      for (let n = start[bi]; n < start[bi + 1]; n++) { const b = buildings[items[n]]; if (!_seen.has(b)) { _seen.add(b); _b.push(b); } }
    });
    return _b;
  }
  const RANK = { 3: 0, 4: 300, 2: 600 };
  // nearest road point to (x, z) among loaded cells, asphalt preferred → [x, z, yaw] or null
  function roadNear(x, z, radius = 3000) {
    let best = null, bd = Infinity;
    for (const c of cells.values()) {
      if (c.state !== 'ready') continue;
      for (const r of c.data.roads) {
        const P = r.pts;
        for (let i = 0; i + 1 < P.length; i++) {
          const [ax, az] = P[i], [bx, bz] = P[i + 1], dx = bx - ax, dz = bz - az, L2 = dx * dx + dz * dz;
          if (L2 < 1e-6) continue;
          const t = Math.max(0.2, Math.min(0.8, ((x - ax) * dx + (z - az) * dz) / L2));
          const px = ax + dx * t, pz = az + dz * t, d = Math.hypot(px - x, pz - z) + RANK[r.cls] + (r.w < 5 ? 100 : 0);
          if (d < bd && Math.hypot(px - x, pz - z) <= radius) { bd = d; best = [px, pz, Math.atan2(dx, dz)]; }
        }
      }
    }
    return best;
  }
  function spawnPoint() {
    const p = roadNear(0, 0) || [0, 0, 0];
    world.spawn = [p[0], p[1]];
    return p;
  }
  function placeOn(x0, z0, cls, radius = 150) {
    const r = roadNear(x0, z0, radius);
    if (r && (cls === undefined || surfaceAt(r[0], r[1]) === cls)) return r;
    return [x0, z0, 0];
  }

  const world = {
    name, lat, lon, frame, group, credits: CREDITS, isEarth: true,
    update, spawnPoint, placeOn,
    heightAt, terrainAt, groundAt: heightAt, baseHeightAt: terrainAt,
    normalAt, surfaceAt,
    // the bare ground's slope (steepterrain.js); none on a bridge deck, like Yamhill's road overlays
    terrainNormalAt: (x, z, out, y) => (heightAt(x, z, y) > terrainAt(x, z) + 0.01 ? null : normalAt(x, z, out, y)), waterLevelAt, treesNear, buildingsNear,
    overlayAt: absent, roofAt: absent, roofUnder: absent, onRoof: no, recentRoof: no, roofGrip: () => 1,
    rampAt: zero, ramps: EMPTY, setRamps() {}, setFixedRamps() {}, breakTree: no, collideRaceBarriers: zero, setRaceBarriers() {},
    // true once the cell under (x, z) is built: its heights for physics, its meshes made (shown on the next update)
    loadedAt: (x, z) => !!cellAt(x, z)?.data?.H, has: (ci, cj) => cells.get(key(ci, cj))?.state === 'ready',
    // the cell under (x, z) and its 8 neighbours (inside the playable square) are built
    readyAround(x, z) {
      const [ci, cj] = cellOf(x, z);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (inReach(ci + di, cj + dj) && cells.get(key(ci + di, cj + dj))?.state !== 'ready') return false;
      }
      return true;
    },
    mapContains: (x, z, margin = 0) => Math.abs(x) + margin <= REACH && Math.abs(z) + margin <= REACH,
    extent: [-REACH, -REACH, REACH, REACH], spawn: [0, 0],
    pendingTiles: () => queue.length + building, loadedTiles: () => tiles.size,
    tiles, knownRoadTiles: new Map(), placedPiecesRevision: 0, wetness: 0,
    setWetness(v) { this.wetness = Math.max(0, Math.min(1, Number(v) || 0)); },
    // which zoom-14 tiles (x, y) a cell needs — for tests and diagnostics
    cellTiles: (ci, cj) => inline().cellTiles(ci, cj),
    cellRoads: (ci, cj) => cells.get(key(ci, cj))?.data?.roads || EMPTY,
    cellInfo: (ci, cj) => { const c = cells.get(key(ci, cj)); return c && { state: c.state, buildMs: c.data?.buildMs, meshMs: c.data?.meshMs, missing: c.data?.missing }; },
    dispose() {
      disposed = true; worker?.terminate(); worker = null;
      for (const c of cells.values()) { c.view?.dispose(); if (c.view?.group.parent) group.remove(c.view.group); }
      cells.clear(); tiles.clear(); queue = []; jobs.clear(); cache = lastCell = null;
    },
  };

  // the centre cell is ready before this resolves, so spawnPoint() can land on a road straight away
  const centre = ensure(0, 0);
  const ready = new Promise(r => centre.waiters.push(r));
  update(new THREE.Vector3(0, 0, 0));
  await ready;
  update(new THREE.Vector3(0, 0, 0));
  spawnPoint();
  return world;
}
