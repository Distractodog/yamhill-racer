// 3D meshes for the road / trail strips and junction pieces of one tile (data.js `renderRoads` / `renderJunctions`).
// Heights are baked by the build (tools/roadnet.py), which also carved the ground just below every road.
import * as THREE from '../vendor/three/three.module.js';
import { trackRadius, TRACK } from './campustrack.js';
import { campusDrive, campusRoute } from './campusdrive.js';
import { roadHalfWidth } from './ramps.js';
import { laneWedges, rampStripMarks, goreMarks, roadPoint } from './rampmarks.js';
import { KERB, SIDEWALK, sidewalkSides } from './sidewalks.js';
import { REAL } from './look/look.js';
import { laneAttribute, Lanes } from './look/roadkinds.js';
export { KERB, SIDEWALK, sidewalkSides };

const TOP = { asphalt: 0x50535c, gravel: 0xb9a888, trail: 0xc98d55 };
const SIDE = { asphalt: 0x44474f, gravel: 0xa39472, trail: 0xb27a47 };
const LINE = 0xf2f2ea, DASH = 0xf3c63c;
// Developed school drives use town asphalt, without yellow centre markings. Woodland trails stay dirt.
// The campus approach (campusRoute) also gets one solid white centre line, and no edge lines. Rock Creek Road keeps its own.
export function campusRoad(x, z, kind) {
  const developed = x >= -900 && x <= -350 && z >= 130 && z <= 650;
  const courtyard = x >= -660 && x <= -470 && z >= 200 && z <= 460;
  return (developed && (kind !== 'trail' || courtyard)) || (kind === 'gravel' && campusDrive(x, z));
}
// Road drawing by OSM class (tile.json `cls`, tools/build_tiles.py). A tile without `cls` (older builds) draws
// exactly as before. With `cls`:
//  - yellow centre dashes only on two-way main roads (tertiary / unclassified), two lines on secondary and up; white
//    lane lines where the data counts four lanes, or two on a one-way road
//  - white edge lines only on main roads out of town (no sidewalk tag) and on asphalt campus drives
//  - residential streets, alleys, driveways plain; flat paving (short driveways, parking aisles) drawn as concrete
//  - `sidewalk` tag: a low kerb (KERB) and a concrete sidewalk (SIDEWALK wide) beside the road, where sidewalks.js lets
//    it run (drivable: data.js), and flat pieces round the junction corners between two of them
//  - `stop`: a stop line + zebra crossing where a town street meets a bigger road
//  - signs file: stop lines of country roads, crossings and turn arrows marked in the map data (roadPaint)
// Each batch has a cheap far version (no markings, half the samples) used beyond FAR_AT m.
const PAVE = 0x8f9196, WALK = 0xb9bab5, KERBC = 0xcfd0cb, SLAB = 0x9a9b95;      // SLAB: a sidewalk's outer side
export const FAR_AT = 350;
// loose edges: gravel and dirt fade to bare soil over the outer SOFT m, unevenly
const SOIL = { gravel: 0x958a63, trail: 0x9a7c4b }, SOFT = 1.3;
const BIG = /^(motorway|trunk|primary|secondary)$/;
const MAIN = new Set(['motorway', 'trunk', 'primary', 'secondary', 'tertiary', 'unclassified']);
export const ROAD_COLOURS = { TOP, PAVE, WALK };
const RGB = {};
for (const hex of [...Object.values(TOP), ...Object.values(SIDE), LINE, DASH, PAVE, WALK, KERBC, SLAB, ...Object.values(SOIL)]) { const c = new THREE.Color(hex); RGB[hex] = [c.r, c.g, c.b]; }

// the detailed look: which paint colour is what (look/roadkinds.js)
const KINDS = REAL ? [[TOP.asphalt, 0], [LINE, 1], [DASH, 1], [WALK, 2], [KERBC, 2], [SLAB, 2], [PAVE, 3], [TOP.gravel, 4], [SOIL.gravel, 4], [SIDE.gravel, 4], [TOP.trail, 5], [SOIL.trail, 5], [SIDE.trail, 5], [SIDE.asphalt, 6]].map(([hex, kind]) => [RGB[hex], kind]) : null;

// Splits a tile's strips into batches of roughly `samples` strip samples each (so no batch takes too long to build),
// grouped by area so each batch is compact (its far version can switch in by distance).
export function roadBatches(list, samples = 1500) {
  const out = []; let cur = [], n = 0;
  const cell = r => Math.floor(r.z[0] / 300) * 1e4 + Math.floor(r.x[0] / 300);
  const sorted = [...list].sort((a, b) => cell(a) - cell(b));
  const SLICE = 400;                             // long strips in ~600 m slices
  for (const r of sorted) {
    if (r.n > SLICE) {
      for (let a = 0; a < r.n - 1; a += SLICE) out.push([{ r, a, b: Math.min(r.n - 1, a + SLICE) }]);
      continue;
    }
    cur.push({ r, a: 0, b: r.n - 1 }); n += r.n;
    if (n >= samples) { out.push(cur); cur = []; n = 0; }
  }
  if (cur.length) out.push(cur);
  return out;
}

