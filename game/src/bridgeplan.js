// What stands on and under a bridge: side rails with posts, truss members and piers, worked out once per tile from its
// baked road strips. bridges.js draws it and bridgerails.js makes it solid, both from these numbers, so what you see
// is what you hit. Deck heights and cross slopes come from the strip; foundations use raw terrain (river beds too).
// Rails stop at the ends of the deck and wherever another road, junction or sidewalk joins at the same level.
// Pure data: no three.js.
import { PATH_KINDS } from './data.js';

export const DEPTH = 1.2;                          // the slab under the road
export const RAIL_TOP = 1.18, RAIL_WIDTH = .22;    // the posts; the two bars are .16 thick at BARS
export const BARS = [.55, 1.1];
export const PIER = [1.2, 1.6];                    // z and x size of a pier
const LEVEL = 1, INSIDE = .2, FINE = .5;           // same road level; how far into a road a rail may reach; cutting step (m)
const BESIDE = 1.5, UNDER = 4, SCRAP = 2.5;                     // a road that ends this close to the deck joins it; how deep a lane below still matters

export function station(r) {
  const cum = [0];
  for (let i = 1; i < r.n; i++) cum.push(cum[i - 1] + Math.hypot(r.x[i] - r.x[i - 1], r.z[i] - r.z[i - 1]));
  const length = cum.at(-1);
  const at = (s, offset = 0, lift = 0) => {
    s = Math.max(0, Math.min(length, s));
    let lo = 1, hi = r.n - 1;
    while (lo < hi) { const m = (lo + hi) >> 1; if (cum[m] < s) lo = m + 1; else hi = m; }
    const i = lo, t = (s - cum[i - 1]) / Math.max(1e-8, cum[i] - cum[i - 1]);
    const mix = a => a[i - 1] + (a[i] - a[i - 1]) * t;
    return [mix(r.x) + mix(r.lx) * offset, mix(r.y) + mix(r.c) * offset + lift, mix(r.z) + mix(r.lz) * offset];
  };
  return { length, at };
}
// prepRoad deliberately omits visual metadata. Restore it only on render strips, before
// roads.columns() is used; physics strips and world queries remain unchanged.
function tagRoads(td) {
  const paths = (td.sourcePaths || []).filter(p => PATH_KINDS[p.kind] && p.pts.length > 1);
  td.renderRoads.forEach((r, i) => { r.bridge = paths[i] ? paths[i].bridge || false : r.bridge || false; });
  return td.renderRoads.filter(r => r.bridge && r.n > 1);
}
function lowerRoadAt(td, p) {
  for (const r of td.roads || td.renderRoads) {
    const reach = r.hw + Math.max(...r.sw) + 3;
    for (let i = 1; i < r.n; i++) {
      const dx = r.x[i] - r.x[i - 1], dz = r.z[i] - r.z[i - 1], len2 = dx * dx + dz * dz;
      const t = Math.max(0, Math.min(1, ((p[0] - r.x[i - 1]) * dx + (p[2] - r.z[i - 1]) * dz) / (len2 || 1)));
      const y = r.y[i - 1] + (r.y[i] - r.y[i - 1]) * t;
      if (y < p[1] + .3 && Math.hypot(p[0] - r.x[i - 1] - dx * t, p[2] - r.z[i - 1] - dz * t) < reach) return true;
    }
  }
  return false;
}
// The road pieces and junction triangles that could cross this bridge's edges.
function crossings(td, r, reach) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (let i = 0; i < r.n; i++) { x0 = Math.min(x0, r.x[i]); x1 = Math.max(x1, r.x[i]); z0 = Math.min(z0, r.z[i]); z1 = Math.max(z1, r.z[i]); }
  x0 -= reach + BESIDE; x1 += reach + BESIDE; z0 -= reach + BESIDE; z1 += reach + BESIDE;
  const strips = [], tris = [], roads = td.roads || td.renderRoads;
  // the physics strips reach over the tile's edge; the one under this bridge is the bridge itself
  const m = r.n >> 1, mx = (r.x[m - 1] + r.x[m]) / 2, mz = (r.z[m - 1] + r.z[m]) / 2, my = (r.y[m - 1] + r.y[m]) / 2;
  for (const o of roads) {
    if (o === r) continue;
    const w = o.hw + Math.max(...(o.sw || [0])), own = [];
    let self = false;
    for (let i = 0; i < o.n - 1; i++) {
      const ax = o.x[i], az = o.z[i], bx = o.x[i + 1], bz = o.z[i + 1];
      if (Math.max(ax, bx) < x0 - w || Math.min(ax, bx) > x1 + w || Math.max(az, bz) < z0 - w || Math.min(az, bz) > z1 + w) continue;
      own.push([o, i]);
      if (o.bridge && o.hw === r.hw && !self) {
        const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1, t = ((mx - ax) * dx + (mz - az) * dz) / l2;
        self = t > -.05 && t < 1.05 && Math.abs((mx - ax) * dz - (mz - az) * dx) / Math.sqrt(l2) < .1 && Math.abs(o.y[i] + (o.y[i + 1] - o.y[i]) * t - my) < .3;
      }
    }
    if (!self) strips.push(...own);
  }
  for (const j of td.physicsJunctions || td.renderJunctions || []) for (let k = 0; k < j.ring.length; k++) {
    const A = j.ring[k], B = j.ring[(k + 1) % j.ring.length], c = j.c;
    if (Math.max(A[0], B[0], c[0]) < x0 || Math.min(A[0], B[0], c[0]) > x1 || Math.max(A[1], B[1], c[1]) < z0 || Math.min(A[1], B[1], c[1]) > z1) continue;
    tris.push([c, A, B]);
  }
  // looked up by 16 m cell: long bridges have hundreds of pieces beside them
  const cells = new Map(), put = (ax, bx, az, bz, item, kind) => {
    for (let gx = Math.floor(ax / 16); gx <= Math.floor(bx / 16); gx++) for (let gz = Math.floor(az / 16); gz <= Math.floor(bz / 16); gz++) {
      const k = gx * 65536 + gz; let l = cells.get(k); if (!l) cells.set(k, l = { strips: [], tris: [] }); l[kind].push(item);
    }
  };
  for (const s of strips) { const [o, i] = s, w = o.hw + Math.max(...(o.sw || [0])) + BESIDE;
    put(Math.min(o.x[i], o.x[i + 1]) - w, Math.max(o.x[i], o.x[i + 1]) + w, Math.min(o.z[i], o.z[i + 1]) - w, Math.max(o.z[i], o.z[i + 1]) + w, s, 'strips'); }
  for (const t of tris) put(Math.min(t[0][0], t[1][0], t[2][0]), Math.max(t[0][0], t[1][0], t[2][0]), Math.min(t[0][1], t[1][1], t[2][1]), Math.max(t[0][1], t[1][1], t[2][1]), t, 'tris');
  return cells;
}
// What other road is at rail foot p? JOINS: one at the deck's level (a rail there would stand across a lane or inside that road); BELOW: a
// lane close underneath, whose traffic the rail must not touch. (tx, tz): the way the rail runs.
const JOINS = 2, BELOW = 1;
function laneAt(cells, p, tx, tz) {
  const [x, y, z] = p, near = cells.get(Math.floor(x / 16) * 65536 + Math.floor(z / 16)); if (!near) return 0;
  const { strips, tris } = near;
  let found = 0;
  // close under another road a rail would stand inside that road, felt through it by whoever drives there
  const level = h => h > -LEVEL && h < RAIL_TOP + DEPTH ? JOINS : h <= -LEVEL && h > -UNDER ? BELOW : 0;
  for (const [o, i] of strips) {
    const ax = o.x[i], az = o.z[i], ex = o.x[i + 1] - ax, ez = o.z[i + 1] - az, l2 = ex * ex + ez * ez; if (l2 < 1e-4) continue;
    const l = Math.sqrt(l2), across = Math.abs(ex * tx + ez * tz) < l * .8, slop = .3 / l, more = across ? BESIDE / l : slop;
    let u = ((x - ax) * ex + (z - az) * ez) / l2; if (u < (i ? -slop : -more) || u > (i < o.n - 2 ? 1 + slop : 1 + more)) continue;
    u = Math.max(0, Math.min(1, u));
    const off = ((x - ax) * ez - (z - az) * ex) / l, walk = o.walk?.[off > 0 ? 0 : 1], w = o.hw + (walk ? walk.w[i] : 0);
    if (Math.abs(off) > w + BESIDE) continue;
    const kind = level(o.y[i] + (o.y[i + 1] - o.y[i]) * u + o.c[i] * off - y);
    if (kind === JOINS && Math.abs(off) <= w - INSIDE) return JOINS;
    if (kind === BELOW) found = BELOW;
  }
  for (const [c, A, B] of tris) {
    const ux = A[0] - c[0], uz = A[1] - c[1], vx = B[0] - c[0], vz = B[1] - c[1], px = x - c[0], pz = z - c[1], det = ux * vz - uz * vx;
    if (Math.abs(det) < 1e-9) continue;
    const a = (px * vz - pz * vx) / det, b = (ux * pz - uz * px) / det, edge = Math.hypot(B[0] - A[0], B[1] - A[1]) || 1;
    if (a < 0 || b < 0 || (1 - a - b) * Math.abs(det) / edge < INSIDE) continue;
    const kind = level(c[2] + (A[2] - c[2]) * a + (B[2] - c[2]) * b - y);
    if (kind === JOINS) return JOINS;
    if (kind === BELOW) found = BELOW;
  }
  return found;
}

