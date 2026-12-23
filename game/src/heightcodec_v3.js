// H3Q0 flag8 restores original float32 bits; legacy flag0 remains readable.
export function decodeHeightsV3(buffer) {
  const v = new DataView(buffer);
  if (v.byteLength < 16 || v.getUint32(0, true) !== 0x30513348) throw Error('Invalid v3 height header');
  const n = v.getUint16(4, true), flags = v.getUint16(6, true), base = v.getFloat32(8, true), count = v.getUint32(12, true);
  if (!n || (flags !== 0 && flags !== 8 && flags !== 16) || !Number.isFinite(base)) throw Error('Unsupported height header');
  if (flags === 16) return decodeLand(v, n, base, count);
  if (flags === 8) {
    const length = n*n;
    if (v.getUint32(8,true) !== 0 || count !== 0 || v.byteLength !== 16 + 4*length) throw Error('Invalid lossless height payload');
    const bits = new Uint32Array(length);
    for (let i = 0; i < length; i++) {
      const zig = (v.getUint8(16+i) | (v.getUint8(16+length+i) << 8) |
        (v.getUint8(16+2*length+i) << 16) | (v.getUint8(16+3*length+i) << 24)) >>> 0;
      bits[i] = ((zig >>> 1) ^ -(zig & 1)) >>> 0;
    }
    // Reverse vertical differencing twice, then horizontal once. Each store
    // wraps modulo 2^32; sums are exact within JavaScript's integer range.
    for (let pass = 0; pass < 2; pass++) {
      for (let i = n; i < length; i++) bits[i] = (bits[i] + bits[i-n]) >>> 0;
    }
    for (let row = 0; row < n; row++) {
      for (let col = 1; col < n; col++) {
        const i = row*n+col; bits[i] = (bits[i] + bits[i-1]) >>> 0;
      }
    }
    const out = new ArrayBuffer(length*4), result = new DataView(out);
    for (let i = 0; i < length; i++) {
      result.setUint32(i*4, bits[i], true);
      if (!Number.isFinite(result.getFloat32(i*4, true))) throw Error('Nonfinite decoded heights');
    }
    return out;
  }
  const end = 16 + 2*n*n;
  if (v.byteLength !== end + count*8) throw Error('Invalid legacy height payload');
  const q = new Uint16Array(n*n), out = new Float32Array(n*n);
  for (let i = 0; i < q.length; i++) {
    const zig = v.getUint16(16+2*i, true), residual = (zig >>> 1) ^ -(zig & 1);
    const left = i%n ? q[i-1] : 0, up = i>=n ? q[i-n] : 0, diagonal = i>=n && i%n ? q[i-n-1] : 0;
    q[i] = (left+up-diagonal+residual) & 65535;
    out[i] = base+q[i]*.02;
  }
  const seen = new Set();
  for (let i = 0; i < count; i++) {
    const index = v.getUint32(end+8*i, true), value = v.getFloat32(end+8*i+4, true);
    if (index >= out.length || !Number.isFinite(value) || seen.has(index)) throw Error('Invalid height correction');
    seen.add(index); out[index] = value;
  }
  for (const value of out) if (!Number.isFinite(value)) throw Error('Nonfinite decoded heights');
  return out.buffer;
}

// Flag 16 predicts open land on a 1/16 m lattice. Keep carved heights exact.
// Integrate the predictor separately so exceptions never propagate.
function decodeLand(v, n, base, count) {
  const size = n*n, mask = 16 + 2*size, values = mask + Math.ceil(size/8);
  if (!Number.isInteger(base) || v.byteLength !== values + 4*count) throw Error('Invalid land header');
  const row = new Uint16Array(n), h = new Float32Array(size), bits = new Uint32Array(h.buffer);
  let k = 0;
  for (let i = 0; i < size;) {
    let q = 0;
    for (let x = 0; x < n; x++, i++) {
      const zig = v.getUint8(16+i) | (v.getUint8(16+size+i) << 8);
      row[x] += (zig >>> 1) ^ -(zig & 1);
      q = (q + row[x]) & 65535;
      if (v.getUint8(mask+(i>>3)) & (128 >> (i&7))) {
        if (k >= count) throw Error('Missing land exception');
        const j = values+k++;
        bits[i] = v.getUint8(j) | (v.getUint8(j+count) << 8) |
          (v.getUint8(j+2*count) << 16) | (v.getUint8(j+3*count) << 24);
        if (!Number.isFinite(h[i])) throw Error('Invalid land height');
      } else h[i] = base + q/16;
    }
  }
  if (k !== count) throw Error('Unused land exceptions');
  return h.buffer;
}
