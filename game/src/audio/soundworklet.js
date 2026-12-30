// The sounds made sample by sample on the audio thread (an AudioWorklet module: a late frame never makes them stutter).
// GrainEngine plays a real engine at any revs out of a bank (audio/banks.js loads it; tools/make_engine_banks.py cuts it):
// recorded stretches whose pitch is known all along. It reads a stretch forwards at the speed that gives the wanted revs;
// when that no longer fits (revs, throttle, end of the stretch, or simply after a while) it picks another fitting one,
// partly at random, lines it up with the old one and crossfades. Squeal and Gravel are computer-made: rubber sticking and
// slipping, and single stones knocking. tools/engine_sound_test.mjs runs the same classes in Node.
import { Motor } from './motors.js';

const BANK_RATE = 48000, TAU = 2 * Math.PI;

// small fast random generator, 0..1
export function noise(seed = 1) { let a = seed | 0 || 1; return () => { a ^= a << 13; a ^= a >>> 17; a ^= a << 5; return (a >>> 0) / 4294967296; }; }
const gauss = r => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(TAU * r());

// ---------------------------------------------------------------- engines
// meta: the bank's json; pcm: its samples at 48 kHz. Lists every place a grain may start, with log pitch and pitch slope.
export function prepareBank(meta, pcm, margin = meta.hop < 1000 ? 8 : 13) {
  const at = [], seg = [], lf = [], slope = [], step = meta.hop < 1000 ? 3 : 1, H = meta.hop / BANK_RATE;
  const segs = meta.segs.map(s => ({ ...s, f: Float32Array.from(s.f) }));
  segs.forEach((s, k) => {
    for (let i = 2; i < s.f.length - margin - 1; i += step) {
      const j = Math.min(s.f.length - 1, i + Math.max(1, Math.round(.08 / H)));
      at.push(i); seg.push(k); lf.push(Math.log(s.f[i])); slope.push(Math.log(s.f[j] / s.f[i]) / ((j - i) * H));
    }
  });
  return { hop: meta.hop, f0: meta.f0, f1: meta.f1, segs, pcm, at: Uint16Array.from(at), seg: Uint8Array.from(seg), lf: Float32Array.from(lf), slope: Float32Array.from(slope) };
}

// Both are made once per bank, by the first voice that needs them, from a part of the samples: under a millisecond, so
// nothing already playing skips. low: a coarse copy (1.5 kHz) to line up slow beats with, such as a rotor's.
function coarse({ pcm }) { const low = new Float32Array(pcm.length / 32 | 0); for (let i = 0; i < low.length; i++) { let y = 0; for (let k = 2; k < 32; k += 4) y += pcm[i * 32 + k]; low[i] = y / 8; } return low; }
// tone: how bright each spot is (dB above 1 kHz against all, over .3 s): a stretch recorded near and one far off differ
function brightness({ pcm, segs, at, seg, hop }) {
  const S = 8 * hop, T = pcm.length / S | 0, hi = new Float64Array(T), all = new Float64Array(T);
  for (let h = 0; h < T; h++) { let a = 1e-9, b = 1e-9, lp = 0; for (let i = h * S, e = i + 512; i < e; i++) { const x = pcm[i]; lp += .1229 * (x - lp); if (e - i < 480) { a += (x - lp) * (x - lp); b += x * x; } } hi[h] = a; all[h] = b; }
  return Float32Array.from(at, (i, c) => { const s = segs[seg[c]], h = Math.round((s.start + i * hop) / S), p = Math.ceil(s.start / S), q = Math.floor((s.start + s.len) / S) - 1; let a = 1e-9, b = 1e-9; for (let k = Math.max(p, h - 2); k <= Math.min(q, h + 2) && k < T; k++) { a += hi[k]; b += all[k]; } return 10 * Math.log10(a / b); });
}

const close = (v, x, far) => !!v && Math.abs(v.start + v.p - x) < far;

