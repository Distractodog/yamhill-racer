// Engine sounds per vehicle type (game/src/audio/*.js, audio.js) on a fake AudioContext: gears / rpm per type, loop
// crossfade, the loop files themselves, lazy loading and buffers shared by every voice on a context, volume sliders,
// the real recordings that follow the revs (banks, what they are told, the grain engine and the computed tyres themselves),
// shift clunk / dip, lift-off crackle, turbo, jets (whine, afterburner), propellers, helicopter, per-frame cost.
// node tools/engine_sound_test.mjs        (no server, no browser; ~1 s)
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ENGINES, engineKey, gearTops, newEngineState, stepEngine, loopMix, soundRpm, soundLog, RECORDINGS, FIELD } from '../game/src/audio/engines.js';
import { ENGINE_LOOPS } from '../game/src/audio/engineloops.js';
import { FIELD_ENGINES } from '../game/src/audio/fieldengines.js';
import { BANKED, bankLog } from '../game/src/audio/banks.js';
import { prepareBank, GrainEngine, EngineSound, Squeal, Gravel } from '../game/src/audio/soundworklet.js';
import { SOUND_KEY, SOUND_DEFAULTS, sanitizeSound, loadSound, saveSound, sliderGain, mixerFor } from '../game/src/audio/mixer.js';
import { CarAudio } from '../game/src/audio.js';

let failed = 0;
async function check(name, fn) {
  try { const note = await fn(); console.log(`ok   ${name}${note ? ` — ${note}` : ''}`); }
  catch (e) { failed++; console.log(`FAIL ${name}\n     ${e.message}`); }
}
const GROUND = ['race', 'sports', 'hatch', 'rally', 'tank', 'suv', 'truck', 'dirt', 'sport'];
const TYPES = { car: ['race', 'sports', 'hatch', 'rally', 'tank', 'suv', 'truck'], bike: ['dirt', 'sport'], jet: ['fighter', 'stealth', 'blackbird', 'airliner', 'prop', 'stunt', 'heli'] };

// ---------------------------------------------------------------- fake Web Audio
function fakeAudio() {
  const stats = { sources: 0, stopped: 0, decodes: 0, list: [] };
  // one-shots started since index i, by length: pop 0.06 s, clunk 0.12 s, boom 0.7 s
  stats.shots = (i, seconds) => stats.list.slice(i).filter(s => s.buffer && Math.abs(s.buffer.duration - seconds) < 1e-6).length;
  const param = v => ({ value: v, last: v, setTargetAtTime(x) { this.last = x; }, setValueAtTime(x) { this.last = x; }, cancelScheduledValues() {} });
  const node = extra => ({ outs: [], connect(n) { this.outs.push(n); return n; }, disconnect() { this.outs = []; }, ...extra });
  const source = extra => { stats.sources++; const s = node({ start() { this.started = true; }, stop() { stats.stopped++; this.stopped = true; }, ...extra }); stats.list.push(s); return s; };
  const ctx = { currentTime: 0, sampleRate: 8000, state: 'running', resume() {},
    destination: node({ name: 'destination' }),
    createGain: () => node({ gain: param(1) }), createStereoPanner: () => node({ pan: param(0) }),
    createBiquadFilter: () => node({ type: '', frequency: param(350), Q: param(1), gain: param(0) }),
    createWaveShaper: () => node({ curve: null }),
    createBuffer: (c, n, sr) => { const d = new Float32Array(n); return { duration: n / sr, sampleRate: sr, getChannelData: () => d }; },
    createBufferSource: () => source({ playbackRate: param(1), buffer: null, loop: false }),
    createOscillator: () => source({ frequency: param(440), type: 'sine' }),
    decodeAudioData: async b => { stats.decodes++; return { duration: 0.6, sampleRate: 44100, bytes: b.byteLength, id: stats.decodes }; } };
  return { ctx, stats };
}
const fetches = [];
globalThis.fetch = async url => { const s = String(url); fetches.push(s); return { ok: true, arrayBuffer: async () => new ArrayBuffer(16) }; };
const engineFetches = () => fetches.filter(u => !u.endsWith('/crash.webm'));      // (the crash comes with the first vehicle heard)
// a context that has the audio thread: the banked engines get a (fake) worklet node
const nodes = [];
function withWorklet(a) {
  a.ctx.modules = 0; a.ctx.audioWorklet = { addModule: async () => { a.ctx.modules++; } }; return a;
}
globalThis.AudioWorkletNode = class {
  constructor(ctx, name, o = {}) {
    const P = {}; Object.assign(this, { ctx, name, o: o.processorOptions, posted: [], outs: [], P, port: { postMessage: m => this.posted.push(m) } }); nodes.push(this);
    this.parameters = { get: k => P[k] ||= { value: 0, last: null, setTargetAtTime(v) { assert(Number.isFinite(v), k); this.last = v; } } };
  }
  connect(n) { this.outs.push(n); return n; } disconnect() { this.outs = []; this.off = true; }
};
const bankMeta = name => JSON.parse(fs.readFileSync(new URL(`../game/assets/audio/banks/${name}.json`, import.meta.url), 'utf8'));
globalThis.OfflineAudioContext = class { async decodeAudioData(b) { const n = b.samples; return { length: n, duration: n / 48000, getChannelData: () => new Float32Array(8) }; } };
const settle = () => new Promise(r => setTimeout(r, 0));
const vec = (kmh = 0) => ({ length: () => kmh / 3.6 });
const ground = (kind, type, extra = {}) => ({ kind, type, vel: vec(0), grounded: true, airTime: 0, slip: 0, surface: 3, hit: 0, landing: 0, t: {}, ...extra });
const air = (type, extra = {}) => ({ kind: 'jet', type, vel: vec(0), mode: 'ground', throttle: 0, grounded: true, hit: 0, landing: 0, mesh: { userData: type === 'heli' ? { mainRotor: {} } : {} }, typePhysics: null, ...extra });

