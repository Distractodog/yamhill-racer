// Delphi campus trail audit (read-only): samples every campus trail strip every 2 m in the built tiles and flags
// glitch spots (steep / kinked grades, cross-slope, strip vs terrain mismatch, tight bends, overlaps), then rates
// each ~40 m section by how close trees / buildings come (candidates for a thinner trail).
// Run from the repo root: node tools/trail_audit.mjs  → summary on stdout, full report in tools/trail_audit_report.json
// YR_ASSETS=dir audits a staged build (dir/world.json, dir/tiles); YR_AUDIT_OUT=file writes the report there.
import fs from 'node:fs';
import { readTileData } from '../game/src/tilepack.js';
import { makeTileData, makeWorld } from '../game/src/data.js';

const STEP = 2, EDGE = 0.5, DROP = 0.1;                 // sample spacing; edge probe inset; carve drop (roadnet.carve)
const LIM = { grade: 0.35, dgrade: 0.15, cross: 0.10, mis: 0.15, radius: 8 };
const SECTION = 40;
const ASSETS = process.env.YR_ASSETS || 'game/assets';
const W = JSON.parse(fs.readFileSync(`${ASSETS}/world.json`));
const world = makeWorld(W);
const tiles = [];
for (let tz = -1; tz <= 1; tz++) for (let tx = -1; tx <= 1; tx++) {
  const dir = `${ASSETS}/tiles/${tx}_${tz}/`; if (!fs.existsSync(dir)) continue;
  const td = makeTileData(W, tx, tz, await readTileData(async f => fs.readFileSync(dir + f), W.packed));
  world.add(td); tiles.push(td);
}

// every drawn strip (exact per tile, no padding duplicates) in one segment grid, for overlap queries
const strips = [], G = 8, grid = new Map();
for (const td of tiles) for (const r of td.renderRoads) {
  const id = strips.length; strips.push({ ...r, tile: `${td.tx}_${td.tz}`, sid: id });
  for (let i = 0; i < r.n - 1; i++) {
    const m = r.hw + 1;
    for (let gz = Math.floor((Math.min(r.z[i], r.z[i + 1]) - m) / G); gz <= Math.floor((Math.max(r.z[i], r.z[i + 1]) + m) / G); gz++)
      for (let gx = Math.floor((Math.min(r.x[i], r.x[i + 1]) - m) / G); gx <= Math.floor((Math.max(r.x[i], r.x[i + 1]) + m) / G); gx++) {
        const k = gx + ',' + gz; let l = grid.get(k); if (!l) grid.set(k, l = []); l.push(id, i);
      }
  }
}
// strips covering (x, z): [{ sid, kind, y }] (surface height, nearest segment per strip)
function covering(x, z) {
  const l = grid.get(Math.floor(x / G) + ',' + Math.floor(z / G)); const out = new Map(); if (!l) return [];
  for (let q = 0; q < l.length; q += 2) {
    const r = strips[l[q]], i = l[q + 1];
    const ax = r.x[i], az = r.z[i], dx = r.x[i + 1] - ax, dz = r.z[i + 1] - az, L2 = dx * dx + dz * dz || 1e-9;
    const t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / L2));
    const px = ax + dx * t, pz = az + dz * t, lx = r.lx[i] + (r.lx[i + 1] - r.lx[i]) * t, lz = r.lz[i] + (r.lz[i + 1] - r.lz[i]) * t;
    const o = (x - px) * lx + (z - pz) * lz, along = Math.abs((x - px) * lz - (z - pz) * lx);
    if (Math.abs(o) > r.hw || along > 0.05) continue;
    const y = r.y[i] + (r.y[i + 1] - r.y[i]) * t + (r.c[i] + (r.c[i + 1] - r.c[i]) * t) * o;
    const d = Math.abs(o), prev = out.get(r.sid);
    if (!prev || d < prev.d) out.set(r.sid, { sid: r.sid, kind: r.kind, y, d });
  }
  return [...out.values()];
}
function interp(r, s) {                                   // strip state at arc length s
  let i = 0, j = r.n - 1;
  while (j - i > 1) { const m = (i + j) >> 1; if (r.s[m] <= s) i = m; else j = m; }
  const t = Math.min(1, Math.max(0, (s - r.s[i]) / ((r.s[j] - r.s[i]) || 1)));
  const f = a => a[i] + (a[j] - a[i]) * t;
  const lx = f(r.lx), lz = f(r.lz), L = Math.hypot(lx, lz) || 1;
  return { x: f(r.x), z: f(r.z), y: f(r.y), c: f(r.c), lx: lx / L, lz: lz / L };
}
function distPoly(x, z, P) {                              // distance to a polygon outline (0 inside)
  let d = Infinity, inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [ax, az] = P[j], [bx, bz] = P[i];
    if ((bz > z) !== (az > z) && x < (ax - bx) * (z - bz) / (az - bz) + bx) inside = !inside;
    const dx = bx - ax, dz = bz - az, t = Math.min(1, Math.max(0, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz || 1e-9)));
    d = Math.min(d, Math.hypot(x - ax - dx * t, z - az - dz * t));
  }
  return inside ? 0 : d;
}
function rectPts({ c, L, W: Wd, a }) {
  const r = a * Math.PI / 180, ux = Math.cos(r), uz = Math.sin(r), vx = -uz, vz = ux;
  return [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([p, q]) => [c[0] + ux * p * L / 2 + vx * q * Wd / 2, c[1] + uz * p * L / 2 + vz * q * Wd / 2]);
}
const footprints = [];
for (const td of tiles) for (const b of td.buildings) for (const part of b.parts || [b]) {
  const P = part.pts || (part.rect && rectPts(part.rect)); if (!P || P.length < 3) continue;
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const [x, z] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
  footprints.push({ P, x0, x1, z0, z1 });
}
const nearestBuilding = (x, z, r) => {
  let d = Infinity;
  for (const f of footprints) if (x > f.x0 - r && x < f.x1 + r && z > f.z0 - r && z < f.z1 + r) d = Math.min(d, distPoly(x, z, f.P));
  return d;
};

