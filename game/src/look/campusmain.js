// The front of the Main Building close up, on top of campusdeco.js mainBuilding: joints in the stone of the tower, the
// string course, step edges, round handrails. Windows, sills, brick heads, copings and doors come through its trace.
import { ENTRANCE, FRONT } from '../campus.js';
import { STEPS } from '../campusplan.js';
import { frame } from '../campusdeco.js';
import { chance, of, tone, way } from './campuskit.js';

const STONE = of([0.90, 0.865, 0.785], 11), STEP = of([0.80, 0.765, 0.69], 11), BRONZE = of([0.23, 0.22, 0.21], 10), GRIP = of([0.42, 0.41, 0.39], 11);
// stone slabs with open joints over a face; holes: [{ a, b, y0, y1 }]
function ashlar(kit, F, s0, s1, y0, y1, d, holes, { high = 1.15, wide = 1.28, lift = .010, r = .010, gap = .005 } = {}) {
  const out = way(F, 0, 0, 1), sides = [way(F, 0, -1, 0), way(F, 1, 0, 0), way(F, 0, 1, 0), way(F, -1, 0, 0)], z = d + lift;
  const panel = (a, b, c, e, k) => kit.later(() => {
    if (b - a < .1 || e - c < .08) return; a += gap; b -= gap; c += gap; e -= gap; const p = F.at((a + b) / 2, 0, 0); kit.here(p[0], p[2]); const col = tone(STONE, .955 + .09 * k);
    const O = [[a, c], [b, c], [b, e], [a, e]], I = [[a + r, c + r], [b - r, c + r], [b - r, e - r], [a + r, e - r]]; kit.face(...I.map(([s, y]) => F.at(s, y, z)), out, col);
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; kit.face(F.at(...O[i], d + .001), F.at(...O[j], d + .001), F.at(...I[j], z), F.at(...I[i], z), [sides[i], sides[i], out, out], col); }
  });
  for (let c = Math.floor(y0 / high); c * high < y1; c++) {
    const lo = Math.max(y0, c * high), hi = Math.min(y1, (c + 1) * high), cut = [lo, hi, ...holes.flatMap(h => [h.y0, h.y1])].filter(v => v >= lo && v <= hi).sort((a, b) => a - b).filter((v, i, l) => !i || v - l[i - 1] > 1e-3);
    for (let q = 0; q + 1 < cut.length; q++) {
      const m = (cut[q] + cut[q + 1]) / 2; let runs = [[s0, s1]]; for (const h of holes) if (m > h.y0 && m < h.y1) runs = runs.flatMap(([a, b]) => h.b <= a || h.a >= b ? [[a, b]] : [[a, h.a], [h.b, b]].filter(([x, y]) => y - x > .02));
      for (const [a, b] of runs) { const n = Math.max(1, Math.round((b - a) / wide)), w = (b - a) / n, shift = n > 1 && c % 2 ? w / 2 : 0, joints = [a, ...Array.from({ length: n }, (_, i) => a + w * (i + 1) - shift).filter(v => v > a + .05 && v < b - .05), b]; for (let i = 0; i + 1 < joints.length; i++) panel(joints[i], joints[i + 1], cut[q], cut[q + 1], chance(joints[i], c, q)); }
    }
  }
}
export function mainTrims(kit, b, big = kit) {
  const F = frame(ENTRANCE.at, ENTRANCE.U, ENTRANCE.N, b.floor), hole = (c, w, y0, y1) => ({ a: c - w / 2, b: c + w / 2, y0, y1 }), at = s => { const p = F.at(s, 0, 0); kit.here(p[0], p[2]); };
  const lengths = (a, c, y0, y1, d0, d1, col, r, step = 1.4) => { const n = Math.max(1, Math.round((c - a) / step)), w = (c - a) / n; for (let i = 0; i < n; i++) { at(a + w * (i + .5)); kit.bar(F, a + w * i + (i ? .004 : 0), a + w * (i + 1) - (i < n - 1 ? .004 : 0), y0, y1, d0, d1, tone(col, .97 + .06 * chance(i, y0)), { r }); } };
  // ---- the tower's stone
  const inner = 1.92, lip = .17, topIn = 25.35, dF = .6, dS = -.15, low = -.6, name = { a: -1.5, b: 1.5, y0: 3.42, y1: 4.6 }, holes = [hole(0, 2.3, .84, 3.32), hole(0, 3.1, 12.2, 14.25), { a: -.9, b: .9, y0: 21.5, y1: 23.85 }, name];
  for (const y of [4.72, 8.3]) for (const s of [-.86, .86]) { const h = hole(s, 1.3, y, y + 2.0); h.y0 -= .16; holes.push(h); } holes[1].y0 -= .16;
  ashlar(big, F, -inner, inner, .84, topIn - 1.36, dS, holes); ashlar(big, F, name.a, name.b, name.y0, name.y1, dS, [], { high: 40, wide: 40, lift: .008 });
  for (const k of [-1, 1]) { const [a, c] = k < 0 ? [-inner - lip, -inner] : [inner, inner + lip]; ashlar(big, F, a, c, 1.35, topIn + lip, dF, []); const [e, g] = k < 0 ? [-3.7, -inner - lip] : [inner + lip, 3.7]; ashlar(big, F, e, g, low, 1.34, dF, []); }
  ashlar(big, F, -inner, inner, topIn, topIn + lip, dF, []);
  for (const s of [-.62, 0, .62]) for (let r = 0; r < 4; r++) { const h = hole(s, .34, 21.6 + r * .6, 21.94 + r * .6); at(s); kit.ring(F, h, .03, dS - .2, dS + .012, tone(STONE, .92), { r: .01 }); for (let i = 1; i < 4; i++) kit.bar(F, h.a + .03, h.b - .03, h.y0 + i * .085 - .01, h.y0 + i * .085 + .012, dS - .19, dS - .1, BRONZE, { open: 'lr', r: .005 }); }
  // ---- string course and the shoulders beside the tower
  const { half } = FRONT; for (const k of [-1, 1]) {
    const [a, c] = k < 0 ? [-half - .098, -4.45] : [4.45, half + .098]; lengths(a, c, 3.492, 3.728, 0, .11, STONE, .022);
    const [e, g] = k < 0 ? [-4.468, -3.7] : [3.7, 4.518]; lengths(e, g, 14.892, 15.158, 0, .37, STONE, .028);
  }
  // ---- steps: rounded edges with a rough strip, cap stones on the walls, round rails
  const { land, rise, go, out, treads, wall: W } = STEPS;
  for (let i = 0; i <= treads; i++) { const y = land - i * rise, d = out + i * go; for (let j = 0; j < 4; j++) { const a = -STEPS.half + j * STEPS.half / 2, c = a + STEPS.half / 2; at((a + c) / 2); kit.bar(F, a + (j ? .003 : 0), c - (j < 3 ? .003 : 0), y - .06, y + .010, d - (i ? go + .006 : 1.2), d + .016, tone(STEP, .98 + .06 * chance(i, j)), { r: .016 }); } at(0); kit.bar(F, -STEPS.half + .12, STEPS.half - .12, y + .002, y + .015, d - .085, d - .03, GRIP, { r: .003 }); }
  for (const k of [-1, 1]) {
    const [a, c] = k < 0 ? [-W.b, -W.a] : [W.a, W.b]; for (let i = 0; i < 3; i++) { const z0 = W.n0, z1 = W.n1 + .06, p = z0 + (z1 - z0) * i / 3, q = z0 + (z1 - z0) * (i + 1) / 3, G = { u: F.n, n: [F.u[0] * k, F.u[1] * k], y0: 0 }; G.at = (s, y, d) => F.at((a + c) / 2 + d * k, y, s); at((a + c) / 2);
      kit.bar(G, p + (i ? .004 : 0), q - (i < 2 ? .004 : -.012), W.h - .162, W.h + .010, -.3, .375, tone(STONE, .98 + .05 * chance(i, k)), { r: .022 }); kit.bar({ ...G, n: G.n.map(v => -v), at: (s, y, d) => F.at((a + c) / 2 - d * k, y, s) }, p + (i ? .004 : 0), q - (i < 2 ? .004 : -.012), W.h - .162, W.h + .010, .3, .375, tone(STONE, .98 + .05 * chance(i, k)), { r: .022 }); }
    const s = 2.9 * k, low2 = land - 5 * rise, P = (d, y) => F.at(s, y, d), h = .92, r = .024; at(s); { const q = F.at(s, 0, 0); big.here(q[0], q[2]); }
    big.pipe([P(1.62, land + h - .12), P(1.62, land + h - .03), P(1.68, land + h), P(2.02, land + h), P(3.7, low2 + h), P(3.98, low2 + h), P(4.05, low2 + h - .04), P(4.05, low2 + h - .13)], r, BRONZE, { seg: 12, ends: 'ab' });
    big.pipe([P(2.0, land + .48), P(3.7, low2 + .48)], .016, BRONZE, { seg: 9 });
    for (const [d, y] of [[2.0, land], [2.85, land - 2.5 * rise], [3.7, low2]]) { const foot = d === 2.85 ? land - 3 * rise : y; big.tube(P(d, foot), P(d, y + h), .020, BRONZE, { seg: 10 }); big.turned(P(d, foot + .012), [[.058, 0], [.058, .010], [.03, .024]], BRONZE, { seg: 14 }); }
  }
}
