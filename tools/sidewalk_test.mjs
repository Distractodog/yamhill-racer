// node tools/sidewalk_test.mjs [--part 0/4]   Sidewalks and power lines over the whole map (YR_ASSETS=dir for another map):
// no raised end in the open, no sidewalk over another road, none shorter than 8 m, what is drawn is what one drives on;
// wires unbroken, no pole in a house or on a road.
import assert from 'node:assert/strict';
import { loadTile, tileNames, myShare } from './lib/disktile.mjs';
import { createClear } from './lib/roadclear.mjs';
import { placeProps } from '../game/src/props.js';
import { propGeometries } from '../game/src/propsmodel.js';
import { dropProps } from '../game/src/signs.js';
import { ASSETS } from './lib/disktile.mjs';
import fs from 'node:fs';
const { planWalks, KERB, SIDEWALK, SHORT } = await import('../game/src/sidewalks.js');

// two streets crossing: four corners joined flat, a lone 5 m piece left out
{
  const strip = (id, x0, z0, x1, z1) => { const L = Math.hypot(x1 - x0, z1 - z0), n = Math.ceil(L / 1.5) + 1, at = k => k * L / (n - 1), dx = (x1 - x0) / L, dz = (z1 - z0) / L, a = f => Array.from({ length: n }, (_, k) => f(at(k)));
    return { id, kind: 'asphalt', hw: 5, n, x: a(s => x0 + dx * s), z: a(s => z0 + dz * s), y: a(() => 0), c: a(() => 0), s: a(s => s), lx: a(() => dz), lz: a(() => -dx), sw: [SIDEWALK, SIDEWALK], hasSidewalk: true }; };
  const roads = [strip(0, -60, 0, -9, 0), strip(1, 9, 0, 60, 0), strip(2, 0, -60, 0, -9), strip(3, 0, 9, 0, 60), strip(4, 200, 0, 205, 0)];
  const ring = [[-9, -5, 0, 1], [-5, -9, 0, 0], [5, -9, 0, 1], [9, -5, 0, 0], [9, 5, 0, 1], [5, 9, 0, 0], [-5, 9, 0, 1], [-9, 5, 0, 0]], cross = { c: [0, 0, 0], ring };
  for (const _ of planWalks(roads, [cross], () => undefined, [-1000, -1000, 1000, 1000]));
  assert.equal(cross.walks.length, 4); assert.deepEqual(roads[4].walk, [null, null]);
  const { w, h } = roads[0].walk[0]; assert.equal(w[0], 0); assert.equal(h[0], 0); assert.equal(h.at(-1), 0); assert(w.at(-1) > 1.7 && Math.abs(Math.max(...h) - KERB) < 1e-6 && SHORT === 8);
}
// the wire's four pieces meet
{ const p = propGeometries().line.attributes.position, at = new Map();
  for (let i = 0; i < p.count; i++) { const k = p.getX(i).toFixed(3); (at.get(k) || at.set(k, []).get(k)).push(p.getY(i)); }
  for (const l of at.values()) assert(Math.max(...l) - Math.min(...l) < 0.026, 'wire pieces miss each other'); }

const signs = JSON.parse(fs.readFileSync(new URL('signs.json', ASSETS))).tiles, clear = createClear(), N = { tiles: 0, km: 0, corners: 0, raisedEnds: 0, openEnds: 0, onRoad: 0, points: 0, notDriven: 0, poles: 0, poleBad: 0 }, first = {};
const note = (k, ...at) => { N[k]++; first[k] ??= at; };
for (const name of myShare(tileNames())) {
  const td = await loadTile(name), x0 = td.x0 + 12, z0 = td.z0 + 12, inner = (x, z) => x > x0 && x < x0 + 1976 && z > z0 && z < z0 + 1976; N.tiles++;     // 12 m in: beyond that the next tile decides
  const corners = td.renderJunctions.flatMap(j => j.walks || []), met = new Set(corners.flatMap(w => [w.inner[0], w.inner.at(-1)]).map(q => q[0].toFixed(2) + ',' + q[1].toFixed(2))); N.corners += corners.length;
  for (const r of td.renderRoads) for (const [side, walk] of (r.walk || []).entries()) if (walk) { const s = side ? -1 : 1;
    for (let i = 0; i < r.n; i++) { if (walk.w[i] < 0.2) continue;
      const o = s * (r.hw + walk.w[i] / 2), x = r.x[i] + r.lx[i] * o, z = r.z[i] + r.lz[i] * o, y = r.y[i] + r.c[i] * s * r.hw + walk.h[i]; if (i) N.km += (r.s[i] - r.s[i - 1]) / 1000; if (!inner(x, z)) continue;
      const end = i === 0 || i === r.n - 1 || !walk.w[i - 1] && !walk.w[i + 1];
      if (end && !r.bridge && walk.h[i] > 0.02) note('raisedEnds', name, Math.round(x), Math.round(z));
      if (end && !r.bridge && !met.has((r.x[i] + r.lx[i] * s * r.hw).toFixed(2) + ',' + (r.z[i] + r.lz[i] * s * r.hw).toFixed(2))) note('openEnds', name, Math.round(x), Math.round(z));
      if (i % 3) continue; N.points++;
      const got = td.heightAt(x, z, y); if (got < y - 0.05) note('notDriven', name, Math.round(x), Math.round(z)); else if (!r.bridge && got > y + 0.02 && got < y + 1 && [3, 4].includes(td.surfaceAt(x, z, y)) && td.terrainAt(x, z) < got) note('onRoad', name, Math.round(x), Math.round(z)); } }
  const p = dropProps(placeProps({ paths: td.sourcePaths, junctions: td.renderJunctions, buildings: td.buildings }), signs[name]?.off), why = p.poles.length && clear.forTile(td).why;
  for (const q of p.poles) { N.poles++; if (['road', 'junction', 'house'].includes(why(q.x, q.z, .1, true))) note('poleBad', name, Math.round(q.x), Math.round(q.z)); }
}
N.km = Math.round(N.km); console.log(JSON.stringify({ ...N, first }));
assert.equal(N.raisedEnds, 0); assert(N.openEnds <= 3, 'flat ends that meet no corner (a few near a border join a corner of the next tile)'); assert.equal(N.poleBad, 0); assert(N.onRoad <= N.points * 1e-3, 'sidewalks across roads'); assert(N.notDriven <= N.points * 2e-4, 'drawn where nothing carries');
console.log('PASS');
