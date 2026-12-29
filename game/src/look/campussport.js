// The running track, the soccer goals and the tennis nets in the detailed look. Places and sizes are the plain ones
// (campustrack.js, campussat.js). Posts and tapes go into the campus's own mesh, strings into the near trims.
import { TRACK, trackXZ } from '../campustrack.js';
import { COURTS, courtXZ } from '../campussat.js';
import { of } from './campuskit.js';

const WHITE = of([0.93, 0.93, 0.91], 10), BACK = of([0.74, 0.75, 0.74], 10), STRING = of([0.90, 0.90, 0.87], 10), TAPE = of([0.92, 0.92, 0.89], 3), NET = of([0.13, 0.155, 0.145], 3), CORD = of([0.055, 0.06, 0.058], 10), POST = of([0.13, 0.24, 0.17], 10);
// thin strings over a four-sided patch a b c d, `n` along a-b and `m` along a-d; sag: how far it hangs in the middle
function mesh(kit, [a, b, c, d], n, m, w, col, out, sag = 0) {
  const at = (s, t) => { const k = sag * 16 * s * (1 - s) * t * (1 - t); return a.map((v, i) => (v * (1 - s) + b[i] * s) * (1 - t) + (d[i] * (1 - s) + c[i] * s) * t + out[i] * k); }, back = out.map(v => -v);
  const cord = (p, q, o) => { const f = [p.map((v, i) => v - o[i] * w), q.map((v, i) => v - o[i] * w), q.map((v, i) => v + o[i] * w), p.map((v, i) => v + o[i] * w)]; kit.face(...f, out, col); kit.face(...f, back, col); };
  const dir = (p, q) => { const v = q.map((x, i) => x - p[i]), l = Math.hypot(...v); return v.map(x => x / l); }, U = dir(a, b), V = dir(a, d), parts = sag ? 5 : 1;
  for (let i = 0; i <= n; i++) kit.later(() => { for (let k = 0; k < parts; k++) cord(at(i / n, k / parts), at(i / n, (k + 1) / parts), U); }); for (let j = 0; j <= m; j++) kit.later(() => { for (let k = 0; k < parts; k++) cord(at(k / parts, j / m), at((k + 1) / parts, j / m), V); });
}
// kit: drawn always; fine: near by
export function goals(kit, fine, y) {
  const L = TRACK.field.L / 2, w = 3.66, h = 2.44, r = .06;
  for (const sg of [-1, 1]) {
    const P = (u, p, up) => { const [x, z] = trackXZ(sg * (L + u), p); return [x, y + up, z]; }, c = P(1, 0, 0), out = [TRACK.ax[0] * sg, 0, TRACK.ax[1] * sg], side = [TRACK.ax[1], 0, -TRACK.ax[0]]; kit.here(c[0], c[2]); fine.here(c[0], c[2]);
    // posts and bar in one bent pipe with round corners, then the frame behind
    const bend = k => [0, 1, 2, 3, 4].map(i => { const a = i / 4 * Math.PI / 2; return P(0, k * (w - .07 * (1 - Math.cos(a))), h - .07 + .07 * Math.sin(a)); });
    kit.pipe([P(0, -w, -.05), ...bend(-1), ...bend(1).reverse(), P(0, w, -.05)], r, WHITE, { seg: 16 });
    for (const s of [-w, w]) { kit.pipe([P(0, s, h - .02), P(.5, s, h - .06), P(.62, s, h - .16), P(2, s, .10), P(2, s, .05)], .03, BACK, { seg: 10 }); kit.pipe([P(2, s, .05), P(0, s, .05)], .03, BACK, { seg: 10 }); } kit.pipe([P(2, -w, .05), P(2, w, .05)], .03, BACK, { seg: 10, ends: 'ab' });
    const rear = [out[0] * .79, .6, out[2] * .79]; mesh(fine, [P(.05, -w, h - .02), P(.05, w, h - .02), P(.5, w, h - .06), P(.5, -w, h - .06)], 61, 4, .003, STRING, [0, 1, 0]); mesh(fine, [P(.5, -w, h - .06), P(.5, w, h - .06), P(1.97, w, .06), P(1.97, -w, .06)], 61, 23, .003, STRING, rear, .09);
    for (const s of [-1, 1]) { const o = side.map(v => v * s); for (let i = 0; i <= 16; i++) { const u = 1.97 * i / 16, top = u < .5 ? h - .06 : h - .06 - (h - .12) * (u - .5) / 1.47; for (const n of [o, o.map(v => -v)]) fine.face(P(u - .003, s * w, .06), P(u + .003, s * w, .06), P(u + .003, s * w, top), P(u - .003, s * w, top), n, STRING); }
      for (let j = 0; j <= 19; j++) { const q = .06 + (h - .12) * j / 19, u = Math.min(1.97, .5 + 1.47 * (h - .06 - q) / (h - .12)); for (const n of [o, o.map(v => -v)]) fine.face(P(0, s * w, q - .003), P(u, s * w, q - .003), P(u, s * w, q + .003), P(0, s * w, q + .003), n, STRING); } }
  }
}
export function nets(kit, fine, ground) {
  for (const u of [-17, 17]) for (const v of [-8.4, 8.4]) {
    const P = (s, h, d = 0) => { const [x, z] = courtXZ(u + d, v + s); return [x, ground(...courtXZ(u, v)) + h, z]; }, a = courtXZ(0, 0), b = courtXZ(1, 0), n = [b[0] - a[0], 0, b[1] - a[1]], c = P(0, 0); kit.here(c[0], c[2]); fine.here(c[0], c[2]);
    // the cord hangs a little toward the middle, where a white strap holds it down
    const top = s => 1.09 - .10 * (1 - Math.min(1, Math.abs(s) / 5.9)), N = 12;
    for (let i = 0; i < N; i++) { const s = -5.92 + 11.84 * i / N, t = -5.92 + 11.84 * (i + 1) / N; for (const k of [-1, 1]) { const o = n.map(q => q * k); kit.face(P(s, .06, .004 * k), P(t, .06, .004 * k), P(t, top(t) - .06, .004 * k), P(s, top(s) - .06, .004 * k), o, NET); kit.face(P(s, top(s) - .065, .014 * k), P(t, top(t) - .065, .014 * k), P(t, top(t) - .006, .014 * k), P(s, top(s) - .006, .014 * k), o, TAPE); kit.face(P(s, top(s) - .006, .014 * k), P(t, top(t) - .006, .014 * k), P(t, top(t), 0), P(s, top(s), 0), [n[0] * k * .4, .9, n[2] * k * .4], TAPE); }
      for (const k of [-1, 1]) mesh(fine, [P(s, .06, .008 * k), P(t, .06, .008 * k), P(t, top(t) - .06, .008 * k), P(s, top(s) - .06, .008 * k)], 20, 18, .0025, CORD, n.map(q => q * k)); }
    for (const k of [-1, 1]) kit.face(P(-.028, .05, .017 * k), P(.028, .05, .017 * k), P(.028, top(0) + .001, .017 * k), P(-.028, top(0) + .001, .017 * k), n.map(q => q * k), TAPE);
    for (const s of [-6, 6]) { const p = P(s, 0); kit.turned(p, [[.06, -.05], [.06, .01], [.042, .02], [.042, 1.09], [.05, 1.095], [.05, 1.125], [.03, 1.14], [.001, 1.142]], POST, { seg: 16 }); }
  }
}
