// lightning.js already schedules the arrival at 343 m/s. The first, sharp
// report dies away faster with distance than the low reflections behind it.
const RATE = 12000, SECONDS = 6;
const buffers = new WeakMap();
export function thunderSamples(random = Math.random) {
  const out = new Float32Array(RATE * SECONDS);
  let peak = 0;
  for (let j = 0; j < 15; j++) {
    const at = j ? .06 + 3.5 * random() ** 2 : 0;
    const width = j ? .44 + random() * .67 : .24, attack = j ? .04 + .17 * random() : .006;
    const power = j ? (.55 + .56 * random()) * Math.exp(-at * .31) : 1;
    const a = 1 - Math.exp(-2 * Math.PI * (j ? 54 + 70 * random() : 230) / RATE);
    let x = 0, y = 0, dc = 0;
    for (let i = Math.ceil(at * RATE); i < out.length; i++) {
      const t = i / RATE - at, n = random() * 2 - 1;
      x += a * (n - x); y += a * (x - y); dc += .014 * (y - dc);
      out[i] += (y - dc + (j ? 0 : n * .115 * Math.exp(-21 * t))) *
        power * Math.min(1, t / attack) * Math.exp(-t / width);
    }
  }
  for (let i = 0; i < out.length; i++) peak = Math.max(peak, Math.abs(out[i]));
  for (let i = 0; i < out.length; i++) out[i] *= Math.min(1, (out.length - i) / RATE) / (peak || 1);
  return out;
}
export function prepareThunder(ctx) {
  let buffer = buffers.get(ctx);
  if (!buffer) { buffer = ctx.createBuffer(1, RATE * SECONDS, RATE); buffer.getChannelData(0).set(thunderSamples()); buffers.set(ctx, buffer); }
  return buffer;
}
export function playThunder(ctx, out, distance) {
  const far = Math.min(1, distance / 4200), source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
  source.buffer = prepareThunder(ctx); source.playbackRate.value = 1.05 - .26 * far + .09 * Math.random();
  filter.type = 'lowpass'; filter.frequency.value = 3200 * (1 - far) ** 2 + 180; gain.gain.value = .43 - .29 * far;
  source.connect(filter).connect(gain).connect(out); source.start();
  source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
}
