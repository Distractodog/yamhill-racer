// Writes a vehicle's levels into one file; game/src/look/packedmodel.js reads it.
//   'YRM1', length of the header, header (JSON), then for each part: corners (4 × uint16: place in the part's box, and
//   its surface + 256 × what it moves with), light directions (2 × int16, folded onto an octahedron), triangles (uint16 or uint32)
const oct = (x, y, z) => { const s = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1; let u = x / s, v = y / s; if (z < 0) [u, v] = [(1 - Math.abs(v)) * (u < 0 ? -1 : 1), (1 - Math.abs(u)) * (v < 0 ? -1 : 1)]; return [Math.round(u * 32767), Math.round(v * 32767)]; };

// parts: { name, level, p, n, tag } as loose triangles; about: anything the game needs to know (surfaces, credit, places)
export function pack(parts, about) {
  const chunks = [], list = []; let at = 0; const add = a => { const b = Buffer.from(a.buffer, a.byteOffset, a.byteLength), from = at; chunks.push(b); at += b.length; if (at % 4) { const pad = 4 - at % 4; chunks.push(Buffer.alloc(pad)); at += pad; } return from; };
  for (const { name, level, p, n, tag } of parts) {
    const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i++) { lo[i % 3] = Math.min(lo[i % 3], p[i]); hi[i % 3] = Math.max(hi[i % 3], p[i]); }
    const size = hi.map((v, k) => Math.max(1e-6, v - lo[k])), seen = new Map(), corners = [], lights = [], index = [];
    for (let i = 0; i < p.length / 3; i++) {
      const c = [0, 1, 2].map(k => Math.round((p[i * 3 + k] - lo[k]) / size[k] * 65535)), l = oct(n[i * 3], n[i * 3 + 1], n[i * 3 + 2]), t = tag[i / 3 | 0], key = `${c},${t},${Math.round(l[0] / 24)},${Math.round(l[1] / 24)}`;
      let j = seen.get(key); if (j === undefined) { seen.set(key, j = lights.length / 2); corners.push(...c, t); lights.push(...l); } index.push(j);
    }
    const count = lights.length / 2; list.push({ name, level, lo, size, corners: count, triangles: index.length / 3, at: [add(Uint16Array.from(corners)), add(Int16Array.from(lights)), add(count < 65536 ? Uint16Array.from(index) : Uint32Array.from(index))] });
  }
  let head = Buffer.from(JSON.stringify({ ...about, parts: list })); head = Buffer.concat([head, Buffer.alloc((4 - head.length % 4) % 4, 32)]); const start = Buffer.alloc(8); start.write('YRM1', 'latin1'); start.writeUInt32LE(head.length, 4);
  return Buffer.concat([start, head, ...chunks]);
}
