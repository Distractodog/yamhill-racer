// What stands along the roads, for the detailed look: round wooden poles with cross-arm, insulators and transformer,
// wires, street lamps, stop signs, letter boxes and fences. One shape per kind, instanced as before (propsmodel.js), so
// the draws stay the same; places, heights and the hang of the wires are those of props.js.
import * as THREE from 'three';
import { SAG } from '../props.js';
import { nightMaterial } from '../nightlights.js';
import { weathered } from '../groundlook.js';
import { CloseMesh } from './closemesh.js';
import { sceneryShapes } from './sceneryshapes.js';
import { restoreGeometry } from '../tilemeshes.js';

const as = (hex, s = 0) => { const c = [(hex >> 16) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255]; c.s = s; return c; };
const BARK = as(0x6f5540, 9), ARM = as(0x66523f, 0), IRON = as(0x3c3f46, 10), STEEL = as(0x8b9296, 10), PORCELAIN = as(0x8d8f90, 10), WIRE = as(0x241f1c, 10), GREY = as(0x8f979c, 10), LAMP = as(0xf2d48a, 10), WHITE = as(0xf4f4f0, 10), RED = as(0xb8261f, 10), POSTWOOD = as(0x75592f, 0), RAIL = as(0x8d6c44, 0), BLUE = as(0x2c4a7a, 10);
const X = [1, 0, 0], Y = [0, 1, 0], Z = [0, 0, 1], mul = (v, k) => [v[0] * k, v[1] * k, v[2] * k];
const bar = (m, c, l, h, d, col, soft = 0, skip = '') => m.block(c, mul(X, l / 2), mul(Y, h / 2), mul(Z, d / 2), col, soft, skip);

