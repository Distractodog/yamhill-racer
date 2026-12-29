// The small things of scenery.js for the detailed look: the fence and flag pole where a town begins, a barn's painted
// front, the chimney that smokes. Same places and sizes as the plain ones.
import * as THREE from 'three';
import { restoreGeometry } from '../tilemeshes.js';
import { CloseMesh } from './closemesh.js';

const as = (hex, s = 0) => { const c = [(hex >> 16) / 255, (hex >> 8 & 255) / 255, (hex & 255) / 255]; c.s = s; return c; };
const made = draw => { const m = new CloseMesh(1500); draw(m); return restoreGeometry({ ...m.finish(0), sphere: null }); };
const box = (m, x, y, z, w, h, d, col, soft = 0, skip = '') => m.block([x, y, z], [w / 2, 0, 0], [0, h / 2, 0], [0, 0, d / 2], col, soft, skip);

export function sceneryShapes(material) {
  const puff = new THREE.IcosahedronGeometry(1, 3); puff.computeVertexNormals();
  return {
    material, puff: () => puff.clone(),
    entrance: () => made(m => {
      const post = as(0xa59372, 9), rail = as(0xb6a17c, 9), steel = as(0xb9c3c0, 10);
      for (const side of [-1, 1]) for (let i = 0; i < 4; i++) {
        const x = side * (4 + i * 2.5); m.lathe(x, 0, [[.075, -.3], [.07, 1.26], [.05, 1.3], [0, 1.305]], 12, post);
        if (i < 3) for (const y of [.45, 1]) m.tube([[x, y, 0], [x + side * 2.5, y, 0]], .045, 9, rail);
      }
      m.lathe(4, .6, [[.09, 0], [.09, .06], [.055, .08], [.04, 6.94], [.075, 6.97], [.085, 7.03], [.06, 7.08], [0, 7.1]], 14, steel);
    }),
    chimney: colour => made(m => {
      const c = as(colour, 2), cap = as(0x9a968c, 11); box(m, 0, -.06, 0, .8, 1.88, .8, c, 0, 'y+'); box(m, 0, .93, 0, .94, .1, .94, cap, .02); m.lathe(0, 0, [[.17, .98], [.15, 1.2], [.17, 1.22], [.13, 1.22], [.13, 1.05]], 14, as(0x8a5540, 11));
    }),
    barn: (length, h) => made(m => {
      const red = as(0x9a4e42, 9), wood = as(0x674d3a, 9), trim = as(0xe3d4ad, 10), w = length * .85, H = h * .95;
      box(m, 0, h * .5, 0, w, h * .9, .08, red, 0, 'z-');
      for (const x of [-w / 2 + .07, w / 2 - .07]) box(m, x, h * .5, .055, .14, h * .9, .03, trim, .006, 'z-'); box(m, 0, H - .08, .055, w - .28, .16, .03, trim, .006, 'z-');
      for (const s of [-1, 1]) {
        box(m, s * 1.6, 1.6, .08, 3, 3.2, .08, wood, .008, 'z-');
        for (const [x, y, a, b] of [[s * .17, 1.6, .14, 3.2], [s * 3.03, 1.6, .14, 3.2], [s * 1.6, .1, 2.72, .14], [s * 1.6, 3.1, 2.72, .14], [s * 1.6, 1.6, 2.72, .12]]) box(m, x, y, .135, a, b, .03, trim, .006, 'z-');
        for (const [y0, y1] of [[.17, 1.54], [1.66, 3.03]]) { const L = Math.hypot(2.72, y1 - y0), a = Math.atan2(y1 - y0, 2.72) * s, c = Math.cos(a), n = Math.sin(a); m.block([s * 1.6, (y0 + y1) / 2, .13], [c * L / 2, n * L / 2, 0], [-n * .055, c * .055, 0], [0, 0, .012], trim, 0, 'z-'); }
        m.tube([[s * .34, 1.35, .15], [s * .34, 1.35, .2], [s * .34, 1.65, .2], [s * .34, 1.65, .15]], .014, 6, as(0x34363a, 10));
      }
      m.tube([[-3.4, 3.32, .14], [3.4, 3.32, .14]], .035, 8, as(0x34363a, 10), true);
    }),
  };
}
