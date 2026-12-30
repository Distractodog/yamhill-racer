// A drivable area anywhere on Earth, built in the player's browser from free worldwide data (earthsource.js).
// createEarthWorld returns a world with the same query interface the vehicles use on Yamhill (data.js makeWorld,
// space/planetworld.js), plus group / update(cameraPos) / spawnPoint() / credits / dispose(). Cells (CELL m) stream
// around the player: built in a small pool of module workers when possible, nearest first plus ahead along the
// velocity (at aircraft speed the cells under the next 14 s of track first, more builds at once; wanted cells are never
// dropped); 5×5 shown, fine mesh on the 3×3 nearest, built cells cached in memory. The main thread only attaches the
// workers' typed arrays to three.js, a part per step within a per-frame budget (attach()), and disposes dropped cells
// lazily. In the United States every cell is first built quick (Terrarium heights, a USGS photo; the cell under the
// player goes first, alone per worker) and the 3 × 3 is then rebuilt fine (3DEP 4 m heights, 2 m ground picture:
// earthsource.js) in the background, nearest first and not while flying fast, swapped in once its new view is
// attached; leaving the 3 × 3 drops the fine ground and picture again (an 8 m picture takes over). Meshes use compact
// vertex formats (cellbuild.js); gpuBytes() / gpuBands() estimate the GPU memory. Yamhill's world is untouched.
import * as THREE from 'three';
import { trunkRadius, BRIDGE_CLIMB } from '../data.js';
import { roadNetwork } from './courses.js';
import { CELL, REACH, makeFrame, cellOf } from './geo.js';
import { createEarthSource, CREDITS, URLS, areaCredits, cellRegion, USGS_Z, QUICK_Z } from './earthsource.js';
import { buildCell, gridHeight, deckHeight, NR, SR, NB, BUCKET, linear } from './cellbuild.js';
import { FLOOR, SHOP_H, bstyleOf } from './buildings.js';
import { nightUniform } from '../nightlights.js';

export { CREDITS, URLS };
const SHOW = 2, FINE = 1, DROP = 3, KEEP = 36, AHEAD_S = 6;
// fast (aircraft): the cells along the next LOOK_S s of the track come first, with more builds at once
const MAX_BUILDS = 2, FAST_BUILDS = 4, FAST = 120, LOOK_S = 14, TELEPORT = 3000, WORKERS = 3;
const UP_BEHIND = 3000;            // m: a fine rebuild waits for quick builds up to this much further away (pump)
// main thread, per frame: view parts stop after BUDGET ms or once UPLOAD bytes of new GPU data are queued (the first
// part always goes, so a fine ground mesh goes alone)
const BUDGET = 4, UPLOAD = 3e6;
// ?earthdebug: Earth main-thread time per frame (world.takePerf(), reported by tools/earth_browser_test.mjs)
const DEBUG = /[?&]earthdebug\b/.test(globalThis.location?.search || '');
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
    buildings: buildingMaterial(),
    trees: new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }),
    water: new THREE.MeshLambertMaterial({ color: 0x3d6e86, transparent: true, opacity: 0.82, depthWrite: false }),
  };
  return shared;
}