export class GrainEngine {
  // smooth: a roar without engine beats (jets): long grains, slow crossfades, no lining up. beat: Hz of a slow beat in such a sound (rotor blades) that has to stay even.
  // tone: cost per dB of a change in brightness from one grain to the next. apart: never two copies within .15 s of each other (they would ring), nor of this.pal's, the voice playing along
  constructor(bank, rate, { seed = 5, maxRatio = 1.12, smooth = false, slopeWeight = .02, beat = 0, tone = 0, apart = false } = {}) {
    if (tone) bank.tone ||= brightness(bank);
    this.beat = beat; this.tw = tone; this.apart = apart; this.pal = null; this.tone = NaN;
    this.b = bank; this.dt = BANK_RATE / rate; this.rate = rate; this.r = noise(seed); this.max = Math.log(maxRatio); this.smooth = smooth; this.sw = slopeWeight;
    this.cur = null; this.old = null; this.fade = 0; this.F = 1; this.corr = 0; this.joins = 0;
    this.used = new Int32Array(14).fill(-1e6); this.usedSeg = new Int16Array(14).fill(-1); this.u = 0;
    this.top = new Int32Array(6); this.cost = new Float64Array(6); this.line = new Float32Array(138);
  }
  pitch(v) { const f = v.f, x = v.p / this.b.hop, i = Math.max(0, Math.min(f.length - 2, x | 0)); return f[i] + (f[i + 1] - f[i]) * Math.min(1, x - i); }
  read(v) {                                              // 4-point cubic
    const x = this.b.pcm, q = v.start + v.p, i = q | 0, f = q - i, a = x[i - 1] || 0, b = x[i] || 0, c = x[i + 1] || 0, d = x[i + 2] || 0;
    return b + .5 * f * (c - a + f * (2 * a - 5 * b + 4 * c - d + f * (3 * (b - c) + d - a)));
  }
  pick(fc, load, slope) {
    const { at, seg, lf, slope: sl, segs, hop, tone } = this.b, tw = this.cur && this.cur.want === load ? this.tw : 0, was = this.tone, far = .15 * BANK_RATE, want = Math.log(fc), top = this.top, cost = this.cost, near = .22 * BANK_RATE / hop, r = this.r;
    cost.fill(1e9); top.fill(0);
    for (let c = 0; c < at.length; c++) {
      const miss = Math.abs(want - lf[c]); let q = miss * (miss > this.max ? 4 : 1) + Math.abs(segs[seg[c]].load - load) * .55 + Math.min(3 * this.sw, Math.abs(sl[c] - slope) * this.sw) + .035 * r();
      if (tw) q += Math.min(.15, tw * Math.abs(tone[c] - was));
      if (q >= cost[5]) continue;
      if (this.apart) { const x = segs[seg[c]].start + at[c] * hop; if (close(this.cur, x, far) || this.pal && (close(this.pal.cur, x, far) || this.pal.fade > 0 && close(this.pal.old, x, far))) q += .5; }
      for (let k = 0; k < 14; k++) if (this.usedSeg[k] === seg[c] && Math.abs(this.used[k] - at[c]) < near) q += .07;
      let k = 5; if (q >= cost[5]) continue;
      while (k > 0 && cost[k - 1] > q) { cost[k] = cost[k - 1]; top[k] = top[k - 1]; k--; }
      cost[k] = q; top[k] = c;
    }
    return top[Math.min(at.length, 6) * r() ** 2 | 0];
  }
  // slide the new grain by up to one engine cycle to where it matches the old one best
  align(v, n, fc) {
    const x = this.b.pcm, A = this.line, M = A.length, rv = fc / this.pitch(v) * 8, rn = fc / this.pitch(n) * 8, end = v.start + v.len - 3;
    let xx = 1e-12; for (let k = 0; k < M; k++) { const a = A[k] = x[Math.min(end, v.start + v.p + k * rv) | 0]; xx += a * a; }
    const score = o => { let xy = 0, yy = 1e-12; const s = n.start + n.p + o; for (let k = 0; k < M; k++) { const y = x[(s + k * rn) | 0] || 0; xy += A[k] * y; yy += y * y; } return xy / Math.sqrt(xx * yy); };
    const span = Math.min(BANK_RATE / this.pitch(n), 1900); let best = -2, bo = 0;
    for (let o = 0; o < span; o += 6) { const c = score(o); if (c > best) { best = c; bo = o; } }
    for (let o = Math.max(0, bo - 5), e = bo + 5; o <= e; o++) { const c = score(o); if (c > best) { best = c; bo = o; } }
    n.p += bo; return Math.max(0, best);
  }
  // the same over one beat, on the coarse copy: both grains run at nearly the recorded speed
  alignBeat(v, n) {
    const x = this.b.low, a = (v.start + v.p) / 32 | 0, b = (n.start + n.p) / 32 | 0, M = 280, span = Math.min(1500 / this.beat | 0, (n.len - n.p) / 32 - M | 0); let best = -2, bo = 0;
    if (a + M > (v.start + v.len) / 32) return 0;
    for (let o = 0; o < span; o++) { let xy = 0, xx = 1e-12, yy = 1e-12; for (let k = 0; k < M; k++) { const p = x[a + k], q = x[b + o + k]; xy += p * q; xx += p * p; yy += q * q; } const c = xy / Math.sqrt(xx * yy); if (c > best) { best = c; bo = o; } }
    n.p += bo * 32; return Math.max(0, best) * .5;
  }
  next(fc, load, slope) {
    const c = this.pick(fc, load, slope), b = this.b, s = b.segs[b.seg[c]], i = b.at[c], S = this.smooth, v = this.cur, r = this.r;
    const n = { f: s.f, start: s.start, len: s.len, load: s.load, p: i * b.hop, age: 0, want: load, life: (S ? 1.2 + 1.8 * r() : .28 + .5 * r()) * this.rate, slack: Math.max(1, Math.abs(Math.log(fc / s.f[i])) / this.max * 1.35) };
    if (v) { this.corr = this.beat ? this.alignBeat(v, n) : S ? 0 : this.align(v, n, fc); this.old = v; this.fade = this.F = Math.round((S ? .3 + .2 * r() : .028 + .02 * r()) * this.rate); this.joins++; }
    this.used[this.u] = i; this.usedSeg[this.u] = b.seg[c]; this.u = (this.u + 1) % 14; this.cur = n; if (b.tone) this.tone = b.tone[c];
  }
  // one sample at engine pitch fc (the bank's own unit), load 1 throttle / .3 idle / 0 shut, slope: change of log pitch per second
  step(fc, load, slope) {
    let v = this.cur;
    if (!(this.fade > 0)) {
      const end = this.smooth ? .55 * BANK_RATE : 2600;
      if (!v || v.p > v.len - end || v.age > v.life || v.age > .09 * this.rate && (Math.abs(Math.log(fc / this.pitch(v))) > this.max * v.slack || Math.abs(v.load - load) > .45 && Math.abs(v.want - load) > .3)) { this.next(fc, load, slope); v = this.cur; }
    }
    // A rapid launch can cross a gap in the samples during a single
    // crossfade. Keep the texture near its native rate through that gap.
    let y = this.read(v); v.p = Math.min(v.len - 4, v.p + this.dt * Math.max(.72, Math.min(1.4, fc / this.pitch(v)))); v.age++;
    if (this.fade > 0) {
      const o = this.old, w = .5 - .5 * Math.cos(Math.PI * this.fade / this.F), z = this.read(o); o.p = Math.min(o.len - 4, o.p + this.dt * Math.max(.72, Math.min(1.4, fc / this.pitch(o))));
      y = (y * (1 - w) + z * w) / Math.sqrt(1 - 2 * w * (1 - w) * (1 - this.corr)); this.fade--;
    }
    return y;
  }
}