// ---------------------------------------------------------------- sample every trail
const trails = strips.filter(r => r.kind === 'trail');
const samples = [];
for (const r of trails) {
  const L = r.s[r.n - 1]; if (L < 2) continue;
  const n = Math.max(1, Math.round(L / STEP)), S = [];
  for (let k = 0; k <= n; k++) {
    const s = L * k / n, p = interp(r, s), off = r.hw - EDGE;
    const q = { sid: r.sid, s, x: p.x, z: p.z, stripY: p.y, c: p.c, lx: p.lx, lz: p.lz };
    q.ground = world.terrainAt(p.x, p.z);
    q.drive = world.heightAt(p.x, p.z);
    const hl = world.heightAt(p.x + p.lx * off, p.z + p.lz * off), hr = world.heightAt(p.x - p.lx * off, p.z - p.lz * off);
    q.cross = (hl - hr) / (2 * off);
    // strip surface − terrain at centre and both edges (the carve leaves the ground DROP below the strip)
    q.d = [-off, 0, off].map(o => p.y + p.c * o - world.terrainAt(p.x + p.lx * o, p.z + p.lz * o));
    // overlaps with other strips at the centre and both edges (other trails / roads)
    q.over = [];
    for (const o of [-off, 0, off]) for (const cv of covering(p.x + p.lx * o, p.z + p.lz * o)) {
      if (cv.sid === r.sid) continue;
      q.over.push({ kind: cv.kind, dh: cv.y - (p.y + p.c * o), sid: cv.sid });
    }
    q.water = [-off, 0, off].some(o => Number.isFinite(world.waterLevelAt(p.x + p.lx * o, p.z + p.lz * o)));
    q.treeIn = Infinity;
    world.treesNear(p.x, p.z, r.hw, (x, z, rad) => { q.treeIn = Math.min(q.treeIn, Math.hypot(x - p.x, z - p.z)); });
    S.push(q);
  }
  for (let k = 0; k < S.length; k++) {
    const a = S[Math.max(0, k - 1)], b = S[Math.min(S.length - 1, k + 1)], ds = b.s - a.s || 1;
    S[k].grade = (b.drive - a.drive) / ds;
    S[k].stripGrade = (b.stripY - a.stripY) / ds;
    const ha = Math.atan2(a.lz, a.lx), hb = Math.atan2(b.lz, b.lx);
    let dth = hb - ha; while (dth > Math.PI) dth -= 2 * Math.PI; while (dth < -Math.PI) dth += 2 * Math.PI;
    S[k].curv = Math.abs(dth) / ds; S[k].radius = S[k].curv > 1e-6 ? 1 / S[k].curv : Infinity;
  }
  for (let k = 0; k < S.length; k++) {                 // biggest grade change within ±6 m (3 samples)
    let m = 0; for (let j = Math.max(0, k - 3); j <= Math.min(S.length - 1, k + 3); j++) m = Math.max(m, Math.abs(S[j].grade - S[k].grade));
    S[k].dgrade = m;
  }
  // switchback ribbons overlapping themselves: same strip, > 30 m apart along it, closer than its width
  for (let k = 0; k < S.length; k++) {
    S[k].selfGap = Infinity;
    for (let j = 0; j < S.length; j++) if (Math.abs(S[j].s - S[k].s) > 30) S[k].selfGap = Math.min(S[k].selfGap, Math.hypot(S[j].x - S[k].x, S[j].z - S[k].z));
  }
  samples.push(...S);
}

