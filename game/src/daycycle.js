// Day/night clock, look keyframes and random showers: pure numbers, no three.js or DOM (tools/daynight_test.mjs).
// atmosphere.js applies the result to the scene. Times are seconds into the cycle; a new clock starts at clear midday (minute 9).
export const ATMOSPHERE_PRESETS = [
  { id: 'midday', name: 'Clear midday', sky: '#94c2e6', fog: '#bdd6e5', zenith: '#3f82c4', glow: '#fff1cf', shine: .55, near: 250, far: 1500, sun: '#fff1d6', power: 2.4, hemi: '#dfefff', ground: '#4a5a3a', ambient: 1.4, direction: [-0.45, .8, .35], night: 0 },
  { id: 'golden', name: 'Golden hour', sky: '#dcb9a6', fog: '#e8b690', zenith: '#6c8bb8', glow: '#ffc168', shine: .95, near: 320, far: 1800, sun: '#ffbd79', power: 2.9, hemi: '#e6c6af', ground: '#5d5143', ambient: 1.05, direction: [-.8, .32, .4], night: 0 },
  { id: 'morning', name: 'Misty morning', sky: '#ccd4d3', fog: '#d4d9d5', zenith: '#97b3c6', glow: '#ffe6b8', shine: .5, near: 42, far: 715, sun: '#ffe8c4', power: 1.13, hemi: '#dae4e0', ground: '#657064', ambient: 1.5, direction: [.72, .4, -.4], night: 0 },
  { id: 'dusk', name: 'Rose dusk', sky: '#8b7ca6', fog: '#cf9391', zenith: '#363e74', glow: '#ff8746', shine: 1, near: 220, far: 1300, sun: '#ffaf96', power: 1.1, hemi: '#b7bddc', ground: '#49495a', ambient: 1.25, direction: [-.9, .22, .3], night: .6 },
  { id: 'rain', name: 'Valley rain', sky: '#acb5bb', fog: '#b1babc', zenith: '#59636e', glow: '#dfe8e8', shine: 0, near: 36, far: 810, sun: '#dae5e8', power: .38, hemi: '#d3dde6', ground: '#495153', ambient: 1.56, direction: [-.4, .8, .4], night: 0, wetness: .8 },
  { id: 'night', name: 'Moonlit night', sky: '#141e38', fog: '#26344f', zenith: '#070c1d', glow: '#8ba6de', shine: .3, near: 180, far: 1050, sun: '#c4d7ff', power: .7, hemi: '#a4b9e3', ground: '#343b48', ambient: .95, direction: [.4, .7, -.5], night: 1 },
];

// Rain's two harder brothers, laid over the time of day the same way
const WEATHER_LOOKS = [
  { id: 'snow', sky: '#c8d2d9', fog: '#d2dadf', zenith: '#9caaba', glow: '#ffffff', shine: 0, near: 48, far: 710, sun: '#eef2f8', power: .48, hemi: '#e6edf5', ground: '#919da9', ambient: 1.62, night: 0, wetness: 0 },
  { id: 'storm', sky: '#788795', fog: '#829096', zenith: '#263341', glow: '#dfe8e8', shine: 0, near: 32, far: 680, sun: '#cbd8de', power: .26, hemi: '#aebfc6', ground: '#39443e', ambient: 1.3, night: 0, wetness: .8 },
  { id: 'cloudy', sky: '#b3bdc6', fog: '#c1cad1', zenith: '#8b98a4', glow: '#ffffff', shine: 0, near: 200, far: 1500, sun: '#eef1f4', power: .9, hemi: '#dde5ec', ground: '#4b5641', ambient: 1.5, night: 0, wetness: 0 },
  // a misty morning seen from over the clouds: the mist stays below
  { id: 'over', sky: '#a9c6e2', fog: '#f1d6be', zenith: '#5686bd', glow: '#ffd79c', shine: .85, near: 250, far: 1500, sun: '#ffdcae', power: 2.6, hemi: '#dce6f2', ground: '#5b5f5c', ambient: 1.2, night: 0, wetness: 0 },
  // within the clouds: nothing but white a few vehicle lengths away
  { id: 'inside', sky: '#e9edf0', fog: '#e9edf0', zenith: '#e9edf0', glow: '#ffffff', shine: 0, near: 8, far: 220, sun: '#f4f6f8', power: .45, hemi: '#eef2f5', ground: '#c3cbd1', ambient: 1.9, night: 0, wetness: 0 },
];

