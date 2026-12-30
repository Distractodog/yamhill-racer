// Tyre squeal and stones under the tyres are computed on the audio thread (soundworklet.js), the crash and the rain are
// recordings; each has a simple made-in-code stand-in until it is ready or if it can't load. Other effects are
// procedural; all buffers are shared by voices on the same AudioContext.
import { fillEffect } from './transients.js';
import { recordedEffect } from './recordings.js';
import { soundModule } from './banks.js';
// crash.webm (tools/make_crash_sound.mjs): the crash from its first impact, then the small knocks
export const CRASH = { full: 5.055, knocks: [5.155, 5.755, 6.355, 6.955], knock: .6 };
const TYRES = { squeal: .081, gravel: .119 };                 // output level of each, on the effect bus
const clamp = (v, max = 1) => Math.min(max, Math.max(0, Number.isFinite(v) ? v : 0));
const caches = new WeakMap();
const DRY = Object.freeze({});
function follow(param, value, time, tau) {
  if (param._target === value) return;
  param._target = value; param.setTargetAtTime(value, time, tau);
}
export function effectBuffer(ctx, name) {
  let cache = caches.get(ctx);
  if (!cache) caches.set(ctx, cache = new Map());
  if (cache.has(name)) return cache.get(name);
  const bed = name === 'noise' || name === 'pebbles' || name === 'drops';
  const seconds = name === 'shift' ? .12 : bed ? 3.7 : name === 'splash' ? .87 : .45;
  const rate = bed ? Math.min(24000, ctx.sampleRate) : ctx.sampleRate;
  const buffer = ctx.createBuffer(1, Math.round(rate * seconds), rate);
  fillEffect(buffer.getChannelData(0), rate, name);
  cache.set(name, buffer); return buffer;
}

// Slip is an angle in radians. Reuse `out` in the audio voice to avoid per-frame garbage.
export function effectLevels(v, weather = DRY, out = {}) {
  const speed = clamp(v.vel?.length?.() ?? Math.hypot(v.vel?.x || 0, v.vel?.y || 0, v.vel?.z || 0), 1000);
  const moving = clamp(speed / 18), wreck = v.wreck, wet = !!v.onWater || v.waterDepth > .03 || !!wreck && wreck.body.wet > .02;
  const ground = v.grounded && !v.glide?.active && !wet && v.mode !== 'crashed';
  const hard = (v.surface === 3 || v.surface === 6 || v.surface === 7), loose = (v.surface === 1 || v.surface === 2 || v.surface === 4);
  const slide = ground ? clamp((Math.abs(v.slip || 0) - .04) / .5) * moving : 0;
  out.squeal = hard ? slide * .25 : loose ? slide * .055 : 0;
  out.pitch = (hard ? 1150 : 650) + slide * (hard ? 1600 : 550);
  out.crunch = ground && loose ? moving * (.10 + slide * .15) : 0;
  out.pebbles = out.crunch * (v.surface === 4 ? 1 : .55);
  const snow = clamp(weather.snowCover), damp = clamp(weather.roadWetness);
  out.grass = ground && v.surface === 0 ? moving * .054 : 0;
  out.road = ground ? clamp(speed / 32) ** .8 * (hard ? .29 : loose ? .23 : .18) * (1 - .36 * snow) : 0;
  // Bits of dry grass ticking against the wheel arches.
  out.track = ground && v.type === 'tank' ? moving * .34 : out.grass * 1.3;
  out.roadHz = 105 + 260 * clamp(speed / 60) + (loose ? 135 : 0);
  const open = v.glide?.active || (v.kind === 'jet' && v.mode === 'air');
  out.wind = clamp((speed / (open ? 110 : 170)) ** 1.48, open ? .36 : .19);
  // Use the current shower/wetness, never the road moisture that remains during drying.
  // atmosphere.rain is the cycle scheduler; fixed presets instead set look.wetness.
  const rain = clamp(weather.wetness ?? weather.rain);
  out.rain = rain * .18; out.drops = rain * (v.kind === 'car' ? .17 : .09);
  out.spray = wet ? clamp(speed / 18) * .21 : ground && hard ? moving * .072 * damp * (1 - snow) : 0;
  // a wreck (wreck.js) on its belly: metal shrieking on hard ground, tearing through soft; fuel burning
  if (wreck) {
    const drag = wreck.body.grounded && !wet ? clamp(speed / 30) : 0, stone = v.wreck.scrapes[0] ? [3, 6, 7].includes(wreck.scrapes[0].surf) : hard;
    out.squeal = drag * (stone ? .3 : .05); out.pitch = 900 + speed * 14; out.crunch = Math.max(drag * (stone ? .18 : .38), wreck.body.burning ? .07 : 0); out.pebbles = stone ? 0 : drag * .2; out.wind *= .5;
  }
  out.speed = speed; out.wet = wet;
  // the computed tyres: sliding on hard ground; rolling and sliding on loose ground (full speed sound at 100 km/h)
  out.slide = hard ? slide * (1 - .38 * damp - .42 * snow) : 0; out.skid = loose ? slide : 0;
  out.stones = Math.max(.06, clamp(speed / 27.8)); out.loose = ground && loose ? clamp(speed / 2) * (v.surface === 4 ? 1 : .6) : 0;
  return out;
}

