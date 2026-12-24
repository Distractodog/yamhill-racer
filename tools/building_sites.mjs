// Stream the game's own static placement rules to clear_buildings.py, one tile per line.
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeGeometrySteps } from '../game/src/geometrycodec_v3.js';
import { applyCampus } from '../game/src/campus.js';
import { applyLandmarks } from '../game/src/landmarks.js';
import { placeProps } from '../game/src/props.js';
import { dropProps } from '../game/src/signs.js';
import { sidewalkSides } from '../game/src/roads.js';

const root = process.env.YR_ASSETS;
const read = name => JSON.parse(fs.readFileSync(root + '/' + name + '.json'));
const signs = read('signs').tiles;
for (const [tx, tz] of read('world').tiles) {
  const key = tx + '_' + tz, paint = signs[key] || {};
  const raw = JSON.parse(gunzipSync(fs.readFileSync(root + '/tiles/' + key + '/tile.json.gz')));
  const steps = decodeGeometrySteps(raw, { inPlace: true });
  let result;
  do { result = steps.next(); } while (!result.done);
  const tile = result.value, { buildings } = tile;
  const td = { buildings, x0: tx * 2000 - 1000, z0: tz * 2000 - 1000, terrainAt: () => 0 };
  td.buildings = applyCampus(td);
  const live = new Set(applyLandmarks(td));
  const fixed = [...live].filter(b => b.campusPart || b.landmarkPart).map(b => b.pts);
  const props = dropProps(placeProps({ ...tile, buildings: [] }), paint.off);
  const posts = [];
  for (const [kind, list] of Object.entries(props))
    if (kind !== 'lines') for (const p of list) posts.push([p.x, p.z]);
  for (let i = 0; i < paint.s?.length; i += 7) posts.push(paint.s.slice(i + 1, i + 3));

  // The G3E1 pool contains both render and physics paths, storing shared ones once.
  const roads = [];
  for (const p of raw.roads || [...tile.paths, ...tile.physPaths]) {
    if (p.bridge || p.kind === 'trail' || p.pts.length < 2) continue;
    const sw = sidewalkSides(p.sidewalk);
    const extra = Math.max(0, ...(p.widen || []).map(([, , , a, b]) => a === b ? .02 : Math.max(a, b)));
    roads.push([p.cls, p.w / 2 + Math.max(...sw) + extra, p.pts]);
  }
  const rings = new Set();
  for (const j of [...tile.junctions, ...tile.physJunctions])
    if (j.kind !== 'trail') rings.add(JSON.stringify(j.ring.map(([x,z]) => [x,z])));
  console.log(JSON.stringify({ key, roads, rings: [...rings].map(s => JSON.parse(s)), posts, fixed,
    houses: buildings.map(b => [b.pts, !live.has(b), b.h]) }));
}