// Its faces from `extra` on belong to some poles only: the shader leaves them out on the others. throws: a few plain
// shapes that make its shadow; they lie behind the drawn faces in the same buffers (propsmodel.js picks the part).
function shape(draw, throws) {
  const m = new CloseMesh(3000); m.extra = null; draw(m); const some = m.extra ?? m.n, last = m.n, seen = m.k; throws?.(m);
  const all = m.k, g = restoreGeometry({ ...m.finish(0), sphere: null });
  for (let i = some; i < last; i++) g.attributes.color.array[i * 4 + 3] = 0;
  if (throws) { g.setDrawRange(0, seen); g.userData.casts = [seen, all - seen]; } return g;
}
const rod = (m, x, z, r0, r1, y, n = 5) => m.lathe(x, z, [[r0, 0], [r1, y]], n, IRON);
function pole(m) {
  m.lathe(0, 0, [[.165, -.3], [.105, 10.17], [.09, 10.2], [0, 10.215]], 10, BARK);
  bar(m, [.155, 9.02, 0], .1, .12, 2.3, ARM, .012);                      // the arm lies on the road's side to side, the wires cross it
  for (const s of [-1, 1]) { m.tube([[.2, 9, s * .72], [.13, 8.45, s * .06]], .016, 5, STEEL); for (const z of [.5, .95]) m.lathe(.155, s * z, [[.018, 9.07], [.052, 9.105], [.052, 9.13], [.03, 9.142], [.044, 9.16], [.028, 9.2], [0, 9.225]], 6, PORCELAIN); }
  m.tube([[.05, 9.02, 0], [.24, 9.02, 0]], .02, 6, STEEL, true); m.tube([[-.13, .1, .05], [-.125, 5, .04], [-.1, 9, .03]], .012, 5, IRON);      // the bolt, and the wire to the earth
  m.extra = m.n;
  m.lathe(.0, .42, [[0, 7.15], [.2, 7.16], [.215, 7.19], [.215, 7.98], [.23, 8], [.23, 8.03], [0, 8.1]], 12, GREY); for (const y of [7.35, 7.82]) bar(m, [0, y, .17], .16, .05, .16, STEEL);
  for (const s of [-1, 1]) { m.lathe(s * .1, .42, [[.03, 8.06], [.045, 8.1], [.03, 8.15], [0, 8.23]], 6, PORCELAIN); m.tube([[s * .1, 8.22, .42], [s * .16, 8.6, .4], [.155, 9.05, s > 0 ? .5 : .48]], .009, 4, WIRE); }
}
function line(m) {
  const n = 10, at = (t, z) => [t, -Math.sin(Math.PI * t) * SAG, z];
  for (const z of [-.95, -.5, .5, .95]) { const rows = []; for (let i = 0; i <= n; i++) rows.push(Array.from({ length: 4 }, (_, j) => { const a = j * Math.PI / 1.5 + .4, q = [0, Math.sin(a), Math.cos(a)], p = at(i / n, z); return [[p[0], p[1] + q[1] * .013, p[2] + q[2] * .013], q]; })); m.sheet(rows, WIRE); }
}
function light(m) {
  m.lathe(0, 0, [[.17, -.1], [.17, .03], [.14, .05], [.12, .09], [.105, .5], [.095, .52], [.055, 7.16], [0, 7.21]], 10, IRON); for (const a of [0, 1, 2, 3]) m.lathe(Math.cos(a * Math.PI / 2 + .78) * .14, Math.sin(a * Math.PI / 2 + .78) * .14, [[.018, .03], [.018, .06], [0, .07]], 4, STEEL);
  m.tube([[0, 6.75, .03], [0, 6.98, .18], [0, 7.15, .42], [0, 7.22, .7], [0, 7.235, .98]], .032, 8, IRON);
  // the head: a flat drop shape, wider in front, with its glass below
  const w = [[.9, .035, .035], [.98, .07, .05], [1.1, .12, .07], [1.25, .155, .085], [1.42, .14, .07], [1.53, .08, .04], [1.56, .0, .0]], k = 14, rows = w.map(([z, a, b], j) => Array.from({ length: k + 1 }, (_, i) => { const t = i / k * Math.PI * 2, c = Math.cos(t), s = Math.sin(t), y = s < 0 ? s * b * .55 : s * b, d = j ? w[Math.min(w.length - 1, j + 1)][1] - w[j - 1][1] : .1, n = [c, s * 1.7, -d * 1.5], l = Math.hypot(...n); return [[c * a, 7.2 + y, z], [n[0] / l, n[1] / l, n[2] / l]]; }));
  m.sheet(rows, IRON); m.glow = .15; const lens = [[.13, 7.175], [.128, 7.14], [.105, 7.1], [.06, 7.072], [0, 7.065]]; m.lathe(0, 1.22, lens.map(([r, y]) => [r, y]).reverse(), 14, LAMP, { edge: .3 }); m.glow = -1;
}
// letters as ribbons along their middle lines, x and y in letter heights
const arc = (x, y, rx, ry, a, b, n = 9) => Array.from({ length: n + 1 }, (_, i) => { const t = (a + (b - a) * i / n) * Math.PI / 180; return [x + Math.cos(t) * rx, y + Math.sin(t) * ry]; });
const STOP = { S: [[...arc(.25, .74, .19, .19, 15, 270), ...arc(.25, .29, .2, .22, 90, -165)]], T: [[[.04, .93], [.5, .93]], [[.27, .93], [.27, 0]]], O: [arc(.27, .5, .2, .43, 0, 360, 20)], P: [[[.08, 0], [.08, 1]], [[.08, .93], [.26, .93], ...arc(.26, .7, .19, .23, 90, -90), [.08, .47]]] };
function write(m, text, x, y, z, h, thick, col) {
  for (const ch of text) { for (const line of STOP[ch]) for (let i = 1; i < line.length; i++) { const [a, b] = [line[i - 1], line[i]].map(p => [x + p[0] * h, y + p[1] * h]), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, n = [-(b[1] - a[1]) / l * thick, (b[0] - a[0]) / l * thick], e = [(b[0] - a[0]) / l * thick * .22, (b[1] - a[1]) / l * thick * .22]; m.quad([a[0] - e[0] - n[0], a[1] - e[1] - n[1], z], [b[0] + e[0] - n[0], b[1] + e[1] - n[1], z], [b[0] + e[0] + n[0], b[1] + e[1] + n[1], z], [a[0] - e[0] + n[0], a[1] - e[1] + n[1], z], col, Z); } x += .54 * h; }
}
function stop(m) {
  m.lathe(0, 0, [[.034, -.4], [.034, 2.78], [.028, 2.8], [0, 2.803]], 10, STEEL);
  const ring = (r, soft = .06) => { const out = []; for (let i = 0; i < 8; i++) { const a = (i + .5) * Math.PI / 4, c = [Math.cos(a) * r, 2.4 + Math.sin(a) * r]; for (const [d, k] of [[-Math.PI / 2, 1], [0, .55], [Math.PI / 2, 1]]) { const s = d < 0 ? a - Math.PI * 5 / 8 : a + Math.PI * 5 / 8; out.push(d ? [c[0] + Math.cos(s) * soft * r * k, c[1] + Math.sin(s) * soft * r * k] : [c[0] * (1 - soft * .28), 2.4 + (c[1] - 2.4) * (1 - soft * .28)]); } } return out; };
  const fan = (pts, z, col, want) => pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; m.tri([0, 2.4, z], [p[0], p[1], z], [q[0], q[1], z], col, want); }), edge = ring(.46);
  fan(edge, .053, WHITE, Z); fan(ring(.425), .066, RED, Z); fan(edge, .04, STEEL, [0, 0, -1]); edge.forEach((p, i) => { const q = edge[(i + 1) % edge.length]; m.quad([p[0], p[1], .04], [q[0], q[1], .04], [q[0], q[1], .053], [p[0], p[1], .053], STEEL, [p[0], p[1] - 2.4, 0]); });
  write(m, 'STOP', -.285, 2.4 - .125, .08, .25, .02, WHITE); for (const y of [2.12, 2.68]) { bar(m, [0, y, .036], .1, .035, .012, STEEL); m.tube([[0, y, .066], [0, y, .076]], .012, 6, STEEL, true); }
}
function mail(m) {
  bar(m, [0, .5, 0], .09, 1.02, .09, POSTWOOD, .012, 'y-'); bar(m, [0, 1, 0], .16, .03, .46, POSTWOOD, .006);
  const half = .105, side = [[-half, 1.015], [-half, 1.17], ...arc(0, 1.17, half, half, 180, 0, 10).slice(1, -1), [half, 1.17], [half, 1.015]], n = side.map(([x, y]) => y > 1.171 ? [x / half, (y - 1.17) / half] : [Math.sign(x), 0]);
  m.sheet([-.24, .24].map(z => side.map(([x, y], i) => [[x, y, z], [n[i][0], n[i][1], 0]])), BLUE); m.quad([-half, 1.015, -.24], [half, 1.015, -.24], [half, 1.015, .24], [-half, 1.015, .24], BLUE, [0, -1, 0]);
  for (const [z, k, r] of [[-.24, -1, 1], [.258, 1, 1.05]]) { const e = side.map(([x, y]) => [x * r, 1.09 + (y - 1.09) * r]); e.forEach((p, i) => { const q = e[(i + 1) % e.length]; m.tri([0, 1.1, z], [...p, z], [...q, z], BLUE, [0, 0, k]); if (k > 0) m.quad([...p, z - .02], [...q, z - .02], [...q, z], [...p, z], BLUE, [p[0] + q[0], p[1] + q[1] - 2.2, 0]); }); }
  bar(m, [0, 1.235, .268], .05, .02, .02, STEEL, .004); bar(m, [half + .008, 1.2, .02], .008, .2, .022, RED); bar(m, [half + .008, 1.275, .06], .008, .05, .1, RED);
}
function fence(m) {
  for (const x of [-1.05, 1.05]) { bar(m, [x, .44, 0], .09, .94, .09, POSTWOOD, .01, 'y-y+'); m.lathe(x, 0, [[.078, .91], [.078, .925], [0, .975]], 4, POSTWOOD, { from: Math.PI / 4, to: Math.PI * 2.25 }); }
  for (const y of [.38, .72]) bar(m, [0, y, .052], 2.18, .1, .03, RAIL, .008);
}