// Share the marking eligibility rule with the ramp painter, including link classes of MAIN roads.
export function edgeLines(r, school) {
  const base = r.osm?.split(':')[0].replace(/_link$/, '');
  return r.kind === 'asphalt' && !r.flat && ((MAIN.has(base) && !r.hasSidewalk) || school || r.osm === undefined);
}

// cross-section columns of a strip: [offset left of centre, height offset, colour key of the quad to the next column]
function columns(r, school, far, route = false) {
  const { hw, kind, osm } = r;
  const skirt = r.bridge ? -1.2 : -3, flare = r.bridge ? 0 : 1.2;
  if (osm === undefined) {                       // older tiles: exactly the old layout
    if (far) return [[hw + flare, skirt, 'side'], [hw, 0, 'top'], [-hw, 0, 'side'], [-(hw + flare), skirt, null]];
    const lineW = kind === 'asphalt' ? 0.35 : 0;
    const offs = kind === 'asphalt' ? [hw + flare, hw + (r.bridge ? 0 : 0.4), hw, hw - 0.5, hw - 0.5 - lineW, 0.12, -0.12,
      -(hw - 0.5 - lineW), -(hw - 0.5), -hw, -(hw + (r.bridge ? 0 : 0.4)), -(hw + flare)] : [hw + flare, hw + (r.bridge ? 0 : 0.4), hw, 0, -hw, -(hw + (r.bridge ? 0 : 0.4)), -(hw + flare)];
    const K = offs.length;
    return offs.map((o, k) => {
      let key = k <= 1 || k >= K - 3 ? 'side' : 'top';
      if (kind === 'asphalt' && (k === 3 || k === K - 5)) key = 'line';
      else if (kind === 'asphalt' && k === 5) key = 'dash';
      return [o, k === 0 || k === K - 1 ? skirt : k === 1 || k === K - 2 ? -0.3 : 0, k === K - 1 ? null : key];
    });
  }
  const [swL, swR] = r.walk ? r.walk.map(q => q && SIDEWALK) : r.sw, base = osm.split(':')[0];
  const paint = (kind === 'asphalt' || route) && !r.flat;
  const edges = !route && edgeLines(r, school);
  const centre = paint && !school && !route && MAIN.has(base) && !r.oneway;
  const top = r.flat ? 'pave' : 'top';
  const cols = [];
  const side = (sw, sgn) => {                    // outer part of one side, listed from the outside in
    const o = q => sgn * q;
    if (sw) return [[o(hw + sw + flare), skirt, 'slab'], [o(hw + sw + (r.bridge ? 0 : 0.3)), KERB - 0.3, 'slab'], [o(hw + sw), KERB, 'walk'],
      [o(hw + 0.15), KERB, 'kerb'], [o(hw), KERB, 'kerb'], [o(hw), 0, top]].map((c, k) => (c[4] = k < 5 && r.walk ? sgn : 0, c));
    return [[o(hw + flare), skirt, 'side'], [o(hw + (r.bridge ? 0 : 0.4)), -0.3, 'side'], [o(hw), 0, top]];
  };
  cols.push(...side(swL, 1));
  if (far) cols[cols.length - 1][2] = top;
  else if (edges) { cols.push([hw - 0.5, 0, 'line'], [hw - 0.85, 0, top]); }
  // between the edges: yellow in the middle (two lines on big roads, one or both unbroken), white between lanes
  const inner = [];
  if (!far && route && paint) inner.push([0.175, 'line'], [-0.175, top]);       // as wide as the edge lines
  else if (!far && centre && BIG.test(base) && !r.widen) inner.push([0.3, 'yl'], [0.15, top], [-0.15, 'yr'], [-0.3, top]);
  else if (!far && centre) inner.push([0.12, 'dash'], [-0.12, top]);
  else if (!far && paint && !school && !r.widen && !(r.oneway && r.lanes > 1)) inner.push([0, top]);      // two halves, for the patches
  if (!far && paint && !school && !route && !r.widen && MAIN.has(base)) {
    const width = hw - (edges ? 0.85 : 0.4), n = r.oneway ? r.lanes || 1 : r.lanes >= 4 ? 4 : 0;
    for (let k = 1; k < n; k++) { const o = width * (1 - 2 * k / n); if (Math.abs(o) > 0.5 || r.oneway) inner.push([o + 0.08, 'lane'], [o - 0.08, top]); }
  }
  cols.push(...inner.sort((a, b) => b[0] - a[0]).map(([o, key]) => [o, 0, key]));
  const soft = !far && !r.flat && !paint ? Math.min(SOFT, hw * 0.35) : 0;
  if (soft) { cols[cols.length - 1][2] = 'soil>'; cols.push([hw - soft, 0, top, soft], [-(hw - soft), 0, '>soil', soft]); }
  if (!far && edges) cols.push([-(hw - 0.85), 0, 'line'], [-(hw - 0.5), 0, top]);
  if (r.oneway && BIG.test(base)) for (const c of cols) if (c[2] === 'line' && c[0] > 0) c[2] = 'yellow';
  // right side, inside out: each column takes the colour of the quad beyond it (listed outside-in by side())
  const rs = side(swR, -1);
  for (let i = rs.length - 1; i >= 0; i--) {
    const [o, dy, , , walk] = rs[i], key = i > 0 ? rs[i - 1][2] : null;
    cols.push([o, dy, key, 0, walk]);
  }
  return cols;
}

