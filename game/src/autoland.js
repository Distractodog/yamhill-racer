// Automatic landing for the fixed-wing aircraft (jet.js; not the helicopter or the spaceship).
//   findRunway: the best straight, level, paved road near the aircraft (known road geometry of loaded / visited tiles),
//               long enough for its type, preferring one it can reach without much turning.
//   checkRunway: on loaded ground, the strip is asphalt, level and dry, and the final approach is clear of terrain,
//               trees and buildings for the aircraft's wings (unloaded parts: 'unknown' until they stream in).
//   Autoland:   flies the aircraft through the normal flight model by writing input.jet (thr / pitch / roll / yaw /
//               brake), never by moving it: to the final-approach fix, down a 3° glide path at ~1.3 × stall speed
//               (gear comes down by itself below 60 m), flare, touch down, brake to a stop on the road, let go.
//               Badly off on final → go around once; terrain ahead → climb.
import { realism } from './realism.js';

const GS = Math.tan(3 * Math.PI / 180);
const SEARCH_R = 8000;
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
    dFinal: clamp(vApp * 30, 3000, 3600),           // final-approach fix: 157 m+ up the glide path
    aim: clamp(vApp * 2.5, 60, 300),                    // touchdown aim point past the threshold
    stop: vApp * 3 + vApp * vApp / (1.6 * t.brakes) + 100,   // past the aim point: float, braking, margin
    wing: A.wing ?? 4, span: A.half?.x ?? 5, treeR: A.treeR ?? 1.3,
    bankMax: light ? 0.6 : 0.5,
  };
}

// ---------------------------------------------------------------- runway finder
const usable = p => p.kind === 'asphalt' && !p.bridge && p.w >= 5 && !/_link|driveway|parking/.test(p.cls || '') && p.pts?.length > 1;

