// Puts the Settings → Graphics level (graphics.js) on the game: pixel ratio, sun shadows, fog and camera far, the
// world's drawing distances (world.setDetail), the GPU effect pools (effects.setCaps) and the headlight beam
// (lights.setDetail). Everything changes in
// one go, so turning shadows on / off costs one round of shader compiles, not a stream of them. Auto measures ~5 s of
// play once (or when asked again) and remembers its pick (graphics.js: yr-graphics-2). Automatic resolution
// (autoresolution.js) then scales the level's pixel ratio; it starts over at every level change and waits while Auto
// measures, so Auto always judges a level at its full resolution. Later Auto only steps down, when the game stays slow
// (graphics.js createStrain) and at a calm moment.
import { handheld } from './device.js';
import { createAutoResolution } from './autoresolution.js';
import { MIN_CAMERA_FAR, MODES, RUNGS, createLadder, autoPick, createFpsMeter, createStrain, graphicsFor, hardwareGuess, levelBelow, loadGraphics, saveGraphics } from './graphics.js';

function browserEnv() {
  const nav = globalThis.navigator || {};
  return {
    dpr: globalThis.devicePixelRatio || 1,
    size: () => { const v = globalThis.document?.getElementById?.('view'); return [v?.clientWidth || globalThis.innerWidth || 0, v?.clientHeight || globalThis.innerHeight || 0]; },
    cores: nav.hardwareConcurrency || 0,
    mobile: handheld,
  };
}
function browserStorage() { try { return globalThis.localStorage; } catch { return null; } }

