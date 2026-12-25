// Makes game/assets/storefronts/<town>.json, one per file of tools/storefronts/: what stands on single buildings of a main street (game/src/storefronts.js).
//   node tools/build_storefronts.mjs --fetch tools/storefronts/<street>.json --raw <dir>     downloads the sources once
//   node tools/build_storefronts.mjs --raw <dir> [--list]                                    all streets → their files
//                                                                                          (--only <town>: that one)
// Sources: OpenStreetMap (Overpass) and Overture Maps places (public tiles, read by byte range). On top of them comes
// one hand-made file per street in tools/storefronts/: which building has which address, its look with the source of
// each, and the shops to show. The tool checks each shop against the sources (its name must be there, at that house
// number), works out its kind, finds the building in the map and writes a point inside its outline, so it goes on
// working after a map rebuild. --list also prints places of the streets that no shop shows. Raw data is not committed.
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { parseArgs } from 'node:util';
import { decodeTile, ASSETS } from './lib/disktile.mjs';
import { inPoly } from '../game/src/campus.js';
import { GLYPHS } from '../game/src/signs.js';
import { storeFile } from '../game/src/storefronts.js';

const { values: v } = parseArgs({ options: { fetch: { type: 'string' }, raw: { type: 'string' }, list: { type: 'boolean' }, only: { type: 'string' }, release: { type: 'string', default: '2026-12-16.0' } } });
if (!v.raw) { console.log('--raw <dir> is needed'); process.exit(2); }
const HERE = new URL('storefronts/', import.meta.url), read = f => JSON.parse(fs.readFileSync(f, 'utf8'));
// The map's own frame (web mercator round the first satellite picture, scaled to metres at this latitude)
const R = 6378137, CX = -13741388.0515, CY = 5639014.0682, K = .70576459;
const toMap = (lat, lon) => [(R * lon * Math.PI / 180 - CX) * K, -(R * Math.log(Math.tan(Math.PI / 4 + lat * Math.PI / 360)) - CY) * K];
const toEarth = (x, z) => [(2 * Math.atan(Math.exp((-z / K + CY) / R)) - Math.PI / 2) * 180 / Math.PI, (x / K + CX) / R * 180 / Math.PI];

if (v.fetch) { await fetchSources(read(v.fetch), path.basename(v.fetch, '.json')); process.exit(0); }

const KINDS = { coffee_shop: 'cafe', cafe: 'cafe', smoothie_juice_bar: 'cafe', restaurant: 'restaurant', casual_eatery: 'restaurant', bar: 'bar', pub: 'bar', brewery: 'bar', winery: 'wine', books_music_and_video_store: 'books', books: 'books', pharmacy_and_drug_store: 'pharmacy', pharmacy: 'pharmacy', bank_or_credit_union: 'bank', bank: 'bank',
  hotel: 'hotel', movie_theater: 'cinema', cinema: 'cinema', theatre_venue: 'theater', theatre: 'theater', music_venue: 'theater', fashion_and_apparel_store: 'clothes', clothes: 'clothes', second_hand_store: 'antiques', art_gallery: 'gallery', flowers_and_gifts_store: 'gifts', gift: 'gifts', food_and_beverage_store: 'grocery', convenience_store: 'grocery',
  personal_or_beauty_service: 'salon', hairdresser: 'salon', arts_crafts_and_hobby_store: 'crafts', toys_and_games_store: 'toys', sporting_goods_store: 'bikes', automotive_service: 'garage', arcade: 'arcade' };
const FORMS = /^(addr|at|floors|tall|mat|wall|low|sideWall|pier|trim|hood|roof|win|cornice|top|front|side|form|src|general|shops|out|quoin|crest|sideShop|sideTop|sideLook|column|corner|attic|up|second|arcade|turret|signFront)$/, LOOK = /^(mat|wall|low|sideWall|pier|trim|hood|win|cornice|floors|quoin|crest|column|attic|up)$/;
const bare = t => String(t).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z0-9]/g, '');
const street = t => String(t || '').toLowerCase().replace(/\bfirst\b/, '1st').replace(/\bthird\b/, '3rd').replace(/\bstreet\b/, 'st').replace(/\bavenue\b/, 'ave').replace(/[.,].*$/, '').replace(/\s+/g, ' ').trim();
const problems = [], tiles = new Map();
const buildingsOf = async name => { if (!tiles.has(name)) tiles.set(name, fs.existsSync(new URL(`tiles/${name}/`, ASSETS)) ? (await decodeTile(name)).tile.buildings : []); return tiles.get(name); };