function* planBridge(td, r) {
  const { length: L, at } = station(r), sides = [r.hw + r.sw[0], -(r.hw + r.sw[1])];
  const plan = { r, L, at, sides, rails: [], posts: [], piers: [], frame: [], overhead: [] };
  const near = crossings(td, r, Math.max(...r.sw) + r.hw + 1), n = Math.max(1, Math.ceil(L / 4));
  for (const edge of sides) {
    let run = null, low = false, first = 0, firstPost = 0;                                // [first, last] of the rail being laid
    const post = s => plan.posts.push(at(s, edge));
    const lay = (a, b) => {
      if (b - a < .05) return;
      const rail = { a: at(a, edge), b: at(b, edge), s0: a, s1: b, edge, low, end0: false, end1: false };
      low = false;
      if (!run) { rail.end0 = true; first = plan.rails.length; firstPost = plan.posts.length; post(a); }
      run = rail; plan.rails.push(rail); post(b);
    };
    // a scrap of rail left between two openings goes too
    const close = cut => {
      if (!run) return;
      const from = plan.rails[first].s0, len = run.s1 - from;
      if (len < SCRAP && (cut || from > 0)) { plan.rails.length = first; plan.posts.length = firstPost; } else run.end1 = true;
      run = null;
    };
    for (let i = 0; i < n; i++) {
      const a = L * i / n, b = L * (i + 1) / n, k = Math.max(1, Math.ceil((b - a) / FINE));
      const A = at(a, edge), B = at(b, edge), l = Math.hypot(B[0] - A[0], B[2] - A[2]) || 1, tx = (B[0] - A[0]) / l, tz = (B[2] - A[2]) / l;
      let from = null; low = false;
      for (let q = 0; q < k; q++) {
        const lane = laneAt(near, at(a + (b - a) * (q + .5) / k, edge), tx, tz);
        if (lane !== JOINS) { from ??= a + (b - a) * q / k; low ||= lane === BELOW; continue; }
        if (from !== null) lay(from, a + (b - a) * q / k);
        from = null; close(true);
      }
      if (from !== null) lay(from, b);
    }
    close(false);
    yield 'bridges';
  }
  // Piers at span ends and approximately every 25 m. Skip any support over a lower
  // road's corridor; flanking supports carry that opening instead.
  const count = Math.max(1, Math.ceil(L / 25));
  for (let i = 0; i <= count; i++) {
    if (r.bridge === 'truss' && i !== 0 && i !== count) continue;
    const s = Math.min(L - .7, Math.max(.7, L * i / count));
    for (const edge of sides) {
      const top = at(s, edge * .72, -DEPTH), ground = td.terrainAt(top[0], top[2]);
      if (!Number.isFinite(ground) || ground >= top[1] || lowerRoadAt(td, top)) continue;
      plan.piers.push({ bottom: [top[0], ground - .4, top[2]], top, ground });
    }
    if (i % 8 === 7) yield 'bridges';
  }
  if (r.bridge === 'truss') planTruss(plan);
  return plan;
}
// frame: [a, b, width, depth, near level only]
function planTruss({ L, at, sides, frame, overhead }) {
  const panels = 8, trussSides = sides.map((s, i) => s + (i ? -.55 : .55));
  // Polygonal Parker top chord: ends slope upward toward the central crown.
  // The lowest overhead member remains >6 m above even the higher sidewalk edge.
  const crown = i => 7.4 + 3.1 * Math.sin(Math.PI * i / panels);
  for (const edge of trussSides) {
    for (let i = 0; i <= panels; i++) {
      const s = L * i / panels;
      frame.push([at(s, edge, .3), at(s, edge, crown(i)), .32, .36]);
      if (i === panels) continue;
      const t = L * (i + 1) / panels;
      frame.push([at(s, edge, .3), at(t, edge, .3), .38, .42]);
      frame.push([at(s, edge, crown(i)), at(t, edge, crown(i + 1)), .38, .42]);
      const inward = i < panels / 2;               // Pratt diagonals descend toward the centre of the span
      frame.push([at(inward ? s : t, edge, inward ? crown(i) : crown(i + 1)), at(inward ? t : s, edge, .3), .23, .26, true]);
    }
  }
  for (let i = 0; i <= panels; i++) {
    const s = L * i / panels, a = at(s, trussSides[0], crown(i)), b = at(s, trussSides[1], crown(i));
    frame.push([a, b, .3, .4]);                    // end members also form the portal lintels
    overhead.push({ a, b, clearance: Math.min(a[1], b[1]) - .2 - Math.max(at(s, sides[0])[1], at(s, sides[1])[1]) });
    if (i === panels) continue;
    const t = L * (i + 1) / panels;
    frame.push([a, at(t, trussSides[1], crown(i + 1)), .14, .14, true], [b, at(t, trussSides[0], crown(i + 1)), .14, .14, true]);
  }
}

