// Packs a car whose look is one picture round a closed mesh (Rally 56's five cars) for models/picturecar.js.
//   node tools/look/import/picturecar.mjs <car file> <picture's pixels, rgb, gzipped> <picture.webp> <out.bin> <shapes.json> [size of the picture]
// The mesh stays as it is, in its own space (metres, +z forward, the road at y = 0). Added to it: a second, lighter set of
// triangles over the same corners, a third far one whose corners all point at a few single dots of the picture (paint,
// black, window, red, lamp), and in shapes.json the outline the simple stand-in and the ground clearance are made of.
//   out: 'YRC1', length of the head, head (JSON), corners (u16 × 3 place in lo…hi, u16 × 2 picture, i8 × 4 light), index of the
//   three levels one after another, picture (WebP)
import fs from 'node:fs'; import vm from 'node:vm'; import zlib from 'node:zlib'; import path from 'node:path';
import { simplify, weld } from './simplify.mjs';

const [carFile, pixelFile, pictureFile, out, shapes, wide = 2048] = process.argv.slice(2), id = path.basename(out, '.bin'), S = +wide;
const kept = {}; vm.runInNewContext(fs.readFileSync(carFile, 'utf8'), { ASSET: (k, v) => { kept[k] = v; } }, { timeout: 5000 });
const M = Object.entries(kept).find(([k]) => k.startsWith('mesh_'))[1], raw = Buffer.from(M.d, 'base64'), a = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.length), n = M.n;
const q = new Uint16Array(a, 0, n * 3), uv = new Uint16Array(a, n * 6, n * 2), light = new Int8Array(a, n * 10, n * 4), I = M.w === 4 ? new Uint32Array(a.slice(n * 14)) : new Uint16Array(a.slice(n * 14)), T = I.length / 3;
const P = Float32Array.from(q, (v, i) => M.lo[i % 3] + (M.hi[i % 3] - M.lo[i % 3]) * v / 65535), N = new Float32Array(n * 3); for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) N[i * 3 + k] = light[i * 4 + k] / 127;
const pixels = zlib.gunzipSync(fs.readFileSync(pixelFile)), side = Math.round(Math.sqrt(pixels.length / 3)), dot = (u, v) => { const x = Math.min(side - 1, u * side | 0), y = Math.min(side - 1, v * side | 0), o = (y * side + x) * 3; return [pixels[o] / 255, pixels[o + 1] / 255, pixels[o + 2] / 255]; };

// what a dot of the picture is: 0 paint (its green), 1 black parts, 2 lighter grey (windows, metal), 3 red, 4 white
const kind = ([r, g, b]) => g - Math.max(r, b) > .16 ? 0 : r - Math.max(g, b) > .22 ? 3 : Math.min(r, g, b) > .62 ? 4 : Math.max(r, g, b) > .27 ? 2 : 1;
const corner = (t, k) => I[t * 3 + k], inside = [[1 / 3, 1 / 3], [.6, .2], [.2, .6], [.2, .2]];
const uvAt = (t, [x, y]) => [0, 1].map(j => (uv[corner(t, 0) * 2 + j] * (1 - x - y) + uv[corner(t, 1) * 2 + j] * x + uv[corner(t, 2) * 2 + j] * y) / 65535);
const kinds = Uint8Array.from({ length: T }, (_, t) => { const c = [0, 0, 0, 0, 0]; for (const at of inside) c[kind(dot(...uvAt(t, at)))]++; return c.indexOf(Math.max(...c)); });

// pieces of the picture
const up = Uint32Array.from({ length: n }, (_, i) => i), top = i => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
for (let t = 0; t < T; t++) { up[top(corner(t, 1))] = top(corner(t, 0)); up[top(corner(t, 2))] = top(corner(t, 0)); }
const of = Uint32Array.from({ length: T }, (_, t) => top(corner(t, 0))), soup = { p: new Float32Array(T * 9), n: new Float32Array(T * 9), tag: new Uint8Array(T) };
for (let i = 0; i < I.length; i++) for (let k = 0; k < 3; k++) { soup.p[i * 3 + k] = P[I[i] * 3 + k]; soup.n[i * 3 + k] = N[I[i] * 3 + k]; }
const mid = simplify(soup, { target: 13500, charts: { of, corner: I } }).index;

