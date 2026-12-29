// Meshes for town buildings planned by townbuild.js. One merged mesh per 200 m block,
// with a simpler copy from 300 m to 900 m. Walls and roofs come from the campus mesh builder;
// colours are converted to linear there. Campus buildings are not handled here.
import { BufferAttribute } from '../vendor/three/three.module.js';
import { mergeGeometries } from '../vendor/three/addons/utils/BufferGeometryUtils.js';
import { townMeshes, buildCampusGeometry } from './campusmodel.js';
import { floorOf, planBuilding, roadContext, streetGrid } from './townbuild.js';
import { churchParts, dressChurch, spires } from './towndetail.js';
import { REAL } from './look/look.js';
import { drawTown, recolour } from './townlooks.js';
import { farmFinder } from './townroofs.js';
export { farmFinder, roadContext, streetGrid };

const CELL = 200;

// Near buildings (trim and porches) out to `near`, simple buildings out to `far`, none past that.
// Shadows only inside `shadow`. Step 0 is the full range; step 1 is the fallback.
const STEPS = [
  { near: 300, far: 900, shadow: 100 },
  { near: 160, far: 480, shadow: 50 },
];
export const townRange = { near: 300, far: 900, shadow: 100, step: 0 };

export function setTownStep(step) {
  const s = STEPS[step > 0 ? 1 : 0];
  townRange.near = s.near;
  townRange.far = s.far;
  townRange.shadow = s.shadow;
  townRange.step = step > 0 ? 1 : 0;
}

function blockOf(pts) {
  let sx = 0, sz = 0;
  for (const p of pts) { sx += p[0]; sz += p[1]; }
  const cx = sx / Math.max(1, pts.length), cz = sz / Math.max(1, pts.length);
  return {
    key: Math.floor(cx / CELL) + ',' + Math.floor(cz / CELL),
    cx: Math.floor(cx / CELL) * CELL + CELL / 2,
    cz: Math.floor(cz / CELL) * CELL + CELL / 2,
  };
}

// Group before planning so only one block of unmerged geometry lives at a time.
// Use the source outline: a porch or a split roof must not move a house to a different block.
export function townBlocks(buildings, focus) {
  const cells = new Map();
  for (const b of buildings) {
    if (b.campusPart || b.landmarkPart || !b.pts || b.pts.length < 3) continue;
    const block = blockOf(b.pts);
    let cell = cells.get(block.key);
    if (!cell) cells.set(block.key, cell = { ...block, buildings: [] });
    cell.buildings.push(b);
  }
  const list = [...cells.values()];
  // a block with named shops keeps its detail as long as one is near the shops, not the middle of the block
  for (const cell of list) {
    const mids = cell.buildings.filter(b => b.store).map(b => b.pts.reduce((s, p) => [s[0] + p[0] / b.pts.length, s[1] + p[1] / b.pts.length], [0, 0])); if (!mids.length) continue;
    cell.cx = mids.reduce((s, q) => s + q[0], 0) / mids.length; cell.cz = mids.reduce((s, q) => s + q[1], 0) / mids.length;
  }
  if (focus) {
    const distance = b => (b.cx - focus.x) ** 2 + (b.cz - focus.z) ** 2;
    list.sort((a, b) => distance(a) - distance(b));
  }
  return list;
}

// Near mesh (windows, doors, porches: townlooks.js, churches: towndetail.js) and a far mesh (shell and flat openings), in the same colours.
export function footprintMeshes(plan, ground, street = streetGrid(), role) {
  const pts = plan.parts[0]?.pts || [];
  if (pts.length < 3) return null;
  try {
    const floor = floorOf(pts, ground);
    if (plan.kind !== 'church') {
      const near = townMeshes(plan.parts);
      const signs = drawTown(plan, near, floor, ground, street, role);
      return { near: near.geometry(), far: near.distant.geometry(), signs };
    }
    const shell = churchParts(plan);
    // Draw the openings into both buffers in one pass, including their night thresholds.
    const detail = townMeshes(shell);
    const near = buildCampusGeometry({ floor, parts: shell, dress: dressChurch }, ground, false, detail);
    const far = buildCampusGeometry(REAL ? { floor, parts: shell, dress: (m, part) => spires(m, part, floor) } : { floor, parts: shell.map(p => ({ ...p, boxes: undefined })) }, ground, true, detail.distant);
    if (!near.getAttribute('position')?.count) { near.dispose(); far.dispose(); return null; }
    return { near, far };
  } catch {
    return null;
  }
}

// colours and normals in fewer bytes: the detailed houses take little more memory than plain ones did
function slim(g) {
  const n = g.attributes.position.count, c = g.attributes.color.array, v = g.attributes.normal.array, colour = new Uint16Array(n * 4), normal = new Int8Array(n * 4);
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { colour[i * 4 + k] = Math.min(1, c[i * 3 + k]) * 65535; normal[i * 4 + k] = Math.round(v[i * 3 + k] * 127); }
  for (let i = 3; i < colour.length; i += 4) colour[i] = 65535;
  g.setAttribute('color', new BufferAttribute(colour, 4, true)); g.setAttribute('normal', new BufferAttribute(normal, 4, true));
  return g;
}

export function mergeBlock(geos) {
  const list = geos.filter(g => g && g.getAttribute('position')?.count);
  if (!list.length) return null;
  const merged = list.length === 1 ? list[0] : mergeGeometries(list);
  if (list.length > 1) list.forEach(g => g.dispose());
  merged.computeBoundingSphere();
  return slim(merged);
}

// Shop fronts have many bars and frames thinner than two dots of the shadow map (6 cm each on High). They go to the end
// of the index, and the shadow pass stops before them (world.js). Returns how much of the index still casts.
export function shadowFirst(g, thin = .12) {
  const p = g.attributes.position.array, index = g.index?.array; if (!index) return Infinity;
  const thick = [], rest = [];
  for (let i = 0; i < index.length; i += 3) {
    const a = index[i] * 3, b = index[i + 1] * 3, c = index[i + 2] * 3;
    const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
    const twice = Math.hypot(uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx);
    const long = Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz));
    (twice < thin * long ? rest : thick).push(index[i], index[i + 1], index[i + 2]);
  }
  index.set(thick); index.set(rest, thick.length); return thick.length;
}

// One footprint → its plan. Used by the tile builder so a tile can yield between buildings.
export function planFootprint(footprint, roads) {
  const plan = planBuilding(footprint, { roads });
  return plan.parts[0].pts.length > 2 ? recolour(plan) : plan;
}
