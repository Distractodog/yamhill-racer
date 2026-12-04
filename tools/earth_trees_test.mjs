// Earth trees (game/src/earth/canopy.js) on the real Paris fixtures, scored against Meta/WRI 1 m canopy height
// (tools/fixtures/earth/canopy/paris_chm.*, test ground truth only; the game never reads it).
// 1. OSM only (no imagery): woods filled, parks sparse. 2. Imagery: the real Sentinel-2 tiles when present
// (tools/fixtures/earth/paris/imagery_14_x_y.png), else a synthetic picture painted from the truth (blurred to
// ~10 m, roofs / asphalt / lawns / paving from the cell's surfaces) that checks the pipeline, not the colour
// thresholds. Every run: no trunk on a road, building or water; the budget holds and stays spread; build time.
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { PARIS, parisFetch, decodeImage } from './earth_paris_fixture.mjs';
import { makeFrame, tilesForRect, cellOrigin, CELL, R_EARTH } from '../game/src/earth/geo.js';
import { createEarthSource, IMAGERY_Z } from '../game/src/earth/earthsource.js';
import { makeHeightSampler, TERRAIN_Z } from '../game/src/earth/terrarium.js';
import { buildCell, cpuMs, SURF, SR, NR } from '../game/src/earth/cellbuild.js';
import { CR, NC, MAX_TREES, hash, canopyGrid, composeImagery } from '../game/src/earth/canopy.js';

const frame = makeFrame(PARIS.lat, PARIS.lon), [x0, z0] = cellOrigin(0, 0);
const DIR = new URL('./fixtures/earth/', import.meta.url);

// --- ground truth: canopy height (m) at a local point, EPSG:3857 raster
const meta = JSON.parse(readFileSync(new URL('canopy/paris_chm.json', DIR), 'utf8'));
const chm = gunzipSync(readFileSync(new URL('canopy/paris_chm.bin.gz', DIR)));
assert.equal(chm.length, meta.width * meta.height);
const DEG = Math.PI / 180;
function truthAt(x, z) {
  const [lat, lon] = frame.toLatLon(x, z);
  const X = R_EARTH * lon * DEG, Y = R_EARTH * Math.log(Math.tan(Math.PI / 4 + lat * DEG / 2));
  const c = Math.floor((X - meta.x0) / meta.dx), r = Math.floor((Y - meta.y0) / meta.dy);
  return c < 0 || r < 0 || c >= meta.width || r >= meta.height ? -1 : chm[r * meta.width + c];
}
// 10 m truth grid over the part of the cell the raster covers: canopy fraction (≥ 3 m) of 25 samples, -1 outside
const G = 10, NG = Math.floor(CELL / G), frac = new Float32Array(NG * NG);
for (let j = 0; j < NG; j++) for (let k = 0; k < NG; k++) {
  let n = 0, out = false;
  for (let b = 0; b < 5; b++) for (let a = 0; a < 5; a++) {
    const t = truthAt(x0 + k * G + (a + 0.5) * 2, z0 + j * G + (b + 0.5) * 2);
    if (t < 0) out = true; else if (t >= 3) n++;
  }
  frac[j * NG + k] = out ? -1 : n / 25;
}
const inTruth = frac.filter(f => f >= 0).length, canopyCells = frac.filter(f => f >= 0.5).length;
console.log(`truth: ${(inTruth * G * G / 1e6).toFixed(2)} km² of the cell, ${(100 * canopyCells / inTruth).toFixed(1)}% canopy cells (10 m)`);

// tree points at 10 m: precision = trees whose 10 m cell has canopy (≥ 25%); recall = canopy cells (≥ 50%) with a
// trunk within 10 m of their centre
function score(trees) {
  let tp = 0, nt = 0; const has = new Uint8Array(NG * NG);
  for (let i = 0; i < trees.length; i += 4) {
    const k = Math.floor((trees[i] - x0) / G), j = Math.floor((trees[i + 1] - z0) / G), f = frac[j * NG + k];
    if (f < 0) continue;
    nt++; if (f >= 0.25) tp++;
    for (let b = Math.max(0, j - 1); b <= Math.min(NG - 1, j + 1); b++) for (let a = Math.max(0, k - 1); a <= Math.min(NG - 1, k + 1); a++) {
      if (Math.hypot(trees[i] - (x0 + (a + 0.5) * G), trees[i + 1] - (z0 + (b + 0.5) * G)) <= 10) has[b * NG + a] = 1;
    }
  }
  let hit = 0; for (let i = 0; i < NG * NG; i++) if (frac[i] >= 0.5 && has[i]) hit++;
  return { n: nt, precision: nt ? tp / nt : 0, recall: hit / canopyCells };
}
const fmt = s => `${s.n} trees, precision ${s.precision.toFixed(2)}, recall ${s.recall.toFixed(2)}`;