const CREDIT = 'Shop names and addresses: OpenStreetMap contributors (ODbL) and Overture Maps Foundation places (CDLA-Permissive 2.0 and others). Building looks: the texts and photographs named in sources, with their authors and licences.', made = [];
for (const file of fs.readdirSync(HERE).filter(f => f.endsWith('.json') && (!v.only || f === v.only + '.json')).sort()) {
  const town = read(new URL(file, HERE)), stem = path.basename(file, '.json'), out = { v: 1, credit: CREDIT, sources: { ...town.sources, o: 'OpenStreetMap', p: `Overture Maps places ${v.release}` }, buildings: [] }, places = sources(stem), used = new Set(), taken = new Map();
  made.push([stem, out]);
  for (const entry of town.buildings) {
    const say = t => problems.push(`${entry.addr}: ${t}`), [x, z] = entry.at;
    const b = await find(x, z); if (!b) { say('no building there'); continue; }
    if (taken.has(b)) say('the same building as ' + taken.get(b)); taken.set(b, entry.addr);
    for (const k of Object.keys(entry)) if (!FORMS.test(k)) say(`unknown field ${k}`);
    if (!entry.general && !entry.src?.length) say('neither a source nor general');
    const e = { ...entry, at: inside(b.pts), src: [...(entry.src || [])] };
    // no picture and no text: a plain front, in one of a few quiet colours by position
    if (entry.general) for (const k of Object.keys(PLAIN[0])) if (!(k in e)) e[k] = PLAIN[Math.abs(Math.round(x + z)) % PLAIN.length][k];
    const checked = ({ no, street: st, ...shop }) => {
      for (const k of Object.keys(shop.look || {})) if (!LOOK.test(k)) say(`unknown field look.${k}`);
      if (!shop.name) return shop;
      const hit = places.filter(p => bare(p.name).includes(bare(shop.name)) && (!p.no || p.no === no && street(p.street) === street(st || town.street))).sort((a, b) => !!b.no - !!a.no || b.sure - a.sure)[0];
      if (!hit) say(`"${shop.name}" is in no source at ${no} ${st || town.street}`);
      else { places.filter(p => bare(p.name) === bare(hit.name)).forEach(p => used.add(p)); if (!e.src.includes(hit.from)) e.src.push(hit.from); }
      const odd = [...shop.name].filter(ch => ch !== ' ' && !GLYPHS.includes(ch)); if (odd.length) say(`"${shop.name}" has letters the signs lack: ${odd.join('')}`);
      return { ...shop, kind: shop.kind || KINDS[hit?.kind] || 'shop' };
    };
    e.shops = (entry.shops || []).map(checked); if (entry.sideShop) e.sideShop = Array.isArray(entry.sideShop) ? entry.sideShop.map(q => q && checked(q)) : checked(entry.sideShop);
    if (e.second) e.second = { ...e.second, shops: e.second.shops.map(checked) };
    if (!e.shops.length) delete e.shops; out.buildings.push(e);
  }
  if (v.list) for (const p of places) if (p.no && !used.has(p) && p.sure >= .9 && town.streets.some(s => street(s) === street(p.street))) console.log('not shown:', p.no, p.street, '|', p.name, '|', p.kind);
  async function find(x, z) {
    const near = []; for (let i = -1; i <= 1; i++) for (let k = -1; k <= 1; k++) near.push(...await buildingsOf(`${Math.round(x / 2000) + i}_${Math.round(z / 2000) + k}`));
    const mid = b => b.pts.reduce((s, p) => [s[0] + p[0] / b.pts.length, s[1] + p[1] / b.pts.length], [0, 0]);
    return near.find(b => inPoly(b.pts, x, z)) || near.map(b => [Math.hypot(mid(b)[0] - x, mid(b)[1] - z), b]).filter(q => q[0] < 6).sort((a, b) => a[0] - b[0])[0]?.[1];
  }
}
if (problems.length) { console.log(problems.join('\n')); process.exitCode = 1; }
else for (const [stem, out] of made) {
  const text = JSON.stringify({ ...out, buildings: 0 }).replace('"buildings":0', () => `"buildings":[\n${out.buildings.map(b => JSON.stringify(b)).join(',\n')}\n]`) + '\n', to = new URL(storeFile(stem), ASSETS);
  fs.mkdirSync(new URL('.', to), { recursive: true }); fs.writeFileSync(to, text);
  const names = out.buildings.flatMap(b => [...(b.shops || []), ...(b.second?.shops || [])].filter(s => s.name)).length;
  console.log(`${stem}: ${out.buildings.length} buildings, ${out.buildings.filter(b => b.shops?.some(s => s.name)).length} with a name (${names} names), ${out.buildings.filter(b => !b.general).length} with a sourced look, ${(text.length / 1024).toFixed(1)} kB (${(zlib.gzipSync(text).length / 1024).toFixed(1)} kB packed)`);
}