// One vehicle's engine: revs 0 (idle) .. 1 (redline) and a bit over, throttle 0..1, cut 1 or the level during a gear change.
// voice (audio/banks.js): level = dB at idle, running, added by revs, taken off with the throttle shut.
export class EngineSound {
  constructor(bank, rate, voice, seed) {
    this.b = bank; this.v = voice; this.rate = rate; this.n = 0; this.gain = 0; this.dip = 1; this.load = .3; this.lag = Math.log(bank.f0); this.burn = 0;
    this.sway = new Slow(noise(seed + 3), 1.5, rate / 128);       // no engine holds its revs to the last turn: +-0.4 %, so nothing repeats exactly
    if (voice.jet) {
      if (voice.beat) bank.low ||= coarse(bank);
      const part = load => { const keep = Array.from(bank.at.keys()).filter(c => bank.segs[bank.seg[c]].load === load), take = a => a.constructor.from(keep, c => a[c]); return { ...bank, at: take(bank.at), seg: take(bank.seg), lf: take(bank.lf), slope: take(bank.slope) }; };
      const dry = part(0), wet = part(1), beat = voice.beat, make = (b, seed, o) => new GrainEngine(b, rate, { seed, smooth: true, beat, apart: !!voice.double, ...o });
      this.dry = make(dry, seed, { maxRatio: 1.05, slopeWeight: .05 }); this.wet = make(wet, seed + 9);
      // few seconds of roar: two different ones at once, so no piece is ever heard alone again
      if (voice.double) this.wet2 = make(wet, seed + 23); if (voice.double > 1) this.dry2 = make(dry, seed + 31, { maxRatio: 1.05, slopeWeight: .05 });
      for (const [a, b] of [[this.wet, this.wet2], [this.dry, this.dry2]]) if (b) { a.pal = b; b.pal = a; }
    } else this.dry = new GrainEngine(bank, rate, { seed, ...voice.grains });
    this.motor = voice.motor && new Motor(voice.motor, rate, noise(seed + 91));
    this.tone = this.open = 0;
    // Let the exhaust ring through a short ignition cut. Jumping to a
    // coasting take and back twice in 60 ms gives every upshift a rattle.
    this.shiftHold = 0;
    this.g1 = 1 - Math.exp(-1 / (rate * (voice.jet ? .052 : .0174))); this.g2 = 1 - Math.exp(-1 / (rate * .009)); this.g3 = 1 - Math.exp(-1 / (rate * .2)); this.lagK = 1 - Math.exp(-1 / (rate * .06));
  }
  render(out, revs, th, cut, burner, on) {
    const { b, v } = this, N = out.length, n0 = this.n, dn = (revs - n0) / N, L = v.level;
    // light throttle: the recorded cruise where there is one. A little stickiness keeps a half-held trigger from flapping
    const edge = this.load === 1 ? .45 : .5, light = this.load === (v.shut ?? 0) ? .22 : .18;
    this.load = revs < .012 && !(th > .5) ? .3 : th > edge ? 1 : th > light ? v.cruise ?? .3 : v.shut ?? 0;
    if (cut < .97) this.shiftHold = .09 * this.rate;
    if (this.shiftHold > 0) {
      this.shiftHold -= N;
      this.load = 1;
    }
    const idle = Math.max(0, 1 - revs * 8) * (1 - th);
    const running = L[1] + L[2] * revs - L[3] * (1 - Math.min(1, th * 1.3));
    const db = v.jet ? L[1] + L[2] * revs + L[3] * burner : running + idle * (L[0] - running);
    const goal = on * 10 ** (db / 20) * (v.gain ?? 1), burn = burner * Math.PI / 2;
    const bandwidth = (v.hz || 6000) * (v.jet ? .8 + .2 * revs : .28 + .47 * th + .25 * revs);
    const open = 1 - Math.exp(-TAU * bandwidth / this.rate);
    const w0 = this.sw || 1, w1 = this.sw = 1 + (.001 + .003 * idle) * Math.max(-1.5, Math.min(1.5, this.sway.run()));
    const release = goal < this.gain && !v.jet && v.motor !== 'prop' ? this.g1 * .42 : this.g1;
    for (let i = 0; i < N; i++) {
      const n = n0 + dn * i, f = (b.f0 + (b.f1 - b.f0) * n * (v.range ?? 1)) * (w0 + (w1 - w0) * i / N), l = Math.log(f); this.lag += (l - this.lag) * this.lagK;
      const slope = (l - this.lag) / .06; this.gain += (goal - this.gain) * release; this.dip += (cut - this.dip) * this.g2;
      let y;
      if (v.jet) {
        this.burn += (burn - this.burn) * this.g3; y = 0;
        if (this.burn < 1.5688) y = (this.dry2 ? (this.dry.step(f, 0, slope) + this.dry2.step(f, 0, slope)) * Math.SQRT1_2 : this.dry.step(f, 0, slope)) * Math.cos(this.burn);
        if (this.burn > .002) y += (this.wet2 ? (this.wet.step(b.f1, 1, 0) + this.wet2.step(b.f1, 1, 0)) * Math.SQRT1_2 : this.wet.step(b.f1, 1, 0)) * Math.sin(this.burn);
      } else y = this.dry.step(f, this.load, slope);
      if (this.motor) {
        this.open += (open - this.open) * this.g1;
        this.tone += this.open * (y - this.tone);
        y = this.tone * (v.mix ?? 1) + this.motor.step(n, th, burner, cut);
      }
      out[i] = y * this.gain * this.dip;
    }
    this.n = revs;
  }
}

