// What the detailed look needs to know about each corner of a road's mesh, four small whole numbers: cm left of the
// middle, half the road's width in cm (0: not a plain strip), kind + 8 × sidewalks (1 left, 2 right), and how far along
// it lies in 5 cm steps. The kind is read from the paint colour, so roads.js draws both looks with the same triangles.
// Kinds: 0 asphalt, 1 paint, 2 sidewalk and kerb, 3 flat paving, 4 gravel, 5 dirt, 6 the sloping side of asphalt.
export function laneAttribute(C, lanes, kinds) {
  const n = C.length / 3, out = new Int16Array(n * 4), given = lanes ? Math.min(lanes.used, n * 4) : 0;
  if (given) out.set(lanes.data.subarray(0, given));
  const memo = new Map(); let lr = -1, lg = -1, lb = -1, last = -1;
  const kindOf = v => {                            // -1: not a known colour; a mesh has only a few dozen different ones
    const r = C[v * 3], g = C[v * 3 + 1], b = C[v * 3 + 2]; if (r === lr && g === lg && b === lb) return last;
    lr = r; lg = g; lb = b; const key = (Math.round(r * 65535) * 65536 + Math.round(g * 65535)) * 65536 + Math.round(b * 65535); last = memo.get(key);
    if (last === undefined) {
      last = -1; let best = 1e-4; for (const [c, k] of kinds) { const d = (r - c[0]) ** 2 + (g - c[1]) ** 2 + (b - c[2]) ** 2; if (d < best) { best = d; last = k; } }
      memo.set(key, last);
    }
    return last;
  };
  for (let i = 0; i < n; i += 3) {                 // whole triangles, by their first corner that is a known colour
    let kind = kindOf(i); if (kind < 0) kind = kindOf(i + 1); if (kind < 0) kind = kindOf(i + 2);
    if (kind < 0) kind = 0;                        // mended asphalt: its own colours, a little lighter or darker
    for (let q = i * 4 + 2; q < i * 4 + 12; q += 4) out[q] = kind + 8 * out[q];
  }
  return out;
}
// where on the road the corners lie, written while the strips are made (roads.js)
export class Lanes {
  constructor() { this.data = new Int16Array(4096); this.used = 0; }
  // two triangles, from corner `at`: offsets o and distances s at both ends, as roads.js draws them; turn1, turn2: that triangle was turned round
  quad(at, o0, o1, s0, s1, half, sides, turn1, turn2) {
    let i = at * 4; if (i + 24 > this.data.length) { const more = new Int16Array(Math.max(this.data.length * 2, i + 24)); more.set(this.data); this.data = more; }
    const d = this.data; this.used = i + 24;
    d[i++] = o0; d[i++] = half; d[i++] = sides; d[i++] = s0;
    d[i++] = o1; d[i++] = half; d[i++] = sides; d[i++] = turn1 ? s1 : s0;
    d[i++] = o1; d[i++] = half; d[i++] = sides; d[i++] = turn1 ? s0 : s1;
    d[i++] = o0; d[i++] = half; d[i++] = sides; d[i++] = s0;
    d[i++] = turn2 ? o0 : o1; d[i++] = half; d[i++] = sides; d[i++] = s1;
    d[i++] = turn2 ? o1 : o0; d[i++] = half; d[i++] = sides; d[i++] = s1;
  }
}
