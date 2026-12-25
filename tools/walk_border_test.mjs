// node tools/walk_border_test.mjs [--part 0/4] [--list]   Every border between two squares of the map (YR_ASSETS=<dir> for
// another map), every 5 cm: where one square has a road or sidewalk at the shared line the other has one too, at the
// same height. Each square is built once and only its four borders are kept. Run the four parts together.
// Points in the map files are rounded to 1 cm, so an edge may lie that much further in one square than in the other.
// A road that the map files give to one square only, at two heights or (one sample wide) through other points, is printed as `mapFiles` and does not fail: the
// game cannot mend it (tools/build_tiles.py, a new map).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ASSETS, loadTile, tileNames } from './lib/disktile.mjs';

const STEP = 0.05, N = 2000 / STEP, SAME = 0.02, ROUND = 0.01;
const at = process.argv.indexOf('--part'), [part, parts] = at < 0 ? [0, 1] : process.argv[at + 1].split('/').map(Number);
const list = process.argv.includes('--list');
// a map cut down to some of its squares names more squares than it has
const there = new Set(tileNames().filter(n => fs.existsSync(new URL(`tiles/${n}/`, ASSETS))));
const split = n => n.split('_').map(Number), names = [...there].sort((a, b) => split(a)[0] - split(b)[0] || split(a)[1] - split(b)[1]);
const mine = names.slice(Math.floor(names.length * part / parts), Math.floor(names.length * (part + 1) / parts));

// one border as a map: sample number -> [height, surface class, only within ROUND]
function line(td, axis, cut) {
  const out = new Map();
  for (let i = 0; i <= N; i++) {
    const u = (axis === 'x' ? td.z0 : td.x0) + i * STEP, x = axis === 'x' ? cut : u, z = axis === 'x' ? u : cut, y = td.overlayAt(x, z);
    if (Number.isFinite(y)) out.set(i, [y, td.surfaceAt(x, z)]);
  }
  for (const i of [...out.keys()]) for (const [k, d] of [[i - 1, ROUND], [i + 1, -ROUND]]) if (!out.has(k)) {
    const u = (axis === 'x' ? td.z0 : td.x0) + k * STEP + d, y = axis === 'x' ? td.overlayAt(cut, u) : td.overlayAt(u, cut);
    if (Number.isFinite(y)) out.set(k, [y, 3, true]);
  }
  out.roads = td.roads.filter(r => r.kind !== 'trail' && r[axis].some(v => Math.abs(v - cut) < r.hw * 2)).map(({ osm, hw, n, x, z, y }) => ({ osm, hw, n, x, z, y }));
  return out;
}
// the map files' fault: a road beside this point in A that B should have (it lies within its width of the line) and has not
function missing(A, B, x, z, axis, cut, points = false) {
  return A.roads.some(r => { let k = -1, d = r.hw + 1;
    for (let i = 0; i < r.n; i++) { const e = Math.hypot(r.x[i] - x, r.z[i] - z); if (e < d && Math.abs(r[axis][i] - cut) < r.hw) { d = e; k = i; } }
    return k >= 0 && !B.roads.some(s => { if (s.osm !== r.osm || s.hw !== r.hw) return false;
      if (points) return s.x.some((v, i) => Math.hypot(v - r.x[k], s.z[i] - r.z[k]) < ROUND * 2);
      for (let i = 0; i + 1 < s.n; i++) { const ex = s.x[i + 1] - s.x[i], ez = s.z[i + 1] - s.z[i], u = ((r.x[k] - s.x[i]) * ex + (r.z[k] - s.z[i]) * ez) / (ex * ex + ez * ez || 1);
        if (u > -0.1 && u < 1.1 && Math.hypot(s.x[i] + ex * u - r.x[k], s.z[i] + ez * u - r.z[k]) < 0.1 && Math.abs(s.y[i] + (s.y[i + 1] - s.y[i]) * u - r.y[k]) < SAME / 4) return true; }
      return false; }); });
}
const kept = new Map();
async function borders(name) {
  if (!kept.has(name)) { const t = await loadTile(name);
    kept.set(name, { x0: t.x0, z0: t.z0, west: line(t, 'x', t.x0), east: line(t, 'x', t.x0 + 2000), north: line(t, 'z', t.z0), south: line(t, 'z', t.z0 + 2000) }); }
  return kept.get(name);
}
const sum = { squares: mine.length, borders: 0, paved: 0, oneSidedWalk: 0, oneSidedRoad: 0, steps: 0, mapFiles: 0 }, faults = [];
for (const name of mine) {
  const [tx, tz] = split(name), a = await borders(name);
  for (const [other, p, q, axis] of [[`${tx + 1}_${tz}`, 'east', 'west', 'x'], [`${tx}_${tz + 1}`, 'south', 'north', 'z']]) {
    if (!there.has(other)) continue;
    const b = await borders(other), A = a[p], B = b[q]; sum.borders++;
    let open = null;
    for (const i of [...new Set([...A.keys(), ...B.keys()])].sort((u, v) => u - v)) {
      sum.paved++;
      const h = A.get(i), k = B.get(i), u = +((axis === 'x' ? a.z0 : a.x0) + i * STEP).toFixed(2), P = axis === 'x' ? [b.x0, u] : [u, b.z0];
      let kind = h?.[2] || k?.[2] ? null : h && k ? Math.abs(h[0] - k[0]) > SAME ? 'steps' : null : (h || k)[1] === 6 ? 'oneSidedWalk' : 'oneSidedRoad';
      if (kind && (h || k)[1] !== 6 && (h && missing(A, B, ...P, axis, axis === 'x' ? b.x0 : b.z0) || k && missing(B, A, ...P, axis, axis === 'x' ? b.x0 : b.z0))) kind = 'mapFiles';
      if (!kind) { open = null; continue; }
      if (open && open.kind === kind && open.last === i - 1) { open.last = i; open.wide = +(open.wide + STEP).toFixed(2); continue; }
      open = { kind, at: P, wide: STEP, [name]: h ? +h[0].toFixed(3) : null, [other]: k ? +k[0].toFixed(3) : null, last: i };
      sum[kind]++; faults.push(open);
    }
  }
  for (const f of faults) if (f.kind === 'oneSidedRoad' && f.wide === STEP && name in f) {
    const [axis, p, q, other] = f.at[0] === a.x0 + 2000 ? ['x', 'east', 'west', `${tx + 1}_${tz}`] : ['z', 'south', 'north', `${tx}_${tz + 1}`];
    if (!(name in f && other in f)) continue;
    const b = (await borders(other))[q], [A, B] = f[name] === null ? [b, a[p]] : [a[p], b];
    if (missing(A, B, ...f.at, axis, f.at[axis === 'x' ? 0 : 1], true)) { f.kind = 'mapFiles'; sum.oneSidedRoad--; sum.mapFiles++; }
  }
  for (const n of kept.keys()) if (split(n)[0] < tx || n === name) kept.delete(n);
}
for (const { last, ...f } of faults) if (list || f.kind === 'mapFiles') console.log(JSON.stringify(f));
console.log(JSON.stringify(sum));
assert(sum.borders && sum.paved, 'no borders with roads: nothing was checked');
assert.equal(faults.filter(f => f.kind !== 'mapFiles').length, 0, 'squares disagree at a border' + (list ? '' : ' (--list shows where)'));
console.log('PASS');