// ---------------------------------------------------------------- computer-made tyres
class Filter {                                           // band-pass or low-pass biquad; set() may move it while it runs
  constructor(low, f, q, rate) { this.low = low; this.rate = rate; this.x1 = this.x2 = this.y1 = this.y2 = 0; this.set(f, q); }
  set(f, q) { const w = TAU * Math.min(f, this.rate * .49) / this.rate, c = Math.cos(w), al = Math.sin(w) / (2 * q), a0 = 1 + al; this.b0 = (this.low ? (1 - c) / 2 : al) / a0; this.b1 = (this.low ? 1 - c : 0) / a0; this.b2 = (this.low ? (1 - c) / 2 : -al) / a0; this.a1 = -2 * c / a0; this.a2 = (1 - al) / a0; }
  run(x) { const y = this.b0 * x + this.b1 * this.x1 + this.b2 * this.x2 - this.a1 * this.y1 - this.a2 * this.y2; this.x2 = this.x1; this.x1 = x; this.y2 = this.y1; this.y1 = y; return y; }
}
class Slow { constructor(r, hz, rate) { this.r = r; this.a = TAU * hz / rate; this.x = this.y = 0; this.g = 1.6 / Math.sqrt(this.a); } run() { this.x += this.a * (this.r() * 2 - 1 - this.x); this.y += this.a * 2 * (this.x - this.y); return this.y * this.g; } }   // slow random wander, about -1..1
class Pink { constructor(r) { this.r = r; this.a = this.b = this.c = 0; } run() { const w = this.r() * 2 - 1; this.a = .99765 * this.a + w * .099046; this.b = .963 * this.b + w * .2965164; this.c = .57 * this.c + w * 1.0526913; return (this.a + this.b + this.c + w * .1848) * .28; } }

