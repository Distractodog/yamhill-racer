// Is a spot clear of everything one drives on? Roads with their sidewalks, trails, junctions, all race courses and the
// fixed ramps, and of houses and water. Used to place signs (tools/build_signs.mjs) and to check them (signs_test.mjs).
import { ASSETS } from './disktile.mjs';
import fs from 'node:fs';
import { RAMP_LEN } from '../../game/src/data.js';
import { roadHalfWidth } from '../../game/src/ramps.js';
import { inPoly } from '../../game/src/campus.js';
const read = name => JSON.parse(fs.readFileSync(new URL(name, ASSETS)));

function segment(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, t = Math.max(0, Math.min(1, ((px - ax) * dx + (pz - az) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(px - ax - dx * t, pz - az - dz * t);
}
const CELL = 40;
function grid() {
  const cells = new Map(), key = (i, j) => i * 100003 + j;
  return {
    add(ax, az, bx, bz, reach, item) {
      for (let i = Math.floor((Math.min(ax, bx) - reach) / CELL); i <= Math.floor((Math.max(ax, bx) + reach) / CELL); i++)
        for (let j = Math.floor((Math.min(az, bz) - reach) / CELL); j <= Math.floor((Math.max(az, bz) + reach) / CELL); j++) {
          let l = cells.get(key(i, j)); if (!l) cells.set(key(i, j), l = []); l.push(item); }
    },
    at: (x, z) => cells.get(key(Math.floor(x / CELL), Math.floor(z / CELL))) || [],
  };
}
export function createClear() {
  const saved = read('challenges.json'), races = Array.isArray(saved) ? saved : saved.challenges, ramps = read('ramps.json'), courses = grid();
  let count = 0;
  for (const c of races) {
    count++;
    if (c.vehicle === 'jet') continue;           // flown: rings in the air
    const line = c.track || c.route;
    for (let i = 1; i < line.length; i++) { const [ax, az, w = 8] = line[i - 1], [bx, bz, v = 8] = line[i], hw = Math.max(w, v) + 1; courses.add(ax, az, bx, bz, hw + 3, [ax, az, bx, bz, hw]); }
  }
  // why a spot is not clear: 'road' | 'junction' | 'course' | 'ramp' | 'house' | 'water' | null
  function whyNot(td, strips, x, z, margin, walk = true) {
    for (const [r, i] of strips.at(x, z)) {
      const d = segment(x, z, r.x[i], r.z[i], r.x[i + 1], r.z[i + 1]), left = (x - r.x[i]) * r.lx[i] + (z - r.z[i]) * r.lz[i] > 0;
      const hw = r.widen ? Math.max(roadHalfWidth(r, i, left ? 1 : -1), roadHalfWidth(r, i + 1, left ? 1 : -1)) : r.hw;
      if (d < hw + (walk ? r.sw[left ? 0 : 1] : 0) + margin) return 'road';
    }
    for (const j of td.renderJunctions) if (Math.abs(j.c[0] - x) < 60 && Math.abs(j.c[1] - z) < 60) {
      if (inPoly(j.ring, x, z)) return 'junction';
      for (let k = 0; k < j.ring.length; k++) { const a = j.ring[k], b = j.ring[(k + 1) % j.ring.length]; if (segment(x, z, a[0], a[1], b[0], b[1]) < margin) return 'junction'; }
    }
    for (const [ax, az, bx, bz, hw] of courses.at(x, z)) if (segment(x, z, ax, az, bx, bz) < hw + margin) return 'course';
    for (const r of ramps) { const fx = Math.sin(r.yaw), fz = Math.cos(r.yaw), dx = x - r.x, dz = z - r.z;
      if (Math.abs(dx * fx + dz * fz) < RAMP_LEN + margin && Math.abs(dx * fz - dz * fx) < r.w / 2 + margin) return 'ramp'; }
    for (const b of td.buildings) { const p = b.pts; if (!p || p.length < 3 || Math.abs(p[0][0] - x) > 150 || Math.abs(p[0][1] - z) > 150) continue;
      if (inPoly(p, x, z)) return 'house';
      for (let k = 0; k < p.length; k++) { const q = p[(k + 1) % p.length]; if (segment(x, z, p[k][0], p[k][1], q[0], q[1]) < .4) return 'house'; } }
    return td.waterLevelAt(x, z) > -Infinity ? 'water' : null;
  }
  return { races: count, forTile(td) {
    const strips = grid();
    for (const r of [...td.roads, ...td.renderRoads]) for (let i = 0; i < r.n - 1; i++) strips.add(r.x[i], r.z[i], r.x[i + 1], r.z[i + 1], r.hw + (r.widen ? 14 : 5), [r, i]);
    const free = (x, z, margin) => !whyNot(td, strips, x, z, margin);
    free.why = (x, z, margin, walk) => whyNot(td, strips, x, z, margin, walk);
    return free;
  } };
}
