import { lazy, ignoreLoadError } from './lazy.js';
import { loadEarth, loadSpaceMap } from './minimap.js';
import { bindWiderEarth, widerEarthEnabled } from './widerearth.js';
import { editingInput, protectChatKeys } from './chatkeys.js';
import { calmFlashes, createComfortSettings, onComfort } from './comfort.js';
import { createMouseLook } from './mouselook.js';
import { createPad, padValue, padDown } from './gamepad.js';
import { createTouchMode, letGoTouch } from './touchmode.js';
import { clearHash } from './phoneview.js';
import { createMoments, createReplayBuffer } from './replaybuffer.js';
import { isKey, keyDown, keyText, onKeys, ownKey, promptText } from './keys.js';
import { createSpaceUnlock } from './spaceunlock.js';
import { isTank, tankGunRay } from './tankgun.js';
import { createCockpitView } from './models/cockpit.js';
import { ensureGroundInterior } from './models/interiors.js';
import { createInsideSetting, setInsideFov } from './insideview.js';
import { createMirrors } from './models/mirrors.js';
import { shelter } from './weatherfx.js';
import { createWind } from './wind.js';
import { createWindView } from './windview.js';
import * as THREE from 'three';
import { connectTreeBreaks } from './treebreak.js';
import GUI from 'lil-gui';
import { loadWorld } from './world.js';
import { REAL } from './look/look.js';
import { handheld } from './device.js';
import { createRimRing } from './rimring.js';
import { Car, TUNING_DEFAULTS } from './car.js';
import { Effects } from './effects.js';
import { DrivingFX } from './drivingfx.js';
import { createCosmetics } from './cosmetics.js';
import { createGarage } from './garage.js';
import { createVehicleLights } from './lights.js';
import { createAtmosphere } from './atmosphere.js';
import { createClouds } from './clouds.js';
import { prepareSunShadow } from './sunshadow.js';
import { createFarShadows } from './farshadows.js';
import { CarAudio } from './audio.js';
import { createDirections } from './directions.js';
import { createMinimap } from './minimap.js';
import { draw3D } from './mapview.js';
import { createChallenges } from './challenges.js';
import { createPinGuide } from './pin.js';
import { createAutolandUI } from './autolandui.js';
import { Glider, BIKE_GLIDER } from './glider.js';
import { createGliderColors } from './glidercolors.js';
import { createVehicles, VEHICLES } from './vehicles.js';
import { openCars } from './models/picturecar.js';
import { onModel, modelReady } from './models/vehiclelook.js';
import { createVehiclePicker } from './vehiclepicker.js';
import { createVehicleThumbs } from './vehiclethumbs.js';
import { BIKE } from './bike.js';
import { JET } from './jet.js';
import { createSpawn } from './spawn.js';
import { nearestRoadSpawn } from './roadspawn.js';
import { createRespawnHold } from './respawnhold.js';
import { createWarmup } from './warmup.js';
import { createSettings } from './settings.js';
import { createGameFocus } from './gamefocus.js';
import { createLastPlace, takePlace } from './lastplace.js';
import { createLoadProgress } from './loadprogress.js';
import { createStartScreen } from './startscreen.js';
import { createFrontStage } from './frontstage.js';
import { drawRoutePreview, mapPicture } from './racemenu.js';
import { createFirstDrive, isNewPlayer } from './firstdrive.js';
import { typeInfo, typeWords, vehicleTypes } from './vehicletypes.js';
import { makeRim } from './rim.js';
import { createCrashView, keepSeatClear } from './crashview.js';
import { createWreckFx } from './wreckfx.js';
import { breakupOf } from './wrecklook.js';
import { toggleUnits, onUnits, fmtDist, speedUnit, speedValue, aircraftSpeed, fmtKmh } from './units.js';
import { createGraphics } from './graphicsapply.js';
import { bindGraphicsSettings } from './graphicsui.js';

const booted = part => globalThis.yrBoot?.(part);     // the loading bar in index.html: a start-up step is finished
booted(.3);
const loadProgress = createLoadProgress();            // counts map bytes for the start screen; before anything fetches
addEventListener('keydown', protectChatKeys, true);
let escPlaying = false; addEventListener('keydown', e => { if (e.code === 'Escape') escPlaying = !!gameFocus.playing?.(); }, true);     // was the game itself in front when Esc went down?
const gameFocus = createGameFocus();
let space, earth = null, builder, mpCollisions, chat, mpMenu;
addEventListener('keydown', e => builder?.keyboardHandler?.(e), true);
// Photo mode (photomode.js) or the replay: while one is open the game stands still and every key is its own
let stage = null;
addEventListener('keydown', e => {
  if (!stage) return;
  e.gameUI = true; e.stopImmediatePropagation();
  const own = e.target.closest?.('.stage-panel') && (e.code === 'Tab' || /^(Space|Enter|NumpadEnter)$/.test(e.code) || (e.target.matches('input') && e.code.startsWith('Arrow')));
  if (!own && (stage.keydown(e) || e.code !== 'Tab')) e.preventDefault();
}, true);
addEventListener('keyup', e => stage?.keyup(e), true);
// Solo features can subscribe before a relay client exists.
let net, remotes = { update() {}, forEachCombat() {} };
const subscriptions = new Set();
const mp = {
  get inGame() { return net?.inGame ?? false; },
  get roomCode() { return net?.roomCode; },
  get isHost() { return net?.isHost; },
  get players() { return net?.players; },
  get me() { return net?.me; },
  get weaponsEnabled() { return net?.weaponsEnabled; },
  send(message) { net?.send(message); },
  on(type, fn) {
    if (net) return net.on(type, fn);
    const sub = { type, fn };
    subscriptions.add(sub);
    return () => { subscriptions.delete(sub); sub.off?.(); };
  },
};
// Own navigation keys before other capture listeners during secret space navigation.
addEventListener('keydown', e => {
  if (!['KeyT', 'KeyN'].includes(e.code) || ownKey(e.code) || !space?.unlock.unlocked || vehicles.current !== space.ship ||
      settings.open || vehicles.open || garage.open || minimap.open || builder.open ||
      editingInput(e.target) || editingInput(document.activeElement)) return;
  if (e.code === 'KeyN' && (!space.ship.inSpace || !space.targetId)) return;
  e.preventDefault(); e.stopImmediatePropagation();
  if (!e.repeat) { if (e.code === 'KeyN') space.toggleAutopilot(); else space.cycleTarget(); }
}, true);

const sessionSpawn = createSpawn();
const settings = createSettings();

// Detailed by default on computers. Settings changes take effect on reload.
const realLook = REAL && !handheld ? await import('./look/real.js') : null;
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
renderer.setSize(innerWidth, innerHeight);
renderer.domElement.id = 'view';                 // index.html: fixed to the whole screen
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
prepareSunShadow(THREE.ShaderChunk);
document.body.prepend(renderer.domElement);        // under everything else on the page

const scene = new THREE.Scene();
const SKY = new THREE.Color(0xa9cbe3);
scene.background = SKY;
scene.fog = new THREE.Fog(0xb4cfe0, 250, 1500);
const camera = new THREE.PerspectiveCamera(70, innerWidth / innerHeight, 0.3, 2200);

scene.add(new THREE.HemisphereLight(0xdfefff, 0x4a5a3a, 1.4));
const sun = new THREE.DirectionalLight(0xfff1d6, 2.4);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
const SH = 60;
Object.assign(sun.shadow.camera, { left: -SH, right: SH, top: SH, bottom: -SH, near: 60, far: 260 });
sun.shadow.bias = -0.0002; sun.shadow.normalBias = 0.04;   // small bias: shadows start right at the tyres
scene.add(sun, sun.target);
const SUN_DIR = new THREE.Vector3(-0.45, 0.8, 0.35).normalize();
// Settings → Graphics (graphicsapply.js): pixel ratio, shadows, view distance, world detail; High = the settings above
const graphics = createGraphics({ renderer, scene, camera, sun, look: realLook ? 'real' : '' });

// ---------------------------------------------------------------- tuning (remembered per browser)
const tuning = { ...TUNING_DEFAULTS };
// Saved values are only taken for known settings and when they're real numbers (a NaN is saved as null, which
// would zero that setting for good; settings from an older build that aren't in the menu any more are dropped).
function loadSaved(key, target, defaults, ranges) {
  let saved = {};
  try { saved = JSON.parse(localStorage.getItem(key) || '{}') || {}; } catch {}
  for (const k in saved) {
    const v = saved[k];
    if (!(k in defaults) || (ranges && !(k in ranges)) || typeof v !== typeof defaults[k] || (typeof v === 'number' && !Number.isFinite(v))) continue;
    target[k] = ranges ? Math.min(ranges[k][1], Math.max(ranges[k][0], v)) : v;
  }
}
loadSaved('yr-tuning-2', tuning, TUNING_DEFAULTS);
// a browser that saved an old default gets the new one (keeps anything Ethan changed himself)
const OLD_DEFAULTS = { topSpeed: [270, 600], accel: [17], brakeDecel: [32] };
for (const k in OLD_DEFAULTS) if (OLD_DEFAULTS[k].includes(tuning[k])) tuning[k] = TUNING_DEFAULTS[k];
const save = () => { try { localStorage.setItem('yr-tuning-2', JSON.stringify(tuning)); } catch {} };

await realLook?.prepare(renderer, graphics.level);
const world = await loadWorld(renderer, graphics.worldDetail);
booted(.45);
const rim = makeRim(world.W.rim);
scene.add(world.group);
const rimRing = createRimRing({ scene, rim: world.W.rim });
// vehicles (vehicles.js): `car` below is a stand-in for whichever vehicle you're in (V switches)
const bikeTuning = { ...BIKE }, jetTuning = { ...JET };
// what the Settings menu can change (min, max, step); only these are saved and loaded back
const BIKE_RANGES = { accel: [5, 40, 0.5], topSpeed: [80, 500, 5], cornerGrip: [10, 50, 0.5], steerLock: [0.3, 1.2, 0.01], wheelie: [0.2, 0.9, 0.01], gravity: [9.8, 30, 0.2] };
const JET_RANGES = { thrust: [6, 40, 0.5], liftK: [0.001, 0.005, 0.0001], rollRate: [0.5, 5, 0.1], maxG: [3, 12, 0.5], gravity: [9.8, 30, 0.2] };
loadSaved('yr-tuning-bike-1', bikeTuning, BIKE, BIKE_RANGES);
loadSaved('yr-tuning-jet-1', jetTuning, JET, JET_RANGES);
let combat = { state: {}, update() {}, draw() {} };
const vehicles = createVehicles({ scene, world, tuning, bikeTuning, jetTuning, roadPlacementAllowed: () => !space?.away && challenges.state === 'idle', canSwitch: (kind, id) => {
  if (space && !space.canSwitch(kind, id)) return false;
  if (combat?.state.wrecked && mp.inGame) return false;
  // switching vehicle mid-race ends the race (each race belongs to one vehicle)
  if (challenges.state !== 'idle' && challenges.vehicle !== kind) challenges.quit();
  return true;
} });
const car = vehicles.player;
const glider = new Glider(vehicles.car);         // G opens a hang-glider wing over the car (glider.js)
const bikeGlider = new Glider(vehicles.bike, BIKE_GLIDER);   // …and a smaller one over the dirt bike
// The world is empty until a start is chosen. createSpawn.move resets on loaded ground.
const effects = new Effects(scene);
const drivingFX = new DrivingFX(scene), wreckFx = createWreckFx({ effects, driving: drivingFX, boom: (p, size) => weapons.boom?.(p, size) });
// day/night cycle + weather (atmosphere.js, daycycle.js); ?daySpeed=60 runs the clock 60× faster (testing)
const atmosphere = createAtmosphere({ scene, sun, sunDirection: SUN_DIR, world, calm: calmFlashes, speed: Number(new URLSearchParams(location.search).get('daySpeed')) || 1 });
// hidden ?weather=clear|rain|morning (screenshots, tools/cloud_shots.mjs): that weather at that time, not saved
{ const w = new URLSearchParams(location.search).get('weather');
  if (['clear', 'rain', 'morning'].includes(w)) { atmosphere.set({ cycle: true, weather: w === 'rain' ? 'rain' : 'clear' }, false); atmosphere.jump(w === 'morning' ? 'morning' : 'day'); } }
