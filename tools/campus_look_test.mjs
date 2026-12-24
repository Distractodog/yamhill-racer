// The campus models and grounds: the front, Gym, Larson Hall and planting build, their size is known, no two faces share a
// plane and overlap (flicker), and everything solid or planted stands clear of roads, buildings, the start, races and props.
//   node tools/campus_look_test.mjs
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
const { makeTileData } = await import('../game/src/data.js'), { readTileData } = await import('../game/src/tilepack.js');
const THREE = await import('three');
const { CAMPUS, partPts, inPoly, ENTRANCE } = await import('../game/src/campus.js');
const { placeDetailed } = await import('../game/src/campusdeco.js');
const A = 'game/assets/', W = JSON.parse(fs.readFileSync(A + 'world.json')), dir = A + 'tiles/0_0/';
const ab = f => { const b = fs.readFileSync(dir + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const td = makeTileData(W, 0, 0, await readTileData(async f => ab(f), W.packed));
const mat = new THREE.MeshLambertMaterial(), group = new THREE.Group(), lods = [];
for (const b of CAMPUS) placeDetailed(group, lods, b, td.terrainAt, mat);
const tris = o => { let n = 0; o.traverse(m => { if (m.isMesh) n += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3 * (m.isInstancedMesh ? m.count : 1); }); return n; };
const sum = k => lods.reduce((s, l) => s + tris(k(l)), 0), n = { near: sum(l => l.near), far: sum(l => l.far), lowNear: sum(l => l.plain ? l.plain.near : l.near), lowFar: sum(l => l.plain ? l.plain.far : l.far) };
assert(n.near < 60000, 'near models stay small');
// no NaN, and no two faces looking the same way in one plane over each other
let clashes = 0;
const HERE = new THREE.Vector3(-530, 200, 400);
for (const l of lods) for (const o of [l.near, l.far, ...(l.plain && l.near.children.length ? [] : l.plain ? [l.plain.near] : [])]) o.traverse(m => {
  if (!m.isMesh || m.isInstancedMesh) return;
  const p = m.geometry.attributes.position.array; assert(p.every(Number.isFinite), `${m.name}: broken numbers`);
  if (!/campus-(near|far|planting|steps)/.test(m.name)) return;
  const planes = new Map(), v = i => new THREE.Vector3(p[i * 3], p[i * 3 + 1], p[i * 3 + 2]), nor = new THREE.Vector3();
  for (let i = 0; i < p.length / 3; i += 3) {
    const t = [v(i), v(i + 1), v(i + 2)]; nor.crossVectors(t[1].clone().sub(t[0]), t[2].clone().sub(t[0])); if (nor.length() < 1e-3) continue; nor.normalize();
    const key = [nor.x, nor.y, nor.z].map(q => Math.round(q * 200)).join() + ',' + Math.round(nor.dot(t[0].clone().sub(HERE)) * 100);
    // one ruler for the whole plane, measured from close by: the faces' own normals differ a little
    if (!planes.has(key)) { const u = Math.abs(nor.y) > 0.9 ? new THREE.Vector3(1, 0, 0) : new THREE.Vector3(-nor.z, 0, nor.x).normalize(); planes.set(key, { u, w: new THREE.Vector3().crossVectors(nor, u), list: [] }); }
    const { u, w, list } = planes.get(key);
    list.push([...t.map(q => { q = q.clone().sub(HERE); return [q.dot(u), q.dot(w)]; }), t[0].clone().add(t[1]).add(t[2]).divideScalar(3)]);
  }
  const inTri = (t, x, y) => { const s = [0, 1, 2].map(i => { const a = t[i], b = t[(i + 1) % 3]; return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]); }); return s.every(q => q > 1e-3) || s.every(q => q < -1e-3); };
  for (const [key, { list }] of planes) {
    const cells = new Map(), at3 = q => Math.floor(q / 3), span = (t, k) => [at3(Math.min(t[0][k], t[1][k], t[2][k])), at3(Math.max(t[0][k], t[1][k], t[2][k]))];
    for (const t of list) { const [a, b] = span(t, 0), [c, d] = span(t, 1); for (let i = a; i <= b; i++) for (let j = c; j <= d; j++) { const id = i + ',' + j; (cells.get(id) || cells.set(id, []).get(id)).push(t); } }
    for (const t of list) {
      const c = [0, 1].map(k => (t[0][k] + t[1][k] + t[2][k]) / 3);
      if (cells.get(at3(c[0]) + ',' + at3(c[1]))?.some(q => q !== t && inTri(q, ...c))) {
        clashes++;
        if (process.env.V && clashes < 60) { const w = t[3], dx = w.x - ENTRANCE.at[0], dz = w.z - ENTRANCE.at[1]; console.log(m.name, o === l.far ? 'far' : 'near', key, 'u', (dx * ENTRANCE.U[0] + dz * ENTRANCE.U[1]).toFixed(2), 'n', (dx * ENTRANCE.N[0] + dz * ENTRANCE.N[1]).toFixed(2), 'y', (w.y - CAMPUS[0].floor).toFixed(2)); }
      }
    }
  }
});
// solid and planted things: clear of every drive and path, the start, races, meeting places, props and buildings
const { PLANTED, toWorld } = await import('../game/src/campusplan.js'), { CAMPUS: START } = await import('../game/src/spawn.js'), { placeCampusItems } = await import('../game/src/campusitems.js');
const trees = PLANTED.map(([u, k]) => toWorld(u, k)), solids = CAMPUS.filter(b => b.with && !b.elevated).flatMap(b => b.parts.map(partPts));
const toLine = (p, a, b) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / (dx * dx + dz * dz || 1))); return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dz); };
const points = [...trees, ...solids.flat()], clear = {};
const least = (name, list, line, room = 0) => { let d = Infinity; for (const p of list) for (let i = 1; i < line.length; i++) d = Math.min(d, toLine(p, line[i - 1], line[i]) - room); clear[name] = Math.min(clear[name] ?? Infinity, d); };
for (const r of td.roads) least('road edge', points, Array.from({ length: r.n }, (_, i) => [r.x[i], r.z[i]]), r.hw);
for (const c of JSON.parse(fs.readFileSync(A + 'challenges.json'))) if (c.vehicle !== 'jet') { least('race line', points, (c.track || c.route).map(p => [p[0], p[1]])); least('race start', points, [c.start, c.start].map(s => Array.isArray(s) ? s : [s.x, s.z])); }
least('campus start', points, [START, START]);
const items = placeCampusItems({ paths: td.sourcePaths, buildings: td.buildings });
for (const [kind, list] of Object.entries(items)) for (const it of list) least('props', points, [[it.x, it.z], [it.x, it.z]]);
assert(clear['road edge'] > 1 && clear['race line'] > 4 && clear['race start'] > 6 && clear['campus start'] > 25 && clear.props > 3, JSON.stringify(clear));
for (const [x, z] of trees) assert(!CAMPUS.some(b => b.parts.some(p => inPoly(partPts(p), x, z))), 'tree in a building or hedge');
assert.equal(td.treeCount - td.plantedFrom, PLANTED.length);
console.log(`${clashes ? 'CLASHES' : 'PASS'}: triangles`, JSON.stringify(n), 'overlapping faces', clashes, '| clear by', Object.entries(clear).map(([k, d]) => `${k} ${d.toFixed(1)} m`).join(', '));
if (clashes) process.exitCode = 1;
