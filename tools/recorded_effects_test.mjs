import assert from 'node:assert/strict';
import fs from 'node:fs';
import { EFFECT_RECORDINGS, recordedEffect, effectSoundLog } from '../game/src/audio/recordings.js';
import { EffectsAudio } from '../game/src/audio/effects.js';

class Node {
  constructor() {
    const param = () => ({ value: 1, setTargetAtTime(v) { this.value = v; } });
    this.gain = param(); this.frequency = param(); this.Q = param(); this.playbackRate = param();
  }
  connect(n) { return n; }
  disconnect() { this.disconnected = true; }
  start() { this.started = true; }
  stop() { this.stopped = true; }
}
const context = () => ({
  currentTime: 0, sampleRate: 44100, sources: [], decodes: 0,
  createGain: () => new Node(), createBiquadFilter: () => new Node(),
  createBufferSource() { const n = new Node(); this.sources.push(n); return n; },
  createBuffer(c, n, rate) { const data = new Float32Array(n); return { duration: n / rate, getChannelData: () => data }; },
  async decodeAudioData() { this.decodes++; return { duration: 1.5, sampleRate: 44100 }; },
});
const soaked = { rain: 1 };
const car = { type: 'race', kind: 'car', vel: { length: () => 30 }, grounded: true, surface: 3, slip: .4 };
let fetches = 0;
globalThis.fetch = async () => { fetches++; return { ok: true, arrayBuffer: async () => new ArrayBuffer(44) }; };
const ctx = context(), a = new EffectsAudio(ctx, new Node()), b = new EffectsAudio(ctx, new Node(), { remote: true });
assert.equal(fetches, 0, 'nothing loads before use');
a.update(car, .016, soaked); b.update(car, .016);
await recordedEffect(ctx, 'rain').ready; await recordedEffect(ctx, 'crash').ready;
assert.equal(fetches, 2, 'rain and crash once each'); assert.equal(ctx.decodes, 2);
assert.equal(a.channels.rain.fallback.gain.value, 0, 'synthesis fades only after successful decode');
assert.equal(a.nodes.at(-1).gain.value, 1, 'recording fades in');
const shotIndex = ctx.sources.length;
assert(a.crash(.9) && b.crash(.9)); assert.equal(ctx.sources.length, shotIndex + 2);
assert.equal(ctx.sources.at(-1).buffer, ctx.sources.at(-2).buffer, 'voices share the decoded crash'); assert.equal(fetches, 2);
const second = context(); await recordedEffect(second, 'crash').ready;
assert.equal(second.decodes, 1, 'another context decodes separately');
a.stop(); b.stop();
assert(ctx.sources.every(s => s.stopped && s.disconnected), 'recorded and fallback sources disposed');

for (const failure of ['http', 'decode']) {
  const c = context(), v = new EffectsAudio(c, new Node());
  globalThis.fetch = async () => { fetches++; return { ok: failure !== 'http', status: 404, arrayBuffer: async () => new ArrayBuffer(4) }; };
  if (failure === 'decode') c.decodeAudioData = async () => { throw new Error('bad WAV'); };
  v.update(car, .016, soaked); const entry = recordedEffect(c, 'rain'); await entry.ready; await recordedEffect(c, 'crash').ready;
  assert.equal(entry.buffer, null); assert.equal(v.channels.rain.fallback.gain.value, 1);
  const count = fetches; for (let i = 0; i < 60; i++) v.update(car, .016, soaked);
  assert.equal(fetches, count, 'failed download is not retried every frame');
  const before = c.sources.length, hit = { ...car, hit: 0 }; v.update(hit, .016); c.currentTime = 1; hit.hit = 25; v.update(hit, .016);
  assert.deepEqual(c.sources.slice(before).map(s => s.buffer.duration), [.45, .45], 'a crash without the recording: made-in-code thud and metal');
  v.stop();
}
const late = context(); let finish;
globalThis.fetch = () => new Promise(resolve => { finish = resolve; });
const v = new EffectsAudio(late, new Node()); v.update(car, .016, soaked); v.stop();
const count = late.sources.length;
finish({ ok: true, arrayBuffer: async () => new ArrayBuffer(44) });
await recordedEffect(late, 'rain').ready;
assert.equal(late.sources.length, count, 'late download cannot resurrect stopped voice');
assert(effectSoundLog.some(l => l.fallback === 'procedural'));

// Rain follows local weather, remains silent/unloaded for remote voices, and
// uses the same smooth fallback replacement as the tyre loop.
globalThis.fetch = async () => { fetches++; return { ok: true, arrayBuffer: async () => new ArrayBuffer(44) }; };
const rainContext = context(), localRain = new EffectsAudio(rainContext, new Node());
const remoteRain = new EffectsAudio(rainContext, new Node(), { remote: true });
const quiet = { ...car, slip: 0, vel: { length: () => 0 } };
remoteRain.update(quiet, .016, { rain: 1 }); const beforeRain = fetches; assert.equal(recordedEffect(rainContext, 'crash').ready !== null, true); remoteRain.update(quiet, .016, { rain: 1 }); assert.equal(fetches, beforeRain, 'no rain for other players');
localRain.update(quiet, .016, { rain: 1 }); await recordedEffect(rainContext, 'rain').ready;
assert.equal(fetches, beforeRain + 1); assert.equal(localRain.channels.rain.fallback.gain.value, 0);
assert(localRain.channels.rain.gain.gain.value > 0);
localRain.update(quiet, .016, { rain: 0 }); assert.equal(localRain.channels.rain.gain.gain.value, 0);
localRain.stop(); remoteRain.stop(); assert(rainContext.sources.every(s => s.stopped && s.disconnected));
const badRainContext = context(), badRain = new EffectsAudio(badRainContext, new Node());
globalThis.fetch = async () => ({ ok: false, status: 404 });
badRain.update(quiet, .016, { rain: 1 }); await recordedEffect(badRainContext, 'rain').ready;
assert.equal(badRain.channels.rain.fallback.gain.value, 1); badRain.stop();

{ const webm = fs.readFileSync(new URL(`../game/assets/audio/${EFFECT_RECORDINGS.crash}`, import.meta.url)); assert(webm.length < 150000 && webm.readUInt32BE(0) === 0x1a45dfa3 && webm.includes('A_OPUS'), 'crash: small Opus in WebM'); }
for (const [name, file] of Object.entries(EFFECT_RECORDINGS)) {
  if (name === 'crash') continue;
  const wav = fs.readFileSync(new URL(`../game/assets/audio/${file}`, import.meta.url));
  assert(wav.length <= 150000); assert.equal(wav.toString('ascii', 0, 4), 'RIFF');
  assert.equal(wav.toString('ascii', 8, 12), 'WAVE');
  assert.equal(wav.readUInt16LE(22), 1); assert.equal(wav.readUInt32LE(24), 44100); assert.equal(wav.readUInt16LE(34), 16);
  const samples = Array.from({ length: (wav.length - 44) / 2 }, (_, i) => wav.readInt16LE(44 + i * 2));
  assert(samples.every(x => Math.abs(x) < 32700), 'no clipped samples');
  if (name === 'rain') {
    const steps = samples.slice(1).map((x, i) => Math.abs(x - samples[i])).sort((a, b) => a - b);
    assert(Math.abs(samples[0] - samples.at(-1)) <= steps[Math.floor(steps.length * .99)], 'wrap discontinuity below normal 99th percentile sample step');
  }
}
console.log('PASS: recording format/size/clipping/seam, lazy sharing, HTTP/decode fallback, crash shared and stand-in, local/remote rain, late-load and source disposal');