// ---------------------------------------------------------------- vehicle types -> engines
await check('every vehicle type has its own engine', async () => {
  let real = null;
  try { real = (await import('../game/src/vehicletypes.js')).VEHICLE_TYPES; } catch { /* three.js not installed: the list above */ }
  const list = real ? Object.fromEntries(Object.entries(real).map(([k, v]) => [k, v.map(t => t.id)])) : TYPES;
  if (real) assert.deepEqual(list, TYPES, 'vehicletypes.js types = the engines this test expects');
  const keys = Object.entries(list).flatMap(([kind, ids]) => ids.map(type => engineKey(kind === 'jet' ? air(type) : { kind, type })));
  assert.equal(new Set(keys).size, keys.length, `distinct engines ${keys}`);
  for (const k of keys) assert(ENGINES[k], k);
  assert.equal(engineKey({ kind: 'car' }), 'race'); assert.equal(engineKey({ kind: 'bike', type: 'nope' }), 'dirt');
  assert.equal(engineKey(air(undefined)), 'fighter');
  assert.equal(engineKey({ kind: 'jet', mesh: { userData: { mainRotor: {} } } }), 'heli', 'rotor model = helicopter');
  assert.equal(engineKey({ kind: 'jet', typePhysics: { prop: 1.4 } }), 'stunt');
  return `${keys.length} types${real ? ' (checked against vehicletypes.js)' : ' (three.js missing: fixed list)'}`;
});

// ---------------------------------------------------------------- gears and rpm
function run(p, { from = 0, to, accel, throttle = 1, seconds, topKmh, dt = 1 / 60, grounded = true, slip = 0 }) {
  const st = newEngineState(); st.rpm = p.idle;
  const n = Math.round(seconds / dt), log = [];
  let kmh = from;
  for (let i = 0; i < n; i++) {
    if (accel) kmh = Math.min(to ?? Infinity, kmh + accel * 3.6 * dt);
    const rpmBefore = st.rpm, gear = st.gear;
    const ev = stepEngine(st, p, { kmh, throttle, grounded, slip, topKmh }, dt);
    log.push({ t: i * dt, kmh, rpm: st.rpm, gear: st.gear, ev, rpmBefore, gearBefore: gear });
  }
  return { st, log };
}
for (const key of GROUND) {
  await check(`${key}: full throttle shifts up through every gear near the redline, revs stay in range`, () => {
    const p = ENGINES[key], tops = gearTops(p, p.gearTop), top = tops.at(-1);
    // Slow types need proportionate ramps so the test does not skip whole gears.
    const accel = 6 * (top < 100 ? top / 170 : 1);
    const { log } = run(p, { accel, to: top, seconds: top / 3.6 / accel + 2, topKmh: p.gearTop });
    const ups = log.filter(l => l.ev === 'up'), downs = log.filter(l => l.ev === 'down');
    assert.equal(ups.length, p.gears - 1, `${ups.length} up-shifts for ${p.gears} gears`);
    assert.equal(downs.length, 0, 'no down-shift while accelerating');
    for (const u of ups) assert(u.rpmBefore > 0.9 * p.redline, `shift at ${u.rpmBefore.toFixed(0)} rpm (redline ${p.redline})`);
    for (let i = 1; i < ups.length; i++) assert(ups[i].t - ups[i - 1].t >= 0.35, 'shifts at least 0.35 s apart');
    const max = Math.max(...log.map(l => l.rpm)), min = Math.min(...log.map(l => l.rpm));
    assert(max <= p.redline * 1.03 && max >= p.redline * 0.95, `max ${max.toFixed(0)}`);
    assert(min >= p.idle * 0.999, `min ${min.toFixed(0)}`);
    // the drop after an up-shift = the gear ratio step (rpm 0.2 s later vs. just before)
    const u = ups[1], after = log.find(l => l.t >= u.t + 0.2);
    const step = p.spread ** (1 / (p.gears - 1));
    assert(Math.abs(u.rpmBefore / after.rpm - step) < 0.2, `drop ${(u.rpmBefore / after.rpm).toFixed(2)} vs ratio ${step.toFixed(2)}`);
    return `${p.gears} gears to ${top.toFixed(0)} km/h, first to ${tops[0].toFixed(0)}, shifts at ${ups.map(u => Math.round(u.kmh)).join('/')} km/h, ${Math.round(min)}–${Math.round(max)} rpm`;
  });
  await check(`${key}: steady cruising never hunts; coasting down shifts down without hunting`, () => {
    const p = ENGINES[key], top = gearTops(p, p.gearTop).at(-1);
    for (const f of [0.15, 0.3, 0.5, 0.7, 0.9]) for (const th of [0.2, 0.5, 1]) {
      // (from first gear it takes up to ~3 s to climb to the right one; after that, none)
      const { log } = run(p, { from: f * top, seconds: 14, throttle: th, topKmh: p.gearTop });
      const evs = log.filter(l => l.ev && l.t > 4);
      assert(!log.some((l, i) => l.ev === 'down' && log.slice(0, i).some(x => x.ev === 'up')), 'no up then down');
      assert.equal(evs.length, 0, `${(f * top).toFixed(0)} km/h at throttle ${th}: ${evs.length} shifts after settling`);
    }
    // coasting from top speed in top gear to a stop, braking at 8 m/s²
    const s = newEngineState(), log = [];
    s.gear = p.gears - 1; s.rpm = p.redline;
    for (let kmh = top; kmh > 0;) {
      kmh = Math.max(0, kmh - 8 * (top < 100 ? top / 170 : 1) * 3.6 / 60);
      const ev = stepEngine(s, p, { kmh, throttle: 0, grounded: true, slip: 0, topKmh: p.gearTop }, 1 / 60);
      log.push({ ev, gear: s.gear, rpm: s.rpm });
    }
    const evs = log.filter(l => l.ev);
    assert(evs.length >= p.gears - 2 && evs.every(l => l.ev === 'down'), `only down-shifts while slowing (${evs.map(e => e.ev)})`);
    assert(log.every(l => l.rpm < p.redline * 1.03), 'no over-rev on a down-shift');
    assert(log.at(-1).gear <= 1, `back to first or second (${log.at(-1).gear + 1})`);
    return `${evs.length} down-shifts from ${top.toFixed(0)} km/h to a stop`;
  });
}
await check('revs: on the spot, in the air, wheelspin, past the top gear', () => {
  const out = [];
  for (const key of GROUND) {
    const p = ENGINES[key];
    const still = run(p, { seconds: 2, throttle: 1, topKmh: p.gearTop }).st.rpm;
    assert(Math.abs(still - 0.5 * p.redline) < 0.05 * p.redline, `${key} revving on the spot ${still.toFixed(0)}`);
    const idle = run(p, { seconds: 2, throttle: 0, topKmh: p.gearTop }).st.rpm;
    assert(Math.abs(idle - p.idle) < 1, `${key} idle ${idle}`);
    const inAir = run(p, { from: 60, seconds: 1, throttle: 1, grounded: false, topKmh: p.gearTop }).st.rpm;
    assert(inAir > 0.98 * p.redline, `${key} free revs in the air ${inAir.toFixed(0)}`);
    const testKmh = p.gearTop < 100 ? p.gearTop * .10 : 20;
    const spin = run(p, { from: testKmh, seconds: 1, throttle: 1, slip: 0.8, topKmh: p.gearTop }).st.rpm;
    const grip = run(p, { from: testKmh, seconds: 1, throttle: 1, topKmh: p.gearTop }).st.rpm;
    assert(spin > grip * 1.2, `${key} wheelspin ${spin.toFixed(0)} > ${grip.toFixed(0)}`);
    // arcade top speeds: past the top gear's redline the revs keep climbing a little (no limiter), up to +10 %
    const vmax = 1000, over = run(p, { from: vmax, seconds: 3, throttle: 1, topKmh: vmax });
    assert(over.st.gear === p.gears - 1 && over.st.rpm <= 1.101 * p.redline && over.st.rpm > p.redline, `${key} at ${vmax} km/h: ${over.st.rpm.toFixed(0)}`);
    out.push(`${key} ${Math.round(p.idle)}–${p.redline}`);
  }
  assert(ENGINES.race.redline >= 12000, 'race car revs to ~12k');
  assert(ENGINES.sport.redline > ENGINES.dirt.redline && ENGINES.truck.redline < ENGINES.suv.redline, 'sport bike screams highest, truck lowest');
  return out.join(', ');
});
await check('loop crossfade: equal power, pitch = rpm / loop rpm, stays near the loops', () => {
  let worst = [9, 0];
  const plays = [...GROUND, 'prop', 'stunt'].flatMap(key => {
    const p = ENGINES[key];                                // what plays, and the fallback of every field recording
    return [[key, RECORDINGS[p.loops] || ENGINE_LOOPS[p.loops], FIELD[key]?.pitch || p.pitch], ...(FIELD[key] ? [[key, ENGINE_LOOPS[p.loops], p.pitch]] : [])];
  });
  for (const [key, L, table] of plays) {
    const p = ENGINES[key];
    for (let gr = p.idle * 0.5; gr <= p.redline * 1.1; gr += 37) {
      const r = soundRpm(p, gr, table), m = loopMix(L, r), pw = m.reduce((s, x) => s + x[1] ** 2, 0);
      assert(Math.abs(pw - 1) < 1e-9, `${key} ${r} power ${pw}`);
      for (const [i, , rate] of m) assert(Math.abs(rate - r / L[i].rpm) < 1e-9);
      if (gr >= p.idle) assert(soundRpm(p, gr + 1, table) > r, `${key} pitch rises with rpm`);
      const [, , rate] = m.reduce((a, b) => (b[1] > a[1] ? b : a));
      if (gr >= p.idle) worst = [Math.min(worst[0], rate), Math.max(worst[1], rate)];
    }
  }
  assert(worst[0] > 0.6 && worst[1] < 1.56, `loudest loop's rate ${worst[0].toFixed(2)}–${worst[1].toFixed(2)}`);
  return `loudest loop pitched ×${worst[0].toFixed(2)}–×${worst[1].toFixed(2)} from idle to 110 % redline`;
});

