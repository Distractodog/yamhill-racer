// Packs the inside of a car (inside_prep.py) for models/carinside.js: dash, steering wheel and seat with their pictures, and the lining.
//   node tools/look/import/inside.mjs <folder of inside_prep.py> <the body's .frames.json> <out.bin>
//   out: 'YRI1', length of the head, head (JSON), then per part corners (u16 × 3 place in lo…hi, u16 × 2 picture or surface, i8 × 4 light), index (u16), picture (WebP)
import fs from 'node:fs'; import path from 'node:path'; import { simplify } from './simplify.mjs';
const [dir, frameFile, out] = process.argv.slice(2), counts = JSON.parse(fs.readFileSync(`${dir}/counts.json`)), chunks = [], parts = []; let size = 0;
const add = x => { const b = Buffer.isBuffer(x) ? x : Buffer.from(x.buffer, x.byteOffset, x.byteLength), at = size, pad = (4 - b.length % 4) % 4; chunks.push(b, Buffer.alloc(pad)); size += b.length + pad; return at; };
for (const name of ['dash', 'wheel', 'seat', 'lining']) {
  if (!fs.existsSync(`${dir}/${name}.raw`)) continue; const raw = fs.readFileSync(`${dir}/${name}.raw`), b = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), [n, T, hasUv, hasTag] = new Uint32Array(b, 0, 4); let o = 16; const take = (A, k) => { const a = new A(b, o, k); o += a.byteLength; return a; };
  const P = take(Float32Array, n * 3), N = take(Float32Array, n * 3), I = take(Uint32Array, T * 3), uv = hasUv ? take(Float32Array, n * 2) : null, tag = hasTag ? take(Uint8Array, T) : new Uint8Array(T);
  let p = P, l = N, t = uv, index = I;
  if (uv) {
    const up = Uint32Array.from({ length: n }, (_, i) => i), top = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; }; for (let k = 0; k < T; k++) { up[top(I[k * 3 + 1])] = top(I[k * 3]); up[top(I[k * 3 + 2])] = top(I[k * 3]); }
    const of = Uint32Array.from({ length: T }, (_, k) => top(I[k * 3])), soup = { p: new Float32Array(T * 9), n: new Float32Array(T * 9), tag }; for (let i = 0; i < I.length; i++) for (let k = 0; k < 3; k++) { soup.p[i * 3 + k] = P[I[i] * 3 + k]; soup.n[i * 3 + k] = N[I[i] * 3 + k]; }
    if (T > counts[name]) index = simplify(soup, { target: counts[name], charts: { of, corner: I } }).index;
  } else {                                                   // the lining: by surface, its picture place says which
    const soup = { p: new Float32Array(T * 9), n: new Float32Array(T * 9), tag }; for (let i = 0; i < I.length; i++) for (let k = 0; k < 3; k++) { soup.p[i * 3 + k] = P[I[i] * 3 + k]; soup.n[i * 3 + k] = N[I[i] * 3 + k]; }
    const s = simplify(soup, { target: 3000, most: .006, hold: 4 }); p = s.p; l = s.n; index = Uint32Array.from({ length: s.tag.length * 3 }, (_, i) => i); t = new Float32Array(s.tag.length * 6); for (let i = 0; i < s.tag.length; i++) for (let k = 0; k < 3; k++) t[(i * 3 + k) * 2] = s.tag[i] / 65535;
  }
  const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const i of index) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p[i * 3 + k]); hi[k] = Math.max(hi[k], p[i * 3 + k]); }
  const seen = new Map(), q = [], u = [], v = [], I2 = []; for (const i of index) { const a = [0, 1, 2].map(k => Math.round((p[i * 3 + k] - lo[k]) / (hi[k] - lo[k]) * 65535)), c = [0, 1].map(k => Math.max(0, Math.min(65535, Math.round(t[i * 2 + k] * 65535)))), d = [0, 1, 2].map(k => Math.round(l[i * 3 + k] * 127)), key = [...a, ...c, ...d.map(w => w >> 2)].join(); let j = seen.get(key); if (j === undefined) { seen.set(key, j = seen.size); q.push(...a); u.push(...c); v.push(...d, 0); } I2.push(j); }
  if (seen.size > 65535) throw new Error('too many corners'); const pic = `${dir}/${name}.webp`, image = uv ? fs.readFileSync(pic) : null;
  parts.push({ name, corners: seen.size, count: I2.length, lo: lo.map(w => +w.toFixed(5)), hi: hi.map(w => +w.toFixed(5)), at: [add(Uint16Array.from(q)), add(Uint16Array.from(u)), add(Int8Array.from(v)), add(Uint16Array.from(I2)), ...(image ? [add(image)] : [])], ...(image ? { picture: image.length } : {}) });
}
const F = JSON.parse(fs.readFileSync(frameFile)), thin = l => l.map(p => p.map(v => +v.toFixed(3))), frames = { side: F.side[0].map(thin), front: thin(F.front), rear: thin(F.rear) };
let head = Buffer.from(JSON.stringify({ parts, frames })); head = Buffer.concat([head, Buffer.alloc((4 - head.length % 4) % 4, 32)]); const intro = Buffer.alloc(8); intro.write('YRI1', 0, 'latin1'); intro.writeUInt32LE(head.length, 4);
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, Buffer.concat([intro, head, ...chunks])); console.log(path.basename(out), fs.statSync(out).size, parts.map(p => `${p.name} ${p.count / 3} (${p.picture || 0})`).join(', '));
