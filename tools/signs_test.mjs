// node tools/signs_test.mjs [--part 0/4]   Road signs, stop signs and street props over the whole map: nothing stands on
// a road, trail, junction, race course, ramp or in water; texts are all from the signs file; letters can be drawn.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { loadTile, tileNames, myShare } from './lib/disktile.mjs';
import { createClear } from './lib/roadclear.mjs';
import { placeProps } from '../game/src/props.js';
import { dropProps, GLYPHS, signBlocks, stopSigns } from '../game/src/signs.js';
const file = JSON.parse(fs.readFileSync(new URL('../game/assets/signs.json', import.meta.url))), clear = createClear();
assert.equal(clear.races, 14); assert.match(file.credit, /OpenStreetMap/);
for (const t of file.texts) for (const ch of t.includes('|') || /left|right|through/.test(t) ? '' : t) assert(ch === ' ' || GLYPHS.includes(ch), `no letter for "${ch}" in ${t}`);
const bad = {}, seen = {}, first = {};
for (const name of myShare(tileNames())) {
  const td = await loadTile(name), why = clear.forTile(td).why, paint = file.tiles[name] || {};
  const note = (kind, x, z, margin, walk) => { seen[kind] = (seen[kind] || 0) + 1; const w = why(x, z, margin, walk); if (w && w !== 'house') { const k = `${kind} ${w}`; bad[k] = (bad[k] || 0) + 1; first[k] ??= [name, Math.round(x), Math.round(z)]; } };
  for (let i = 0; i < (paint.s?.length || 0); i += 7) note('sign', paint.s[i + 1], paint.s[i + 2], .4, true);
  const p = dropProps(placeProps({ paths: td.sourcePaths, junctions: td.renderJunctions, buildings: td.buildings }), paint.off);
  for (const [kind, list] of Object.entries(p)) if (kind !== 'lines') for (const q of list) note(kind, q.x, q.z, .1, false);
  for (let i = 0; i < (paint.stop?.length || 0); i += 2) assert(td.renderRoads[paint.stop[i]]?.osm, `${name}: stop line without a road`);
  for (let i = 0; i < (paint.cross?.length || 0); i += 2) assert(paint.cross[i + 1] <= td.renderRoads[paint.cross[i]].s.at(-1), `${name}: crossing beyond its road`);
  if (paint.s) { const n = signBlocks(paint.s, file.texts, td.terrainAt).reduce((q, b) => { assert([...b.geometry.attributes.position.array].every(Number.isFinite)); return q + 1; }, 0); assert(n || stopSigns(paint.s).length); }
}
console.log(JSON.stringify({ seen, bad, first }));
if (Object.keys(bad).length) { console.log('FAIL: something stands where one drives'); process.exitCode = 1; } else console.log('PASS');