// Building walls draw their windows (buildings.js): wuv = (bays along the wall · 256, m above the base · 32), the
// colour's 4th byte = pattern << 5 | seed, the normal's 4th byte = storeys with windows. Panes smaller than a few
// pixels blend into their average colour (no shimmer far away); at night a seeded share of them glows warm, each
// switching on at its own night value (nightlights.js nightUniform, set by the atmosphere). One program for all looks.
const WINDOWS_GLSL = `
uniform float townNight; varying vec2 vWuv; varying float vTag; varying float vStoreys;
float bHash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float bBox(float x, float a, float b) { return step(a, x) * step(x, b); }
vec3 earthWindows(inout vec3 col) {
  float u = vWuv.x, v = vWuv.y, s = v / ${FLOOR.toFixed(2)}, storey = floor(s);
  vec2 fw = fwidth(vec2(u, s));                           // before any branch (derivatives need uniform flow)
  float fade = smoothstep(0.18, 0.45, max(fw.x, fw.y));
  float t = floor(vTag + 0.5), mode = floor(t / 32.0), seed = t - mode * 32.0;
  if (mode < 0.5) return vec3(0.0);
  if (storey > vStoreys - 0.5) {                          // above the top row: plain wall (C: a light cornice)
    if (mode > 5.5) col = min(col * 1.25 + 0.03, vec3(1.0));
    return vec3(0.0);
  }
  float fu = fract(u), fs = fract(s), m = 0.0, cover = 0.0;
  vec2 cell = vec2(floor(u), storey);
  vec3 pane = vec3(0.03, 0.04, 0.055), warm = vec3(1.35, 0.67, 0.22);
  if (((mode > 3.5 && mode < 4.5) || mode > 6.5) && v < ${SHOP_H.toFixed(2)}) {   // shopfront: wide glass, a sign band
    float su = u * 0.5; fu = fract(su); cell = vec2(floor(su), -1.0);
    m = bBox(fu, 0.05, 0.95) * bBox(v, 0.35, 3.05); cover = 0.6; pane = vec3(0.07, 0.09, 0.11);
    if (v > 3.15 && v < 3.85) col = mix(col, vec3(0.04 + 0.3 * fract(seed * 0.37), 0.04 + 0.12 * fract(seed * 0.71), 0.05 + 0.25 * fract(seed * 0.53)), 0.85);
  } else if (mode < 1.5) {                                // rows: a band of windows per storey
    m = bBox(fs, 0.3, 0.72); cover = 0.42; pane = mix(col, pane, 0.55);
  } else if (mode < 2.5) {                                // glass ribbons
    m = bBox(fs, 0.12, 0.9); cover = 0.78; pane = vec3(0.09, 0.14, 0.21); warm = vec3(1.1, 0.95, 0.7);
  } else if (mode < 4.5) {                                // a grid of panes
    m = bBox(fu, 0.22, 0.78) * bBox(fs, 0.28, 0.72); cover = 0.25; pane = mix(col, pane, 0.85);
  } else if (mode < 5.5) {                                // curtain wall
    m = bBox(fu, 0.06, 0.94) * bBox(fs, 0.1, 0.92); cover = 0.72; pane = vec3(0.09, 0.14, 0.21) * (0.8 + 0.4 * bHash(cell)); warm = vec3(1.1, 0.95, 0.7);
  } else {                                                // inset: light frame and sill round a deep, dark pane; dark plinth
    float fr = max(bBox(fu, 0.16, 0.84) * bBox(fs, 0.2, 0.8), bBox(fu, 0.12, 0.88) * bBox(fs, 0.17, 0.22));
    col = mix(mix(col, min(col * 1.3 + 0.04, vec3(1.0)), fr), col, fade);
    if (v < 0.55) col *= 0.6;
    m = bBox(fu, 0.23, 0.77) * bBox(fs, 0.27, 0.74); cover = 0.28;
    pane = vec3(0.012, 0.016, 0.024) * (2.5 - 1.5 * smoothstep(0.3, 0.74, fs));
  }
  float share = 0.3 + 0.25 * fract(seed * 0.618), on = 0.12 + 0.6 * bHash(cell.yx + 3.7 + seed);
  float lit = step(bHash(cell + seed * 7.13), share);
  float glow = mix(m * lit * smoothstep(on, on + 0.16, townNight), cover * share * smoothstep(0.3, 0.75, townNight), fade);
  col = mix(mix(col, pane, m), mix(col, pane, cover), fade);
  return warm * glow * 0.9;
}`;
export function buildingMaterial() {
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  mat.onBeforeCompile = sh => {
    sh.uniforms.townNight = nightUniform;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 wuv; attribute float btag; attribute float bstorey; varying vec2 vWuv; varying float vTag; varying float vStoreys;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvWuv = wuv * vec2(1.0 / 256.0, 1.0 / 32.0); vTag = btag * 255.0; vStoreys = floor(bstorey * 127.0 + 0.5);');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', `#include <common>\n${WINDOWS_GLSL}`)
      .replace('#include <color_fragment>', '#include <color_fragment>\nvec3 bCol = diffuseColor.rgb; vec3 bGlow = earthWindows(bCol); diffuseColor.rgb = bCol;')
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += bGlow;');
  };
  mat.customProgramCacheKey = () => 'earth-buildings-v1';
  return mat;
}

