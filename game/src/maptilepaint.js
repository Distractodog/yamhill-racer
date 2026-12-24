// The street picture of one map tile (1 m per pixel), painted from what the tile already has: its ground picture,
// blue where surface.bin says pond / river bed, then buildings and roads. Same order, colours and widths as
// tools/minimap_roads.py paints the overview with. Used by minimapdetailworker.js; plain functions, testable in Node.
import { mapRoadKind, mapJunctionKind } from './campusdrive.js';
export const WATER_SURFACE = 5;
export const ROADS = {                 // [fill, outline, width in metres: a bit wider than real so they read]
  trail: ['rgb(218,151,83)', 'rgb(103,65,31)', 8],
  gravel: ['rgb(226,209,169)', 'rgb(112,96,69)', 10],
  asphalt: ['rgb(65,70,79)', 'rgb(245,245,235)', 14],
};
// The water of one tile as smooth outlines. The grid is 1 m squares, rivers drawn in ~4 m blocks: walk round each shape,
// then smooth along the outline. (Blurring the grid instead would make creeks 1-2 m wide disappear.)
// surfaceAt(dx, dz): the n × n classes of this tile (0, 0) or a neighbour, or null. PAD m of the neighbours are included
// so both tiles work out the same curve where a river crosses their border.
// → [Float32Array x, y, x, y …] closed loops in tile metres, reaching EDGE m over the border; holes run the other way round.
const SIGMA = 12, REACH = 30, PAD = 64, EDGE = 1;       // PAD > 2 × REACH: smoothing runs twice
const STEP = [[1, 0], [0, 1], [-1, 0], [0, -1]];      // east, south, west, north: water is on the right hand
export function waterOutlines(surfaceAt) {
  const own = surfaceAt(0, 0), n = Math.sqrt(own.length);
  if (!Number.isInteger(n)) throw Error('Invalid surface grid');
  if (!own.includes(WATER_SURFACE)) return [];
  const pad = Math.min(PAD, n), W = n + 2 * pad + 2, wet = new Uint8Array(W * W);       // one dry square all round
  for (let dz = -1; dz <= 1; dz++) for (let dx = -1; dx <= 1; dx++) {
    const grid = dx || dz ? surfaceAt(dx, dz) : own;
    if (grid?.length !== own.length) continue;
    for (let y = dz < 0 ? n - pad : 0; y < (dz > 0 ? pad : n); y++) for (let x = dx < 0 ? n - pad : 0; x < (dx > 0 ? pad : n); x++)
      if (grid[y * n + x] === WATER_SURFACE) wet[(y + dz * n + pad + 1) * W + x + dx * n + pad + 1] = 1;
  }
  // out[corner]: bit d = an unwalked outline edge leaves that corner in direction d
  const out = new Uint8Array(W * W);
  for (let i = W; i < W * W - W; i++) if (wet[i]) {
    if (!wet[i - W]) out[i] |= 1;
    if (!wet[i + 1]) out[i + 1] |= 2;
    if (!wet[i + W]) out[i + W + 1] |= 4;
    if (!wet[i - 1]) out[i + W] |= 8;
  }
  const loops = [];
  for (let start = 0; start < out.length; start++) while (out[start]) {
    const pts = []; let at = start, d = 31 - Math.clz32(out[start] & -out[start]);
    do {
      out[at] &= ~(1 << d); pts.push([at % W - pad - 1, Math.floor(at / W) - pad - 1]);
      at += STEP[d][0] + STEP[d][1] * W;
      // left first: squares that touch only at a corner stay one creek
      for (const turn of [3, 0, 1]) if (out[at] >> ((d + turn) % 4) & 1) { d = (d + turn) % 4; break; }
    } while (at !== start || out[at] >> d & 1);
    const loop = clipLoop(simplifyLoop(smoothLoop(pts)), -EDGE, n + EDGE);
    if (loop.length > 2) loops.push(Float32Array.from(loop.flat()));
  }
  return loops;
}
// which neighbours waterOutlines needs: [dx, dz] of those the water reaches
export function waterNeighbours(surface) {
  const n = Math.sqrt(surface.length), need = new Set(), last = n - 1;
  for (let i = 0; i < n; i++) for (const [x, y] of [[i, 0], [i, last], [0, i], [last, i]]) {
    if (surface[y * n + x] !== WATER_SURFACE) continue;
    const dx = x < PAD ? -1 : x > last - PAD ? 1 : 0, dz = y < PAD ? -1 : y > last - PAD ? 1 : 0;
    if (dx) need.add(`${dx},0`); if (dz) need.add(`0,${dz}`); if (dx && dz) need.add(`${dx},${dz}`);
  }
  return [...need].map(k => k.split(',').map(Number));
}
// Gaussian average along a loop of 1 m steps, plus the same again of what it took off, so small ponds keep their size
function smoothLoop(pts) {
  const sigma = Math.min(SIGMA, pts.length / 10), weights = [];
  let sum = 0;
  for (let k = -REACH; k <= REACH; k++) { const w = Math.exp(-k * k / (2 * sigma * sigma)); weights.push(w); sum += w; }
  const n = pts.length, at = Array.from({ length: n + 2 * REACH }, (_, i) => (i + n * REACH - REACH) % n);    // the loop with both ends carried on
  const blur = v => {                       // one coordinate
    const long = Float64Array.from(at, i => v[i]), out = new Float64Array(n);
    for (let i = 0; i < n; i++) { let t = 0; for (let k = 0; k < weights.length; k++) t += long[i + k] * weights[k]; out[i] = t / sum; }
    return out;
  };
  const [xs, ys] = [0, 1].map(axis => {
    const v = Float64Array.from(pts, p => p[axis]), once = blur(v), lost = blur(v.map((c, i) => c - once[i]));
    return once.map((c, i) => c + lost[i]);
  });
  return pts.map((_, i) => [xs[i], ys[i]]);
}
// drop points within 5 cm of the line between their neighbours (Douglas-Peucker from the first point round to itself)
function simplifyLoop(pts) {
  const p = [...pts, pts[0]], keep = new Uint8Array(p.length), stack = [[0, p.length - 1]]; keep[0] = 1;
  while (stack.length) {
    const [a, b] = stack.pop(), [ax, ay] = p[a], dx = p[b][0] - ax, dy = p[b][1] - ay, len = dx * dx + dy * dy;
    let far = .05 ** 2, index = -1;
    for (let i = a + 1; i < b; i++) {
      const u = len ? Math.max(0, Math.min(1, ((p[i][0] - ax) * dx + (p[i][1] - ay) * dy) / len)) : 0;
      const e = (p[i][0] - ax - u * dx) ** 2 + (p[i][1] - ay - u * dy) ** 2;
      if (e > far) { far = e; index = i; }
    }
    if (index >= 0) { keep[index] = 1; stack.push([a, index], [index, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
// the part of a loop inside the square lo … hi
function clipLoop(pts, lo, hi) {
  for (const [axis, limit, sign] of [[0, lo, 1], [0, hi, -1], [1, lo, 1], [1, hi, -1]]) {
    const inside = p => (p[axis] - limit) * sign >= 0, next = [];
    pts.forEach((p, i) => {
      const q = pts[(i + 1) % pts.length];
      if (inside(p)) next.push(p);
      if (inside(p) === inside(q)) return;
      const t = (limit - p[axis]) / (q[axis] - p[axis]), cross = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
      cross[axis] = limit; next.push(cross);
    });
    pts = next;
  }
  return pts;
}
const trace = (ctx, points, close) => {
  ctx.beginPath(); points.forEach((p, i) => i ? ctx.lineTo(p[0], p[1]) : ctx.moveTo(p[0], p[1]));
  if (close) ctx.closePath();
};
// Both ends 1 m longer: strips meet end to end at junctions, and antialiased butt ends would leave a pale hairline there.
const lengthen = points => {
  const out = points.slice(), n = out.length - 1;
  const past = (a, b) => { const d = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1; return [a[0] + (a[0] - b[0]) / d, a[1] + (a[1] - b[1]) / d]; };
  out[0] = past(points[0], points[1]); out[n] = past(points[n], points[n - 1]);
  return out;
};
// ctx: world metres → pixels already set. tile: a decoded tile.json
export function paintStreets(ctx, tile) {
  ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
  ctx.fillStyle = 'rgb(210,206,198)'; ctx.strokeStyle = 'rgb(105,101,95)'; ctx.lineWidth = 1;
  for (const b of tile.buildings || []) { trace(ctx, b.pts, true); ctx.fill(); ctx.stroke(); }
  for (const [kind, [fill, edge, width]] of Object.entries(ROADS)) {
    const lines = [], gores = [];
    // a link (ramp) keeps its own narrower strip
    for (const r of tile.paths || []) if (r.pts.length > 1 && mapRoadKind(r) === kind)
      lines.push([lengthen(r.pts), (r.cls || '').split(':')[0].includes('_link') ? Math.min(width, r.w) : width]);
    for (const j of tile.junctions || []) {
      if (mapJunctionKind(j) !== kind) continue;
      if (j.gore) { gores.push(j.ring); continue; }        // pavement, not a full-width spoke that would hide the split
      j.ring.forEach((p, i) => {
        if (p[3] !== 0) return;
        const q = j.ring[(i + 1) % j.ring.length];
        lines.push([lengthen([j.c, [(p[0] + q[0]) / 2, (p[1] + q[1]) / 2]]), width]);
      });
    }
    for (const [colour, extra] of [[edge, 4], [fill, 0]]) {
      ctx.strokeStyle = ctx.fillStyle = colour;
      for (const [points, w] of lines) { ctx.lineWidth = w + extra; trace(ctx, points); ctx.stroke(); }
      for (const ring of gores) { trace(ctx, ring, true); ctx.fill(); }
    }
  }
}