// ---------------------------------------------------------------- flags + severity
const r2 = v => Math.round(v * 100) / 100;
for (const q of samples) {
  const hw = strips[q.sid].hw, issues = []; let score = 0;
  const add = (what, x) => { issues.push(what); score += Math.min(4, x); };     // one huge number can't swamp the rest
  if (Math.abs(q.grade) > LIM.grade) add(`grade ${Math.round(Math.abs(q.grade) * 100)}%`, Math.abs(q.grade) / LIM.grade);
  if (q.dgrade > LIM.dgrade) add(`grade change ${Math.round(q.dgrade * 100)}% in 6 m`, q.dgrade / LIM.dgrade);
  if (Math.abs(q.cross) > LIM.cross) add(`cross-slope ${Math.round(Math.abs(q.cross) * 100)}%`, Math.abs(q.cross) / LIM.cross);
  const mis = q.d.map(d => d - DROP), mmax = mis.reduce((a, b) => Math.abs(b) > Math.abs(a) ? b : a, 0);
  q.mis = mmax;
  if (Math.abs(mmax) > LIM.mis) add(mmax > 0 ? `strip floats ${r2(mmax + DROP)} m over ground` : `ground pokes ${r2(-(mmax + DROP))} m through strip`, Math.abs(mmax) / LIM.mis);
  else if (q.d.some(d => d < 0.03)) add('z-fight (ground within 3 cm of strip)', 1);
  if (q.radius < LIM.radius) add(`tight bend r=${r2(q.radius)} m (ribbon ${hw * 2} m folds)`, Math.min(3, LIM.radius / q.radius));
  if (q.selfGap < 2 * hw - 1) add(`switchback legs ${r2(q.selfGap)} m apart overlap`, 1 + (2 * hw - q.selfGap) / (2 * hw));
  if (q.water) add('crosses water / stream bed', 1);
  if (q.treeIn < hw - 0.5) add(`tree trunk ${r2(q.treeIn)} m from centreline (inside strip)`, 1);
  const road = q.over.filter(o => o.kind !== 'trail'), tr = q.over.filter(o => o.kind === 'trail');
  const step = a => a.reduce((m, o) => Math.max(m, Math.abs(o.dh)), 0);
  if (road.length && step(road) > 0.15) add(`trail/road step ${r2(step(road))} m`, step(road) / 0.15);
  else if (road.some(o => Math.abs(o.dh) < 0.05)) add('trail/road z-fight', 1);
  if (tr.length && step(tr) > 0.15) add(`trail/trail step ${r2(step(tr))} m`, step(tr) / 0.15);
  q.issues = issues; q.score = score;
}
// cluster flagged samples per strip (gaps ≤ 6 m) into spots
const spots = [];
for (const r of trails) {
  const S = samples.filter(q => q.sid === r.sid && q.issues.length); let cur = null;
  for (const q of S) {
    if (cur && q.s - cur.s1 <= 6) { cur.s1 = q.s; cur.list.push(q); continue; }
    if (cur) spots.push(cur); cur = { sid: r.sid, s0: q.s, s1: q.s, list: [q] };
  }
  if (cur) spots.push(cur);
}
// challenge / race routes (challenges.json, rebuilt by tools/challenge_routes.py) passing a point
const challenges = JSON.parse(fs.readFileSync('game/assets/challenges.json'));
const STEEP = ['bike-ripps-ravine', 'bike-north-scramble'];     // the trails these use may keep up to 55 %
const steepAt = (x, z, r = 8) => challenges.some(c => STEEP.includes(c.id) && (c.track || []).some(([tx, tz]) => Math.hypot(tx - x, tz - z) < r));
const routesAt = (x, z, r = 8) => challenges.filter(c => (c.track || []).some(([tx, tz]) => Math.hypot(tx - x, tz - z) < r)).map(c => c.id);
const spotOut = spots.map(sp => {
  const w = sp.list.reduce((a, b) => b.score > a.score ? b : a), kinds = new Set();
  for (const q of sp.list) for (const i of q.issues) kinds.add(i.replace(/[-\d.]+( m|%)?/g, '').replace(/\s+/g, ' ').trim());
  const sev = w.score * Math.min(3, 1 + (sp.s1 - sp.s0) / 30);   // longer bad stretches weigh more
  return { x: r2(w.x), z: r2(w.z), strip: strips[sp.sid].tile + '#' + sp.sid, from_m: r2(sp.s0), length_m: r2(sp.s1 - sp.s0 + STEP),
    worst: w.issues, routes: routesAt(w.x, w.z), kinds: [...kinds], severity: r2(sev), level: sev >= 4 ? 'high' : sev >= 2 ? 'medium' : 'low' };
}).sort((a, b) => b.severity - a.severity);