// ---------------------------------------------------------------- the loop files
await check('loop files: on disk, sizes as listed, mono 16-bit 44.1 kHz WAV, ≤ 150 KB (jets 200), new recordings ≤ 3 MB, rpm ascending', () => {
  let total = 0; const per = [];
  for (const [type, L] of [...Object.entries(ENGINE_LOOPS), ...Object.entries(RECORDINGS)]) {
    let sum = 0;
    L.forEach((l, i) => {
      const b = fs.readFileSync(new URL(`../game/assets/audio/${l.file}`, import.meta.url));
      assert.equal(b.length, l.bytes, `${l.file} size`);
      assert(b.length <= (/^(jet|airliner)$/.test(type) ? 200 : 150) * 1024, `${l.file} ${b.length} bytes`);
      assert.equal(b.toString('ascii', 0, 4), 'RIFF'); assert.equal(b.toString('ascii', 8, 12), 'WAVE');
      assert.equal(b.readUInt16LE(22), 1, 'mono'); assert.equal(b.readUInt32LE(24), 44100, '44.1 kHz'); assert.equal(b.readUInt16LE(34), 16, '16-bit');
      if (i) assert(l.rpm > L[i - 1].rpm, `${type} rpm ascending`);
      sum += b.length;
    });
    total += sum; per.push(`${type} ${(sum / 1024).toFixed(0)} KB`);
  }
  const field = Object.values(FIELD_ENGINES).flat().reduce((n, l) => n + l.bytes, 0);
  assert(field <= 3e6, `field recordings ${field} bytes`);
  for (const key of Object.keys(ENGINES)) if (ENGINES[key].loops) assert(ENGINE_LOOPS[ENGINES[key].loops], key);
  // crossfaded loops must sound at the same pitch: each loop listed at its true rpm (the recordings: firing Hz × 30)
  const rec = JSON.parse(fs.readFileSync(new URL('../game/assets/audio/engine.json', import.meta.url), 'utf8'));
  ENGINE_LOOPS.hatch.forEach(l => assert.equal(l.rpm, rec[l.file.match(/engine_(\w+)\.wav/)[1]].hz * 30, l.file));
  return `${per.join(', ')}; all ${(total / 1024).toFixed(0)} KB`;
});

