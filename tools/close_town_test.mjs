// The detailed look's houses (look/closeworker.js) against the ones a tile draws: none lost, no broken numbers, nothing
// large outside the plain shape, and the same windows lit at night.
//   node tools/close_town_test.mjs [tiles: 2_1,2_2,10_-6,14_-6]
globalThis.location = { search: '?look=real' };
const { loadTile } = await import('./lib/disktile.mjs'), { closeBlock } = await import('../game/src/look/closeworker.js'), { planFootprint, roadContext } = await import('../game/src/townmodel.js');
const { bridgePlan } = await import('../game/src/bridgeplan.js'), { bridgeData, closeBridge } = await import('../game/src/look/closebridge.js');
const box = p => { const b = [Infinity, Infinity, Infinity, -Infinity, -Infinity, -Infinity]; for (let i = 0; i < p.length; i++) { const k = i % 3; if (!Number.isFinite(p[i])) return null; b[k] = Math.min(b[k], p[i]); b[k + 3] = Math.max(b[k + 3], p[i]); } return b; };
const lit = g => [...new Set([...g].filter(v => v >= 0).map(v => v.toFixed(4)))].sort().join();
let failed = 0; const fail = (...a) => { if (failed++ < 12) console.log('FAIL', ...a); };
for (const key of (process.argv[2] || '2_1,2_2,10_-6,14_-6').split(',')) {
  const td = await loadTile(key), roads = roadContext(td.renderRoads), tile = { key, buildings: td.buildings, H: td.H, NN: td.NN, gx0: td.gx0, gz0: td.gz0, hs: td.hs, roads: td.renderRoads }; let n = 0, corners = 0, most = 0;
  td.buildings.forEach((b, i) => {
    if (b.campusPart || b.landmarkPart || !(b.pts?.length > 2) || !(planFootprint(b, roads).parts[0]?.pts.length > 2)) return; const at = { x: b.pts[0][0], z: b.pts[0][1] };
    closeBlock(tile, [i], at, 5, 'x'); const fine = tile.fine.get(i); if (!fine) return fail(key, i, 'lost'); n++; corners += fine.n;
    const f = box(fine.P), p = plain(tile, i); if (!f) return fail(key, i, 'not a number'); const q = box(p.P);
    for (const k of [0, 2]) most = Math.max(most, q[k] - f[k], f[k + 3] - q[k + 3]); if (f[4] - q[4] > 1.6) fail(key, i, 'stands higher by', (f[4] - q[4]).toFixed(2));
    if (lit(fine.G) !== lit(p.G)) fail(key, i, 'other windows lit');
  });
  if (most > 1.6) fail(key, 'stands out by', most.toFixed(2)); const plans = bridgePlan(td), g = plans && closeBridge(structuredClone(bridgeData(plans))); if (g && !box(g.attributes.position[0])) fail(key, 'bridge: not a number');
  console.log(key, n, 'buildings,', Math.round(corners / n), 'corners each, widest past the plain shape', most.toFixed(2), 'm', plans ? `, ${plans.length} bridges, ${g.index.length / 3} triangles` : '');
}
function plain(tile, i) { const other = tile.buildings.findIndex((b, k) => k !== i && b.pts?.length > 2); closeBlock(tile, [other, i], { x: tile.buildings[other].pts[0][0], z: tile.buildings[other].pts[0][1] }, .01, 'x'); if (!tile.plain?.get(i)) { fail(tile.key, i, 'no plain one'); return tile.fine.get(i); } return tile.plain.get(i); }
console.log(failed ? `${failed} failed` : 'PASS'); process.exitCode = failed ? 1 : 0;
