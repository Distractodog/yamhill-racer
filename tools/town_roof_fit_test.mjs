// Trial town looks: is the roof you see the roof you hit? Every planned building of McMinnville, Sheridan, Willamina and
// two farm tiles in looks a and b, at a grid of points over it: the highest drawn face against the roof physics.
//   node tools/town_roof_fit_test.mjs [tiles]
// "before" = the physics of the plan without the look (as it was when the looks were drawing only). Dormers, chimneys,
// porches and bays are not solid, as in today's towns: left out of the pass mark, counted in the last column.
import assert from 'node:assert/strict';
import { loadTile } from './lib/disktile.mjs';
import { edges, inPoly } from '../game/src/campus.js';
import { townMeshes } from '../game/src/campusmodel.js';
import { floorOf } from '../game/src/townbuild.js';
import { farmFinder, footprintMeshes, planFootprint, roadContext, streetGrid } from '../game/src/townmodel.js';
import { drawTown } from '../game/src/townlooks.js';
import { planRoofs, setTownLook } from '../game/src/townroofs.js';
import { roofSurfaceAt, wallTopAt } from '../game/src/roofs.js';

const LIMIT = .15, PLACES = { McMinnville: ['10_-6', '9_-5'], Sheridan: ['2_1'], Willamina: ['-2_2'], farms: ['7_1', '5_0'] };
const tiles = process.argv.slice(2), places = tiles.length ? { asked: tiles } : PLACES;

// the faces of a mesh a thing could stand on
function tops(g) {
  const p = g.attributes.position.array, ix = g.index.array, out = [];
  for (let i = 0; i < ix.length; i += 3) {
    const [a, b, c] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3], ux = p[b] - p[a], uz = p[b + 2] - p[a + 2], vx = p[c] - p[a], vz = p[c + 2] - p[a + 2], det = ux * vz - uz * vx;
    if (Math.abs(det) > 1e-4) out.push({ x: p[a], z: p[a + 2], y: p[a + 1], ux, uz, vx, vz, det, uy: p[b + 1] - p[a + 1], vy: p[c + 1] - p[a + 1] });
  }
  return out;
}
function highest(faces, x, z) {
  let best = -Infinity;
  for (const f of faces) {
    const dx = x - f.x, dz = z - f.z, s = (dx * f.vz - dz * f.vx) / f.det, t = (f.ux * dz - f.uz * dx) / f.det;
    if (s >= -1e-5 && t >= -1e-5 && s + t <= 1 + 1e-5) best = Math.max(best, f.y + s * f.uy + t * f.vy);
  }
  return best;
}
const edgeGap = (E, x, z) => Math.min(...E.map(e => { const s = Math.max(0, Math.min(e.L, (x - e.p[0]) * e.ux + (z - e.p[1]) * e.uz)); return Math.hypot(x - e.p[0] - e.ux * s, z - e.p[1] - e.uz * s); }));
const tally = () => ({ n: 0, off: 0, worst: 0, at: null });
const note = (t, d, at) => { d = Math.abs(d); if (!(d >= 0)) d = 99; t.n++; if (d > LIMIT) t.off++; if (d > t.worst) { t.worst = d; t.at = at; } };
const say = t => `worst ${t.worst.toFixed(2)} m, ${(100 * t.off / Math.max(1, t.n)).toFixed(2)}% over ${LIMIT}`;

let bad = 0;
for (const [place, names] of Object.entries(places)) {
  const loaded = []; for (const name of names) loaded.push(await loadTile(name));
  for (const look of ['a', 'b']) {
    const before = tally(), after = tally(), rims = tally(), eaves = tally(), full = tally(); let count = 0, sloped = 0;
    for (const td of loaded) {
      const world = { tiles: new Map([[0, td]]), terrainAt: td.terrainAt }, roads = roadContext(td.renderRoads), street = streetGrid(td.renderRoads), roleOf = farmFinder(td.buildings, street);
      for (const b of td.buildings) {
        if (b.campusPart || b.landmarkPart || b.roofBuilding || !(b.pts?.length > 2)) continue;
        setTownLook(look);
        const plan = planFootprint(b, roads), role = roleOf(b), floor = floorOf(plan.parts[0].pts, td.terrainAt); if (plan.kind === 'church') continue;
        const m = townMeshes(plan.parts); drawTown(plan, m, floor, td.terrainAt, street, look, role, true);
        const bare = tops(m.geometry()), whole = tops(footprintMeshes(plan, td.terrainAt, street, role).near), shape = planRoofs(plan, floor, street, look, role), at = `${place} ${look} ${b.pts[0].map(Math.round)}`;
        const E = edges(b.pts), partE = shape.parts.map(p => ({ p, E: edges(p.part.pts) })); count++; if (shape.parts.some(p => p.roofs)) sloped++;
        const xs = b.pts.map(p => p[0]), zs = b.pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs), step = Math.max(.7, Math.max(x1 - x0, z1 - z0) / 9), P = [];
        for (let x = x0 + step * .37; x < x1; x += step) for (let z = z0 + step * .43; z < z1; z += step) {
          if (!inPoly(b.pts, x, z)) continue;
          // the top of a raised wall is not a roof: it is checked as a wall below
          if (partE.some(({ p, E }) => !p.roofs && edgeGap(E, x, z) < .6)) continue;
          P.push([x, z, highest(bare, x, z), highest(whole, x, z)]);
        }
        for (const [x, z, y, all] of P) { const t = roofSurfaceAt(b, x, z, world); note(after, y - t, at); note(full, all - t, at); }
        for (const { p, E } of partE) for (const e of E) for (const u of [.13, .31, .47, .72, .9]) {
          const put = d => [e.p[0] + e.ux * e.L * u + e.ox * d, e.p[1] + e.uz * e.L * u + e.oz * d];
          if (p.roofs) { const [x, z] = put(.17); if (inPoly(b.pts, x, z)) continue; const y = highest(bare, x, z), t = roofSurfaceAt(b, x, z, world); if (y > p.top - .6 || t > -Infinity) note(eaves, y - t, at); }
          else { const [x, z] = put(-.1); if (e.L > 1 && !E.some(o => o !== e && edgeGap([o], x, z) < .6) && !partE.some(q => q.p !== p && edgeGap(q.E, x, z) < .7)) note(rims, highest(bare, x, z) - wallTopAt(b, x, z, world), at); }
        }
        setTownLook(null);
        for (const [x, z, y] of P) note(before, y - roofSurfaceAt(b, x, z, world), at);
      }
    }
    console.log(`${place} look ${look}: ${count} buildings (${sloped} with slopes), ${after.n} points\n  before      ${say(before)}\n  after       ${say(after)} ${after.worst > LIMIT ? after.at : ''}\n  eaves       ${say(eaves)} (${eaves.n} points) ${eaves.worst > LIMIT ? eaves.at : ''}\n  raised walls ${say(rims)} (${rims.n} points) ${rims.worst > LIMIT ? rims.at : ''}\n  with dormers and chimneys drawn: ${say(full)}`);
    bad += [after, eaves, rims].filter(t => t.off > t.n * .001).length;
  }
}
assert.equal(bad, 0, 'the drawn roof and the solid roof differ');
console.log('PASS the roof you see is the roof you hit');