// ---------------------------------------------------------------- lazy loading, shared buffers
await check('without the audio thread: loops lazy per type, decoded once per audio context, buffers shared by your voice and other players\'', async () => {
  const { ctx, stats } = fakeAudio(); fetches.length = 0;
  const me = new CarAudio({}); me.opts.ctx = ctx; me.start();
  const other = new CarAudio({ ctx, out: ctx.createGain() }); other.start();
  assert.equal(fetches.length, 0, 'nothing fetched before an engine is heard');
  me.update(ground('car', 'race'), { throttle: 0 }, 1 / 60); other.update(ground('car', 'race'), { throttle: 0 }, 1 / 60);
  await settle();
  assert.equal(fetches.length - engineFetches().length, 1, 'the crash sound fetched once for both voices');
  assert.equal(engineFetches().length, ENGINE_LOOPS.race.length, `race loops fetched once: ${engineFetches().length}`);
  assert(engineFetches().every(u => ENGINE_LOOPS.race.some(l => u.endsWith(l.file))), 'only the race car\'s loops');
  assert.equal(stats.decodes, ENGINE_LOOPS.race.length + 1);
  const a = me.engine.part.layers.map(l => l.src.buffer), b = other.engine.part.layers.map(l => l.src.buffer);
  assert.equal(a.length, ENGINE_LOOPS.race.length); a.forEach((buf, i) => assert.equal(buf, b[i], 'same AudioBuffer'));
  other.update(ground('bike', 'sport'), { throttle: 0 }, 1 / 60); await settle();
  assert.equal(engineFetches().length, ENGINE_LOOPS.race.length + ENGINE_LOOPS.sport.length, 'switching type loads that type');
  other.update(ground('car', 'race'), { throttle: 0 }, 1 / 60); await settle();
  assert.equal(engineFetches().length, ENGINE_LOOPS.race.length + ENGINE_LOOPS.sport.length, 'back to a heard type: no new fetch');
  for (const v of [air('fighter'), air('heli')]) me.update(v, { throttle: 0 }, 1 / 60);
  await settle();
  assert.equal(engineFetches().length, ENGINE_LOOPS.race.length + ENGINE_LOOPS.sport.length + RECORDINGS.jet.length + 1, 'jet loads its set, helicopter one rotor recording');
  const second = fakeAudio(), v3 = new CarAudio({ ctx: second.ctx, out: second.ctx.createGain() }); v3.start();
  v3.update(ground('car', 'race'), { throttle: 0 }, 1 / 60); await settle();
  assert.equal(second.stats.decodes, ENGINE_LOOPS.race.length + 1, 'another context decodes its own');
  assert(soundLog.length >= engineFetches().length && soundLog.every(l => !l.error), 'loads logged without errors');
  return `${fetches.length} fetches for race + sport; ${stats.decodes} decodes shared by 2 voices`;
});

