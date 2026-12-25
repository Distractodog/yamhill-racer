// Bake the road signs and road paint the map data supports (game/assets/signs.json):
//   node tools/build_signs.mjs <raw map data folder>
// The folder is the one tools/build_places.py reads (OpenStreetMap download); it is only read. Tiles hold roads without
// names, so names, route numbers, speed limits, turn lanes and marked crossings come from there and are matched to the
// drawn roads. Nothing is invented: a road without a name in the data gets no name sign. Run again after a map rebuild,
// then tools/signs_test.mjs. Every sign is placed clear of roads, trails, race courses, ramps, houses and water.
//
// { v, credit, texts, tiles: { "tx_tz": { s: [type, x, z, yaw°, text, yaw2°, text2, …], stop: [road, end, …],
//   cross: [road, metres along, …], arrow: [road, end, text, …], off: [x, z, …] } } }
// off: street props (props.js) that would stand where one drives, left out by signs.js dropProps.
// type: 0 stop, 1 speed limit, 2 street names (two blades), 3 state route. road: index into the tile's render strips.
import fs from 'node:fs';
import { ASSETS, W, loadTile, tileNames } from './lib/disktile.mjs';
import { placeProps } from '../game/src/props.js';
import { createClear } from './lib/roadclear.mjs';

const OUT = new URL('signs.json', ASSETS);
const CAMPUS = (x, z) => x >= -900 && x <= -350 && z >= 130 && z <= 650;
const RANK = { trunk: 5, primary: 5, secondary: 4, tertiary: 3, unclassified: 2, residential: 2 };
const deg = a => Math.round(((a * 180 / Math.PI) % 360 + 360) % 360), r1 = v => Math.round(v * 10) / 10;

// As on real signs: a direction at either end and the word that says what kind of street it is, which is the last such
// word (a number, a direction or one more word may follow it): Court Street Northeast is Court St NE, East Street is East St, Bald Mountain Road is Bald Mountain Rd
const WAYS = { Northwest: 'NW', Northeast: 'NE', Southwest: 'SW', Southeast: 'SE', North: 'N', South: 'S', East: 'E', West: 'W' };
const TYPES = { Street: 'St', Road: 'Rd', Lane: 'Ln', Court: 'Ct', Drive: 'Dr', Avenue: 'Ave', Place: 'Pl', Circle: 'Cir', Highway: 'Hwy', Boulevard: 'Blvd' };
export function shortName(name) {
  const w = name.split(';')[0].trim().replace(/’/g, "'").split(/\s+/), end = w.length - 1; if (!end) return w[0];
  const type = w.findLastIndex((q, i) => TYPES[q] && i >= end - 1);
  return w.map((q, i) => i === type ? TYPES[q] : i === end || i === 0 && type !== 1 || /^(North|South)(east|west)$/.test(q) ? WAYS[q] || q : q).join(' ');
}

