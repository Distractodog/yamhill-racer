// The pictures of the detailed look's effects, made in code once before the start: puffs of smoke with the direction of
// their surface (so sun and sky light them), ripples, drops, and the rubber of tyre marks.
import * as THREE from '../../vendor/three/three.module.js';

const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const random = seed => () => (seed = (seed * 16807) % 2147483647) / 2147483647;
// noise that repeats after n cells, at u, v in 0..1; m cells the other way
const grid = (rnd, n, m = n) => {
  const g = Float32Array.from({ length: n * m }, rnd);
  return (u, v) => { const x = u * n, y = v * m, i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), i0 = (i % n + n) % n, i1 = (i0 + 1) % n, j0 = (j % m + m) % m * n, j1 = ((j + 1) % m + m) % m * n; return (g[j0 + i0] * (1 - p) + g[j0 + i1] * p) * (1 - q) + (g[j1 + i0] * (1 - p) + g[j1 + i1] * p) * q; };
};
// Cells of 256: 0-3 smoke, 4 ripple, 5 a handful of drops, 6 fine mist, 7 glow. Red, green: which way the surface faces;
// blue: fine lumps (what is eaten away first as smoke thins out); alpha: how dense it is.
export const CELLS = [4, 2];
function puffPicture() {
  const N = 256, W = N * CELLS[0], H = N * CELLS[1], data = new Uint8Array(W * H * 4), rnd = random(11), high = new Float32Array(N * N), dense = new Float32Array(N * N), fine = new Float32Array(N * N);
  for (let cell = 0; cell < 8; cell++) {
    const noise = [grid(rnd, 5), grid(rnd, 11), grid(rnd, 23), grid(rnd, 47)], balls = [];
    if (cell < 4) for (let i = 0; i < 30; i++) { const a = rnd() * 6.283, d = Math.sqrt(rnd()) * .52, r = .15 + .30 * rnd() * (1.25 - d); balls.push([Math.cos(a) * d, Math.sin(a) * d, (rnd() - .4) * .5 * (1 - d), r]); }
    if (cell === 5) for (let i = 0; i < 46; i++) { const a = rnd() * 6.283, d = rnd() ** .8 * .8; balls.push([Math.cos(a) * d * .75, Math.sin(a) * d, 0, .014 + .075 * rnd() ** 3]); }
    high.fill(-.5); dense.fill(0);
    for (const [x, y, z, r] of balls) {                       // each ball only touches the pixels it covers
      const x0 = Math.max(0, Math.floor((x - r + 1) / 2 * N)), x1 = Math.min(N - 1, Math.ceil((x + r + 1) / 2 * N)), y0 = Math.max(0, Math.floor((y - r + 1) / 2 * N)), y1 = Math.min(N - 1, Math.ceil((y + r + 1) / 2 * N));
      for (let j = y0; j <= y1; j++) for (let i = x0; i <= x1; i++) { const dx = ((i + .5) / N * 2 - 1 - x) / r, dy = ((j + .5) / N * 2 - 1 - y) / r, q = 1 - dx * dx - dy * dy; if (q <= 0) continue; const k = j * N + i, h = z + r * Math.sqrt(q), was = high[k], s = .09, m = Math.max(0, s - Math.abs(h - was)) / s; high[k] = Math.max(h, was) + m * m * s * .25; dense[k] += q * q * (cell === 5 ? 1.6 : r * 3.2); }
    }
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const u = (i + .5) / N, v = (j + .5) / N, k = j * N + i, r = Math.hypot(u * 2 - 1, v * 2 - 1), f = .42 * noise[0](u, v) + .28 * noise[1](u, v) + .18 * noise[2](u, v) + .12 * noise[3](u, v); fine[k] = f;
      if (cell < 4) { high[k] = Math.max(high[k], -.25) * .62 + f * .42; dense[k] = (1 - Math.exp(-dense[k] * (.15 + 3.6 * f * f))) * smooth(.98, .42, r); }
      else if (cell === 4) { const w = r + (f - .5) * .05; dense[k] = Math.min(1, Math.exp(-(((w - .84) / .035) ** 2)) + .55 * Math.exp(-(((w - .66) / .05) ** 2)) + .22 * Math.exp(-(((w - .45) / .07) ** 2))) * smooth(.99, .92, r); high[k] = dense[k] * .1; }
      else if (cell === 5) dense[k] = Math.min(1, dense[k] + smooth(.95, .1, r) * (.05 + .55 * f * f));      // drops in a veil of finer ones
      else if (cell === 6) { dense[k] = smooth(.98, .05, r) ** 1.4 * (.35 + 1.1 * f) * (.75 + .5 * noise[3](u * 2, v * 2)); high[k] = (1 - r) * .4 + f * .12; }
      else dense[k] = smooth(1, 0, r) ** 2.4;
    }
    const cx = cell % 4 * N, cy = (cell >> 2) * N, at = (i, j) => high[Math.max(0, Math.min(N - 1, j)) * N + Math.max(0, Math.min(N - 1, i))];
    for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
      const e = 2, gx = (at(i + e, j) - at(i - e, j)) / (4 * e) * N, gy = (at(i, j + e) - at(i, j - e)) / (4 * e) * N, l = 1 / Math.hypot(gx, gy, 1), o = ((cy + j) * W + cx + i) * 4, k = j * N + i;
      data[o] = 127.5 - 127 * gx * l; data[o + 1] = 127.5 - 127 * gy * l; data[o + 2] = 255 * Math.min(1, fine[k]); data[o + 3] = 255 * Math.min(1, dense[k]);
    }
  }
  const t = new THREE.DataTexture(data, W, H); Object.assign(t, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, generateMipmaps: true, needsUpdate: true }); return t;
}
// Tyre marks, x across a tyre, y along (4 m): red: rubber as it rubs off, in streaks; green: torn ground and crumbs;
// blue: slow patches
function markPicture() {
  const W = 128, H = 1024, data = new Uint8Array(W * H * 4), rnd = random(29), long = grid(rnd, 34, 7), long2 = grid(rnd, 60, 22), grain = grid(rnd, 64, 512), crumb = grid(rnd, 14, 112), crumb2 = grid(rnd, 30, 240), slow = grid(rnd, 3, 9);
  for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
    const u = (i + .5) / W, v = (j + .5) / H, o = (j * W + i) * 4, rib = smooth(0, .22, Math.abs(((u * 5) % 1) - .5) * -1 + .47);
    data[o] = 255 * Math.max(0, Math.min(1, (.42 * long(u, v) + .26 * long2(u, v) + .16 * grain(u, v) + .20 * rib - .24) * 1.75)); data[o + 1] = 255 * (.6 * crumb(u, v) + .4 * crumb2(u, v)); data[o + 2] = 255 * slow(u, v); data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, W, H); Object.assign(t, { magFilter: THREE.LinearFilter, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, generateMipmaps: true, anisotropy: 8, needsUpdate: true }); return t;
}
const pictures = {};
export const sprites = () => pictures.puffs ||= puffPicture(), marksOf = () => pictures.marks ||= markPicture();