// --- the Paris cell's inputs (as earthsource builds them)
const src = createEarthSource({ frame, fetchImpl: parisFetch(), decodeImage, imagery: true, log() {} });
const built = await src.buildCellData(0, 0);
const list = src.cellTiles(0, 0), terrain = new Map();
for (const [x, y] of list) terrain.set(`${x}/${y}`, await src.caches.terrain.get(`${x}/${y}`));
const sample = makeHeightSampler(frame, terrain, TERRAIN_Z).sample;
const tiles = list.map(([x, y]) => src.caches.features.get(`${x}/${y}`)).filter(Boolean);
const build = (imagery, maxTrees) => buildCell({ ci: 0, cj: 0, sample, tiles, imagery, maxTrees });

// no trunk on a road, building pad or water (2 m raster) nor inside any footprint (also neighbours' ones)
const feet = tiles.flatMap(t => t.buildings);
const inside = (pts, x, z) => {
  let c = false;
  for (let i = 0, k = pts.length - 1; i < pts.length; k = i++) {
    const [xi, zi] = pts[i], [xk, zk] = pts[k];
    if ((zi > z) !== (zk > z) && x < xi + (z - zi) / (zk - zi) * (xk - xi)) c = !c;
  }
  return c;
};
function checkSpots(cell, what) {
  const t = cell.trees; let bad = 0, foot = 0;
  for (let i = 0; i < t.length; i += 4) {
    const s = cell.surf[Math.floor((t[i + 1] - z0) / SR) * NR + Math.floor((t[i] - x0) / SR)];
    if (s !== SURF.grass && s !== SURF.forest) bad++;
    for (const b of feet) if (inside(b.pts, t[i], t[i + 1])) { foot++; break; }
  }
  assert.equal(bad, 0, `${what}: ${bad} trunks on roads, pads or water`);
  assert.equal(foot, 0, `${what}: ${foot} trunks inside buildings`);
  for (let i = 0; i < t.length; i += 4) assert.ok(t[i + 2] >= 6 && t[i + 2] <= 25, `${what}: height ${t[i + 2]}`);
  assert.ok(t.length / 4 <= MAX_TREES, `${what}: budget`);
}

// 1. OSM only
const osm = build(null);
checkSpots(osm, 'OSM only');
const sOsm = score(osm.trees);
console.log(`OSM only: ${fmt(sOsm)}`);
// this cell has no OSM woods: every tree is a guess in a park or garden (canopy covers ~10% of the cell)
assert.ok(sOsm.n > 500 && sOsm.precision >= 0.35, 'OSM-only park trees mostly stand in canopy');

