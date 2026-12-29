// Settings → Graphics: Auto (default), Low, Medium, High, Ultra. Pure data and rules, no three.js or DOM (Node tests import
// it: tools/graphics_unit_test.mjs). graphicsapply.js puts a level on the renderer, sun, fog, camera, world and effects.
// High is the game as it was before this setting existed; Ultra is only ever chosen by the player.
export const GRAPHICS_KEY = 'yr-graphics-2';
export const LEVELS = ['low', 'medium', 'high', 'ultra'];
export const AUTO_LEVELS = ['low', 'medium', 'high'];      // what Auto may pick
export const MODES = ['auto', ...LEVELS];
export const LEVEL_NAMES = { auto: 'Auto', low: 'Low', medium: 'Medium', high: 'High', ultra: 'Ultra' };

// view: fog near/far and camera far; load: tile load radius; terrain: terrain detail-level distances;
// treeNear: full trees inside (m), treeFar: no trees past (m); props / scenery / campusItems: radius factors;
// townNear / townFar: town building ranges; campusNear: detailed campus buildings inside (m);
// shadow: sun shadow map size (0 = no shadows); water: animated ripples; particles: smoke / dust / spray pool size; effectCaps: GPU pools and skid ribbon;
// maxPixels: the drawing buffer's size limit (never under High's ratio); anisotropy: texture filtering of ground and roads
// at a flat angle (0 = as built, graphicsapply.js); load stays 1 on Ultra: look-ahead + load radius must fit world.js DROP_R;
// terrain stays 1 too: only the coarser ground levels are lowered under roads, finer ones far away show through them
// farShadow / farShadowRadius: the coarse shadow picture beyond the sharp one, px and m (farshadows.js; 0 = none);
// headlights: beam reach and strength factors (the light itself always stays: removing it recompiles every material)
export const GRAPHICS = {
  ultra: { pixelCap: 2, maxPixels: 3840 * 2160, view: 1, load: 1, terrain: 1, treeNear: 700, treeFar: Infinity, props: 2, scenery: 1.6, campusItems: 2,
    townNear: 1.8, townFar: 1.4, campusNear: 500, shadow: 4096, farShadow: 4096, farShadowRadius: 900, anisotropy: 16, water: true, particles: 900, effectCaps: { puffs: 900, chips: 420, marks: 12000, discs: 64 }, headlights: { range: 1, power: 1 } },
  high: { pixelCap: 1.5, view: 1, load: 1, terrain: 1, treeNear: 420, treeFar: Infinity, props: 1, scenery: 1, campusItems: 1,
    townNear: 1, townFar: 1, campusNear: 250, shadow: 2048, farShadow: 2048, farShadowRadius: 600, water: true, particles: 900, effectCaps: { puffs: 900, chips: 420, marks: 12000, discs: 64 }, headlights: { range: 1, power: 1 } },
  medium: { pixelCap: 1.25, view: 0.8, load: 1, terrain: 1, treeNear: 300, treeFar: Infinity, props: 1, scenery: 1, campusItems: 1,
    townNear: 1, townFar: 0.8, campusNear: 250, shadow: 1024, farShadow: 1024, farShadowRadius: 420, water: true, particles: 600, effectCaps: { puffs: 600, chips: 280, marks: 8000, discs: 48 }, headlights: { range: 1, power: 1 } },
  low: { pixelCap: 1, view: 0.6, load: 0.7, terrain: 0.75, treeNear: 250, treeFar: 600, props: 0.6, scenery: 0.5, campusItems: 0.6,
    townNear: 0.65, townFar: 0.6, campusNear: 150, shadow: 0, farShadow: 0, farShadowRadius: 0, water: false, particles: 300, effectCaps: { puffs: 300, chips: 140, marks: 4000, discs: 32 }, headlights: { range: 0.8, power: 0.9 } },
};
// Phones and tablets: every level loads ground less far, lets it go sooner (keep: m past where it is loaded, world.js) and has
// no distant shadow picture, so the browser does not close the page for its memory; and never more than 1.5 pixels per point.
// Each level's own numbers stay where they are smaller. roadNear: markings and full detail inside (m from a block of roads);
// roadFar: past it the road is only in the ground's picture; paint: past treeFar the ground shows the picture with the
// trees painted on it (aerialpaint.js), so woods do not turn into bare grass; lite: small meshes, freed once uploaded (world.js)
export const PHONE = { load: 0.7, keep: 350, farShadow: 0, farShadowRadius: 0, pixelCap: 1.5, shadow: 1024 };
const PHONE_LEVELS = {
  weak: { treeNear: 35, treeFar: 350, terrain: 0.5, townNear: 0.3, townFar: 0.4, roadNear: 40, roadFar: 300 },
  low: { treeNear: 60, treeFar: 500, terrain: 0.6, townNear: 0.4, townFar: 0.5, roadNear: 60, roadFar: 450 },
  medium: { treeNear: 90, treeFar: 750, terrain: 0.62, townNear: 0.55, townFar: 0.8, roadNear: 110, roadFar: 750 },
  high: { treeNear: 160, treeFar: 1000, roadNear: 200, roadFar: 1000 },
  ultra: { treeNear: 260, treeFar: 1200, roadNear: 350, roadFar: 1200 },
};
export const WEAK_PIXEL_RATIO = 0.85;     // Low on a very weak device
export const MIN_CAMERA_FAR = 1600;       // the sun / moon discs sit 1500 m out (atmosphere.js)

