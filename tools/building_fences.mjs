// Check the same generated fences as signs_test before committing a new
// footprint by water. A new wall length or centre can change the fence run.
import fs from 'node:fs';
import { loadTile, ASSETS } from './lib/disktile.mjs';
import { placeProps } from '../game/src/props.js';
import { dropProps } from '../game/src/signs.js';

const signs = JSON.parse(fs.readFileSync(new URL('signs.json', ASSETS))).tiles;
const result = [];
for (const [tile, houses] of Object.entries(JSON.parse(fs.readFileSync(0)))) {
  const td = await loadTile(tile);
  for (const [slot, choices] of houses) {
    const choice = choices.findIndex(pts => {
      const placed = placeProps({ paths: td.sourcePaths, junctions: td.renderJunctions, buildings: [{ pts }] });
      return dropProps(placed, signs[tile]?.off).fences.every(p => td.waterLevelAt(p.x, p.z) === -Infinity);
    });
    if (choice < 0) throw Error(`Review fence by water at ${tile} building ${slot}`);
    if (choice > 0) result.push([tile, slot, choices[choice]]);
  }
}
console.log(JSON.stringify(result));
