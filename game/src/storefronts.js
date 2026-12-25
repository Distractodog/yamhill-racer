// Named storefronts: assets/storefronts/<town>.json (made by tools/build_storefronts.mjs) say for single buildings of a town's
// main street what stands there: storeys, wall, cornice, and shop by shop the name, kind, awning and sign. A building
// is found by a point inside its outline, so the files survive a map rebuild. The shape worked out here is what
// roofs.js makes solid and townfronts.js draws. No three.js and no DOM.
import { edges, inPoly } from './campus.js';

// Tiles that have any, by town: a town's file is fetched with the first of its tiles, never at the start (tools/storefronts_test.mjs checks the list)
const TOWNS = { 'mcminnville-third': ['10_-6', '10_-5'], 'newberg-first': ['18_-11'], 'forest-grove-main': ['13_-23'], 'woodburn-front': ['23_-2'], 'salem-core': ['16_9', '16_10'],
  'sheridan-main': ['2_1'], 'carlton-main': ['10_-10'], 'yamhill-maple': ['10_-13'], 'dayton-ferry': ['14_-6'], 'amity-trade': ['9_0'] };
export const STORE_TILES = new Map(Object.entries(TOWNS).flatMap(([town, tiles]) => tiles.map(t => [t, town])));
export const storeFile = town => `storefronts/${town}.json`;
const files = new Map();
export function storefrontsFor(tx, tz, base) {
  const town = STORE_TILES.get(tx + '_' + tz); if (!town) return null;
  if (!files.has(town)) files.set(town, fetch(base + storeFile(town)).then(r => r.ok ? r.json() : null).catch(() => null).then(d => { if (!d) files.delete(town); return d; }));
  return files.get(town);
}

export const GROUND = 4.25, UPPER = 3.4, PARAPET = .7;
export const storeHeight = s => GROUND + UPPER * ((s.floors || 1) - 1) + (s.tall || 0);

// Puts each entry on its building of a tile (b.store). Before anything is planned or driven on: roofs.js keeps its plans.
export function applyStorefronts(td, data) {
  const { x0, z0 } = td; let n = 0;
  for (const s of data?.buildings || []) {
    const [x, z] = s.at; if (x < x0 - 60 || x > x0 + 2060 || z < z0 - 60 || z > z0 + 2060) continue;
    const b = td.buildings.find(b => !b.campusPart && !b.landmarkPart && b.pts?.length > 2 && inPoly(b.pts, x, z)); if (!b) continue;
    b.store = s; n++; if (s.form !== 'house') b.h = storeHeight(s) + PARAPET;
  }
  return n;
}

export function planStore(pts, store) {
  const h = storeHeight(store), wall = rgb(store.wall), roof = { type: 'flat', pitch: 0, color: [.45, .44, .42], parapet: PARAPET, over: 0 };
  const part = { pts, h, wallH: h, wall, colour: { wall, trim: rgb(store.trim), roof: roof.color }, roof, win: null, windows: null, doors: [], awnings: [], porch: null };
  return { kind: 'commercial', store, parts: [part], top: h + PARAPET };
}
export const rgb = (hex, otherwise = '#c9bda6') => { const n = parseInt((hex || otherwise).slice(1), 16), long = (hex || otherwise).length > 4; return long ? [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255] : [(n >> 8) / 15, (n >> 4 & 15) / 15, (n & 15) / 15]; };

// The walls towards compass bearing `deg` (0 = north, 90 = east) that stand in the street line, left to right as one
// sees them. A wall well behind the others (a court, a wing at the back) is not part of the front.
export function wallsTowards(walls, deg) {
  const a = deg * Math.PI / 180, dx = Math.sin(a), dz = -Math.cos(a), out = w => (w.p[0] + w.q[0]) / 2 * dx + (w.p[1] + w.q[1]) / 2 * dz;
  const list = walls.filter(w => w.L > 2.5 && w.ox * dx + w.oz * dz > .8); if (!list.length) return list;
  const line = Math.max(...list.map(out)), side = w => (w.p[0] + w.q[0]) / 2 * -dz + (w.p[1] + w.q[1]) / 2 * dx;     // the reader's right is -90 degrees of the way out
  return list.filter(w => out(w) > line - 2.6).sort((p, q) => side(q) - side(p));
}
// Is s running along the wall the reader's left to right? (outlines turn either way)
export const readsAlong = w => w.ux * w.oz - w.uz * w.ox > 0;