// one level's numbers for this screen: pixelRatio from the device's devicePixelRatio
// (and the window's CSS size, for maxPixels)
export function graphicsFor(level, { dpr = 1, weak = false, width = 0, height = 0, mobile = false } = {}) {
  let p = GRAPHICS[LEVELS.includes(level) ? level : 'high'];
  if (mobile) {
    p = { ...p, lite: true, paint: true };
    for (const [k, v] of Object.entries({ ...PHONE, ...(weak && level === 'low' ? PHONE_LEVELS.weak : PHONE_LEVELS[level] || PHONE_LEVELS.high) })) p[k] = Math.min(p[k] ?? Infinity, v);
  }
  const ratio = Number.isFinite(dpr) && dpr > 0 ? dpr : 1;
  let pixelRatio = level === 'low' ? (weak ? WEAK_PIXEL_RATIO : 1) : Math.min(ratio, p.pixelCap);
  if (p.maxPixels && width * height > 0) pixelRatio = Math.max(Math.min(pixelRatio, GRAPHICS.high.pixelCap), Math.min(pixelRatio, Math.sqrt(p.maxPixels / (width * height))));
  return { level: LEVELS.includes(level) ? level : 'high', ...p, pixelRatio };
}

// before anything is measured: a guess from the CPU cores (and a phone / tablet)
export function hardwareGuess({ cores = 0, mobile = false } = {}) {
  if (cores > 0 && cores <= 2) return 'low';
  if ((cores > 0 && cores <= 4) || mobile) return 'medium';
  return 'high';
}

// Auto's pick after ~5 s of play at `level` (fps = 1000 / median frame ms): far too slow → Low; slow → one level
// down; smooth with the display's full rate → one level up (High at most); else stay. weak = Low at a pixel ratio under 1.
export const AUTO_FPS = { low: 30, down: 48, up: 57, weak: 24 };
export function autoPick({ level, fps, cores = 0, mobile = false } = {}) {
  const start = AUTO_LEVELS.includes(level) ? level : hardwareGuess({ cores, mobile });
  if (!(fps > 0) || !Number.isFinite(fps)) return { level: start, weak: false };
  let i = AUTO_LEVELS.indexOf(start);
  if (fps < AUTO_FPS.low) i = 0;
  else if (fps < AUTO_FPS.down) i = Math.max(0, i - 1);
  else if (fps >= AUTO_FPS.up && i < AUTO_LEVELS.length - 1 && !mobile) i++;
  const weak = i === 0 && (fps < AUTO_FPS.weak || (cores > 0 && cores <= 2));
  return { level: AUTO_LEVELS[i], weak };
}