export function createGraphics({ renderer, scene, camera, sun, storage = browserStorage(), env = browserEnv(), look = '' }) {
  let state = loadGraphics(storage, look);
  let world = null, effects = null, lights = null, meter = null, current = null;
  const listeners = new Set();
  const baseFar = camera?.far ?? 2200;
  let fogNear = null, fogFar = null, setFar = null;      // the atmosphere's fog values, and the far this module last set

  let ladder = null;                                    // phones: Auto's own way (graphics.js createLadder)
  const climb = () => { ladder = env.mobile && state.mode === 'auto' ? createLadder(state.auto?.rung ?? (state.auto?.level === 'low' ? 2 : 0)) : null; };
  climb();
  const autoLevel = () => ladder ? RUNGS[ladder.rung].level : state.auto?.level || hardwareGuess(env);
  const level = () => state.mode === 'auto' ? autoLevel() : state.mode;
  const weak = () => state.mode === 'auto' && (ladder ? !!RUNGS[ladder.rung].weak : state.auto?.weak === true);

  const strain = createStrain(), resolution = createAutoResolution(), filter = createTextureFilter(renderer);
  let filtered = 0, scanned = 0;                        // the filtering the scene's textures have, and for which tiles
  const notify = () => listeners.forEach(fn => { try { fn(); } catch (e) { console.warn('graphics:', e); } });
  function levelNow() {
    const [width, height] = env.size?.() || [0, 0];
    return graphicsFor(level(), { dpr: env.dpr, weak: weak(), width, height, mobile: env.mobile });
  }
  const sharpness = () => !ladder ? resolution.scale : state.autoResolution ? RUNGS[ladder.rung].scale : 1;
  // only the 3D view: the page around it (HUD, menus, maps) keeps the screen's own resolution
  function applyPixelRatio() {
    const ratio = current.pixelRatio * sharpness();
    if (renderer && renderer.getPixelRatio?.() !== ratio) renderer.setPixelRatio(ratio);
  }
  // On Ultra, tiles that arrive later (and the distant land) need their textures filtered too: look again when the
  // number of tiles or scene objects has changed. The other levels do this once, when leaving Ultra.
  function filterTextures() {
    const want = current.anisotropy || 0, key = want ? 1 + (world?.loadedTiles?.() || 0) * 10000 + (scene?.children?.length || 0) : 0;
    if (filtered === want && scanned === key) return;
    filtered = want; scanned = key;
    scene?.traverse?.(o => { for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m?.map) filter(m.map, want); });
  }

  function apply() {
    const p = levelNow();
    const prev = current; current = p;
    strain.reset(); resolution.reset(); applyPixelRatio(); filterTextures();
    const shadows = p.shadow > 0;
    if (renderer?.shadowMap) renderer.shadowMap.enabled = shadows;
    if (sun) {
      sun.castShadow = shadows;
      if (shadows && sun.shadow && sun.shadow.mapSize.x !== p.shadow) {
        sun.shadow.mapSize.set(p.shadow, p.shadow);
        sun.shadow.map?.dispose(); sun.shadow.map = null;        // made again at the new size on the next shadow pass
      } else if (!shadows && sun.shadow?.mapSize.x > 2048) {     // Ultra's map is 128 MB of graphics memory: not kept without shadows
        sun.shadow.mapSize.set(2048, 2048); sun.shadow.map?.dispose(); sun.shadow.map = null;
      }
    }
    if (camera) { camera.far = Math.max(MIN_CAMERA_FAR, baseFar * p.view); camera.updateProjectionMatrix?.(); }
    if (scene?.fog && fogFar !== null && prev && prev.view !== p.view) { scene.fog.near = fogNear * p.view; scene.fog.far = setFar = fogFar * p.view; }
    world?.setDetail?.(worldDetail(p));
    effects?.setCaps?.(p.effectCaps);
    lights?.setDetail?.(p.headlights);
    notify();
  }
  const worldDetail = (p = current) => ({ load: p.load, terrain: p.terrain, treeNear: p.treeNear, treeFar: p.treeFar, props: p.props,
    scenery: p.scenery, campusItems: p.campusItems, townNear: p.townNear, townFar: p.townFar, campusNear: p.campusNear,
    shadows: p.shadow > 0, water: p.water, keep: p.keep, lite: p.lite, paint: p.paint, roadNear: p.roadNear, roadFar: p.roadFar });

  function set(mode) {
    if (!MODES.includes(mode)) return false;
    state = { ...state, mode }; climb();
    meter = mode === 'auto' && !state.auto && !ladder ? createFpsMeter() : null;
    saveGraphics(storage, state, look); apply(); return true;
  }
  // Auto again from the start, like a first load: the hardware guess, then ~5 s of play
  function remeasure() {
    state = { ...state, mode: 'auto', auto: null }; saveGraphics(storage, state, look);
    climb(); meter = ladder ? null : createFpsMeter(); apply();
  }
  function setAutoResolution(on) {
    state = { ...state, autoResolution: on === true }; saveGraphics(storage, state, look);
    resolution.reset(); applyPixelRatio(); notify();
  }
  // the window has a new size: Ultra's pixel limit may give another ratio
  function resize() { current = levelNow(); applyPixelRatio(); }
  if (state.mode === 'auto' && !state.auto && !ladder) meter = createFpsMeter();

  // every frame after the atmosphere has set the fog: scale it by the view distance; playing = the player is driving
  // (no spawn map, menu, pause or shader warm-up), the only frames Auto and automatic resolution measure; loading = map tiles are being built;
  // calm = a change of level would disturb nobody (no race, standing still or behind a menu)
  // idle = the 3D view is not drawn (phones: the screen's own rhythm)
  function frame(dt, playing = true, loading = false, calm = false, idle = false) {
    if (filtered) filterTextures();
    const fog = scene?.fog;
    if (fog) {
      if (fog.far !== setFar) { fogNear = fog.near; fogFar = fog.far; }
      fog.near = fogNear * current.view; fog.far = setFar = fogFar * current.view;
    }
    if (ladder) {
      if (idle) ladder.idle(dt * 1000); if (!playing) { ladder.pause(); return; }
      if (!ladder.add(dt * 1000)) return;
      const { rung } = ladder, { level, weak = false, half } = RUNGS[rung];
      state = { ...state, auto: { level, weak, fps: 0, ...(rung && { lowered: true, rung: half ? rung - 1 : rung }) } };      // (30 a second is tried anew next time)
      saveGraphics(storage, state, look); apply(); return;
    }
    if (!meter) {
      if (state.autoResolution && resolution.add(dt * 1000, playing, loading)) { applyPixelRatio(); notify(); }
      if (state.mode === 'auto') watch(dt * 1000, playing, loading, calm);
      return;
    }
    if (!playing) return;
    if (!meter.add(dt * 1000)) return;
    const r = meter.result(); meter = null;
    const pick = autoPick({ level: level(), fps: r.fps, cores: env.cores, mobile: env.mobile });
    state = { ...state, mode: 'auto', auto: { ...pick, fps: Math.round(r.fps) } };
    saveGraphics(storage, state, look); apply();
  }

  function watch(ms, playing, loading, calm) {
    const lower = levelBelow(level());
    if (!lower) return;
    if (!playing) strain.pause(); else if (!loading) strain.add(ms, level(), resolution.scale);
    if (!calm || !strain.ripe) return;
    state = { ...state, auto: { level: lower, weak: false, fps: 0, lowered: true } };
    saveGraphics(storage, state, look); apply();
  }

  apply();
  return {
    // world.js loadWorld: the first tiles are loaded with the level's radius
    get worldDetail() { return worldDetail(); },
    attach(parts) { if (parts.world) world = parts.world; if (parts.effects) effects = parts.effects; if (parts.lights) lights = parts.lights; apply(); },
    set, remeasure, frame, setAutoResolution, resize,
    onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    get mode() { return state.mode; },
    get level() { return current.level; },
    get auto() { return state.auto; },
    get measuring() { return !!meter; },
    get measured() { return meter ? meter.seconds : 0; },
    get settings() { return current; },
    get autoResolution() { return state.autoResolution; },
    get half() { return !!ladder?.half; },                    // draw every second frame (main.js)
    get ladder() { return ladder && { rung: ladder.rung, capped: ladder.capped }; },
    get resolutionScale() { return sharpness(); },       // 1 = the level's own resolution
  };
}

// Anisotropic filtering of textures already on the graphics card, without uploading them again (three.js would: the
// ground pictures of every loaded tile at once). want 0 = back to what the texture was built with.
function createTextureFilter(renderer) {
  const built = new WeakMap();
  return (texture, want) => {
    if (!(texture.anisotropy > 1)) return;
    if (!built.has(texture)) built.set(texture, texture.anisotropy);
    const value = Math.max(built.get(texture), want);
    if (texture.anisotropy === value) return;
    texture.anisotropy = value;
    const uploaded = renderer?.properties?.get(texture).__webglTexture, ext = uploaded && renderer.extensions.get('EXT_texture_filter_anisotropic');
    if (!ext) return;                                          // not uploaded yet: three.js sets it with the upload
    const gl = renderer.getContext();
    renderer.state.bindTexture(gl.TEXTURE_2D, uploaded);
    gl.texParameterf(gl.TEXTURE_2D, ext.TEXTURE_MAX_ANISOTROPY_EXT, Math.min(value, renderer.capabilities.getMaxAnisotropy()));
  };
}
