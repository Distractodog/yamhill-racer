// The picture of one tile seen from the air: water, roads, roofs and tree crowns painted over the ground image, from
// the same data the full meshes use. The simple tile is drawn with it alone; on a full tile it takes over beyond the
// range of the houses and trees (world.js), so neither swap changes what is there. Runs in tileworker.js, or in slices
// on the main thread when workers are unavailable. No three.js scene objects, and no bare imports (worker).
import * as THREE from '../vendor/three/three.module.js';
import { applyCampus, partPts } from './campus.js';
import { applyLandmarks } from './landmarks.js';
import { campusRoad, sidewalkSides, ROAD_COLOURS } from './roads.js';
import { planFootprint, roadContext } from './townmodel.js';
import { crownLooks, treeShape, treeTint } from './treeshapes.js';
import { TRACK, trackXZ } from './campustrack.js';
import { WOOD_ALPHA, WOOD_SHADE } from './woodlook.js';

export const AERIAL_PX = 1024, AERIAL_WATER = 128;
const N = AERIAL_PX, STEP = 1.5;                    // STEP: data.js road sampling
const css = hex => '#' + hex.toString(16).padStart(6, '0');
const rgb = c => `rgb(${c.map(v => Math.round(Math.min(1, v) * 255)).join()})`;

const WATER = [61, 143, 196], WATER_ALPHA = .84;    // world.js waterMat

const line = (ctx, pts) => { ctx.beginPath(); for (const [x, z] of pts) ctx.lineTo(x, z); };

function paintRoads(ctx, tile) {
  const { TOP, PAVE, WALK } = ROAD_COLOURS, paths = (tile.physPaths || tile.paths || []).filter(p => TOP[p.kind] && p.pts.length > 1);
  for (const p of paths) {
    const [l, r] = sidewalkSides(p.sidewalk); if (!l && !r) continue;
    ctx.strokeStyle = css(WALK); ctx.lineWidth = p.w + l + r; line(ctx, p.pts); ctx.stroke();
  }
  const style = (x, z, kind) => campusRoad(x, z, kind) ? 'asphalt' : kind;
  for (const kind of ['trail', 'gravel', 'asphalt']) {
    for (const p of paths) {
      if (p.kind !== kind) continue;
      ctx.lineWidth = p.w;
      for (let i = 0; i < p.pts.length - 1;) {      // one stroke per run of the same style
        const at = k => style((p.pts[k][0] + p.pts[k + 1][0]) / 2, (p.pts[k][1] + p.pts[k + 1][1]) / 2, kind);
        const s = at(i), from = i;
        do i++; while (i < p.pts.length - 1 && at(i) === s);
        ctx.strokeStyle = css(p.flat && s === 'asphalt' ? PAVE : TOP[s]);
        line(ctx, p.pts.slice(from, i + 1)); ctx.stroke();
      }
    }
    for (const j of tile.physJunctions || tile.junctions || []) {
      if (j.kind !== kind || j.ring.length < 3) continue;
      ctx.fillStyle = css(TOP[style(j.c[0], j.c[1], kind)]); line(ctx, j.ring); ctx.fill();
    }
  }
}

function paintTrack(ctx) {
  const oval = r => {
    const pts = [];
    for (const s of [1, -1]) for (let k = 0; k <= 16; k++) {
      const a = Math.PI * k / 16; pts.push(trackXZ(s * (TRACK.S + Math.sin(a) * r), s * Math.cos(a) * r));
    }
    return pts;
  };
  ctx.fillStyle = 'rgb(168,74,59)';
  line(ctx, oval(TRACK.RO)); ctx.fill();
  for (const q of TRACK.runway) { line(ctx, q); ctx.fill(); }
  ctx.fillStyle = 'rgb(98,142,60)'; line(ctx, oval(TRACK.R)); ctx.fill();
}

// the points data.js samples along a road, all that a house plan needs to know about it
function roadPoints(p) {
  const x = [], z = [];
  p.pts.forEach(([bx, bz], i) => {
    if (i) {
      const [ax, az] = p.pts[i - 1], n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / STEP));
      for (let k = i > 1 ? 1 : 0; k <= n; k++) { x.push(ax + (bx - ax) * k / n); z.push(az + (bz - az) * k / n); }
    }
  });
  return { x, z, n: x.length, osm: p.cls };
}

