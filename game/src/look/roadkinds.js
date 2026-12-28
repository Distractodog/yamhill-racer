// What the detailed look needs to know about each corner of a road's mesh, four small whole numbers: cm left of the
// middle, half the road's width in cm (0: not a plain strip), kind + 8 × sidewalks (1 left, 2 right), and how far along
// it lies in 5 cm steps. The kind is read from the paint colour, so roads.js draws both looks with the same triangles.
// Kinds: 0 asphalt, 1 paint, 2 sidewalk and kerb, 3 flat paving, 4 gravel, 5 dirt, 6 the sloping side of asphalt.
export function laneAttribute(C, lanes, kinds) {
  const n = C.length / 3, out = new Int16Array(n * 4);
  const known = kinds.map(([c, k]) => [...c, k]);
  for (let i = 0; i < n; i += 3) {                 // whole triangles, by their first corner that is a known colour
    let kind = -1, best = 1e-4;
    for (let v = i; v < i + 3 && kind < 0; v++) for (const [r, g, b, k] of known) {
      const d = (C[v * 3] - r) ** 2 + (C[v * 3 + 1] - g) ** 2 + (C[v * 3 + 2] - b) ** 2; if (d < best) { best = d; kind = k; }
    }
    if (kind < 0) kind = 0;                        // mended asphalt: its own colours, a little lighter or darker
    for (let v = i; v < i + 3; v++) {
      const q = v * 4; out[q] = lanes[v * 4] || 0; out[q + 1] = lanes[v * 4 + 1] || 0; out[q + 2] = kind + 8 * (lanes[v * 4 + 2] || 0); out[q + 3] = lanes[v * 4 + 3] || 0;
    }
  }
  return out;
}
