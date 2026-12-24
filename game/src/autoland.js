// Automatic landing for the fixed-wing aircraft (jet.js; not the helicopter or the spaceship).
//   findRunway: the best straight, level, paved road near the aircraft (known road geometry of loaded / visited tiles),
//               long enough for its type, preferring one it can reach without much turning. No road: fieldStrips,
//               an open field in the loaded ground (grass, flat to 0.5 m, no trees / buildings / water by it).
//   checkRunway: on loaded ground, the strip is asphalt (a field: open ground), level and dry, and the final approach
//               is clear of terrain, trees and buildings for the aircraft's wings (unloaded parts: 'unknown' until they
//               stream in); crowns beside the low approach at least TREE_ROOM m past the wing tips.
//   Autoland:   flies the aircraft through the normal flight model by writing input.jet (thr / pitch / roll / yaw /
//               brake), never by moving it: to the final-approach fix, down a 3° glide path at ~1.3 × stall speed
//               (gear comes down by itself below 60 m), flare, touch down, brake to a stop on the road, let go.
//               Badly off on final → go around once; terrain ahead → climb.
import { realism } from './realism.js';

const GS = Math.tan(3 * Math.PI / 180);
const SEARCH_R = 8000;
// metres past the wing tips to the nearest crown beside the low approach: round 1's 3 m (round 2's 12 m left 4 of 8
// starts with no runway for the fighter; with 3 m and the centreline held to ~1 m, none clipped a tree:
// tools/autoland_test.mjs)
const TREE_ROOM = 3;
// strip lengths per type (m): about twice the measured touchdown-to-stop (tools/autoland_test.mjs: fighter ~650,
// prop ~80, jumbo ~340, Blackbird ~800–1,700 with bounces at 430 km/h); other types scale from their landing speed limit
const RUNWAY = { fighter: 900, stealth: 900, prop: 350, stunt: 350, blackbird: 1600, airliner: 1200 };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));

export function isPlane(v) {
  return !!v && v.kind === 'jet' && !!v.air && !!v.t?.liftK && v.type !== 'heli' && v.type !== 'ship' && !v.mesh?.userData?.mainRotor && !v.ship;
}

// the numbers autoland flies a type by, from its own tuning
export function landingSpec(v) {
  const t = v.t, A = v.air;
  const vStall = Math.sqrt(t.gravity / (t.liftK * (t.cl0 + t.clA * t.stallA)));
  const light = t.landKmh < 300 && v.type !== 'airliner';
  const vApp = Math.min(vStall * (light ? 1.45 : 1.3), t.landKmh / 3.6 * 0.85);
  return {
    vStall, vApp, light,
    need: RUNWAY[v.type] ?? clamp(Math.round(t.landKmh * 1.8), 350, 2000),
    dFinal: clamp(vApp * 25, 1000, 3000),           // final-approach fix: ~25 s out on the glide path
    aim: clamp(vApp * 2.5, 60, 300),                    // touchdown aim point past the threshold
    stop: vApp * 3 + vApp * vApp / (1.6 * t.brakes) + 100,   // past the aim point: float, braking, margin
    wing: A.wing ?? 4, span: A.half?.x ?? 5, treeR: A.treeR ?? 1.3, gear: A.gear, poseK: A.poseK ?? 0.2, tailWheel: !!A.tail,
    bankMax: light ? 0.7 : 0.6,                        // on final
    bankRoute: Math.min(1.05, Math.acos(1 / Math.min(2, 0.5 * t.maxG))),   // on the way: turns at up to 2 g (60°)
    dive: light ? 0.4 : 0.36,                         // steepest descent before final (sine of the path angle)
    far: (RUNWAY[v.type] ?? 0) >= 1200 ? 15000 : SEARCH_R,   // long-strip types look further when nothing is near
  };
}

// ---------------------------------------------------------------- runway finder
const usable = p => p.kind === 'asphalt' && !p.bridge && p.w >= 5 && !/_link|driveway|parking/.test(p.cls || '') && p.pts?.length > 1;

// The whole map's road graph (assets/navigation.json.gz: nodes [x, z, y], edges [a, b, width]; asphalt and gravel) as
// paths, for roads in tiles not loaded yet: ways run through nodes with two roads, binned by 2 km cells.
export function navRoads({ nodes, edges }) {
  const adj = nodes.map(() => []), CELL = 2000, bins = new Map();
  edges.forEach(([a, b, w], i) => { if (w >= 5) { adj[a].push(i); adj[b].push(i); } });
  const done = new Uint8Array(edges.length);
  const walk = (node, e, out) => {
    for (;;) {
      done[e] = 1;
      const [a, b] = edges[e], next = a === node ? b : a;
      out.push(next);
      if (adj[next].length !== 2) return;
      e = adj[next][0] === e ? adj[next][1] : adj[next][0];
      if (done[e]) return;
      node = next;
    }
  };
  edges.forEach(([a, b, w], i) => {
    if (done[i] || !(w >= 5)) return;
    const fwd = [a]; walk(a, i, fwd);
    const back = [];
    if (adj[a].length === 2) { const e = adj[a][0] === i ? adj[a][1] : adj[a][0]; if (!done[e]) walk(a, e, back); }
    const ids = [...back.reverse(), ...fwd];
    const p = { kind: 'asphalt', nav: true, w, pts: ids.map(n => [nodes[n][0], nodes[n][1]]), yc: ids.map(n => [nodes[n][2], 0]) };
    const cells = new Set(p.pts.map(([x, z]) => `${Math.floor(x / CELL)},${Math.floor(z / CELL)}`));
    for (const c of cells) { if (!bins.has(c)) bins.set(c, []); bins.get(c).push(p); }
  });
  return {
    near(x, z, R) {
      const out = new Set();
      for (let cz = Math.floor((z - R) / CELL); cz <= Math.floor((z + R) / CELL); cz++)
        for (let cx = Math.floor((x - R) / CELL); cx <= Math.floor((x + R) / CELL); cx++) for (const p of bins.get(`${cx},${cz}`) || []) out.add(p);
      return out;
    },
  };
}

function knownPaths(world, x, z, R, nav) {
  const out = new Set();
  // the map-wide graph where it's given (no surface kind: the strip check finds gravel once the tile loads), else the
  // roads of tiles loaded so far
  if (nav) return [...nav.near(x, z, R)];
  const take = list => {
    for (const p of list || []) {
      if (out.has(p) || !usable(p)) continue;
      const [ax, az] = p.pts[0], [bx, bz] = p.pts[p.pts.length - 1];
      if (Math.min(Math.hypot(ax - x, az - z), Math.hypot(bx - x, bz - z)) < R + 2500) out.add(p);
    }
  };
  for (const t of world.tiles?.values?.() || []) take(t.sourcePaths);
  for (const t of world.knownRoadTiles?.values?.() || []) take(t.sourcePaths);
  return [...out];
}