// far: by kind only, and only what can be seen from round about (frames, works and inner walls would use up the triangles)
const seen = new Uint32Array(T), G = 260, near = new Float32Array(G * G), who = new Int32Array(G * G);
for (const up of [-.08, .25, .6, 1.4]) for (let w = 0; w < (up > 1 ? 1 : 12); w++) {
  const a = w / 12 * Math.PI * 2 + .1, c = Math.cos(up), d = [Math.sin(a) * c, Math.sin(up), Math.cos(a) * c], r = [Math.cos(a), 0, -Math.sin(a)], u = [d[1] * r[2] - d[2] * r[1], d[2] * r[0] - d[0] * r[2], d[0] * r[1] - d[1] * r[0]], K = G / 5.4, at = i => { const x = P[i * 3], y = P[i * 3 + 1] - .7, z = P[i * 3 + 2]; return [(x * r[0] + y * r[1] + z * r[2]) * K + G / 2, (x * u[0] + y * u[1] + z * u[2]) * K + G / 2, x * d[0] + y * d[1] + z * d[2]]; };
  near.fill(-1e9); who.fill(-1); for (let t = 0; t < T; t++) { const A = at(corner(t, 0)), B = at(corner(t, 1)), C = at(corner(t, 2)), area = (B[0] - A[0]) * (C[1] - A[1]) - (B[1] - A[1]) * (C[0] - A[0]); if (Math.abs(area) < 1e-6) continue;
    for (let y = Math.max(0, Math.floor(Math.min(A[1], B[1], C[1]))); y <= Math.min(G - 1, Math.max(A[1], B[1], C[1])); y++) for (let x = Math.max(0, Math.floor(Math.min(A[0], B[0], C[0]))); x <= Math.min(G - 1, Math.max(A[0], B[0], C[0])); x++) { const v = ((x + .5 - A[0]) * (C[1] - A[1]) - (y + .5 - A[1]) * (C[0] - A[0])) / area, q = ((B[0] - A[0]) * (y + .5 - A[1]) - (B[1] - A[1]) * (x + .5 - A[0])) / area; if (v < -.02 || q < -.02 || v + q > 1.02) continue; const z = A[2] + (B[2] - A[2]) * v + (C[2] - A[2]) * q; if (z > near[y * G + x]) { near[y * G + x] = z; who[y * G + x] = t; } } }
  for (const t of who) if (t >= 0) seen[t]++;
}
// (with their neighbours, so that no pin holes open)
const shown = new Uint8Array(n); for (let t = 0; t < T; t++) if (seen[t] > 1) for (let k = 0; k < 3; k++) shown[corner(t, k)] = 1;
const keep = []; for (let t = 0; t < T; t++) if (seen[t] || shown[corner(t, 0)] && shown[corner(t, 1)] && shown[corner(t, 2)]) keep.push(t);
const part = { p: Float32Array.from(keep.flatMap(t => [...soup.p.subarray(t * 9, t * 9 + 9)])), n: Float32Array.from(keep.flatMap(t => [...soup.n.subarray(t * 9, t * 9 + 9)])), tag: Uint8Array.from(keep, t => kinds[t]) };
const far = simplify(part, { target: 2600, hold: .25, crease: 50, weight: k => k === 1 ? .3 : 3 }), spots = [0, 1, 2, 3, 4].map(k => {
  const list = []; for (let t = 0; t < T; t++) if (kinds[t] === k) { const c = uvAt(t, inside[0]), x = dot(...c); if (kind(x) === k) list.push([x[0] + x[1] + x[2], c]); } if (!list.length) return [0, 0]; list.sort((x, y) => x[0] - y[0]); return list[Math.floor(list.length * .6)][1].map(v => Math.round(v * 65535)); });
