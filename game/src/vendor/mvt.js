// Minimal Mapbox Vector Tile (protobuf) decoder, written for Yamhill Racer from the public specifications:
// Protocol Buffers encoding (https://protobuf.dev/programming-guides/encoding/) and the Mapbox Vector Tile
// Specification 2.1 (https://github.com/mapbox/vector-tile-spec). No third-party code is copied.
//
// MIT License
// Copyright (c) 2026 Yamhill Racer contributors
// Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
// documentation files (the "Software"), to deal in the Software without restriction, including without limitation
// the rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and
// to permit persons to whom the Software is furnished to do so, subject to the following conditions:
// The above copyright notice and this permission notice shall be included in all copies or substantial portions
// of the Software.
// THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO
// THE WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
// AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF
// CONTRACT, TORT OR OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS
// IN THE SOFTWARE.
//
// decodeVectorTile(bytes, layers?) → { [layerName]: { extent, features: [{ id, type, props, rings }] } }
// type: 1 point, 2 line, 3 polygon. rings: arrays of [x, y] in tile units (0..extent); for polygons each ring is
// closed implicitly (first point not repeated). Pass a Set of layer names to skip decoding the others.

const utf8 = new TextDecoder();

class Reader {
  constructor(buf, pos = 0, end = buf.length) { this.buf = buf; this.pos = pos; this.end = end; this.view = null; }
  varint() {
    const b = this.buf; let v = 0, shift = 0, byte;
    do {
      if (this.pos >= this.end) throw new Error('mvt: truncated varint');
      byte = b[this.pos++];
      v += shift < 28 ? (byte & 0x7f) << shift : (byte & 0x7f) * 2 ** shift;
      shift += 7;
    } while (byte & 0x80);
    return v;
  }
  svarint() { const v = this.varint(); return v % 2 === 1 ? (v + 1) / -2 : v / 2; }
  bytes() { const n = this.varint(), s = this.pos; this.pos += n; if (this.pos > this.end) throw new Error('mvt: truncated'); return [s, this.pos]; }
  string() { const [s, e] = this.bytes(); return utf8.decode(this.buf.subarray(s, e)); }
  fixed(n) {
    this.view ??= new DataView(this.buf.buffer, this.buf.byteOffset, this.buf.byteLength);
    const p = this.pos; this.pos += n;
    return n === 4 ? this.view.getFloat32(p, true) : this.view.getFloat64(p, true);
  }
  packed() {
    const [s, e] = this.bytes(), out = [], save = this.end; this.end = e;
    const at = this.pos; this.pos = s;
    while (this.pos < e) out.push(this.varint());
    this.pos = at; this.end = save;
    return out;
  }
  skip(wire) {
    if (wire === 0) this.varint();
    else if (wire === 1) this.pos += 8;
    else if (wire === 2) this.bytes();
    else if (wire === 5) this.pos += 4;
    else throw new Error(`mvt: unknown wire type ${wire}`);
  }
  // calls fn(field, wire) for each field in [pos, end); fn returns true when it consumed the value
  fields(fn) {
    while (this.pos < this.end) {
      const tag = this.varint(), field = tag >>> 3, wire = tag & 7;
      if (!fn(field, wire)) this.skip(wire);
    }
  }
  sub(fn) { const [s, e] = this.bytes(); const r = new Reader(this.buf, s, e); r.view = this.view; fn(r); }
}

function readValue(r) {
  let v = null;
  r.fields((f, w) => {
    if (f === 1 && w === 2) v = r.string();
    else if (f === 2 && w === 5) v = r.fixed(4);
    else if (f === 3 && w === 1) v = r.fixed(8);
    else if ((f === 4 || f === 5) && w === 0) v = r.varint();
    else if (f === 6 && w === 0) v = r.svarint();
    else if (f === 7 && w === 0) v = !!r.varint();
    else return false;
    return true;
  });
  return v;
}

// command stream → rings / lines / points
function geometry(cmds) {
  const rings = []; let ring = null, x = 0, y = 0;
  for (let i = 0; i < cmds.length;) {
    const c = cmds[i++], id = c & 7, n = c >>> 3;
    if (id === 1 || id === 2) {
      for (let k = 0; k < n; k++) {
        const a = cmds[i++], b = cmds[i++];
        x += (a >>> 1) ^ -(a & 1); y += (b >>> 1) ^ -(b & 1);
        if (id === 1) { ring = []; rings.push(ring); }
        ring.push([x, y]);
      }
    } else if (id !== 7) throw new Error(`mvt: unknown command ${id}`);
  }
  return rings;
}

function readLayer(r, wanted) {
  let name = '', extent = 4096; const keys = [], values = [], raw = [];
  r.fields((f, w) => {
    if (f === 1 && w === 2) name = r.string();
    else if (f === 5 && w === 0) extent = r.varint();
    else if (f === 3 && w === 2) keys.push(r.string());
    else if (f === 4 && w === 2) r.sub(v => values.push(readValue(v)));
    else if (f === 2 && w === 2) raw.push(r.bytes());
    else return false;
    return true;
  });
  if (wanted && !wanted.has(name)) return null;
  const features = raw.map(([s, e]) => {
    const fr = new Reader(r.buf, s, e); fr.view = r.view;
    const ft = { id: 0, type: 0, props: {}, rings: [] }; let tags = [], cmds = [];
    fr.fields((f, w) => {
      if (f === 1 && w === 0) ft.id = fr.varint();
      else if (f === 2 && w === 2) tags = fr.packed();
      else if (f === 3 && w === 0) ft.type = fr.varint();
      else if (f === 4 && w === 2) cmds = fr.packed();
      else return false;
      return true;
    });
    for (let i = 0; i + 1 < tags.length; i += 2) ft.props[keys[tags[i]]] = values[tags[i + 1]];
    ft.rings = geometry(cmds);
    return ft;
  });
  return { name, extent, features };
}

export function decodeVectorTile(bytes, wanted = null) {
  const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  const r = new Reader(buf), out = {};
  r.fields((f, w) => {
    if (f !== 3 || w !== 2) return false;
    r.sub(l => { const layer = readLayer(l, wanted); if (layer) out[layer.name] = layer; });
    return true;
  });
  return out;
}