const picture = realLook?.createPipeline({ renderer, scene, camera, sun, atmosphere, graphics });
// space, Earth and the planets keep the old picture
const drawView = draw => { if (picture && !space.away && !earth?.active) picture.render(draw); else draw(); };
settings.bindAtmosphere(atmosphere, atmosphere.presets);
const vehicleLights = createVehicleLights(scene);
graphics.attach({ world, effects, lights: vehicleLights }); bindGraphicsSettings(graphics, document, () =>
  challenges.state !== 'idle' || mp.roomCode || mp.inGame);
const audio = new CarAudio();
atmosphere.lightning.onThunder = distance => { if (audio.ctx && audio.mixer) import('./audio/thunder.js').then(m => m.playThunder(audio.ctx, audio.mixer.effects, distance)).catch(() => {}); };
connectTreeBreaks(world, mp, audio);
settings.bindSound(audio);              // Settings → Sound: master / engines / effects volumes
let widerEarth = widerEarthEnabled();
const minimap = await createMinimap('./assets/', { lazyTabs: true, earthEnabled: widerEarth });
booted(.65);
const directions = createDirections({ minimap, car, world });
// a race placing the car (start, J, Backspace restart, multiplayer start, checkpoint R) drops a waiting respawn hold
const challenges = await createChallenges({ scene, world, car, minimap, vehicles, audio, compileRace: () => renderer.compileAsync ? renderer.compileAsync(scene, camera) : renderer.compile(scene, camera), onPlace: () => {
  respawnHold.cancel();
  // A saved secret selection must not become the aircraft used by a normal race.
  if (challenges.state !== 'idle' && vehicles.current === space.ship) vehicles.setType('jet', 'fighter');
},
  // the race menu (J, ☰ Menu → Races, a start ring) closes the other panels like they close it; not over the spawn
  // map, the Garage or the builder; a start ring doesn't pop it over Settings / Help / the ☰ Menu either
  canOpenMenu: () => sessionSpawn.ready || (!space?.away && !earth?.blocked && !sessionSpawn.blocked && !garage.open && !builder.open),
  thumbs: () => vehicleThumbs,
  // a race chosen on the start screen: the session starts at its start line
  beforeStart: (race, go) => sessionSpawn.choosing && (challenges.closeMenu(), sessionSpawn.startRace(race.start, go), true),
  canAutoOpen: () => !sessionSpawn.choosing && !space?.away && !earth?.active && !settings.open,
  onMenuOpen: () => { settings.close(); garage.close(); vehicles.close(); if (minimap.open) minimap.toggle(false); clearKeys(); } });
const wind = createWind({ seed: crypto.getRandomValues(new Uint32Array(1))[0], world,
  sunny: () => atmosphere.phase === 'day' && atmosphere.rain === 0 && !atmosphere.raining && (atmosphere.settings.cycle || atmosphere.preset === 'midday'),
  racing: () => challenges.state !== 'idle' });
for (const v of [vehicles.car, vehicles.bike, ...vehicles.aircraft]) v.wind = wind;
const windView = createWindView({ scene, wind, current: () => vehicles.current });
const clouds = createClouds({ look: realLook?.clouds, scene, wind, atmosphere, quality: () => graphics.level, ground: (x, z) => (earth?.world || world).terrainAt(x, z) });
// Find a place on the full map (placepanel.js, assets/places.json): loaded when first opened
let placePanel = null;
const loadPlaces = lazy(async () => {
  const { createPlacePanel } = await import('./placepanel.js');
  placePanel = await createPlacePanel({ minimap, races: challenges.list, here: () => vehicles.current.pos, starting: () => sessionSpawn.choosing,
    go: fastTravel, blocked: travelProblem });
  window.game.placePanel = placePanel;
});
minimap.setSearchHandler((toPin = false) => loadPlaces().then(() => { if (minimap.open) toPin ? placePanel.goToPin() : placePanel.open(); }).catch(ignoreLoadError));
// Why fast travel can't be used now, or null
function travelProblem() {
  if (sessionSpawn.choosing) return null;
  if (space.away || earth.active || earth.loading) return keyText('Press {home} to go back to Yamhill first.');
  if (challenges.state !== 'idle') return 'Not during a race. Finish it or leave it first.';
  if (mp.inGame && mpMenu?.world.travel === false) return 'The host has turned fast travel off.';
  if (combat.stopped) return 'Your vehicle is wrecked. Wait until it is repaired.';
  return sessionSpawn.blocked || respawnHold.blocked || builder.open || stage ? 'Wait a moment, then try again.' : null;
}
async function fastTravel(place) {
  if (travelProblem()) return;
  const starting = sessionSpawn.choosing;
  if (!starting) { minimap.toggle(false); autoland.off(); placePanel.travelling(place); }
  try { await sessionSpawn.travel(place, { shown: state => placePanel.travelling(place, state), stop: () => challenges.state !== 'idle' }); }
  finally { placePanel.travelling(null); }
}
// Share my spot (sharepanel.js, sharelink.js). In the air, on water, a roof or a bridge it is the nearest road.
const shareButton = document.getElementById('share-button');
const loadShare = lazy(async () => (await import('./sharepanel.js')).createSharePanel({ settings, spot() {
  if (sessionSpawn.blocked || respawnHold.blocked) return { problem: 'Choose where to start first, then share the spot you drive to.' };
  if (space.away || earth.active || earth.loading) return { problem: keyText('Only spots in Yamhill can be shared. Press {home} to go back there.') };
  if (challenges.state !== 'idle') return { problem: 'Finish or leave the race first, then share your spot.' };
  const v = vehicles.current, type = typeInfo(v.kind, v === space.ship ? 'fighter' : vehicles.getType(v.kind));
  const here = takePlace({ vehicle: v, free: true, world, rim }), at = here || nearestRoadSpawn(world, v.pos.x, v.pos.z, v.heading(), 1500, { anyRoad: v.kind !== 'jet', preferMajor: v.kind === 'jet' });
  if (!at || lastPlace.problem(at.x, at.z)) return { problem: 'There is no safe ground near here to share. Move a little and try again.' };
  return { place: { x: at.x, z: at.z, yaw: at.yaw, kind: v.kind, type: type.id }, note: `with this vehicle (${type.name}).${here ? '' : ' You are not on open ground, so it starts on the nearest road.'}` };
} }));
shareButton.disabled = false;
shareButton.addEventListener('click', () => loadShare().then(panel => panel.open()).catch(ignoreLoadError));
// Where the vehicle is now, to go back to when the way to a new place can't be loaded
function rememberPlace() {
  const v = vehicles.current, { x, y, z } = v.pos, yaw = v.heading(), kmh = v.vel.length() * 3.6, air = v.mode === 'air' && !!v.placeInAir;
  return () => { if (air) car.placeInAir(x, y, z, yaw, kmh); else car.reset(x, z, yaw); car._lastLoaded = null; respawnHold.request(vehicles.current); };
}
const farShadows = createFarShadows({ renderer, world });
const pinGuide = createPinGuide({ scene, world, car, minimap, challenges });

booted(.85);
let picturesReady = !realLook;
if (picturesReady) await world.treeFX.warmup(renderer, camera, scene);
booted(1);
document.getElementById('loading').remove();
const cosmetics = createCosmetics(vehicles, { isUnlocked: id => challenges.rewards.has(id) });
const gliderColors = createGliderColors({ car: glider, bike: bikeGlider });
// the showroom behind the start screen, the V picker and the Garage (frontstage.js); drawn instead of the world
const front = createFrontStage({ renderer, cosmetics, film: realLook ? .92 : 0 });
openCars(vehicles.getType('car')); front.load();       // the vehicle on the start screen and its road come before the land's large pictures
// every vehicle type's model built and its shaders compiled ahead, one per frame (no stutter on a first switch)
const warmup = createWarmup({ renderer, scene, camera, vehicles, cosmetics, lights: vehicleLights });
// R / crash respawns onto ground that hasn't streamed in wait there until it has (respawnhold.js)
const respawnHold = createRespawnHold({ world, vehicles: [vehicles.car, vehicles.bike, ...vehicles.aircraft], current: () => vehicles.current });
vehicles.setRoadHold(v => respawnHold.request(v));
space = {
  unlock: createSpaceUnlock(), away: false, canSwitch: (kind, id) => id !== 'ship',
  restoreWorld() {}, prepare() {}, updateCamera() {}, render(camera) { renderer.render(scene, camera); },
  update(dt) {
    this.unlock.update(vehicles.current, dt);
    // Load before the sky starts fading, including for ordinary high-flying aircraft.
    if (car.pos.y >= 12000 && !highFlightPending) {
      highFlightPending = true;
      loadSpace().catch(() => { highFlightPending = false; });
    }
  },
};
let highFlightPending = false;
const loadSpace = lazy(async () => {
  const [{ createSpaceIntegration }, { Ship }] = await Promise.all([
    import('./space/integration.js'), import('./ship.js'), loadSpaceMap(),
  ]);
  if (!vehicles.ship) {
    const ship = vehicles.installShip(Ship);
    ship.wind = wind;
    respawnHold.register(ship);
    mpCollisions?.register(ship);
    combat.register?.(ship);
  }
  const active = createSpaceIntegration({ renderer, scene, world, vehicles, home: () => sessionSpawn.point, respawnHold, unlock: space.unlock });
  // Preserve references held by spawn and Earth while forwarding live getters.
  Object.defineProperties(space, Object.getOwnPropertyDescriptors(active));
  earth?.registerShip?.(space.ship);
});
if (space.unlock.unlocked) await loadSpace();
minimap.onSpaceTarget?.(bodyId => space.setTarget(bodyId));
// Earth tab (full map / spawn map): build that place from free worldwide data and go there; H comes back
earth = { mode: 'yamhill', active: false, update() {}, leave() {} };
let earthRequest = 0, crossing = false;
if (rim) rim.cross = () => {
  if (!widerEarth || !roaming() || mp.roomCode || mp.inGame || !navigator.onLine || performance.now() < earth.retryAt || car.type === 'ship') return false;
  crossing = true;
  goEarth({edge:true}).catch(ignoreLoadError).finally(() => crossing = false);
  return true;
};
async function ensureEarth() {
  const { createEarthMode } = await loadEarth();
  if (widerEarth && !earth.go) earth = createEarthMode({ scene, world, vehicles, challenges, multiplayer: mp, directions, respawnHold, space, minimap });
}
let nextApproach = 0;
function prepareEdge(now) {
  if (!widerEarth || !rim || crossing) return;
  if (!roaming() || mp.roomCode || mp.inGame || car.type === 'ship' || !navigator.onLine) {
    earth.cancelPreparation?.();
    return;
  }
  if (now < nextApproach || now < earth.retryAt) return;
  nextApproach = now + 250;
  const point = rim.approach(vehicles.current);
  if (earth.go) earth.prepare(point, now);
  else if (point) {
    nextApproach = now + 20000;
    ensureEarth().then(() => { nextApproach = 0; }, ignoreLoadError);
  }
}
async function goEarth({ lat, lon, name, edge }, joining = false) {
  if (!widerEarth) { car.say?.('Turn on Wider Earth in Settings → World to go there.', 6); return false; }
  if (mp.roomCode && !joining) { car.say?.('Leave multiplayer before changing places.', 4); return false; }
  const request = ++earthRequest;
  await ensureEarth();
  if (request !== earthRequest) return false;
  if (sessionSpawn.blocked && !await sessionSpawn.chooseEarth()) return false;
  if (request !== earthRequest) return false;
  autoland.off(); challenges.quit(); respawnHold.cancel();
  if (minimap.open) minimap.toggle(false);
  return edge ? earth.cross() : earth.go(lat, lon, name);
}
minimap.onEarthPick?.(goEarth);
bindWiderEarth(document.getElementById('wider-earth'), widerEarth, enabled => {
  widerEarth = enabled;
  nextApproach = 0;
  if (!enabled) {
    earthRequest++;
    if (earth.active) {
      if (net?.earthRoom && mp.roomCode) net.leave();
      goHome(true);
    } else earth.leave();
  }
  minimap.setEarthEnabled(enabled);
});
document.body.classList.toggle('space-map-ready', typeof minimap.setSpaceAway === 'function');
const spaceMapState = { shipPos: new THREE.Vector3(), targetId: null };
let spaceMapElapsed = .25;
const backToStart = () => { if (sessionSpawn.ready) startScreen.choose(); };       // a panel opened from the start screen closed
const garage = createGarage({ cosmetics, vehicles, gliderColors, rewards: challenges.rewards, stage: front,
  canOpen: () => (!sessionSpawn.blocked || sessionSpawn.ready) && challenges.state === 'idle',
  onOpen: () => { settings.close(); vehicles.close(); challenges.closeMenu(); minimap.toggle(false); clearKeys(); },
  onClose: () => { clearKeys(); backToStart(); },
});