// paths joined end to end where a road carries straight on (roads are cut at tile edges and junctions)
function chains(paths) {
  const ends = new Map(), key = (x, z) => `${Math.round(x / 4)},${Math.round(z / 4)}`;
  const pts = paths.map(p => p.pts.map(([x, z], i) => [x, z, p.yc?.[i]?.[0] ?? NaN]));
  pts.forEach((P, i) => { for (const e of [P[0], P[P.length - 1]]) { const k = key(e[0], e[1]); if (!ends.has(k)) ends.set(k, []); ends.get(k).push(i); } });
  const used = new Uint8Array(paths.length), out = [];
  const dirAt = (P, fromEnd) => {          // heading over the first / last ~30 m, pointing out of that end
    const n = P.length; let a = fromEnd ? P[n - 1] : P[0], b = a;
    for (let k = 1; k < n; k++) { b = fromEnd ? P[n - 1 - k] : P[k]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) > 30) break; }
    return Math.atan2(a[0] - b[0], a[1] - b[1]);
  };
  const extend = C => {
    for (;;) {
      const e = C[C.length - 1], d = dirAt(C, true), [gx, gz] = [Math.round(e[0] / 4), Math.round(e[1] / 4)];
      let best = -1, rev = false, bestErr = 0.15;
      for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) for (const j of ends.get(`${gx + dx},${gz + dz}`) || []) {
        if (used[j]) continue;
        const Q = pts[j];
        for (const r of [false, true]) {
          const s = r ? Q[Q.length - 1] : Q[0];
          if (Math.hypot(s[0] - e[0], s[1] - e[1]) > 3) continue;
          const err = Math.abs(wrap(dirAt(Q, r) - d - Math.PI));
          if (err < bestErr) { bestErr = err; best = j; rev = r; }
        }
      }
      if (best < 0) return;
      used[best] = 1;
      const Q = rev ? [...pts[best]].reverse() : pts[best];
      for (let k = 1; k < Q.length; k++) C.push(Q[k]);
    }
  };
  for (let i = 0; i < paths.length; i++) {
    if (used[i]) continue;
    used[i] = 1;
    const C = [...pts[i]];
    extend(C); C.reverse(); extend(C);
    out.push(C);
  }
  return out;
}

// maximal straight, evenly graded stretches of a chain at least min long: [ax, az, ay, bx, bz, by]
// (tol: metres off the even grade allowed in between; maxGrade: steepest grade)
function straights(C, min, tol = 1.2, maxGrade = 0.035) {
  const n = C.length, s = [0], out = [];
  for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(C[i][0] - C[i - 1][0], C[i][1] - C[i - 1][1]);
  if (s[n - 1] < min) return out;
  const ok = (i, j) => {
    const [ax, az, ay] = C[i], [bx, bz, by] = C[j], L = Math.hypot(bx - ax, bz - az);
    if (L < 1) return false;
    const ux = (bx - ax) / L, uz = (bz - az) / L, grade = (by - ay) / L;
    if (Math.abs(grade) > maxGrade) return false;
    for (let k = i + 1; k < j; k++) {
      const dx = C[k][0] - ax, dz = C[k][1] - az, a = dx * ux + dz * uz;
      if (Math.abs(dx * uz - dz * ux) > 2 || a < 0 || a > L) return false;
      if (Number.isFinite(C[k][2]) && Math.abs(C[k][2] - ay - grade * a) > tol) return false;
    }
    return true;
  };
  let lastJ = -1;
  for (let i = 0; i < n - 1 && s[n - 1] - s[i] >= min; i++) {
    let j = i + 1;
    while (j + 1 < n && ok(i, j + 1)) j++;
    if (j > lastJ && s[j] - s[i] >= min) { out.push([C[i][0], C[i][1], C[i][2], C[j][0], C[j][1], C[j][2]]); lastJ = j; }
    if (j === n - 1) break;
  }
  return out;
}

// a landing direction along a straight: threshold (x, z), heading yaw (unit ux, uz), usable length len
// (the threshold moved up by off metres: on a long straight, a later threshold can clear trees before it)
function strip(st, rev, spec, y, off) {
  const [ax, az, ay, bx, bz, by] = rev ? [st[3], st[4], st[5], st[0], st[1], st[2]] : st;
  const L = Math.hypot(bx - ax, bz - az), ux = (bx - ax) / L, uz = (bz - az) / L, inset = 25 + off;
  const grade = Number.isFinite(by - ay) ? (by - ay) / L : 0, tx = ax + ux * inset, tz = az + uz * inset;
  const yT = Number.isFinite(ay) ? ay + grade * inset : y;
  return { tx, tz, ux, uz, yaw: Math.atan2(ux, uz), len: L - inset - 25, y: yT, grade,
    ax: tx + ux * spec.aim, az: tz + uz * spec.aim, ay: yT + grade * spec.aim };
}

// rough flying distance to the final-approach fix and along it: straight-line plus turning
export function approachCost(rw, spec, x, z, yaw, v) {
  const fx = rw.ax - rw.ux * spec.dFinal, fz = rw.az - rw.uz * spec.dFinal, d = Math.hypot(fx - x, fz - z);
  const R = Math.max(150, v * v / (12 * Math.tan(spec.bankRoute)));
  const toF = Math.atan2(fx - x, fz - z);
  return d + R * Math.abs(wrap(toF - yaw)) + R * Math.abs(wrap(rw.yaw - toF)) + spec.dFinal;
}

// every long-enough straight both ways around (x, z) (the expensive part: kept by Autoland for its replans)
export function runwayStrips(world, v, { x = v.pos.x, z = v.pos.z, nav = null, radius = SEARCH_R } = {}) {
  const spec = landingSpec(v), out = [];
  for (const C of chains(knownPaths(world, x, z, radius, nav))) {
    for (const st of straights(C, spec.need + 50)) for (const rev of [false, true]) {
      for (let off = 0; ; off += 200) {
        const rw = strip(st, rev, spec, v.pos.y, off);
        if (rw.len < spec.need) break;
        out.push(rw);
      }
    }
  }
  return out;
}