// ---------------------------------------------------------------- surroundings per ~40 m section
const sections = [];
for (const r of trails) {
  const S = samples.filter(q => q.sid === r.sid), L = r.s[r.n - 1], ns = Math.max(1, Math.round(L / SECTION));
  for (let k = 0; k < ns; k++) {
    const a = L * k / ns, b = L * (k + 1) / ns, Q = S.filter(q => q.s >= a - 1e-6 && q.s <= b + 1e-6); if (!Q.length) continue;
    const ids = new Set(); const clr = [];
    let bmin = Infinity;
    for (const q of Q) {
      let t = 20;
      world.treesNear(q.x, q.z, 20, (x, z, rad, h, broad, id) => {
        const d = Math.hypot(x - q.x, z - q.z) - rad; t = Math.min(t, d); if (d < 15) ids.add(id);
      });
      const bd = nearestBuilding(q.x, q.z, 30); bmin = Math.min(bmin, bd);
      clr.push(Math.min(t, bd));
    }
    clr.sort((p, q) => p - q);
    const clear = clr[Math.floor(clr.length * 0.1)];         // 10th percentile clear half-width (trunk / wall)
    const trees100 = ids.size / Math.max(1, b - a) * 100;
    const type = bmin < 12 ? 'near-building' : clear < 6 || trees100 > 25 ? 'tight-wooded' : clear < 10 || trees100 > 8 ? 'edge' : 'open';
    const width = type === 'open' ? 12 : type === 'edge' ? 8 : Math.max(4, Math.min(6, Math.floor(2 * (clear - 0.5))));
    const m = Q[Q.length >> 1];
    sections.push({ strip: r.tile + '#' + r.sid, from_m: r2(a), to_m: r2(b), x: r2(m.x), z: r2(m.z), type,
      clear_half_m: r2(clear), trees_per_100m: r2(trees100), building_m: Number.isFinite(bmin) ? r2(bmin) : null,
      suggested_w: width, max_grade: r2(Math.max(...Q.map(q => Math.abs(q.grade)))), flags: Q.filter(q => q.issues.length).length });
  }
}