// V picker (vehiclepicker.js) and its pictures, drawn offscreen in idle time once the warm-up is done (frame())
const vehicleThumbs = createVehicleThumbs({ cosmetics });
createVehiclePicker({ vehicles, thumbs: vehicleThumbs, stage: front, onClose: () => backToStart(),
  onOpen: () => { settings.close(); garage.close(); challenges.closeMenu(); if (minimap.open) minimap.toggle(false); clearKeys(); },
  racing: () => challenges.state !== 'idle',      // types locked like the Garage's (a vehicle switch still ends the race)
  canOpen: () => sessionSpawn.pickerAllowed,
  onGarage: garage.show, canGarage: () => challenges.state === 'idle' && (!sessionSpawn.blocked || sessionSpawn.ready),
  starting: () => sessionSpawn.choosing,
});
const vehiclesButton = document.getElementById('vehicles-button');
vehiclesButton?.addEventListener('click', () => vehicles.show(vehiclesButton));
if (vehiclesButton) vehiclesButton.disabled = false;
const mapButton = document.getElementById('map-button'); mapButton.disabled = false; mapButton.addEventListener('click', () => minimap.toggle(true));
// a race under way: Restart and Leave in the menu
const raceItems = [['race-restart-button', () => challenges.start(challenges.current)], ['race-leave-button', () => challenges.quit()]].map(([id, act]) => { const b = document.getElementById(id); b.addEventListener('click', act); return b; });
document.getElementById('menu-button').addEventListener('click', () => { const on = ['countdown', 'running'].includes(challenges.state) && !mp.inGame; raceItems.forEach(b => { b.hidden = !on; }); raceItems[1].hidden = !['countdown', 'running'].includes(challenges.state); mapButton.hidden = challenges.state !== 'idle'; }, true);
const racesButton = document.getElementById('races-button');      // ☰ Menu → Races: the J race menu
racesButton?.addEventListener('click', () => challenges.openMenu(undefined, { from: racesButton }));
if (racesButton) racesButton.disabled = false;

const gui = new GUI({ title: 'Vehicle tuning', container: document.getElementById('tuning-controls') });
const fc = gui.addFolder('Car');
const RANGES = {
  accel: [5, 60, 0.5], topSpeed: [100, 1500, 10], brakeDecel: [10, 100, 1],
  steerLock: [0.2, 0.9, 0.01], steerRate: [2, 20, 0.5], cornerGrip: [10, 60, 0.5], turnResponse: [3, 30, 0.5],
  gripAlign: [2, 30, 0.5], driftAlign: [0.3, 5, 0.05], driftTurn: [0.3, 2.5, 0.05], driftMaxAngle: [15, 80, 1],
  driftSpeedLoss: [0, 1, 0.01], driftBoost: [0, 15, 0.5],
  springK: [20000, 150000, 500], damping: [1000, 15000, 100], restLength: [0.2, 0.9, 0.01], snap: [0, 200, 1],
  downforce: [0, 0.02, 0.0005], gravity: [9.8, 40, 0.2], airControl: [0, 8, 0.1], airStabilize: [0, 8, 0.1],
};
for (const k in RANGES) fc.add(tuning, k, ...RANGES[k]).onChange(save);
fc.add({ reset: () => { Object.assign(tuning, TUNING_DEFAULTS); save(); gui.controllersRecursive().forEach(c => c.updateDisplay()); } }, 'reset').name('Reset to defaults');
fc.add({ copy: () => navigator.clipboard?.writeText(JSON.stringify(tuning, null, 1)) }, 'copy').name('Copy settings');
const pick = (o, ranges) => Object.fromEntries(Object.keys(ranges).map(k => [k, o[k]]));
const saveB = () => { try { localStorage.setItem('yr-tuning-bike-1', JSON.stringify(pick(bikeTuning, BIKE_RANGES))); localStorage.setItem('yr-tuning-jet-1', JSON.stringify(pick(jetTuning, JET_RANGES))); } catch {} };
const fb = gui.addFolder('Bike'); for (const [k, r] of Object.entries(BIKE_RANGES)) fb.add(bikeTuning, k, ...r).onChange(saveB);
const fj = gui.addFolder('Jet'); for (const [k, r] of Object.entries(JET_RANGES)) fj.add(jetTuning, k, ...r).onChange(saveB);
gui.add({ resetV: () => { Object.assign(bikeTuning, BIKE); Object.assign(jetTuning, JET); saveB(); gui.controllersRecursive().forEach(c => c.updateDisplay()); } }, 'resetV').name('Reset bike + jet');
gui.open();
settings.bindTuning(gui);

// The first drive's prompts (firstdrive.js) and the place Continue goes back to (lastplace.js)
let storage = null; try { storage = localStorage; } catch {}
const roaming = () => !sessionSpawn.blocked && !respawnHold.blocked && !space.away && !earth.active && !earth.loading && challenges.state === 'idle' && !builder.open && !stage;
const driveInput = { throttle: 0, brake: 0, steer: 0, speed: 0, resets: 0, camera: 0, map: false };
const firstDrive = createFirstDrive({ storage, input: driveInput, visible: () => roaming() && vehicles.current.kind !== 'jet' &&
  !settings.open && !garage.open && !vehicles.open && !challenges.menuOpen && !minimap.open });
const newPlayer = isNewPlayer(storage);
settings.bindFirstDrive(roaming, () => { if (vehicles.current.kind === 'jet') vehicles.switchTo('car'); firstDrive.start(); });
const lastPlace = createLastPlace({ storage, world, rim, take: () => takePlace({ vehicle: vehicles.current, free: roaming(), world, rim,
  time: atmosphere.following ? null : atmosphere.time }) });
addEventListener('pagehide', lastPlace.save);
addEventListener('visibilitychange', () => { if (document.hidden) lastPlace.save(); });

// H returns to the point chosen for this session.
function goHome(joining = false) {
  if (mp.roomCode && (earth.active || earth.loading) && joining !== true) { car.say?.('Leave multiplayer before going home.', 4); return; }
  earthRequest++; space.restoreWorld(); earth.leave(); respawnHold.cancel(); sessionSpawn.goHome(); }

// F: put the car back on its wheels right where it is, facing the way it was pointing (keeps the clock running)
function flipUpright() {
  if (vehicles.current.flipUpright) { vehicles.current.flipUpright(); return; }
  const f = new THREE.Vector3(0, 0, 1).applyQuaternion(car.quat);
  if (Math.hypot(f.x, f.z) < 0.2) f.set(0, 1, 0).applyQuaternion(car.quat).negate();   // nose straight up/down: use the roof
  car.reset(car.pos.x, car.pos.z, Math.atan2(f.x, f.z));
}

// ---------------------------------------------------------------- input
const keys = new Set();                 // physical keys held (e.code)
// The letter each held key prints on this keyboard layout, so the key *labelled* W is throttle on AZERTY / Dvorak too
// (there it sends code KeyZ / Comma). Physical WASD keeps working as well.
const letters = new Map();              // e.code → 'KeyW' etc. from e.key
let weapons = { update() {}, clearInput() {}, shakeCamera() {} };
const clearKeys = () => { stage?.letGo(); letGoTouch(); keys.clear(); letters.clear(); weapons?.clearInput(); };
const builderListeners = new Set();
let wantBuilder = false;
const loadBuilder = lazy(async () => {
  const { createBuilder } = await import('./builder/builder.js');
  builder = createBuilder({ scene, camera, renderer, world, vehicle: car, mp, clearKeys,
    canOpen: () => !sessionSpawn.blocked && !respawnHold.blocked && !earth?.active && challenges.state === 'idle' && !settings.open,
    beforeOpen: () => { settings.close(); garage.close(); vehicles.close(); challenges.closeMenu(); minimap.toggle(false); },
    onDrive: (hit, yaw) => { respawnHold.cancel(); car.reset(hit.x, hit.z, yaw); car.pos.y = Math.max(car.pos.y, hit.y + (car.wheelReach?.() || 1)); car.savePrev(); },
  });
  if (wantBuilder) builder.setEnabled(true);
  for (const fn of builderListeners) builder.subscribe(fn);
  builderListeners.clear();
  if (window.game) window.game.builder = builder;
});
builder = {
  enabled: false, open: false, close() {}, step() {},
  subscribe(fn) { builderListeners.add(fn); fn(); },
  setEnabled(value) {
    wantBuilder = value;
    loadBuilder().catch(ignoreLoadError);
  },
};
try { wantBuilder = JSON.parse(localStorage.getItem('yr-builder-1'))?.enabled === true; } catch {}
if (wantBuilder) await loadBuilder();
settings.bindBuilder({
  get enabled() { return builder.enabled; },
  get readOnly() { return builder.readOnly; },
  subscribe: fn => builder.subscribe(fn),
  setEnabled: value => builder.setEnabled(value),
  show: () => builder.show(),
});

const loadBackup = lazy(async () => (await import('./backuppanel.js')).createBackupPanel({ settings, ranges: { 'yr-tuning-2': RANGES }, problem: () =>
  challenges.state !== 'idle' ? 'Finish or leave the race first.' : mp.inGame ? 'Leave the multiplayer game first.' : null }));
settings.bindBackup(loadBackup);

// a panel opened from the start screen closed: back to it, or drive when a game was joined
const panelClosed = () => { if (settings.open || !sessionSpawn.ready) return; if (mp.inGame) sessionSpawn.startOnline(); else startScreen.choose(); };
settings.ready(() => { clearKeys(); panelClosed(); }, () => {
  builder.close(false);
  garage.close(); vehicles.close(); challenges.closeMenu(); if (minimap.open) minimap.toggle(false);
});