// ---------------------------------------------------------------- open fields (no straight road will do)
// Per loaded tile, once (kept with the tile's data): a CELL m grid of open ground: grass / dirt / gravel at every 5 m
// sample, no pond, no tree trunk within 12 m, no building within 15 m.
const CELL = 25, FIELD = [1, 0, 1, 0, 1, 0, 0, 0], fieldGrids = new WeakMap();
const fieldSurface = s => s !== 1 && s !== 5;            // on the strip itself roads across it are fine; forest, water not
function fieldGrid(td) {
  let g = fieldGrids.get(td);
  if (g) return g;
  const T = Math.round(Math.sqrt(td.surf.length)), n = Math.round(T / CELL);
  g = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    let ok = 1;
    for (let v = 2; v < CELL && ok; v += 5) for (let u = 2; u < CELL && ok; u += 5) if (!FIELD[td.surf[(j * CELL + v) * T + i * CELL + u]]) ok = 0;
    if (ok && td.waterLevelAt(td.x0 + (i + 0.5) * CELL, td.z0 + (j + 0.5) * CELL) > -Infinity) ok = 0;
    g[j * n + i] = ok;
  }
  const clear = (x0, z0, x1, z1) => {
    for (let j = Math.max(0, Math.floor((z0 - td.z0) / CELL)); j <= Math.min(n - 1, Math.floor((z1 - td.z0) / CELL)); j++)
      for (let i = Math.max(0, Math.floor((x0 - td.x0) / CELL)); i <= Math.min(n - 1, Math.floor((x1 - td.x0) / CELL)); i++) g[j * n + i] = 0;
  };
  for (let t = 0; t < td.treeCount; t++) { const x = td.trees[t * 4], z = td.trees[t * 4 + 1]; clear(x - 12, z - 12, x + 12, z + 12); }
  for (const b of td.buildings) if (b.pts) { const [x0, z0, x1, z1] = boxOf(b); clear(x0 - 15, z0 - 15, x1 + 15, z1 + 15); }
  fieldGrids.set(td, g);
  return g;
}

// straight runs of open ground across the loaded tiles within radius, every 10° of heading, lines 25 m apart, open for
// the wingspan either side; cut into level stretches (grade ≤ 3 %, ≤ 0.5 m off it) long enough for the type
export function fieldStrips(world, v, { x = v.pos.x, z = v.pos.z, radius = SEARCH_R } = {}) {
  const spec = landingSpec(v), out = [], tds = [];
  for (const td of world.tiles?.values?.() || []) {
    if (!td.surf || !td.trees) continue;
    const T = Math.round(Math.sqrt(td.surf.length));
    if (Math.hypot(Math.max(td.x0 - x, 0, x - td.x0 - T), Math.max(td.z0 - z, 0, z - td.z0 - T)) < radius) tds.push([td, T]);
  }
  if (!tds.length) return out;
  // the tiles' grids side by side
  let X0 = Infinity, Z0 = Infinity, X1 = -Infinity, Z1 = -Infinity;
  for (const [td, T] of tds) { X0 = Math.min(X0, td.x0); Z0 = Math.min(Z0, td.z0); X1 = Math.max(X1, td.x0 + T); Z1 = Math.max(Z1, td.z0 + T); }
  const NX = Math.round((X1 - X0) / CELL), NZ = Math.round((Z1 - Z0) / CELL), G = new Uint8Array(NX * NZ);
  for (const [td, T] of tds) {
    const g = fieldGrid(td), n = Math.round(T / CELL), oi = Math.round((td.x0 - X0) / CELL), oj = Math.round((td.z0 - Z0) / CELL);
    for (let j = 0; j < n; j++) G.set(g.subarray(j * n, j * n + n), (oj + j) * NX + oi);
  }
  const open = (px, pz) => {
    const i = Math.floor((px - X0) / CELL), j = Math.floor((pz - Z0) / CELL);
    return i >= 0 && j >= 0 && i < NX && j < NZ && G[j * NX + i] === 1;
  };
  const W = spec.span + 10, min = spec.need + 50, cx = (X0 + X1) / 2, cz = (Z0 + Z1) / 2, R = Math.hypot(X1 - X0, Z1 - Z0) / 2;
  // [line, a0, a1] of the stretches kept on this heading (one per field), of the runs looked at (a run beside one
  // already looked at, within 100 m and mostly the same: the same field, skipped)
  let taken = [], seen = [];
  const run = (l, sx, sz, ux, uz, a0, a1) => {           // level stretches of the open run from a0 to a1 along (ux, uz)
    if (seen.some(([m, c0, c1]) => Math.abs(m - l) < 100 && Math.min(c1, a1) - Math.max(c0, a0) > 0.8 * (a1 - a0))) return;
    seen.push([l, a0, a1]);
    const C = [];
    for (let a = a0; a <= a1; a += CELL) { const px = sx + ux * a, pz = sz + uz * a; C.push([px, pz, world.heightAt(px, pz)]); }
    for (const st of straights(C, min, 0.5, 0.03)) {
      const b0 = (st[0] - sx) * ux + (st[1] - sz) * uz, b1 = (st[3] - sx) * ux + (st[4] - sz) * uz;
      if (taken.some(([m, c0, c1]) => Math.abs(m - l) < 150 && Math.min(c1, b1) - Math.max(c0, b0) > 0.5 * (b1 - b0))) continue;
      taken.push([l, b0, b1]); out.push(st);
    }
  };
  for (let k = 0; k < 18; k++) {
    const h = k * Math.PI / 18, ux = Math.sin(h), uz = Math.cos(h), lx = uz, lz = -ux;
    taken = []; seen = [];
    for (let l = -R; l <= R; l += 2 * CELL) {
      const sx = cx + lx * l, sz = cz + lz * l;
      let start = null;
      for (let a = -R; a <= R + CELL; a += CELL) {
        const px = sx + ux * a, pz = sz + uz * a;
        const ok = a <= R && open(px, pz) && open(px + lx * W, pz + lz * W) && open(px - lx * W, pz - lz * W);
        if (ok && start === null) start = a;
        else if (!ok && start !== null) { if (a - CELL - start >= min) run(l, sx, sz, ux, uz, start, a - CELL); start = null; }
      }
    }
  }
  // (thresholds: at most four along a long one)
  const strips = [];
  for (const st of out) {
    const step = Math.max(200, (Math.hypot(st[3] - st[0], st[4] - st[1]) - 50 - spec.need) / 3);
    for (const rev of [false, true]) for (let off = 0; ; off += step) {
      const rw = strip(st, rev, spec, v.pos.y, off);
      if (rw.len < spec.need) break;
      rw.field = true; strips.push(rw);
    }
  }
  return strips;
}