// Thin things at the end of their range get thinner until nothing is left: they never appear at once.
const range = { value: 250 };
function material() {
  const mat = nightMaterial(new THREE.MeshLambertMaterial({ vertexColors: true })), before = mat.onBeforeCompile, key = mat.customProgramCacheKey?.();
  mat.onBeforeCompile = (sh, r) => {
    before?.call(mat, sh, r); sh.uniforms.propRange = range;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nuniform float propRange;').replace('#include <begin_vertex>', `#include <begin_vertex>
      #ifdef USE_INSTANCING
        vec3 stands = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #ifdef USE_COLOR_ALPHA
          if (color.a < 0.5 && fract(sin(dot(floor(stands.xz), vec2(12.98, 78.23))) * 43758.5) > 0.3) transformed = vec3(0.0, 5.0, 0.0);
        #endif
        float slim = 1.0 - smoothstep(propRange * 0.72, propRange, distance(stands, cameraPosition));
        if (instanceMatrix[0][0] * instanceMatrix[0][0] + instanceMatrix[0][2] * instanceMatrix[0][2] < 1.5) transformed.xz *= slim;
      #endif`);
  };
  mat.customProgramCacheKey = () => 'yr-roadside' + (key || '');
  return weathered(mat, 'roof');
}
export function realProps() {
  const paint = material();
  return { scenery: sceneryShapes(paint), geos: { 
    light: shape(light, m => { rod(m, 0, 0, .1, .055, 7.16); m.tube([[0, 6.75, .03], [0, 7.15, .42], [0, 7.235, .98]], .032, 3, IRON); m.block([0, 7.18, 1.24], [.13, 0, 0], [0, .05, 0], [0, 0, .3], IRON); }),
    pole: shape(pole, m => { rod(m, 0, 0, .155, .1, 10.2, 6); bar(m, [.155, 9.02, 0], .1, .12, 2.3, ARM); }), line: shape(line),
    stop: shape(stop, m => { rod(m, 0, 0, .034, .034, 2.8, 4); const at = i => [Math.cos((i + .5) * Math.PI / 4) * .46, 2.4 + Math.sin((i + .5) * Math.PI / 4) * .46, .05]; for (let i = 0; i < 8; i++) for (const k of [1, -1]) m.tri([0, 2.4, .05], at(i), at(i + 1), RED, [0, 0, k]); }),
    mail: shape(mail, m => { bar(m, [0, .5, 0], .09, 1.02, .09, POSTWOOD); bar(m, [0, 1.14, 0], .2, .25, .48, BLUE); }),
    fence: shape(fence, m => { for (const x of [-1.05, 1.05]) bar(m, [x, .47, 0], .09, 1, .09, POSTWOOD); for (const y of [.38, .72]) bar(m, [0, y, .052], 2.18, .1, .03, RAIL); }),
   }, material: paint, reach: r => range.value = r };
}