// 2. imagery: real tiles if they are in the fixture, else the synthetic picture
const pics = tilesForRect(frame, [x0, z0, x0 + CELL, z0 + CELL], IMAGERY_Z), picUrl = ([x, y]) => new URL(`paris/imagery_${IMAGERY_Z}_${x}_${y}.png`, DIR);
const have = pics.every(t => existsSync(picUrl(t)));
let rgba;
if (have) {
  assert.equal(built.cell.imagery, true, 'the source used the imagery');
  rgba = composeImagery(frame, x0, z0, pics, pics.map(t => decodeImage(readFileSync(picUrl(t)))), IMAGERY_Z);
} else {
  assert.equal(built.cell.imagery, false);
  // truth canopy fraction per 4 m pixel, blurred over 3 × 3 (≈ Sentinel-2's 10 m), on colours by surface
  const f = new Float32Array(NC * NC), g = new Float32Array(NC * NC);
  for (let j = 0; j < NC; j++) for (let k = 0; k < NC; k++) {
    let n = 0; for (let b = 0; b < 4; b++) for (let a = 0; a < 4; a++) if (truthAt(x0 + k * CR + a + 0.5, z0 + j * CR + b + 0.5) >= 3) n++;
    f[j * NC + k] = n / 16;
  }
  for (let j = 0; j < NC; j++) for (let k = 0; k < NC; k++) {
    let s = 0, n = 0;
    for (let b = Math.max(0, j - 1); b <= Math.min(NC - 1, j + 1); b++) for (let a = Math.max(0, k - 1); a <= Math.min(NC - 1, k + 1); a++) { s += f[b * NC + a]; n++; }
    g[j * NC + k] = s / n;
  }
  const TREE = [52, 74, 44], ROOF = [[168, 158, 148], [92, 92, 98], [140, 120, 110]], ROAD = [98, 98, 104];
  const LAWN = [112, 138, 82], PAVE = [158, 152, 140], WATER = [48, 62, 70];
  rgba = new Uint8ClampedArray(NC * NC * 4);
  for (let j = 0; j < NC; j++) for (let k = 0; k < NC; k++) {
    const s = osm.surf[(j * CR / SR) * NR + k * CR / SR], h = hash(k, j, 3);
    const base = s === SURF.pad ? ROOF[Math.floor(h * 3)] : s === SURF.water ? WATER : s === SURF.grass || s === SURF.forest ? (h < 0.5 ? LAWN : PAVE) : ROAD;
    const o = (j * NC + k) * 4, t = g[j * NC + k], noise = (hash(k, j, 4) - 0.5) * 16;
    for (let c = 0; c < 3; c++) rgba[o + c] = base[c] * (1 - t) + TREE[c] * t + noise;
    rgba[o + 3] = 255;
  }
}
const cell = build(rgba);
checkSpots(cell, 'imagery');
const sImg = score(cell.trees);
// the classifier alone at 10 m: canopy pixels (likelihood ≥ 0.5) against the truth (≥ 50% canopy)
const cg = canopyGrid(rgba); let tp = 0, fp = 0, fn = 0;
for (let j = 0; j < NG; j++) for (let k = 0; k < NG; k++) {
  const fr = frac[j * NG + k]; if (fr < 0) continue;
  let s = 0, n = 0;
  for (let b = Math.floor(j * G / CR); b < Math.ceil((j + 1) * G / CR); b++) for (let a = Math.floor(k * G / CR); a < Math.ceil((k + 1) * G / CR); a++) { s += cg[b * NC + a]; n++; }
  const yes = s / n >= 0.5, truth = fr >= 0.5;
  if (yes && truth) tp++; else if (yes) fp++; else if (truth) fn++;
}
const cp = tp / (tp + fp || 1), cr = tp / (tp + fn || 1);
console.log(`${have ? 'REAL' : 'synthetic'} imagery: classifier precision ${cp.toFixed(2)}, recall ${cr.toFixed(2)}; trees: ${fmt(sImg)}`);
if (!have) console.log('  (no real Sentinel-2 fixture: imagery_14_x_y.png absent, colour thresholds not calibrated here)');
assert.ok(cp >= 0.6 && cr >= 0.6, 'canopy classifier ≥ 0.6 / 0.6 at 10 m');
assert.ok(sImg.precision >= 0.6 && sImg.recall >= 0.6, 'tree points ≥ 0.6 / 0.6 at 10 m');

// budget: a small one is respected and stays spread over the canopy (not cut off at one edge)
const small = build(rgba, 400);
assert.ok(small.trees.length / 4 <= 400 && small.trees.length / 4 > 300, `small budget (${small.trees.length / 4})`);
let south = 0; for (let i = 1; i < small.trees.length; i += 4) if (small.trees[i] > z0 + CELL / 2) south++;
const southAll = cell.trees.filter((v, i) => i % 4 === 1 && v > z0 + CELL / 2).length / (cell.trees.length / 4);
assert.ok(Math.abs(south / (small.trees.length / 4) - southAll) < 0.1, 'thinned evenly');
checkSpots(small, 'small budget');

// build time: with imagery (picture + canopy + placement) vs the same build with no tree work
const med = f => { const v = [0, 1, 2].map(() => { const t = cpuMs(); f(); return cpuMs() - t; }).sort((a, b) => a - b); return v[1]; };
const base = med(() => build(null, 0)), withImg = med(() => build(rgba));
console.log(`build: ${base.toFixed(0)} ms without trees, ${withImg.toFixed(0)} ms with imagery trees (+${(100 * (withImg / base - 1)).toFixed(0)}%)`);
assert.ok(withImg < base * 1.2, 'tree placement adds < 20% to the cell build');
console.log('earth trees test: PASS');