const loadWeapons = lazy(async () => {
  const { createCombat, createWeapons, WeaponAudio } = await import('./arsenal.js');
  audio.WeaponAudio = WeaponAudio;
  combat = createCombat({ mp, vehicles, remotes: { forEachCombat: fn => remotes.forEachCombat(fn) }, racing: () => !!net?.watching || challenges.state !== 'idle' });
  weapons = createWeapons({ combat, scene, world, effects, audio, mp, camera, canvas: renderer.domElement,
    vehicle: () => vehicles.current,
    // Practice drones: single player, free roam, on Earth.
    practice: () => !mp.inGame && challenges.state === 'idle' && !space.away,
    blocked: () => net?.watching || combat.blocked || challenges.state !== 'idle' || sessionSpawn.blocked || respawnHold.blocked || challenges.blocked ||
      settings.open || garage.open || vehicles.open || challenges.menuOpen || builder.open || minimap.open || document.hidden || editingInput(document.activeElement),
  });
  Object.assign(window.game, { weapons, combat });
});
function checkArmament() {
  const v = vehicles.current;
  if (isTank(v) || (v.kind === 'jet' && ['fighter', 'stealth', 'heli'].includes(v.type))) loadWeapons().catch(ignoreLoadError);
}
vehicles.onSwitch(checkArmament);
vehicles.onTypeChange(checkArmament);

const mpButton = document.getElementById('mp-button');
let party;
const loadMultiplayer = lazy(async () => {
  // Hosts and joining guests must have layout and combat handlers before connecting.
  const [{ mp: client, shareEarth, createParty, createMPMenu, createChat, createCollisions, createRemotes, createRaces }] =
    await Promise.all([import('./mp/entry.js'), loadBuilder(), loadWeapons()]);
  net = client;
  for (const sub of subscriptions) sub.off = net.on(sub.type, sub.fn);
  subscriptions.clear();
  net.setVehicleSource(() => space.away || earth.blocked || !!net.earthRoom !== earth.active ? null : ({ vehicle: car, kind: vehicles.current.kind, busy: !roaming(),
    colors: cosmetics.get(vehicles.current.kind), glider: gliderColors.get(vehicles.current.kind) || {} }));
  remotes = await createRemotes({ scene, camera, minimap, world: car.world, audio, night: () => atmosphere.night, boom: (p, size) => weapons.boom?.(p, size) });
  mpMenu = createMPMenu({ mp: net, settings, tuning: { car: tuning, bike: bikeTuning, jet: jetTuning }, atmosphere, wind, gui, beforeOpen: () => garage.close() });
  shareEarth(net, () => earth, goEarth, () => goHome(true), mpMenu.say, () => widerEarth);
  const canOpen = () => !settings.open && !garage.open && !vehicles.open &&
    !challenges.menuOpen && challenges.state !== 'finished' && !builder.open && !minimap.open && !sessionSpawn.blocked && !stage;
  chat = createChat({ mp: net, clearKeys, canOpen });
  party = createParty({ mp: net, settings, canOpen, camera, car, remotes, roaming,
    onReturn: () => { if (roaming() && !world.loadedAt(car.pos.x, car.pos.z)) respawnHold.request(vehicles.current); } });
  mpCollisions = createCollisions({ mp: net, player: () => vehicles.current, vehicles: [vehicles.car, vehicles.bike, ...vehicles.aircraft],
    predictedState: remotes.predictedState, enabled: () => mpMenu.world.bump });
  createRaces({ challenges, car });
  net.on('connected', () => setTimeout(() => { if (net.inGame && !net.isHost && sessionSpawn.ready) { settings.close(); panelClosed(); } }));     // let in from the start screen: drive
  mpButton.removeEventListener('click', openMultiplayer);
  Object.assign(window.game.multiplayer, { mp: net, chat, menu: mpMenu, collisions: mpCollisions });
  window.game.remotes = remotes;
});
function openMultiplayer() {
  mpButton.disabled = true;
  loadMultiplayer().then(() => mpMenu.open()).catch(ignoreLoadError).finally(() => { mpButton.disabled = false; });
}
mpButton.disabled = false;
mpButton.addEventListener('click', openMultiplayer);

// K / the HUD's LAND button: automatic landing for the planes (autolandui.js); free roam and open multiplayer only
const autoland = createAutolandUI({ scene, world, hud: document.getElementById('hud'), current: () => vehicles.current,
  area: () => earth.world, allowed: () => challenges.state === 'idle' && !space.away && !earth?.blocked && !builder.open });
addEventListener('keydown', e => {
  if (e.gameUI || builder.open || editingInput(e.target) || editingInput(document.activeElement)) return;
  // Repeat continues an owned press; it must not resurrect one after key-up or focus/UI clearing.
  if (e.repeat && !keys.has(e.code)) return;
  if (e.code === 'Escape' && !e.defaultPrevented && escPlaying && gameFocus.playing() && challenges.state === 'idle') { document.getElementById('menu-button').click(); return; }
  keys.add(e.code);
  if (/^[a-z]$/i.test(e.key)) letters.set(e.code, 'Key' + e.key.toUpperCase());
  audio.start();
  if (!e.repeat && isKey(e, 'radio')) audio.cycleRadio();
  if (isKey(e, 'reset') && !combat.stopped) {
    if (space.planet) car.reset(car.pos.x, car.pos.z, car.heading());
    else if (space.away) goHome();
    else car.resetToSafe();
    if (!e.repeat) driveInput.resets++;
  }
  if (isKey(e, 'reset') || isKey(e, 'upright') || isKey(e, 'home')) autoland.off();
  if (isKey(e, 'autoland') && !e.repeat && !combat.stopped) autoland.toggle();
  if (isKey(e, 'upright') && !combat.stopped) flipUpright();
  if (isKey(e, 'home') && !e.repeat && !combat.stopped) goHome();
  if (isKey(e, 'camera')) camMode = (camMode + 1) % 3;
  if (isKey(e, 'lights') && !e.repeat) vehicleLights.toggle(atmosphere.night);
  if (isKey(e, 'photo') && !e.repeat) openStage(loadPhoto);
  if (isKey(e, 'replay') && !e.repeat) openReplay();
  if (isKey(e, 'units') && !e.repeat) toggleUnits();
  if (isKey(e, 'glider') && !e.repeat) { if (vehicles.current.glide) vehicles.current.glide.toggle(); else vehicles.current.say?.(vehicles.current.mesh.userData.mainRotor ? 'The helicopter has no glider' : 'The jet has its own wings', 1.5); }
  if (isKey(e, 'flapsDown') && !e.repeat && !e.ctrlKey && !e.metaKey) vehicles.current.stepFlaps?.(e.shiftKey ? -1 : 1);   // flaps down / up a notch
  if (e.code === 'Space' || e.code.startsWith('Arrow')) e.preventDefault();
});
addEventListener('keyup', e => { keys.delete(e.code); letters.delete(e.code); });
addEventListener('pointerdown', () => { if (!stage) audio.start(); });   // a click / tap counts as the first input too
addEventListener('blur', clearKeys);
addEventListener('visibilitychange', clearKeys);
// The controller (gamepad.js): a button's action goes through the same handlers as its key
const padEvent = (type, code, action) => Object.assign(new KeyboardEvent(type, { code, key: code, bubbles: true, cancelable: true }), action && { action });
const fullScreenMenu = () => {
  if (stage) return stage.root;
  if (vehicles.open || challenges.menuOpen) return 'keys';
  if (garage.open) return document.getElementById('cosmetic-garage');
  if (settings.open) return settings.panel;
  if (sessionSpawn.screen?.open) return document.getElementById('start-screen');
  if (minimap.open) return 'map';
  if (challenges.blocked) return document.getElementById('race-loading');
  return challenges.state === 'finished' ? document.getElementById('ch-done') : null;
};
// nothing is open over the game: Space and Enter are the game's, not the last button's
gameFocus.playing = () => !fullScreenMenu() && !sessionSpawn.blocked && !builder.open && !document.querySelector('dialog[open]');
const pad = createPad({
  menu: fullScreenMenu,
  key(code) {
    const at = document.activeElement || document.body;
    if (code === 'Enter' && at.matches('#ch-menu button:not(.rm-card)')) { at.click(); return; }
    at.dispatchEvent(padEvent('keydown', code)); at.dispatchEvent(padEvent('keyup', code));
  },
  act(action) {
    if (action === 'menu') { document.getElementById('menu-button').click(); return; }
    if (builder.open) return;
    document.body.dispatchEvent(padEvent('keydown', 'Pad', action)); document.body.dispatchEvent(padEvent('keyup', 'Pad', action));
  },
});
settings.bindPad(pad);
// Fingers (touchmode.js, touch.js): held buttons count as held keys, a tap goes through the same handlers as its key
renderer.domElement.addEventListener('webglcontextrestored', () => { if (world.forget()) respawnHold.request(vehicles.current); });
const touch = createTouchMode({ canvas: renderer.domElement, camera: () => look, vehicle: () => vehicles.current, stage: () => stage, settings, mp,
  audio: () => { if (!stage) audio.start(); }, playing: () => gameFocus.playing(), racing: () => challenges.state !== 'idle', starting: () => challenges.state === 'placing' || challenges.state === 'countdown',
  act: (action, code = 'Pad') => { for (const type of ['keydown', 'keyup']) document.body.dispatchEvent(padEvent(type, code, code === 'Pad' ? action : null)); } });
let padFlapsPrev = 0;
let weaponPad = null;
const input = { throttle: 0, brake: 0, steer: 0, handbrake: false, lean: false, jet: { thr: 0, pitch: 0, roll: 0, yaw: 0 } };
function readInput(dt = 0) {
  const tank = isTank(vehicles.current);
  const typing = editingInput(document.activeElement);
  const free = !stage && !typing && !builder.open && !settings.open && !garage.open && !vehicles.open;
  const k = id => free && keyDown(id, keys, letters, tank);
  input.throttle = k('throttle') ? 1 : 0;
  input.brake = k('brake') ? 1 : 0;
  input.steer = (k('steerRight') ? 1 : 0) - (k('steerLeft') ? 1 : 0);
  input.handbrake = k(vehicles.current.kind === 'jet' ? 'airBrake' : 'handbrake');
  input.lean = k('lean');
  // jet: W/S throttle lever, ↑/↓ pitch (↓ = nose up, like pulling a stick), ←/→ roll, A/D rudder / nose wheel
  const J = input.jet;
  J.manual = k('powerUp') || k('powerDown') || k('noseDown') || k('noseUp') || k('rollLeft') || k('rollRight');
  J.thr = (k('powerUp') ? 1 : 0) - (k('powerDown') ? 1 : 0);
  J.pitch = (k('noseUp') ? 1 : 0) - (k('noseDown') ? 1 : 0);
  J.roll = (k('rollRight') ? 1 : 0) - (k('rollLeft') ? 1 : 0);
  J.yaw = (k('rudderRight') ? 1 : 0) - (k('rudderLeft') ? 1 : 0);
  if (free) touch.read(input);
  const gp = pad.step(dt); weaponPad = gp;
  if (gp && pad.using) touch.pad();
  if (gp && free) {
    const gas = padValue(gp, 'throttle'), stop = padValue(gp, 'brake');
    const ax = gp.axes[0]; if (Math.abs(ax) > 0.12) input.steer = ax;
    if (gas > 0.05) input.throttle = gas;
    if (stop > 0.05) input.brake = stop;
    if (padDown(gp, 'handbrake')) input.handbrake = true;
    if (padDown(gp, 'lean')) input.lean = true;
    const padFlaps = (padDown(gp, 'flapsDown') ? 1 : 0) - (padDown(gp, 'flapsUp') ? 1 : 0);
    if (padFlaps && padFlaps !== padFlapsPrev) vehicles.current.stepFlaps?.(padFlaps);
    padFlapsPrev = padFlaps;
    if (!J.thr) J.thr = (gas > 0.05 ? gas : 0) - (stop > 0.05 ? stop : 0);   // W/S win
    if (Math.abs(gp.axes[3] ?? 0) > 0.12) J.pitch = gp.axes[3];
    if (Math.abs(gp.axes[2] ?? 0) > 0.12) J.roll = gp.axes[2];
    if (Math.abs(ax) > 0.12) J.yaw = ax;
  }
}

