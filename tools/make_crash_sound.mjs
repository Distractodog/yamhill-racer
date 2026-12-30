// The crash and the small knocks -> game/assets/audio/crash.webm.  node tools/make_crash_sound.mjs <folder with the recording>
// The crash is the real one (GOLD_TAPE_26_Crashes, file 19, 17.75-25.45 s, CC0) with a computer-made hit on its first
// impact (body thump, panels buckling, glass, scraping), from that impact on: the skid before it is left out, the game's
// own tyres squeal there. After it four computer-made knocks from the same model. audio/effects.js CRASH: where each starts.
// <folder> holds the recording's file 19 as crash19.f32 (mono, 48 kHz, float32: ffmpeg -i <file> -ac 1 -ar 48000 -f f32le).
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { SR, Biquad, rng, gauss, filt, rms, lufs, limit } from './lib/sounddsp.mjs';

const TAU = 2 * Math.PI;
class Slow { constructor(r, hz) { this.r = r; this.a = TAU * hz / SR; this.x = this.y = 0; this.g = 1 / Math.sqrt(this.a) * 1.6; } run() { this.x += this.a * ((this.r() * 2 - 1) - this.x); this.y += this.a * 2 * (this.x - this.y); return this.y * this.g; } }   // slow random wander, about -1..1
// a light knock, then a heavy hit; hits: only these [second, force] impacts, without glass, scraping and bits
export function crashModel(sec = 6, seed = 44, hits = null) {
  const H = 1.05;
  const r = rng(seed), N = sec * SR, o = new Float32Array(N);
  const ring = (at, fs, d, a, bend = 0) => { at |= 0; for (const [f, g] of fs) { const L = Math.min(N - at, d * 7 * SR | 0), p0 = r() * TAU; let p = p0; for (let k = 0; k < L; k++) { const e = Math.exp(-k / SR / d); p += TAU * f * (1 - bend * (1 - e)) / SR; o[at + k] += a * g * e * Math.min(1, k / 24) * Math.sin(p); } } };
  const burst = (at, f, q, d, a, up = 30) => { at |= 0; const b = new Biquad('bp', f, q), L = Math.min(N - at, d * 7 * SR | 0); for (let k = 0; k < L; k++) o[at + k] += a * b.run(r() * 2 - 1) * Math.exp(-k / SR / d) * Math.min(1, k / up); };
  const panel = base => Array.from({ length: 9 }, (_, i) => [base * (1 + i * .57 + i * i * .083) * (1 + .06 * gauss(r)), (.5 + r()) / (1 + i * .35)]);
  const impact = (t, F) => {
    const at = t * SR; ring(at, [[74, 1], [118, .6], [171, .4]], .085, .8 * F, .35); burst(at, 260, .5, .05, 3.2 * F); burst(at, 1500, .4, .028, 2.4 * F, 8);
    const n = 24 + 210 * F * F | 0; for (let i = 0; i < n; i++) { const dt = -Math.log(1 - r() * .98) * .16 * (.3 + F), a = .23 * F * Math.pow(r(), 2.2) * Math.exp(-dt * 1.8); if (t + dt < sec - .3) { ring((t + dt) * SR, panel(170 + 620 * r() * r()), .010 + .045 * r(), a, .12 * r()); burst((t + dt) * SR, 900 + 3200 * r(), .8, .005 + .02 * r(), a * 3.4, 6); } }
  };
  if (hits) { for (const [t, F] of hits) impact(t, F); for (let i = 0; i < N; i++) o[i] = Math.tanh(o[i] * .9); return o; }
  impact(.25, .42); impact(H, 1); impact(H + .11, .6); impact(H + .62, .4); impact(H + 1.25, .24);
  for (let i = 0; i < 620; i++) { const dt = .03 + -Math.log(1 - r()) * .30, f = 2600 + 6200 * r(); if (H + dt < sec - .1) ring((H + dt) * SR, [[f, 1], [f * 1.51, .6], [f * 2.13, .35]].filter(q => q[0] < 16000), .003 + .014 * r(), .089 * Math.pow(r(), 1.6) * (1 + 1.5 * Math.exp(-dt * 7))); }   // glass
  const sc = new Biquad('bp', 900, .7), sc2 = new Biquad('bp', 3100, 1.4), j = new Slow(r, 24), k2 = new Slow(r, 5); for (let i = (H + .1) * SR | 0; i < N; i++) { const t = i / SR - H - .1, e = Math.min(1, t * 8) * Math.exp(-t * 1.75) * Math.max(0, 1 - t / 4.2), w = r() * 2 - 1; if (!(i & 63)) { sc.set(1000 + 500 * k2.run(), .8); sc2.set(2700 + 900 * k2.y, 2); } o[i] += (sc.run(w) + .36 * sc2.run(w)) * e * Math.max(0, .8 + .9 * j.run()) * .7; }
  for (let i = 0; i < 34; i++) { const t = H + .7 + 3.6 * Math.pow(r(), 1.25), m = Math.exp(-(t - H - .7) * .5), f = 700 + 2600 * r(); if (t < sec - .5) { ring(t * SR, panel(f).slice(0, 4), .012 + .03 * r(), .11 * m * (.3 + r())); burst(t * SR, f * 1.3, .8, .01, .5 * m * (.3 + r())); } }   // bits landing
  const pre = Float32Array.from(o); for (const [ms, g] of [[31, .22], [53, .17], [87, .12], [141, .08], [205, .05]]) { const d = ms * 48; let l = 0; for (let i = d; i < N; i++) { l += .2 * (pre[i - d] - l); o[i] += l * g * 1.5; } }
  for (let i = 0; i < N; i++) o[i] = Math.tanh(o[i] * .9); return o;
}