// ---------------------------------------------------------------- stats + report
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return r2(s[Math.min(s.length - 1, Math.floor(p * s.length))]); };
const frac = f => r2(samples.filter(f).length / samples.length * 100);
const totalLen = trails.reduce((a, r) => a + r.s[r.n - 1], 0);
const byType = {};
for (const s of sections) { const t = byType[s.type] ||= { sections: 0, km: 0 }; t.sections++; t.km = r2(t.km + (s.to_m - s.from_m) / 1000); }
const stats = {
  trail_strips: trails.length, total_km: r2(totalLen / 1000), samples: samples.length, widths_m: [...new Set(trails.map(r => r.hw * 2))],
  grade_abs_pct: { p50: pct(samples.map(q => Math.abs(q.grade) * 100), .5), p90: pct(samples.map(q => Math.abs(q.grade) * 100), .9), p99: pct(samples.map(q => Math.abs(q.grade) * 100), .99), max: r2(Math.max(...samples.map(q => Math.abs(q.grade))) * 100) },
  cross_abs_pct: { p50: pct(samples.map(q => Math.abs(q.cross) * 100), .5), p90: pct(samples.map(q => Math.abs(q.cross) * 100), .9), max: r2(Math.max(...samples.map(q => Math.abs(q.cross))) * 100) },
  widths_km: Object.fromEntries([...new Set(trails.map(r => r.hw * 2))].sort((a, b) => a - b).map(w =>
    [w, r2(trails.filter(r => r.hw * 2 === w).reduce((a, r) => a + r.s[r.n - 1], 0) / 1000)])),
  taper_strips: trails.filter(r => r.widen).length,
  grade_max_off_steep_pct: r2(Math.max(0, ...samples.filter(q => !steepAt(q.x, q.z)).map(q => Math.abs(q.grade))) * 100),
  grade_change_max_pct: r2(Math.max(...samples.map(q => q.dgrade)) * 100),
  mismatch_abs_max_m: r2(Math.max(...samples.map(q => Math.abs(q.mis)))),
  strip_minus_ground_m: { p1: pct(samples.flatMap(q => q.d), .01), p50: pct(samples.flatMap(q => q.d), .5), p99: pct(samples.flatMap(q => q.d), .99) },
  pct_samples: {
    grade_over_35: frac(q => Math.abs(q.grade) > LIM.grade), grade_over_30: frac(q => Math.abs(q.grade) > .30),
    grade_over_30_off_steep_routes: frac(q => Math.abs(q.grade) > .30 && !steepAt(q.x, q.z)), cross_over_8: frac(q => Math.abs(q.cross) > .08),
    mismatch_over_05: frac(q => Math.abs(q.mis) > .5), grade_change_over_15_in_6m: frac(q => q.dgrade > LIM.dgrade),
    cross_over_10: frac(q => Math.abs(q.cross) > LIM.cross), mismatch_over_015: frac(q => Math.abs(q.mis) > LIM.mis),
    zfight: frac(q => q.issues.some(i => i.startsWith('z-fight'))), tight_bend_r_lt_8: frac(q => q.radius < LIM.radius),
    switchback_overlap: frac(q => q.issues.some(i => i.startsWith('switchback'))),
    trail_road_overlap: frac(q => q.over.some(o => o.kind !== 'trail')), trail_road_bad: frac(q => q.issues.some(i => i.startsWith('trail/road'))),
    trail_trail_step: frac(q => q.issues.some(i => i.startsWith('trail/trail'))), any_flag: frac(q => q.issues.length > 0),
  },
  strip_minus_ground_centre_buckets_pct: Object.fromEntries([['below_0.03', -Infinity, .03], ['ok_0.03_0.25', .03, .25],
    ['0.25_0.6', .25, .6], ['0.6_2', .6, 2], ['over_2', 2, Infinity]].map(([k, a, b]) => [k, frac(q => q.d[1] >= a && q.d[1] < b)])),
  pct_samples_over_water: frac(q => q.water), pct_samples_tree_in_strip: frac(q => q.treeIn < strips[q.sid].hw - 0.5),
  challenge_routes_on_trails: challenges.filter(c => samples.some((q, i) => i % 5 === 0 && (c.track || []).some(([tx, tz]) => Math.hypot(tx - q.x, tz - q.z) < 3))).map(c => c.id),
  spots: { total: spotOut.length, high: spotOut.filter(s => s.level === 'high').length, medium: spotOut.filter(s => s.level === 'medium').length },
  sections_by_type: byType,
  tiles_with_trails: [...new Set(trails.map(r => r.tile))],
};
// centre float (strip − ground) by context: the carve extrapolates neighbouring samples' grade up to ~12 m and keeps
// the lowest, so kinks / bends / grade changes should show more float than straight steady stretches
const med = a => a.length ? pct(a, .5) : null;
const floatBy = {
  straight_steady: med(samples.filter(q => q.dgrade < .05 && q.radius > 40 && !q.over.length).map(q => q.d[1])),
  grade_change_over_15: med(samples.filter(q => q.dgrade > .15).map(q => q.d[1])),
  bend_r_under_15: med(samples.filter(q => q.radius < 15).map(q => q.d[1])),
  grade_over_25: med(samples.filter(q => Math.abs(q.grade) > .25).map(q => q.d[1])),
  near_other_strip: med(samples.filter(q => q.over.length).map(q => q.d[1])),
};
stats.median_centre_float_by_context_m = floatBy;
// longest runs of consecutive tight / near-building sections: first candidates for a thinner trail
const runs = [];
for (const r of trails) {
  let cur = null;
  for (const s of sections.filter(s => s.strip === r.tile + '#' + r.sid)) {
    const tight = s.type === 'tight-wooded' || s.type === 'near-building';
    if (tight && cur) { cur.to_m = s.to_m; cur.n++; cur.w = Math.min(cur.w, s.suggested_w); cur.near |= s.type === 'near-building'; continue; }
    if (cur) runs.push(cur); cur = tight ? { strip: s.strip, from_m: s.from_m, to_m: s.to_m, x: s.x, z: s.z, n: 1, w: s.suggested_w, near: s.type === 'near-building' } : null;
  }
  if (cur) runs.push(cur);
}
stats.thin_candidates = runs.map(c => ({ ...c, length_m: r2(c.to_m - c.from_m), near: !!c.near })).sort((a, b) => b.length_m - a.length_m).slice(0, 12);
const report = { generated: new Date().toISOString().slice(0, 10), limits: LIM, stats, top20: spotOut.slice(0, 20), spots: spotOut, sections };
if (process.env.YR_AUDIT_SAMPLES) fs.writeFileSync(process.env.YR_AUDIT_SAMPLES, JSON.stringify(samples.map(q => ({
  sid: q.sid, s: r2(q.s), L: r2(strips[q.sid].s[strips[q.sid].n - 1]), hw: strips[q.sid].hw, x: r2(q.x), z: r2(q.z), mis: r2(q.mis),
  d: q.d.map(r2), grade: r2(q.grade), dgrade: r2(q.dgrade), cross: r2(q.cross), radius: r2(Math.min(q.radius, 999)),
  over: q.over.map(o => o.kind), steep: steepAt(q.x, q.z) }))));
fs.writeFileSync(process.env.YR_AUDIT_OUT || 'tools/trail_audit_report.json', JSON.stringify(report, null, 1) + '\n');
console.log(JSON.stringify(stats, null, 1));
console.log('top 20:');
for (const s of spotOut.slice(0, 20)) console.log(`${s.level.padEnd(6)} ${String(s.severity).padStart(6)}  x=${s.x} z=${s.z}  ${s.length_m} m  ${s.worst.join('; ')}${s.routes.length ? '  [' + s.routes.join(',') + ']' : ''}`);