// ---------------------------------------------------------------- real recordings that follow the revs
await check('banks: at most 1.2 MB per vehicle and 6 MB in all, whole pitch tracks, every rev within a small stretch', () => {
  const out = []; let total = fs.statSync(new URL('../game/assets/audio/crash.webm', import.meta.url)).size;
  for (const name of new Set(Object.values(BANKED).map(b => b.bank))) {
    const m = bankMeta(name), webm = fs.readFileSync(new URL(`../game/assets/audio/banks/${name}.webm`, import.meta.url)), size = webm.length + JSON.stringify(m).length;
    assert(size <= 1.2e6, `${name} ${size} bytes`); total += size;
    assert.equal(webm.readUInt32BE(0), 0x1a45dfa3, 'WebM'); assert(webm.includes('A_OPUS'), 'Opus');
    let end = 0; for (const s of m.segs) {
      assert.equal(s.start, end, 'stretches end to end'); end += s.len;
      assert(Math.abs(s.f.length - s.len / m.hop) <= 2 && s.f.every(f => f > 0), `${name}: a pitch for every ${m.hop} samples`);
    }
    assert.equal(end, m.samples);
    for (let n = 0; n <= 1.1; n += .02) {                // the nearest recorded pitch to these revs
      const f = m.f0 + (m.f1 - m.f0) * n, near = Math.min(...m.segs.flatMap(s => s.f.map(g => Math.abs(Math.log(f / g)))));
      // (no recording of the race car between idle and 6900 rpm: the picked clip passes the same gap in a moment)
      assert(near < Math.log(name === 'race' && n < .25 ? 1.22 : 1.12), `${name} at ${n.toFixed(2)}: stretched x${Math.exp(near).toFixed(2)}`);
    }
    out.push(`${name} ${(size / 1024).toFixed(0)} KB, ${(m.samples / 48000).toFixed(0)} s`);
  }
  assert(total <= 6e6, `${total} bytes added`); return `${out.join('; ')}; ${(total / 1e6).toFixed(1)} MB with the crash`;
});
const bankFetch = globalThis.fetch;
globalThis.fetch = async url => {
  const u = String(url), name = u.match(/banks\/(\w+)\./)?.[1]; if (!name) return bankFetch(url);
  fetches.push(u); return { ok: true, json: async () => bankMeta(name), arrayBuffer: async () => Object.assign(new ArrayBuffer(16), { samples: bankMeta(name).samples }) };
};
const tick = async () => { for (let i = 0; i < 8; i++) await settle(); };
const bankVoice = async (v, a = withWorklet(fakeAudio())) => { const c = new CarAudio({ ctx: a.ctx, out: a.ctx.createGain() }); c.start(); c.update(v, { throttle: 0 }, 1 / 60); await tick(); return { a: c, ctx: a.ctx, stats: a.stats, node: c.engine.part.node, P: c.engine.part.node?.P }; };
await check('banks load on first use, once per context, shared by every voice; the fighter and the stealth share one', async () => {
  const w = withWorklet(fakeAudio()); fetches.length = 0; nodes.length = 0;
  const idle = new CarAudio({ ctx: w.ctx, out: w.ctx.createGain() }); idle.start(); await tick();
  assert.equal(fetches.length + w.ctx.modules, 0, 'nothing before a vehicle is heard');
  const one = await bankVoice(ground('car', 'race'), w), two = await bankVoice(ground('car', 'race'), w);
  assert(one.node && two.node && one.node !== two.node); assert.equal(w.ctx.modules, 1);
  assert.deepEqual(engineFetches().map(u => u.split('/').pop()).sort(), ['race.json', 'race.webm']);
  await bankVoice(air('fighter'), w); await bankVoice(air('stealth'), w);
  assert.equal(engineFetches().length, 4, 'one F-16 bank for both');
  assert.equal(nodes.flatMap(n => n.posted).filter(m => m.bank).length, 2, 'each bank handed over once');
  assert.equal(w.stats.list.filter(s => s.buffer?.duration === .6).length, 0, 'no loops beside it');
  one.a.stop(); assert(one.node.off && one.node.posted.some(m => m.stop), 'stopped for good');
});
await check('what the recordings are told: revs, lift-off, gear cut, blip down, wheelspin, air, on the spot', async () => {
  for (const [kind, key] of [['car', 'race'], ['car', 'sports'], ['bike', 'sport']]) {
    const v = ground(kind, key), { a, ctx, stats, P } = await bankVoice(v), p = ENGINES[key];
    const go = (th, n, each = () => {}) => { for (let i = 0; i < n; i++) { ctx.currentTime += 1 / 60; each(i); a.update(v, { throttle: th }, 1 / 60); } };
    const before = stats.list.length;
    go(0, 60); assert(P.revs.last < .012 && P.throttle.last === 0, 'idle'); go(1, 60); const spot = P.revs.last; assert(spot > .25 && spot < .6, `${key} on the spot ${spot}`);
    let cuts = 0, kmh = 0; go(1, 60 * 25, () => { kmh += .36; v.vel = vec(kmh); if (P.cut.last < 1) { cuts++; assert(P.throttle.last === 0); } });
    assert(cuts >= 3 * (p.gears - 2), `${key}: ${cuts} frames of gear cut`); assert.equal(P.throttle.last, 1);
    go(0, 5); assert(P.throttle.last === 0 && P.cut.last === 1, 'lift-off');
    let blips = 0; go(0, 60 * 20, () => { kmh = Math.max(0, kmh - .4); v.vel = vec(kmh); if (P.throttle.last > .5) blips++; }); assert(blips > 5, `${key}: blips on the way down`);
    v.vel = vec(20); go(1, 40); const grip = P.revs.last; v.slip = .8; go(1, 40); assert(P.revs.last > grip + .2, 'wheelspin'); v.slip = 0;
    v.grounded = false; v.airTime = 1; go(1, 60); assert(P.revs.last > .97, 'free revs in the air');
    assert.equal(stats.list.length, before, 'no made-up clunks or pops over a recording');
  }
  for (const key of ['fighter', 'stealth']) {
    const v = air(key, { mode: 'air' }), { a, ctx, P } = await bankVoice(v), at = th => { v.throttle = th; for (let i = 0; i < 600; i++) { ctx.currentTime += 1 / 60; a.update(v, {}, 1 / 60); } return [P.revs.last, P.burner.last, P.on.last]; };
    assert(at(0)[0] < .01); assert(at(.8)[1] < .01); const full = at(1); assert(full[0] > .98 && full[1] > .98 && full[2] === 1); v.mode = 'crashed'; assert.equal(at(0)[2], 0, 'silent after a crash');
  }
});
await check('a bank that can\'t load: the loops take over, gear kept, not fetched again', async () => {
  const warn = console.warn, online = globalThis.fetch; console.warn = () => {}; let asked = 0;
  globalThis.fetch = async url => /banks/.test(url) ? (asked++, { ok: false, status: 404 }) : online(url);
  try {
    const v = ground('car', 'sports'), { a, ctx } = await bankVoice(v); assert(!a.engine.part.node && a.engine.part.layers.length === ENGINE_LOOPS.sports.length);
    a.update(ground('car', 'suv'), {}, 1 / 60); a.update(v, {}, 1 / 60); await tick(); await bankVoice(v, { ctx, stats: {} }); assert.equal(asked, 2, 'json and webm asked for once'); assert(bankLog.at(-1).error);
  } finally { globalThis.fetch = online; console.warn = warn; }
});
// a bank made here: pulses at a known, changing pitch, throttle open and shut told apart by their tone
function madeBank() {
  const segs = [], pcm = []; let start = 0;
  for (const [load, f0, f1, s] of [[.3, 10, 10, 2], [1, 10, 60, 3], [1, 40, 62, 2], [0, 60, 10, 3], [0, 50, 30, 2]]) {
    const n = s * 48000, f = []; let ph = 0;
    for (let i = 0; i < n; i++) { const g = f0 * (f1 / f0) ** (i / n); if (i % 480 === 0) f.push(g); ph += g / 48000; pcm.push(.1 * Math.sin(2 * Math.PI * ph * 4) + (load === 0 ? .05 * Math.sin(2 * Math.PI * ph * 12) : 0)); }
    segs.push({ load, start, len: n, f }); start += n;
  }
  return prepareBank({ hop: 480, f0: 10, f1: 60, segs }, Float32Array.from(pcm));
}
const tone = (x, f, rate) => { let a = 0, b = 0; for (let i = 0; i < x.length; i++) { const w = .5 - .5 * Math.cos(2 * Math.PI * i / x.length); a += x[i] * w * Math.cos(2 * Math.PI * f * i / rate); b += x[i] * w * Math.sin(2 * Math.PI * f * i / rate); } return Math.hypot(a, b) * 4 / x.length; };
await check('grain engine: plays exactly the wanted pitch at any revs and sample rate, no gaps, clicks or loops of its own', () => {
  const bank = madeBank(); let joins = 0;
  for (const rate of [44100, 48000, 96000]) for (const f of [10, 18, 27, 41, 59]) {
    const g = new GrainEngine(bank, rate, { seed: 3 }), x = new Float32Array(rate * 2); for (let i = 0; i < x.length; i++) x[i] = g.step(f, 1, 0);
    const y = x.subarray(rate); let best = 0, bf = 0; for (let q = .9; q < 1.1; q += .002) { const t = tone(y, f * 4 * q, rate); if (t > best) { best = t; bf = q; } }
    assert(Math.abs(bf - 1) < .015, `${f} at ${rate} Hz: x${bf.toFixed(3)}`); assert(best > .04, `level ${best}`);
    let jump = 0, quiet = 0, run = 0; for (let i = 1; i < x.length; i++) { jump = Math.max(jump, Math.abs(x[i] - x[i - 1])); run = Math.abs(x[i]) < .004 ? run + 1 : 0; quiet = Math.max(quiet, run); }
    assert(jump < .2 * 2 * Math.PI * f * 4 * 1.2 / rate, `step ${jump}`); assert(quiet < rate / f / 4, `gap ${quiet}`); joins += g.joins;
  }
  const load = th => { const e = new EngineSound(bank, 48000, { level: [-11, -8, 8, 7], cruise: .3 }, 4), o = new Float32Array(128), x = []; for (let i = 0; i < 750; i++) { e.render(o, .6, th, 1, 0, 1); x.push(...o); } const y = Float32Array.from(x.slice(48000)); return tone(y, 40 * 12, 48000) + tone(y, 40.2 * 12, 48000) + tone(y, 39.8 * 12, 48000); };
  assert(load(0) > 3 * load(1), 'throttle shut plays the shut-throttle recordings');
  const e = new EngineSound(bank, 48000, { level: [-11, -8, 8, 7] }, 4), o = new Float32Array(128), lev = (...a) => { let s = 0; for (let i = 0; i < 400; i++) { e.render(o, ...a); if (i > 200) for (const v of o) s += v * v; } return Math.sqrt(s / 199 / 128); };
  const on = lev(.8, 1, 1, 0, 1), off = lev(.8, 0, 1, 0, 1), cut = lev(.8, 0, .4, 0, 1), gone = lev(.8, 0, 1, 0, 0); assert(on > off * 1.8 && Math.abs(cut / off - .4) < .08 && gone < 1e-3, `${on} ${off} ${cut} ${gone}`);
  return `${joins} joins over 30 s`;
});
await check('squeal and gravel: silent at rest, grow with sliding and speed, no steps when either changes', () => {
  const run = (g, args, blocks) => { const all = new Float32Array(blocks * 128); for (let i = 0; i < blocks; i++) g.add(all.subarray(i * 128, i * 128 + 128), ...args(i / blocks)); return all; };
  const rms = (x, a, b) => Math.sqrt(x.subarray(a * x.length | 0, b * x.length | 0).reduce((s, v) => s + v * v, 0) / ((b - a) * x.length));
  assert.equal(rms(run(new Squeal(48000), () => [0, 1], 50), 0, 1), 0); assert.equal(rms(run(new Gravel(48000), () => [.5, 0, 0], 50), 0, 1), 0);
  const s = run(new Squeal(48000), t => [t, 1], 1500), g = run(new Gravel(48000), t => [t, 0, 1], 1500), k = run(new Gravel(48000), () => [.8, 1, 1], 750), still = run(new Gravel(48000), () => [.8, 0, 1], 750);
  assert(rms(s, .8, 1) > 2 * rms(s, .15, .35) && rms(g, .8, 1) > 2 * rms(g, .1, .3) && rms(k, .3, 1) > 1.2 * rms(still, .3, 1));
  const on = run(new Squeal(48000), t => [t > .5 ? 1 : 0, 1], 200), first = on.subarray(100 * 128, 101 * 128); assert(first.every(v => Math.abs(v) < .12), 'fades in, no step');
  for (const x of [s, g, k]) assert(x.every(v => Number.isFinite(v) && Math.abs(v) < 4));
});
await check('audio thread: an engine voice under 1.5 % of one core, tyres under 5 %', () => {
  const e = new EngineSound(madeBank(), 48000, { level: [-11, -8, 8, 7] }, 1), o = new Float32Array(128), s = new Squeal(48000), g = new Gravel(48000), time = f => { for (let i = 0; i < 400; i++) f(i); const t = performance.now(); for (let i = 0; i < 1500; i++) f(i); return (performance.now() - t) / 40; };
  const a = time(i => e.render(o, .5 + .5 * Math.sin(i / 60), i % 300 < 200 ? 1 : 0, 1, 0, 1)), b = time(() => s.add(o, .8, 1)), c = time(() => g.add(o, .9, .5, 1)); assert(a < 1.5 && b + c < 5, `${a} ${b} ${c}`);
  return `engine ${a.toFixed(2)} %, squeal ${b.toFixed(2)} %, gravel ${c.toFixed(2)} %`;
});
globalThis.fetch = bankFetch;