// those within radius (default SEARCH_R) of the aircraft, cheapest approach first (not yet checked)
export function runwayCandidates(world, v, opts = {}) {
  const { exclude = [], radius = SEARCH_R } = opts, strips = opts.strips || runwayStrips(world, v, opts);
  const spec = landingSpec(v), x = v.pos.x, z = v.pos.z, yaw = Math.atan2(v.vel.x, v.vel.z);
  const sp = Math.max(spec.vApp, Math.hypot(v.vel.x, v.vel.z)), list = [];
  for (const rw of strips) {
    // distance to the nearest point of the strip
    const px = x - rw.tx, pz = z - rw.tz, a = clamp(px * rw.ux + pz * rw.uz, 0, rw.len);
    const dist = Math.hypot(px - rw.ux * a, pz - rw.uz * a);
    if (dist > radius) continue;
    if (exclude.some(e => Math.hypot(e.tx - rw.tx, e.tz - rw.tz) < 50 && Math.abs(wrap(e.yaw - rw.yaw)) < 0.3)) continue;
    rw.dist = dist; rw.cost = approachCost(rw, spec, x, z, yaw, sp) - 0.2 * Math.min(rw.len - spec.need, 1000);
    list.push(rw);
  }
  return list.sort((a, b) => a.cost - b.cost);
}

export function findRunway(world, v, opts) {
  const spec = landingSpec(v);
  // the cheapest one not shown to be blocked; one already seen clear beats one still partly unloaded (checked again
  // on the way as its tiles stream in)
  let best = null;
  for (const rw of runwayCandidates(world, v, opts).slice(0, 60)) {
    const c = checkRunway(world, rw, spec);
    if (c.state === 'blocked') continue;
    rw.check = c; rw.rank = rw.cost + (c.state === 'ok' ? 0 : 4000);
    if (!best || rw.rank < best.rank) best = rw;
  }
  return best;
}

// ---------------------------------------------------------------- is it usable (loaded ground only)
const _seen = new Set();
const boxes = new WeakMap();
function boxOf(b) {
  let r = boxes.get(b);
  if (!r) { r = [Infinity, Infinity, -Infinity, -Infinity]; for (const [x, z] of b.pts) { r[0] = Math.min(r[0], x); r[1] = Math.min(r[1], z); r[2] = Math.max(r[2], x); r[3] = Math.max(r[3], z); } boxes.set(b, r); }
  return r;
}

// state: 'ok' | 'blocked' | 'unknown' (the approach or the strip up to the stopping distance not loaded yet; the rest
// of the strip counts once it loads); why: what blocks it. from: metres past the aim point the aircraft is at (what's
// behind it no longer matters, and may have been unloaded)
export function checkRunway(world, rw, spec, from = -Infinity) {
  const { ux, uz, ax, az } = rw, lx = uz, lz = -ux;
  const yAt = a => rw.ay + rw.grade * a;                        // planned runway height, a = metres past the aim point
  const pathAt = a => yAt(a) + (a < 0 ? -a * GS : 0);           // planned wheel height above that on the glide path
  const s0 = Math.max(-spec.dFinal, from - 100), sA = Math.max(-1200, from - 100), sEnd = spec.need - spec.aim + 25;
  let unknown = false;
  // the strip: paved (a field: open ground, flat across the wingspan too), dry, no jump ramps, as level as the road
  // data said (a field: within 0.5 m of its line)
  let paved = 0, n = 0;
  const flat = rw.field ? 0.5 : 2, across = Math.max(0.5, 0.03 * spec.span);
  for (let a = Math.max(-spec.aim, from - 100); a <= sEnd; a += 10) {
    const x = ax + ux * a, z = az + uz * a;
    if (!world.loadedAt(x, z)) { if (a <= spec.stop) unknown = true; continue; }       // past the stop: checked later
    const h = world.heightAt(x, z), sf = world.surfaceAt(x, z, h);
    n++; if (rw.field ? fieldSurface(sf) : sf === 3) paved++;
    if (world.waterLevelAt(x, z) >= h - 0.3) return { state: 'blocked', why: 'water' };
    if (world.rampAt?.(x, z) > 0.05) return { state: 'blocked', why: 'ramp' };
    if (Math.abs(h - yAt(a)) > flat) return { state: 'blocked', why: 'uneven' };
    if (rw.field && (Math.abs(world.heightAt(x + lx * spec.span, z + lz * spec.span) - h) > across ||
      Math.abs(world.heightAt(x - lx * spec.span, z - lz * spec.span) - h) > across)) return { state: 'blocked', why: 'uneven' };
  }
  if (n && paved < (rw.field ? 0.97 : 0.9) * n) return { state: 'blocked', why: 'unpaved' };
  // bumps that would throw it back into the air while still fast: jet.js's own rule (over 50 m/s, the ground falling
  // away faster than gravity from one 1/120 s step to the next), run along the roll-out at the speed it would have
  // (the height it rides at: between its main wheels, toward the nose wheel by poseK, as Jet.groundPose)
  // (on the centreline and 3 m either side of it: it doesn't always roll exactly down the middle)
  const G = spec.gear;
  let off = 0;
  const at = (a, [gx, gz]) => world.heightAt(ax + ux * (a + gz) + lx * (gx + off), az + uz * (a + gz) + lz * (gx + off));
  for (off of [0, 3, -3]) {
    let bumps = 0, vyLast = NaN, hLast = NaN;
    for (let a = Math.max(0, from), sp = spec.vApp; !spec.tailWheel && sp > 50 && a < sEnd; a += sp / 120) {
      const x = ax + ux * a, z = az + uz * a;
      if (!world.loadedAt(x, z)) { hLast = vyLast = NaN; sp = Math.sqrt(Math.max(0, sp * sp - 2 * 8 * sp / 120)); continue; }
      const m = (at(a, G[1]) + at(a, G[2])) / 2, h = m + (at(a, G[0]) - m) * spec.poseK, vy = (h - hLast) * 120;
      if (vy < vyLast - 12 / 120 * 1.2 - 0.05) bumps += vyLast - vy > 1 ? 3 : 1;     // a crest that throws it up hard: out
      hLast = h; vyLast = vy;
      sp = Math.sqrt(Math.max(0, sp * sp - 2 * 8 * sp / 120));      // braking at ~8 m/s²
    }
    if (bumps > 2) return { state: 'blocked', why: 'bumpy' };
  }
  off = 0;
  // the approach and the turn onto it stay over the map (its edges and gaps turn aircraft back)
  if (world.mapContains) {
    const fx = ax - ux * (spec.dFinal + 200), fz = az - uz * (spec.dFinal + 200);
    if (!world.mapContains(fx, fz, 1500) || !world.mapContains(ax, az, 600)) return { state: 'blocked', why: 'map edge' };
  }
  // terrain under the final approach and either side of it: half the glide path's height below it, at most 60 m
  // (not 60 m from 1 km out: the glide path is only 52 m up there, so the ground had to be below the runway)
  const side = spec.span + 30;
  for (let a = s0; a < -spec.aim; a += 20) {
    const room = clamp(-0.5 * a * GS, 3, 60);
    for (const l of room > 20 ? [0, side, -side] : [0]) {
      const x = ax + ux * a + lx * l, z = az + uz * a + lz * l;
      if (!world.loadedAt(x, z)) { unknown = true; continue; }
      if (world.heightAt(x, z) > pathAt(a) - room) return { state: 'blocked', why: 'terrain' };
    }
  }
  // trees: crowns near the flight path while it is low, trunks along the ground roll
  _seen.clear();
  // (room: how far off the centreline the wings can be past the nearest crown beside the low approach; at least
  // TREE_ROOM, else blocked; tight: [metres past the aim point, room] of the crowns with under 8 m, which the
  // autopilot goes around for when it's further off than that coming up to them)
  let tree = false, room = 20;
  const tight = [];
  const air = spec.aim + 500;            // past here it is on its wheels
  for (let a = sA; a <= sEnd && !tree; a += 15) {
    const x = ax + ux * a, z = az + uz * a;
    if (!world.loadedAt(x, z)) continue;
    world.treesNear(x, z, spec.wing + 25, (tx, tz, tr, h = 15, broad, id) => {
      if (tree || _seen.has(id ?? `${tx},${tz}`)) return;
      _seen.add(id ?? `${tx},${tz}`);
      const dx = tx - ax, dz = tz - az, along = dx * ux + dz * uz, lat = Math.abs(dx * lx + dz * lz);
      if (along < sA || along > sEnd) return;
      const base = world.terrainAt ? world.terrainAt(tx, tz) : world.heightAt(tx, tz);
      if (along < air) {
        const crown = broad ? 0.3 * h : 0.15 * h + tr;
        if (pathAt(along) - (base + h) < 8) {
          const r = lat - crown - spec.wing;
          room = Math.min(room, r); if (r < TREE_ROOM) tree = true; else if (r < 8) tight.push([along, r]);
        }
      } else if (lat < tr + spec.treeR + 3) tree = true;
    });
  }
  if (tree) return { state: 'blocked', why: 'trees' };
  // buildings: none beside the low approach or the strip within the wingspan
  const cx = ax + ux * (sA + sEnd) / 2, cz = az + uz * (sA + sEnd) / 2;
  for (const b of world.buildingsNear(cx, cz, (sEnd - sA) / 2 + 50)) {
    if (!b.pts) continue;
    const [x0, z0, x1, z1] = boxOf(b);
    let amin = Infinity, amax = -Infinity, lmin = Infinity, lmax = -Infinity;
    for (const [x, z] of [[x0, z0], [x1, z0], [x0, z1], [x1, z1]]) {
      const dx = x - ax, dz = z - az, a = dx * ux + dz * uz, l = dx * lx + dz * lz;
      amin = Math.min(amin, a); amax = Math.max(amax, a); lmin = Math.min(lmin, l); lmax = Math.max(lmax, l);
    }
    if (amax < sA || amin > sEnd) continue;
    const lat = lmin > 0 ? lmin : lmax < 0 ? -lmax : 0;
    const low = pathAt(Math.max(amin, sA)) - yAt(Math.max(amin, sA)) < 60;
    if (low && lat < spec.span + (amin < air ? 6 : 2)) return { state: 'blocked', why: 'buildings' };
  }
  return { state: unknown ? 'unknown' : 'ok', room, tight };
}