// The whole map's road graph (assets/navigation.json: nodes [x, z, y], edges [a, b, width]; asphalt and gravel) as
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
function straights(C, min) {
  const n = C.length, s = [0], out = [];
  for (let i = 1; i < n; i++) s[i] = s[i - 1] + Math.hypot(C[i][0] - C[i - 1][0], C[i][1] - C[i - 1][1]);
  if (s[n - 1] < min) return out;
  const ok = (i, j) => {
    const [ax, az, ay] = C[i], [bx, bz, by] = C[j], L = Math.hypot(bx - ax, bz - az);
    if (L < 1) return false;
    const ux = (bx - ax) / L, uz = (bz - az) / L, grade = (by - ay) / L;
    if (Math.abs(grade) > 0.035) return false;
    for (let k = i + 1; k < j; k++) {
      const dx = C[k][0] - ax, dz = C[k][1] - az, a = dx * ux + dz * uz;
      if (Math.abs(dx * uz - dz * ux) > 2 || a < 0 || a > L) return false;
      if (Number.isFinite(C[k][2]) && Math.abs(C[k][2] - ay - grade * a) > 1.2) return false;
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
  const R = Math.max(150, v * v / (12 * Math.tan(spec.bankMax)));
  const toF = Math.atan2(fx - x, fz - z);
  return d + R * Math.abs(wrap(toF - yaw)) + R * Math.abs(wrap(rw.yaw - toF)) + spec.dFinal;
}

// every long-enough straight both ways around (x, z) (the expensive part: kept by Autoland for its replans)
export function runwayStrips(world, v, { x = v.pos.x, z = v.pos.z, nav = null } = {}) {
  const spec = landingSpec(v), out = [];
  for (const C of chains(knownPaths(world, x, z, SEARCH_R, nav))) {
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

// those within SEARCH_R of the aircraft, cheapest approach first (not yet checked)
export function runwayCandidates(world, v, opts = {}) {
  const { exclude = [] } = opts, strips = opts.strips || runwayStrips(world, v, opts);
  const spec = landingSpec(v), x = v.pos.x, z = v.pos.z, yaw = Math.atan2(v.vel.x, v.vel.z);
  const sp = Math.max(spec.vApp, Math.hypot(v.vel.x, v.vel.z)), list = [];
  for (const rw of strips) {
    // distance to the nearest point of the strip
    const px = x - rw.tx, pz = z - rw.tz, a = clamp(px * rw.ux + pz * rw.uz, 0, rw.len);
    const dist = Math.hypot(px - rw.ux * a, pz - rw.uz * a);
    if (dist > SEARCH_R) continue;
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
  // the strip: paved, dry, no jump ramps, as level as the road data said, and no crest sharp enough to throw the
  // aircraft back into the air while it is still fast (ground curving away faster than g / v²)
  let paved = 0, n = 0, h1 = NaN, h2 = NaN, k = 0;
  const crest = -0.6 * 12 / (spec.vApp * spec.vApp) * 400;     // second difference over 20 m steps
  for (let a = Math.max(-spec.aim, from - 100); a <= sEnd; a += 10, k++) {
    const x = ax + ux * a, z = az + uz * a;
    if (!world.loadedAt(x, z)) { if (a <= spec.stop) unknown = true; h1 = h2 = NaN; continue; }   // past the stop: checked later
    const h = world.heightAt(x, z);
    n++; if (world.surfaceAt(x, z, h) === 3) paved++;
    if (world.waterLevelAt(x, z) >= h - 0.3) return { state: 'blocked', why: 'water' };
    if (world.rampAt?.(x, z) > 0.05) return { state: 'blocked', why: 'ramp' };
    if (Math.abs(h - yAt(a)) > 2) return { state: 'blocked', why: 'uneven' };
    if (a < spec.stop * 0.6 && (k & 1) === 0) { if (h - 2 * h1 + h2 < crest) return { state: 'blocked', why: 'bumpy' }; h2 = h1; h1 = h; }
  }
  if (n && paved < 0.9 * n) return { state: 'blocked', why: 'unpaved' };
  // the approach and the turn onto it stay over the map (its edges and gaps turn aircraft back)
  if (world.mapContains) {
    const fx = ax - ux * (spec.dFinal + 200), fz = az - uz * (spec.dFinal + 200);
    if (!world.mapContains(fx, fz, 1500) || !world.mapContains(ax, az, 600)) return { state: 'blocked', why: 'map edge' };
  }
  // terrain under the final approach and either side of it: 60 m below the glide path, less over the last 1,000 m
  const side = spec.span + 30;
  for (let a = s0; a < -spec.aim; a += 20) {
    const room = Math.max(3, 60 * Math.min(1, (-a - spec.aim) / 1000));
    for (const l of room > 20 ? [0, side, -side] : [0]) {
      const x = ax + ux * a + lx * l, z = az + uz * a + lz * l;
      if (!world.loadedAt(x, z)) { unknown = true; continue; }
      if (world.heightAt(x, z) > pathAt(a) - room) return { state: 'blocked', why: 'terrain' };
    }
  }
  // trees: crowns near the flight path while it is low, trunks along the ground roll
  _seen.clear();
  let tree = false;
  const air = spec.aim + 500;            // past here it is on its wheels
  for (let a = sA; a <= sEnd && !tree; a += 15) {
    const x = ax + ux * a, z = az + uz * a;
    if (!world.loadedAt(x, z)) continue;
    world.treesNear(x, z, spec.wing + 14, (tx, tz, tr, h = 15, broad, id) => {
      if (tree || _seen.has(id ?? `${tx},${tz}`)) return;
      _seen.add(id ?? `${tx},${tz}`);
      const dx = tx - ax, dz = tz - az, along = dx * ux + dz * uz, lat = Math.abs(dx * lx + dz * lz);
      if (along < sA || along > sEnd) return;
      const base = world.terrainAt ? world.terrainAt(tx, tz) : world.heightAt(tx, tz);
      if (along < air) {
        const crown = broad ? 0.3 * h : 0.15 * h + tr;
        if (pathAt(along) - (base + h) < 8 && lat < crown + spec.wing + 3) tree = true;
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
  return { state: unknown ? 'unknown' : 'ok' };
}

// ---------------------------------------------------------------- the autopilot
// One per game. start(v) picks a runway (or says why not); step(dt, v, input) before each physics step writes the
// controls; cancelled(input) is true when the player touched the controls. phase: route | final | flare | rollout |
// goaround; distance: metres to the touchdown point; msg / result: how it ended ('landed', 'none', 'failed', 'off').
export class Autoland {
  constructor(world, nav = null) { this.world = world; this.nav = nav; this.active = false; this.v = null; this.rw = null; this.phase = ''; this.msg = ''; }

  start(v) {
    if (!isPlane(v)) return this.say(v, 'Autoland is for planes');
    if (v.mode !== 'air') return this.say(v, 'Autoland works in the air');
    this.strips = runwayStrips(this.world, v, { nav: this.nav });
    const rw = findRunway(this.world, v, { strips: this.strips });
    if (!rw) return this.say(v, 'No runway nearby');
    this.v = v; this.rw = rw; this.spec = landingSpec(v); this.active = true; this.phase = 'route';
    this.tried = [rw]; this.goArounds = 0; this.turn = 0; this.vsI = 0; this.thrI = v.throttle; this.eI = 0;
    this.checkT = 0; this.t = 0; this.result = null; this.gaT = 0; this.hold = false; this.aheadT = 0; this.side = 0; this.touched = false; this.last = null;
    this.say(v, 'Autoland on');
    return true;
  }

  stop(msg, result = 'off') {
    if (!this.active) return;
    this.active = false; this.result = result;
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
    // moved by something else (R / F / H, a respawn): not the flight it was flying
    const jump = this.last && Math.hypot(v.pos.x - this.last.x, v.pos.z - this.last.z);
    if (jump > Math.max(30, v.vel.length() * dt * 4)) { this.stop('Autoland off'); return; }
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
    let yawD, yT, vT = S.vApp, bankMax = S.bankMax, glide = false, ff = 0;
    const vsLo = -Math.min(20, sp * (S.light ? 0.25 : 0.17)), vsHi = Math.min(15, sp * 0.17);
    const toAim = -s, hdgErr = wrap(course - rw.yaw);
    // the route turns onto the final approach round a circle tangent to the extended centreline at the fix, on the
    // side the aircraft is on; radius: the turn at route speed with a little bank in hand
    const vR = S.vApp * 1.2, R = vR * vR / (v.t.gravity * Math.tan(bankMax * 0.75)), fixD = S.dFinal + 200;
    const wx = rw.ax - rw.ux * fixD, wz = rw.az - rw.uz * fixD;

    if (this.phase === 'goaround') {
      yawD = rw.yaw; yT = hRw + 300; vT = S.vApp * 1.3;
      this.gaT += dt;
      if (this.gaT > 25 && v.pos.y > hRw + 220) { this.phase = 'route'; this.side = 0; }
    } else if (this.phase === 'route' || this.phase === 'final') {
      // lost the line far out: round again
      if (this.phase === 'final' && toAim > 1500 && (Math.abs(e) > 0.3 * toAim + 200 || Math.abs(hdgErr) > 1.2)) { this.phase = 'route'; this.side = 0; }
      const way = this.phase === 'final' ? toAim : fixD + Math.hypot(wx - v.pos.x, wz - v.pos.z);
      const high = v.pos.y - hRw - Math.max(way * GS, 30);
      if (this.phase === 'route') {
        if (!this.side) this.side = e >= 0 ? 1 : -1;
        const sg = this.side, cx = wx + rw.uz * R * sg, cz = wz - rw.ux * R * sg;
        const r = Math.hypot(v.pos.x - cx, v.pos.z - cz), th = Math.atan2(v.pos.x - cx, v.pos.z - cz);
        yawD = th + sg * (Math.PI / 2 + Math.atan(1.5 * (r - R) / R));
        ff = sg * sp / R;                                         // the circle's own turn rate
        vT = vR;
        // far too high to get down by the runway: keep circling down (air brakes as needed)
        if (high > 150 + 0.03 * way) this.hold = true; else if (high < 60) this.hold = false;
        // already behind the fix, near the line, pointing up it: straight in; or round the circle onto the line
        const straightIn = s < -fixD && Math.abs(e) < 0.25 * (-s - S.dFinal) + 100 && Math.abs(hdgErr) < 0.8;
        const atFix = Math.abs(hdgErr) < 0.3 && Math.abs(e) < 300 && Math.hypot(v.pos.x - wx, v.pos.z - wz) < 0.5 * R + 300;
        if (!this.hold && (straightIn || atFix)) this.phase = 'final';
      }
      if (this.phase === 'final') {
        const intercept = (Math.abs(e) > 300 ? 1.05 : 0.9) * 2 / Math.PI;
        this.eI = clamp(this.eI + (Math.abs(e) < 40 ? e * dt : 0), -400, 400);
        yawD = rw.yaw - intercept * Math.atan((e + 0.04 * this.eI) / Math.max(60, Math.min(R * 0.5, toAim * 0.15)));
        if (Math.abs(e) < 150 && Math.abs(hdgErr) < 0.35) glide = true;
        vT = S.vApp * (1 + 0.2 * clamp((toAim - 0.7 * S.dFinal) / 2000, 0, 1));
      }
      // height: down the glide path from the aim point (60 m over the fix's height until established on it)
      yT = hRw + Math.max(way * GS, glide ? 0 : 30);
      if (!glide) yT = Math.max(yT, hRw + Math.min(way, fixD) * GS + 60);
      // badly off on final, or the runway still not known to be clear: go around (once), then give up
      if (this.phase === 'final' && toAim < 900 && (Math.abs(e) > 60 + toAim * 0.05 || v.pos.y - (hRw + toAim * GS) > 70 + toAim * 0.04 ||
          Math.abs(hdgErr) > 0.4 || rw.check.state !== 'ok' && toAim < 300)) { this.goAround(v); return this.step(dt, v, input); }
      if (this.phase === 'final' && glide && wheels < this.flareH() && toAim < S.aim + 600) this.phase = 'flare';
      if (this.phase === 'final' && toAim < 0 && wheels > 30) { this.goAround(v); return this.step(dt, v, input); }
      // never into the ground short of the runway
      if (this.phase === 'final' && toAim > S.aim + 700 && agl < 20) { this.goAround(v); return this.step(dt, v, input); }
    }
    if (this.phase === 'flare') {
      yawD = rw.yaw - (2 / Math.PI) * Math.atan(e / 40);
      bankMax = 0.12; vT = S.vStall * 1.05;
    }

    // ---- vertical: wanted climb rate → g's → stick
    let vsD;
    if (this.phase === 'flare') {
      // a bounce off the road (bumps at speed) is put straight back down, gently
      vsD = this.touched ? -2 : -Math.max(S.light ? 1 : 1.5, sp * GS * clamp(wheels / this.flareH(), 0, 1));
    } else if (glide) {
      vsD = clamp(-sp * GS + 0.25 * (yT - v.pos.y), -sp * 0.1, sp * 0.05);
    } else {
      vsD = clamp(0.12 * (yT - v.pos.y), vsLo, vsHi);
    }
    // terrain ahead, except over the checked final approach: 150 m clear before final, on final 60 m until the fix
    if (this.phase !== 'flare') {
      const final = this.phase === 'final', reach = final ? toAim - S.dFinal + 300 : sp * 25;
      if (reach > 0) {
        const floor = this.groundAhead(v, sp, reach) + (final ? 60 : 150);
        if (v.pos.y < floor + 40) vsD = Math.max(vsD, clamp(0.2 * (floor - v.pos.y) + 4, 0, vsHi));
      }
      if (!final && agl < 150) vsD = Math.max(vsD, 3);
    }
    if (this.phase === 'goaround') vsD = clamp(0.1 * (yT - v.pos.y), 0, vsHi);
    const t = v.t, g = t.gravity, path = Math.atan2(v.vel.y, Math.hypot(v.vel.x, v.vel.z));
    const bank = v.bank ?? 0;
    const base = clamp(Math.cos(path) / Math.max(0.5, Math.abs(Math.cos(bank))), 0, 2) * Math.sign(Math.cos(bank) || 1);
    const err = vsD - v.vel.y;
    this.vsI = clamp(this.vsI + err * dt * 0.012, -0.3, 0.3);
    const dn = clamp((realism.on ? 0.5 : 0.6) * err / g + this.vsI, -0.6, Math.min(1.2, t.maxG - base - 0.2));
    J.pitch = clamp(dn >= 0 ? dn / Math.max(0.5, t.maxG - base) : dn / Math.max(0.5, base - t.minG), -1, 1);

    // ---- lateral: heading error → bank → roll stick
    let hErr = wrap(yawD - course);
    // a U-turn: the way round the circle goes, else keep turning the way it started (no flip-flop)
    if (Math.abs(hErr) > 2.6) hErr = (Math.sign(ff) || this.turn || Math.sign(hErr)) * Math.abs(hErr);
    this.turn = Math.abs(hErr) > 2 ? Math.sign(hErr) : 0;
    const wantRate = clamp(ff + hErr * 0.35, -0.5, 0.5);
    const bankD = clamp(-Math.atan(wantRate * sp / g), -bankMax, bankMax);
    const auth = clamp(sp / v.air.authV, 0.15, 1);
    J.roll = clamp(2.2 * (bankD - bank) / (t.rollRate * auth), -1, 1);
    if (J.roll === 0) J.roll = 1e-4;
    J.yaw = 0;

    // ---- speed: throttle lever toward a trimmed setting; air brakes when well fast
    const vErr = vT - sp;
    if (this.phase === 'flare') { J.thr = -1; J.brake = this.touched || vErr < -15; this.thrI = v.throttle; return; }
    this.thrI = clamp(this.thrI + vErr * dt * 0.01, 0, 1);
    const want = clamp(this.thrI + vErr * 0.05, 0, 1);
    J.thr = clamp((want - v.throttle) * 4, -1, 1);
    J.brake = vErr < -12 && v.throttle < 0.05 || vErr < -40;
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

  goAround(v) {
    if (this.goArounds >= 1) { this.stop('Autoland failed', 'failed'); return; }
    this.goArounds++; this.phase = 'goaround'; this.gaT = 0; this.eI = 0; this.hold = false;
    this.say(v, 'Going around');
  }

  // the runway turned out blocked: the next best one, or give up
  replan(v) {
    const find = () => this.tried.length < 10 && findRunway(this.world, v, { exclude: this.tried, strips: this.strips });
    let rw = find();
    // none left of those found where it started: look again around here (it may have flown a long way)
    if (!rw && this.tried.length < 10) { this.strips = runwayStrips(this.world, v, { nav: this.nav }); rw = find(); }
    if (!rw) { this.stop('No runway nearby', 'none'); return false; }
    this.tried.push(rw); this.rw = rw; this.phase = 'route'; this.eI = 0; this.side = 0;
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
