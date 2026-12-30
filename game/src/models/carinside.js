// The inside of a car from its own file, in both looks: dash, steering wheel and seat with their pictures, the lining of
// roof and pillars taken from the car's body, and a kit for all that is modelled round them (door cards, floor, cage).
// The file (assets/cars/inside/<car>.bin, made by tools/look/import/inside_prep.py and inside.mjs) is fetched the first
// time you look from the seat of that car; until it is there you see the car from outside as before.
// Everything here is in the car's own space, as in picturecar.js: metres, +z forward, +x its left, the road at y = 0.
import * as THREE from 'three';
import { Solid } from '../look/seatkit.js';
import { FINISH, bytes } from '../look/seatpaint.js';

const files = new Map(), asked = new Map();
export function unpackInside(buffer) {
  const v = new DataView(buffer); if (v.getUint32(0, true) !== 0x31495259) throw new Error('not the inside of a car');
  const n = v.getUint32(4, true), h = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, n))), from = 8 + n, parts = {};
  for (const p of h.parts) parts[p.name] = { ...p, q: new Uint16Array(buffer, from + p.at[0], p.corners * 3), uv: new Uint16Array(buffer, from + p.at[1], p.corners * 2), light: new Int8Array(buffer, from + p.at[2], p.corners * 4), index: new Uint16Array(buffer, from + p.at[3], p.count), image: p.picture ? new Uint8Array(buffer, from + p.at[4], p.picture) : null, map: null };
  return { parts, frames: h.frames };
}
async function pictureOf(image, small) {
  if (typeof createImageBitmap !== 'function') return null;
  let map = await createImageBitmap(new Blob([image], { type: 'image/webp' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  if (small && map.width > 1024) map = await createImageBitmap(map, { resizeWidth: 1024, resizeHeight: 1024, resizeQuality: 'medium' });
  const t = new THREE.Texture(map); t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true; return t;
}
// (also for tests in Node, which hand in the file themselves)
export async function installInside(name, buffer) {
  const file = unpackInside(buffer), small = typeof matchMedia === 'function' && matchMedia('(pointer: coarse)').matches;
  for (const p of Object.values(file.parts)) if (p.image) { p.map = await pictureOf(p.image, small); p.image = null; }
  files.set(name, file); return file;
}
// the file of that car if it is there; asks for it if not
export function insideFile(name) {
  const f = files.get(name); if (f || asked.has(name) || typeof fetch !== 'function' || typeof window === 'undefined') return f || null;
  asked.set(name, fetch(new URL(`../../assets/cars/inside/${name}.bin`, import.meta.url).href).then(r => { if (!r.ok) throw new Error(`${r.status}`); return r.arrayBuffer(); }).then(b => installInside(name, b))
    .catch(e => { console.warn(`inside of car ${name}:`, e.message || e); setTimeout(() => asked.delete(name), 15000); }));
  return null;
}

// ---- parts of the file as meshes
// surface: seatpaint.js FINISH; shiny: [how bright a plain grey dot must be to be bare metal (0..1), how much of a metal it is]
// (the night light in the cabin, seatView's emissive, falls on the colours that are there: black stays black)
const lamplit = m => shader => { if (m.userData.seat) return; shader.fragmentShader = shader.fragmentShader.replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= .15 + diffuseColor.rgb * 9.;'); };
const made = (geometry, more) => { const m = new THREE.Mesh(geometry, new THREE.MeshLambertMaterial({ vertexColors: true, ...more })); m.material.onBeforeCompile = lamplit(m.material); return m; };
export function partOf(file, name, { surface = 'plastic', shiny = [1, 0], colour = '#ffffff', flip = false } = {}) {
  const p = file.parts[name], n = p.corners, P = new Float32Array(n * 3), N = new Float32Array(n * 3), C = new Float32Array(n * 3), F = new Uint8Array(n * 4), f = bytes(FINISH[surface]), c = new THREE.Color(colour).toArray(), g = new THREE.BufferGeometry();
  for (let i = 0; i < n; i++) { for (let k = 0; k < 3; k++) { P[i * 3 + k] = p.lo[k] + (p.hi[k] - p.lo[k]) * p.q[i * 3 + k] / 65535; N[i * 3 + k] = p.light[i * 4 + k] / 127; C[i * 3 + k] = c[k]; } F.set(f, i * 4); }
  g.setAttribute('position', new THREE.BufferAttribute(P, 3)); g.setAttribute('normal', new THREE.BufferAttribute(N, 3)); g.setAttribute('color', new THREE.BufferAttribute(C, 3)); g.setAttribute('finish', new THREE.BufferAttribute(F, 4, true)); g.setAttribute('uv', new THREE.BufferAttribute(p.uv, 2, true)); g.setIndex(new THREE.BufferAttribute(p.index.slice(), 1));
  const m = made(g, { map: p.map }); m.material.userData.shiny = shiny; m.name = `inside-${name}`; return m;
}
// roof and pillars; looks: [colour, surface] of the roof, the pillars and what lies below the windows
export function liningOf(file, looks) {
  const p = file.parts.lining, m = partOf(file, 'lining'), { color, finish } = m.geometry.attributes, C = looks.map(([c]) => new THREE.Color(c)), F = looks.map(([, f]) => bytes(FINISH[f]));
  for (let i = 0; i < p.corners; i++) { const k = p.uv[i * 2]; C[k].toArray(color.array, i * 3); finish.array.set(F[k], i * 4); } m.geometry.deleteAttribute('uv'); m.material = new THREE.MeshLambertMaterial({ vertexColors: true }); return m;
}
// a second one of the same part somewhere else (the passenger's seat): in one mesh with the first
export function pair(mesh, places) {
  const g = mesh.geometry, a = g.attributes, n = a.position.count, k = places.length, out = new THREE.BufferGeometry(), v = new THREE.Vector3();
  for (const name of ['position', 'normal', 'color', 'finish', 'uv']) { const s = a[name], A = new s.array.constructor(s.array.length * k); for (let i = 0; i < k; i++) A.set(s.array, i * s.array.length); out.setAttribute(name, new THREE.BufferAttribute(A, s.itemSize, s.normalized)); }
  places.forEach((m, i) => { const nm = new THREE.Matrix3().getNormalMatrix(m), P = out.attributes.position, N = out.attributes.normal; for (let j = i * n; j < (i + 1) * n; j++) { v.fromBufferAttribute(P, j).applyMatrix4(m); P.setXYZ(j, v.x, v.y, v.z); v.fromBufferAttribute(N, j).applyMatrix3(nm).normalize(); N.setXYZ(j, v.x, v.y, v.z); } });
  const I = g.index.array, J = new Uint32Array(I.length * k); for (let i = 0; i < k; i++) for (let j = 0; j < I.length; j++) J[i * I.length + j] = I[j] + i * n; out.setIndex(new THREE.BufferAttribute(J, 1)); mesh.geometry = out; return mesh;
}

// ---- the kit: rounded shapes in one mesh. Colours as they are, surfaces by name (seatpaint.js FINISH).
const M4 = THREE.Matrix4, E = THREE.Euler, Q = THREE.Quaternion, V = THREE.Vector3;
export class Kit extends Solid {
  // a block with its middle at [x, y, z], turned by [rx, ry, rz]
  block(size, at, { turn = [0, 0, 0], r = .004, seg = 1, puff = 0, cut = 9 } = {}) { this.place(new M4().compose(new V(...at), new Q().setFromEuler(new E(...turn)), new V(1, 1, 1))); this.box(...size, r, seg, cut, puff); return this.place(null); }
  // a tube through points, bent evenly; r: one radius or one per point
  pipe(points, r, { seg = 10, step = .05, ends = .3, straight = false, wide = null } = {}) {
    if (straight || points.length < 3) return this.tube(points, points.map((_, i) => Array.isArray(r) ? r[i] : r), { seg, ends, wide });
    const c = new THREE.CatmullRomCurve3(points.map(p => new V(...p)), false, 'centripetal'), n = Math.max(4, Math.round(c.getLength() / step)), P = c.getPoints(n).map(p => p.toArray()); return this.tube(P, P.map((_, i) => { if (!Array.isArray(r)) return r; const t = i / n * (r.length - 1), k = Math.min(r.length - 2, Math.floor(t)); return r[k] + (r[k + 1] - r[k]) * (t - k); }), { seg, ends, wide });
  }
  // a turned part standing at `a` along d: [[radius, along], …]
  knob(a, d, profile, seg = 0) { return this.turned(a, d, profile, { seg }); }
  // a flat board: outline [z, y] seen from the side, from x0 to x1
  board(outline, x0, x1, r = .008) { return this.pulled(outline, Math.min(x0, x1), Math.max(x0, x1), (u, v, x) => [x, v, u], r, .4); }
  // a sheet over rows of points, seen from `from`
  sheet(rows, from) { return this.skin(rows, { closed: false, out: rows[rows.length >> 1].reduce((s, p) => s.map((v, k) => v + p[k] / rows[0].length), [0, 0, 0]).map((v, k) => 2 * v - from[k]) }); }
  // thread along a line
  sewn(points, up, colour, step = .009) { const was = [this.colour, this.fin]; this.paint(colour, 'stitch').stitches(points, points.map(() => up), { step, long: step * .62, r: .0008 }); [this.colour, this.fin] = was; return this; }
  mesh(name) { const m = made(this.geometry()); m.name = name || 'inside-kit'; return m; }
}
// fewer points where a closed outline runs straight
export function thinned(line, bend = .24, far = .24) {
  const out = [line[0]]; let turn = 0, way = 0; for (let i = 1; i < line.length; i++) { const a = line[i - 1], b = line[i], c = line[(i + 1) % line.length], u = b.map((v, k) => v - a[k]), w = c.map((v, k) => v - b[k]), l = Math.hypot(...u), m = Math.hypot(...w); way += l; turn += Math.acos(Math.min(1, Math.max(-1, (u[0] * w[0] + u[1] * w[1] + u[2] * w[2]) / (l * m || 1)))); if (turn > bend || way > far) { out.push(b); turn = way = 0; } } return out;
}
// rubber round every window: [half width, half thickness]
export function seals(kit, frames, { colour = '#0c0d0f', surface = 'rubber', r = .011, back = .012, only = null } = {}) {
  kit.paint(colour, surface); const run = (line, inward) => { const P = thinned(line).map(p => p.map((v, k) => v + inward[k])); kit.tube([...P, P[0], P[1]], P.map(() => r).concat(r, r), { seg: 5, ends: false }); };
  for (const l of frames.side) for (const s of [1, -1]) run(l.map(([x, y, z]) => [x * s, y, z]), [-s * back, 0, 0]); if (!only || only.includes('front')) run(frames.front, [0, -back * .6, -back * .8]); if (!only || only.includes('rear')) run(frames.rear, [0, -back * .4, back]); return kit;
}
// where the side windows end below: z → [half width of the car there, height]
export function beltOf(frames) {
  const all = frames.side.flat().map(([x, y, z]) => [z, x, y]).sort((a, b) => a[0] - b[0]), list = []; for (const p of all) { while (list.length > 1) { const a = list.at(-2), b = list.at(-1); if ((b[0] - a[0]) * (p[2] - a[2]) - (b[2] - a[2]) * (p[0] - a[0]) > 0) break; list.pop(); } list.push(p); }
  return at => { if (at <= list[0][0]) return list[0].slice(1); for (let i = 1; i < list.length; i++) if (at <= list[i][0]) { const [a, b] = [list[i - 1], list[i]], t = (at - a[0]) / (b[0] - a[0]); return [a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; } return list.at(-1).slice(1); };
}
// the top of a door from its glass to the card at x = X, for z from … to
export function sill(kit, belt, s, zs, X, { drop = .05, back = .016, up = .004, shape = null } = {}) {
  return kit.sheet(zs.map(z => { const [w, y] = belt(z), a = w - back, x = typeof X === 'function' ? X(z) : X; return (shape || [[0, 0], [.18, .006], [.55, .004], [.86, -.004], [1, -.020]]).map(([t, h]) => [s * (a + (x - a) * t), y + up + h - .006, z]).concat([[s * x, y - drop, z]]); }), [0, 1.2, zs[zs.length >> 1]]);
}

// ---- what every road car has in here
// carpeted floor over the tunnel, up the front wall and, behind the seats, up to the shelf. low: height of the floor; front, back: z where it bends up
//   tunnel: [[half width, height], …] from the floor inwards; wide: half width; shelf: [height, z] of its front edge, [height, z] of its rear edge
export function tub(kit, { low, front, back, wide, tunnel, shelf, colour = '#141517', surface = 'carpet', from = [0, .9, 0] }) {
  const xs = [wide, wide * .72, wide * .4, ...tunnel.map(t => t[0])], x = [...xs, ...xs.slice().reverse().map(v => -v)], over = v => { const a = Math.abs(v); if (a >= tunnel[0][0]) return low; for (let i = 1; i < tunnel.length; i++) if (a >= tunnel[i][0]) { const [p, q] = [tunnel[i - 1], tunnel[i]], t = (p[0] - a) / (p[0] - q[0] || 1); return p[1] + (q[1] - p[1]) * t; } return tunnel.at(-1)[1]; };
  kit.paint(colour, surface); const row = (z, lift = 0) => x.map(v => [v, Math.max(over(v), low + lift), z]);
  kit.sheet([.30, .22, .14, .07, 0].map((d, i) => row(front + [.20, .165, .11, .05, 0][i], [.62, .40, .20, .06, 0][i])).concat([.5, .5, .5].map((_, i) => row(front + (back - front) * (i + 1) / 3))), from);
  kit.sheet([row(back), row(back - .02, .12), row(back - .05, .30)].concat([row(back - .40, .30), x.map(v => [v, shelf[0][0] - .02, shelf[0][1]]), x.map(v => [v, shelf[0][0], shelf[0][1] - .01]), x.map(v => [v, shelf[1][0], shelf[1][1]])]), from);
}
// a leather side made of lying rolls: [z from, z to, y from, y to], n rolls, facing the cabin at half width X
export function rolls(kit, s, X, [z0, z1, y0, y1], n, deep = .012) {
  const h = (y1 - y0) / n, rows = [[y0 - .004, -deep]]; for (let i = 0; i < n; i++) for (const [t, d] of [[.02, 0], [.16, .72], [.5, 1], [.84, .72], [.98, 0]]) rows.push([y0 + h * (i + t), deep * d]); rows.push([y1 + .004, -deep]);
  return kit.sheet(rows.map(([y, d]) => [z0, (z0 + z1) / 2, z1].map(z => [s * (X - d), y, z])), [0, (y0 + y1) / 2, (z0 + z1) / 2]);
}
// a pleated cushion: rows of [y, z, how thick the pleats are there] from its front foot over the top to behind the back; n pleats over the half width w
export function pleats(kit, line, w, n, x0 = 0) {
  const X = []; for (let i = 0; i < n; i++) for (const [t, d] of [[.03, 0], [.25, .85], [.5, 1], [.75, .85], [.97, 0]]) X.push([x0 - w + 2 * w * (i + t) / n, d]);
  const dirs = line.map((p, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [-(b[1] - a[1]) / l, (b[0] - a[0]) / l]; });
  return kit.sheet(line.map(([y, z, d], i) => [[x0 - w - .012, y - dirs[i][0] * .05, z - dirs[i][1] * .05], ...X.map(([x, k]) => [x, y + dirs[i][0] * d * k, z + dirs[i][1] * d * k]), [x0 + w + .012, y - dirs[i][0] * .05, z - dirs[i][1] * .05]]), [x0, 1.4, line[0][1] + .6]);
}
export function pedal(kit, [x, y, z], [w, h], { lean = .4, arm = [.72, .70], pad = '#1a1b1d', trim = '#b8bcc0' } = {}) {
  kit.paint('#1d1e21', 'steel').tube([[x, arm[0], z + .09], [x, (arm[0] + y) / 2, z + .06], [x, y, z + .012]], [.008, .008, .008], { seg: 7 }); kit.paint(trim, 'chrome').block([w + .008, h + .008, .010], [x, y, z], { turn: [lean, 0, 0], r: .004 }); kit.paint(pad, 'rubber').block([w, h, .012], [x, y + .002, z - .004], { turn: [lean, 0, 0], r: .004 });
  for (let i = 0; i < 5; i++) { const t = (i - 2) * h * .17; kit.block([w * .82, h * .06, .005], [x, y + .002 + t * Math.cos(lean), z - .0105 + t * Math.sin(lean)], { turn: [lean, 0, 0], r: 0 }); }
}
