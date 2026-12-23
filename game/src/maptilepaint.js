// The street picture of one map tile (1 m per pixel), painted from what the tile already has: its ground picture,
// blue where surface.bin says pond / river bed, then buildings and roads. Same order, colours and widths as
// tools/minimap_roads.py paints the overview with. Used by minimapdetailworker.js; plain functions, testable in Node.
export const WATER = [86, 150, 205], WATER_SURFACE = 5;
export const ROADS = {                 // [fill, outline, width in metres: a bit wider than real so they read]
  trail: ['rgb(218,151,83)', 'rgb(103,65,31)', 8],
  gravel: ['rgb(226,209,169)', 'rgb(112,96,69)', 10],
  asphalt: ['rgb(65,70,79)', 'rgb(245,245,235)', 14],
};
// surface classes (n × n) → { x, y, w, h, pixels } RGBA of the water's bounding box, or null for a dry tile
export function waterPixels(surface) {
  const n = Math.sqrt(surface.length);
  if (!Number.isInteger(n)) throw Error('Invalid surface grid');
  let x0 = n, y0 = n, x1 = -1, y1 = -1;
  for (let i = surface.indexOf(WATER_SURFACE); i >= 0; i = surface.indexOf(WATER_SURFACE, i + 1)) {
    const x = i % n, y = (i - x) / n;
    if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  if (x1 < 0) return null;
  const w = x1 - x0 + 1, h = y1 - y0 + 1, pixels = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (surface[(y + y0) * n + x + x0] !== WATER_SURFACE) continue;
    const o = (y * w + x) * 4;
    pixels[o] = WATER[0]; pixels[o + 1] = WATER[1]; pixels[o + 2] = WATER[2]; pixels[o + 3] = 255;
  }
  return { x: x0, y: y0, w, h, pixels };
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
    for (const r of tile.paths || []) if (r.kind === kind && r.pts.length > 1)
      lines.push([lengthen(r.pts), (r.cls || '').split(':')[0].includes('_link') ? Math.min(width, r.w) : width]);
    for (const j of tile.junctions || []) {
      if (j.kind !== kind) continue;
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