// ---- every timing constant of the cycle (minutes of real time at speed 1)
export const MINUTE = 60;
export const PHASES = [
  { id: 'morning', name: 'Morning', minutes: 5 },
  { id: 'day', name: 'Day', minutes: 20 },
  { id: 'dusk', name: 'Dusk', minutes: 5 },
  { id: 'night', name: 'Night', minutes: 20 },
];
export const CYCLE = PHASES.reduce((s, p) => s + p.minutes, 0) * MINUTE;      // 50 min
// Looks along the cycle; between two keys the look blends with a smoothstep (no jumps). The last key blends back
// into the first (night → morning).
export const LOOK_KEYS = [
  [0, 'morning'], [3, 'morning'],          // morning: misty
  [9, 'midday'], [21, 'midday'],           // day
  [25, 'golden'], [26.5, 'golden'],        // dusk: golden hour into rose dusk
  [29, 'dusk'], [30.5, 'dusk'],
  [33, 'night'], [46.5, 'night'],          // night, then dawn into the next morning
];
// "Time now" in Settings jumps here (where that phase's look is at its fullest)
export const JUMPS = { morning: 0, day: 9, dusk: 25, night: 33 };
// Sun and moon arcs: rise in the east (+x) at `rise`, highest leaning south (+z) by `tilt`, set in the west at `set`
export const SUN = { rise: -4, set: 31, tilt: .52 };
export const MOON = { rise: 28, set: 49, tilt: .7 };
// how much the directional light comes from the moon rather than the sun (blended like the looks)
export const MOON_LIGHT = [[30.5, 0], [33, 1], [46.5, 1], [49.5, 0]];
export const LIGHT_MIN_Y = .22;            // the light never comes lower than this (long shadows stay readable)
// Random showers (cycle-clock time): the next starts 30–60 min after the last ended and lasts 3–8 min
export const WEATHER = { gap: [30, 60], length: [3, 8], fade: 30 };
export const WEATHER_MODES = ['random', 'clear', 'cloudy', 'rain', 'snow', 'storm'];
export const SEASON_IDS = ['spring', 'summer', 'autumn', 'winter'];
// what a random shower brings: snow in winter, otherwise a thunderstorm every STORM_EVERY-th time, else rain
export const STORM_EVERY = 3;
// The cloud cover starts to build this many cycle-clock minutes before a random shower
export const OVERCAST_LEAD = 4;
// Between two showers there is also a cloudy spell without rain, most times: its share, start (as a part of the gap) and length
export const CLOUDY = { chance: .7, start: [.12, .42], length: [6, 11] };
// Seconds the cover takes from nothing to closed and back: when chosen or already raining, and on the cycle clock by itself
export const COVER_TIME = { chosen: 25, random: 200 };
const SHOWER_CHANGE = 10;        // s from one kind of shower's look to another's

const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;
const smooth = f => f * f * (3 - 2 * f);
export const wrapTime = t => ((t % CYCLE) + CYCLE) % CYCLE;

// sRGB hex → linear rgb, as three.js Color.set does with colour management on
function linear(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [n >> 16, (n >> 8) & 255, n & 255].map(c => { c /= 255; return c < 0.04045 ? c * 0.0773993808 : Math.pow(c * 0.9478672986 + 0.0521327014, 2.4); });
}
const COLORS = ['sky', 'fog', 'sun', 'hemi', 'ground', 'zenith', 'glow'], NUMBERS = ['near', 'far', 'power', 'ambient', 'night', 'wetness', 'shine'];
export function makeLook() { const o = {}; for (const k of COLORS) o[k] = [0, 0, 0]; for (const k of NUMBERS) o[k] = 0; return o; }
const LOOKS = {};
for (const p of [...ATMOSPHERE_PRESETS, ...WEATHER_LOOKS]) { const o = makeLook(); for (const k of COLORS) o[k] = linear(p[k]); for (const k of NUMBERS) o[k] = p[k] || 0; LOOKS[p.id] = o; }
const lum = c => c[0] * .2126 + c[1] * .7152 + c[2] * .0722;

