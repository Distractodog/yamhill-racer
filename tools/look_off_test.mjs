// With the plain look the town's meshes are those of another version, byte for byte:
//   node tools/look_off_test.mjs <that version's game/src folder> [tiles: 2_1,1_1,...]
import { createHash } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import { resolve } from 'node:path';
import { loadTile } from './lib/disktile.mjs';
const [, , other, list = '2_1,2_0,1_1,10_-6,-2_2'] = process.argv; if (!other) { console.error('which version to compare with?'); process.exit(2); }
const load = async dir => ({ ...await import(pathToFileURL(resolve(dir, 'townmodel.js')).href) });
const sides = [await load('game/src'), await load(other)]; let differ = 0, count = 0;
const bytes = g => { const h = createHash('md5'); for (const n of ['position', 'color', 'nightStart']) { const a = g?.attributes[n]?.array; if (a) h.update(new Uint8Array(a.buffer, a.byteOffset, a.byteLength)); } h.update(Object.keys(g?.attributes || {}).sort().join()); if (g?.index) h.update(Buffer.from(new Uint32Array(g.index.array).buffer)); return h.digest('hex'); };
for (const key of list.split(',')) {
  const got = sides.map(() => []);
  for (const [i, M] of sides.entries()) {
    const td = await loadTile(key), roads = M.roadContext(td.renderRoads), street = M.streetGrid(td.renderRoads), role = M.farmFinder(td.buildings, street);
    for (const b of td.buildings) { if (b.campusPart || b.landmarkPart || !b.pts || b.pts.length < 3) continue; const g = M.footprintMeshes(M.planFootprint(b, roads), td.terrainAt, street, role(b)); got[i].push(g ? bytes(g.near) + bytes(g.far) : 'none'); }
  }
  const n = got[0].filter((h, k) => h !== got[1][k]).length; differ += n + Math.abs(got[0].length - got[1].length); count += got[0].length; console.log(key, got[0].length, 'buildings,', n, 'differ');
}
console.log(differ ? 'FAIL' : 'PASS', 'switch off:', count, 'buildings compared'); process.exitCode = differ ? 1 : 0;