function colourOf(key, style, i, solid) {
  const top = RGB[TOP[style]], dash = Math.floor(i / 2) % 2 === 0;
  switch (key) {
    case 'side': return RGB[SIDE[style]];
    case 'line': return RGB[LINE];
    case 'yellow': return RGB[DASH];
    case 'dash': return dash ? RGB[DASH] : top;
    // on straights one of the two lines is broken (you may pass from that side), changing over every 240 m
    case 'yl': return solid || dash || Math.floor(i / 160) % 2 ? RGB[DASH] : top;
    case 'yr': return solid || dash || Math.floor(i / 160) % 2 === 0 ? RGB[DASH] : top;
    case 'lane': return Math.floor(i / 2) % 4 === 0 ? RGB[LINE] : top;
    case 'pave': return RGB[PAVE];
    case 'walk': return RGB[WALK];
    case 'kerb': return RGB[KERBC];
    case 'slab': return RGB[SLAB];
    default: return top;
  }
}
const noise = n => { const v = Math.sin(n * 12.9898) * 43758.5453; return v - Math.floor(v); };
// Mended asphalt: a few metres of one half of the road darker or lighter, on about every third 60 m. The factor for
// the quad from sample i whose middle lies `o` left of the centre line.
function patch(r, i, o) {
  const n = Math.floor(i / 40), seed = r.x[0] * 0.37 + r.z[0] * 0.71 + n * 7.13, q = noise(seed); if (q > 0.36) return 1;
  const from = Math.floor(noise(seed + 1) * 32), long = 3 + Math.floor(noise(seed + 2) * 6), at = i - n * 40;
  if (at < from || at >= from + long || (noise(seed + 3) < 0.5) !== (o > 0)) return 1;
  return q < 0.24 ? 0.8 : 1.2;
}
// where the middle line may not be crossed: near junctions, in towns and in bends tighter than about 300 m
function noPassing(r, i) {
  if (r.hasSidewalk || r.lanes >= 4 || i < 40 || i > r.n - 41) return true;
  const a = Math.max(0, i - 12), b = Math.min(r.n - 1, i + 12);
  return r.lx[a] * r.lx[b] + r.lz[a] * r.lz[b] < 0.993;
}

