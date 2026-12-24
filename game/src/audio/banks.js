// Real recordings that follow the revs: which engine uses which bank (assets/audio/banks/, cut by
// tools/make_engine_banks.py), and loading them on first use. audio/soundworklet.js plays them on the audio thread.
// A bank is fetched and decoded once per audio context and shared by every voice. To give another vehicle one: cut its
// bank, add a line here.
// level: dB at idle, running, added from idle to redline, taken off with the throttle shut (jet: -, idle, added by the
// spool, added by the afterburner). cruise: which recordings a half-open throttle takes (load, as in the bank);
// shut: the same for a shut one.
// trim: output level. pitch / shelf: a jet of another tone from the same recording.
export const BANKED = {
  race: { bank: 'race', trim: 1.7, voice: { level: [-11, -8, 8, 7] } },
  sports: { bank: 'sports', trim: 1.85, voice: { level: [-11, -8, 8, 7], cruise: 1 } },
  sport: { bank: 'sport', trim: 1.63, voice: { level: [-3, -3, 3, 5], cruise: .7, shut: .4, grains: { maxRatio: 1.16, slopeWeight: .12 } } },
  fighter: { bank: 'jet', trim: .48, voice: { jet: true, level: [0, -11, 9, 4] } },
  stealth: { bank: 'jet', trim: .66, voice: { jet: true, level: [0, -11, 9, 4], pitch: .92 }, shelf: [2800, -4] },
};
export const bankLog = [];                               // every bank fetched: { bank, bytes, seconds, ms } or { bank, error }
const contexts = new WeakMap();                          // ctx -> { module, banks: Map(name -> Promise), carrier }

export function soundModule(ctx) {
  let c = contexts.get(ctx); if (!c) contexts.set(ctx, c = { banks: new Map() });
  return c.module ||= ctx.audioWorklet ? ctx.audioWorklet.addModule(new URL('./soundworklet.js', import.meta.url)).then(() => c) : Promise.reject(new Error('no AudioWorklet'));
}

const get = async (file, kind) => {
  const r = await fetch(new URL(`../../assets/audio/${file}`, import.meta.url));
  if (r.ok === false) throw new Error(`HTTP ${r.status}`);
  return r[kind]();
};

// resolves once the audio thread can play this bank; rejects (always the same way, never refetched) if it can't
export function loadBank(ctx, name) {
  const module = soundModule(ctx), c = contexts.get(ctx);
  if (!c.banks.has(name)) c.banks.set(name, (async () => {
    const t0 = performance.now();
    try {
      await module;
      const [meta, data] = await Promise.all([get(`banks/${name}.json`, 'json'), get(`banks/${name}.webm`, 'arrayBuffer')]), bytes = data.byteLength;
      // decoded at the bank's own 48 kHz whatever the speakers run at: the pitch values count its samples
      const buffer = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(data);
      if (Math.abs(buffer.length - meta.samples) > 2400) throw new Error(`${buffer.length} samples, expected ${meta.samples}`);
      const pcm = buffer.getChannelData(0).slice();
      c.carrier ||= new AudioWorkletNode(ctx, 'yr-engine');       // silent, only hands the banks over
      c.carrier.port.postMessage({ bank: name, meta, pcm }, [pcm.buffer]);
      bankLog.push({ bank: name, bytes, seconds: buffer.duration, ms: Math.round(performance.now() - t0) });
    } catch (e) { bankLog.push({ bank: name, error: String(e?.message || e) }); throw e; }
  })());
  return c.banks.get(name);
}