const more = new Map(), extra = { q: [], uv: [], n: [] }, farIndex = [];
for (let i = 0; i < far.tag.length * 3; i++) {
  const p = [0, 1, 2].map(k => Math.max(0, Math.min(65535, Math.round((far.p[i * 3 + k] - M.lo[k]) / (M.hi[k] - M.lo[k]) * 65535)))), l = [0, 1, 2].map(k => Math.round(far.n[i * 3 + k] * 127)), t = far.tag[i / 3 | 0], key = [...p, ...l, t].join();
  let j = more.get(key); if (j === undefined) { more.set(key, j = n + more.size); extra.q.push(...p); extra.uv.push(...spots[t]); extra.n.push(...l, 0); } farIndex.push(j);
}
const all = n + more.size, Index = all < 65536 ? Uint16Array : Uint32Array, index = Index.from([...I, ...mid, ...farIndex]), pad = b => Buffer.concat([b, Buffer.alloc((4 - b.length % 4) % 4)]), bytes = x => pad(Buffer.from(x.buffer, x.byteOffset, x.byteLength));
const parts = [bytes(Uint16Array.from([...q, ...extra.q])), bytes(Uint16Array.from([...uv, ...extra.uv])), bytes(Int8Array.from([...light, ...extra.n])), bytes(index), fs.readFileSync(pictureFile)];
const at = []; let size = 0; for (const p of parts) { at.push(size); size += p.length; }
const head = pad(Buffer.from(JSON.stringify({ corners: all, near: n, lo: M.lo, hi: M.hi, wide: Index === Uint16Array ? 2 : 4, levels: [I.length, mid.length, farIndex.length], at, spots, picture: parts[4].length })));
for (let i = head.length - 1; head[i] === 0; i--) head[i] = 32;
const intro = Buffer.alloc(8); intro.write('YRC1', 0, 'latin1'); intro.writeUInt32LE(head.length, 4);
fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, Buffer.concat([intro, head, ...parts]));

// the outline: at each station along the car, the outermost place seen from a line through its middle
const STATIONS = 17, ROUND = 9, z0 = M.lo[2], z1 = M.hi[2], rows = [];
const { id: points, pos } = weld(soup.p), cells = new Map(), CELL = .2; for (let t = 0; t < T; t++) { const z = [0, 1, 2].map(k => soup.p[t * 9 + k * 3 + 2]); for (let c = Math.floor(Math.min(...z) / CELL); c <= Math.floor(Math.max(...z) / CELL); c++) cells.get(c)?.push(t) || cells.set(c, [t]); }
const cut = z => { const out = []; for (const t of cells.get(Math.floor(z / CELL)) || []) { const p = [0, 1, 2].map(k => [0, 1, 2].map(j => soup.p[t * 9 + k * 3 + j])), e = []; for (let k = 0; k < 3; k++) { const a = p[k], b = p[(k + 1) % 3]; if ((a[2] - z) * (b[2] - z) < 0) { const f = (z - a[2]) / (b[2] - a[2]); e.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); } } if (e.length === 2) out.push([...e, kinds[t]]); } return out; };
for (let i = 0; i < STATIONS; i++) {
  const z = z0 + .012 + (z1 - z0 - .024) * i / (STATIONS - 1), lines = cut(z); let lo = 9, hi = -9; for (const [a, b] of lines) if (Math.min(Math.abs(a[0]), Math.abs(b[0])) < .55) { lo = Math.min(lo, a[1], b[1]); hi = Math.max(hi, a[1], b[1]); }
  const cy = lo + (hi - lo) * .42, row = [];
  for (let j = 0; j < ROUND; j++) {
    const w = -Math.PI / 2 + Math.PI * j / (ROUND - 1), dx = Math.cos(w), dy = Math.sin(w); let best = 0, what = 1;
    for (const sgn of [1, -1]) for (const [a, b, k] of lines) { const ax = a[0] * sgn, bx = b[0] * sgn, ex = bx - ax, ey = b[1] - a[1], det = dx * ey - dy * ex; if (Math.abs(det) < 1e-9) continue; const r = (ax * ey - (a[1] - cy) * ex) / det, f = (ax * dy - (a[1] - cy) * dx) / det; if (f < -.001 || f > 1.001 || r <= best) continue; best = r; what = k; }
    row.push([+(dx * best).toFixed(3), +(cy + dy * best).toFixed(3), what]);
  }
  rows.push([+z.toFixed(3), row]);
}
const old = fs.existsSync(shapes) ? JSON.parse(fs.readFileSync(shapes)) : {}; old[id] = rows; fs.writeFileSync(shapes, JSON.stringify(old));
console.log(id, 'seen', keep.length, 'triangles', index.length / 3, [I.length, mid.length, farIndex.length].map(v => v / 3).join(' / '), 'corners', all, 'bytes', fs.statSync(out).size, 'kinds', [0, 1, 2, 3, 4].map(k => kinds.filter(v => v === k).length).join());