// normals and colours come as 4 bytes per vertex (cellbuild.js putNormal / putColor), read as normalised 3-vectors
const bytes4 = a => new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(a, 4), 3, 0, true);
export function geometry(m, mat) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(m.position, 3));
  if (m.normal) g.setAttribute('normal', bytes4(m.normal));
  else if (!mat?.defaultAttributeValues?.normal) { const n = new Int8Array(m.position.length / 3 * 4); for (let i = 1; i < n.length; i += 4) n[i] = 127; g.setAttribute('normal', bytes4(n)); }
  if (m.color) g.setAttribute('color', bytes4(m.color));
  if (m.wuv && m.color && m.normal) {                  // building walls: their window data (the spare 4th bytes)
    g.setAttribute('wuv', new THREE.BufferAttribute(m.wuv, 2));
    g.setAttribute('btag', new THREE.InterleavedBufferAttribute(g.attributes.color.data, 1, 3, true));
    g.setAttribute('bstorey', new THREE.InterleavedBufferAttribute(g.attributes.normal.data, 1, 3, true));
  }
  if (m.uv) g.setAttribute('uv', new THREE.BufferAttribute(m.uv, 2, m.uv instanceof Uint16Array));
  if (m.index) g.setIndex(new THREE.BufferAttribute(m.index, 1));
  if (m.sphere) g.boundingSphere = new THREE.Sphere(new THREE.Vector3(m.sphere[0], m.sphere[1], m.sphere[2]), m.sphere[3]);
  else g.computeBoundingSphere();
  return g;
}

// three.js objects for a built cell, made one part (one mesh) at a time by attach(); positions are relative to the cell
// origin, so GPU floats stay small. The fine ground is made only once the cell is near (a fine cell's in bands, each
// shown as made, so uploads spread over frames). A textured cell has its own material (a fine cell a second one for its 2 m picture), but they
// all share one compiled shader program (same parameters).
function texturedGround(image, anisotropy = 4) {
  const tex = new THREE.Texture(image);
  tex.colorSpace = THREE.SRGBColorSpace; tex.flipY = false; tex.anisotropy = anisotropy; tex.needsUpdate = true;
  const mat = new THREE.MeshLambertMaterial({ map: tex, flatShading: true });
  mat.defaultAttributeValues = { normal: [0, 1, 0] };        // for fine ground bands, which carry no normals (cellbuild.js gridMesh)
  // RGBA plus mipmaps, uploaded with the first ground part that wears it
  return { mat, bytes: image.width * image.height * 16 / 3, dispose() { tex.dispose(); mat.dispose(); image.close?.(); } };
}
// GPU bytes of a view's textures and meshes (for ?earthdebug and the tests)
const meshBytes = m => Object.values(m).reduce((n, a) => n + (a?.byteLength || 0), 0);
// A fine cell's far ground wears its 2 m picture too while it is in the 3 × 3; its small picture (c.texture, 8 m) is
// uploaded only once the cell leaves the 3 × 3 (dropFine), so it costs no GPU memory before.
function cellView(c) {
  const A = sharedAssets(), d = c.data, group = new THREE.Group(), disposables = [], parts = [];
  group.name = `earth-cell-${d.ci}_${d.cj}`; group.position.set(d.x0, 0, d.z0);
  let sharp = null;
  const low = c.texture ? texturedGround(c.texture) : null; c.texture = null;
  if (low) disposables.push(low);
  if (c.fineTexture) { sharp = texturedGround(c.fineTexture, 8); c.fineTexture = null; }
  const ground = () => sharp?.mat || low?.mat || A.ground;
  const view = { group, fine: null, coarse: null, fineParts: [], parts, bands: [], gpuBytes: 0,
    dispose() { for (const x of disposables) x.dispose(); this.dropFine(); },
    // the near ground and its picture go (the cell left the 3 × 3); the far ground stays, wearing the small picture
    dropFine() {
      for (const o of this.bands) { group.remove(o); o.geometry.dispose(); this.gpuBytes -= meshBytes(o.userData.m); }
      if (sharp) {
        if (this.coarse) { this.coarse.material = low?.mat || A.ground; if (low && !low.sent) { low.sent = true; this.gpuBytes += low.bytes; } }
        sharp.dispose(); if (sharp.sent) this.gpuBytes -= sharp.bytes; sharp = null;
      }
      this.bands = []; this.fine = null; this.fineParts = [];
    } };
  const texOf = mat => (sharp?.mat === mat ? sharp : low?.mat === mat ? low : null);
  // mat: a material, or a function giving it when the part is made
  const part = (m, mat, name, then) => (m?.position.length ? { name, get bytes() { const t = texOf(mat.isMaterial ? mat : mat()); return meshBytes(m) + (t && !t.sent ? t.bytes : 0); }, run() {
    const M = mat.isMaterial ? mat : mat(), t = texOf(M); if (t && !t.sent) { t.sent = true; view.gpuBytes += t.bytes; }
    const g = geometry(m, M), o = new THREE.Mesh(g, M); o.name = name; o.receiveShadow = true; view.gpuBytes += meshBytes(m);
    if (then) then(o, g); else disposables.push(g);
    group.add(o);
  } } : null);
  const bands = d.meshes.fine || [];
  view.fineParts = bands.map((m, i) => part(m, ground, 'earth-ground', (o, g) => {
    o.userData.m = m; view.bands.push(o);
    if (i === bands.length - 1) view.fine = view.bands;
  })).filter(Boolean);
  parts.push(part(d.meshes.coarse, ground, 'earth-ground-far', (o, g) => { view.coarse = o; disposables.push(g); }),
    part(d.meshes.roads, A.roads, 'earth-roads'), part(d.meshes.bridges, A.roads, 'earth-bridges'),
    part(d.meshes.buildings, A.buildings, 'earth-buildings', o => { o.castShadow = true; }), part(d.meshes.water, A.water, 'earth-water'));
  // trees: instance matrices and bounds come from the worker (cellbuild.js treeInstances)
  (d.treeMeshes || []).forEach((t, k) => t.count && parts.push({ name: 'earth-trees', bytes: t.matrix.byteLength, run() {
    const o = new THREE.InstancedMesh(k ? A.broad : A.conifer, A.trees, t.count); o.name = 'earth-trees'; o.castShadow = true;
    view.gpuBytes += t.matrix.byteLength;
    o.instanceMatrix = new THREE.InstancedBufferAttribute(t.matrix, 16);
    o.boundingSphere = new THREE.Sphere(new THREE.Vector3(t.sphere[0], t.sphere[1], t.sphere[2]), t.sphere[3]);
    disposables.push(o); group.add(o);
  } }));
  view.parts = parts.filter(Boolean);
  return view;
}

