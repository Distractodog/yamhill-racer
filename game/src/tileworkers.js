// One pool per world. Keep inputs usable for a sliced local retry if a worker
// cannot start (e.g. a content security policy) or fails during a build.
export function createTileWorkers() {
  const pool = [];
  let disabled = typeof Worker === 'undefined', serial = 0;
  function disable(error) {
    if (disabled) return;
    disabled = true;
    console.warn('Tile worker unavailable, using local builder', error);
    for (const slot of pool) {
      slot.worker.terminate();
      for (const resolve of slot.pending.values()) resolve(null);
      slot.pending.clear();
    }
  }
  function start() {
    const worker = new Worker(new URL('./tileworker.js', import.meta.url), { type: 'module' });
    const pending = new Map();
    worker.onmessage = ({ data: { id, value, error } }) => {
      if (error) return disable(error);
      pending.get(id)?.(value);
      pending.delete(id);
    };
    worker.onerror = e => { e.preventDefault(); disable(e.message); };
    worker.onmessageerror = disable;
    const slot = { worker, pending };
    pool.push(slot);
    return slot;
  }
  function request(message) {
    if (disabled) return null;
    return new Promise(resolve => {
      try {
        let slot = pool[0];
        if (!slot || (slot.pending.size && pool.length === 1)) slot = start();
        else if (pool[1]?.pending.size < slot.pending.size) slot = pool[1];
        const id = ++serial;
        slot.pending.set(id, resolve);
        slot.worker.postMessage({ id, ...message });
      } catch (e) { disable(e); resolve(null); }
    });
  }
  return {
    decode: (raw, simple, W) => request({ raw, simple, W: simple && W }),
    meshes(td, W) {
      if (disabled) return null;
      const { tx, tz, x0, z0, gx0, gz0, hs, H, NN, trees, treeCount, renderRoads, renderJunctions } = td;
      const roads = td.roads.map(({ hw, n, x, z }) => ({ hw, n, x, z }));
      const buildings = td.buildings.filter(b => !b.campusPart && !b.landmarkPart);
      return request({ W, td: { tx, tz, x0, z0, gx0, gz0, hs, H, NN, trees, treeCount, renderRoads, renderJunctions, roads, buildings } });
    },
  };
}
