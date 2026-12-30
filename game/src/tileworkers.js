import { waterInput } from './watermesh.js';
// Two workers per world. The first only decodes tiles and paints their aerial picture, so the simple version of the
// tile ahead never waits for full meshes, which the second one builds. The second also decodes while it is idle, and
// the first helps with meshes only for tiles loaded straight to full (`job.previous` unset, or `groundFirst`: ground vehicles, races).
// Requests wait here, not in the workers, so one whose job was cancelled meanwhile is never sent.
// Inputs stay usable for a sliced local retry if a worker cannot start (e.g. a content security policy) or fails.
// idleMs (phones): a worker with nothing to do for that long is ended, and its memory with it; the next request starts it again.
import { REAL, HOUSE_STYLE } from './look/look.js';
// connect (the detailed look): called with every worker started, so that the worker of the nearest houses hears from it
export function createTileWorkers(idleMs = 0, connect = null) {
  // The detailed look: on a computer with room for it a third worker, and the first keeps free of tiles flown over at jet
  // speed: their full meshes take seconds, and the ground of the next one has to come out in between.
  const lanes = REAL && !idleMs && (globalThis.navigator?.hardwareConcurrency || 4) >= 6 ? [{}, {}, {}] : [{}, {}], decodes = [], meshes = [];
  let disabled = typeof Worker === 'undefined', serial = 0;
  function disable(error) {
    if (disabled) return;
    disabled = true;
    console.warn('Tile worker unavailable, using local builder', error);
    for (const lane of lanes) {
      lane.worker?.terminate();
      lane.request?.resolve(null);
      lane.request = null;
    }
    for (const r of [...decodes.splice(0), ...meshes.splice(0)]) r.resolve(null);
  }
  function start(lane) {
    // two plain addresses: tools/build_site.mjs finds the workers to pack by reading them
    const worker = lane.worker = REAL ? new Worker(new URL('./tileworker.js?look=real', import.meta.url), { type: 'module', name: 'houses-' + HOUSE_STYLE })
      : new Worker(new URL('./tileworker.js', import.meta.url), { type: 'module' });
    worker.onmessage = ({ data: { id, value, error } }) => {
      if (error) return disable(error);
      const r = lane.request;
      if (r?.id !== id) return;
      lane.request = null;
      r.resolve(value);
      pump();
      if (idleMs && !lane.request) lane.idle = setTimeout(() => { lane.worker?.terminate(); lane.worker = null; }, idleMs);
    };
    worker.onerror = e => { e.preventDefault(); disable(e.message); };
    worker.onmessageerror = disable; connect?.(worker);
  }
  function take(list, ok = () => true) {
    for (let i = 0; i < list.length;) {
      if (list[i].job?.cancelled) { list.splice(i, 1)[0].resolve(null); continue; }
      if (!(REAL && list[i].job?.behind) && ok(list[i])) return list.splice(i, 1)[0];
      i++;
    }
    return null;
  }
  function pump() {
    for (const [i, lane] of lanes.entries()) {
      if (disabled) return;
      if (lane.request) continue;
      const r = take(decodes) || take(meshes, i ? undefined : r => REAL ? !r.job?.previous : !r.job?.previous || r.job.groundFirst);
      if (!r) continue;
      lane.request = r; r.id = ++serial; clearTimeout(lane.idle);
      try {
        if (!lane.worker) start(lane);
        lane.worker.postMessage({ id: r.id, ...r.message() });
      } catch (e) { disable(e); }
    }
  }
  const request = (list, job, message) => disabled ? null : new Promise(resolve => { list.push({ job, message, resolve }); pump(); });
  return {
    pump() { if (meshes.length) pump(); },          // (jobs marked `behind` wait; world.js says when that may have changed)
    // view: { tx, tz, simple, ground }, the tile, whether to build the simple terrain, and its ground image (a Blob)
    decode: (raw, view, W, job) => request(decodes, job, () => ({ raw, view, W })),
    meshes: (td, W, job, view) => request(meshes, job, () => {
      const { tx, tz, x0, z0, gx0, gz0, hs, H, NN, trees, treeCount, plantedFrom, renderRoads, renderJunctions } = td;
      const roads = td.roads.map(({ hw, n, x, z }) => ({ hw, n, x: Float64Array.from(x), z: Float64Array.from(z) }));
      // hand-made buildings are not planned there; a landmark's footprint still matters to the fences
      const buildings = td.buildings.filter(b => !b.campusPart).map(b => b.landmarkPart ? { pts: b.pts, landmarkPart: true } : b);
      return { W, view, td: { tx, tz, x0, z0, gx0, gz0, hs, H, NN, trees, treeCount, plantedFrom, renderRoads, renderJunctions, roads, buildings, channel: td.channel, water: waterInput(td, W), signs: td.signs, sourcePaths: td.sourcePaths.map(({ kind, cls, w, stop, pts, lanes, sidewalk }) => ({ kind, cls, w, stop, pts, lanes, sidewalk })) } };
    }),
  };
}