function* paintRoofs(ctx, tile, spot) {
  const roads = roadContext((tile.paths || []).map(roadPoints));
  const all = applyLandmarks({ ...spot, buildings: applyCampus({ ...spot, buildings: tile.buildings || [] }) });
  const roof = part => {
    const pts = partPts(part); if (!(pts?.length > 2)) return;
    ctx.fillStyle = rgb(part.roof?.color || part.wall); line(ctx, pts); ctx.fill();
  };
  const done = new Set();
  let n = 0;
  for (const b of all) {
    if (b.roofBuilding) { if (!done.has(b.roofBuilding)) { done.add(b.roofBuilding); b.roofBuilding.parts.forEach(roof); } continue; }
    if (!(b.pts?.length > 2)) continue;
    planFootprint(b, roads).parts.forEach(roof);
    if (++n % 40 === 0) yield 'aerial-roofs';
  }
}

// out: RGBA, rgb = the finished picture everywhere, alpha = where something was painted over the ground image
// (AERIAL_WATER for water, which world.js leaves out where the water itself is drawn).
function* paintWater(out, W, tile, H, pond, levels) {
  const NN = W.hn + 2 * W.hm, HS = W.hstep, HM = W.hm, cells = W.hn - 1, k = cells / N;
  const level = q => { const id = pond[q]; return id ? levels[id] ?? -Infinity : -Infinity; };
  for (let py = 0; py < N; py++) {
    if (py % 64 === 63) yield 'aerial-water';
    const v = (py + .5) * k, i = v | 0, fz = v - i;
    for (let px = 0; px < N; px++) {
      const u = (px + .5) * k, j = u | 0, q = (i + HM) * NN + j + HM;
      if (!(pond[q] | pond[q + 1] | pond[q + NN] | pond[q + NN + 1])) continue;
      const fx = u - j, a = H[q], b = H[q + 1], c = H[q + NN], d = H[q + NN + 1];
      const h = fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
      const deep = Math.max(level(q), level(q + 1), level(q + NN), level(q + NN + 1)) - h;
      if (deep <= 0) continue;
      const o = (py * N + px) * 4, s = WATER_ALPHA;
      for (let c = 0; c < 3; c++) out[o + c] += (WATER[c] - out[o + c]) * s;
      out[o + 3] = AERIAL_WATER;
    }
  }
}

// What lies between the crowns of a close wood, in screen colours: lower boughs in the shade, not the ground
const UNDER = [[41, 70, 44], [72, 105, 46]], CELL = 32;      // [needle, leafy]; m
function* paintTrees(out, trees, x0, z0, scale) {
  const looks = crownLooks(), tint = [0, 0, 0], c = [0, 0, 0], colour = new THREE.Color();
  // how many trees stand together: the land between them is hidden from every side but straight above
  const cells = Math.ceil(N / scale / CELL) + 1, many = new Uint16Array(cells * cells), cell = t => ((trees[t + 1] - z0) / CELL | 0) * cells + ((trees[t] - x0) / CELL | 0);
  for (let t = 0; t < trees.length; t += 4) many[cell(t)]++;
  // two rounds: the shade beside every tree (once per pixel: alpha 254, or WOOD_SHADE on open ground, marks it), then the crowns over it
  for (const shade of [true, false]) for (let t = 0; t < trees.length; t += 4) {
    if (t % 32000 === 0) yield 'aerial-trees';
    const broad = trees[t + 3] > 0, h = trees[t + 2], look = looks[treeShape(trees[t], trees[t + 1], h, broad)];
    const close = shade ? Math.max(0, Math.min(1, ((many[cell(t)] || 0) - 6) / 10)) : 0;      // 0 a tree by itself .. 1 a close wood
    // mean crown radius of the meshes; under a close wood of young trees no ground shows either
    const r = Math.max(h * look.radius * scale * (shade ? 1.25 + (broad ? .1 : .5) * close : 1), 4 * scale * close);
    const cx = (trees[t] - x0) * scale + (shade ? r * .3 * (1 - close) : 0), cz = (trees[t + 1] - z0) * scale - (shade ? r * .25 * (1 - close) : 0);
    const x1 = Math.max(0, Math.floor(cx - r)), x2 = Math.min(N - 1, Math.floor(cx + r));
    const z1 = Math.max(0, Math.floor(cz - r)), z2 = Math.min(N - 1, Math.floor(cz + r));
    if (shade) {
      const under = UNDER[broad ? 1 : 0], keep = .7 * (1 - .8 * close);
      for (let z = z1; z <= z2; z++) for (let x = x1; x <= x2; x++) {
        const dx = x + .5 - cx, dz = z + .5 - cz, o = (z * N + x) * 4, was = out[o + 3];
        if (dx * dx + dz * dz > r * r || was === 254 || was === WOOD_SHADE || was === AERIAL_WATER) continue;
        if (was) { for (let k = 0; k < 3; k++) out[o + k] *= .7; out[o + 3] = 254; continue; }
        for (let k = 0; k < 3; k++) out[o + k] = out[o + k] * keep + under[k] * .8 * close;
        out[o + 3] = WOOD_SHADE;
      }
      continue;
    }
    // darkened by the light a crown's sloping sides lose against flat ground at midday
    treeTint(trees[t], trees[t + 1], broad, tint, 0);
    const less = broad ? .86 : .72, q = look.colour;
    colour.setRGB(q[0] * tint[0] * less, q[1] * tint[1] * less, q[2] * tint[2] * less).convertLinearToSRGB();
    c[0] = colour.r * 255; c[1] = colour.g * 255; c[2] = colour.b * 255;
    for (let z = z1; z <= z2; z++) for (let x = x1; x <= x2; x++) {
      const dx = (x + .5 - cx) / r, dz = (z + .5 - cz) / r, d = Math.sqrt(dx * dx + dz * dz);
      const a = Math.min(1, (1 - d) * r + .5); if (a <= 0) continue;     // soft rim, one pixel wide
      const o = (z * N + x) * 4;
      const light = 1.06 - d * .12 + (dz - dx) * .16;                    // brighter towards the midday sun
      const wet = out[o + 3] === AERIAL_WATER, part = wet ? a * .3 : a;  // a creek still shows between the trees over it
      for (let k = 0; k < 3; k++) out[o + k] += (c[k] * light - out[o + k]) * part;
      if (a > .15 && !wet) out[o + 3] = WOOD_ALPHA;
    }
  }
}