// ---------------------------------------------------------------- camera
// Chase cam that follows the car's heading with a little lag, so drifts show the car sideways.
// Looking around with the mouse or the right stick (mouselook.js): turns the finished view of a frame
const look = createMouseLook({ canvas: renderer.domElement, storage, blocked: () => !!stage || builder.open || settings.open || garage.open || vehicles.open || challenges.menuOpen || minimap.open || sessionSpawn.blocked || space.away,
  fires: () => vehicles.current.kind === 'jet' && ['fighter', 'stealth', 'heli'].includes(vehicles.current.type) });
settings.bindLook(look);
const groundAt = (x, z, y) => (earthWorld || world).heightAt(x, z, y);
const lookAround = dt => {
  if (crashView.active && !crashView.outside) { look.rest(); return; }      // the hit: the head stays where it was
  const v = vehicles.current, stick = weaponPad && v.kind !== 'jet' && !isTank(v) && challenges.state !== 'finished' && !look.blocked();
  look.apply(camera, v.renderPos, camMode === 2 && !crashView.outside && ((v.mesh?.userData.cockpit ?? v.mesh?.userData.interior)?.head ?? true), groundAt, dt, v.vel.length(), stick ? weaponPad.axes[2] : 0, stick ? weaponPad.axes[3] : 0);
};
const cockpitView = createCockpitView(camera), mirrors = createMirrors({ renderer, scene, clouds: atmosphere.sheet });
const crashView = createCrashView(camera);    // first person while an aircraft crashes
const seatEnv = { dt: 0, night: 0, lights: false, input: null, engine: null, weapons: null };      // what a dashboard shows besides the vehicle
let camMode = 0;
let seatDials = false, seatInside = false, seatGround = false;
let shakeScale = 1;                     // Settings: camera shake
let earthWorld = null;                  // the generated area while in Earth mode (earth/earthmode.js), for camera ground
const camPos = new THREE.Vector3(), camLook = new THREE.Vector3(), tmp = new THREE.Vector3(), fw = new THREE.Vector3();
let glideCam = 0;                       // 0 = driving camera, 1 = gliding camera (pulled back, follows the flight path)
let camYaw = null, camPitch = 0, camY = null, shakeT = 0, shake = 0;
const jUp = new THREE.Vector3(), jDir = new THREE.Vector3();
const jLastPos = new THREE.Vector3(), jMove = new THREE.Vector3();
let jFollowing = false, camCeiling = Infinity;
// Ask from the vehicle's level: an overhead deck is a ceiling, not supporting ground.
// Preview the camera's motion so it descends before the slab edge. The slab in bridges.js
// is 1.2 m deep; leave another 0.5 m below it. Retain the ceiling briefly on exit so tall chase views rise smoothly.
function chaseCeiling(position, rp, velocity, dt) {
  let ceiling = Infinity;
  const speed = Math.hypot(velocity.x, velocity.z);
  const reach = Math.min(100, Math.max(12, speed * 0.8, (position.y - rp.y) * 6));
  const lookX = speed > 0.1 ? velocity.x : rp.x - position.x;
  const lookZ = speed > 0.1 ? velocity.z : rp.z - position.z;
  const lookLength = Math.hypot(lookX, lookZ) || 1;
  for (let distance = 0; distance <= reach; distance += 2) {
    const x = position.x + lookX / lookLength * distance;
    const z = position.z + lookZ / lookLength * distance;
    const surfaceWorld = space.planet || earthWorld || world;
    const low = surfaceWorld.heightAt(x, z, rp.y), deck = surfaceWorld.heightAt(x, z);
    if (deck > low + 0.01 && deck > rp.y + 0.8)
      ceiling = Math.min(ceiling, deck - 1.7 + Math.max(0, distance - 6) * 0.2);
  }
  camCeiling = Math.min(ceiling, camCeiling + dt * 6);
  if (camCeiling >= position.y && ceiling === Infinity) camCeiling = Infinity;
  return camCeiling;
}
function clampChaseCamera(rp, clearance) {
  const surfaceWorld = space.planet || earthWorld || world;
  const ground = surfaceWorld.heightAt(camPos.x, camPos.z, rp.y);
  // Never enter the slab, including when starting/teleporting beneath one.
  const deck = surfaceWorld.heightAt(camPos.x, camPos.z);
  const overhead = deck > ground + 0.01 && deck > rp.y + 0.8;
  if (overhead) camPos.y = Math.min(camPos.y, deck - 1.7);
  const gh = ground + (overhead ? 0.6 : clearance);
  if (camPos.y < gh) camPos.y = gh;
  clampAboveRoof(rp, clearance);
}
// a roof the vehicle is on (or above): the camera stays over it, not inside the building (roofs.js)
function clampAboveRoof(rp, clearance) {
  const roof = vehicles.current.world?.roofUnder?.(camPos.x, camPos.z, rp.y + 0.5) ?? -Infinity;
  if (camPos.y < roof + clearance) camPos.y = roof + clearance;
}
// jet: chase camera behind the flight path that rolls part way with the wings; cockpit view on C
function updateJetCamera(dt) {
  const v = vehicles.current, rp = v.renderPos;
  fw.set(0, 0, 1).applyQuaternion(v.renderQuat); jUp.set(0, 1, 0).applyQuaternion(v.renderQuat);
  const sp = v.vel.length(), down = v.mode === 'crashed' && !!v.wreck;
  if (down) { if (!jFollowing) jDir.copy(v.vel); jDir.y = 0; if (jDir.lengthSq() < .01) jDir.copy(fw).setY(0); jDir.normalize(); }      // a wreck turns and rolls under a steady view
  else if (sp > 30 && v.mode === 'air') jDir.copy(v.vel).divideScalar(sp).lerp(fw, 0.45).normalize(); else jDir.copy(fw);
  shake = Math.max(shake * Math.exp(-dt * 6), v.hit * 0.02, v.landing * 0.4); v.landing *= Math.exp(-dt * 8); shakeT += dt * 31;
  const roll = down ? 0 : v.mode === 'air' ? 0.6 : 0.2;
  const upB = tmp.set(0, 1, 0).lerp(jUp, roll).normalize();
  if (camMode === 2) {
    camCeiling = Infinity;
    const eye = v.mesh?.userData.cockpit?.eye ?? v.cam?.eye;
    camera.position.copy(rp).addScaledVector(jUp, eye?.[0] ?? 1.05).addScaledVector(fw, eye?.[1] ?? 2.9);   // eye: aircraft types' seat
    if (v.mesh?.userData.cockpit?.fit && eye[2]) camera.position.addScaledVector(tmp.crossVectors(jUp, fw), eye[2]);   // a seat beside the middle: metres to the left
    camLook.copy(camera.position).addScaledVector(fw, 50);
    camera.up.copy(jUp);
  } else {
    const scale = v.mesh?.userData.chaseScale ?? 1, dist = scale * (camMode === 1 ? 46 : 19 + Math.min(sp, 300) * 0.012) * (v.cam?.chaseDistance ?? 1),
      high = scale * (camMode === 1 ? 12 : 4.6) * (v.cam?.chaseHeight ?? 1);
    const target = fw.clone().copy(rp).addScaledVector(jDir, -dist).addScaledVector(upB, high);
    if (v.mode === 'air') camCeiling = Infinity;
    if (v.mode !== 'air') target.y = Math.min(target.y, chaseCeiling(target, rp, v.vel, dt));
    // Carry the camera with the rendered jet before easing changes in the viewing offset.
    // Smoothing absolute positions made the jet outrun the camera, triggering repeated snaps.
    jMove.subVectors(rp, jLastPos);
    if (!jFollowing || jMove.lengthSq() > 10000) camPos.copy(target);
    else camPos.add(jMove).lerp(target, 1 - Math.exp(-dt * (v.mode === 'air' ? 9 : 14)));
    if (v.mode === 'air') {
      const gh = (earthWorld || world).heightAt(camPos.x, camPos.z) + 1.2; if (camPos.y < gh) camPos.y = gh;
      clampAboveRoof(rp, 1.2);
    } else clampChaseCamera(rp, 1.2);
    if (down) camPos.y = Math.max(camPos.y, ((earthWorld || world).waterLevelAt?.(camPos.x, camPos.z) ?? -Infinity) + 1.6);
    camera.position.copy(camPos);
    camera.position.x += Math.sin(shakeT * 1.3) * shake * shakeScale; camera.position.y += Math.sin(shakeT * 1.7 + 1) * shake * shakeScale;
    camLook.copy(rp).addScaledVector(jDir, down ? 4 : 25).addScaledVector(upB, 2);
    camera.up.copy(upB);
  }
  jLastPos.copy(rp); jFollowing = camMode !== 2;
  camera.lookAt(camLook);
  camYaw = Math.atan2(fw.x, fw.z); camY = rp.y; camPitch = 0;
  if (camMode === 2 && v.type !== 'ship') { setInsideFov(camera, 'jet', v.mesh?.userData.cockpit); return; }
  const fov = 68 + Math.min(sp * 3.6, 1500) * 0.012;
  camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix();
}
function updateCamera(dt) {
  if (crashView.place(dt, shakeScale)) { jFollowing = false; camCeiling = Infinity; camYaw = null; camY = null; return; }
  if (vehicles.current.cam?.jet || vehicles.current.wreck || (camMode === 2 && vehicles.current.mesh?.userData.cockpit)) { updateJetCamera(dt); return; }
  jFollowing = false;
  const tank = isTank(vehicles.current);
  if (camMode === 2 && vehicles.current.mesh?.userData.interior) {
    camCeiling = Infinity;
    vehicles.current.mesh.userData.interior.camera(camera);
    camYaw = null; camY = null;
    setInsideFov(camera, vehicles.current.kind, vehicles.current.mesh.userData.interior);
    return;
  }
  const vc = vehicles.current.cam || {};
  fw.set(0, 0, 1).applyQuaternion(car.renderQuat);
  if (tank) tankGunRay(car.mesh, tmp, fw);
  const sp = car.vel.length();
  const gl = car.glide?.active, hs = Math.hypot(car.vel.x, car.vel.z);
  glideCam += ((gl ? 1 : 0) - glideCam) * Math.min(1, dt * 1.5);
  const yaw = !tank && gl && hs > 4 ? Math.atan2(car.vel.x, car.vel.z) : Math.atan2(fw.x, fw.z);
  if (camYaw === null) camYaw = yaw;
  let d = yaw - camYaw; d = Math.atan2(Math.sin(d), Math.cos(d));
  camYaw += d * Math.min(1, dt * (car.drifting ? 3.5 : gl ? 4 : 11));
  // follow the hill's overall slope (sampled 8 m ahead and behind), not the car's bounce over each ground
  // triangle – copying every little pitch and bob is what made the view shake at speed
  const rp = car.renderPos, hx = Math.sin(camYaw), hz = Math.cos(camYaw);
  const surfaceWorld = space.planet || earthWorld || world;
  const slope = Math.atan2(surfaceWorld.terrainAt(rp.x + hx * 8, rp.z + hz * 8) - surfaceWorld.terrainAt(rp.x - hx * 8, rp.z - hz * 8), 16);
  const airborne = !car.grounded && car.airTime > 0.2;
  const pathPitch = Math.atan2(car.vel.y, hs + 1);                   // gliding: look along the glide path
  camPitch += ((gl ? pathPitch * 0.8 : airborne ? camPitch : slope * 0.6) - camPitch) * Math.min(1, dt * 3);
  const firstView = camY === null;
  if (firstView) camY = rp.y;
  camY += (rp.y - camY) * Math.min(1, dt * (airborne ? 4 : 7));
  // shake: only impacts and hard landings
  shake = Math.max(shake * Math.exp(-dt * 6), car.hit * 0.025, car.landing * 0.35);
  car.landing *= Math.exp(-dt * 8);
  const amp = shake * shakeScale;
  shakeT += dt * 31;
  if (camMode === 2) {          // nose cam
    camCeiling = Infinity;
    tmp.set(...(vc.nose || [0, 0.62, 0.9])).applyQuaternion(car.renderQuat).add(car.renderPos);
    camera.position.copy(tmp);
    camLook.copy(tmp).add(fw.multiplyScalar(10));
    camera.up.set(0, 1, 0).applyQuaternion(car.renderQuat);
  } else {
    let dist = camMode === 1 ? 12 : (vc.dist ?? 5.4) + Math.min(sp, 75) * (vc.distPerSpeed ?? 0.022), high = camMode === 1 ? 4.5 : (vc.high ?? 1.85);
    if (glideCam > 0.001) { dist += (13 + Math.min(sp, 60) * 0.05 - dist) * glideCam; high += (2.8 - high) * glideCam; }
    const cx = Math.sin(camYaw), cz = Math.cos(camYaw);
    tmp.set(car.renderPos.x - cx * dist, camY + high - Math.sin(camPitch) * dist, car.renderPos.z - cz * dist);
    tmp.y = Math.min(tmp.y, chaseCeiling(tmp, rp, car.vel, dt));
    // Race start/cancel teleports: focus streaming on the destination immediately, like the aircraft camera.
    if (firstView || camPos.distanceToSquared(tmp) > 10000) camPos.copy(tmp);
    else camPos.lerp(tmp, 1 - Math.exp(-dt * 22));
    clampChaseCamera(rp, 0.9);
    camera.position.copy(camPos);
    camera.position.x += Math.sin(shakeT * 1.3) * amp; camera.position.y += Math.sin(shakeT * 1.7 + 1) * amp;
    camLook.set(car.renderPos.x + cx * 5, camY + 0.9 + Math.sin(camPitch) * 5, car.renderPos.z + cz * 5);
    camera.up.set(0, 1, 0);
  }
  camera.lookAt(camLook);
  if (glideCam > 0.001 && camMode !== 2) camera.rotateZ(-car.glide.bank * 0.3 * glideCam);   // lean into the bank a little
  if (vc.roll && camMode !== 2 && !(glideCam > 0.001)) camera.rotateZ(-car.lean * vc.roll);   // bike: the view leans a little with it
  const fov = 66 + Math.min(sp * 3.6, 280) * 0.085 + (car.lonAcc > 4 ? 2 : 0);
  camera.fov += (fov - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix();
}

// ---------------------------------------------------------------- loop
onComfort(c => { shakeScale = c.shake; }, true); createComfortSettings(document.getElementById('comfort-content')); createInsideSetting(document.getElementById('inside-row'));
const STEP = 1 / 120;
let acc = 0, last = performance.now(), fps = 60, frames = 0, fpsT = 0, drawn3D = false, last3D = -Infinity;
const speedEl = document.getElementById('speed'), infoEl = document.getElementById('info');
const vmsgEl = Object.assign(document.createElement('div'), { id: 'veh-msg' }); document.getElementById('hud').append(vmsgEl);
new ResizeObserver(([e]) => document.body.style.setProperty('--strip', e.target.offsetHeight + 'px')).observe(document.getElementById('hud'));   // from the seat "Watch the replay" stays under the strip
// bike / jet read-out (throttle, height, warnings…) sits above the speed, clear of the help text bottom-right
const vlineEl = Object.assign(document.createElement('div'), { id: 'veh-line' });
const gearEl = document.getElementById('gear'), revsEl = document.getElementById('revs'), revsBar = revsEl.firstElementChild;
speedEl.before(vlineEl);
// speed number + unit label (km/h ⇄ mph). U and Settings change the display units.
const speedNumEl = document.getElementById('speed-num'), speedUnitEl = document.getElementById('speed-unit');
let speedInMach = false;
const showUnits = () => {
  const v = vehicles.current;
  const reading = v === space.ship ? v.speedReading(speedInMach) : v.kind === 'jet' ? aircraftSpeed(car.vel.length(), speedInMach) : null;
  if (reading) speedInMach = reading.inMach;
  else speedInMach = false;
  const unit = reading ? reading.unit : speedUnit();
  if (unit !== speedUnitEl._last) { speedUnitEl.textContent = unit; speedUnitEl._last = unit; }
  const spd = reading ? reading.value : speedValue(car.vel.length());
  if (spd !== speedNumEl._last) { speedNumEl.textContent = spd; speedNumEl._last = spd; }
  document.querySelectorAll('[data-kmh]').forEach(el => { el.textContent = fmtKmh(+el.dataset.kmh); });
};
onUnits(showUnits); showUnits();
// Debug readout (F8, or open the game with ?debug): what this browser actually sends the game, so a player can
// screenshot it when a control doesn't work on their machine.
const BUILD = '2026-11-14 cosmetics and street map';
const dbgEl = Object.assign(document.createElement('pre'), { id: 'debug-readout' });
dbgEl.hidden = !/[?&]debug\b/.test(location.search);
document.body.append(dbgEl);
addEventListener('keydown', e => { if (e.code === 'F8' && !e.repeat) { dbgEl.hidden = !dbgEl.hidden; e.preventDefault(); } });
let dbgT = 0;
function updateDebug(dt) {
  if (dbgEl.hidden || (dbgT -= dt) > 0) return;
  dbgT = 0.2;
  const v = vehicles.current, J = input.jet, f2 = x => (+x).toFixed(2);
  const held = [...keys].map(c => letters.has(c) && letters.get(c) !== c ? `${c}→${letters.get(c).slice(3)}` : c).join(' ') || '(none)';
  const pads = [...(navigator.getGamepads?.() || [])].filter(Boolean).map(gp => {
    const st = gp.mapping !== 'standard' ? 'IGNORED (not standard layout)' : pad.live(gp.index) ? 'in use' : 'waiting to be touched';
    const ax = gp.axes.map((a, i) => Math.abs(a) > 0.05 ? `a${i}=${f2(a)}` : '').filter(Boolean).join(' ');
    const bt = gp.buttons.map((b, i) => b.pressed || b.value > 0.05 ? `b${i}=${f2(b.value)}` : '').filter(Boolean).join(' ');
    return `  #${gp.index} ${gp.id.slice(0, 48)} [${gp.mapping || 'no mapping'}] ${st}\n     ${ax || 'axes at rest'} · ${bt || 'no buttons'}`;
  });
  let saved = ''; try { saved = localStorage.getItem('yr-tuning-jet-1') || '(none)'; } catch { saved = '(blocked)'; }
  dbgEl.textContent = [
    `DEBUG (F8 hides) · build ${BUILD}`,
    `${navigator.userAgent.replace(/^Mozilla\/5\.0 /, '').slice(0, 110)}`,
    `page focused: ${document.hasFocus() ? 'yes' : 'NO – click the game'} · typing in: ${document.activeElement?.tagName || '-'} · fps ${Math.round(fps)}`,
    `menus: settings ${settings.open ? 'OPEN (game keys off)' : 'closed'} · vehicle ${vehicles.open ? 'open' : 'closed'} · map ${minimap.open ? 'open' : 'closed'}`,
    `keys held: ${held}`,
    `game input: throttle ${f2(input.throttle)} brake ${f2(input.brake)} steer ${f2(input.steer)} space ${input.handbrake ? 'on' : 'off'}`,
    `jet input: thr ${f2(J.thr)} pitch ${f2(J.pitch)} roll ${f2(J.roll)} yaw ${f2(J.yaw)}${J.hold ? ' · HELD (race start)' : ''}`,
    v.kind === 'jet' ? `jet: ${v.mode} · lever ${Math.round(v.throttle * 100)}% · thrust ${v.t.thrust} · lever rate ${v.t.throttleRate}/s` : `vehicle: ${v.kind}`,
    `saved jet settings: ${saved.slice(0, 120)}`,
    `gamepads: ${pads.length ? '\n' + pads.join('\n') : 'none'}`,
  ].join('\n');
}
let horizon, horizonRequested = false;
// ---------------------------------------------------------------- photo mode
// Not in multiplayer races (the others play on), nor while something else has the screen or the ground is loading.
const stageHolds = () => !sessionSpawn.blocked && !respawnHold.blocked && !challenges.blocked && !space.away && !earth.loading && !earth.blocked && !builder.open && !(mp.inGame && challenges.state !== 'idle');
const stageAllowed = () => !stage && stageHolds();
// The replay: always recording the last seconds (replaybuffer.js); the view (replay.js) loads when first used. A small
// button offers it after a crash or a jump.
const replayBuffer = createReplayBuffer(), moment = createMoments(), replayOffer = document.getElementById('replay-offer');
let offerT = 0;
const offerReplay = (text, s) => { offerT = s; replayOffer.firstElementChild.textContent = text; replayOffer.lastElementChild.textContent = keyText('{replay}'); replayOffer.hidden = false; };
const loadReplay = lazy(async () => {
  const { createReplay } = await import('./replay.js');
  loadReplay.ready = createReplay({ camera, buffer: replayBuffer, vehicle: () => vehicles.current, groundAt, close: closeStage,
    ready: (x, z) => earth.active || world.loadedAt(x, z) || !world.mapContains(x, z, 0), trees: (x, z, r, cb) => { if (!earth.active) world.treesNear(x, z, r, cb); } });
});
const openReplay = () => openStage(loadReplay);
replayOffer.addEventListener('click', () => { replayOffer.blur(); openReplay(); });
const replayButton = document.getElementById('replay-button');
replayButton.disabled = false; replayButton.addEventListener('click', openReplay);
function recordReplay(dt) {
  replayBuffer.record(vehicles.current, dt, camMode === 2 && !crashView.outside);
  const what = moment(vehicles.current, dt);
  if (what) { replayBuffer.mark(what); if (stageAllowed()) offerReplay('Watch the replay', 8); }
}
const loadPhoto = lazy(async () => {
  const { createPhotoMode } = await import('./photomode.js');
  loadPhoto.ready = createPhotoMode({ camera, renderer, canvas: renderer.domElement, scene, at: () => car.renderPos, groundAt, atmosphere,
    draw: view => drawView(() => { if (horizon && !earth.active && view.position.y < 14000) horizon(view, graphics, atmosphere, space); else space.render(view); }),
    timeLocked: () => mp.inGame, hidden: ['pin-ribbon', 'pin-beacon', 'race-markers', 'map-rim-ring', 'autoland-beacon', 'autoland-strip'], close: closeStage });
});
function openStage(load) {
  if (!stageAllowed()) return;
  load().then(() => {
    if (!stageAllowed()) return;
    settings.close(); garage.close(); vehicles.close(); challenges.closeMenu(); if (minimap.open) minimap.toggle(false);
    crashView.end(); clearKeys(); cockpitView(vehicles.current.mesh, false, vehicles.current);
    if (load.ready.open() === false) { offerReplay('Drive a little first, then watch the replay', 3); return; }
    offerT = 0; replayOffer.hidden = true;
    stage = load.ready; stage.vehicle = vehicles.current; document.body.classList.add('stage-open'); audio.ctx?.suspend?.();
  }).catch(ignoreLoadError);
}
function closeStage(now = false) {
  if (!stage || (now !== true && stage.leave?.() === false)) return;
  const was = stage; stage = null; was.end(); document.body.classList.remove('stage-open'); clearKeys(); audio.ctx?.resume?.();
}
const photoButton = document.getElementById('photo-button');
photoButton.disabled = false; photoButton.addEventListener('click', () => openStage(loadPhoto));
function frame(now) {
  requestAnimationFrame(frame);
  if (graphics.half && now - last < 26) return;          // an even 30 a second (graphics.js RUNGS)
  if (stage && (stage.vehicle !== vehicles.current || !stageHolds())) closeStage(true);     // a multiplayer race began, or a respawn
  if (!stage) wind.update(Math.max(0, (now - last) / 1000));
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  readInput(dt); touch.frame(dt);
  space.update(dt);
  const home = !space.away && !earth.active;           // in Yamhill (not in space, on a planet or on Earth)
  minimap.setSpaceAway?.(space.away);
  if (space.away && !minimap.setSpaceAway && minimap.open) minimap.toggle(false);
  challenges.holdInput(input);
  if (!stage) autoland.frame(input);
  respawnHold.update(dt);
  if (!stage || mp.inGame) combat.update(dt);
  // the V picker and the race menu pause the game like the Garage (race clock too), except in multiplayer where the
  // others play on
  // where the showroom is up, and what stands in it
  const room = stage ? '' : garage.open ? 'paint' : vehicles.open ? 'garage' : sessionSpawn.home ? 'home' : '';
  front.look(room, room === 'paint' ? garage.kind : room === 'garage' ? vehicles.shown.kind : vehicles.current.kind, room === 'garage' ? vehicles.shown.type : vehicles.getType(room === 'paint' ? garage.kind : vehicles.current.kind));
  const picking = (vehicles.open || challenges.menuOpen || settings.open) && !mp.inGame, frozen = !!net?.watching || garage.open || picking || builder.open || !!stage;
  if (challenges.blocked || crossing) acc = 0;
  acc += crossing || sessionSpawn.blocked || frozen || respawnHold.blocked || challenges.blocked || earth.blocked ? 0 : dt;
  while (acc >= STEP && !crossing && !challenges.blocked && !respawnHold.blocked && !earth.blocked && !builder.open) { car.savePrev(); if (!combat.stopped) { autoland.step(STEP, input); car.step(STEP, input); if (earth.active && !space.away) challenges.constrain(); if (home) { builder.step(vehicles.current); mpCollisions?.step(STEP); challenges.constrain(); rim?.constrain(car); } } acc -= STEP; }
  if (home || (earth.active && !space.away && challenges.state !== 'idle')) challenges.update(picking || builder.open || stage ? 0 : dt);
  if (crossing) acc = 0;
  car.interpolate(acc / STEP);          // draw the car between physics steps so motion is smooth
  car.input = input;
  if (stage) stage.pose?.(dt); else car.syncMesh(dt);
  vehicleLights.update(dt, vehicles.current, atmosphere.night, input, !!stage);
  if (!stage) { glider.update(dt, vehicles.current === vehicles.car); bikeGlider.update(dt, vehicles.current === vehicles.bike); }
  car.mesh.updateMatrixWorld(true);
  if (!stage) weapons.update(dt, keys, weaponPad);
  if (!frozen && !sessionSpawn.blocked && !respawnHold.blocked && !challenges.blocked) recordReplay(dt);
  if (offerT > 0 && (offerT -= dt) <= 0) replayOffer.hidden = true;
  const wasCrash = crashView.active;
  crashView.update(frozen ? 0 : dt, vehicles.current, camMode === 2 && !builder.open && !stage && !vehicles.current.inSpace);
  if (wasCrash && !crashView.active) look.rest();
  const seatView = camMode === 2 && !crashView.outside;        // in the seat, with its cabin and instruments
  effects.update(frozen || sessionSpawn.blocked ? 0 : dt, stage?.actor || car);
  drivingFX.update(frozen || sessionSpawn.blocked ? 0 : dt, car);
  if (!stage) wreckFx.update(frozen || sessionSpawn.blocked ? 0 : dt, vehicles.current.wreck || null);
  if (!frozen && warmup.done && !vehicles.current.wreck) breakupOf(vehicles.current)?.prepare(.7);      // the cut of the model, ready before it is needed
  cosmetics.setWetness(atmosphere.wetness); cosmetics.setWeather(atmosphere.wetness, atmosphere.rain, atmosphere.snowCover, atmosphere.falls === 'snow');
  cosmetics.update(frozen || sessionSpawn.blocked ? 0 : dt, vehicles.current);
  atmosphere.update(stage ? 0 : dt, camera, space.away, { earth: earth.active, low: graphics.level === 'low' });
  const distant = home && !sessionSpawn.blocked && camera.position.y < 14000;
  if (distant && !horizonRequested) {
    horizonRequested = true;
    import('./farterrain.js').then(m => m.createHorizon(world, scene))
      .then(render => { horizon = render; clouds.high = render.high; }).catch(e => console.warn('Distant terrain unavailable', e));
  }
  clouds.update(stage ? 0 : dt, camera, space.away, distant && !!horizon);
  // after the atmosphere's fog: view distance; Auto and automatic resolution measure only frames of real play
  graphics.frame(dt, !(sessionSpawn.blocked || frozen || respawnHold.blocked || challenges.blocked || builder.open || !!stage || minimap.open || settings.open || !warmup.done || document.hidden), home && world.pendingTiles() > 0,
    // Auto may change the level now: no race, and standing still or behind a menu
    challenges.state === 'idle' && !mp.inGame && !stage && !document.hidden && !sessionSpawn.blocked && !respawnHold.blocked && !challenges.blocked && warmup.done
      && (minimap.open || settings.open || frozen || (car.vel.lengthSq() < 1 && car.mode !== 'air')), drawn3D && (minimap.open || sessionSpawn.blocked) && !mp.inGame && !sessionSpawn.loading);
  windView.update(dt);
  audio.view(seatView, frozen || sessionSpawn.blocked || respawnHold.blocked || challenges.blocked || earth.blocked);
  if (!stage) audio.update(car, input, dt, atmosphere);
  if (camMode === 2 && !builder.open) ensureGroundInterior(vehicles.current.mesh, vehicles.current.kind, vehicles.current.type);
  seatEnv.dt = dt; seatEnv.night = atmosphere.night; seatEnv.lights = vehicleLights.on; seatEnv.input = input; seatEnv.engine = audio.ctx?.state === 'running' ? audio.engine?.st : null; seatEnv.weapons = weapons.guided ? weapons : null;
  cockpitView(vehicles.current.mesh, seatView && !builder.open && !stage, vehicles.current, seatEnv);
  const seat = seatView && !builder.open && !stage ? vehicles.current.mesh.userData : null;
  const dials = !!seat?.cockpit?.dials; if (dials !== seatDials) { seatDials = dials; document.body.classList.toggle('seat-dials', dials); }   // speed and weapons are on the instruments: small boxes
  const inside = !!(seat?.cockpit ?? seat?.interior); if (inside !== seatInside) { seatInside = inside; document.body.classList.toggle('seat-inside', inside); }
  const ground = !!seat?.interior; if (ground !== seatGround) { seatGround = ground; document.body.classList.toggle('seat-ground', ground); }   // cars and bikes: the dash shows the speed, so a small strip too   // the replay offer keeps off the instruments
  { const cabin = seat?.cockpit ?? seat?.interior; shelter.value = cabin?.head && !cabin.open ? 2 : 0; }           // no rain or snow falls in a closed cabin (`head`: AGENTS.md "Closed cabin")
  if (stage) { stage.frame(dt, weaponPad); camera.updateMatrixWorld(); }
  else if (builder.open) builder.update(dt); else if (!space.updateCamera(camera, camMode, dt)) { updateCamera(dt); lookAround(dt); }
  if (!stage) weapons.shakeCamera(dt, shakeScale);
  if (seat?.interior && !space.away) keepSeatClear(camera, vehicles.current, groundAt);      // rolled over: the eye stays out of the ground
  party?.draw();
  combat.draw();
  space.prepare(camera);
  prepareEdge(now);
  earth.update(dt, camera); earthWorld = earth.world;
  if (home) world.tick?.(now / 1000);
  // the full map being zoomed / dragged (and 300 ms after: minimap.busy) gets the main thread: no world building then.
  // Race loading always builds/renders, even if a map gesture was left active behind its overlay.
  // Paused for ground to load: build faster (not while the spawn map waits for a click: the player may zoom any moment)
  const raceLoading = challenges.blocked, mapBusy = minimap.busy && !raceLoading;
  if (picture) world.woods.view = camMode === 2 || stage ? null : camera;
  if (home && !earth.loading && !mapBusy) {
    if (sessionSpawn.loading) world.updateLOD(car.pos, null, 8);
    else if (!sessionSpawn.blocked) world.updateLOD(camera.position, builder.open || stage ? null : car.vel, respawnHold.blocked || raceLoading ? 8 : 0);
  }
  const focus = stage?.focus || party?.spectator.focus || car.renderPos;
  if (home) world.updateShadows(focus);
  const inValley = home && !sessionSpawn.blocked;
  farShadows.update(dt, camera.position, SUN_DIR, graphics.settings, inValley);
  sun.position.copy(focus).addScaledVector(SUN_DIR, 160);   // shadow camera spans 60..260 m from the sun
  sun.target.position.copy(focus);
  if (!space.away) directions.update(dt);
  if (home) { pinGuide.update(dt); rimRing?.update(car.renderPos); }
  remotes.update(dt);
  // vehicle shader warm-up / pictures: not while the full map is open (a shader compile is a long frame), except while
  // the chosen start point loads. Race loading owns scene compilation; defer unrelated vehicle warm-up.
  const holdWarmup = !picturesReady || raceLoading || (!!room && !sessionSpawn.loading) || (minimap.open && !(sessionSpawn.loading && !mapBusy));
  if (!holdWarmup) warmup.step();
  if (!holdWarmup && warmup.done && !vehicleThumbs.started) vehicleThumbs.start(['car', 'bike', 'jet'].map(k => [k, vehicles.getType(k)]));
  // the full map (M, or the spawn map) covers the screen: the 3D view, dimmed behind it, holds its last frame (one is
  // drawn if there is none yet: the spawn map opens before the first frame); in multiplayer ~4 times a second (mapview.js)
  if (challenges.menuOpen && !raceLoading) drawn3D = false;      // the race menu covers the whole window
  else if (room) { front.draw(dt); drawn3D = false; }
  else if (picturesReady && (raceLoading || draw3D({ open: minimap.open, drawn: drawn3D, multiplayer: mp.inGame, spawn: sessionSpawn.blocked, busy: mapBusy, now, last: last3D }))) {
    mirrors.frame(dt, vehicles.current.mesh, camMode === 2 && !builder.open && !stage && !space.away ? vehicles.current.mesh.userData.interior : null, graphics.level);
    drawView(() => { if (distant && horizon) horizon(camera, graphics, atmosphere, space); else space.render(camera); });
    drawn3D = true; last3D = now;
  }
  spaceMapElapsed += dt;
  if (spaceMapElapsed >= .25) {
    spaceMapElapsed = 0;
    if (space.ship?.inSpace) spaceMapState.shipPos.copy(space.ship.spacePos); else spaceMapState.shipPos.set(0, 0, 0);
    spaceMapState.targetId = space.targetId;
    minimap.setSpaceState?.(spaceMapState);
  }
  minimap.update(car.renderPos.x, car.renderPos.z, Math.atan2(fw.set(0, 0, 1).applyQuaternion(car.renderQuat).x, -fw.z), car.vel.length(), dt);
  if (firstDrive.active && !stage) {
    driveInput.throttle = input.throttle; driveInput.brake = input.brake; driveInput.steer = input.steer;
    driveInput.speed = car.vel.length(); driveInput.camera = camMode; driveInput.map = minimap.open;
    firstDrive.update(dt);
  }
  lastPlace.update(dt);
  frames++; fpsT += dt;
  if (fpsT > 0.5) { fps = frames / fpsT; frames = 0; fpsT = 0; }
  const v = vehicles.current;
  const reading = v === space.ship ? v.speedReading(speedInMach) : v.kind === 'jet' ? aircraftSpeed(car.vel.length(), speedInMach) : null;
  if (reading) speedInMach = reading.inMach;
  else speedInMach = false;
  const spd = reading ? reading.value : speedValue(car.vel.length());
  if (spd !== speedNumEl._last) { speedNumEl.textContent = spd; speedNumEl._last = spd; }
  const unit = reading ? reading.unit : speedUnit();
  if (unit !== speedUnitEl._last) { speedUnitEl.textContent = unit; speedUnitEl._last = unit; }
  // the gear and the revs the sound is playing (audio/engines.js); vehicles without gears show none
  const voice = audio.ctx?.state === 'running' && v.kind !== 'jet' ? audio.engine : null, motor = voice?.part?.p, gears = motor?.gears || 0;
  const gear = gears > 1 ? (input.brake > 0 && !input.throttle && v.vel.dot(fw.set(0, 0, 1).applyQuaternion(v.quat)) < -.5 ? 'R' : String(voice.st.gear + 1)) : '';
  if (gear !== gearEl._last) { gearEl.textContent = gear; gearEl.hidden = revsEl.hidden = !gear; gearEl._last = gear; }
  if (gear) { const revs = Math.round(24 * Math.min(1, voice.st.rpm / motor.redline)); if (revs !== revsEl._last) { revsBar.style.width = `${revs / .24}%`; revsEl.classList.toggle('red', revs > 21); revsEl._last = revs; } }
  const info = `<span>${v.name}</span>${car.drifting ? '<b> Drift</b>' : ''}`;
  if (info !== infoEl._last) { infoEl.innerHTML = info; infoEl._last = info; }
  const vline = v.hudInfo ? v.hudInfo().replace(/ · $/, '') : '';
  if (vline !== vlineEl._last) { vlineEl.innerHTML = promptText(vline); vlineEl._last = vline; }
  if (!stage) v.msgT = (v.msgT || 0) - dt;
  const msg = v.msgT > 0 && (v.kind !== 'car' || (touch.on && challenges.state === 'idle')) ? v.msg : '';      // a phone says in a car too why the game waits
  if (msg !== vmsgEl._last) { vmsgEl.textContent = promptText(msg); vmsgEl._last = msg; }
  if (weaponPad && !frozen) pad.feel(v, weaponPad);
  updateDebug(dt);
}
requestAnimationFrame(frame);
onKeys(() => { clearKeys(); vlineEl._last = vmsgEl._last = null; });    // a changed key: held ones let go, messages redrawn

// The size is the canvas's own on the page: after a phone is turned innerWidth can still be the old one for a while
let fitted = [innerWidth, innerHeight];
function fit() {
  const { clientWidth: w, clientHeight: h } = renderer.domElement; if (!w || !h) return;
  fitted = [w, h];
  camera.aspect = w / h; camera.updateProjectionMatrix();
  renderer.setSize(w, h); graphics.resize(); drawn3D = false;    // resizing cleared it: draw one behind an open map
}
addEventListener('resize', fit);
new ResizeObserver(() => { const v = renderer.domElement; if (v.clientWidth !== fitted[0] || v.clientHeight !== fitted[1]) fit(); }).observe(renderer.domElement);
// for debugging / automated test drives
window.game = { scene, sun, mirrors, effects, setCam: m => { camMode = m; }, teleport: (x, z, cls = 2) => { car.reset(...world.placeOn(x, z, cls)); car.safe = []; }, car, world, input, keys, tuning, camera, renderer, minimap, challenges, pinGuide, directions, autoland, picture };
// Read-only snapshots let input stress tests distinguish physical keys, layout aliases and smoothed steering.
window.game.inputState = () => ({ keys: [...keys], letters: [...letters] });
window.game.glider = glider; window.game.bikeGlider = bikeGlider;
window.game.vehicles = vehicles;
Object.defineProperty(window.game, 'stage', { get: () => stage }); Object.assign(window.game, { look, closeStage, replayBuffer, touch });
window.game.space = space;
// debug hook (tools/earth_browser_test.mjs): game.earth.go(lat, lon, name), .mode, .world
window.game.earth = { go: (lat, lon, name) => goEarth({ lat, lon, name }), home: goHome,
  get preparing() { return !!earth.preparing; }, get mode() { return earth.mode; }, get world() { return earth.world; }, get holding() { return earth.holding; }, get active() { return earth.active; } };
window.game.audio = audio;              // tools/sound_check.mjs
// Every fresh load starts in the car; V still switches vehicles during play.

const vehicleLabel = kind => typeWords(typeInfo(kind, vehicles.getType(kind)));
// A shared link: its spot is offered on the start screen and never starts by itself. A link that makes no sense is the
// normal start screen with a line that says so.
const spotLink = location.hash.startsWith('#spot=');
let sharedSpot = null;
if (spotLink) try {
  sharedSpot = (await import('./sharelink.js')).readSpot(location.hash, { world, rim, types: kind => vehicleTypes(kind, { race: true }) });
} catch (error) { console.warn('Shared link', error); }
const nearTown = ({ x, z }) => minimap.towns.reduce((a, b) => (Math.hypot(b.x - x, b.z - z) < Math.hypot(a.x - x, a.z - z) ? b : a)).name;
const sharedType = sharedSpot && typeInfo(sharedSpot.kind, sharedSpot.type).name;
addEventListener('hashchange', () => { if (/^#(spot|join)=/.test(location.hash)) location.reload(); });      // a link opened in this same tab
// The start screen gets its car and one paint before the large textures compete for the network.
// The spawn screen stays up through the last GPU upload and tree photograph.
const pictures = realLook && new Promise(resolve => { const stop = onModel(() => { stop?.(); resolve(); }); setTimeout(resolve, 4000); if (modelReady('car', vehicles.getType('car'))) resolve(); })
  .then(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))))
  .then(() => Promise.all([realLook.loadSurfaces(renderer), world.woods.loadPictures()]))
  .then(() => world.treeFX.warmup(renderer, camera, scene))
  .catch(error => console.warn('Detailed look preparation', error))
  .then(() => { picturesReady = true; });
const startScreen = createStartScreen({ welcome: newPlayer });
front.handle(startScreen.turn);
const showVehicle = () => { const v = vehicles.current, type = typeInfo(v.kind, vehicles.getType(v.kind)); startScreen.vehicle(type.name, type.description); };
// ◂ ▸ on the start screen: through every type of every vehicle
function stepVehicle(step) {
  const all = VEHICLES.flatMap(v => vehicleTypes(v.kind).map(t => [v.kind, t.id])), kind = vehicles.current.kind;
  const [k, id] = all[(all.findIndex(([a, b]) => a === kind && b === vehicles.getType(kind)) + step + all.length) % all.length];
  vehicles.setType(k, id); vehicles.switchTo(k, { place: false });
}
// the pictures on the start screen's plates: a race's route, two of the vehicles, the map
async function startTiles() {
  showVehicle();
  const count = VEHICLES.reduce((n, v) => n + vehicleTypes(v.kind).length, 0), races = challenges.list;
  const pic = await mapPicture('./assets/'), featured = races.find(r => r.pace === 'top') || races[0];
  startScreen.tile('races', `${races.length} races`, c => drawRoutePreview(c, featured, pic));
  if (pic) startScreen.tile('map', '', (c, w, h) => { const g = c.getContext('2d'), [mw, mh] = pic.meta.size, s = Math.max(w / mw, h / mh) * 2.2; pic.draw(g, pic.img, w / 2 - mw * s * .5, h / 2 - mh * s * .5, s); });
  // the two below are pictures of the game's own vehicles (assets/ui/tile-*.webp): drawing them live would hold up the start
  for (const [what, text, colour] of [['garage', `${count} vehicles`, '#59626e'], ['online', '', '#8b3a22']]) {
    const img = new Image(); img.src = `./assets/ui/tile-${what}.webp`; await img.decode().catch(() => {});
    startScreen.tile(what, text, (c, w, h) => {
      const g = c.getContext('2d'), k = Math.max(w * .86 / 560, h * .8 / 340); g.fillStyle = colour; g.fillRect(0, 0, w, h);
      if (img.naturalWidth) { g.imageSmoothingQuality = 'high'; g.drawImage(img, w * .5 - 280 * k, h * .42 - 170 * k, 560 * k, 340 * k); }
    });
  }
}
vehicles.onSwitch(showVehicle); vehicles.onTypeChange(showVehicle);
addEventListener('resize', () => { if (sessionSpawn.ready) startTiles(); });
sessionSpawn.start({ world, car, minimap, challenges, clearKeys, rim, vehicles, space, pictures,
  screen: startScreen, progress: loadProgress,
  panelOpen: () => settings.open || garage.open || vehicles.open || challenges.menuOpen || !!document.querySelector('dialog[open]'),
  pages: { onShow: startTiles, onStep: stepVehicle, onRaces: () => challenges.openMenu(), onGarage: () => vehicles.show(document.getElementById('start-garage')),
    onOnline: openMultiplayer, onSettings: () => document.getElementById('settings-button').click(), onHelp: () => document.getElementById('help-button').click() },
  place: lastPlace.saved, placeName: lastPlace.saved && `In your ${vehicleLabel(lastPlace.saved.kind)}.`,
  shared: sharedSpot, sharedName: sharedSpot && `Near ${nearTown(sharedSpot)}. Vehicle: ${sharedType}.`, badLink: spotLink && !sharedSpot,
  // → a function that puts the chosen type back
  useVehicle(kind, type = null) {
    const before = vehicles.getType(kind);
    if (type) vehicles.setType(kind, type);
    vehicles.switchTo(kind, { place: false });
    return () => { if (type) vehicles.setType(kind, before); };
  },
  placeProblem: lastPlace.problem, remember: rememberPlace, distance: m => fmtDist(m, { round: 10 }),
  setTime: time => { if (time !== null) atmosphere.jump(time); },
  say: firstDrive.note,
  onStart: () => firstDrive.startIfNew(),
  // used: a reload is a normal start again; there: false when the message about an unsafe spot is up
  onShared(there) { clearHash(); if (there && vehicles.current.kind !== 'jet') firstDrive.startIfNew(); },
  // The streaming focus had no ground height. Start the chase view at the actual destination.
  onPlaced() { camY = camYaw = null; camPitch = 0; camCeiling = Infinity; jFollowing = false; },
});
window.game.sessionSpawn = sessionSpawn; window.game.firstDrive = firstDrive; window.game.lastPlace = lastPlace;

Object.assign(window.game, { weapons, combat, graphics, builder, wind, windView, clouds, farShadows, garage, cosmetics, atmosphere, drivingFX, vehicleLights, respawnHold, warmup, vehicleThumbs });
Object.assign(window.game, { multiplayer: { mp, chat, menu: { open: openMultiplayer }, collisions: mpCollisions, tuning: { car: tuning, bike: bikeTuning, jet: jetTuning } } });
window.game.remotes = remotes;

// Relay overrides are also used by existing multiplayer deep links and test clients.
if (window.YR_MP_RELAY || new URLSearchParams(location.search).has('relay')) loadMultiplayer().catch(ignoreLoadError);

if (location.hash.startsWith('#join=')) {
  const hash = location.hash;
  clearHash();
  const ready = setInterval(() => {
    if (sessionSpawn.blocked && !sessionSpawn.ready) return;
    clearInterval(ready);
    loadMultiplayer().then(() => mpMenu.invite(hash)).catch(ignoreLoadError);
  }, 200);
}
