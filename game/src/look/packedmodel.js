// Reads a vehicle made by tools/look/import (its format is told in pack.mjs there): fetched once, when first asked for.
const files = new Map();

export function unpack(buffer) {
  const v = new DataView(buffer); if (v.getUint32(0, true) !== 0x314d5259) throw new Error('not a packed model');
  const n = v.getUint32(4, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, n))), from = 8 + n;
  head.parts = head.parts.map(({ at, lo, size, corners, triangles, ...part }) => {
    const c = new Uint16Array(buffer, from + at[0], corners * 4), l = new Int16Array(buffer, from + at[1], corners * 2), position = new Float32Array(corners * 3), normal = new Float32Array(corners * 3), tag = new Uint8Array(corners), bone = new Uint8Array(corners);
    for (let i = 0; i < corners; i++) {
      for (let k = 0; k < 3; k++) position[i * 3 + k] = lo[k] + c[i * 4 + k] / 65535 * size[k]; tag[i] = c[i * 4 + 3] & 255; bone[i] = c[i * 4 + 3] >> 8;
      let x = l[i * 2] / 32767, y = l[i * 2 + 1] / 32767; const z = 1 - Math.abs(x) - Math.abs(y); if (z < 0) { const u = x; x = (1 - Math.abs(y)) * (x < 0 ? -1 : 1); y = (1 - Math.abs(u)) * (y < 0 ? -1 : 1); }
      const s = 1 / Math.sqrt(x * x + y * y + z * z); normal[i * 3] = x * s; normal[i * 3 + 1] = y * s; normal[i * 3 + 2] = z * s;
    }
    return { ...part, position, normal, tag, bone, index: corners < 65536 ? new Uint16Array(buffer, from + at[2], triangles * 3) : new Uint32Array(buffer, from + at[2], triangles * 3) };
  });
  return head;
}
// → a promise of the model; a failed download is asked for again the next time
export function packed(url) {
  let p = files.get(url);
  if (!p) { files.set(url, p = fetch(url).then(r => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.arrayBuffer(); }).then(unpack)); p.catch(() => files.delete(url)); }
  return p;
}