// Phones: samples of a strip that lie on a straight line (every column within FLAT m) become one long piece, cut only where
// a colour changes. The cuts sit exactly on that line, so no gap opens between neighbouring columns.
const FLAT = 0.012, FAR_FLAT = 0.06, RUN = 48;
const NONE = [];                                // no face here
function createRuns(P, C, flat) {
  let rows = [], cells = [];
  const point = (k, m) => { const a = rows[0][k], b = rows.at(-1)[k], t = m / (rows.length - 1); return t === 0 ? a : t === 1 ? b : [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t]; };
  const alike = (p, q) => p === q || (p.length === q.length && p[0] === q[0] && p[1] === q[1] && p[2] === q[2] && p[3] === q[3] && p[4] === q[4] && p[5] === q[5]);
  const straight = to => {
    const n = rows.length, a = rows[0];
    for (let m = 1; m < n; m++) for (let k = 0; k < to.length; k++) { const p = rows[m][k], t = m / n; for (let d = 0; d < 3; d++) if (Math.abs(a[k][d] + (to[k][d] - a[k][d]) * t - p[d]) > flat) return false; }
    return true;
  };
  function flush() {
    if (rows.length > 1) for (let k = 0; k < cells[0].length; k++) for (let m = 0; m < cells.length;) {
      const c = cells[m][k]; let e = m + 1; while (e < cells.length && alike(cells[e][k], c)) e++;
      if (c.length) {
        const p0 = point(k, m), p1 = point(k + 1, m), q1 = point(k + 1, e), q0 = point(k, e), u = c.slice(0, 3), v = c.slice(3);
        P.push(...p0, ...p1, ...q1, ...p0, ...q1, ...q0); C.push(...u, ...v, ...v, ...u, ...v, ...u);
      }
      m = e;
    }
    rows = []; cells = [];
  }
  return { flush, add(from, to, cell) {
    if (rows.length && (rows.at(-1) !== from || rows.length > RUN || !straight(to))) flush();
    if (!rows.length) rows.push(from);
    rows.push(to); cells.push(cell);
  } };
}
const same = (p, q) => p[0] === q[0] && p[1] === q[1] && p[2] === q[2];
// one batch → { pos, col } triangles (world coordinates)
function stripTriangles(D, batch, far) {
  const steps = stripTriangleSteps(D, batch, far); let r;
  while (!(r = steps.next()).done);
  return r.value;
}
// the same, yielding 'road-strips' every STRIP_SLICE samples, so a dense town block (one merged mesh, meshmerge.js)
// is built over several frames instead of in one ~10–50 ms step
const STRIP_SLICE = 300;
function* stripTriangleSteps(D, batch, far) {
  const P = [], C = [], lanes = REAL ? new Lanes() : null;
  const step = far ? D?.lite ? 4 : 2 : 1;
  let work = 0;
  for (const { r, a, b } of batch) {
    const { x, z, y, c, lx, lz } = r;
    const onRoute = (px, pz) => r.kind !== 'trail' && campusRoute(px, pz);
    const school0 = campusRoad(x[a], z[a], r.kind), route0 = onRoute(x[a], z[a]);
    const special = !!r.widen || !!r.osm?.split(':')[0].endsWith('_link');
    // Keep columns() independent of ramp geometry (the bridge package also adjusts its skirts).
    const layout = (school, route) => columns(r, school, far, route).map(q =>
      special && (q[2] === 'line' || (q[2] === 'dash' && r.osm?.includes('_link'))) ? [q[0], q[1], 'top', 0, q[4]] : q);
    let cols = layout(school0, route0), K = cols.length, was = school0 + 2 * route0;
    const at = (i, k) => { let [o, dy, , uneven, walk] = cols[k];
      if (walk) {                                // the sidewalk's own width and height here (sidewalks.js)
        const q = r.walk[walk > 0 ? 0 : 1], out = Math.abs(o) - r.hw;
        o = walk * (r.hw + (out < SIDEWALK ? Math.min(out, q.w[i]) : out - SIDEWALK + q.w[i])); if (dy > -1) dy += q.h[i] - KERB;
      }
      if (uneven) o -= Math.sign(o) * uneven * (noise(r.x[i] * 1.7 + r.z[i] + Math.sign(o)) - 0.5);
      if (r.widen && Math.abs(o) >= r.hw) o += Math.sign(o) * (roadHalfWidth(r,i,Math.sign(o))-r.hw);
      if (r.widen && Math.abs(o)<r.hw) return roadPoint(r,r.s,r.s[i],o,.02);
      const px=x[i]+lx[i]*o, pz=z[i]+lz[i]*o;
      let py=y[i]+c[i]*o+dy;
      // The buried skirt must clear the barrel, even on the phone LOD.
      // Leave pavement, kerbs, bridges and the road grade itself untouched.
      if (dy===-3 && !r.bridge && D?.channel?.pipes.length) {
        for (const [cx,cz,u,v,m,deck] of D.channel.pipes)
          if (Math.abs((px-cx)*u+(pz-cz)*v)<m && Math.abs((pz-cz)*u-(px-cx)*v)<3.5)
            py=Math.max(py,Math.min(deck-.61,y[i]+c[i]*o-.32));
      }
      if (r.kind === 'trail' && D?.terrainAt) {
        // Skirts must reach the carved terrain even on steep switchbacks (some cuts exceed 6 m).
        if (dy < -1) py=Math.min(py,D.terrainAt(px,pz)-.15);
        else if (dy === 0) py=Math.max(py,D.terrainAt(px,pz)+.015);
        // The level athletics surface owns this area, including any old traced trail beneath it.
        if (trackRadius(px,pz) <= TRACK.RO+.6 && Number.isFinite(TRACK.level)) py=Math.min(py,TRACK.level-.03+Math.min(0,dy));
      }
      return [px,py,pz]; };
    const runs = D?.lite && !r.widen && r.kind !== 'trail' ? createRuns(P, C, far ? FAR_FLAT : FLAT) : null;
    const from0 = Math.floor(r.s?.[a] / 900) * 900 || 0, sides = (r.sw?.[0] || r.walk?.[0] ? 1 : 0) + (r.sw?.[1] || r.walk?.[1] ? 2 : 0), half = Math.round(r.hw * 100);
    // Use the same distance across draw batches and LODs. Leave internal
    // batch boundaries and roads that continue into the next tile alone.
    const start = r.junctionEnds & 1, end = r.junctionEnds & 2;
    const flags = i => {
      const distance = Math.min(8, start ? r.s[i] : 8, end ? r.s[r.n - 1] - r.s[i] : 8);
      return sides + 4 * Math.round(10 * (8 - distance));
    };
    let flags0 = r.junctionEnds ? flags(a) : sides;
    let row = null, rowAt = -1;                  // the last sample's points serve the next piece too
    for (let i = a; i < b; i += r.widen ? 1 : step) {
      if (++work % STRIP_SLICE === 0) yield 'road-strips';
      const j = Math.min(b, i + (r.widen ? 1 : step));
      const flags1 = r.junctionEnds ? flags(j) : sides;
      const school = campusRoad((x[i] + x[j]) / 2, (z[i] + z[j]) / 2, r.kind);
      const route = onRoute((x[i] + x[j]) / 2, (z[i] + z[j]) / 2), now = school + 2 * route;
      if (r.osm !== undefined && now !== was) { was = now; const next = layout(school, route); if (next.length !== K || next.some((q, k) => q[0] !== cols[k][0])) rowAt = -1; cols = next; K = cols.length; }
      const style = school || route ? 'asphalt' : r.kind;
      const from = rowAt === i ? row : cols.map((_, k) => at(i, k)), to = cols.map((_, k) => at(j, k)); row = to; rowAt = j;
      const dashOn = !school && !route && Math.floor(i / 2) % 2 === 0, solid = !far && r.kind === 'asphalt' && noPassing(r, i);
      const cell = runs && Array(K - 1).fill(NONE);
      for (let k = 0; k < K - 1; k++) {
        if (r.widen && cols[k][1] === 0 && cols[k+1][1] === 0 && (cols[k][2] !== 'dash' || !dashOn)) continue;
        const key = cols[k][2], tone = key === 'top' && !far && (route ? !r.flat : r.kind === 'asphalt' && !school) ? patch(r, i, (cols[k][0] + cols[k + 1][0]) / 2) : 1;
        let rgb = colourOf(key === 'dash' && !dashOn ? 'top' : key, style, i, solid), beyond = rgb;       // colours of its two long sides
        if (tone !== 1) rgb = beyond = rgb.map(v => v * tone);
        if (key === 'soil>') rgb = RGB[SOIL[style]] || rgb; else if (key === '>soil') beyond = RGB[SOIL[style]] || rgb;   // the campus drives keep clean edges
        const p0 = from[k], p1 = from[k + 1], q1 = to[k + 1], q0 = to[k];
        if (cols[k][4] && same(p0, p1) && same(q0, q1)) continue;          // no sidewalk here, or no step up to it
        if (lanes) {                             // where on the road these corners lie
          const up = r.kind === 'trail' && cols[k][1] === 0 && cols[k + 1][1] === 0;                    // (the trail's `up` below may turn a triangle round)
          lanes.quad(P.length / 3, Math.round(cols[k][0] * 100), Math.round(cols[k + 1][0] * 100), Math.round((r.s?.[i] - from0) * 20) || 0, Math.round((r.s?.[j] - from0) * 20) || 0, half, flags0, flags1,
            up && (p1[2] - p0[2]) * (q1[0] - p0[0]) - (p1[0] - p0[0]) * (q1[2] - p0[2]) < 0, up && (q1[2] - p0[2]) * (q0[0] - p0[0]) - (q1[0] - p0[0]) * (q0[2] - p0[2]) < 0);
        }
        if (runs) cell[k] = [...rgb, ...beyond];
        else if (r.kind === 'trail' && cols[k][1] === 0 && cols[k + 1][1] === 0) {
          // A 12 m ribbon can fold on a tighter traced bend. Keep its top faces visible
          // from above until the centreline is smoothed in the next map build.
          const up = (a,b,c,u,v,w) => {
            const ny=(b[2]-a[2])*(c[0]-a[0])-(b[0]-a[0])*(c[2]-a[2]);
            if(ny<0) { P.push(...a,...c,...b); C.push(...u,...w,...v); } else { P.push(...a,...b,...c); C.push(...u,...v,...w); }
          };
          up(p0,p1,q1,rgb,beyond,beyond); up(p0,q1,q0,rgb,beyond,rgb);
        } else {
          P.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2], q1[0], q1[1], q1[2], p0[0], p0[1], p0[2], q1[0], q1[1], q1[2], q0[0], q0[1], q0[2]);
          const [r0, g0, b0] = rgb, [r1, g1, b1] = beyond; C.push(r0, g0, b0, r1, g1, b1, r1, g1, b1, r0, g0, b0, r1, g1, b1, r0, g0, b0);
        }
      }
      flags0 = flags1;
      runs?.add(from, to, cell);
    }
    runs?.flush();
    if (r.widen) laneWedges(r, a, b, far, P, C, RGB[TOP[r.kind]], RGB[SIDE[r.kind]]);
    if (!far && special && r.kind === 'asphalt' && !r.flat) rampStripMarks(D, r, a, b, P, C, RGB[LINE], (x,z) => {
      return edgeLines(r, campusRoad(x,z,r.kind));
    });
    if (!far && (r.stop || r.line || r.cross || r.arrows)) roadPaint(r, a, b, P, C);
    yield 'road-strips';
  }
  return { P, C, lanes };
}

