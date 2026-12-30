// Real recordings that follow the revs: which engine uses which bank (assets/audio/banks/, cut by
// tools/make_engine_banks.py), and loading them on first use. audio/soundworklet.js plays them on the audio thread.
// A bank is fetched and decoded once per audio context and shared by every voice. To give another vehicle one: cut its
// bank, add a line here.
// level: dB at idle, running, added from idle to redline, taken off with the throttle shut (jet: -, idle, added by the
// spool, added by the afterburner). cruise: which recordings a half-open throttle takes (load, as in the bank);
// shut: the same for a shut one.
// mix: level of the recording alongside the pipe or jet wash. range: portion of the pitch track used.
// hz: open-throttle recording bandwidth.
// trim: output level, set so that all are equally loud at cruise (tools/sound_render.mjs cruise-<id>). grains: how far a stretch
// may be bent; tone: how much it holds on to a near or a far-off sound (soundworklet.js). For jets and the helicopter: double: a recording of few seconds plays as two different pieces at once (2: at
// low power too); beat: Hz of the rotor blades, kept even across joins; power: no afterburner, the second set is full power.
export const BANKED = {
  formula: { bank: 'formula', trim: 1.52, voice: { level: [-10, -6, 6, 4], mix: .59, hz: 4600, grains: { tone: .03, slopeWeight: .06 } } },
  race: { bank: 'race', trim: 1.64, voice: { level: [-10, -6, 6, 4], mix: .76, hz: 5600, cruise: 1, grains: { tone: .025 } } },
  ship: { bank: 'blackbird', trim: 1.26, power: true, voice: { jet: true, level: [0, -9, 6, 3], double: 2, hz: 600 } },
  sports: { bank: 'sports', trim: 1.81, voice: { range: .62, mix: .58, hz: 4200, level: [-11, -8, 8, 7], cruise: 1 } },
  sport: { bank: 'sport', trim: 1.54, voice: { mix: .64, hz: 4800, level: [-10, -6, 6, 5], cruise: 1, grains: { maxRatio: 1.16, slopeWeight: .12 } } },
  fighter: { bank: 'jet', trim: .99, voice: { mix: .59, hz: 1900, jet: true, level: [0, -10, 8, 4] } },
  stealth: { bank: 'stealth', trim: 1.16, power: true, voice: { mix: .72, hz: 2400, jet: true, level: [0, -11, 9, 4], double: 1 } },
  blackbird: { bank: 'blackbird', trim: 1.7, voice: { mix: .87, hz: 4600, jet: true, level: [0, -10, 7, 3], double: 2 } },
  airliner: { bank: 'airliner', trim: 1.48, voice: { mix: .65, hz: 2350, jet: true, level: [0, -13, 12, 0] } },
  heli: { bank: 'heli', trim: 1.32, voice: { mix: .67, hz: 1800, jet: true, level: [0, -9, 6, 3], beat: 26.3 } },
  prop: { bank: 'prop', trim: 1.45, voice: { mix: .77, hz: 3800, level: [-9, -8, 8, 5] } },
  stunt: { bank: 'stunt', trim: 1.38, voice: { mix: .68, hz: 2900, level: [-8, -5, 4, 3], grains: { tone: .025 } } },
  truck: { bank: 'truck', trim: 1.62, voice: { mix: .65, hz: 2500, level: [-9, -5, 5, 4], cruise: 1 } },
  tank: { bank: 'tank', trim: 1.55, voice: { mix: .76, hz: 2400, level: [-9, -5, 5, 1.5], cruise: 1, grains: { tone: .025 } } },
  dirt: { bank: 'dirt', trim: 1.56, voice: { mix: .65, hz: 3400, level: [-11, -7, 7, 5], grains: { tone: .03 } } },
  muscle: { bank: 'suv', trim: 1.75, voice: { mix: .64, hz: 4600, level: [-9, -7, 7, 5], cruise: 1, grains: { tone: .025 } } },
  classic: { bank: 'suv', trim: 1.86, voice: { range: .83, mix: .55, hz: 3400, level: [-9, -7, 7, 5], cruise: 1, grains: { tone: .025 } } },
  rally: { bank: 'rally', trim: 1.58, voice: { mix: .68, hz: 4100, level: [-10, -6, 5, 8], cruise: 1, grains: { tone: .025 } } },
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