// ---------------------------------------------------------------- the autopilot
// One per game. start(v) picks a runway (or says why not); step(dt, v, input) before each physics step writes the
// controls; cancelled(input) is true when the player touched the controls. phase: route | final | flare | rollout |
// goaround; distance: metres to the touchdown point; msg / result: how it ended ('landed', 'none', 'failed', 'off').
export class Autoland {
  // preload(points): optional, asks the world to load the ground around [[x, z], …] now (the runway and its approach,
  // so a blocked road shows up while there's still height and room to pick another); [] lets go
  constructor(world, nav = null, preload = null) {
    this.world = world; this.nav = nav; this.preload = preload; this.active = false; this.v = null; this.rw = null; this.phase = ''; this.msg = '';
  }

  use(rw) {
    this.rw = rw;
    if (!this.preload) return;
    const S = this.spec, pts = [];
    for (let a = -S.dFinal - 200; a <= S.need - S.aim; a += 250) pts.push([rw.ax + rw.ux * a, rw.az + rw.uz * a]);
    this.preload(pts);
  }

  start(v) {
    if (!isPlane(v)) return this.say(v, 'Autoland is for planes');
    if (v.mode !== 'air') return this.say(v, 'Autoland works in the air');
    this.radius = SEARCH_R;
    this.strips = runwayStrips(this.world, v, { nav: this.nav });
    let rw = findRunway(this.world, v, { strips: this.strips });
    // nothing long enough within 8 km for a Blackbird / jumbo: look out to 15 km before giving up
    const far = landingSpec(v).far;
    // no road: an open field in the loaded ground around
    if (!rw) rw = findRunway(this.world, v, { strips: fieldStrips(this.world, v) });
    if (!rw && far > SEARCH_R) {
      this.radius = far;
      this.strips = runwayStrips(this.world, v, { nav: this.nav, radius: far });
      rw = findRunway(this.world, v, { strips: this.strips, radius: far });
    }
    if (!rw) return this.say(v, 'No runway nearby');
    this.v = v; this.spec = landingSpec(v); this.use(rw); this.active = true; this.phase = 'route';
    this.tried = [rw]; this.goArounds = 0; this.turn = 0; this.vsI = 0; this.thrI = v.throttle; this.eI = 0;
    this.checkT = 0; this.t = 0; this.result = null; this.gaT = 0; this.hold = false; this.aheadT = 0; this.side = 0; this.sideT = 0; this.touched = false; this.last = null; this.whys = [];
    this.say(v, 'Autoland on');
    return true;
  }

  stop(msg, result = 'off') {
    if (!this.active) return;
    this.active = false; this.result = result; this.preload?.([]);
    if (this.v) { this.say(this.v, msg); const J = this.lastJ; if (J) { J.thr = J.pitch = J.roll = J.yaw = 0; J.brake = false; } }
    this.v = null;
  }

  say(v, m) { this.msg = m; v?.say?.(m, 2.5); return false; }

