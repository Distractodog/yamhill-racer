// Thunder: one rolling noise recording made in code, played lower, softer and longer the farther away the strike was.
const RATE = 8000, SECONDS = 5;
const buffers = new WeakMap();
export function thunderSamples(random = Math.random) {
  const out = new Float32Array(RATE * SECONDS), rolls = Array.from({ length: 7 }, (_, i) => [i ? .15 + random() * 2.6 : 0, i ? .3 + random() * .5 : 1, .25 + random() * .5]);
  let low = 0, peak = 0;
  for (let i = 0; i < out.length; i++) {
    const t = i / RATE; low += (random() * 2 - 1 - low) * .16;
    let level = 0; for (const [start, size, length] of rolls) if (t > start) level += size * Math.min(1, (t - start) / .03) * Math.exp(-(t - start) / length);
    out[i] = low * level * Math.min(1, (SECONDS - t) / 1.5); peak = Math.max(peak, Math.abs(out[i]));
  }
  for (let i = 0; i < out.length; i++) out[i] /= peak;
  return out;
}
export function prepareThunder(ctx) {
  let buffer = buffers.get(ctx);
  if (!buffer) { buffer = ctx.createBuffer(1, RATE * SECONDS, RATE); buffer.getChannelData(0).set(thunderSamples()); buffers.set(ctx, buffer); }
  return buffer;
}
// out: the Effects bus; distance in metres
export function playThunder(ctx, out, distance) {
  const far = Math.min(1, distance / 4200), source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
  source.buffer = prepareThunder(ctx); source.playbackRate.value = 1.1 - .45 * far;
  filter.type = 'lowpass'; filter.frequency.value = 2600 * (1 - far) ** 2 + 220; gain.gain.value = .5 - .3 * far;
  source.connect(filter).connect(gain).connect(out); source.start();
  source.onended = () => { source.disconnect(); filter.disconnect(); gain.disconnect(); };
}