function osmRoads(folder) {
  const e = JSON.parse(fs.readFileSync(`${folder}/naip_info.json`)).extent, R = 6378137, cx = (e.xmin + e.xmax) / 2, cy = (e.ymin + e.ymax) / 2;
  const k = Math.cos(2 * Math.atan(Math.exp(cy / R)) - Math.PI / 2), rad = Math.PI / 180;       // as in fetch_tiles.py
  const at = p => [(p.lon * rad * R - cx) * k, (cy - Math.log(Math.tan(Math.PI / 4 + p.lat * rad / 2)) * R) * k];
  const bins = new Map(), crossings = [];
  for (const { tags: t, geometry } of JSON.parse(fs.readFileSync(`${folder}/osm_region.json`)).elements) {
    if (!t?.highway || !geometry) continue;
    const pts = geometry.map(at);
    if (t.footway === 'crossing') {
      if (/^(marked|uncontrolled|zebra|traffic_signals)$/.test(t.crossing || '') && t['crossing:markings'] !== 'no') crossings.push([pts[0], pts.at(-1), pts[pts.length >> 1]]);
      continue;
    }
    if (/foot|path|cycle|steps|pedestrian/.test(t.highway)) continue;
    for (let i = 1; i < pts.length; i++) {
      const [a, b] = [pts[i - 1], pts[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L < .5) continue;
      const seg = { a, b, L, u: (b[0] - a[0]) / L, v: (b[1] - a[1]) / L, t };
      for (let s = 0; s <= L + 20; s += 20) { const q = Math.min(1, s / L), key = `${Math.floor((a[0] + (b[0] - a[0]) * q) / 50)},${Math.floor((a[1] + (b[1] - a[1]) * q) / 50)}`;
        let l = bins.get(key); if (!l) bins.set(key, l = []); if (l.at(-1) !== seg) l.push(seg); }
    }
  }
  // the map's own road under a point of a drawn one: same class, same direction, within 12 m
  const match = (x, z, u, v, cls) => {
    let best = null, bd = 12;
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) for (const s of bins.get(`${Math.floor(x / 50) + i},${Math.floor(z / 50) + j}`) || []) {
      if (s.t.highway !== cls || Math.abs(s.u * u + s.v * v) < .85) continue;
      const q = Math.max(0, Math.min(s.L, (x - s.a[0]) * s.u + (z - s.a[1]) * s.v)), d = Math.hypot(s.a[0] + s.u * q - x, s.a[1] + s.v * q - z);
      if (d < bd) { bd = d; best = s; }
    }
    return best;
  };
  return { match, crossings };
}