export function blendLook(a, b, f, out) {
  for (const k of COLORS) { const x = a[k], y = b[k], o = out[k]; o[0] = x[0] + (y[0] - x[0]) * f; o[1] = x[1] + (y[1] - x[1]) * f; o[2] = x[2] + (y[2] - x[2]) * f; }
  for (const k of NUMBERS) out[k] = a[k] + (b[k] - a[k]) * f;
  return out;
}
export function fixedLook(id, out = makeLook()) { return blendLook(LOOKS[id] || LOOKS.midday, LOOKS[id] || LOOKS.midday, 0, out); }
const isPreset = id => ATMOSPHERE_PRESETS.some(p => p.id === id);

// piecewise smoothstep through [minute, value] keys that wrap around the cycle; returns [i, j, f]
const seg = [0, 0, 0];
function segment(keys, t) {
  const m = wrapTime(t) / MINUTE, n = keys.length;
  for (let i = 0; i < n; i++) {
    const a = keys[i][0], b = i + 1 < n ? keys[i + 1][0] : keys[0][0] + CYCLE / MINUTE;
    const mm = m < keys[0][0] ? m + CYCLE / MINUTE : m;
    if (mm >= a && mm < b) { seg[0] = i; seg[1] = (i + 1) % n; seg[2] = smooth((mm - a) / (b - a)); return seg; }
  }
  seg[0] = seg[1] = 0; seg[2] = 0; return seg;
}
export function lookAt(t, out = makeLook()) {
  const [i, j, f] = segment(LOOK_KEYS, t);
  return blendLook(LOOKS[LOOK_KEYS[i][1]], LOOKS[LOOK_KEYS[j][1]], f, out);
}
// how much of the look at time t is the given preset (0..1; clouds.js: misty-morning mist banks)
export function lookWeight(t, id) {
  const [i, j, f] = segment(LOOK_KEYS, t);
  return (LOOK_KEYS[i][1] === id ? 1 - f : 0) + (LOOK_KEYS[j][1] === id ? f : 0);
}
// Valley rain over whatever time it is: at full rain in daylight the look is the rain preset; at night its colours
// and light are dimmed as much as the time's own are below midday's.
export function rainOver(look, r, out = look, kind = 'rain') {
  const rain = LOOKS[kind] || LOOKS.rain, day = LOOKS.midday;
  for (const k of COLORS) {
    const s = Math.min(1, lum(look[k]) / lum(day[k])) * r, c = look[k], w = rain[k], o = out[k];
    o[0] = c[0] + (w[0] * s - c[0] * r); o[1] = c[1] + (w[1] * s - c[1] * r); o[2] = c[2] + (w[2] * s - c[2] * r);
  }
  out.near = look.near + (rain.near - look.near) * r; out.far = look.far + (rain.far - look.far) * r;
  out.power = look.power + (rain.power * Math.min(1, look.power / day.power) - look.power) * r;
  out.ambient = look.ambient + (rain.ambient * Math.min(1, look.ambient / day.ambient) - look.ambient) * r;
  out.night = look.night; out.shine = look.shine * (1 - r); out.wetness = rain.wetness * r;
  return out;
}

// unit direction toward a sun / moon body at time t (below the horizon outside rise..set)
export function arcDir(t, body, out = [0, 0, 0]) {
  const span = (body.set - body.rise) * MINUTE, u = wrapTime(t - body.rise * MINUTE) / span;
  const a = u <= 1 ? u * Math.PI : Math.PI + (u - 1) / (CYCLE / span - 1) * Math.PI;
  const s = Math.sin(a);
  out[0] = Math.cos(a); out[1] = s * Math.cos(body.tilt); out[2] = s * Math.sin(body.tilt);
  return out;
}
function liftTo(d, minY) {
  if (d[1] >= minY) return d;
  const h = Math.hypot(d[0], d[2]) || 1, k = Math.sqrt(1 - minY * minY) / h;
  d[0] *= k; d[1] = minY; d[2] *= k; return d;
}
const _sun = [0, 0, 0], _moon = [0, 0, 0];
export function moonWeight(t) { const [i, j, f] = segment(MOON_LIGHT, t); return MOON_LIGHT[i][1] + (MOON_LIGHT[j][1] - MOON_LIGHT[i][1]) * f; }
// while the light swings from the sun to the moon (or back) it fades to this much, so shadows don't sweep visibly
export const HANDOFF_DIM = .35;
export const handoffDim = t => { const w = moonWeight(t); return 1 - (1 - HANDOFF_DIM) * 4 * w * (1 - w); };
// the directional light: the sun by day, the moon by night, never below LIGHT_MIN_Y
export function lightDir(t, out = [0, 0, 0]) {
  liftTo(arcDir(t, SUN, _sun), LIGHT_MIN_Y); liftTo(arcDir(t, MOON, _moon), LIGHT_MIN_Y);
  const w = moonWeight(t);
  for (let k = 0; k < 3; k++) out[k] = _sun[k] + (_moon[k] - _sun[k]) * w;
  const l = Math.hypot(out[0], out[1], out[2]); out[0] /= l; out[1] /= l; out[2] /= l;
  return out;
}
export function phaseAt(t) {
  let m = wrapTime(t) / MINUTE;
  for (const p of PHASES) { if (m < p.minutes) return p.id; m -= p.minutes; }
  return PHASES[0].id;
}