// Three tyres and a bit, each sticking and letting go at its own wandering pitch, over the scrub of the tread. slide 0..1
export class Squeal {
  constructor(rate, seed = 9) {
    const r = this.r = noise(seed); this.rate = rate; this.s = 0; this.i = 0; this.last = 0; this.pink = new Pink(r); this.gate = new Slow(r, 5, rate);
    this.scrub = new Filter(false, 700, .5, rate); this.scrub2 = new Filter(false, 2400, .6, rate);
    this.tyres = [[690, .08, 1], [820, .34, .64], [570, .45, .54], [1010, .68, .38]].map(([f, on, g]) => ({ f, on, g, p: r(), slip: 1, wa: new Slow(r, 2.4, rate), wb: new Slow(r, 19, rate), wc: new Slow(r, 60, rate), am: new Slow(r, 6, rate),
      r: [[1, 5], [2, 5], [3, 4], [1.5, 4]].map(([k, q]) => new Filter(false, f * k, q, rate)) }));
    this.k = 1 - Math.exp(-1 / (rate * .025));
  }
  add(out, slide, level) {
    if (!(slide > 0) && this.s < .001) { this.s = 0; return; }
    const r = this.r;
    for (let i = 0; i < out.length; i++) {
      const s = this.s += (slide - this.s) * this.k, n = this.pink.run(), w = r() * 2 - 1, move = !(this.i++ & 63);
      let y = this.scrub.run(n) * s * (2.48 + .68 * this.gate.run()) + this.scrub2.run(w) * s * s * .2;
      for (const t of this.tyres) {
        const e = s - t.on; if (e <= 0) continue;
        const f = t.f * (.82 + .35 * s + .06 * t.wa.run() + .02 * t.wb.run() + .022 * t.wc.run()); t.p += f / this.rate; if (t.p >= 1) { t.p -= 1; t.slip = 1 + .28 * gauss(r); }
        const src = ((t.p < .72 ? t.p / .72 : (1 - t.p) / .28) * 2 - 1) * t.slip + w * 1.36, [a, b, c, d] = t.r;      // stick, then let go
        if (move) { a.set(f, 5); b.set(f * 2, 5); c.set(f * 3, 4); d.set(f * 1.5, 4); t.lvl = (e / (1 - t.on)) ** .8 * t.g * 1.24; }
        y += (a.run(src) + .62 * b.run(src) + .38 * c.run(src) + .25 * d.run(w)) * Math.max(0, Math.min(1.2, .75 + .55 * t.am.run())) * (t.lvl || 0);
      }
      out[i] += Math.tanh(y * 1.1) * level;
    }
  }
}