// ---------------------------------------------------------------- volumes
await check('volume sliders: saved, sanitised, squared, buses in the right places', async () => {
  const store = new Map(), storage = { getItem: k => store.get(k) ?? null, setItem: (k, v) => store.set(k, v) };
  assert.deepEqual(loadSound(storage), SOUND_DEFAULTS);
  saveSound({ master: 0.5, engines: 2, effects: NaN, junk: 1 }, storage);
  assert.deepEqual(JSON.parse(store.get(SOUND_KEY)), { master: 0.5, engines: 1, effects: 1 });
  assert.deepEqual(loadSound(storage), { master: 0.5, engines: 1, effects: 1 });
  store.set(SOUND_KEY, '{bad json'); assert.deepEqual(loadSound(storage), SOUND_DEFAULTS);
  assert.deepEqual(sanitizeSound({ master: null, engines: '0.3', effects: -1 }), { master: 1, engines: 1, effects: 0 });
  assert.equal(sliderGain(1), 1); assert.equal(sliderGain(0), 0); assert.equal(sliderGain(0.5), 0.25);
  const { ctx } = fakeAudio(), saved = globalThis.localStorage;
  globalThis.localStorage = storage; store.set(SOUND_KEY, JSON.stringify({ master: 0.8, engines: 0.6, effects: 0.4 }));
  try {
    const me = new CarAudio(); me.opts.ctx = ctx;
    assert.deepEqual(me.volumes, { master: 0.8, engines: 0.6, effects: 0.4 }, 'loaded before the sound starts');
    me.start();
    const m = mixerFor(ctx);
    assert(Math.abs(m.master.gain.last - 0.64) < 1e-9 && Math.abs(m.engines.gain.last - 0.36) < 1e-9 && Math.abs(m.effects.gain.last - 0.16) < 1e-9, 'bus gains = slider²');
    assert(me.engineOut.outs.includes(m.engines) && me.master.outs.includes(m.effects), 'engine -> Engines bus, tyres/wind -> Effects bus');
    assert(m.engines.outs.includes(m.master) && m.effects.outs.includes(m.master) && m.master.outs.includes(ctx.destination), 'both -> Master -> speakers');
    assert.equal(me.engineBus, m.engines, 'other players\' voices play into the Engines bus');
    me.setVolumes({ engines: 0.5 });
    assert(Math.abs(m.engines.gain.last - 0.25) < 1e-9); assert.equal(JSON.parse(store.get(SOUND_KEY)).engines, 0.5, 'saved');
    const remote = new CarAudio({ ctx, out: ctx.createGain() });
    assert.equal(remote.volumes, null, 'other players\' voices don\'t read the settings');
  } finally { globalThis.localStorage = saved; }
});
await check('remotes.js: other players\' engines go through the Engines bus', () => {
  const src = fs.readFileSync(new URL('../game/src/mp/remotes.js', import.meta.url), 'utf8');
  assert(/audio\.engineBus \|\| ctx\.destination/.test(src));
});

