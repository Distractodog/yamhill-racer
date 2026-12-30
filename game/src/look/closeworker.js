// Draws the houses round the camera as they look from close by (closekit.js), in a thread of its own: tiles never wait
// for it. The tile workers send a tile's buildings and ground here when asked; the page asks for blocks and says where the
// camera is (closetown.js). A block comes back whole: the houses near the camera in detail, the others as in its tile.
import { meshGround } from '../meshground.js';
import { buildingSeed } from '../nightwindows.js';
import { partPts } from '../campus.js';
import { buildCampusGeometry } from '../campusmodel.js';
import { floorOf } from '../townbuild.js';
import { churchParts, dressChurch } from '../towndetail.js';
import { drawTown } from '../townlooks.js';
import { farmFinder, planFootprint, roadContext, streetGrid } from '../townmodel.js';
import { closeBridge } from './closebridge.js';
import { CloseMesh, join } from './closemesh.js';
import { yardSites } from './yards.js';
import { kit } from './closekit.js';
import { town } from './townhook.js';

const KEEP = 14, MOST = 700000, tiles = new Map(), ports = [], board = new CloseMesh(40000);      // tiles asked for last; corners kept in detail
const kept = new Map(); let corners = 0;

function house(tile, id, fine) {
  const list = tile[fine ? 'fine' : 'plain'] ??= new Map(), have = list.get(id); if (have !== undefined) { if (fine && have) { const k = tile.key + '/' + id; kept.delete(k); kept.set(k, [list, id, have.n]); } return have; }
  tile.ground ??= meshGround(tile); tile.context ??= roadContext(tile.roads); tile.street ??= streetGrid(tile.roads); tile.street.occupied ??= yardSites(tile.buildings); tile.role ??= farmFinder(tile.buildings, tile.street);
  const m = board, b = tile.buildings[id], plan = planFootprint(b, tile.context), pts = plan.parts[0]?.pts || []; m.clear(); town.kit = fine ? kit : null;
  try {
    if (pts.length > 2) {
      const floor = floorOf(pts, tile.ground), parts = plan.kind === 'church' ? churchParts(plan) : plan.parts; m.seed = buildingSeed(parts.flatMap(partPts));
      if (plan.kind === 'church') buildCampusGeometry({ floor, parts, dress: fine && kit.church || dressChurch }, tile.ground, false, m); else drawTown(plan, m, floor, tile.ground, tile.street, tile.role(b));
    }
  } catch { m.clear(); }                          // as footprintMeshes: such a building is left out
  const p = m.n ? m.piece(fine ? .11 : .02) : null; list.set(id, p);
  if (fine && p) { kept.set(tile.key + '/' + id, [list, id, p.n]); corners += p.n; for (const [k, [l, i, n]] of kept) { if (corners < MOST) break; kept.delete(k); l.delete(i); corners -= n; } }
  return p;
}
const away = (pts, { x, z }) => { let d = Infinity; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length], ex = q[0] - p[0], ez = q[1] - p[1], t = Math.max(0, Math.min(1, ((x - p[0]) * ex + (z - p[1]) * ez) / (ex * ex + ez * ez || 1))); d = Math.min(d, Math.hypot(p[0] + ex * t - x, p[1] + ez * t - z)); }); return d; };
// had: which houses were in detail in the mesh the page has. Returns { which } alone when nothing would change.
export function closeBlock(tile, ids, cam, R, had) {
  const far = new Map(ids.map(id => [id, away(tile.buildings[id].pts, cam)])), near = ids.filter(id => far.get(id) < R), which = near.join(); if (which === had || !near.length) return { which };
  // the nearest first: what they hide is then never coloured
  return { which, geometry: join([...ids].sort((a, b) => far.get(a) - far.get(b)).map(id => house(tile, id, far.get(id) < R)).filter(Boolean)) };
}
function hear({ data }) {
  const { tile, port, ask, bridge } = data;
  if (port) { ports.push(port); port.onmessage = hear; return; }
  if (tile) { const old = tiles.get(tile.key); if (old) forget(old); tiles.delete(tile.key); tiles.set(tile.key, tile); if (tiles.size > KEEP) { const [k, t] = tiles.entries().next().value; forget(t); tiles.delete(k); } return; }
  const { id } = ask || bridge, reply = r => self.postMessage({ id, ...r }, r.geometry ? [...Object.values(r.geometry.attributes).map(a => a[0].buffer), r.geometry.index.buffer] : []);
  try {
    if (bridge) return reply({ geometry: closeBridge(bridge.plans), which: 'all' });
    const t = tiles.get(ask.key); if (t) { tiles.delete(ask.key); tiles.set(ask.key, t); } else for (const p of ports) p.postMessage({ want: ask.key }); reply(t ? closeBlock(t, ask.ids, ask.cam, ask.R, ask.had) : { later: true });
  } catch (e) { reply({ error: String(e.stack || e) }); }
}
function forget(tile) { for (const [k, [l, , n]] of kept) if (l === tile.fine) { kept.delete(k); corners -= n; } }
if (typeof self !== 'undefined') self.onmessage = hear;