// Every stone is its own small knock; number, size and force follow the speed (0..1) and the sliding (skid 0..1)
export class Gravel {
  constructor(rate, seed = 21) {
    const r = this.r = noise(seed); this.rate = rate; this.v = this.sk = this.on = 0; this.next = 0; this.ring = new Float32Array(8192); this.i = 0;
    this.pink = new Pink(r); this.lo = new Filter(true, 260, .7, rate); this.sc = new Filter(false, 680, .63, rate); this.am = new Slow(r, 14, rate); this.am2 = new Slow(r, 30, rate);
    this.k = 1 - Math.exp(-1 / (rate * .05));
  }
  hit(f, d, a, n) {                                      // rings into the next few hundredths of a second
    d *= this.rate / 48000; const r = this.r, R = this.ring, L = Math.min(8000, d * 7 | 0), w = TAU * f / this.rate, c = 2 * Math.cos(w), fall = Math.exp(-1 / d), p = r() * TAU;
    let s1 = Math.sin(p - w), s2 = Math.sin(p - 2 * w), e = a, lp = 0;
    for (let k = 0; k < L; k++) { const s = c * s1 - s2; s2 = s1; s1 = s; lp += .6 * (r() * 2 - 1 - lp); R[(this.i + k) & 8191] += (k < 5 ? k / 5 : 1) * e * (s * (1 - n) + lp * n * 1.6); e *= fall; }
  }
  add(out, speed, skid, level) {
    if (!(level > 0) && this.on < .001) { this.on = 0; return; }
    const r = this.r;
    for (let i = 0; i < out.length; i++) {
      const on = this.on += (level - this.on) * this.k, v = this.v += (speed - this.v) * this.k, sk = this.sk += (skid - this.sk) * this.k;
      if (--this.next <= 0) {
        const size = Math.min(5, (1 - r()) ** -.42), a = .017 * size ** 1.5 * (.35 + .9 * v + .4 * sk) * (.4 + r());
        this.hit((1800 + 1950 * r()) / size ** 1.25 * (1 + .15 * v), (14 + 34 * r()) * size, a, .55 + .3 * r());
        if (r() < .010 + .012 * v) this.hit(500 + 800 * r(), 150 + 170 * r(), .04 + .14 * r() * v, .4);      // stones thrown up into the wheel arch
        this.next = Math.max(1, -Math.log(1 - r()) / (49 + 610 * v + 430 * sk) * this.rate);
      }
      const j = this.i & 8191, n = this.pink.run(), y = this.ring[j] + this.lo.run(n) * (.1 + 1.1 * v + .69 * sk) * (1 + .5 * this.am.run()) + this.sc.run(n) * (.1 + .62 * v + .65 * sk) * Math.max(.1, 1 + .7 * this.am2.run());
      this.ring[j] = 0; this.i++; out[i] += y * on;
    }
  }
}

// ---------------------------------------------------------------- the audio thread's side
if (globalThis.registerProcessor) {
  const banks = new Map(), k = (name, defaultValue = 0) => ({ name, defaultValue, automationRate: 'k-rate' });       // banks: once per context, shared by every voice
  class Voice extends AudioWorkletProcessor { constructor(o) { super(); this.o = o.processorOptions || {}; this.port.onmessage = ({ data }) => { if (data.stop) this.done = true; if (data.bank) banks.set(data.bank, prepareBank(data.meta, data.pcm)); }; } }
  registerProcessor('yr-engine', class extends Voice {
    static get parameterDescriptors() { return [k('revs'), k('throttle'), k('cut', 1), k('burner'), k('on', 1)]; }
    process(_, [[out]], p) {
      if (this.done) return false;
      if (!this.e) { const b = banks.get(this.o.bank); if (!b) return true; this.e = new EngineSound(b, sampleRate, this.o.voice, this.o.seed); this.e.n = p.revs[0]; }
      this.e.render(out, p.revs[0], p.throttle[0], p.cut[0], p.burner[0], p.on[0]); return true;
    }
  });
  registerProcessor('yr-tyres', class extends Voice {
    static get parameterDescriptors() { return [k('slide'), k('speed'), k('skid'), k('loose')]; }
    process(_, [[out]], p) {
      if (this.done) return false;
      this.s ||= new Squeal(sampleRate, this.o.seed); this.g ||= new Gravel(sampleRate, this.o.seed + 7);
      this.s.add(out, p.slide[0], this.o.squeal); this.g.add(out, p.speed[0], p.skid[0], p.loose[0] * this.o.gravel); return true;
    }
  });
}
