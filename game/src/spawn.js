// Session-only spawn: never restored from storage, even when welcome tips are hidden.
export function createSpawn() {
  let choosing = true, loading = false, spawn = null, api;
  const allowed = new Set(['Equal', 'Minus', 'NumpadAdd', 'NumpadSubtract', 'Digit0', 'Numpad0']);
  addEventListener('keydown', e => {
    if (!choosing && !loading) return;
    if (choosing && !loading && allowed.has(e.code)) return;
    // H pauses driving while home streams in, but the V picker must still work.
    if (!choosing && loading && (api?.vehicles?.open || /^(KeyV|(Digit|Numpad)[123]|ArrowUp|ArrowDown|Enter|Escape)$/.test(e.code))) return;
    e.preventDefault(); e.stopImmediatePropagation();
  }, true);
  async function move(x, z, onProgress = () => {}) {
    const { world, car, clearKeys } = api;
    loading = true; clearKeys();
    try {
      const deadline = performance.now() + 30000;
      // Move the streaming focus while physics is paused; reset only on loaded ground.
      car.pos.set(x, car.pos.y, z); car.vel.set(0, 0, 0); car._lastLoaded = null;
      car.savePrev(); car.interpolate(0);
      while (true) {
        const progress = world.spawnProgress?.(x, z);
        if (progress) onProgress(progress);
        if (world.loadedAt(x, z) && (progress ? progress.done === progress.total : world.pendingTiles() === 0)) break;
        if (performance.now() > deadline) throw new Error('Loading took too long. Please choose a point again.');
        await new Promise(resolve => setTimeout(resolve, 100));
      }
      car.reset(x, z, 0); car.safe = []; car._lastLoaded = null;
      api.onPlaced?.();
    } finally { loading = false; clearKeys(); }
  }
  async function choose(x, z) {
    if (loading) return;
    const { world, minimap, settings } = api;
    if (!world.mapContains(x, z, 10) || (api.rim && !api.rim.contains(x, z))) {
      minimap.pickSpawn(choose, 'Choose a point inside the playable map · scroll to zoom · drag to move', chooseSpace);
      return;
    }
    minimap.pickSpawn(choose, 'Loading your starting point…', chooseSpace);
    try {
      let lastHint = '';
      await move(x, z, ({ done, total }) => {
        const hint = `Loading… ${done} of ${total}`;
        if (hint !== lastHint) { minimap.pickSpawn(choose, hint, chooseSpace); lastHint = hint; }
      });
      spawn = [x, z]; choosing = false;
      minimap.pickSpawn(null); minimap.toggle(false);
      settings.showWelcome();
    } catch (error) { minimap.pickSpawn(choose, error.message, chooseSpace); }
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
    spawn = [...(api.world.spawn || [-542, 440])];
    choosing = false; api.clearKeys();
    api.minimap.pickSpawn(null); api.minimap.toggle(false);
    api.settings.showWelcome();
    return true;
  }
  return {
    chooseSpace, chooseEarth,
    get blocked() { return choosing || loading; },
    get loading() { return loading; },      // a chosen point (or H) is streaming in
    get pickerAllowed() { return !choosing; },
    get point() { return spawn && [...spawn]; },
    start(deps) {
      api = deps;
      deps.settings.closeWelcome();
      deps.minimap.pickSpawn(choose, undefined, chooseSpace);
    },
    async goHome() {
      if (!spawn || choosing || loading) return;
      api.challenges.quit();
      try { await move(...spawn); }
      catch { choosing = true; api.minimap.pickSpawn(choose, 'Could not load your spawn. Choose a starting point again.', chooseSpace); }
    },
  };
}
