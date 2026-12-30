// Cached procedural buffers, bounded one-shot voices, through the existing Effects volume bus.
const caches = new WeakMap();
export function weaponBuffer(ctx, kind) {
  let cache = caches.get(ctx); if (!cache) caches.set(ctx, cache = new Map());
  const name = kind === 'shell' ? 'shell' : kind === 'cannon' ? 'cannon' : kind === 'explosion' ? 'explosion' : kind === 'lock' ? 'lock' : 'launch';
  if (cache.has(name)) return cache.get(name);
  const life = { lock: .16, cannon: .16, launch: .82, shell: 1.1, explosion: 1.65 }[name];
  const rate = ctx.sampleRate, buffer = ctx.createBuffer(1, Math.ceil(rate * life), rate), data = buffer.getChannelData(0);
  const shell = name === 'shell', blast = name === 'explosion';
  let seed = 31, low = 0, mid = 0, flutter = 0;
  const lowK = 1 - Math.exp(-890 / rate), midK = 1 - Math.exp(-7200 / rate);
  for (let i = 0; i < data.length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    const t = i / rate, noise = seed / 2147483648 - 1;
    mid += midK * (noise - mid); low += lowK * (mid - low); flutter += 62 / rate * (noise - flutter);
    let y;
    if (name === 'lock') {
      y = .41 * Math.sin(2 * Math.PI * 1070 * t) * Math.exp(-9 * t) * Math.min(1, t * 200);
    } else if (name === 'launch') {
      // Ignition, then the motor rushes away and loses its high end.
      y = .51 * mid * Math.exp(-32 * t) + (1 - Math.exp(-43 * t)) *
        (2.6 * low + mid * Math.exp(-3 * t)) * (1 + flutter * 6) * Math.exp(-4.7 * t);
    } else if (name === 'cannon') {
      y = (.41 * mid + .28 * Math.sin(760 * t + 1.8 * (1 - Math.exp(-110 * t)))) * Math.exp(-36 * t)
        + noise * .28 * Math.exp(-120 * t);
    } else {
      const body = Math.sin((shell ? 348 : 254) * t + 5 * (1 - Math.exp(-35 * t)));
      y = .62 * mid * Math.exp(-(shell ? 39 : 18) * t) + .47 * body * Math.exp(-15 * t)
        + 2.95 * low * (1 + 7 * flutter) * Math.exp(-(shell ? 6.5 : 3.6) * t);
    }
    data[i] = Math.tanh(y) * Math.min(1, t * 1150, (life - t) * 90);
  }
  if (blast || shell) {
    // Returns from the ground and nearby slopes, quieter and less bright.
    for (const delay of [.054, .13, .235]) {
      let echo = 0;
      for (let i = Math.round(delay * rate), j = 0; i < data.length; i++, j++) {
        echo += midK * (data[j] - echo);
        data[i] += echo * .32 * Math.exp(-delay * 5) * Math.min(1, (data.length - i) / (.04 * rate));
      }
    }
  }
  cache.set(name, buffer); return buffer;
}
export class WeaponAudio {
  constructor(ctx, out) { this.ctx = ctx; this.out = out; this.voices = new Set(); }
  shot(kind, level) {
    if (this.voices.size >= 24 || level < .003) return;
    const s = this.ctx.createBufferSource(), g = this.ctx.createGain();
    s.buffer = weaponBuffer(this.ctx, kind); g.gain.value = Math.min(1, level) * (kind === 'explosion' ? .85 : kind === 'shell' ? .7 : .35);
    if (kind !== 'lock' && s.playbackRate) s.playbackRate.value = .93 + Math.random() * .14;
    s.connect(g).connect(this.out); this.voices.add(s);
    s.onended = () => { this.voices.delete(s); s.disconnect(); g.disconnect(); }; s.start();
  }
  stop() { for (const s of this.voices) s.stop(); this.voices.clear(); }
}