  // the player's own stick / throttle / brake this frame
  // (J.brake is only ever the autopilot's: the player's brake is input.handbrake)
  cancelled(input) {
    const J = input.jet;
    return !!(J && (J.thr || J.pitch || J.roll || J.yaw)) || !!input.handbrake;
  }

  // metres to the touchdown aim point (for the HUD)
  get distance() {
    if (!this.active) return 0;
    const v = this.v, rw = this.rw;
    return Math.hypot(rw.ax - v.pos.x, rw.az - v.pos.z);
  }

  step(dt, v, input) {
    if (!this.active) return;
    if (v !== this.v) { this.stop('Autoland off'); return; }
    if (v.mode === 'crashed') { this.stop('Autoland failed', 'crashed'); return; }
    const J = input.jet || (input.jet = { thr: 0, pitch: 0, roll: 0, yaw: 0 });
    this.lastJ = J; input.handbrake = false; J.manual = false; J.hold = false;
    // moved by something else: put on the ground (a respawn, H) is not the flight it was flying; still flying (the
    // map edge turned it back) it just plans its way round again
    const jump = this.last && Math.hypot(v.pos.x - this.last.x, v.pos.z - this.last.z);
    if (jump > Math.max(30, v.vel.length() * dt * 4)) {
      if (v.mode !== 'air') { this.stop('Autoland off'); return; }
      this.side = 0; if (this.phase === 'final') this.phase = 'route';
    }
    (this.last ??= { x: 0, z: 0 }).x = v.pos.x; this.last.z = v.pos.z;
    this.t += dt;
    const rw = this.rw, S = this.spec, W = this.world;
    // where it is relative to the aim point: along the runway (negative before it) and to its left
    const dx = v.pos.x - rw.ax, dz = v.pos.z - rw.az;
    const s = dx * rw.ux + dz * rw.uz, e = dx * rw.uz - dz * rw.ux;
    if (v.mode === 'ground') { this.rollout(dt, v, J, s, e); return; }
    if (this.phase === 'rollout') this.phase = 'flare';           // a bounce: fly it down again

    // recheck the runway as its tiles stream in (once seen clear, loaded ground doesn't change)
    if (rw.check.state !== 'ok' && (this.checkT -= dt) <= 0) {
      this.checkT = 0.5;
      rw.check = checkRunway(W, rw, S, s);
      if (rw.check.state === 'blocked') { if (!this.replan(v)) return; return this.step(dt, v, input); }
    }
    const sp = v.vel.length(), course = Math.atan2(v.vel.x, v.vel.z), hRw = rw.ay + rw.grade * Math.max(s, 0);
    const agl = v.agl, wheels = v.pos.y - (v.air.gearH ?? 1.6) - hRw;
    let yawD, yT, vT = S.vApp, bankMax = S.bankRoute, glide = false, ff = 0;
    // descend steeply (idle, air brakes) while well up; gentler within 600 m of the ground
    const vsLo = agl > 600 ? -Math.min(50, sp * S.dive) : -Math.min(25, sp * (S.light ? 0.25 : 0.17)), vsHi = Math.min(15, sp * 0.17);
    const toAim = -s, hdgErr = wrap(course - rw.yaw);
    // the route turns onto the final approach round a circle tangent to the extended centreline at the fix, on the
    // side the aircraft is on; radius: the turn at route speed with a little bank in hand
    const vR = S.vApp * (S.light ? 1.35 : 1.2), R = vR * vR / (v.t.gravity * Math.tan(bankMax * 0.8)), fixD = S.dFinal + 200;
    const wx = rw.ax - rw.ux * fixD, wz = rw.az - rw.uz * fixD, toFix = Math.hypot(wx - v.pos.x, wz - v.pos.z);
    const fixY = hRw + fixD * GS * 1.25;                         // over the fix: a little above the glide path

    if (this.phase === 'goaround') {
      yawD = rw.yaw; yT = hRw + 300; vT = S.vApp * 1.3;
      this.gaT += dt;
      if (this.gaT > 25 && v.pos.y > hRw + 220) { this.phase = 'route'; this.side = 0; }
    } else if (this.phase === 'route' || this.phase === 'final') {
      // lost the line far out: round again
      if (this.phase === 'final' && toAim > 1500 && (Math.abs(e) > toAim - 0.6 * S.dFinal + 400 || Math.abs(hdgErr) > 1.6)) { this.phase = 'route'; this.side = 0; }
      const way = this.phase === 'final' ? toAim : fixD + toFix;
      if (this.phase === 'route') {
        // which circle: the shorter way round (re-picked every 2 s until it's flying round one)
        if (!this.side || (this.sideT -= dt) <= 0) {
          const a = this.wayRound(v, course, wx, wz, rw, R, 1), b = this.wayRound(v, course, wx, wz, rw, R, -1);
          const pick = a <= b ? 1 : -1, cur = this.side ? (this.side > 0 ? a : b) : Infinity;
          if (!this.side || Math.min(a, b) < 0.85 * cur && !this.hold) this.side = pick;
          this.sideT = 2;
        }
        const sg = this.side, cx = wx + rw.uz * R * sg, cz = wz - rw.ux * R * sg;
        const r = Math.hypot(v.pos.x - cx, v.pos.z - cz), th = Math.atan2(v.pos.x - cx, v.pos.z - cz);
        // flying round its circle: keep it
        if (Math.abs(r - R) < 0.25 * R && Math.abs(wrap(course - th - sg * Math.PI / 2)) < 0.5) this.sideT = Infinity;
        // straight along the tangent to the circle, then round it onto the centreline
        if (r > 1.15 * R) yawD = Math.atan2(cx - v.pos.x, cz - v.pos.z) - sg * Math.asin(R / r);
        else { yawD = th + sg * (Math.PI / 2 + Math.atan(1.5 * (r - R) / R)); ff = sg * sp / R; }
        // too high to get down to the fix on the way there, even diving: circle down where it is until it can
        const high = v.pos.y - fixY, canLose = this.wayRound(v, course, wx, wz, rw, R, sg) * S.dive * 0.8;
        if (!this.hold && high > 100 + canLose) { this.hold = true; this.holdDir = sg; }
        else if (this.hold && high < 30 + 0.7 * canLose) { this.hold = false; this.sideT = 0; }
        if (this.hold) { yawD = course + this.holdDir; ff = this.holdDir * sp / R; }
        // fast while far (and while circling down), slowing to just over the approach speed by the fix
        // (up to twice the approach speed 6.5 km out)
        vT = this.hold ? vR : S.vApp * (1.1 + 0.9 * clamp((toFix - 1500) / 5000, 0, 1));
        // already behind the fix and closing on the centreline, with room to settle on it: straight in; or round the
        // circle onto the line
        // (heading in at an angle that meets the line 0.8 × dFinal out, unless already close to it; and low enough to
        // get down to the glide path: diving to the fix, then at most 15 % down)
        const closing = -Math.sign(e) * hdgErr, above = v.pos.y - hRw + s * GS;
        const toGlide = Math.max(0, -s - fixD) * (0.7 * S.dive - GS) + (fixD - 0.6 * S.dFinal) * (0.15 - GS);
        const straightIn = s < -0.8 * fixD && Math.abs(e) < 0.5 * (-s - 0.6 * S.dFinal) && Math.abs(hdgErr) < 1.2 && above < toGlide &&
          (Math.abs(e) < 100 ? Math.abs(hdgErr) < 0.35 : closing > 0.1 && Math.abs(e) / Math.tan(closing) < -s - 0.8 * S.dFinal);
        const atFix = Math.abs(hdgErr) < 0.3 && Math.abs(e) < 300 && Math.hypot(v.pos.x - wx, v.pos.z - wz) < 0.5 * R + 300;
        if (!this.hold && (straightIn || atFix)) this.phase = 'final';
      }
      if (this.phase === 'final') {
        const intercept = (Math.abs(e) > 300 ? 0.67 : 0.9) * 2 / Math.PI;     // far off the line: a 60° intercept
        this.eI = clamp(this.eI + (Math.abs(e) < 40 ? e * dt : 0), -400, 400);
        yawD = rw.yaw - intercept * Math.atan((e + 0.04 * this.eI) / Math.max(1.4 * sp, Math.min(R * 0.5, toAim * 0.15)));
        if (Math.abs(e) < 150 && Math.abs(hdgErr) < 0.35) glide = true;
        // (a long straight-in: as fast as on the way until 1,500 m short of the fix)
        vT = S.vApp * (1 + 0.1 * clamp((toAim - 0.6 * S.dFinal) / (0.4 * S.dFinal), 0, 1) + 0.9 * clamp((toAim - fixD - 1500) / 5000, 0, 1));
      }
      // height: on the way, straight down to the fix's height; on final down the glide path from the aim point
      // (a little over it until established on it)
      if (this.phase === 'route') yT = fixY;
      else yT = hRw + way * GS + (glide ? 0 : 15);
      // badly off on final, or the runway still not known to be clear: go around (once), then give up
      // (and from 1 km out: a stable approach, on the glide path and the approach speed, or it'd float long)
      if (this.phase === 'final' && toAim < Math.min(900, 0.6 * S.dFinal)) {
        const off = v.pos.y - hRw - toAim * GS;
        // (or coming up to crowns close beside it: within the room checkRunway found past them, now and 2 s on)
        const eNext = e + 2 * (v.vel.x * rw.uz - v.vel.z * rw.ux);
        const trees = rw.check.tight?.some(([a, r]) => a - s > -50 && a - s < 300 && Math.abs(e) > r - 0.5 && Math.abs(eNext) > r - 0.5);
        const why = Math.abs(e) > 60 + toAim * 0.05 || trees ? 'off the centreline' : Math.abs(hdgErr) > 0.4 ? 'heading' :
          rw.check.state !== 'ok' && toAim < 300 ? 'runway not checked' :
          toAim > S.aim && Math.abs(off) > 15 + toAim * 0.02 ? (off > 0 ? 'too high' : 'too low') :
          toAim > S.aim && sp > S.vApp * 1.2 + 3 ? 'too fast' : '';
        if (why) { this.goAround(v, why === 'off the centreline' ? `${why} ${Math.abs(e).toFixed(0)} m, ${toAim | 0} m out, ${wheels | 0} m up` : why); return this.step(dt, v, input); }
      }
      if (this.phase === 'final' && glide && wheels < this.flareH() && toAim < S.aim + 600) this.phase = 'flare';
      if (this.phase === 'final' && toAim < 0 && wheels > 30) { this.goAround(v, 'too high'); return this.step(dt, v, input); }
      // never into the ground short of the runway
      if (this.phase === 'final' && toAim > S.aim + 700 && agl < 20) { this.goAround(v, 'ground'); return this.step(dt, v, input); }
    }
    if (this.phase === 'flare') {
      // still floating with too little road left to stop on: go around
      // (and after a bounce, when bouncing on would leave too little: it's still flying fast, so it can climb away)
      if (rw.len - S.aim - s < (this.touched ? 0.8 : 1) * (sp + sp * sp / (1.6 * v.t.brakes)) && (!this.touched || sp > S.vStall * 1.1)) {
        this.goAround(v, this.touched ? 'bouncing' : 'long'); return this.step(dt, v, input);
      }
      yawD = rw.yaw - (2 / Math.PI) * Math.atan(e / Math.max(20, sp));
      bankMax = 0.12; vT = S.vStall * 1.05;
    }

    // ---- vertical: wanted climb rate → g's → stick
    let vsD;
    if (this.phase === 'flare') {
      // a bounce off the road (bumps at speed) is put straight back down, gently
      vsD = this.touched ? -2 : -Math.max(S.light ? 1 : 1.5, sp * GS * clamp(wheels / this.flareH(), 0, 1));
    } else if (glide && !(toAim > fixD && v.pos.y - yT > 30)) {      // (well above it short of the fix: as on the way)
      vsD = clamp(-sp * GS + 0.25 * (yT - v.pos.y), -sp * 0.17, sp * 0.05);
    } else {
      vsD = clamp(0.12 * (yT - v.pos.y), vsLo, vsHi);
    }
    // terrain ahead, except over the checked final approach: 150 m clear on the way (100 m within 3 km of the fix,
    // 50 m within 1.5 km: the checked approach terrain there is ≥ 60 m under the glide path), on final 40 m before the
    // fix; over 340 m where the map ends ahead (the edge turns low aircraft back)
    if (this.phase !== 'flare') {
      const final = this.phase === 'final', reach = final ? toAim - fixD : sp * 25;
      let clear = final ? 40 : toFix < 1500 ? 50 : toFix < 3000 ? 100 : 150;
      if (!final && W.mapContains) for (let k = 0; k <= 20; k += 10) if (!W.mapContains(v.pos.x + v.vel.x * k, v.pos.z + v.vel.z * k, 400)) clear = 340;
      if (reach > 0) {
        const floor = this.groundAhead(v, sp, reach) + clear;
        if (v.pos.y < floor + 40) vsD = Math.max(vsD, clamp(0.2 * (floor - v.pos.y) + 4, 0, vsHi));
      }
      if (!final && agl < clear) vsD = Math.max(vsD, 3);
    }
    if (this.phase === 'goaround') vsD = clamp(0.1 * (yT - v.pos.y), 0, vsHi);
    const t = v.t, g = t.gravity, path = Math.atan2(v.vel.y, Math.hypot(v.vel.x, v.vel.z));
    const bank = v.bank ?? 0;
    const base = clamp(Math.cos(path) / Math.max(0.5, Math.abs(Math.cos(bank))), 0, 2) * Math.sign(Math.cos(bank) || 1);
    const err = vsD - v.vel.y;
    this.vsI = clamp(this.vsI + err * dt * 0.012, -0.3, 0.3);
    const dn = clamp((realism.on ? 0.5 : 0.6) * err / g + this.vsI, -0.6, Math.min(1.2, t.maxG - base - 0.2));
    J.pitch = clamp(dn >= 0 ? dn / Math.max(0.5, t.maxG - base) : dn / Math.max(0.5, base - t.minG), -1, 1);
    if (this.phase === 'flare' && this.touched) J.pitch = Math.max(J.pitch, -0.15);   // after a bounce: never nose into the road

    // ---- lateral: heading error → bank → roll stick (on the line, final: gentler banks)
    if (this.phase === 'final' && Math.abs(e) < 100) bankMax = S.bankMax;
    let hErr = wrap(yawD - course);
    // a U-turn: the way round the circle goes, else keep turning the way it started (no flip-flop)
    if (Math.abs(hErr) > 2.6) hErr = (Math.sign(ff) || this.turn || Math.sign(hErr)) * Math.abs(hErr);
    this.turn = Math.abs(hErr) > 2 ? Math.sign(hErr) : 0;
    // (on the line, final and flare: a firmer heading hold, so the centreline is held within a metre or two, damped)
    const kH = this.phase === 'flare' || this.phase === 'final' && Math.abs(e) < 100 ? 0.8 : 0.35;
    const wantRate = clamp(ff + hErr * kH, -0.5, 0.5);
    const bankD = clamp(-Math.atan(wantRate * sp / g), -bankMax, bankMax);
    const auth = clamp(sp / v.air.authV, 0.15, 1);
    J.roll = clamp(2.2 * (bankD - bank) / (t.rollRate * auth), -1, 1);
    if (J.roll === 0) J.roll = 1e-4;
    // flaring / bouncing: the rudder lines the nose up with the road, so it doesn't touch down rolling across it
    J.yaw = this.phase === 'flare' ? clamp(-wrap(rw.yaw - v.heading()) * 4, -1, 1) : 0;

    // ---- speed: throttle lever toward a trimmed setting; air brakes when well fast
    const vErr = vT - sp;
    // (spoilers out for the last few metres: fully out when the wheels touch, lift dumped at once, so it doesn't hop)
    if (this.phase === 'flare') { J.thr = -1; J.brake = this.touched || wheels < 4; this.thrI = v.throttle; return; }
    this.thrI = clamp(this.thrI + vErr * dt * 0.01, 0, 1);
    const want = clamp(this.thrI + vErr * 0.05, 0, 1);
    J.thr = clamp((want - v.throttle) * 4, -1, 1);
    J.brake = vErr < -5 && v.throttle < 0.05 || vErr < -30;
  }