// Park–Miller generator: the same seed gives the same showers
export function createRng(seed = 1) {
  let s = Math.floor(Math.abs(seed)) % 2147483646 + 1;
  return () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
}
// Shower scheduler on the cycle clock (seconds). level fades toward the target over WEATHER.fade seconds.
export function createShowers({ seed = 1 } = {}) {
  const rng = createRng(seed), pick = ([a, b]) => (a + (b - a) * rng()) * MINUTE;
  const other = createRng(seed + 7717), part = ([a, b]) => a + (b - a) * other();      // its own numbers: the showers stay as they were
  let elapsed = 0, start = pick(WEATHER.gap), end = start + pick(WEATHER.length), count = 1, dull = [0, 0];
  const spell = from => { const some = other() < CLOUDY.chance, at = from + (start - from) * part(CLOUDY.start); dull = [at, at + (some ? part(CLOUDY.length) * MINUTE : 0)]; };
  spell(0);
  return {
    get cloudy() { return elapsed >= dull[0] && elapsed < dull[1]; },
    get spell() { return { start: dull[0], end: dull[1] }; },
    get raining() { return elapsed >= start && elapsed < end; },
    get next() { return { start, end }; },
    get elapsed() { return elapsed; },
    get count() { return count; },            // 1 = the first shower (or the wait for it)
    update(dt) {
      elapsed += dt;
      while (elapsed >= end) { const from = end; start = end + pick(WEATHER.gap); end = start + pick(WEATHER.length); count++; spell(from); }
    },
  };
}

