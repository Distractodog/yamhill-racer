// The low walls beside a race course: concrete blocks painted red and white, their edges cut, a gap between two of them,
// pockets for the fork lift, and a steel rail with sleeves along the top. The same segments, places and sizes as the
// solid ones (racebarriers.js). One mesh of copies for the whole course and one with all the details for the blocks
// near the car: two draws however long the course is.
import * as THREE from 'three';
import { BARRIER_HEIGHT as H, BARRIER_WIDTH as W } from '../racebarriers.js';
import { BARE, CONCRETE, IRON, STEEL, block, colour, farMaterial, geometryOf, raceMaterial, run } from './racekit.js';
import { gatesNear } from './racegates.js';
import { quality } from './surfaces.js';

const LONG = 4, w = W / 2, TOP = H - .085, WHITE = colour(0xffffff, CONCRETE), HOLE = colour(0x8d897f, CONCRETE), RUN = 12, SLOTS = 20;
const rail = (r, up = 0) => Array.from({ length: 9 }, (_, i) => { const a = i / 8 * Math.PI; return [Math.cos(a) * (r + up), TOP + .02 + Math.sin(a) * (.065 + up)]; });
let cast = 0;                                                             // corners of the index a shadow needs: the block without its small parts
const near = () => geometryOf(m => {
  const e = LONG / 2 - .008, c = .022, cut = .032, foot = .1, low = -.08;
  // its plain faces first
  for (const s of [-1, 1]) { m.quad([s * w, foot, -e + c], [s * w, foot, e - c], [s * w, TOP - cut, e - c], [s * w, TOP - cut, -e + c], WHITE, [s, 0, 0]); m.quad([s * w, TOP - cut, -e + c], [s * w, TOP - cut, e - c], [s * (w - cut), TOP, e - c], [s * (w - cut), TOP, -e + c], WHITE, [s, 1, 0]); }
  m.quad([-w + cut, TOP, -e + c], [w - cut, TOP, -e + c], [w - cut, TOP, e - c], [-w + cut, TOP, e - c], WHITE, [0, 1, 0]);
  m.own(true); run(m, rail(.105), -LONG / 2, LONG / 2, STEEL, true); cast = m.k; m.own(false);
  // one side after the other; its foot is bare, with two pockets
  for (const s of [-1, 1]) {
    const q = (z0, z1, y0, y1, x0, x1, col, want) => m.quad([s * x0, y0, z0], [s * x0, y0, z1], [s * x1, y1, z1], [s * x1, y1, z0], col, want || [s, 0, 0]);
    m.own(true); const holes = [[-1.12, -.62], [.62, 1.12]], d = .1, at = [-e + c, ...holes.flat(), e - c];
    for (let i = 0; i < 6; i += 2) q(at[i], at[i + 1], low, foot, w, w, BARE);
    for (const [a, b] of holes) { q(a, b, low, foot, w - d, w - d, HOLE); m.quad([s * w, foot, a], [s * w, foot, b], [s * (w - d), foot, b], [s * (w - d), foot, a], HOLE, [0, -1, 0]); for (const [z, k] of [[a, 1], [b, -1]]) m.quad([s * w, low, z], [s * w, foot, z], [s * (w - d), foot, z], [s * (w - d), low, z], HOLE, [0, 0, k]); }
    m.own(false);
  }
  for (const k of [-1, 1]) {                                            // the ends: cut edges and the face
    const z0 = k * (e - c), z1 = k * e, i = w - c;
    for (const s of [-1, 1]) { m.quad([s * w, low, z0], [s * w, TOP - cut, z0], [s * i, TOP - cut, z1], [s * i, low, z1], WHITE, [s, 0, k]); m.quad([s * w, TOP - cut, z0], [s * (w - cut), TOP, z0], [s * (i - cut), TOP - c, z1], [s * i, TOP - cut, z1], WHITE, [s, 1, k]); }
    m.quad([-w + cut, TOP, z0], [w - cut, TOP, z0], [i - cut, TOP - c, z1], [-i + cut, TOP - c, z1], WHITE, [0, 1, k]);
    m.own(true); m.quad([-i, low, z1], [i, low, z1], [i, TOP - cut, z1], [-i, TOP - cut, z1], BARE, [0, 0, k]); m.quad([-i, TOP - cut, z1], [i, TOP - cut, z1], [i - cut, TOP - c, z1], [-i + cut, TOP - c, z1], BARE, [0, 0, k]); m.own(false);
  }
  m.own(true);
  for (const k of [-1, 1]) { const a = k * (LONG / 2 - .17), b = k * LONG / 2, o = rail(.105, .007), i = rail(.105); run(m, o, Math.min(a, b), Math.max(a, b), IRON, true); for (let j = 1; j < o.length; j++) m.quad([...i[j - 1], a], [...i[j], a], [...o[j], a], [...o[j - 1], a], IRON, [0, 0, -k]); }
  for (const z of [-1.89, -1, 0, 1, 1.89]) for (const s of [-1, 1]) { block(m, s * .118, TOP + .006, z, .05, .012, .09, IRON, 0, 'y-'); m.lathe(s * .126, z, [[.013, TOP + .01], [.013, TOP + .02], [0, TOP + .023]], 6, STEEL); }
});
const far = () => geometryOf(m => {
  const side = s => [[s * w, .1], [s * w, TOP - .012], [s * .105, TOP]];                 // no strip thinner than a dot of the screen
  run(m, side(1), -2, 2, WHITE); run(m, side(-1).reverse(), -2, 2, WHITE); m.own(true); run(m, [[w, -.08], [w, .1]], -2, 2, BARE); run(m, [[-w, .1], [-w, -.08]], -2, 2, BARE);
  run(m, [[.105, TOP], [.06, H], [-.06, H], [-.105, TOP]], -2, 2, STEEL, true);
});