// images: the ground picture, whole or as its four quarters. Returns the RGBA pixels, or null without OffscreenCanvas.
export function* aerialPaint(W, tx, tz, { tile, hbuf, tbuf, pbuf }, images) {
  if (typeof OffscreenCanvas === 'undefined' || !images?.length) return null;
  const T = W.tile, x0 = (tx - .5) * T, z0 = (tz - .5) * T, scale = N / T;
  const context = () => new OffscreenCanvas(N, N).getContext('2d', { willReadFrequently: true });
  const ground = context(), ctx = context();
  if (!ground || !ctx) return null;
  const side = Math.sqrt(images.length), size = N / side;
  images.forEach((im, i) => ground.drawImage(im, i % side * size, (i / side | 0) * size, size, size));
  yield 'aerial-ground';
  const out = ground.getImageData(0, 0, N, N).data;
  for (let k = 3; k < out.length; k += 4) out[k] = 0;
  yield 'aerial-water';
  const H = new Float32Array(hbuf), NN = W.hn + 2 * W.hm, HS = W.hstep;
  yield* paintWater(out, W, tile, H, new Uint16Array(pbuf), { ...tile.ponds, ...tile.rivers });
  yield 'aerial-roads';
  ctx.scale(scale, scale); ctx.translate(-x0, -z0);
  ctx.lineJoin = ctx.lineCap = 'round';
  paintRoads(ctx, tile);
  if (Math.abs(TRACK.c[0] - x0 - T / 2) < T / 2 && Math.abs(TRACK.c[1] - z0 - T / 2) < T / 2) paintTrack(ctx);
  yield 'aerial-roofs';
  // campus floors are read from the ground under them, as in data.js
  const terrainAt = (x, z) => H[Math.round((z - z0) / HS + W.hm) * NN + Math.round((x - x0) / HS + W.hm)];
  yield* paintRoofs(ctx, tile, { x0, z0, terrainAt });
  const over = ctx.getImageData(0, 0, N, N).data;
  yield 'aerial-mix';
  for (let o = 0; o < out.length; o += 4) {
    const a = over[o + 3]; if (!a) continue;
    for (let k = 0; k < 3; k++) out[o + k] += (over[o + k] - out[o + k]) * a / 255;
    if (a > 38) out[o + 3] = 255;
  }
  yield 'aerial-trees';
  yield* paintTrees(out, new Float32Array(tbuf), x0, z0, scale);
  return new Uint8Array(out.buffer);
}
