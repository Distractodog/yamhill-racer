// Small sound kit for the makers and checks (filters, loudness, limiter, spectra). Plain JS, 48 kHz mono.
export const SR = 48000;
export function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ t >>> 15, t | 1); t ^= t + Math.imul(t ^ t >>> 7, t | 61); return ((t ^ t >>> 14) >>> 0) / 4294967296; }; }
export function gauss(r) { return Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r()); }
// biquad (RBJ). set() may be called while running, for moving filters
export class Biquad {
  constructor(type, f, q = .707, g = 0) { this.x1 = this.x2 = this.y1 = this.y2 = 0; this.type = type; this.set(f, q, g); }
  set(f, q = this.q, g = this.g) {
    this.q = q; this.g = g; const w = 2 * Math.PI * Math.min(f, SR * .49) / SR, c = Math.cos(w), s = Math.sin(w), al = s / (2 * q), A = 10 ** (g / 40);
    let b0, b1, b2, a0 = 1 + al, a1 = -2 * c, a2 = 1 - al;
    switch (this.type) {
      case 'lp': b1 = 1 - c; b0 = b2 = b1 / 2; break;
      case 'hp': b1 = -(1 + c); b0 = b2 = -b1 / 2; break;
      case 'bp': b0 = al; b1 = 0; b2 = -al; break;
      case 'pk': b0 = 1 + al * A; b1 = a1; b2 = 1 - al * A; a0 = 1 + al / A; a2 = 1 - al / A; break;
      case 'hs': { const k = 2 * Math.sqrt(A) * al; b0 = A * ((A + 1) + (A - 1) * c + k); b1 = -2 * A * ((A - 1) + (A + 1) * c); b2 = A * ((A + 1) + (A - 1) * c - k); a0 = (A + 1) - (A - 1) * c + k; a1 = 2 * ((A - 1) - (A + 1) * c); a2 = (A + 1) - (A - 1) * c - k; break; }
      case 'ls': { const k = 2 * Math.sqrt(A) * al; b0 = A * ((A + 1) - (A - 1) * c + k); b1 = 2 * A * ((A - 1) - (A + 1) * c); b2 = A * ((A + 1) - (A - 1) * c - k); a0 = (A + 1) + (A - 1) * c + k; a1 = -2 * ((A - 1) + (A + 1) * c); a2 = (A + 1) + (A - 1) * c - k; break; }
    }
    this.b0 = b0 / a0; this.b1 = b1 / a0; this.b2 = b2 / a0; this.a1 = a1 / a0; this.a2 = a2 / a0;
  }
  run(x) { const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2; this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y; return y; }
}
export function filt(x, ...specs) { const o = Float32Array.from(x); for (const s of specs) { const f = new Biquad(...s); for (let i = 0; i < o.length; i++) o[i] = f.run(o[i]); } return o; }
export function fft(re, im) {
  const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
  for (let L = 2; L <= n; L <<= 1) { const a = -2 * Math.PI / L, H = L >> 1; for (let k = 0; k < H; k++) { const c = Math.cos(a * k), s = Math.sin(a * k); for (let i = k; i < n; i += L) { const p = i + H, r = re[p] * c - im[p] * s, m = re[p] * s + im[p] * c; re[p] = re[i] - r; im[p] = im[i] - m; re[i] += r; im[i] += m; } } }
}
// power spectrum (n/2 bins) of x at sample c (centred), Hann
export function spec(x, c, n = 4096) { const re = new Float64Array(n), im = new Float64Array(n), s = Math.round(c) - (n >> 1); for (let i = 0; i < n; i++) re[i] = (x[s + i] || 0) * (.5 - .5 * Math.cos(2 * Math.PI * i / n)); fft(re, im); const p = new Float64Array(n >> 1); for (let i = 0; i < p.length; i++) p[i] = (re[i] ** 2 + im[i] ** 2) * 4 / (n * n) * 1.5; return p; }
// integrated loudness, ITU-R BS.1770 (mono, gated)
export function lufs(x) {
  const y = new Float64Array(x.length); let a = [0, 0, 0, 0], b = [0, 0, 0, 0];
  for (let i = 0; i < x.length; i++) { const v = 1.53512485958697 * x[i] - 2.69169618940638 * a[0] + 1.19839281085285 * a[1] + 1.69065929318241 * a[2] - .73248077421585 * a[3]; a[1] = a[0]; a[0] = x[i]; a[3] = a[2]; a[2] = v; const w = v - 2 * b[0] + b[1] + 1.99004745483398 * b[2] - .99007225036621 * b[3]; b[1] = b[0]; b[0] = v; b[3] = b[2]; b[2] = w; y[i] = w; }
  const N = SR * .4, H = SR * .1, e = []; for (let s = 0; s + N <= y.length; s += H) { let z = 0; for (let i = s; i < s + N; i++) z += y[i] * y[i]; e.push(z / N); }
  const db = z => -.691 + 10 * Math.log10(z), mean = q => q.reduce((s, v) => s + v, 0) / Math.max(1, q.length);
  const g1 = e.filter(z => db(z) > -70), t = db(mean(g1)) - 10; return db(mean(g1.filter(z => db(z) > t)));
}
export const rms = (x, a = 0, b = x.length) => { let s = 0; a = Math.max(0, a | 0); b = Math.min(x.length, b | 0); for (let i = a; i < b; i++) s += x[i] * x[i]; return Math.sqrt(s / Math.max(1, b - a)); };
// 4-point cubic read
export function at(x, p) { const i = Math.floor(p), f = p - i, a = x[i - 1] || 0, b = x[i] || 0, c = x[i + 1] || 0, d = x[i + 2] || 0; return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a))); }
// look-ahead peak limiter
export function limit(x, ceil = .85, look = 96, rel = .9995) { const o = new Float32Array(x.length), g = new Float32Array(x.length + look); let m = 1; for (let i = 0; i < x.length; i++) g[i] = Math.min(1, ceil / Math.max(1e-9, Math.abs(x[i])));
  const q = []; for (let i = 0; i < x.length + look; i++) { const v = i < x.length ? g[i] : 1; while (q.length && q[q.length - 1][1] >= v) q.pop(); q.push([i, v]); while (q[0][0] <= i - look) q.shift(); const t = q[0][1]; m = t < m ? m + (t - m) * .12 : 1 - (1 - m) * rel; if (m > t) m = Math.max(t, m); if (i >= look) { const k = i - look; o[k] = Math.max(-ceil, Math.min(ceil, x[k] * m)); } } return o; }