const readF32 = f => { const b = fs.readFileSync(f); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
export function crashSound(folder) {
  const real = filt(readF32(path.join(folder, 'crash19.f32')).slice(17.75 * SR, 25.45 * SR), ['hp', 85, .8], ['hp', 85, .7]);
  for (let i = 0; i < real.length; i++) { const t = i / SR; real[i] *= t < .25 ? t / .25 : t > 6.9 ? (7.7 - t) / .8 : 1; }
  const unit = x => { const g = 1 / rms(x); return x.map(v => v * g); }, made = unit(crashModel()), off = Math.round((2.65 - 1.05) * SR); let x = unit(real);
  // Keep the first crunch and the loose debris. Duck the long, unrelated
  // tyre squeal in the middle of the tape. Let the crushed metal and glass
  // ring through instead, with a short tail as the car comes to rest.
  for (let i = 0; i < x.length; i++) {
    const t = i / SR - HIT;
    const tape = .06 + .85 * Math.max(0, Math.min(1, (.35 - t) / .16, (t + .04) / .04))
      + .58 * Math.max(0, Math.min(1, (t - 1.9) / .32)) * Math.exp(-Math.max(0, t - 2.35));
    x[i] = x[i] * tape + (i >= off ? (made[i - off] || 0) * 1.35 : 0);
  }
  x = filt(x, ['hp', 28, .7], ['lp', 9500, .7]);
  for (let k = 0; k < 6; k++) { const g = 10 ** ((-20 - lufs(x)) / 20); x = limit(x.map(v => v * g), .66); }
  return x;
}
export const KNOCKS = 4, KNOCK = .6, HIT = 2.645;           // seconds: length of one knock; the impact in the whole clip
if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const whole = crashSound(process.argv[2]), cut = whole.slice(Math.round(HIT * SR)), knocks = [];
  for (let k = 0; k < KNOCKS; k++) {
    let x = crashModel(KNOCK, 60 + k, [[.005, .26 + .05 * k]]); let peak = 0; for (const v of x) peak = Math.max(peak, Math.abs(v));
    knocks.push(x.map((v, i) => v / peak * .6 * Math.min(1, (x.length - i) / 4800)));
  }
  for (let i = 0; i < 96; i++) cut[i] *= i / 96;
  const all = Float32Array.from([...cut, ...new Float32Array(SR * .1), ...knocks.flatMap(x => [...x])]);
  const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../game/assets/audio/crash.webm');
  execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'f32le', '-ar', '48000', '-ac', '1', '-i', '-', '-map_metadata', '-1', '-fflags', '+bitexact', '-c:a', 'libopus', '-b:a', '112k', '-application', 'audio', out], { input: Buffer.from(all.buffer) });
  console.log(`crash ${(cut.length / SR).toFixed(3)} s, knocks from ${((cut.length + SR * .1) / SR).toFixed(3)} s, ${fs.statSync(out).size} bytes`);
}
