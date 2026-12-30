// Lighting, sky, fog, stars, sun/moon and rain from the day/night cycle (daycycle.js) or a fixed preset look.
// Road moisture also feeds tyre grip through the world. Only values change: the same lights, fog type and meshes stay
// in the scene for good (no shader recompiles).
import * as THREE from 'three';
import { createRain, createSnowfall } from './weatherfx.js';
import { createLightning } from './lightning.js';
import { MIDDLE, createCloudCover } from './cloudcover.js';
import { SEASONS, setSeason, setSnowCover } from './groundlook.js';
import { roofSurfaceAt } from './roofs.js';
import { roadWetness } from './wetgrip.js';
import { ATMOSPHERE_PRESETS, DEFAULT_SETTINGS, PHASES, cleanSettings, createDayCycle } from './daycycle.js';
export { ATMOSPHERE_PRESETS };
const KEY = 'yr-atmo-2', OLD_KEY = 'yr-atmosphere-1';
// Snow on the ground (s): how long it takes to lie, and to melt once it stops. While it lies, roads stay as wet as in rain.
// In winter the ground is always white, whatever falls: choosing Winter whitens it this quickly.
const SNOW_LIES = 45, SNOW_MELTS = 150, WINTER_LIES = 5;
const SKY_DISTANCE = 1500;       // sun / moon discs (camera far is 2200)
function browserStorage() { try { return globalThis.localStorage; } catch { return null; } }
// Saved settings; a player who had picked a look other than the old default keeps it, with the cycle off
export function loadAtmosphereSettings(storage) {
  try { const saved = storage?.getItem(KEY); if (saved) return cleanSettings(JSON.parse(saved)); } catch {}
  let old; try { old = storage?.getItem(OLD_KEY); } catch {}
  if (old !== 'midday' && ATMOSPHERE_PRESETS.some(p => p.id === old)) return { ...DEFAULT_SETTINGS, cycle: false, look: old };
  return { ...DEFAULT_SETTINGS };
}
export function createAtmosphere({ scene, sun, sunDirection, world, storage = browserStorage(), speed = 1, seed = Date.now(), calm = () => false }) {
  const hemi = scene.children.find(o => o.isHemisphereLight);
  let disposed = false, worldNight = -1, worldWet = -1;
  const cycle = createDayCycle({ settings: loadAtmosphereSettings(storage), seed, speed });
  let cover = cycle.season === 'winter' ? 1 : 0, roadWet = Math.max(cycle.out.rain, cover), season = null, worldSnow = -1;
  const rainNow = () => cycle.out.kind === 'snow' ? 0 : cycle.out.rain;
  let rainWet = rainNow(), worldRain = -1;       // the road without the snow's part: what races drive on (wetgrip.js)
  const listeners = new Set();
  const changed = () => listeners.forEach(fn => { try { fn(); } catch (e) { console.warn('atmosphere:', e); } });
  const rain = createRain({ scene }), snow = createSnowfall({ scene });
  let exposed = 1;
  // Camera shelter affects the local particles only. Water still collects on
  // the surrounding roads and the outdoor light and the clock never change.
  function covered(x, y, z) {
    const deck = world.heightAt?.(x, z);
    if (deck > y + .35 && deck > world.heightAt(x, z, y - 3) + .01) return true;
    const near = world.buildingsNear?.(x, z, 8);
    if (near) for (let i = 0; i < near.length; i++) {
      const b = near[i];
      if (b.pts?.length && roofSurfaceAt(b, x, z, world) > y + .25) return true;
    }
    return false;
  }
  const lightning = createLightning({ scene, hemi, ground: (x, z) => world.terrainAt?.(x, z), calm });
  const sheet = createCloudCover({ scene, sun, hemi, sunDirection });
  const starsGeometry = new THREE.BufferGeometry(), starsPos = [];
  // Deterministic hemisphere; a single draw call, shown only at night.
  let starSeed = 913; const random = () => ((starSeed = (starSeed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 420; i++) { const a = random() * Math.PI * 2, y = .16 + random() * .84, r = Math.sqrt(1 - y * y); starsPos.push(Math.cos(a) * r * 1200, y * 1200, Math.sin(a) * r * 1200); }
  starsGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starsPos, 3));
  const starsMaterial = new THREE.PointsMaterial({ color: '#dbe7ff', size: 2, sizeAttenuation: false, transparent: true, depthWrite: false, fog: false });
  const stars = new THREE.Points(starsGeometry, starsMaterial); stars.name = 'night-stars'; stars.frustumCulled = false; scene.add(stars);
  // Sun (disc + soft halo) and moon: flat discs turned to the camera, beyond the fog, behind any terrain
  const discGeometry = new THREE.CircleGeometry(1, 28), haloGeometry = new THREE.CircleGeometry(1, 28);
  // the halo fades out from its centre (vertex 0) to its rim: white with alpha 1 → 0
  haloGeometry.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: haloGeometry.attributes.position.count }, (_, i) => [1, 1, 1, i ? 0 : 1]).flat(), 4));
  const disc = (name, color, radius, geometry = discGeometry) => {
    const material = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0, depthWrite: false, fog: false, vertexColors: geometry === haloGeometry });
    const mesh = new THREE.Mesh(geometry, material); mesh.name = name; mesh.scale.setScalar(radius); mesh.visible = false; mesh.renderOrder = -1;
    scene.add(mesh); return mesh;
  };
  const sunHalo = disc('sky-sun-halo', '#fff4dc', 190, haloGeometry), sunDisc = disc('sky-sun', '#fff6e2', 38), moonDisc = disc('sky-moon', '#e6ecf7', 30);
  const discs = [[sunHalo, 'sun', .45], [sunDisc, 'sun', 1], [moonDisc, 'moon', 1]];
  const _v = new THREE.Vector3();
  function apply(dt = 0) {
    const o = cycle.out, L = o.look;
    scene.background.setRGB(...L.sky);
    if (scene.fog) { scene.fog.color.setRGB(...L.fog); scene.fog.near = L.near; scene.fog.far = L.far; }
    sun.color.setRGB(...L.sun); sun.intensity = L.power;
    if (hemi) { hemi.color.setRGB(...L.hemi); hemi.groundColor.setRGB(...L.ground); hemi.intensity = L.ambient; }
    sunDirection?.fromArray(o.light);
    starsMaterial.opacity = o.stars * (1 - (1 - o.above) * THREE.MathUtils.smoothstep(o.cover, .06, .56));
    stars.visible = starsMaterial.opacity > .005;
    const snowing = o.kind === 'snow' ? o.rain : 0;
    rain.setAmount(o.streaks * exposed); snow.setAmount(o.flakes * exposed);
    const winter = cycle.season === 'winter', lies = winter ? 1 : snowing;
    cover = lies > cover ? Math.min(lies, cover + dt / (winter ? WINTER_LIES : SNOW_LIES)) : Math.max(lies, cover - dt / SNOW_MELTS);
    setSnowCover(cover, snowing * dt);
    if (season !== cycle.season) setSeason(season = cycle.season);
    // Full rain or lying snow soaks the road; drying continues after the visible shower fades.
    roadWet = roadWetness(roadWet, Math.max(o.rain, cover), dt); rainWet = roadWetness(rainWet, rainNow(), dt);
    // The world's lit windows and wet roads only change in 1% steps.
    const night = Math.round(L.night * 100) / 100, wet = Math.round(roadWet * 100) / 100, white = Math.round(cover * 100) / 100, rained = Math.round(rainWet * 100) / 100;
    if (night !== worldNight) { worldNight = night; world.setNight?.(night); }
    if (wet !== worldWet) { worldWet = wet; world.setWetness?.(wet); }
    if (white !== worldSnow) world.snowCover = worldSnow = white;
    if (rained !== worldRain) world.rainWetness = worldRain = rained;
    for (const [mesh, body, alpha] of discs) {
      const up = body === 'sun' ? o.sunUp : o.moonUp;
      mesh.material.opacity = up * alpha; mesh.visible = o.discs && up > .005;
    }
    if (o.sunUp > 0) sunDisc.material.color.setRGB(...L.sun).lerp(_white, .55);
  }
  const _white = new THREE.Color(1, 1, 1), _light = new THREE.Color(), _lum = c => c.r * .2126 + c.g * .7152 + c.b * .0722;
  function save() { try { storage?.setItem(KEY, JSON.stringify(cycle.own)); } catch {} }
  function set(next, persist = true) {
    if (disposed) return false;
    cycle.set(next); apply(); if (persist) save(); changed(); return true;
  }
  function setPreset(id, persist = true) {
    if (!ATMOSPHERE_PRESETS.some(p => p.id === id)) return false;
    return set({ cycle: false, look: id }, persist);
  }
  apply();
  const api = {
    presets: ATMOSPHERE_PRESETS.map(({ id, name }) => ({ id, name })),
    phases: PHASES.map(({ id, name }) => ({ id, name })), seasons: SEASONS, lightning, sheet,
    // what is shown now (the host's while a multiplayer guest follows it)
    get preset() { return cycle.settings.look; }, get settings() { return cycle.settings; }, get own() { return cycle.own; },
    get night() { return cycle.out.look.night; },
    get roadWetness() { return roadWet; },
    get wetness() { return Math.round(cycle.out.look.wetness * 50) / 50; },     // vehicle finishes: 2% steps
    get time() { return cycle.time; }, get phase() { return cycle.phase; }, get rain() { return cycle.rain; }, get falls() { return cycle.out.kind; }, get cloudy() { return cycle.cover; }, get snowCover() { return cover; },
    // the ground as it would be after a while of this weather (pictures, tests)
    settle() { cycle.settle(); cover = cycle.season === 'winter' ? 1 : cycle.out.kind === 'snow' ? cycle.out.rain : 0; roadWet = Math.max(cycle.out.rain, cover); rainWet = rainNow(); apply(); },
    get raining() { return cycle.raining; }, get following() { return cycle.following; },
    get speed() { return cycle.speed; }, set speed(v) { cycle.speed = v; },
    cycle, setPreset, set,
    jump(to) { if (disposed || !cycle.jump(to)) return false; apply(); changed(); return true; },
    shared: () => cycle.shared(), clock: () => ({ ...cycle.clock(), roadWetness: roadWet, rainWetness: rainWet, snowCover: cover }),
    follow(state) { if (disposed) return; const was = JSON.stringify(cycle.settings), joined = !cycle.following; cycle.follow(state);
      if (Number.isFinite(state?.roadWetness)) roadWet = Math.max(0, Math.min(1, state.roadWetness));
      // an older host does not send the rain's part: without snow it is all of it, with snow this game keeps its own count
      const rained = Number.isFinite(state?.rainWetness) ? state.rainWetness : state?.snowCover > 0 ? NaN : state?.roadWetness;
      if (Number.isFinite(rained)) rainWet = Math.max(0, Math.min(1, rained));
      if (Number.isFinite(state?.snowCover)) cover = Math.max(!joined && cycle.season === 'winter' ? cover : 0, Math.min(1, state.snowCover));   // winter: never back to bare
      apply(); if (JSON.stringify(cycle.settings) !== was || !state) changed(); },
    unfollow() { if (disposed || !cycle.following) return; cycle.unfollow(); apply(); changed(); },
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    // away: in space or on another planet, where no Yamhill storm flashes; earth: Earth mode, whose mountains would stand
    // through the cloud layer: grey sky and loose clouds there instead (clouds.js); low: the simpler layer
    update(dt, camera, away = false, { earth = false, low = false } = {}) {
      if (disposed) return;
      const eye = camera?.position || camera, here = !!eye && Number.isFinite(eye.x + eye.y + eye.z) && !away;
      if (here && !earth) { const at = sheet.stand(eye.x, eye.y, eye.z, cycle.cover); cycle.view(at.above, at.white); } else cycle.view(0, 0, !earth);
      const elapsed = Number.isFinite(dt) ? Math.max(0, Math.min(1, dt)) : 0;
      cycle.update(dt);
      const wet = cycle.out.streaks + cycle.out.flakes > .01;
      if (!wet || !here || earth) exposed = 1;
      else exposed = covered(eye.x, eye.y, eye.z) ? 0 : Math.min(1, exposed + elapsed * 5);
      apply(elapsed);
      const at = eye;
      if (!at) return;
      // The viewer can see across the top of the valley fog from high ground.
      // Above a shower the cloud deck already controls the view distance.
      if (scene.fog && here && !earth && cycle.out.mist > 0) {
        const clear = THREE.MathUtils.smoothstep(at.y, 75, 430);
        scene.fog.far += 1700 * clear * cycle.out.mist * (1 - cycle.out.cover);
      }
      if (stars.visible) stars.position.copy(at);
      for (const [mesh, body] of discs) {
        if (!mesh.visible) continue;
        const d = body === 'sun' ? cycle.out.sun : cycle.out.moon;
        mesh.position.copy(at).add(_v.fromArray(d).multiplyScalar(SKY_DISTANCE)); mesh.lookAt(at);
      }
      rain.update(dt, camera); if (snow.active) snow.update(dt, at, hemi?.color && _light.copy(hemi.color).multiplyScalar(Math.min(1, .15 + .6 * hemi.intensity * _lum(hemi.color))));
      const O = cycle.out, layer = here && !earth;
      lightning.update(dt || 0, camera, away ? 0 : O.thunder, layer ? MIDDLE - 40 : null, O.above);
      sheet.update(O, at.y, layer, low, lightning.glow, lightning.source);
    },
    dispose() {
      if (disposed) return; disposed = true; listeners.clear();
      scene.remove(stars, sunHalo, sunDisc, moonDisc); starsGeometry.dispose(); starsMaterial.dispose(); discGeometry.dispose(); haloGeometry.dispose();
      for (const [mesh] of discs) mesh.material.dispose();
      rain.dispose(); snow.dispose(); lightning.dispose(); sheet.dispose();
    },
  };
  return api;
}