// Stop lines, crossings and turn arrows, painted 2 cm above the road. r.stop: ends of town streets (tile.json), with a
// crossing; r.line, r.cross, r.arrows: from the signs file (signs.js tagPaint). Driveways and alleys get none.
function roadPaint(r, a, b, P, C) {
  const { x, z, y, c, lx, lz, hw, s: S } = r, white = RGB[LINE], lift = 0.02, L = S[r.n - 1];
  if (L < 14) return;
  let k = a;
  const v = (s, o) => {                          // the road's surface s metres along, o left of the centre
    s = Math.min(S[b], Math.max(S[a], s));
    while (k < b - 1 && S[k + 1] < s) k++;
    while (k > a && S[k] > s) k--;
    const t = (s - S[k]) / Math.max(1e-6, S[k + 1] - S[k]), m = A => A[k] + (A[k + 1] - A[k]) * t;
    return [m(x) + m(lx) * o, m(y) + m(c) * o + lift, m(z) + m(lz) * o];
  };
  const tri = (p, q, w) => {
    const up = (q[2] - p[2]) * (w[0] - p[0]) - (q[0] - p[0]) * (w[2] - p[2]);
    P.push(...p, ...(up < 0 ? w : q), ...(up < 0 ? q : w)); C.push(...white, ...white, ...white);
  };
  const quad = (s0, s1, o0, o1) => { const p = v(s0, o0), q = v(s1, o1); tri(p, v(s1, o0), q); tri(p, q, v(s0, o1)); };
  const here = s => s >= S[a] && s < S[b] + (b === r.n - 1 ? 1 : 0);        // in this slice of a long strip
  const edge = hw - 0.3, street = !r.osm?.startsWith('service');
  const zebra = s => { for (let o = -edge + 0.25; o < edge - 0.25; o += 1.0) quad(s - 1.5, s + 1.5, o, o + 0.5); };
  for (const end of [0, 1]) {
    const s = d => end ? L - d : d, half = end ? [-edge, -0.1] : [0.1, edge], bar = d => quad(s(d), s(d + 0.45), r.oneway ? -edge : half[0], r.oneway ? edge : half[1]);
    if (street && r.stop?.[end] && here(s(3))) { zebra(s(2.5)); bar(5); }
    else if (r.line?.[end] && here(s(2))) bar(1.6);
  }
  for (const s of r.cross || []) if (here(s)) zebra(s);
  for (const [end, lanes] of r.arrows || []) {
    const at = end ? L - 17 : 17, f = end ? 1 : -1; if (L < 45 || !here(at)) continue;
    // lanes from the driver's left to right over the half (or, one way, all) of the road that leads to this end
    const left = r.oneway ? edge : -0.3 * f, wide = (r.oneway ? 2 * edge : edge - 0.6) / lanes.length;
    lanes.forEach((turns, n) => {
      const mid = r.oneway ? left - wide * (n + 0.5) : f * -(0.3 + wide * (n + 0.5)), p = (u, w) => v(at + f * u, mid - f * w);   // u ahead, w to the right
      const shape = (...q) => { for (let i = 1; i < q.length - 1; i++) tri(p(...q[0]), p(...q[i]), p(...q[i + 1])); };
      const ways = turns.split(';'), straight = ways.includes('through') || !ways.some(t => /left|right/.test(t)) && ways[0] !== 'none' && ways[0] !== '';
      if (!straight && !/left|right/.test(turns)) return;
      shape([-2, -0.12], [-2, 0.12], [1, 0.12], [1, -0.12]);
      if (straight) shape([1, -0.45], [2.6, 0], [1, 0.45]);
      for (const [name, d] of [['left', -1], ['right', 1]]) if (ways.some(t => t.endsWith(name))) { shape([0.76, 0], [1, 0], [1, d * 0.5], [0.76, d * 0.5]); shape([0.3, d * 0.5], [1.46, d * 0.5], [0.88, d * 1.15]); }
    });
  }
}

