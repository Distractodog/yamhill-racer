// The campus looks (campuslook.js): the front, Gym and Larson build in every look, their size is known, no two faces
// share a plane and overlap (flicker), and planted trees stand clear of roads and buildings.
//   node tools/campus_look_test.mjs        (runs itself once per look, side by side)
import fs from 'node:fs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
if (!process.env.YR_CAMPUS_LOOK) {
  const codes = await Promise.all(['a', 'b', 'c'].map(look => new Promise(done => spawn(process.execPath, [process.argv[1]], { stdio: 'inherit', env: { ...process.env, YR_CAMPUS_LOOK: look } }).on('exit', done))));
  process.exit(codes.some(c => c !== 0) ? 1 : 0);
}
const look = process.env.YR_CAMPUS_LOOK;
const { makeTileData } = await import('../game/src/data.js'), { readTileData } = await import('../game/src/tilepack.js');
const THREE = await import('three');
const { CAMPUS, partPts, inPoly, ENTRANCE } = await import('../game/src/campus.js');
const { placeRealCampus } = await import('../game/src/campusdeco.js');
const A = 'game/assets/', W = JSON.parse(fs.readFileSync(A + 'world.json')), dir = A + 'tiles/0_0/';
const ab = f => { const b = fs.readFileSync(dir + f); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const td = makeTileData(W, 0, 0, await readTileData(async f => ab(f), W.packed));
const mat = new THREE.MeshLambertMaterial(), group = new THREE.Group(), lods = [];
for (const b of CAMPUS) placeRealCampus(group, lods, b, td.terrainAt, mat, mat);
const tris = o => { let n = 0; o.traverse(m => { if (m.isMesh) n += (m.geometry.index ? m.geometry.index.count : m.geometry.attributes.position.count) / 3 * (m.isInstancedMesh ? m.count : 1); }); return n; };
const sum = k => lods.reduce((s, l) => s + tris(k(l)), 0), n = { near: sum(l => l.near), far: sum(l => l.far), plainNear: sum(l => l.plain.near), plainFar: sum(l => l.plain.far) };
assert(n.near < 60000, 'near models stay small');
// no NaN, and no two faces looking the same way in one plane over each other
let clashes = 0;
const HERE = new THREE.Vector3(-530, 200, 400);
for (const l of lods) for (const o of [l.near, l.far]) o.traverse(m => {
  if (!m.isMesh || m.isInstancedMesh) return;
  const p = m.geometry.attributes.position.array; assert(p.every(Number.isFinite), `${m.name}: broken numbers`);
  if (!/campus-(near|far)/.test(m.name)) return;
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
        if (process.env.V && clashes < 60) { const w = t[3], dx = w.x - ENTRANCE.at[0], dz = w.z - ENTRANCE.at[1]; console.log(look, m.name, o === l.far ? 'far' : 'near', key, 'u', (dx * ENTRANCE.U[0] + dz * ENTRANCE.U[1]).toFixed(2), 'n', (dx * ENTRANCE.N[0] + dz * ENTRANCE.N[1]).toFixed(2), 'y', (w.y - CAMPUS[0].floor).toFixed(2)); }
      }
    }
  }
});
// planted trees: clear of every drive, path and building
const { FIRS_B, FIRS_C, COLUMNS_B } = await import('../game/src/campusgrounds.js'), { at, U, N } = ENTRANCE;
for (const [u, k] of look === 'b' ? [...FIRS_B, ...COLUMNS_B] : look === 'c' ? FIRS_C : []) {
  const x = at[0] + U[0] * u + N[0] * k, z = at[1] + U[1] * u + N[1] * k;
  assert(!CAMPUS.some(b => b.parts.some(p => inPoly(partPts(p), x, z))), `tree ${u},${k} in a building`);
  for (const r of td.roads) for (let i = 0; i < r.n; i++) assert(Math.hypot(r.x[i] - x, r.z[i] - z) > r.hw + 1, `tree ${u},${k} on a ${r.kind}`);
}
console.log(`${clashes ? 'CLASHES' : 'PASS'} look ${look}: triangles`, JSON.stringify(n), 'overlapping faces', clashes);
if (clashes) process.exitCode = 1;
