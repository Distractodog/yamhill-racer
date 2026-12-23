import { editingInput } from './chatkeys.js';
import { isKey } from './keys.js';
// Drive starts here (x, z, heading): on the campus road, with 200 m of clear asphalt ahead and no race ring near
export const CAMPUS = [-476, 146, 3.12];

// Where a session starts: Drive (the campus), Continue (the last safe place, lastplace.js) or a click on the map.
// The world is empty until one is chosen; the ground there streams in while physics is paused.
export function createSpawn() {
  let choosing = true, loading = false, spawn = null, api;
  addEventListener('keydown', e => {
    if (!choosing && !loading) return;
    if (choosing && api?.screen?.open) {
      // the start screen and the map's own buttons work from the keyboard; the game never sees these keys
      if (editingInput(e.target) || e.code === 'Tab' || (/^(Enter|NumpadEnter|Space)$/.test(e.code) && api.screen.owns(e.target))) { e.gameUI = true; return; }
    }
    if (choosing && !loading && ['zoomIn', 'zoomOut', 'zoomFit', 'search'].some(id => isKey(e, id))) return;
    // H pauses driving while home streams in, but the V picker must still work.
    if (!choosing && loading && (api?.vehicles?.open || isKey(e, 'vehicles') || /^((Digit|Numpad)[123]|ArrowUp|ArrowDown|Enter|Escape)$/.test(e.code))) return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  // refuse(): checked once the ground is there; true leaves the vehicle unplaced and move() returns false
  async function move(x, z, yaw = 0, refuse = () => false) {
    const { world, car, clearKeys, progress, screen } = api;
    loading = true; clearKeys(); progress.start();
    try {
      // Move the streaming focus while physics is paused; reset only on loaded ground.
      car.pos.set(x, car.pos.y, z); car.vel.set(0, 0, 0); car._lastLoaded = null;
      car.savePrev(); car.interpolate(0);
      while (true) {
        const tiles = world.spawnProgress(x, z), state = progress.read(tiles);
        if (choosing) screen.progress(state);
        if (world.loadedAt(x, z) && tiles.done === tiles.total) break;
        if (state.problem) throw new Error(state.problem);
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      if (refuse()) return false;
      car.reset(x, z, yaw); car.safe = []; car._lastLoaded = null;
      api.onPlaced?.();
      return true;
    } finally { loading = false; progress.stop(); clearKeys(); }
  }
  // Load a start, then drive. A failed one stays on the start screen with Try again.
  async function begin(text, go) {
    if (loading) return;
    api.screen.loading(text);
    api.minimap.pickSpawn(choose, 'Loading your starting point…', chooseSpace);
    try { spawn = await go(); finish(); }
    catch (error) {
      api.minimap.pickSpawn(choose, undefined, chooseSpace);
      api.screen.error(error.message, () => begin(text, go));
    }
  }
  function finish() {
    choosing = false; api.clearKeys();
    api.minimap.pickSpawn(null); api.minimap.toggle(false);
    api.screen.close();
  }
  const at = async (x, z, yaw = 0) => { await move(x, z, yaw); return [x, z, yaw]; };
  async function choose(x, z) {
    if (loading) return;
    const { world, minimap } = api;
    if (!world.mapContains(x, z, 10) || (api.rim && !api.rim.contains(x, z))) {
      minimap.pickSpawn(choose, 'Choose a point inside the playable map · scroll to zoom · drag to move', chooseSpace);
      return;
    }
    await begin('Loading your starting point', () => at(x, z));
    if (!choosing) api.onStart?.();
  }
  async function drive() {
    await begin('Loading the campus', () => { api.useVehicle('car'); return at(...CAMPUS); });
    if (!choosing) api.onStart?.();
  }
  // place: { x, z, yaw, kind, time } (lastplace.js)
  async function continueFrom(place) {
    let moved = false;
    await begin('Loading the place you left', async () => {
      api.useVehicle(place.kind);
      if (await move(place.x, place.z, place.yaw, () => !!api.placeProblem(place.x, place.z))) {
        api.setTime?.(place.time);
        return [place.x, place.z, place.yaw];
      }
      moved = true; api.useVehicle('car');
      return at(...CAMPUS);
    });
    if (!choosing && moved) api.say?.('Your last spot is not safe to start from, so you are at the campus.');
  }
  function chooseSpace(bodyId) {
    if (!choosing || loading || !api.space?.unlock.unlocked) return false;
    if (!api.space.startAt(bodyId)) return false;
    return startElsewhere();
  }
  // the Earth tab starts the session somewhere on Earth: earth/earthmode.js loads the area and places the vehicle
  function chooseEarth() {
    if (!choosing || loading) return false;
    return startElsewhere();
  }
  function startElsewhere() {
    // Home is session-only even when no Yamhill point was selected. H loads it on demand.
    spawn = [...(api.world.spawn || [-542, 440])].slice(0, 2);
    finish();
    return true;
  }
  return {
    chooseSpace, chooseEarth,
    get blocked() { return choosing || loading; }, get screen() { return api?.screen; },
    get loading() { return loading; },      // a chosen point (or H) is streaming in
    get pickerAllowed() { return !choosing; },
    get point() { return spawn && spawn.slice(0, 2); },
    // deps.screen: startscreen.js · deps.progress: loadprogress.js · deps.place: the saved place or null
    start(deps) {
      api = deps;
      deps.screen.set({ car: deps.carName, place: deps.placeName, onDrive: drive, onContinue: () => continueFrom(deps.place) });
      deps.screen.choose();                 // first: it makes room beside the map
      deps.minimap.pickSpawn(choose, undefined, chooseSpace);
    },
    async goHome() {
      if (!spawn || choosing || loading) return;
      api.challenges.quit();
      const home = spawn;
      try { await move(...home); }
      catch (error) {
        choosing = true;
        api.screen.error(error.message, () => begin('Loading your starting point', () => at(...home)));
        api.minimap.pickSpawn(choose, undefined, chooseSpace);
      }
    },
  };
}