// one batch of strips as one mesh in world coordinates (far = the cheap version: no markings, half the samples)
export function buildRoads(D, groundMat, batch, far = false) {
  return roadMesh(stripTriangles(D, batch, far), groundMat);
}
// buildRoads in slices (stripTriangleSteps)
export function* buildRoadsSteps(D, groundMat, batch, far = false) {
  const tris = yield* stripTriangleSteps(D, batch, far);
  yield 'road-mesh';
  return roadMesh(tris, groundMat);
}
// no normals: the road material (world.js groundMaterial) is flat shaded and gives the shadow lookup an up normal;
// any other material needs computeVertexNormals() on these meshes (builder/pieces.js)
function roadMesh({ P, C, lanes }, groundMat) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3));
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(C), 3));
  if (REAL) g.setAttribute('lane', new THREE.BufferAttribute(laneAttribute(C, lanes, KINDS), 4));
  const strips = new THREE.Mesh(g, groundMat);
  strips.receiveShadow = true;
  return strips;
}

const walkWidth = (r, side, i) => { const k = side > 0 ? 0 : 1; return r.walk ? r.walk[k]?.w[i] || 0 : r.sw[k]; };
// At a tile cut the two one-sided tangents need not agree. Their cross sections
// touch at the centre but fan apart on just one side. Fill only that sector,
// sharing the actual strip vertices (including paint); never extend a whole
// strip over the other one. Called once when both full neighbours are present.
export function roadJoin(a, b, material) {
  const P = [], C = [], vertical = a.tx !== b.tx;
  const edge = vertical ? b.x0 : b.z0, ends = new Map();
  for (const r of b.renderRoads) for (const i of [0, r.n - 1]) {
    if ((vertical ? r.x : r.z)[i] === edge) ends.set((vertical ? r.z : r.x)[i], [r, i]);
  }
  for (const r of a.renderRoads) for (const i of [0, r.n - 1]) {
    const x = r.x[i], z = r.z[i];
    if ((vertical ? x : z) !== edge) continue;
    const pair = ends.get(vertical ? z : x);
    if (!pair) continue;
    const [s, j] = pair;
    if (s.kind !== r.kind || Math.abs(s.y[j] - r.y[i]) > .05) continue;
    // Both strips may start (or both end) here. Match the same physical side.
    const flip = !!i === !!j ? -1 : 1;
    const turn = (r.lx[i] * s.lz[j] - r.lz[i] * s.lx[j]) * flip;
    if (!turn) continue;
    const side = Math.sign(turn) * (i ? 1 : -1);
    const school = campusRoad(x, z, r.kind), cols = columns(r, school, false);
    function point(t, k, o, dy) {
      const px = x + t.lx[k] * o, pz = z + t.lz[k] * o;
      let y = t.y[k] + t.c[k] * o + dy;
      if (t.kind === 'trail') y = Math.max(y, (t === r ? a : b).terrainAt(px, pz) + .015);
      return [px, y, pz];
    }
    for (let k = 0; k < cols.length - 1; k++) {
      const dy = cols[k][1];
      if (dy < 0 || dy !== cols[k+1][1]) continue;
      if (dy && !(walkWidth(s, side * flip, j) && walkWidth(r, side, i))) continue;
      const u = Math.max(0, side * cols[k][0]), v = Math.max(0, side * cols[k+1][0]);
      if (u === v) continue;
      const match = o => dy ? s.hw + (o-r.hw) * s.sw[side * flip > 0 ? 0 : 1] / r.sw[side > 0 ? 0 : 1] : o * s.hw / r.hw;
      const p = o => point(r, i, o * side, dy), q = o => point(s, j, match(o) * side * flip, dy);
      const lo = Math.min(u, v), hi = Math.max(u, v);
      const rgb = colourOf(cols[k][2], r.kind, i, true);
      const tri = (one, two, three) => {
        if (turn > 0) P.push(...one, ...three, ...two);
        else P.push(...one, ...two, ...three);
        C.push(...rgb, ...rgb, ...rgb);
      };
      tri(p(lo), p(hi), q(hi));
      if (lo) tri(p(lo), q(hi), q(lo));
    }
  }
  return P.length ? roadMesh({ P, C }, material) : null;
}

