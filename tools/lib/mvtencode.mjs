// Minimal Mapbox Vector Tile encoder for tests (the inverse of game/src/vendor/mvt.js).
// encodeTile([{ name, extent = 4096, features: [{ type: 1|2|3, props: {}, rings: [[[x, y], …], …] }] }]) → Uint8Array
class Writer {
  constructor() { this.b = []; }
  varint(v) { while (v > 127) { this.b.push((v & 127) | 128); v = Math.floor(v / 128); } this.b.push(v); return this; }
  tag(field, wire) { return this.varint(field * 8 + wire); }
  bytes(field, arr) { this.tag(field, 2).varint(arr.length); for (const x of arr) this.b.push(x); return this; }
  string(field, s) { return this.bytes(field, [...new TextEncoder().encode(s)]); }
  packed(field, vals) { const w = new Writer(); for (const v of vals) w.varint(v); return this.bytes(field, w.b); }
}
const zz = n => (n << 1) ^ (n >> 31);

function geometry(type, rings) {
  const out = []; let x = 0, y = 0;
  for (const ring of rings) {
    const pts = type === 3 && ring.length > 1 && ring[0][0] === ring.at(-1)[0] && ring[0][1] === ring.at(-1)[1] ? ring.slice(0, -1) : ring;
    out.push(1 | (1 << 3), zz(pts[0][0] - x), zz(pts[0][1] - y)); [x, y] = pts[0];
    if (pts.length > 1) {
      out.push(2 | ((pts.length - 1) << 3));
      for (const p of pts.slice(1)) { out.push(zz(p[0] - x), zz(p[1] - y)); [x, y] = p; }
    }
    if (type === 3) out.push(7 | (1 << 3));
  }
  return out;
}

export function encodeTile(layers) {
  const tile = new Writer();
  for (const layer of layers) {
    const w = new Writer(), keys = [], values = [], vkey = [];
    w.varint(15 << 3).varint(2).string(1, layer.name);
    for (const f of layer.features) {
      const tags = [];
      for (const [k, v] of Object.entries(f.props || {})) {
        let ki = keys.indexOf(k); if (ki < 0) { ki = keys.length; keys.push(k); }
        const id = typeof v + ':' + v; let vi = vkey.indexOf(id); if (vi < 0) { vi = vkey.length; vkey.push(id); values.push(v); }
        tags.push(ki, vi);
      }
      const fw = new Writer();
      fw.packed(2, tags).tag(3, 0).varint(f.type).packed(4, geometry(f.type, f.rings));
      w.bytes(2, fw.b);
    }
    for (const k of keys) w.string(3, k);
    for (const v of values) {
      const vw = new Writer();
      if (typeof v === 'string') vw.string(1, v);
      else if (typeof v === 'boolean') vw.tag(7, 0).varint(v ? 1 : 0);
      else vw.tag(4, 0).varint(v);
      w.bytes(4, vw.b);
    }
    w.tag(5, 0).varint(layer.extent || 4096);
    tile.bytes(3, w.b);
  }
  return new Uint8Array(tile.b);
}