export class EffectsAudio {
  constructor(ctx, out, { remote = false, volume = 1 } = {}) {
    this.ctx = ctx; this.remote = remote; this.sources = []; this.nodes = []; this.shots = new Map(); this.levels = {};
    this.output = ctx.createGain(); this.output.gain.value = clamp(volume); this.output.connect(out);
    this.channels = {};
    // Prepare transients at voice startup, so the first crash/landing never synthesizes samples in update().
    for (const name of ['impact', 'metal', 'landing', 'splash', 'shift']) effectBuffer(ctx, name);
    for (const [name, type, frequency, q, buffer] of [
      ['squeal', 'bandpass', 1500, 7], ['crunch', 'lowpass', 550, .7], ['grass', 'bandpass', 590, .52],
      ['road', 'lowpass', 320, -.5], ['track', 'bandpass', 680, .75, 'pebbles'],
      ['wind', 'lowpass', 470, -2], ['rain', 'highpass', 1100, .5], ['drops', 'bandpass', 1030, .63, 'drops'],
      ['spray', 'lowpass', 820, -2], ['pebbles', 'highpass', 1600, .7, 'pebbles'],
    ]) {
      const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), gain = ctx.createGain();
      const fallback = name === 'rain' ? ctx.createGain() : null;
      source.buffer = effectBuffer(ctx, buffer || 'noise'); source.loop = true;
      filter.type = type; filter.frequency.value = frequency; filter.Q.value = q; gain.gain.value = 0;
      if (fallback) { fallback.gain.value = 1; filter.connect(fallback).connect(gain); this.nodes.push(fallback); }
      else filter.connect(gain);
      source.connect(filter); gain.connect(this.output); source.start(0, Math.random() * source.buffer.duration);
      this.sources.push(source); this.nodes.push(source, filter, gain); this.channels[name] = { source, filter, fallback, gain };
    }
    this.reset();
  }
  // the computed tyres, from the first time any tyre slides or rolls on loose ground
  startTyres() {
    if (this.tyresAsked || this.stopped) return; this.tyresAsked = true;
    soundModule(this.ctx).then(() => {
      if (this.stopped) return;
      const node = this.tyres = new AudioWorkletNode(this.ctx, 'yr-tyres', { numberOfInputs: 0, outputChannelCount: [1], processorOptions: { ...TYRES, seed: 1 + Math.random() * 1e6 | 0 } });
      this.tyreParams = ['slide', 'speed', 'skid', 'loose'].map(k => node.parameters.get(k)); node.connect(this.output); this.nodes.push(node);
    }).catch(() => {});                                   // no AudioWorklet: the filtered noise below carries on
  }
  // strength 0..1: a small knock is a knock; from there on the real crash, longer and brighter the harder the hit. While
  // one is still sounding, more scrapes and knocks only add knocks (a much harder hit starts it again).
  crash(strength, dull = false, material = '') {                       // dull: heard through water
    const buffer = recordedEffect(this.ctx, 'crash').buffer, t = this.ctx.currentTime;
    if (!buffer) return false;
    const big = strength >= .24 && (t > this.crashEnd || strength > this.crashSize * 1.5 && t > this.crashAt + .5);
    const at = big ? 0 : CRASH.knocks[Math.random() * CRASH.knocks.length | 0], long = big ? Math.min(CRASH.full, .5 + 6.5 * strength * strength + strength) : CRASH.knock;
    const source = this.ctx.createBufferSource(), tone = this.ctx.createBiquadFilter(), gain = this.ctx.createGain();
    const wood = material === 'tree', dirt = material === 'terrain', rail = material === 'barrier', steel = rail || material === 'vehicle';
    source.buffer = buffer; tone.type = 'lowpass'; tone.Q.value = -3;
    tone.frequency.value = dull ? 420 : wood ? 1650 : dirt ? 800 : !big ? 550 + strength * 3400 : (steel ? 3200 : 1200) + strength ** 2 * 11200;
    const rate = big ? (wood ? .79 : rail ? 1.13 : steel ? .87 : .92) + .08 * Math.random() : .77 + .35 * Math.random();
    source.playbackRate.value = rate;
    // Keep the long shower of glass and debris for the largest strikes.
    const level = big ? .14 + .69 * strength : Math.min(.39, .11 + 1.17 * strength);
    gain.gain.value = level;
    if (big) {
      const tail = Math.min(long, .22 + (wood || dirt ? .6 : rail ? 1.2 : 3.7) * strength ** 2) / rate;
      gain.gain.setTargetAtTime(0, t + tail * .38, tail * .16);
      this.crashAt = t; this.crashEnd = t + Math.min(long * .8, tail * 1.15); this.crashSize = strength;
    }
    // A light scrape has no second impact from the loose debris in the take.
    if (!big) gain.gain.setTargetAtTime(0, t + .075, .036);
    source.connect(tone).connect(gain).connect(this.output); this.shots.set(source, gain);
    source.onended = () => { source.disconnect(); tone.disconnect(); gain.disconnect(); this.shots.delete(source); };
    source.start(t, at, long);
    return true;
  }
  reset() { this.crashAt = this.crashEnd = -Infinity; this.crashSize = 0; this.vehicle = null; this.hit = this.landing = 0; this.wet = false; this.mode = null; this.lastImpact = -Infinity; }
  shift() { this.shot('shift', .13); }
  setVolume(volume) { this.output.gain.setTargetAtTime(clamp(volume), this.ctx.currentTime, .04); }
  loadLoop(name) {
    const channel = this.channels[name];
    if (channel.requested || this.stopped) return;
    channel.requested = true;
    recordedEffect(this.ctx, name).ready.then(buffer => {
      if (!buffer || this.stopped) return;
      const source = this.ctx.createBufferSource(), blend = this.ctx.createGain();
      source.buffer = buffer; source.loop = true; blend.gain.value = 0;
      // Recordings already contain the desired spectrum; bypass the synthetic
      // filters. Both branches still use the same effect bus.
      source.connect(blend).connect(channel.gain); source.start();
      blend.gain.setTargetAtTime(1, this.ctx.currentTime, .08);
      channel.fallback.gain.setTargetAtTime(0, this.ctx.currentTime, .08);
      this.sources.push(source); this.nodes.push(source, blend);
    });
  }
  shot(name, level, rate = 1) {
    if (this.stopped || level <= 0 || this.shots.size >= 6) return;
    const source = this.ctx.createBufferSource(), gain = this.ctx.createGain();
    source.buffer = effectBuffer(this.ctx, name); gain.gain.value = clamp(level); source.playbackRate.value = rate;
    source.connect(gain).connect(this.output); this.shots.set(source, gain);
    source.onended = () => { source.disconnect(); gain.disconnect(); this.shots.delete(source); };
    source.start();
  }
  update(v, dt, weather = DRY) {
    if (this.stopped) return;
    const t = this.ctx.currentTime, levels = effectLevels(v, this.remote ? DRY : weather, this.levels);
    if (levels.squeal > 0 || levels.loose > 0) this.startTyres();
    recordedEffect(this.ctx, 'crash');                    // with the first vehicle heard, so the first crash has it
    if (levels.rain > 0) this.loadLoop('rain');
    if (this.vehicle !== v || this.type !== v.type) { this.reset(); this.vehicle = v; this.type = v.type; this.wet = levels.wet; this.mode = v.mode; }
    if (this.tyres) {
      const { slide, stones, skid, loose } = levels, P = this.tyreParams; levels.squeal = levels.crunch = levels.pebbles = 0;
      follow(P[0], slide, t, .02); follow(P[1], stones, t, .02); follow(P[2], skid, t, .02); follow(P[3], loose, t, .02);
    }
    for (const name in this.channels) follow(this.channels[name].gain.gain, levels[name], t, name === 'wind' || name === 'spray' || name === 'grass' ? .15 : .05);
    const c = this.channels;
    follow(c.road.filter.frequency, levels.roadHz, t, .09);
    follow(c.wind.filter.frequency, 250 + 520 * clamp(levels.speed / 140), t, .16);
    follow(c.spray.filter.frequency, levels.wet ? 810 + levels.speed * 44 : 2160, t, .05);
    follow(c.track.source.playbackRate, v.type === 'tank' ? .45 + clamp(levels.speed / 17, 1.65) : .32 + clamp(levels.speed / 42), t, .08);
    follow(c.spray.source.playbackRate, .58 + clamp(levels.speed / 53, 1), t, .15);
    follow(c.grass.source.playbackRate, .55 + clamp(levels.speed / 45, 1), t, .08);
    follow(this.channels.squeal.filter.frequency, levels.pitch, t, .05);
    follow(this.channels.pebbles.source.playbackRate, .6 + clamp(levels.speed / 30, 2), t, .1);
    const hit = clamp(v.hit, 1000), landing = clamp(v.landing);
    const wreck = v.mode === 'crashed' && this.mode !== 'crashed';
    if ((hit > 3 && hit > this.hit + 1 || wreck) && t - this.lastImpact > .10) {
      const strength = wreck ? Math.max(v.wreck ? .3 : .6, clamp(hit / 35)) : clamp(hit / 30);
      // Damage sites already carry the collision source and simulation time.
      let material = '', age = .08;
      if (v.damage?.sites) for (const site of v.damage.sites) {
        const elapsed = v.damage.time - site.lastContact;
        if (elapsed < age) { material = site.source; age = elapsed; }
      }
      if (v.wreck && levels.wet) { this.shot('splash', .4 + strength * .6, .75 - strength * .4); this.crash(strength * .8, true); }
      else if (!this.crash(strength, levels.wet, material)) { this.shot('impact', strength * .7); this.shot('metal', strength * (v.kind === 'jet' ? .65 : .35)); }
      else if (material === 'tree' || material === 'terrain') this.shot('impact', .36 * strength, material === 'tree' ? 1.62 : .71);
      else if (material === 'barrier') this.shot('metal', .47 * strength, 1.08 + .2 * Math.random());
      else if (material === 'vehicle') this.shot('impact', .42 * strength, .8 + .16 * Math.random());
      this.lastImpact = t;
    } else if (landing > .12 && landing > this.landing + .08 && t - this.lastImpact > .10) {
      this.shot('landing', landing * .42, (v.kind === 'bike' ? 1.31 : v.type === 'tank' ? .69 : .94) + .12 * Math.random()); this.lastImpact = t;
    }
    if (levels.wet && !this.wet) this.shot('splash', .15 + clamp(levels.speed / 35) * (v.wreck ? .85 : .65), v.wreck ? .45 : .88);
    this.hit = hit; this.landing = landing; this.wet = levels.wet; this.mode = v.mode;
  }
  stop() {
    this.stopped = true; this.tyres?.port.postMessage({ stop: true });
    for (const source of [...this.sources, ...this.shots.keys()]) { source.onended = null; try { source.stop(); } catch {} source.disconnect(); }
    for (const gain of this.shots.values()) gain.disconnect();
    for (const node of this.nodes) node.disconnect();
    // Disconnect short-lived gains even when stopped before their ended callback.
    this.output.disconnect(); this.sources = []; this.nodes = []; this.shots.clear();
  }
}