// Shops along the front walls: each gets its share of the whole length, and a shop's end moves to a joint of the
// outline close by. Returns wall -> [{ a, b, shop, first }]; `first` is the piece that carries the sign.
function shareOut(front, shops) {
  const total = front.reduce((s, w) => s + w.L, 0), list = shops?.length ? shops : [{}], weight = list.reduce((s, p) => s + (p.w || 1), 0), joints = []; let at = 0;
  for (const w of front) { joints.push(at); at += w.L; } joints.push(total);
  let sum = 0; const cuts = [0];
  for (const p of list) { sum += (p.w || 1) / weight * total; const j = joints.find(j => Math.abs(j - sum) < total / list.length * .3); cuts.push(j ?? sum); }
  cuts[cuts.length - 1] = total;
  const out = new Map(), pieces = [];
  front.forEach((w, i) => { const l = []; list.forEach((shop, k) => { const a = Math.max(cuts[k], joints[i]), b = Math.min(cuts[k + 1], joints[i + 1]); if (b - a < .6) return;
    const s0 = a - joints[i], s1 = b - joints[i], q = readsAlong(w) ? { a: s0, b: s1, shop, k } : { a: w.L - s1, b: w.L - s0, shop, k }; l.push(q); pieces.push(q); }); out.set(w, l.sort((p, q) => p.a - q.a)); });
  list.forEach((_, k) => { const mine = pieces.filter(q => q.k === k); if (mine.length) mine.reduce((a, b) => b.b - b.a > a.b - a.a + .01 ? b : a).first = true; });
  return out;
}

// How the top of the front runs: pieces [from, to, height over the parapet] along the whole front, 0..1; a record may
// give its own list in place of a name
const TOPS = { flat: [[0, 1, 0]], step: [[0, .25, 0], [.25, .75, .55], [.75, 1, 0]], crown: [[0, .36, 0], [.36, .64, .8], [.64, 1, 0]] };

// Walls, fronts and raised tops of a planned store, in the form planRoofs() returns
export function storeShape(plan, floor, street) {
  const { store } = plan, part = plan.parts[0], top = floor + part.h;
  const walls = edges(part.pts).map(e => { const x = (e.p[0] + e.q[0]) / 2, z = (e.p[1] + e.q[1]) / 2, here = street(x, z);
    return { ...e, gap: here.gap, road: here.gap + (here.walk || 0), main: here.main, faces: here.gap < 45 && e.L > 1.5 && here.gap - street(x + e.ox * 3, z + e.oz * 3).gap > 1.5 }; });
  const front = store.front === undefined ? [] : wallsTowards(walls, store.front), shops = shareOut(front, store.shops), total = front.reduce((s, w) => s + w.L, 0);
  let at = 0;
  dress(front, shops, store.top, total);
  // second: a corner house with shops on two streets has another front, with its own shops and top
  if (store.second) { const list = wallsTowards(walls, store.second.front).filter(w => !w.shops); at = 0; dress(list, shareOut(list, store.second.shops), store.second.top, list.reduce((s, w) => s + w.L, 0)); }
  function dress(front, shops, tops, total) { for (const w of front) {
    w.shops = shops.get(w); w.units = [];
    for (const [a, b, up] of Array.isArray(tops) ? tops : TOPS[tops] || TOPS.flat) { const s0 = Math.max(a * total, at) - at, s1 = Math.min(b * total, at + w.L) - at; if (s1 - s0 < .05) continue;
      w.units.push({ a: readsAlong(w) ? s0 : w.L - s1, b: readsAlong(w) ? s1 : w.L - s0, top: top + PARAPET + .15 + up }); }
    // a cinema's tower sign wall and a shop of another colour stay under the same top
    w.units.sort((p, q) => p.a - q.a); at += w.L;
  } }
  // sideShop and sideTop (metres the top of that wall stands higher): one for all sides, or a list in the order of `side`
  const each = (v, i) => Array.isArray(v) ? v[i] : v;
  (store.side || []).forEach((deg, i) => { for (const w of wallsTowards(walls, deg)) if (!w.shops) { w.show = true; w.sideShop = each(store.sideShop, i); const up = each(store.sideTop, i); if (up) w.units = [{ a: 0, b: w.L, top: top + PARAPET + .15 + up }]; } });
  // a corner cut off between the front and a shown side is finished like the side
  if (store.corner) walls.forEach((w, i) => { const a = walls.at(i - 1), b = walls[(i + 1) % walls.length]; if (!w.shops && !w.show && w.L > 1 && (a.shops && b.show && !b.corner || b.shops && a.show && !a.corner)) { w.show = w.corner = true; w.sideShop = each(store.sideShop, 0); } });
  return { sort: 'fronts', small: false, r: [], front: front[0] || walls[0], parts: [{ part, top, garage: false, roofs: null, parapet: PARAPET, walls }] };
}