// Frame intervals while playing; done after `seconds` of them. Gaps over maxGap (a held frame, a hidden tab) and
// frames while not playing are left out. fps = 1000 / median interval.
export function createFpsMeter({ seconds = 5, maxGap = 250 } = {}) {
  const samples = []; let total = 0;
  return {
    add(ms) {
      if (!(ms > 0) || ms > maxGap) return false;
      samples.push(ms); total += ms;
      return total >= seconds * 1000;
    },
    get done() { return total >= seconds * 1000; },
    get seconds() { return total / 1000; },
    result() {
      if (!samples.length) return { fps: 0, median: 0, p90: 0, n: 0 };
      const s = samples.slice().sort((a, b) => a - b), at = p => s[Math.min(s.length - 1, Math.floor((s.length - 1) * p))];
      const median = at(0.5);
      return { fps: 1000 / median, median, p90: at(0.9), n: s.length };
    },
  };
}

// After that first pick Auto keeps an eye on the game: a level that stays too much for the computer is left, one step
// down, never up again (only "Measure again" does that), so it cannot go back and forth. A window counts against the
// level when frames are slow, or, above Medium, when automatic resolution has to keep the picture soft; a good window
// counts double for it. A hitch, loading, menus and a hidden tab count for nothing.
export const STRAIN = { windowMs: 5000, need: 9, slowMs: 20, softScale: 0.8, settleMs: 10000, maxGap: 250, trim: 0.05 };
export function createStrain(options = {}) {
  const o = { ...STRAIN, ...options }, samples = new Float64Array(1500);
  let n = 0, total = 0, score = 0, settle = o.settleMs;
  const clear = () => { n = total = 0; };
  return {
    // one frame of real play: its interval, the level, and automatic resolution's scale
    add(ms, level, scale = 1) {
      if (!(ms > 0) || ms > o.maxGap) return;
      if (settle > 0) { settle -= ms; return; }
      samples[n++] = ms; total += ms;
      if (total < o.windowMs && n < samples.length) return;
      const s = samples.subarray(0, n).sort(), keep = Math.max(1, n - Math.ceil(n * o.trim));
      let sum = 0; for (let i = 0; i < keep; i++) sum += s[i];
      const strained = sum / keep > o.slowMs || (level === 'high' && scale <= o.softScale);
      score = strained ? Math.min(o.need, score + 1) : Math.max(0, score - 2);
      clear();
    },
    pause: clear,                             // a menu or a race's loading: the window starts over, the score stays
    reset() { clear(); score = 0; settle = o.settleMs; },
    get ripe() { return score >= o.need; },
  };
}
// Phones: one ladder in place of the first measurement, automatic resolution and the watch above. It starts at the top (or
// where it was left), goes down a rung after a few seconds of slow play, and never up again (only "Measure again" does
// that). The last rung draws at an even 30 a second instead of an uneven 35 to 50.
// A phone in Low Power Mode shows 30 a second whatever is drawn: that is seen on the start map, where next to nothing is
// drawn (idle), or, if switched on later, by frames that stay at exactly 30 all the way down: then it goes back to where it was.
export const RUNGS = [{ level: 'medium', scale: 1 }, { level: 'medium', scale: 0.8 }, { level: 'low', scale: 1 }, { level: 'low', weak: true, scale: 1 }, { level: 'low', weak: true, scale: 1, half: true }];
export const LADDER = { windowMs: 1500, runs: 2, settleMs: 2000, resumeMs: 700, maxGap: 250, trim: 0.1, slowMs: 18.8, cappedMs: 38, idleFrames: 40 };
export function createLadder(start = 0, options = {}) {
  const o = { ...LADDER, ...options }, last = RUNGS.length - 1, frames = new Float64Array(600), idles = [];
  let rung = Math.min(Math.max(0, start), last - 1), n = 0, total = 0, runs = 0, settle = o.settleMs, capped = false, open = false, from = -1, steady = true, lifted = 0;
  const clear = () => { n = total = 0; };
  const go = to => { rung = to; runs = 0; settle = o.settleMs; clear(); return true; };
  return {
    get rung() { return rung; }, get capped() { return capped; },
    get half() { return !!RUNGS[rung].half; },
    // a frame in which the 3D view is not drawn (the start map): the screen's own rhythm. The quick ones count, loading makes others late
    idle(ms) {
      if (!(ms > 4) || ms > o.maxGap) return;
      idles.push(ms); if (idles.length < o.idleFrames) return;
      const s = idles.splice(0).sort((a, b) => a - b), quick = s[Math.floor(s.length * 0.25)], early = s[Math.floor(s.length * 0.1)];
      if (quick < 25) { open = true; capped = false; } else if (early > 30 && quick < 36) { open = false; capped = true; }
    },
    pause() { clear(); settle = Math.max(settle, o.resumeMs); },
    // one frame of play; true when the rung has changed
    add(ms) {
      if (!(ms > 0) || ms > o.maxGap) return false;
      if (settle > 0) { settle -= ms; return false; }
      frames[n++] = ms; total += ms;
      if (total < o.windowMs && n < frames.length) return false;
      const s = frames.subarray(0, n).sort(), keep = Math.max(1, n - Math.ceil(n * o.trim)); let sum = 0; for (let i = 0; i < keep; i++) sum += s[i];
      const mean = sum / keep, even = s[Math.floor(n * 0.1)] > 30 && s[Math.floor((n - 1) * 0.85)] < 36.5;
      clear();
      if (RUNGS[rung].half) return false;
      if (capped && mean < 25) { if (++lifted >= o.runs) { capped = false; lifted = 0; } } else lifted = 0;    // Low Power Mode is off again
      if (mean <= (capped ? o.cappedMs : o.slowMs)) { runs = 0; if (!capped) from = -1; return false; }
      if (++runs < o.runs) return false;
      if (from < 0) { from = rung; steady = true; }
      steady &&= even;
      // exactly 30 however little is drawn: the phone's own limit. Without a look at the idle screen one rung is enough to tell
      if (steady && !capped && (rung === last - 1 || (!open && rung > from))) { capped = true; const back = from; from = -1; return back !== rung && go(back); }
      if (rung < last - 1) return go(rung + 1);
      return !capped && mean < 33 ? go(last) : false;       // slower than 30 anyway: holding frames back would not help
    },
  };
}
export const levelBelow = level => AUTO_LEVELS[AUTO_LEVELS.indexOf(level) - 1] || null;