export async function createEarthWorld(options) {
  const { lat, lon, name = '', fetchImpl = globalThis.fetch.bind(globalThis), decodeImage, imagery = true, region = 'auto', log = console.warn } = options;
  const signal = options.preparation?.signal ?? options.signal;
  if (signal?.aborted) return null;
  // ?bstyle=A|B|C: the look of the buildings (buildings.js), A until one is picked
  const bstyle = bstyleOf(options.bstyle ?? new URLSearchParams(globalThis.location?.search || '').get('bstyle'));
  const frame = makeFrame(lat, lon);
  const born = performance.now();
  let preparing = !!options.preparation;
  const useWorker = options.useWorker ?? (typeof Worker !== 'undefined' && !('fetchImpl' in options));
  const inlineDownloads = new AbortController();
  const group = new THREE.Group(); group.name = 'earth-world';
  const cells = new Map();            // key → { ci, cj, state: 'queued'|'building'|'ready', data, texture, view, waiters }
  let source = null, nextId = 1; const pool = [];   // workers: { w, jobs: Map id → job }
  const perf = DEBUG ? { ms: 0, update: 0, message: 0, parts: 0, bytes: 0, worst: 0, what: '', step: '' } : null;
  const span = (kind, t0, what) => {
    const ms = performance.now() - t0; perf[kind] += ms; perf.ms += ms;
    if (ms > perf.worst) { perf.worst = ms; perf.what = what; }
  };

  // ---------------------------------------------------------------- building (worker pool, else this thread)
  function inline() {
    source ??= createEarthSource({ frame, fetchImpl, decodeImage, imagery, region, log, bstyle, concurrency:options.concurrency,
      signal: inlineDownloads.signal });
    return source;
  }
  // a job goes to the least busy worker (each keeps its own tile caches); a fine rebuild to the worker holding the
  // cell's zoom-16 photo (its quick build under the player), else by column (neighbours share 3DEP tiles); with no
  // worker left it is built here
  function send(job) {
    if (!pool.length) { inline().buildCellData(job.c.ci, job.c.cj, job.opts).then(job.resolve, job.reject); return; }
    let p = pool[0]; for (const q of pool) if (q.jobs.size < p.jobs.size) p = q;
    if (job.opts.fine) p = pool.includes(job.c.photo) ? job.c.photo : pool[((job.c.ci % pool.length) + pool.length) % pool.length];
    else job.c.photo = job.opts.z === USGS_Z ? p : null;
    const id = nextId++; p.jobs.set(id, job);
    p.w.postMessage({ type: 'build', id, ci: job.c.ci, cj: job.c.cj, ...job.opts });
  }
  if (useWorker) {
    const n = Math.max(1, Math.min(WORKERS, (globalThis.navigator?.hardwareConcurrency || 4) - 2));
    for (let i = 0; i < n; i++) {
      try {
        const p = { w: new Worker(new URL('./earthworker.js', import.meta.url), { type: 'module' }), jobs: new Map() };
        p.w.onmessage = ({ data: m }) => {
          const job = p.jobs.get(m.id); if (!job) return;
          p.jobs.delete(m.id);
          if (m.type === 'cell') job.resolve({ cell: m.cell, texture: m.texture, fineTexture: m.fineTexture }); else job.reject(new Error(m.message));
        };
        p.w.onerror = e => {
          // a worker that can't load (old browser, blocked module worker): its jobs go to another, else are built here
          log(`earth: worker failed (${e?.message || 'error'})${pool.length > 1 ? '' : ', building on the main thread'}`);
          e?.preventDefault?.(); p.w.terminate();
          const i = pool.indexOf(p); if (i >= 0) pool.splice(i, 1);
          const jobs = [...p.jobs.values()]; p.jobs.clear(); jobs.forEach(send);
        };
        p.w.postMessage({ type: 'init', lat, lon, imagery, region, bstyle });
        pool.push(p);
      } catch (e) { log(`earth: no module worker (${e?.message || e})`); break; }
    }
  }
  const requestBuild = (c, opts) => new Promise((resolve, reject) => send({ c, opts, resolve, reject }));
  const ring = c => Math.max(Math.abs(c.ci - pci), Math.abs(c.cj - pcj));
  const fast = () => Math.hypot(vx, vz) > FAST;

  let building = 0, upgrading = 0, queue = [], ups = [], disposed = false;
  const closeAll = (...images) => { for (const t of images) t?.close?.(); };
  // the data is ready for physics at once; the view is made later, a part at a time (attach)
  function finish(c, data, texture, fineTexture) {
    c.state = 'ready'; c.data = data; c.texture = texture; c.fineTexture = fineTexture; c.used = performance.now();
    c.lod = data.fine ? 'fine' : 'coarse';
    c.at ??= performance.now() - born; if (data.fine) c.fineAt ??= performance.now() - born;   // ms after the world was asked for
    for (const w of c.waiters) w(c); c.waiters.length = 0;
    tiles.set(c.k, { ci: c.ci, cj: c.cj });
    replan = true;
  }
  function start(c) {
    c.state = 'building'; building++;
    // quick (United States: see earthsource.js); the zoom-16 photo for the cell under the player when not flying fast
    const d = ring(c);
    requestBuild(c, { far: d > FINE, z: d === 0 && !preparing && !fast() ? USGS_Z : QUICK_Z, high: d === 0 }).then(({ cell, texture, fineTexture }) => {
      const t0 = DEBUG ? performance.now() : 0;
      building--; if (disposed) { closeAll(texture, fineTexture); return; }
      finish(c, cell, texture, fineTexture);
      pump();
      if (DEBUG) span('message', t0, `cell ${c.ci},${c.cj} arrived`);
    }, e => {
      // never leave a hole: a flat cell at the last known ground level
      building--; if (disposed) return;
      log(`earth: cell ${c.ci},${c.cj} failed (${e?.message || e}), flat fallback`);
      const y = lastCell ? lastCell.data.H[lastCell.data.H.length >> 1] : 0;
      finish(c, buildCell({ ci: c.ci, cj: c.cj, sample: () => y, tiles: [] }), null);
      pump();
    });
  }
  // a built cell rebuilt fine (United States, now in the 3 × 3): its data swaps in on arrival (physics), its new view
  // replaces the old one once wholly attached (showLevel)
  function upgrade(c) {
    c.upgrading = true; building++; upgrading++;
    requestBuild(c, { fine: true, high: ring(c) === 0 }).then(({ cell, texture, fineTexture }) => {
      building--; upgrading--; c.upgrading = false;
      if (disposed || cells.get(c.k) !== c || c.d > FINE || !cell.fine) { closeAll(texture, fineTexture); pump(); return; }
      closeAll(c.texture, c.fineTexture);
      if (c.view) { if (c.oldView) { group.remove(c.oldView.group); trash.push(c.oldView); } c.oldView = c.view; c.view = null; }
      finish(c, cell, texture, fineTexture);
      pump();
    }, e => {
      building--; upgrading--; c.upgrading = false; c.noFine = true;            // stays coarse
      if (!disposed) { log(`earth: cell ${c.ci},${c.cj} fine build failed (${e?.message || e})`); pump(); }
    });
  }
  // left the 3 × 3: the near ground and the 2 m picture go (GPU), the far view stays; back in, it is rebuilt
  function dropFine(c) {
    c.lod = 'coarse';
    for (const v of [c.view, c.oldView]) v?.dropFine();
    closeAll(c.fineTexture); c.fineTexture = null;
    if (c.data.fine) c.data.meshes.fine = [];
  }
  // builds nearest first; a fine rebuild ranks as a quick build UP_BEHIND m further away (so the 3 × 3 is all quick
  // before the centre's rebuild), at most one per worker at a time and none while flying fast. Until the cell under the
  // player is built, one build per worker (its requests go out first).
  function pump() {
    const home = cells.get(key(pci, pcj))?.state === 'ready';
    const max = !home ? Math.max(1, pool.length) : (fast() ? FAST_BUILDS : MAX_BUILDS) + 2 * Math.max(0, pool.length - 1);
    while (building < max) {
      while (ups.length && !canUpgrade(ups[0])) ups.shift();
      const up = !preparing && !fast() && upgrading < Math.max(1, pool.length) && ups[0];
      if (up && (!queue.length || up.prio + UP_BEHIND < queue[0].prio)) upgrade(ups.shift());
      else if (queue.length) start(queue.shift());
      else break;
    }
  }
  const canUpgrade = c => cells.get(c.k) === c && c.state === 'ready' && c.us && c.d <= FINE && c.lod !== 'fine' && !c.upgrading && !c.noFine;
  function ensure(ci, cj) {
    const k = key(ci, cj); let c = cells.get(k);
    if (!c) cells.set(k, c = { k, ci, cj, state: 'new', data: null, view: null, waiters: [], used: 0, us: cellRegion(frame, ci, cj, region) === 'us' });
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
    const radius = preparing ? 1 : SHOW;
    for (let dj = -radius; dj <= radius; dj++) for (let di = -radius; di <= radius; di++) {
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
      if (c.state === 'new' || c.state === 'queued') {
        c.state = 'queued'; c.prio = d; queue.push(c);
      }
    }
    for (const c of cells.values()) if (c.state === 'queued' && !want.has(c.k)) c.state = 'new';
    // With the same request budget, build the visible side of the rim first.
    if (preparing) {
      const angle = options.preparation.heading;
      for (const c of queue) c.prio -= 0.3 * CELL * (c.ci * Math.sin(angle) + c.cj * Math.cos(angle));
    }
    queue.sort((a, b) => a.prio - b.prio);
    // show / hide / level of detail; the views still to make, in streaming order; drop the far cache
    const ready = []; views.length = 0; viewAt = 0; ups = [];
    for (const c of cells.values()) {
      if (c.state !== 'ready') continue;
      c.d = Math.max(Math.abs(c.ci - pci), Math.abs(c.cj - pcj));
      if (c.d > FINE && c.lod === 'fine') dropFine(c);
      else if (canUpgrade(c)) { c.prio = want.get(c.k) ?? Infinity; ups.push(c); }
      showLevel(c);
      if (c.d <= SHOW) { c.used = performance.now(); if (nextPart(c)) { c.prio = want.get(c.k) ?? Infinity; views.push(c); } }
      if (c.d > DROP && !want.has(c.k)) ready.push(c);
    }
    views.sort((a, b) => a.prio - b.prio);
    ups.sort((a, b) => a.prio - b.prio);
    if (tiles.size > KEEP) {
      ready.sort((a, b) => a.used - b.used);
      for (const c of ready.slice(0, tiles.size - KEEP)) {
        for (const v of [c.view, c.oldView]) if (v) { if (v.group.parent) group.remove(v.group); trash.push(v); }   // disposed by attach()
        closeAll(c.texture, c.fineTexture);
        cells.delete(c.k); tiles.delete(c.k); if (lastCell === c) lastCell = null; if (cache === c) cache = null;
      }
    }
    pump();
  }
  function showLevel(c) {
    const show = c.d <= SHOW, v = c.view;
    // an upgraded cell keeps its old view until the new one has a whole ground (both shown meanwhile, so the new
    // parts upload a few per frame; upgrades happen ≥ 2 km away, at the far edge of the 3 × 3)
    if (c.oldView && v && (v.fine || v.coarse)) { if (c.oldView.group.parent) group.remove(c.oldView.group); trash.push(c.oldView); c.oldView = null; }
    if (c.oldView) levelOf(c.oldView, c.d, show);
    if (v) levelOf(v, c.d, show);
  }
  function levelOf(v, d, show) {
    const fine = !!v.fine && d <= FINE;
    if (show && !v.group.parent) group.add(v.group); else if (!show && v.group.parent) group.remove(v.group);
    if (v.fine) for (const o of v.fine) o.visible = fine;
    if (v.coarse) v.coarse.visible = !fine;
  }

  // ---------------------------------------------------------------- views, time-sliced on the main thread
  const views = [], trash = []; let viewAt = 0;
  // the next part of a shown cell's view: its fine ground first once it is near, then ground, roads, buildings…
  function nextPart(c) {
    const v = c.view; if (!v) return c.data ? true : null;
    return (c.d <= FINE && v.fineParts[0]) || v.parts[0] || null;
  }
  function viewOf(c) {
    if (!c.view) {
      try { c.view = cellView(c); } catch (e) {
        log(`earth: cell mesh ${c.ci},${c.cj}: ${e?.message || e}`);
        c.view = { group: new THREE.Group(), fine: null, coarse: null, fineParts: [], parts: [], bands: [], gpuBytes: 0, dispose() {}, dropFine() {} };
      }
    }
    return c.view;
  }
  function runPart(c) {
    const v = viewOf(c), p = nextPart(c);
    if (!p) { showLevel(c); return null; }
    if (p === v.fineParts[0]) v.fineParts.shift(); else v.parts.shift();
    const t0 = performance.now();
    try { p.run(); } catch (e) { log(`earth: cell mesh ${c.ci},${c.cj} ${p.name}: ${e?.message || e}`); }
    c.data.meshMs = (c.data.meshMs || 0) + performance.now() - t0;
    showLevel(c);
    if (DEBUG) { perf.parts++; perf.bytes += p.bytes; perf.step += ` ${p.name} ${c.ci},${c.cj}`; }
    return p;
  }
  // per frame: one dropped view disposed, then view parts nearest/ahead first until the time or upload budget is spent
  function attach() {
    trash.pop()?.dispose();
    const t0 = performance.now(); let bytes = 0;
    while (viewAt < views.length) {
      const c = views[viewAt];
      if (cells.get(c.k) !== c || c.d > SHOW) { viewAt++; continue; }
      viewOf(c);
      const p = nextPart(c);
      if (!p) { showLevel(c); viewAt++; continue; }
      if (bytes && (bytes + p.bytes > UPLOAD || performance.now() - t0 > BUDGET)) break;
      bytes += runPart(c).bytes;
    }
  }
  function update(p) {
    if (disposed || !p) return;
    const t0 = DEBUG ? performance.now() : 0;
    if (DEBUG) perf.step = '';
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
      attach();
    } catch (e) { log(`earth: update ${e?.message || e}`); }
    if (DEBUG) span('update', t0, `update:${perf.step || ' plan'}`);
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
    return gridHeight(c.data.H, c.data.N + 1, c.data.x0, c.data.z0, c.data.S, x, z);
  }
  // the ground the vehicles ride: terrain, or a bridge deck within reach of y
  function heightAt(x, z, y) {
    const c = cellAt(x, z) || lastCell; if (!c) return 0;
    const g = gridHeight(c.data.H, c.data.N + 1, c.data.x0, c.data.z0, c.data.S, x, z);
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
    const { H, x0, z0, S, N } = c.data, V = N + 1;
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
    const { N, S } = c.data, k = Math.min(N - 1, Math.floor((x - c.data.x0) / S)), j = Math.min(N - 1, Math.floor((z - c.data.z0) / S));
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

  let barriers;
  const world = {
    name, lat, lon, frame, group, credits: areaCredits(frame, region), isEarth: true,
    activate() { preparing = false; replan = true; },
    update, spawnPoint, placeOn, network: (pos, runways) => roadNetwork(world,pos,runways),
    heightAt, terrainAt, groundAt: heightAt, baseHeightAt: terrainAt,
    normalAt, surfaceAt,
    // the bare ground's slope (steepterrain.js); none on a bridge deck, like Yamhill's road overlays
    terrainNormalAt: (x, z, out, y) => (heightAt(x, z, y) > terrainAt(x, z) + 0.01 ? null : normalAt(x, z, out, y)), waterLevelAt, treesNear, buildingsNear,
    overlayAt: absent, roofAt: absent, roofUnder: absent, onRoof: no, recentRoof: no, roofGrip: () => 1,
    rampAt: zero, ramps: EMPTY, setRamps() {}, setFixedRamps() {}, breakTree: no, collideRaceBarriers: (v, dt) => barriers?.collide(v, dt) || 0, setRaceBarriers(layer) { barriers = layer; },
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
    // shown cells whose meshes are still being attached (update() makes them, a few parts per frame)
    pendingViews: () => { let n = 0; for (let i = viewAt; i < views.length; i++) if (nextPart(views[i])) n++; return n; },
    // ?earthdebug: Earth main-thread ms (and view parts / bytes attached) since the last call, then reset
    takePerf() {
      if (!perf) return null;
      const o = { ...perf }; perf.ms = perf.update = perf.message = perf.parts = perf.bytes = perf.worst = 0; perf.what = '';
      return o;
    },
    tiles, knownRoadTiles: new Map(), placedPiecesRevision: 0, wetness: 0,
    setWetness(v) { this.wetness = Math.max(0, Math.min(1, Number(v) || 0)); },
    // which zoom-14 tiles (x, y) a cell needs — for tests and diagnostics
    cellTiles: (ci, cj) => inline().cellTiles(ci, cj),
    cellRoads: (ci, cj) => cells.get(key(ci, cj))?.data?.roads || EMPTY,
    cellInfo: (ci, cj) => { const c = cells.get(key(ci, cj)); return c && { state: c.state, buildMs: c.data?.buildMs, buildCpuMs: c.data?.buildCpuMs, meshMs: c.data?.meshMs, missing: c.data?.missing,
      region: c.data?.region, fine: c.lod === 'fine', S: c.data?.S, sources: c.data?.sources, at: c.at, fineAt: c.fineAt, gpuBytes: (c.view?.gpuBytes || 0) + (c.oldView?.gpuBytes || 0) }; },
    // GPU bytes of every view made (meshes, textures with mipmaps, tree matrices)
    gpuBytes() { let n = 0; for (const c of cells.values()) n += (c.view?.gpuBytes || 0) + (c.oldView?.gpuBytes || 0); return n; },
    // the same by band: the 3 × 3 around the player (fine in the United States) and the cells beyond
    gpuBands() {
      const o = { near: 0, far: 0 };
      for (const c of cells.values()) o[ring(c) <= FINE ? 'near' : 'far'] += (c.view?.gpuBytes || 0) + (c.oldView?.gpuBytes || 0);
      return o;
    },
    dispose() {
      inlineDownloads.abort();
      disposed = true; for (const p of pool) { p.w.terminate(); p.jobs.clear(); } pool.length = 0;
      for (const c of cells.values()) {
        for (const v of [c.view, c.oldView]) if (v) { v.dispose(); if (v.group.parent) group.remove(v.group); }
        closeAll(c.texture, c.fineTexture);
      }
      for (const v of trash) v.dispose();
      cells.clear(); tiles.clear(); queue = []; ups = []; views.length = trash.length = 0; cache = lastCell = null;
    },
  };

  // the centre cell is ready before this resolves, so spawnPoint() can land on a road straight away
  const centre = ensure(0, 0);
  const ready = new Promise(r => centre.waiters.push(r));
  // Terminate workers even if the centre is still downloading. Release the waiter on cancellation.
  const abort = () => {
    world.dispose();
    for (const done of centre.waiters) done();
  };
  signal?.addEventListener('abort', abort, { once: true });
  update(new THREE.Vector3(0, 0, 0));
  await ready;
  if (!preparing) signal?.removeEventListener('abort', abort);
  if (disposed) return null;
  if (preparing) return world;
  update(new THREE.Vector3(0, 0, 0));
  while (runPart(centre));             // the ground under the spawn whole before placing (behind the loading hold)
  spawnPoint();
  return world;
}