// ---------------------------------------------------------------- shifts, crackle, turbo
async function voice(v) {
  const { ctx, stats } = fakeAudio(), a = new CarAudio({ ctx, out: ctx.createGain() }); a.start();
  a.update(v, { throttle: 0 }, 1 / 60); await settle();
  return { a, ctx, stats };
}
await check('gear shifts: a clunk and a short dip in level, using each type\'s gearing', async () => {
  const out = [];
  for (const key of GROUND) {
    const [kind, type] = key === 'dirt' || key === 'sport' ? ['bike', key] : ['car', key];
    const v = ground(kind, type), { a, ctx, stats } = await voice(v), p = ENGINES[key];
    let kmh = 0, shifts = 0, dips = 0, clunks = 0;
    for (let i = 0; i < 60 * 30; i++) {
      kmh += 6 * 3.6 / 60; v.vel = vec(kmh); ctx.currentTime += 1 / 60;
      const before = stats.list.length, gear = a.gear;
      a.update(v, { throttle: 1 }, 1 / 60);
      if (a.gear !== gear) { shifts++; clunks += stats.shots(before, 0.12); if (a.engine.part.level.gain.last < p.gain * 1.35 * p.dip + 1e-9) dips++; }
      if (kmh > gearTops(p, p.gearTop).at(-1)) break;
    }
    assert.equal(shifts, p.gears - 1, `${key}: ${shifts} shifts`); assert.equal(clunks, shifts, 'a clunk each'); assert.equal(dips, shifts, 'level dipped each');
    out.push(`${key} ${shifts}`);
  }
  return out.join(', ');
});
await check('lift-off crackle: sports car pops, SUV doesn\'t; truck turbo whistles and blows off', async () => {
  const pops = {};
  for (const type of ['sports', 'suv']) {
    const v = ground('car', type, { vel: vec(150) }), { a, ctx, stats } = await voice(v);
    for (let i = 0; i < 120; i++) { ctx.currentTime += 1 / 60; a.update(v, { throttle: 1 }, 1 / 60); }
    const before = stats.list.length;
    for (let i = 0; i < 60; i++) { ctx.currentTime += 1 / 60; a.update(v, { throttle: 0 }, 1 / 60); }
    pops[type] = stats.shots(before, 0.06);
  }
  assert(pops.sports >= 5 && pops.suv === 0, `pops in 1 s after lifting: sports ${pops.sports}, suv ${pops.suv}`);
  const v = ground('car', 'truck', { vel: vec(90) }), { a, ctx } = await voice(v), part = a.engine.part;
  for (let i = 0; i < 180; i++) { ctx.currentTime += 1 / 60; a.update(v, { throttle: 1 }, 1 / 60); }
  const whistle = [part.whistle.gain.last, part.whistleOsc.frequency.last];
  a.update(v, { throttle: 0 }, 1 / 60);
  assert(whistle[0] > 0.01 && whistle[1] > 4000, `whistle ${whistle[0].toFixed(3)} at ${whistle[1].toFixed(0)} Hz`);
  assert(part.bov.gain.last === 0 && part.bov.gain._v === undefined, 'blow-off kicked on lift-off');
  return `sports ${pops.sports} pops, whistle ${whistle[1].toFixed(0)} Hz`;
});

