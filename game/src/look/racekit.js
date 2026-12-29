// What race things are drawn with in the detailed look: one material for all solid ones (concrete, painted steel, boards:
// the kinds of wallkinds.js, with rain, snow and shade of the world), and a helper for their meshes.
import * as THREE from 'three';
import { weathered } from '../groundlook.js';
import { CloseMesh } from './closemesh.js';
import { as } from './wallkinds.js';

const hex = (h, s) => as([(h >> 16) / 255, (h >> 8 & 255) / 255, (h & 255) / 255], s);
export const PAINT = 0, BOARDS = 9, SMOOTH = 10, CONCRETE = 11;
export const colour = (h, kind = SMOOTH) => hex(h, kind);
export const STEEL = colour(0x9aa1a5), DARK = colour(0x2b2f36), IRON = colour(0x44494f), BARE = colour(0xb4b0a6, CONCRETE), RUBBER = colour(0x25282b, PAINT);

// snow: how much of the lying snow stays on it (things that must be seen keep their colour)
// boards of a deck (board: 1, 2, 3 … across them): each a little lighter or darker, a dark gap between two; far away, where a
// board is smaller than a dot of the screen, only their mean is left, so nothing shimmers
const BOARD = `#include <color_fragment>
float bw = fwidth(vBoard); if (vBoard > 0.5) { float x = 0.5 - abs(fract(vBoard) - 0.5), gap = mix(clamp((0.03 - x) / max(bw, 1e-5) + 0.5, 0.0, 1.0) * min(1.0, 0.06 / max(bw, 1e-5)), 0.06, smoothstep(0.25, 0.7, bw)), one = fract(sin(floor(vBoard) * 78.23) * 437.5);
  diffuseColor.rgb *= mix(1.0 + 0.16 * (one - 0.5) * (1.0 - smoothstep(0.25, 0.7, bw)), 0.22, gap); }`;
const made = new Map();
export function raceMaterial(snow = 1, more = {}) {
  const plain = !Object.keys(more).length, k = plain && made.get(snow); if (k) return k;
  const m = new THREE.MeshLambertMaterial({ vertexColors: true, ...more });
  // a mesh of copies: their colour is for the painted parts only (alpha 1), the others keep their own
  m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n#if defined( USE_INSTANCING_COLOR ) && defined( USE_COLOR_ALPHA )\nif (color.a < 0.5) vColor = vec4(color.rgb, 1.0);\n#endif\nvBoard = board;').replace('#include <common>', '#include <common>\nattribute float board; varying float vBoard;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vBoard;').replace('#include <color_fragment>', BOARD); };
  m.customProgramCacheKey = () => 'yr-race' + snow; weathered(m, 'roof');
  if (snow !== 1) { const before = m.onBeforeCompile; m.onBeforeCompile = (sh, r) => { before.call(m, sh, r); sh.fragmentShader = sh.fragmentShader.replace('float lies = ', `float lies = ${snow.toFixed(2)} * `); }; }
  if (plain) made.set(snow, m); return m;
}
// the same for a mesh of copies far away, where no grain or joint of the surface can be seen: colour, light, shade and snow
let distant = null;
export function farMaterial() {
  if (distant) return distant; const m = distant = new THREE.MeshLambertMaterial({ vertexColors: true });
  m.onBeforeCompile = sh => { sh.vertexShader = sh.vertexShader.replace('#include <color_vertex>', '#include <color_vertex>\n#if defined( USE_INSTANCING_COLOR ) && defined( USE_COLOR_ALPHA )\nif (color.a < 0.5) vColor = vec4(color.rgb, 1.0);\n#endif'); };
  m.customProgramCacheKey = () => 'yr-race-far'; return weathered(m, 'flat');
}
// a drawn CloseMesh as a geometry. own: faces from there on keep their colour in a mesh of copies
export function geometryOf(draw, { size = 2000, uv = null } = {}) {
  const m = new CloseMesh(size), keep = []; let from = -1;
  m.own = on => { if (on && from < 0) from = m.n; else if (!on && from >= 0) { keep.push([from, m.n]); from = -1; } }; draw(m); m.own(false);
  const { P, N, C, W, n, k, I } = m, g = new THREE.BufferGeometry(), set = (name, a, w, norm) => g.setAttribute(name, new THREE.BufferAttribute(a, w, norm));
  for (const [a, b] of keep) for (let i = a; i < b; i++) C[i * 4 + 3] = 0;
  set('position', P.slice(0, n * 3), 3, false); set('normal', N.slice(0, n * 4), 4, true); set('color', C.slice(0, n * 4), 4, true); set('wall', W.slice(0, n), 1, false);
  if (m.boards) { const a = new Float32Array(n); for (const [i, lo, hi] of m.boards) a.set([lo, hi, hi, lo], i); set('board', a, 1, false); }
  if (uv) { const a = new Float32Array(n * 2); for (let i = 0; i < n; i++) a.set(uv(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]), i * 2); set('uv', a, 2, false); }
  g.setIndex(new THREE.BufferAttribute(n < 65536 ? Uint16Array.from(I.subarray(0, k)) : I.slice(0, k), 1)); g.computeBoundingSphere(); return g;
}
export const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], times = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
// four corners of which two may fall together (the toe of a ramp): three different ones come first, they say which way it faces
export function corners(m, a, b, c, d, col, want) {
  const same = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1], p[2] - q[2]) < 1e-5; if (same(a, b) || same(c, d)) return same(b, c) || same(a, d) ? undefined : same(a, b) ? m.tri(b, c, d, col, want) : m.tri(a, b, c, col, want);
  if (same(a, d)) return same(b, c) ? undefined : m.tri(a, b, c, col, want); if (same(b, c)) return m.tri(a, b, d, col, want); return m.quad(a, b, c, d, col, want);
}
// a block by its middle and size, bevelled
export function block(m, x, y, z, w, h, l, col, soft = .02, skip = '') {
  m.block([x, y, z], [w / 2, 0, 0], [0, h / 2, 0], [0, 0, l / 2], col, soft, skip); if (!soft) return;
  const a = w / 2, b = h / 2, c = l / 2, e = soft; for (const i of [-1, 1]) for (const j of [-1, 1]) if (!skip.includes('y' + (j > 0 ? '+' : '-'))) for (const k of [-1, 1]) m.tri([x + i * a, y + j * (b - e), z + k * (c - e)], [x + i * (a - e), y + j * b, z + k * (c - e)], [x + i * (a - e), y + j * (b - e), z + k * c], col, [i, j, k]);
}
// an outline (x, y going round against the clock, open) drawn along z from a to b; smooth: its corners are rounded in the light
export function run(m, line, a, b, col, smooth = false) {
  const d = line.slice(1).map((p, i) => { const x = p[0] - line[i][0], y = p[1] - line[i][1], l = Math.hypot(x, y) || 1; return [y / l, -x / l]; });
  if (smooth) return m.sheet([a, b].map(z => line.map((p, i) => { const u = d[Math.max(0, i - 1)], v = d[Math.min(d.length - 1, i)], l = Math.hypot(u[0] + v[0], u[1] + v[1]) || 1; return [[p[0], p[1], z], [(u[0] + v[0]) / l, (u[1] + v[1]) / l, 0]]; })), col);
  d.forEach((n, i) => m.quad([...line[i], a], [...line[i + 1], a], [...line[i + 1], b], [...line[i], b], col, [n[0], n[1], 0]));
}
