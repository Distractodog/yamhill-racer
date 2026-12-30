import * as THREE from '../../vendor/three/three.module.js';
// What the detailed look needs to know about each corner of a road's mesh, four small whole numbers: cm left of the
// middle, half the road's width in cm (0: not a plain strip), kind + 8 × flags, and distance along the strip in 5 cm steps.
// Flags combine 1 for a left sidewalk, 2 for right and 4 × decimetres into the last 8 m before a junction.
// The kind is read from the paint colour, so roads.js draws both looks with the same triangles.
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
  quad(at, o0, o1, s0, s1, half, flags0, flags1, turn1, turn2) {
    let i = at * 4; if (i + 24 > this.data.length) { const more = new Int16Array(Math.max(this.data.length * 2, i + 24)); more.set(this.data); this.data = more; }
    const d = this.data; this.used = i + 24;
    d[i++] = o0; d[i++] = half; d[i++] = flags0; d[i++] = s0;
    d[i++] = o1; d[i++] = half; d[i++] = turn1 ? flags1 : flags0; d[i++] = turn1 ? s1 : s0;
    d[i++] = o1; d[i++] = half; d[i++] = turn1 ? flags0 : flags1; d[i++] = turn1 ? s0 : s1;
    d[i++] = o0; d[i++] = half; d[i++] = flags0; d[i++] = s0;
    d[i++] = turn2 ? o0 : o1; d[i++] = half; d[i++] = flags1; d[i++] = s1;
    d[i++] = turn2 ? o1 : o0; d[i++] = half; d[i++] = flags1; d[i++] = s1;
  }
}
// The same triangles with every corner that several of them share kept once: a road has nearly four times as many corners
// as places, and the graphics chip works each one out. In a quad (0 1 2, 0 2 3) two of the six are known repeats.
export function shareCorners(g) {
  const P = g.attributes.position.array, C = g.attributes.color.array, L = g.attributes.lane.array, n = P.length / 3; let size = 1024; while (size < n) size *= 2;
  const slots = new Int32Array(size), p = new Int32Array(P.buffer, P.byteOffset, P.length), c = new Int32Array(C.buffer, C.byteOffset, C.length), l = new Int32Array(L.buffer, L.byteOffset, n * 2), first = new Uint32Array(n), index = new Uint32Array(n); let m = 0;
  const same = (a, b) => p[a * 3] === p[b * 3] && p[a * 3 + 1] === p[b * 3 + 1] && p[a * 3 + 2] === p[b * 3 + 2] && l[a * 2] === l[b * 2] && l[a * 2 + 1] === l[b * 2 + 1] && c[a * 3] === c[b * 3] && c[a * 3 + 1] === c[b * 3 + 1] && c[a * 3 + 2] === c[b * 3 + 2];
  for (let i = 0; i < n; i++) {
    const t = i % 6; if (t === 3 && same(i, i - 3)) { index[i] = index[i - 3]; continue; } if (t === 4 && same(i, i - 2)) { index[i] = index[i - 2]; continue; }
    const a = i * 3; let h = Math.imul(p[a], 73856093) ^ Math.imul(p[a + 1], 19349663) ^ Math.imul(p[a + 2], 83492791) ^ Math.imul(l[i * 2 + 1] ^ l[i * 2] << 7, 40503) ^ Math.imul(c[a], 2654435761); h = (h ^ h >>> 15) & size - 1;
    for (;; h = h + 1 & size - 1) { const k = slots[h]; if (!k || same(first[k - 1], i)) break; }
    if (!slots[h]) { first[m] = i; slots[h] = ++m; } index[i] = slots[h] - 1;
  }
  const position = new Float32Array(m * 3), color = new Uint16Array(m * 4), lane = new Int16Array(m * 4);
  for (let k = 0; k < m; k++) {
    const a = first[k] * 3, b = first[k] * 4, u = k * 3, v = k * 4; position[u] = P[a]; position[u + 1] = P[a + 1]; position[u + 2] = P[a + 2];
    color[v] = Math.min(1, C[a]) * 65535 + .5; color[v + 1] = Math.min(1, C[a + 1]) * 65535 + .5; color[v + 2] = Math.min(1, C[a + 2]) * 65535 + .5; color[v + 3] = 65535; lane[v] = L[b]; lane[v + 1] = L[b + 1]; lane[v + 2] = L[b + 2]; lane[v + 3] = L[b + 3];
  }
  const out = new THREE.BufferGeometry(); out.boundingSphere = g.boundingSphere; out.setAttribute('position', new THREE.BufferAttribute(position, 3)); out.setAttribute('color', new THREE.BufferAttribute(color, 4, true)); out.setAttribute('lane', new THREE.BufferAttribute(lane, 4));
  out.setIndex(new THREE.BufferAttribute(m < 65536 ? new Uint16Array(index) : index, 1)); return out;
}