// The whole state: player settings (cycle on/off, the fixed look, weather), the clock, showers, and while a guest
// follows the multiplayer host, the host's settings and clock. update(dt) fills `out` for atmosphere.js.
export const DEFAULT_SETTINGS = { cycle: true, look: 'midday', weather: 'random', season: 'summer' };
export function cleanSettings(s, base = DEFAULT_SETTINGS) {
  const clean = {
    cycle: typeof s?.cycle === 'boolean' ? s.cycle : base.cycle,
    look: isPreset(s?.look) ? s.look : base.look,
    weather: WEATHER_MODES.includes(s?.weather) ? s.weather : base.weather,
    season: SEASON_IDS.includes(s?.season) ? s.season : base.season || DEFAULT_SETTINGS.season,
  };
  // only in winter: the weather to go back to when it ends
  const before = [s?.before, base.before].find(w => WEATHER_MODES.includes(w));
  if (clean.season === 'winter' && before) clean.before = before;
  return clean;
}
// What a player's choice makes of their settings. Choosing Winter (again) starts snow unless a weather comes with it;
// leaving it brings back the weather from before. A fixed look in winter has weather of its own: Valley rain rains.
function choose(next, own) {
  const s = cleanSettings(next, own), weather = WEATHER_MODES.includes(next?.weather);
  if (s.season === 'winter') {
    if (own.season !== 'winter') s.before = own.weather;
    if (next.season === 'winter' && !weather) s.weather = 'snow';
    else if (next.look === 'rain' && !s.cycle && !weather) s.weather = 'rain';
  } else if (own.season === 'winter' && own.before && !weather) s.weather = own.before;
  return s;
}
export function createDayCycle({ settings = DEFAULT_SETTINGS, seed = 1, speed = 1 } = {}) {
  let own = cleanSettings(settings), host = null, time = JUMPS.day * MINUTE, level = 0, jumps = 0, correction = 0, hostRaining = false, hostCloudy = false, hostKind = 'rain', kind = 'rain', ownSpeed = speed;
  const showers = createShowers({ seed });
  let cover = 0, above = 0, white = 0, sheet = true;
  const shown = { rain: 0, snow: 0, storm: 0 }, clear = makeLook(), under = makeLook(), other = makeLook(), inside = makeLook();
  // What the camera sees. rain, kind: the weather on the ground; look, stars, sunUp, moonUp, streaks and flakes (what falls
  // around the camera), thunder: from where the camera is (view()). cover: 0..1 how far the sky is closed (cloudcover.js), overcast
  // the same for clouds.js; belly, bellyDark: colours of its underside; mist: misty-morning share of the look.
  const out = { cover: 0, above: 0, white: 0, sheet: true, belly: [0, 0, 0], bellyDark: [0, 0, 0], wetCloud: 0, streaks: 0, flakes: 0, thunder: 0,
    look: makeLook(), light: [0, 0, 0], sun: [0, 0, 0], moon: [0, 0, 0], sunUp: 0, moonUp: 0, stars: 0, rain: 0, kind: 'rain', mist: 0, overcast: 0, discs: false, glow: [0, 1, 0], glowUp: 1 };   // glow: where the sky glows (sun or moon) and how much
  const current = () => host || own;
  // what falls: chosen, or by season and count for a random shower; it keeps its kind until it has faded out
  const kindNow = () => { const s = current(); return s.weather === 'snow' || s.weather === 'storm' ? s.weather : s.weather === 'rain' ? 'rain' : s.weather === 'cloudy' ? 'cloudy'
    : host ? hostKind : s.season === 'winter' ? 'snow' : showers.count % STORM_EVERY === 0 ? 'storm' : 'rain'; };
  const target = () => { const s = current(); return ['rain', 'snow', 'storm'].includes(s.weather) ? 1 : s.weather === 'clear' || s.weather === 'cloudy' ? 0 : host ? (hostRaining ? 1 : 0) : (showers.raining ? 1 : 0); };
  const rainLook = () => { const s = current(); return !s.cycle && s.look === 'rain'; };
  const falls = () => { const s = current(); return s.cycle || s.season === 'winter'; };        // a fixed look has weather only in winter
  // is the sky meant to be closed: any rain or snow, a cloudy day, the wait for a random shower
  function clouded() {
    const s = current();
    if (rainLook()) return 1;
    if (!falls() || s.weather === 'clear') return 0;
    if (s.weather !== 'random' || target() > 0) return 1;
    return (host ? hostCloudy : showers.cloudy || showers.next.start - showers.elapsed < OVERCAST_LEAD * MINUTE) ? 1 : 0;
  }
  function gather(dt, step) {
    const s = current(), want = clouded(), quick = s.weather !== 'random' || target() > 0 || !falls();
    const by = quick ? Math.max(dt, step) / COVER_TIME.chosen : step / COVER_TIME.random;
    cover = want > cover ? Math.min(want, cover + by) : Math.max(want, cover - by);
    const now = falls() ? level : 0, still = Math.max(dt, step) / SHOWER_CHANGE;
    for (const k in shown) {
      const w = k === kind ? now : 0;
      shown[k] = cover < .05 ? w : w > shown[k] ? Math.min(w, shown[k] + still) : Math.max(w, shown[k] - still);
    }
    // while one kind takes over from another the two never add up to more than one
    const sum = shown.rain + shown.snow + shown.storm; if (sum > 1) for (const k in shown) shown[k] /= sum;
  }
  function settle() { cover = clouded(); for (const k in shown) shown[k] = k === kind && falls() ? level : 0; }
  // Three looks of this moment: over the clouds, under them, and within
  function compute() {
    const s = current(), o = out, fixed = !s.cycle;
    if (target() > 0) kind = kindNow();
    o.kind = falls() && level > 0 || !fixed ? kind : 'rain';
    if (fixed) {
      const p = ATMOSPHERE_PRESETS.find(q => q.id === s.look), d = p.direction, l = Math.hypot(d[0], d[1], d[2]);
      fixedLook(rainLook() ? 'midday' : s.look, clear);
      o.light[0] = d[0] / l; o.light[1] = d[1] / l; o.light[2] = d[2] / l;
      o.sunUp = o.moonUp = 0; o.discs = false; o.stars = p.night >= .9 ? 1 : 0;
      o.mist = s.look === 'morning' ? 1 : 0;
      for (let k = 0; k < 3; k++) o.glow[k] = o.light[k]; o.glowUp = 1;
      o.rain = falls() && level > 0 ? level : rainLook() ? 1 : 0;
    } else {
      lookAt(time, clear); clear.power *= handoffDim(time);
      lightDir(time, o.light); arcDir(time, SUN, o.sun); arcDir(time, MOON, o.moon);
      const byMoon = moonWeight(time);
      for (let k = 0; k < 3; k++) o.glow[k] = byMoon > .5 ? o.moon[k] : o.sun[k];
      o.glowUp = Math.abs(1 - 2 * byMoon);            // gone while it moves over from the sun to the moon
      o.sunUp = clamp01((o.sun[1] + .04) / .1);
      o.moonUp = clamp01((o.moon[1] + .04) / .1) * (.25 + .75 * clamp01(clear.night / .6));
      o.stars = clamp01((clear.night - .6) / .4); o.rain = level; o.discs = true;
      o.mist = lookWeight(time, 'morning');
    }
    const L = o.look;
    blendLook(clear, clear, 0, L); o.cover = o.overcast = cover;
    o.above = above; o.white = white; o.sheet = sheet;
    o.wetCloud = o.streaks = o.flakes = o.thunder = 0;
    if (cover <= 0) return o;
    rainOver(clear, 1, under, 'cloudy');
    const steady = rainLook() && !(falls() && level > 0);
    const storm = steady ? 0 : shown.storm, snow = steady ? 0 : shown.snow, wet = steady ? 1 : shown.rain;
    let rest = wet + snow + storm;          // each laid over the ones before with the share it has once all are on
    for (const [id, w] of [['rain', wet], ['snow', snow], ['storm', storm]]) if (w > 0) { rest = Math.max(0, rest - w); blendLook(under, rainOver(clear, 1, other, id), Math.min(1, w / (1 - rest)), under); }
    // a trace of the hour's own colour in the grey: warm in the evening, blue at night, none by day
    const late = .4 * (1 - Math.min(1, lum(clear.sky) / lum(LOOKS.midday.sky)));
    if (late > 0) for (const c of ['sky', 'fog', 'zenith']) { const own = clear[c], grey = under[c], s = lum(grey) / Math.max(1e-6, lum(own)); for (let k = 0; k < 3; k++) grey[k] += (own[k] * s - grey[k]) * (c === 'fog' ? late : late * .45); }
    for (let k = 0; k < 3; k++) { o.belly[k] = under.sky[k]; o.bellyDark[k] = under.zenith[k]; }
    blendLook(clear, under, smooth(clamp01((cover - .2) / .7)), L);
    // out in the open sky the sun, moon and stars are back, and nothing falls
    const hidden = smooth(clamp01((cover - .5) / .3)) * (1 - above), seen = (1 - hidden) * (1 - white), low = smooth(clamp01((cover - .45) / .35)) * (1 - above);
    o.sunUp *= seen; o.moonUp *= seen; o.stars *= seen;
    o.wetCloud = (wet + storm + snow) * smooth(clamp01((cover - .45) / .35));
    o.streaks = (wet + storm) * low; o.flakes = snow * low; o.thunder = storm * smooth(clamp01((cover - .45) / .35));
    if (above > 0) blendLook(L, o.mist > 0 ? blendLook(clear, LOOKS.over, o.mist * smooth(clamp01((cover - .2) / .7)), other) : clear, above, L);
    if (white > 0) {
      rainOver(clear, 1, inside, 'inside');
      const deep = smooth(clamp01(above * 2.5));          // grey where it meets the underside
      for (let k = 0; k < 3; k++) inside.fog[k] = inside.sky[k] = inside.zenith[k] = under.fog[k] + (inside.fog[k] - under.fog[k]) * deep;
      inside.night = clear.night; blendLook(L, inside, white, L);
    }
    return o;
  }
  const api = {
    out,
    get time() { return time; },
    get speed() { return speed; },
    set speed(v) { speed = Number.isFinite(v) && v >= 0 ? Math.min(3600, v) : 1; },
    get phase() { return phaseAt(time); },
    get rain() { return level; },
    get cover() { return cover; },
    // where the camera is: above the clouds 0..1, in them 0..1 (cloudcover.js standing); layer false = no such layer here
    view(over = 0, within = 0, layer = true) { above = layer ? over : 0; white = layer ? within : 0; sheet = layer; },
    // the weather as it is after a while (pictures, tests)
    settle() { settle(); compute(); },
    get raining() { return target() > 0; },
    get season() { return current().season; },
    get settings() { return { ...current() }; },
    get own() { return { ...own }; },
    get following() { return !!host; },
    get showers() { return showers; },
    // player settings; a new weather choice counts at once on the ground, a shower from the scheduler fades; the sky fills
    // with clouds first (gather). A fixed look is there at once, clouds and all.
    set(next) {
      const { weather, cycle, look } = own; own = choose(next, own);
      if (!host && own.weather !== weather) { level = target(); if (level) kind = kindNow(); }
      if (!host && (own.cycle !== cycle || !own.cycle && own.look !== look)) settle();
      compute(); return api.settings;
    },
    // "Time now": a phase id from JUMPS, or seconds into the cycle (tests, tools/daynight_shots.mjs)
    jump(to) {
      const t = typeof to === 'number' ? to : Object.hasOwn(JUMPS, to) ? JUMPS[to] * MINUTE : NaN;
      if (!Number.isFinite(t)) return false;
      time = wrapTime(t); correction = 0; jumps++; compute(); return true;
    },
    update(dt) {
      dt = Number.isFinite(dt) ? Math.max(0, Math.min(1, dt)) : 0;
      const step = dt * speed;
      let fix = 0;
      if (host && correction) { fix = correction * Math.min(1, dt / 4); correction -= fix; }      // ease into the host's clock
      time = wrapTime(time + step + fix);
      showers.update(step);
      const want = target(), rate = step / WEATHER.fade;
      level = want > level ? Math.min(want, level + rate) : Math.max(want, level - rate);
      if (want > 0) kind = kindNow();
      gather(dt, step);
      return compute();
    },
    // multiplayer: what a host shares (changes trigger a send) and its clock (sent with it, and every so often)
    shared() { const s = current(); return { preset: s.look, cycle: s.cycle, weather: s.weather === 'snow' || s.weather === 'storm' ? 'rain' : s.weather === 'cloudy' ? 'clear' : s.weather, raining: target() > 0, jumps,
      season: s.season, falls: kindNow(), clouds: clouded() === 1 }; },         // older games know none of the three: they see rain, on roads just as slippery, and a clear sky for a cloudy one
    clock() { return { time: Math.round(time * 100) / 100, rain: Math.round(level * 1000) / 1000, cover: Math.round(cover * 1000) / 1000, speed }; },
    follow(state) {
      if (!state || typeof state !== 'object') return;
      const first = !host;
      if (first) ownSpeed = speed;
      // a host without the cycle (older build) sends just its preset: that fixed look
      host = cleanSettings({ cycle: state.cycle ?? false, look: state.preset, weather: state.weather === 'rain' && ['snow', 'storm'].includes(state.falls) || state.weather === 'clear' && state.falls === 'cloudy' ? state.falls : state.weather, season: state.season ?? 'summer' }, host || own); delete host.before;
      hostKind = ['snow', 'storm'].includes(state.falls) ? state.falls : 'rain';
      hostRaining = state.raining === true; hostCloudy = state.clouds === true;
      if (Number.isFinite(state.speed)) api.speed = state.speed;
      if (Number.isFinite(state.time)) {
        let d = wrapTime(state.time - time); if (d > CYCLE / 2) d -= CYCLE;
        if (first || Math.abs(d) > 2 * MINUTE) { time = wrapTime(state.time); correction = 0; } else correction = d;
      }
      if (Number.isFinite(state.rain) && (first || Math.abs(state.rain - level) > .5)) level = clamp01(state.rain);
      else if (!Number.isFinite(state.rain)) level = target();
      if (target() > 0) kind = kindNow();
      if (first) { settle(); if (Number.isFinite(state.cover)) cover = clamp01(state.cover); }
      compute();
    },
    // back to the player's own settings; the clock carries on from the host's time and rain fades to the own weather
    unfollow() { if (!host) return; host = null; correction = 0; api.speed = ownSpeed; compute(); },
  };
  api.speed = speed; ownSpeed = api.speed; level = target(); if (level) kind = kindNow();
  settle(); compute();
  return api;
}