async function build(folder) {
  const { match, crossings } = osmRoads(folder), clear = createClear(), out = {};
  for (const name of tileNames()) {
    const td = await loadTile(name), roads = td.renderRoads, rec = out[name] = { s: [], stop: [], cross: [], arrow: [], off: [] };
    const props = placeProps({ paths: td.sourcePaths, junctions: td.renderJunctions, buildings: td.buildings });
    const taken = [...props.stops, ...props.lights, ...props.poles].map(p => [p.x, p.z]);
    const free = clear.forTile(td);
    for (const [kind, list] of Object.entries(props)) if (kind !== 'lines') for (const p of list) if (!['house', null].includes(free.why(p.x, p.z, .1, false))) { const q = p.from || p; rec.off.push(Math.round(q.x), Math.round(q.z)); }      // dropProps knows a moved pole by where it came from
    const ok = (x, z, gap = 1.6) => !CAMPUS(x, z) && x >= td.x0 && x < td.x0 + W.tile && z >= td.z0 && z < td.z0 + W.tile
      && free(x, z, .55) && taken.every(q => Math.hypot(q[0] - x, q[1] - z) > gap);
    const put = (type, x, z, yaw, text, yaw2, text2) => { taken.push([x, z]); rec.s.push([type, r1(x), r1(z), deg(yaw), text, yaw2 === undefined ? 0 : deg(yaw2), text2 || '']); };
    const info = roads.map(r => {
      const cls = r.osm?.split(':')[0]; if (!RANK[cls]) return { cls, rank: 0 };
      const votes = new Map();
      for (const f of [.15, .35, .5, .65, .85]) { const i = Math.min(r.n - 1, Math.floor(r.n * f)), s = match(r.x[i], r.z[i], -r.lz[i], r.lx[i], cls); if (s) votes.set(s.t, (votes.get(s.t) || 0) + (s.u * -r.lz[i] + s.v * r.lx[i] > 0 ? 1 : 1.001)); }
      const t = [...votes].sort((a, b) => b[1] - a[1])[0]?.[0], mid = r.n >> 1, s = t && match(r.x[mid], r.z[mid], -r.lz[mid], r.lx[mid], cls);
      const same = !s || s.u * -r.lz[mid] + s.v * r.lx[mid] > 0;
      return { cls, rank: RANK[cls], t, name: t?.name && shortName(t.name), mph: parseInt(t?.maxspeed) || 0,
        refs: (t?.ref || '').split(';').map(q => q.trim().match(/^OR (\d+\w?)( Bus)?$/)).filter(Boolean).map(m => m[1] + (m[2] ? ' BUS' : '')),
        fwd: t && (t[same ? 'turn:lanes:forward' : 'turn:lanes:backward'] || (r.oneway && same && t['turn:lanes'])) || '',
        back: t && (t[same ? 'turn:lanes:backward' : 'turn:lanes:forward']) || '' };
    });
    // a point `s` samples in from an end, on the right of a car that drives in from there (dir 1) or arrives there (-1)
    const side = (r, i, dir, off) => ({ x: r.x[i] - dir * r.lx[i] * off, z: r.z[i] - dir * r.lz[i] * off, yaw: Math.atan2(dir * r.lz[i], -dir * r.lx[i]) });
    const width = (r, dir) => r.hw + r.sw[dir > 0 ? 1 : 0];

    // where strips end at a junction
    const joins = td.renderJunctions.map(j => ({ j, ends: [] }));
    roads.forEach((r, k) => { if (r.kind === 'trail') return; for (const end of [0, 1]) { const i = end ? r.n - 1 : 0; let best = null, bd = 30;
      for (const q of joins) { const d = Math.hypot(q.j.c[0] - r.x[i], q.j.c[1] - r.z[i]); if (d < bd && d < Math.max(...q.j.ring.map(p => Math.hypot(p[0] - q.j.c[0], p[1] - q.j.c[1]))) + 3) { bd = d; best = q; } }
      best?.ends.push({ k, r, end, i, ...info[k] }); } });
    for (const { j, ends } of joins) {
      const top = Math.max(0, ...ends.map(e => e.rank)), through = ends.filter(e => e.rank === top).length;
      for (const e of ends) {
        if (top < 3 || through < 2 || !e.rank || e.rank >= top || e.r.link || e.r.widen || e.r.stop?.[e.end] || (e.r.stop && e.r.hasSidewalk) || e.r.s.at(-1) < 20) continue;
        rec.stop.push(e.k, e.end);
        const dir = e.end ? 1 : -1, i = e.end ? e.r.n - 1 - Math.min(4, e.r.n >> 1) : Math.min(4, e.r.n >> 1);
        for (const off of [1, 1.8, 2.8]) { const p = side(e.r, i, dir, width(e.r, dir) + off); if (ok(p.x, p.z)) { put(0, p.x, p.z, p.yaw, ''); break; } }
      }
      const names = new Map(); for (const e of ends) if (e.name && !e.r.link && !names.has(e.name)) names.set(e.name, e);
      if (names.size < 2) continue;
      const [a, b] = [...names.values()];
      search: for (const out of [1, 2.2, 3.4, 5]) for (const q of j.ring) {
        if (!q[3]) continue;
        const dx = q[0] - j.c[0], dz = q[1] - j.c[1], L = Math.hypot(dx, dz) || 1, x = q[0] + dx / L * out, z = q[1] + dz / L * out;
        if (ok(x, z)) { put(2, x, z, bladeYaw(a), a.name, bladeYaw(b), b.name); break search; }
      }
    }
    // the way a blade is read: its face looks across the street it names
    function bladeYaw(e) { return Math.atan2(e.r.lx[e.i], e.r.lz[e.i]); }
    roads.forEach((r, k) => {
      const q = info[k]; if (!q.rank || r.link || r.widen) return;
      const length = r.s.at(-1);
      if (length > 90 && (q.mph || q.refs.length)) for (const dir of r.oneway ? [1] : [1, -1]) {
        const spot = metres => { const i = Math.min(r.n - 2, Math.max(1, dir > 0 ? r.s.findIndex(s => s >= metres) : r.s.findIndex(s => s >= length - metres)));
          for (const off of [1.2, 2, 3]) { const p = side(r, i, dir, width(r, dir) + off); if (ok(p.x, p.z, 6)) return p; } return null; };
        // the sign stands on the right of the traffic it is for and faces it
        if (q.mph && (q.rank > 2 || q.mph > 25)) { const p = spot(34) || spot(60); if (p) put(1, p.x, p.z, p.yaw, String(q.mph)); }
        for (const [n, ref] of q.refs.slice(0, 2).entries()) { const p = spot(56 + n * 14); if (p) put(3, p.x, p.z, p.yaw, ref); }
      }
      if (length > 60 && r.kind === 'asphalt' && !r.flat) { if (/left|right|through/.test(q.fwd)) rec.arrow.push(k, 1, q.fwd); if (!r.oneway && /left|right|through/.test(q.back)) rec.arrow.push(k, 0, q.back); }
    });
    // crossings marked in the data, unless the end of a town street already has its own
    for (const [a, b, m] of crossings) {
      if (m[0] < td.x0 || m[0] >= td.x0 + W.tile || m[1] < td.z0 || m[1] >= td.z0 + W.tile) continue;
      const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; let best = null, bd = 9;
      roads.forEach((r, k) => { if (r.kind !== 'asphalt' || r.flat || !info[k].rank || r.widen || r.link || r.s.at(-1) < 14) return;
        for (let i = 0; i < r.n; i += 2) { const d = Math.hypot(r.x[i] - m[0], r.z[i] - m[1]); if (d < bd && Math.abs(((b[0] - a[0]) * r.lx[i] + (b[1] - a[1]) * r.lz[i]) / L) > .7) { bd = d; best = [k, r.s[i]]; } } });
      if (!best) continue;
      const r = roads[best[0]], length = r.s.at(-1), s = Math.min(length - 2.6, Math.max(2.6, best[1]));
      if ((r.stop?.[0] && s < 14) || (r.stop?.[1] && s > length - 14)) continue;
      if (rec.cross.some((k, i) => i % 2 === 0 && k === best[0] && Math.abs(rec.cross[i + 1] - s) < 8)) continue;
      rec.cross.push(best[0], r1(s));
    }
  }
  return out;
}