let shapes = null; const NONE = new THREE.Matrix4().makeScale(0, 0, 0), M = new THREE.Matrix4(), red = new THREE.Color(0xc9342d), white = new THREE.Color(0xe8e5dc);
const REACH = { plain: 25, '': 32, fine: 90 };
export function raceWalls(layer) {
  shapes ||= [near(), far()]; const list = layer.segments, paint = raceMaterial(.8), mesh = new THREE.InstancedMesh(shapes[1], farMaterial(), Math.max(1, list.length)), close = new THREE.InstancedMesh(shapes[0], paint, SLOTS * RUN);
  mesh.name = 'race-barriers'; close.name = 'race-barriers-near'; mesh.receiveShadow = close.receiveShadow = close.castShadow = true; mesh.frustumCulled = close.frustumCulled = false; mesh.count = list.length;
  const full = new Float32Array(list.length * 16), slots = new Array(SLOTS).fill(null), runs = [];
  for (let i = 0; i < list.length; i++) mesh.setMatrixAt(i, NONE), mesh.setColorAt(i, list[i].index % 2 ? red : white);
  for (let i = 0; i < SLOTS * RUN; i++) close.setMatrixAt(i, NONE), close.setColorAt(i, white);
  for (let i = 0; i < list.length; i += RUN) { const s = list.slice(i, i + RUN), x = s.reduce((v, q) => v + q.ax + q.bx, 0) / s.length / 2, z = s.reduce((v, q) => v + q.az + q.bz, 0) / s.length / 2; runs.push({ from: i, n: s.length, x, z, r: Math.max(...s.map(q => Math.hypot(q.ax - x, q.az - z))), slot: -1, ready: 0 }); }
  close.count = 0; mesh.add(close); close.onBeforeShadow = () => shapes[0].setDrawRange(0, cast); close.onAfterShadow = () => shapes[0].setDrawRange(0, Infinity);
  const touch = (a, from, n, k) => { a.addUpdateRange(from * k, n * k); a.needsUpdate = true; };
  const put = r => { for (let i = r.from; i < r.from + r.n; i++) mesh.instanceMatrix.array.set(r.slot < 0 ? full.subarray(i * 16, i * 16 + 16) : NONE.elements, i * 16); touch(mesh.instanceMatrix, r.from, r.n, 16); };
  const fill = r => { const at = r.slot * RUN; for (let i = 0; i < RUN; i++) { close.instanceMatrix.array.set(i < r.n ? full.subarray((r.from + i) * 16, (r.from + i) * 16 + 16) : NONE.elements, (at + i) * 16); if (i < r.n) close.setColorAt(at + i, list[r.from + i].index % 2 ? red : white); } touch(close.instanceMatrix, at, RUN, 16); touch(close.instanceColor, at, RUN, 3); };
  return { mesh,
    add(s, i) { M.set(s.nx, 0, (s.bx - s.ax) / LONG, (s.ax + s.bx) / 2, 0, 1, (s.by - s.ay) / LONG, (s.ay + s.by) / 2, s.nz, 0, (s.bz - s.az) / LONG, (s.az + s.bz) / 2, 0, 0, 0, 1).toArray(full, i * 16); const r = runs[Math.floor(i / RUN)]; r.ready++; r.fresh = true; },
    show(at) {
      gatesNear(at);
      const reach = REACH[quality.tier] ?? 45, free = [];
      for (const r of runs) { const d = at ? Math.hypot(r.x - at.x, r.z - at.z) - r.r : Infinity; r.want = r.ready > 0 && d < reach + (r.slot >= 0 ? 12 : 0); r.d = d; }
      for (const r of runs) if (r.slot >= 0 && !r.want) { slots[r.slot] = null; for (let i = 0; i < RUN; i++) close.setMatrixAt(r.slot * RUN + i, NONE); touch(close.instanceMatrix, r.slot * RUN, RUN, 16); r.slot = -1; r.fresh = true; }
      for (let i = 0; i < SLOTS; i++) if (!slots[i]) free.push(i);
      for (const r of runs.filter(q => q.want && q.slot < 0).sort((a, b) => a.d - b.d)) { if (!free.length) break; r.slot = free.shift(); slots[r.slot] = r; r.fresh = true; }
      for (const r of runs) if (r.fresh) { r.fresh = false; put(r); if (r.slot >= 0) fill(r); }
      let top = SLOTS; while (top && !slots[top - 1]) top--; close.count = top * RUN; close.visible = top > 0;
    },
    dispose() { mesh.dispose(); close.dispose(); } };
}