function* PLAINS() { for (const wall of ['#cbb99c', '#b9a08a', '#c4c0b2', '#ab8468']) yield { floors: 1, mat: 'plaster', wall, win: 'sash', cornice: 'plain' }; }
var PLAIN;
function sources(stem) {
  PLAIN = [...PLAINS()]; const list = [], osm = path.join(v.raw, `${stem}-osm.json`), over = path.join(v.raw, `${stem}-overture.json`);
  if (fs.existsSync(osm)) for (const { tags: t } of read(osm).elements) if (t?.name) list.push({ from: 'o', name: t.name, no: +t['addr:housenumber'] || 0, street: (t['addr:street'] || '').replace('Northeast', 'NE').replace('Southeast', 'SE').replace(/^(North|South|East|West)\b/, s => s[0]), kind: t.amenity || t.shop || t.tourism || t.office || '', sure: 1 });
  if (fs.existsSync(over)) for (const p of read(over)) {
    const m = /^(\d+)\s+(.*?)(\s+(Ste|Suite|Unit|#).*)?$/i.exec(p.addr || ''); list.push({ from: 'p', name: p.name, no: +m?.[1] || 0, street: m?.[2] || '', kind: p.kind, sure: p.sure });
  }
  if (!list.length) problems.push(`no sources for ${stem} in the raw folder: run --fetch first`);
  return list;
}
// a point well inside an outline: the best of a grid
function inside(pts) {
  const xs = pts.map(p => p[0]), zs = pts.map(p => p[1]), x0 = Math.min(...xs), x1 = Math.max(...xs), z0 = Math.min(...zs), z1 = Math.max(...zs); let best = null, far = -1;
  for (let i = 1; i < 24; i++) for (let k = 1; k < 24; k++) {
    const x = x0 + (x1 - x0) * i / 24, z = z0 + (z1 - z0) * k / 24; if (!inPoly(pts, x, z)) continue;
    const d = Math.min(...pts.map((p, j) => { const q = pts[(j + 1) % pts.length], ex = q[0] - p[0], ez = q[1] - p[1], u = Math.max(0, Math.min(1, ((x - p[0]) * ex + (z - p[1]) * ez) / (ex * ex + ez * ez || 1))); return Math.hypot(x - p[0] - ex * u, z - p[1] - ez * u); }));
    if (d > far) { far = d; best = [Math.round(x), Math.round(z)]; }
  }
  return best;
}

// ---- downloads
async function fetchSources(town, stem) {
  const [x0, z0, x1, z1] = town.area, [n, w] = toEarth(x0, z0), [s, e] = toEarth(x1, z1), box = [s, w, n, e].map(q => q.toFixed(6)).join(',');
  const save = (name, data) => { fs.mkdirSync(v.raw, { recursive: true }); fs.writeFileSync(path.join(v.raw, `${stem}-${name}.json`), JSON.stringify(data)); console.log(name, (data.elements || data).length); };
  const query = `[out:json][timeout:60];(nwr["name"](${box});nwr["building"](${box});nwr["amenity"~"bench"](${box});node["natural"="tree"](${box}););out center tags;`;
  const r = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'User-Agent': 'storefront-builder' }, body: new URLSearchParams({ data: query }) });
  if (!r.ok) throw Error('Overpass answered ' + r.status + '; try again later'); save('osm', await r.json());
  save('overture', await overture([+w.toFixed(6), s, e, n]));
}
// Overture's places are one PMTiles file: a header, folders of tile numbers, and vector tiles, all read by byte range
async function overture([west, south, east, north]) {
  const url = `https://tiles.overturemaps.org/${v.release}/places.pmtiles`;
  const get = async (o, l) => { const r = await fetch(url, { headers: { Range: `bytes=${o}-${o + l - 1}` } }); if (r.status !== 206) throw Error('Overture answered ' + r.status); return Buffer.from(await r.arrayBuffer()); };
  const h = await get(0, 127), at = o => Number(h.readBigUInt64LE(o)), root = [at(8), at(16)], leaf = at(40), data = at(56), zoom = h[101], n = 2 ** zoom;
  const reader = (b, p = 0) => { const next = () => { let r = 0, s = 1, c; do { c = b[p++]; r += (c & 127) * s; s *= 128; } while (c & 128); return r; }; next.at = () => p; next.skip = k => { p += k; }; return next; };
  const folder = b => { const next = reader(zlib.gunzipSync(b)), k = next(), list = Array.from({ length: k }, () => ({})); let id = 0; for (const q of list) q.id = id += next(); for (const q of list) q.run = next(); for (const q of list) q.len = next(); list.forEach((q, i) => { const o = next(); q.off = o === 0 && i ? list[i - 1].off + list[i - 1].len : o - 1; }); return list; };
  const number = (x, y) => { let a = 0, d = 0; for (let i = 0; i < zoom; i++) a += 4 ** i; for (let s = n / 2; s >= 1; s /= 2) { const rx = (x & s) > 0 ? 1 : 0, ry = (y & s) > 0 ? 1 : 0; d += s * s * ((3 * rx) ^ ry); if (!ry) { if (rx) { x = n - 1 - x; y = n - 1 - y; } [x, y] = [y, x]; } } return a + d; };
  const tile = async id => { let list = folder(await get(...root)); for (let k = 0; k < 4; k++) { const e = list.findLast(q => q.id <= id); if (!e) return null; if (e.run) return id < e.id + e.run ? get(data + e.off, e.len) : null; list = folder(await get(leaf + e.off, e.len)); } return null; };
  const fields = (b, p, end, f) => { const next = reader(b, p); while (next.at() < end) { const t = next(), kind = t & 7; if (kind === 0) f(t >> 3, next()); else if (kind === 2) { const l = next(), q = next.at(); f(t >> 3, [q, q + l]); next.skip(l); } else if (kind === 1) { f(t >> 3, b.readDoubleLE(next.at())); next.skip(8); } else { f(t >> 3, b.readFloatLE(next.at())); next.skip(4); } } };
  const X = lon => Math.floor((lon + 180) / 360 * n), Y = lat => { const r = lat * Math.PI / 180; return Math.floor((1 - Math.log(Math.tan(r) + 1 / Math.cos(r)) / Math.PI) / 2 * n); }, out = [];
  for (let x = X(west); x <= X(east); x++) for (let y = Y(north); y <= Y(south); y++) {
    let b = await tile(number(x, y)); if (!b) continue; if (b[0] === 31) b = zlib.gunzipSync(b);
    fields(b, 0, b.length, (f, r) => {
      if (f !== 3) return; const keys = [], vals = [], items = []; let size = 4096; const text = q => b.toString('utf8', ...q);
      fields(b, ...r, (f, q) => { if (f === 5) size = q; if (f === 3) keys.push(text(q)); if (f === 2) items.push(q); if (f === 4) fields(b, ...q, (t, w) => vals.push(t === 1 ? text(w) : w)); });
      const numbers = ([p, end]) => { const next = reader(b, p), l = []; while (next.at() < end) l.push(next()); return l; }, zig = k => (k >>> 1) ^ -(k & 1);
      for (const q of items) {
        let tags = [], g = []; fields(b, ...q, (f, w) => { if (f === 2) tags = numbers(w); if (f === 4) g = numbers(w); }); const o = {}; for (let i = 0; i < tags.length; i += 2) o[keys[tags[i]]] = vals[tags[i + 1]];
        const lon = (x + zig(g[1]) / size) / n * 360 - 180, lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + zig(g[2]) / size) / n))) * 180 / Math.PI;
        if (lat < south || lat > north || lon < west || lon > east || o.operating_status === 'permanently_closed') continue;
        const [px, pz] = toMap(lat, lon); out.push({ name: o['@name'], kind: o.basic_category || '', sure: +(+o.confidence).toFixed(2), addr: JSON.parse(o.addresses || '[]')[0]?.freeform || '', x: Math.round(px), z: Math.round(pz) });
      }
    });
  }
  return out;
}
