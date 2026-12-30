// Vehicle sounds. Engines: audio/engines.js (a voice per vehicle type: loops pitch-shifted by rpm through each type's
// gears, jet turbines, propellers, the helicopter's rotor), through the Engines volume. Tyre squeal, gravel, grass, rain,
// splash, wind and impacts: audio/effects.js, through the Effects volume. Volumes: audio/mixer.js (Settings → Sound).
import { bindMenuSounds, playCue } from './audio/cues.js';
import { EngineVoice } from './audio/engines.js';
import { EffectsAudio } from './audio/effects.js';
import { mixerFor, loadSound, saveSound, sanitizeSound } from './audio/mixer.js';

const GLIDING = { throttle: 0, brake: 0 };

export class CarAudio {
  // opts (another player's engine, mp/remotes.js): ctx = an existing AudioContext, out = node to play into, volume
  constructor(opts = {}) {
    this.menuAt = -Infinity; this.paused = false;
    this.ctx = null; this.opts = opts; this.sources = []; this.engine = null;
    this.volumes = opts.ctx ? null : loadSound();       // yours: the saved Settings → Sound levels
  }

  // current gear (1 = first), for the HUD / other players' voices (set 1 when a voice is handed to someone new)
  get gear() { return (this.engine?.st.gear ?? 0) + 1; }
  set gear(g) { if (this.engine) this.engine.st.gear = Math.max(0, g - 1); }

  // the bus other players' engine voices play into (Engines volume) — null before the first input
  get engineBus() { return this.mixer?.engines || null; }

  setVolumes(v) {
    this.volumes = sanitizeSound({ ...this.volumes, ...v }); saveSound(this.volumes);
    this.mixer?.set(this.volumes);
    this.radio?.setVolume(this.volumes.radio ?? .65);
  }

  view(inside, paused) {
    if (this.cabin && this.inside !== inside) {
      this.inside = inside;
      this.cabin.frequency.setTargetAtTime(inside ? 1250 : 20000, this.ctx.currentTime, .055);
    }
    if (this.mixer && this.paused !== paused) {
      const level = (this.opts.volume ?? .55) * (paused ? .24 : 1);
      this.engineOut.gain.setTargetAtTime(level, this.ctx.currentTime, .085);
      this.master.gain.setTargetAtTime(level, this.ctx.currentTime, .085);
    }
    this.paused = paused;
    this.radio?.play(!paused && !document.hidden);
  }

  async cycleRadio() {
    if (!this.mixer || this.tuning) return;
    if (!this.radio) {
      this.tuning = true;
      try {
        const { createRadio } = await import('./audio/radio.js');
        this.radio = createRadio(this.ctx, this.mixer.master);
        this.radio.setVolume(this.volumes.radio ?? .65);
      } catch (error) {
        console.warn('Radio unavailable', error);
        return;
      } finally { this.tuning = false; }
    }
    this.radio.cycle(!this.paused && !document.hidden);
  }

  start() {
    if (this.ctx) { if (!globalThis.document?.hidden) this.ctx.resume(); return; }
    let ctx;
    try { ctx = this.opts.ctx || new AudioContext(); } catch { return; }
    this.ctx = ctx;
    if (!this.opts.ctx && globalThis.document) {
      this.unbindMenu = bindMenuSounds(document, this);
      this.visibility = () => {
        if (document.hidden) { this.radio?.play(false); ctx.suspend(); }
        else if (!document.body.classList.contains('stage-open')) ctx.resume();
      };
      document.addEventListener('visibilitychange', this.visibility);
      if (document.hidden) this.visibility();
    }
    let engOut = this.opts.out, fxOut = this.opts.out;
    if (!engOut) { this.mixer = mixerFor(ctx); this.mixer.set(this.volumes); engOut = this.mixer.engines; fxOut = this.mixer.effects; }
    const level = (this.opts.volume ?? .55) * (this.paused ? .24 : 1);
    const master = ctx.createGain(); master.gain.value = level; master.connect(fxOut);
    this.master = master;
    this.engineOut = ctx.createGain(); this.engineOut.gain.value = level; this.engineOut.connect(engOut);
    // Muffle only the local motor in first person. Remote engines retain their spatial mix.
    if (this.mixer) {
      this.cabin = ctx.createBiquadFilter();
      this.cabin.type = 'lowpass'; this.cabin.Q.value = -3;
      this.cabin.frequency.value = 20000;
      this.cabin.connect(this.engineOut);
    }
    this.engine = new EngineVoice(ctx, this.cabin || this.engineOut);
    this.effects = new EffectsAudio(ctx, master, { remote: this.opts.remote, volume: this.opts.effectsVolume ?? 1 });
  }

  menu(name = 'select') {
    if (!this.mixer || this.ctx.currentTime - this.menuAt < .055) return;
    this.menuAt = this.ctx.currentTime;
    playCue(this.ctx, this.mixer.effects, name);
  }

  raceCue(name) { playCue(this.ctx, this.mixer?.effects, name); }

  weapon(kind, level) {
    if (!this.ctx) return;
    this.weapons ||= new this.WeaponAudio(this.ctx, this.master);
    this.weapons.shot(kind, level);
  }

  // silence for good (another player's engine that is no longer needed); start() builds it again
  stop() {
    if (!this.ctx) return;
    if (this.visibility) document.removeEventListener('visibilitychange', this.visibility);
    this.unbindMenu?.(); this.unbindMenu = null;
    this.radio?.play(false);
    for (const s of this.sources) try { s.stop(); } catch {}
    this.weapons?.stop(); this.weapons = null;
    this.engine?.stop(); this.engine = null;
    this.effects?.stop(); this.effects = null;
    this.menuAt = -Infinity; this.inside = false;
    this.master.disconnect(); this.engineOut.disconnect(); this.sources = []; this.ctx = null;
  }

  update(car, input, dt, weather = {}) {
    if (!this.ctx) return;
    this.effects.update(car, dt, weather);
    if (car.glide?.active) input = GLIDING;            // flying: W/S pitch the wing, the engine just idles
    this.engine.update(car, input, dt, car.vel.length() * 3.6);
  }
}