  // roughly how far round to the fix via the circle on side sg (+1 left of the centreline, turning left onto it):
  // turn toward the circle's tangent, fly to it, follow the circle round to the runway heading
  wayRound(v, course, wx, wz, rw, R, sg) {
    const cx = wx + rw.uz * R * sg, cz = wz - rw.ux * R * sg, d = Math.hypot(cx - v.pos.x, cz - v.pos.z);
    const toC = Math.atan2(cx - v.pos.x, cz - v.pos.z), entry = toC - sg * Math.asin(Math.min(1, R / Math.max(d, 1)));
    const arc = ((sg * (rw.yaw - entry)) % (2 * Math.PI) + 2 * Math.PI) % (2 * Math.PI);
    // (inside the circle: it has to get out of it first)
    return R * Math.abs(wrap(entry - course)) + Math.sqrt(Math.max(0, d * d - R * R)) + R * arc + (d < 1.05 * R ? Math.PI * R : 0);
  }

  flareH() { return Math.max(this.spec.light ? 3 : 5, 2.6 * this.spec.vApp * GS); }

  // highest ground under the track up to reach metres ahead (at most 5 km; loaded ground only), sampled 5× a second
  groundAhead(v, sp, reach) {
    if (this.t < this.aheadT) return this.ahead;
    const W = this.world, ux = v.vel.x / Math.max(sp, 1), uz = v.vel.z / Math.max(sp, 1);
    let top = -Infinity;
    for (let d = 0; d <= Math.min(5000, reach); d += 100) {
      const x = v.pos.x + ux * d, z = v.pos.z + uz * d;
      if (W.loadedAt(x, z)) top = Math.max(top, W.heightAt(x, z));
    }
    this.aheadT = this.t + 0.2;
    return (this.ahead = Number.isFinite(top) ? top : v.pos.y - v.agl);
  }