// saved per browser: { mode, auto: { level, weak, fps } | null, autoResolution } (auto = Auto's last measured pick;
// lowered: it stepped down later because the game stayed slow;
// autoResolution is on unless switched off, also for settings saved before it existed)
export function cleanGraphics(raw) {
  const mode = MODES.includes(raw?.mode) ? raw.mode : 'auto';
  const a = raw?.auto;
  const auto = a && AUTO_LEVELS.includes(a.level) ? { level: a.level, weak: a.weak === true, fps: Number.isFinite(a.fps) ? Math.round(a.fps) : 0, ...(a.lowered === true && { lowered: true }), ...(a.rung > 0 && a.rung < RUNGS.length && { rung: Math.floor(a.rung) }) } : null;
  return { mode, auto, autoResolution: raw?.autoResolution !== false };
}
// look: the detailed look (look/look.js) costs more, so what Auto measured in one look says nothing about the other. Its pick
// has a place of its own; the chosen level and automatic resolution are shared.
const read = (storage, key) => { try { return JSON.parse(storage?.getItem(key) || 'null'); } catch { return null; } };
export function loadGraphics(storage, look = '') {
  const own = cleanGraphics(read(storage, GRAPHICS_KEY)); return look ? cleanGraphics({ ...own, auto: read(storage, `${GRAPHICS_KEY}-${look}`) }) : own;
}
export function saveGraphics(storage, state, look = '') {
  const clean = cleanGraphics(state), own = look ? { ...clean, auto: cleanGraphics(read(storage, GRAPHICS_KEY)).auto } : clean;
  try { storage?.setItem(GRAPHICS_KEY, JSON.stringify(own)); if (look) storage?.setItem(`${GRAPHICS_KEY}-${look}`, JSON.stringify(clean.auto)); } catch {}
}