// Deck junctions: a rail along each open edge with a drop beyond it, so a joint between two bridges leaves no hole.
// Then rail ends that carry on in another rail, or in the next square of the map, stop counting as ends.
const DROP = 1.5;
function* joinRails(td, plans) {
  if (!plans.length) return;
  const inside = (x, z) => td.x0 === undefined || (x >= td.x0 && x < td.x0 + 2000 && z >= td.z0 && z < td.z0 + 2000);
  const extra = { rails: [], posts: [], piers: [], frame: [], overhead: [] };
  for (const j of td.physicsJunctions || []) if (j.bridge) for (let k = 0; k < j.ring.length; k++) {
    if (!k) yield 'bridges';
    const A = j.ring[k], B = j.ring[(k + 1) % j.ring.length], L = Math.hypot(B[0] - A[0], B[1] - A[1]);
    const x = (A[0] + B[0]) / 2, z = (A[1] + B[1]) / 2, y = (A[2] + B[2]) / 2;
    if (!A[3] || L < .05 || !inside(x, z)) continue;
    let nx = (B[1] - A[1]) / L, nz = -(B[0] - A[0]) / L;
    if (nx * (x - j.c[0]) + nz * (z - j.c[1]) < 0) { nx = -nx; nz = -nz; }
    if (![.6, 1.5].every(d => y - td.heightAt(x + nx * d, z + nz * d, y + 1) > DROP)) continue;
    const a = [A[0], A[2], A[1]], b = [B[0], B[2], B[1]], tx = (B[0] - A[0]) / L, tz = (B[1] - A[1]) / L;
    const beside = crossings(td, { n: 2, x: [A[0], B[0]], z: [A[1], B[1]], y: [A[2], B[2]], hw: -1 }, 1);
    const lanes = [.1, .5, .9].map(t => laneAt(beside, [A[0] + (B[0] - A[0]) * t, y, A[1] + (B[1] - A[1]) * t], tx, tz));
    const inLane = o => { for (let i = 0; i < o.n; i++) if (Math.abs(o.x[i] - x) < L / 2 + 1.5 && Math.abs(o.z[i] - z) < L / 2 + 1.5 && Math.abs(o.y[i] - y) < RAIL_TOP
      && Math.abs((o.x[i] - A[0]) * tz - (o.z[i] - A[1]) * tx) < 1.5) return true; return false; };
    if (lanes.includes(JOINS) || (td.roads || []).some(inLane)) continue;
    extra.rails.push({ a, b, s0: 0, s1: L, edge: 0, low: lanes.includes(BELOW), end0: true, end1: true }); extra.posts.push(a, b);
  }
  if (extra.rails.length) plans.extra = extra;
  const rails = [...plans, extra].flatMap(p => p.rails), ends = rails.flatMap(r => [r.a, r.b].map(p => [p, r]));
  const goesOn = (p, r) => (td.x0 !== undefined && Math.min(Math.abs(p[0] - td.x0), Math.abs(p[0] - td.x0 - 2000), Math.abs(p[2] - td.z0), Math.abs(p[2] - td.z0 - 2000)) < .1)
    || ends.some(([q, o]) => o !== r && Math.abs(q[0] - p[0]) < .3 && Math.abs(q[2] - p[2]) < .3 && Math.abs(q[1] - p[1]) < .5);
  for (const r of rails) { if (r.end0) r.end0 = !goesOn(r.a, r); if (r.end1) r.end1 = !goesOn(r.b, r); }
}

// One plan per tile, made by the first caller (the drawing while a tile is built, else its first collision).
export function* planBridgeSteps(td) {
  if (td.bridgePlan !== undefined) return td.bridgePlan;
  const plans = [];
  for (const r of tagRoads(td)) { plans.push(yield* planBridge(td, r)); yield 'bridges'; }
  yield* joinRails(td, plans);
  return td.bridgePlan ??= plans.length ? plans : null;
}
export function bridgePlan(td) {
  if (td.bridgePlan !== undefined) return td.bridgePlan;
  const steps = planBridgeSteps(td); let r;
  while (!(r = steps.next()).done);
  return r.value;
}
