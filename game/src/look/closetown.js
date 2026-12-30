// The nearest houses and bridges in full detail. A block of houses (200 m, townmodel.js) keeps its one mesh; near the
// camera that mesh shows a version of the block in which the houses close by are detailed (closeworker.js, a thread of
// its own). So there are no more draws than before, and nothing is built or waits on the page.
import { restoreGeometry } from '../tilemeshes.js';
import { HOUSE_STYLE } from './look.js';
import { bridgeData } from './closebridge.js';

const STEP = 28;                                // metres the camera moves before a block is looked at again

export function createCloseTown() {
  let worker = null, serial = 0, asked = null, failed = typeof Worker === 'undefined', bytes = 0, made = 0, ms = 0, fresh = null, wallMaterial = null;
  const known = new Set();                      // blocks with a close version
  const start = () => {
    worker = new Worker(new URL('./closeworker.js?look=real', import.meta.url), { type: 'module', name: 'houses-' + HOUSE_STYLE });
    worker.onerror = e => { e.preventDefault(); console.warn('close houses:', e.message); failed = true; asked = null; };
    worker.onmessage = ({ data: { id, geometry, which, later, error } }) => {
      const b = asked?.id === id ? asked.b : null; if (!b) return; const c = b.close; ms = performance.now() - asked.at; asked = null;
      if (c.gone) return;
      if (error) { console.warn('close houses:', error); c.none = true; return; }
      if (later) { c.wait = performance.now() + 250; c.at = null; return; }
      if (!geometry) { if (!which) free(b); return; }                // nothing near, or nothing new
      const size = Object.values(geometry.attributes).reduce((s, a) => s + a[0].byteLength, geometry.index.byteLength);
      fresh = { b, which, size, casts: geometry.casts, geometry: restoreGeometry(geometry, true) }; made++;
    };
  };
  if (!failed) try { start(); } catch { failed = true; }
  function take({ b, which, size, casts, geometry }) {
    const c = b.close; if (c.gone) { geometry.dispose(); return; }
    const { near } = b, old = c.geometry; if (!old) c.plain = [near.geometry, near.onBeforeShadow, near.onAfterShadow, near.material];
    near.geometry = geometry; near.onBeforeShadow = () => geometry.setDrawRange(0, casts); near.onAfterShadow = () => geometry.setDrawRange(0, Infinity); if (c.plans) near.material = wallMaterial;
    old?.dispose(); bytes += size - (old ? c.size : 0); c.geometry = geometry; c.size = size; c.which = which; known.add(b);
  }
  function free(b) { const c = b.close, { near } = b; if (!c.geometry) return; [near.geometry, near.onBeforeShadow, near.onAfterShadow, near.material] = c.plain; c.geometry.dispose(); c.geometry = null; c.which = ''; c.at = null; bytes -= c.size; known.delete(b); }
  const away = ({ box: [x0, z0, x1, z1], y }, cam) => Math.hypot(Math.max(x0 - cam.x, 0, cam.x - x1), Math.max(z0 - cam.z, 0, cam.z - z1), Math.max(0, cam.y - y - 12));
  return {
    walls(material) { wallMaterial = material; },
    connect(tileWorker) { if (failed) return; const c = new MessageChannel(); tileWorker.postMessage({ port: c.port1 }, [c.port1]); worker.postMessage({ port: c.port2 }, [c.port2]); },
    add(b, key, cell) { b.close = { key, ids: cell.close.ids, paving: cell.close.paving, box: cell.close.box, y: cell.near.sphere?.[0][1] ?? 0, which: '' }; },
    bridge(bridges, plans) {
      if (!bridges || !plans) return; let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity, y = -Infinity; for (const b of bridges.bounds) { x0 = Math.min(x0, b.x - b.radius); x1 = Math.max(x1, b.x + b.radius); z0 = Math.min(z0, b.z - b.radius); z1 = Math.max(z1, b.z + b.radius); } for (const p of plans) y = Math.max(y, p.at(p.L / 2)[1]);
      bridges.close = { plans, box: [x0, z0, x1, z1], y, which: '' };
    },
    // a tile leaves: its blocks go back to their plain meshes, which the tile frees itself
    drop(v) { for (const b of [...v.buildingLods, v.bridges]) if (b?.close) { free(b); b.close.gone = true; } if (fresh?.b.close.gone) { fresh.geometry.dispose(); fresh = null; } },
    update(vis, cam, vel, detail) {
      if (failed) return;
      if (fresh) { take(fresh); fresh = null; }               // one a frame: it goes to the graphics card with this frame's drawing
      const { treeNear = 420 } = detail, R = treeNear >= 700 ? 110 : treeNear >= 420 ? 56 : treeNear >= 300 ? 44 : 30, speed = vel ? Math.hypot(vel.x, vel.z) : 0, now = performance.now(), ahead = vel ? { x: cam.x + vel.x * .35, y: cam.y, z: cam.z + vel.z * .35 } : cam, fast = speed > 110; let best = null, most = Infinity;
      const look = (b, reach) => {
        const c = b.close; if (!c || c.none) return; const d = away(c, cam);
        if (d > reach + STEP + 60) { if (c.geometry) free(b); return; }
        if (asked || fresh || fast || c.wait > now || d > reach + STEP) return;
        if (c.plans ? c.geometry : c.at && Math.hypot(c.at.x - ahead.x, c.at.z - ahead.z) < (c.which ? STEP * .75 : STEP * .5) && Math.abs(c.at.y - cam.y) < 15) return;
        const rank = d + (c.at ? 20 : 0); if (rank < most) { most = rank; best = b; }
      };
      for (const v of vis.values()) if (v.detail.visible) { for (const b of v.buildingLods) if (Math.abs(b.cx - cam.x) < 700 && Math.abs(b.cz - cam.z) < 700) look(b, R); if (v.bridges?.close) look(v.bridges, 150); }
      if (best) { const c = best.close; asked = { id: ++serial, b: best, at: now }; c.at = ahead === cam ? { x: cam.x, y: cam.y, z: cam.z } : ahead;
        worker.postMessage(c.plans ? { bridge: { id: serial, plans: bridgeData(c.plans) } } : { ask: { id: serial, key: c.key, ids: c.ids, cam: c.at, R: Math.sqrt(Math.max(0, (R + STEP) ** 2 - Math.max(0, cam.y - c.y - 12) ** 2)), had: c.which } }); }
      this.idle = !best && !asked && !fresh;
    },
    idle: false, busy() { return !failed && !this.idle; },
    stats: () => ({ blocks: known.size, MB: +(bytes / 1e6).toFixed(1), made, ms: Math.round(ms), failed }),
  };
}