  // why: what was wrong (kept in this.whys for tests and the debug)
  goAround(v, why) {
    (this.whys ??= []).push(why);
    if (this.goArounds >= 1) { this.stop('Autoland failed', 'failed'); return; }
    this.goArounds++; this.phase = 'goaround'; this.gaT = 0; this.eI = 0; this.hold = false; this.touched = false;
    this.say(v, 'Going around');
  }

  // the runway turned out blocked: the next best one, or give up
  replan(v) {
    const find = () => this.tried.length < 10 && findRunway(this.world, v, { exclude: this.tried, strips: this.strips, radius: this.radius });
    let rw = find();
    // none left of those found where it started: look again around here (it may have flown a long way); then fields
    if (!rw && this.tried.length < 10) { this.strips = runwayStrips(this.world, v, { nav: this.nav, radius: this.radius }); rw = find(); }
    if (!rw && this.tried.length < 20) rw = findRunway(this.world, v, { exclude: this.tried, strips: fieldStrips(this.world, v) });
    if (!rw) { this.stop('No runway nearby', 'none'); return false; }
    this.tried.push(rw); this.use(rw); this.phase = 'route'; this.eI = 0; this.side = 0;
    return true;
  }

  rollout(dt, v, J, s, e) {
    this.phase = 'rollout'; this.touched = true;
    J.thr = -1; J.pitch = 0; J.roll = 0; J.brake = true;
    // nose-wheel steering back onto the centreline
    const want = this.rw.yaw - Math.atan(e / 25) * 0.5;
    J.yaw = clamp(-wrap(want - v.yaw) * 4, -1, 1);
    if (Math.abs(v.v) < 0.3) this.stop('Landed', 'landed');
  }
}