// One road index shared across the whole bake. Four copies of a regional OSM
// extract and its bins can otherwise dominate memory on the expanded map.
{
  const folder = process.argv[2]; if (!folder) throw Error('usage: node tools/build_signs.mjs <raw map data folder>');
  const all = await build(folder), texts = [''], seen = new Map(), text = t => { let i = seen.get(t); if (i === undefined) { seen.set(t, i = t ? texts.push(t) - 1 : 0); } return i; };
  // the same limit or route the same way needs no second sign close by; a crossroads made of two pieces, no second blades
  const kept = [], near = { 1: 700, 2: 32, 3: 1900 }, count = [0, 0, 0, 0], tiles = {};
  for (const name of tileNames()) {
    const q = all[name], s = [];
    for (const g of q.s) {
      const [type, x, z, yaw, t] = g;
      if (near[type] && kept.some(o => o[0] === type && (type === 2 || (o[4] === t && Math.cos((o[3] - yaw) * Math.PI / 180) > .3)) && Math.hypot(o[1] - x, o[2] - z) < near[type])) continue;
      if (near[type]) kept.push(g);
      count[type]++; s.push(type, x, z, yaw, text(t), g[5], text(g[6]));
    }
    const rec = { s, off: q.off, stop: q.stop, cross: q.cross, arrow: q.arrow.map((v, i) => i % 3 === 2 ? text(v) : v) };
    for (const k in rec) if (!rec[k].length) delete rec[k];
    if (Object.keys(rec).length) tiles[name] = rec;
  }
  const json = JSON.stringify({ v: 1, credit: '© OpenStreetMap contributors (ODbL)', texts, tiles });
  fs.writeFileSync(OUT, json);
  const sum = k => Object.values(tiles).reduce((n, t) => n + (t[k]?.length || 0), 0);
  console.log(`${(json.length / 1024).toFixed(0)} KB; stop ${count[0]}, speed ${count[1]}, names ${count[2]}, routes ${count[3]}; stop lines ${sum('stop') / 2}, crossings ${sum('cross') / 2}, arrows ${sum('arrow') / 3}, props left out ${sum('off') / 2}; ${texts.length} texts`);
}