// near + far versions of a batch: the far one is shown once the camera is FAR_AT m beyond the batch's extent
export function roadLOD(D, groundMat, batch) {
  const steps = roadLODSteps(D, groundMat, batch); let r;
  while (!(r = steps.next()).done);
  return r.value;
}
// roadLOD, yielding after each level (far first: it is the cheap one, and the one seen first when arriving fast)
export function* roadLODSteps(D, groundMat, batch) {
  let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
  for (const { r, a, b } of batch) for (let i = a; i <= b; i++) {
    x0 = Math.min(x0, r.x[i]); x1 = Math.max(x1, r.x[i]); z0 = Math.min(z0, r.z[i]); z1 = Math.max(z1, r.z[i]);
  }
  const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, rad = Math.hypot(x1 - x0, z1 - z0) / 2;
  const lod = new THREE.LOD();
  lod.position.set(cx, 0, cz);
  for (const [far, dist] of [[true, FAR_AT + rad], [false, 0]]) {
    const m = yield* buildRoadsSteps(D, groundMat, batch, far); m.position.set(-cx, 0, -cz);   // geometry stays in world coords
    lod.addLevel(m, dist);                   // addLevel keeps the levels sorted by distance
    yield far ? 'roads-far' : 'roads-near';
  }
  return lod;
}

// Junction corners are stored in centimetres. Even when the strip centre
// agrees, rounding its two corners separately can expose a sliver of ground.
// Use the strip's two computed shoulders for the fan too. Only match actual
// openings with both shoulders within 5 cm. Keep the query rings untouched.
export function drawnJunctions(roads, junctions) {
  const ends = new Map();
  const key = (x,z) => Math.round(x * 100) + ':' + Math.round(z * 100);
  for (const r of roads) {
    if (r.widen || r.kind === 'trail') continue;
    for (const i of [0,r.n-1]) ends.set(key(r.x[i],r.z[i]), [r,i]);
  }
  return junctions.map(j => {
    if (j.gore) return j;
    const ring = j.ring.slice();
    for (let k = 0; k < ring.length; k++) {
      const a = ring[k], next = (k+1) % ring.length, b = ring[next];
      if (a[3]) continue;
      const end = ends.get(key((a[0]+b[0])/2, (a[1]+b[1])/2));
      if (!end) continue;
      const [r,i] = end;
      if (REAL && r.s) r.junctionEnds |= i === 0 ? 1 : 2;
      const corner = q => {
        const o = ((q[0]-r.x[i])*r.lx[i] + (q[1]-r.z[i])*r.lz[i]) > 0 ? r.hw : -r.hw;
        const x = r.x[i]+o*r.lx[i], z = r.z[i]+o*r.lz[i], y = r.y[i]+o*r.c[i];
        return Math.hypot(q[0]-x,q[1]-z,q[2]-y) < .05 ? [x,z,y,q[3]] : null;
      };
      const u = corner(a), v = corner(b);
      if (u && v) { ring[k] = u; ring[next] = v; }
    }
    return { ...j, ring };
  });
}