// ---------------------------------------------------------------- aircraft
const offline = async fn => {                             // every download fails: the made-in-code sound must carry on
  const online = globalThis.fetch, warn = console.warn; globalThis.fetch = async () => ({ ok: false, status: 404 }); console.warn = () => {};
  try { return await fn(); } finally { globalThis.fetch = online; console.warn = warn; }
};
await check('field recordings: failed downloads keep the original sound, tables and level', () => offline(async () => {
  for (const key of ['truck', 'tank', 'dirt']) {
    const { a } = await voice(ground(/dirt|sport$/.test(key) ? 'bike' : 'car', key));
    assert(!a.engine.part.field && !a.engine.part.layers.length, `${key}: no recording`);
  }
  for (const key of ['fighter', 'stealth', 'blackbird', 'airliner']) {
    const { a } = await voice(air(key)); assert(!a.engine.part.jet && a.engine.part.synth.gain.last === 1, `${key}: synthesis stays on`);
  }
}));
await check('jet recordings: idle → power crossfade on one pitch, afterburner only at full, silent after a crash', async () => {
  for (const key of ['fighter', 'stealth', 'blackbird', 'airliner']) {
    const v = air(key, { mode: 'air' }), { a, ctx } = await voice(v), part = a.engine.part, f = FIELD[key];
    const at = th => { v.throttle = th; for (let i = 0; i < 600; i++) { ctx.currentTime += 1 / 60; a.update(v, {}, 1 / 60); } return part.jet.map(l => [l.gain.gain.last, l.src.playbackRate.last]); };
    assert.equal(part.synth.gain.last, 0, 'synthesis off');
    const lo = at(0), mid = at(.5), full = at(1);
    assert(lo[0][0] > .3 && lo[1][0] < .01 && full[1][0] > .9 && full[0][0] < .02, `${key} crossfade`);
    for (const s of [lo, mid, full]) {
      assert(Math.abs(s[0][1] / s[1][1] - f.whine) < 2e-3, 'both recordings on one whine pitch');
      for (const [gain, rate] of s) if (gain > .02) assert(rate > 1 / 1.6 && rate < 1.6, `${key} rate ${rate}`);
    }
    if (key === 'airliner') assert.equal(part.jet.length, 2); else assert(mid[2][0] < .01 && full[2][0] > .9, 'afterburner');
    v.mode = 'crashed'; assert(at(0).every(l => l[0] < .01), 'silent after a crash');
  }
});
await check('jets made in code (recordings missing): whine rises with throttle, afterburner rumbles at full with one boom; stealth and Blackbird have two whines', () => offline(async () => {
  const v = air('fighter', { mode: 'air' }), { a, ctx, stats } = await voice(v), part = () => a.engine.part;
  const at = th => { v.throttle = th; for (let i = 0; i < 300; i++) { ctx.currentTime += 1 / 60; a.update(v, {}, 1 / 60); } return { whine: part().whineOsc[0].frequency.last, roar: part().roar.gain.last, ab: part().abRumble.gain.last }; };
  const lo = at(0.1), mid = at(0.8), before = stats.list.length, full = at(1), booms = stats.shots(before, 0.7);
  assert(lo.whine < mid.whine && mid.whine <= full.whine && lo.roar < mid.roar, `whine ${lo.whine.toFixed(0)} → ${mid.whine.toFixed(0)} → ${full.whine.toFixed(0)} Hz`);
  assert(mid.ab === 0 && full.ab > 0.7, `afterburner ${mid.ab} at 80 %, ${full.ab.toFixed(2)} at 100 %`);
  assert.equal(booms, 1, 'one boom when it lights');
  v.mode = 'crashed'; at(0); assert(part().roar.gain.last < 1e-3 && part().abRumble.gain.last < 1e-3, 'crashed: silent');
  for (const type of ['stealth', 'blackbird']) {
    const s = air(type), w = await voice(s);
    assert.equal(w.a.engine.part.whineOsc.length, 2, `${type}: twin`);
  }
  return `whine ${lo.whine.toFixed(0)} → ${full.whine.toFixed(0)} Hz, afterburner rumble ${full.ab.toFixed(2)}`;
}));
await check('airliner: four low turbofan whines, no afterburner', async () => {
  const v = air('airliner', { mode: 'air', throttle: 1 }), { a, ctx } = await voice(v);
  for (let i = 0; i < 300; i++) { ctx.currentTime += 1 / 60; a.update(v, {}, 1 / 60); }
  assert.equal(a.engine.part.whineOsc.length, 4);
  assert.equal(a.engine.part.abRumble.gain.last, 0);
  assert.equal(a.engine.st.ab, 0);
});
await check('prop and stunt planes: piston loops at engine rpm, blade beat tied to rpm, stunt higher', async () => {
  const res = {};
  for (const type of ['prop', 'stunt']) {
    const v = air(type, { mode: 'air', throttle: 1 }), { a, ctx } = await voice(v);
    for (let i = 0; i < 240; i++) { ctx.currentTime += 1 / 60; a.update(v, {}, 1 / 60); }
    const st = a.engine.st, part = a.engine.part, p = ENGINES[type];
    assert(Math.abs(part.chopLfo.frequency.last - st.rpm / 60 * p.blades) < 1, 'beat = blade-pass rate');
    assert(st.rpm > 0.95 * p.redline, `${type} full rpm ${st.rpm.toFixed(0)}`);
    const loud = part.layers.reduce((x, l) => (l.gain.gain.last > x.gain.gain.last ? l : x));
    assert(Math.abs(loud.src.playbackRate.last / (st.rpm / loud.rpm) - 1) < 2e-3, 'loop pitched to the rpm');
    v.throttle = 0; for (let i = 0; i < 240; i++) { ctx.currentTime += 1 / 60; a.update(v, {}, 1 / 60); }
    res[type] = [part.chopLfo.frequency.last, a.engine.st.rpm];
    v.throttle = 1; for (let i = 0; i < 240; i++) { ctx.currentTime += 1 / 60; a.update(v, {}, 1 / 60); }
    res[type].push(part.chopLfo.frequency.last);
  }
  assert(res.stunt[2] > res.prop[2] * 1.4, `blade-pass at full: prop ${res.prop[2].toFixed(0)} Hz, stunt ${res.stunt[2].toFixed(0)} Hz`);
  assert(res.prop[0] < res.prop[2] * 0.6, 'beat slows at idle');
  return `blade-pass idle→full: prop ${res.prop[0].toFixed(0)}→${res.prop[2].toFixed(0)} Hz, stunt ${res.stunt[0].toFixed(0)}→${res.stunt[2].toFixed(0)} Hz`;
});
await check('helicopter: rotor chop + slap + turbine; switching vehicle stops the old engine\'s sources', async () => {
  const h = air('heli', { mode: 'air', throttle: 0.2 }), { a, ctx, stats } = await voice(h);
  for (let i = 0; i < 60; i++) { ctx.currentTime += 1 / 60; a.update(h, {}, 1 / 60); }
  const idle = [a.engine.part.rotorLfo.frequency.last, a.engine.part.rotorGain.gain.last];
  h.throttle = 1; h.vel = vec(150); for (let i = 0; i < 60; i++) { ctx.currentTime += 1 / 60; a.update(h, {}, 1 / 60); }
  const part = a.engine.part, full = [part.rotorLfo.frequency.last, part.rotorGain.gain.last];
  assert(full[0] > idle[0] * 2 && full[1] > idle[1] * 3 && part.slap.gain.last > 0.2 && part.whine.gain.last > 0.02);
  const stoppedBefore = stats.stopped;
  a.update(ground('car', 'race'), { throttle: 0 }, 1 / 60);
  assert.equal(stats.stopped - stoppedBefore, part.sources.length, 'rotor sources stopped');
  return `chop ${idle[0].toFixed(1)} → ${full[0].toFixed(1)} Hz`;
});

// ---------------------------------------------------------------- cost
await check('per-frame cost: your engine + 4 other players\' (fake audio nodes) well under 0.3 ms', async () => {
  const { ctx } = fakeAudio(), mine = new CarAudio({}); mine.opts.ctx = ctx; mine.start();
  const vs = [ground('car', 'sports'), ground('car', 'truck'), ground('bike', 'sport'), air('fighter', { mode: 'air' }), air('heli', { mode: 'air' })];
  const voices = vs.map((v, i) => (i ? new CarAudio({ ctx, out: ctx.createGain() }) : mine)); voices.forEach(v => v.start());
  voices.forEach((a, i) => a.update(vs[i], { throttle: 0 }, 1 / 60)); await settle();
  const frames = 6000, t0 = performance.now();
  for (let f = 0; f < frames; f++) {
    ctx.currentTime += 1 / 60;
    voices.forEach((a, i) => { const v = vs[i]; v.vel = vec(80 + 60 * Math.sin(f / 90 + i)); v.throttle = 0.5 + 0.5 * Math.sin(f / 50 + i); a.update(v, { throttle: f % 200 < 150 ? 1 : 0 }, 1 / 60); });
  }
  const ms = (performance.now() - t0) / frames;
  assert(ms < 0.3, `${ms.toFixed(4)} ms per frame`);
  return `${(ms * 1000).toFixed(1)} µs per frame for 5 voices (JS side only)`;
});

console.log(failed ? `\n${failed} FAILED` : '\nall engine sound checks passed');
process.exit(failed ? 1 : 0);
