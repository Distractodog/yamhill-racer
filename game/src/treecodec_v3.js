// TRV3: see tools/treecodec_v3.py. Output retains the existing [x,z,h,type] contract.
export function decodeTrees(buffer) {
  const a = new Uint8Array(buffer), v = new DataView(buffer);
  if (a.length < 20 || a[0] !== 84 || a[1] !== 82 || a[2] !== 86 || a[3] !== 51) throw new Error('Invalid tree header');
  const n = v.getUint32(4, true), tx = v.getInt32(8, true), tz = v.getInt32(12, true), ne = v.getUint32(16, true);
  if (ne === 0xfffffffe) return decodeGrid(a, n, tx, tz);
  if (ne === 0xffffffff) return decodeExact(a, v, n, tx, tz);
  if (a.length !== 20 + n * 9 + ne * 12) throw new Error('Invalid tree payload length');
  const out = new ArrayBuffer(n * 16), dv = new DataView(out), h0 = 20 + n * 5;
  for (let i = 0; i < n; i++) {
    const flags = a[20 + n * 4 + i], j = i * 16;
    if (flags & 248) throw new Error('Unknown tree flags');
    dv.setFloat32(j, tx * 2000 - 1000 + ((a[20 + i] | (a[20 + n + i] << 8)) * 2 + ((flags >> 1) & 1)) * .02, true);
    dv.setFloat32(j + 4, tz * 2000 - 1000 + ((a[20 + n * 2 + i] | (a[20 + n * 3 + i] << 8)) * 2 + ((flags >> 2) & 1)) * .02, true);
    for (let b = 0; b < 4; b++) dv.setUint8(j + 8 + b, a[h0 + b * n + i]);
    dv.setFloat32(j + 12, flags & 1, true);
  }
  const seen = new Set();
  for (let i = 0, j = 20 + n * 9; i < ne; i++, j += 12) {
    const index = v.getUint32(j, true);
    if (index >= n || seen.has(index)) throw new Error('Invalid tree exception index');
    seen.add(index);
    dv.setFloat32(index * 16, v.getFloat32(j + 4, true), true);
    dv.setFloat32(index * 16 + 4, v.getFloat32(j + 8, true), true);
  }
  for (let i = 0; i < n * 16; i += 4) if (!Number.isFinite(dv.getFloat32(i, true))) throw new Error('Nonfinite decoded tree');
  return out;
}

// Exact TRV3 subtype: XOR successive x/z float bits, separated into byte planes.
function decodeExact(a, v, n, tx, tz) {
  if(a.length!==20+n*13)throw Error('Invalid exact tree payload length');
  const out=new ArrayBuffer(n*16),dv=new DataView(out);
  for(let axis=0;axis<3;axis++){
    const o=20+axis*n*4;let previous=0;
    for(let i=0;i<n;i++){
      let bits=(a[o+i]|(a[o+n+i]<<8)|(a[o+2*n+i]<<16)|(a[o+3*n+i]<<24))>>>0;
      if(axis<2){bits=(bits^previous)>>>0;previous=bits;}
      dv.setUint32(i*16+axis*4,bits,true);
    }
  }
  const x0=tx*2000-1000,z0=tz*2000-1000;
  for(let i=0;i<n;i++){
    const flag=a[20+n*12+i];if(flag>2)throw Error('Invalid exact tree type flags');
    dv.setUint32(i*16+12,flag===1?0x3f800000:flag===2?0x80000000:0,true);
    const x=dv.getFloat32(i*16,true),z=dv.getFloat32(i*16+4,true),h=dv.getFloat32(i*16+8,true);
    if(!Number.isFinite(x)||!Number.isFinite(z)||!Number.isFinite(h))throw Error('Nonfinite decoded trees');
    if(x<x0||x>x0+2000||z<z0||z>z0+2000)throw Error('Tree outside tile core');
  }
  return out;
}

// Row-major occupancy of the baker's 7 m grid, quarter-metre heights and type bits.
function decodeGrid(a, n, tx, tz) {
  const cells = 286*286, start = 52 + Math.ceil(cells/8);
  if (n > cells || a.length !== start + n + Math.ceil(n/8) || (a[start-1] & 15))
    throw Error('Invalid tree grid length or padding');
  const out = new Float32Array(n*4);
  for (let i = 0; i < n; i++) {
    const h = a[start+i];
    if (h < 24 || h > 192) throw Error('Invalid tree height');
    out[4*i+2] = h/4;
    out[4*i+3] = (a[start+n+(i>>3)] >> (7-(i&7))) & 1;
  }
  positions(new DataView(a.buffer), 20, a.subarray(52, start), out, tx, tz);
  return out.buffer;
}

// PCG64 XSL-RR 128/64, matching the baker after the ground texture noise.
// Eight base-65536 limbs keep the multiply-and-add exact in Number arithmetic.
function positions(view, start, occupied, out, tx, tz) {
  const read = i => view.getUint16(start+2*i, true);
  let a=read(0), b=read(1), c=read(2), d=read(3), e=read(4), f=read(5), g=read(6), h=read(7);
  const ia=read(8), ib=read(9), ic=read(10), id=read(11), ie=read(12), iff=read(13), ig=read(14), ih=read(15);
  const carry = x => Math.floor(x/65536);
  for (let axis = 0; axis < 2; axis++) {
    const origin = (axis ? tz : tx)*2000-1000;
    let i = axis;
    for (let cell = 0; cell < 286*286; cell++) {
      const A = ia + 63045*a;
      const B = ib + 63045*b + 40908*a + carry(A);
      const C = ic + 63045*c + 40908*b + 57188*a + carry(B);
      const D = id + 63045*d + 40908*c + 57188*b + 17285*a + carry(C);
      const E = ie + 63045*e + 40908*d + 57188*c + 17285*b + 23972*a + carry(D);
      const F = iff + 63045*f + 40908*e + 57188*d + 17285*c + 23972*b + 8134*a + carry(E);
      const G = ig + 63045*g + 40908*f + 57188*e + 17285*d + 23972*c + 8134*b + 60677*a + carry(F);
      const H = ih + 63045*h + 40908*g + 57188*f + 17285*e + 23972*d + 8134*c + 60677*b + 9056*a + carry(G);
      a=A&65535; b=B&65535; c=C&65535; d=D&65535; e=E&65535; f=F&65535; g=G&65535; h=H&65535;
      if (!(occupied[cell>>3] & (128 >> (cell&7)))) continue;
      let lo = (a^e) | ((b^f)<<16), hi = (c^g) | ((d^h)<<16);
      if (h & 32768) { const t = lo; lo = hi; hi = t; }
      const r = (h>>10)&31;
      const upper = r ? ((hi>>>r) | (lo<<(32-r))) : hi;
      const lower = r ? ((lo>>>r) | (hi<<(32-r))) : lo;
      const u = ((upper>>>0)*2097152 + (lower>>>11)) / 9007199254740992;
      const center = origin + (axis ? Math.floor(cell/286) : cell%286)*7 + 3.5;
      out[i] = Math.min(origin+1999.99, Math.max(origin+.01, center+(-3.15 + 6.3*u)));
      i += 4;
    }
    if (i !== out.length + axis) throw Error("Invalid tree occupancy");
  }
}