// Junction pieces: a fan from the centre over the ring (road ends joined by curved corners), plus a sloped skirt
// along the open (corner) edges so the piece meets the ground like the strips' sides do.
export function buildJunctions(list, groundMat, far) {
  if (far === undefined && list.some(j => j.gore)) {
    const group = new THREE.Group(), gores = list.filter(j => j.gore), ordinary = list.filter(j => !j.gore);
    if (ordinary.length) group.add(buildJunctions(ordinary, groundMat, false));
    const xs = gores.flatMap(j => j.ring.map(q => q[0])), zs = gores.flatMap(j => j.ring.map(q => q[1]));
    const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cz = (Math.min(...zs) + Math.max(...zs)) / 2;
    const rad = Math.hypot(Math.max(...xs) - Math.min(...xs), Math.max(...zs) - Math.min(...zs)) / 2;
    const lod = new THREE.LOD(); lod.position.set(cx, 0, cz);
    for (const [cheap, dist] of [[false, 0], [true, FAR_AT + rad]]) {
      const mesh = buildJunctions(gores, groundMat, cheap); mesh.position.set(-cx, 0, -cz); lod.addLevel(mesh, dist);
    }
    group.add(lod); return group;
  }
  const P = [], Cc = [];
  const tri = (a, b, d, col) => {
    // keep every face pointing up / outward-up
    const ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = d[0] - a[0], vy = d[1] - a[1], vz = d[2] - a[2];
    const ny = uz * vx - ux * vz;
    const pts = ny >= 0 ? [a, b, d] : [a, d, b];
    for (const q of pts) { P.push(q[0], q[1], q[2]); Cc.push(col[0], col[1], col[2]); }
  };
  for (const j of list) {
    const style = campusRoad(j.c[0], j.c[1], j.kind) ? 'asphalt' : j.kind;
    const top = RGB[TOP[style]], side = RGB[SIDE[style]], R = j.ring, n = R.length;
    const c = [j.c[0], j.c[2], j.c[1]];
    const v = q => [q[0], q[2], q[1]];
    for (let k = 0; k < n; k++) tri(c, v(R[k]), v(R[(k + 1) % n]), top);
    if (j.gore && !far) goreMarks(j, P, Cc, RGB[LINE]);
    const behind = new Set();                    // edges with a sidewalk along them: its outer side has the skirt
    for (const w of j.walks || []) {
      const walk = RGB[WALK], slab = RGB[SLAB], up = q => [q[0], q[2], q[1]];
      const out = (p, q, by, dy) => { const dx = q[0] - p[0], dz = q[2] - p[2], L = Math.hypot(dx, dz) || 1; return [q[0] + dx / L * by, q[1] - dy, q[2] + dz / L * by]; };
      for (let k = 0; k < w.count; k++) {
        behind.add((w.edge + k) % n);
        const a = up(w.inner[k]), b = up(w.inner[k + 1]), c1 = up(w.outer[k + 1]), d = up(w.outer[k]);
        tri(a, b, c1, walk); tri(a, c1, d, walk);
        const c2 = out(b, c1, 0.3, 0.3), d2 = out(a, d, 0.3, 0.3), c3 = out(b, c1, 1.2, 3), d3 = out(a, d, 1.2, 3);
        tri(d, c1, c2, slab); tri(d, c2, d2, slab); tri(d2, c2, c3, slab); tri(d2, c3, d3, slab);
      }
    }
    for (let k = 0; k < n; k++) {
      if (!R[k][3] || behind.has(k)) continue;
      const a = R[k], b = R[(k + 1) % n];
      const out = (q, w, dy) => { const dx = q[0] - j.c[0], dz = q[1] - j.c[1], L = Math.hypot(dx, dz) || 1;
        return [q[0] + dx / L * w, q[2] - dy, q[1] + dz / L * w]; };
      const A = v(a), B = v(b), A2 = out(a, 0.4, 0.3), B2 = out(b, 0.4, 0.3), A3 = out(a, 1.2, 3), B3 = out(b, 1.2, 3);
      tri(A, B, B2, side); tri(A, B2, A2, side); tri(A2, B2, B3, side); tri(A2, B3, A3, side);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(Cc, 3));
  if (REAL) g.setAttribute('lane', new THREE.BufferAttribute(laneAttribute(Cc, null, KINDS), 4));
  const m = new THREE.Mesh(g, groundMat); m.receiveShadow = true;
  return m;
}
