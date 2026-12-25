// Named storefronts (assets/storefronts/<town>.json, game/src/storefronts.js, townfronts.js) on the real tiles, without a browser:
// every entry stands on a building of its own, names are plain text the signs can write, there are no logo or brand
// fields, each look has a source or says general; nothing over the sidewalk hangs below head height; benches, planters
// and trees stay off the road, the sidewalk's walking line, race courses and road signs. A few seconds.
//   node tools/storefronts_test.mjs [--v]
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { ASSETS, loadTile } from './lib/disktile.mjs';
import { applyStorefronts, storeFile, storeHeight, storefrontsFor, STORE_TILES } from '../game/src/storefronts.js';
import { GLYPHS } from '../game/src/signs.js';
import { edges, inPoly } from '../game/src/campus.js';
import { townMeshes } from '../game/src/campusmodel.js';
import { floorOf } from '../game/src/townbuild.js';
import { drawTown } from '../game/src/townlooks.js';
import { planRoofs, drawnTop } from '../game/src/townroofs.js';
import { planFootprint, roadContext, streetGrid } from '../game/src/townmodel.js';

const read = f => JSON.parse(fs.readFileSync(new URL(f, ASSETS))), towns = new Map([...new Set(STORE_TILES.values())].map(t => [t, read(storeFile(t))])), signs = read('signs.json'), races = read('challenges.json'), v = process.argv.includes('--v');
// ---- the file
const FIELDS = new Set('at addr floors tall mat wall low sideWall pier trim hood roof win cornice top front side form src general shops out quoin crest sideShop sideTop sideLook column corner attic up second arcade turret signFront'.split(' ')), SHOP = new Set('name kind w wall front pier style door awning sign board blade tower look'.split(' ')), LOOK = new Set('mat wall low sideWall column pier trim hood win cornice floors quoin crest attic up'.split(' '));
// one file per town, each fetched once, with the first tile of its town and with no other
assert.deepEqual(fs.readdirSync(new URL('storefronts/', ASSETS)).sort(), [...towns.keys()].map(t => t + '.json').sort(), 'files and STORE_TILES name the same towns');
{ const asked = [], real = globalThis.fetch; globalThis.fetch = async url => { asked.push(url); return { ok: true, json: async () => ({ url }) }; };
  assert.equal(storefrontsFor(0, 0, 'a/'), null); for (const [name, town] of STORE_TILES) assert.equal((await storefrontsFor(...name.split('_').map(Number), 'a/')).url, 'a/' + storeFile(town));
  assert.deepEqual(asked, [...towns.keys()].map(t => 'a/' + storeFile(t))); globalThis.fetch = real; }
const COLOURS = ['wall', 'low', 'sideWall', 'pier', 'trim', 'hood', 'roof', 'board', 'quoin', 'crest', 'column'], hex = /^#[0-9a-f]{3}([0-9a-f]{3})?$/i;
for (const data of towns.values()) assert.doesNotMatch(JSON.stringify(data.buildings), /logo|brand|trademark|https?:|www\.|\.(png|jpe?g|svg|webp)/i, 'no logos, brands, links or pictures');
let named = 0; const sideShops = b => [b.sideShop || [], b.second?.shops || []].flat().filter(Boolean);
for (const data of towns.values()) for (const b of data.buildings) {
  for (const k of Object.keys(b)) assert(FIELDS.has(k), `${b.addr}: field ${k}`);
  assert(b.general || b.src.some(s => /^[nvmeNVMSA]/.test(s)), `${b.addr}: a look needs a source, or general`);
  for (const s of b.src) assert(data.sources[s] || data.sources[s[0]], `${b.addr}: unknown source ${s}`);
  for (const o of [b, ...(b.shops || []), ...(b.shops || []).map(s => s.look || {}), ...sideShops(b), ...sideShops(b).map(s => s.look || {})]) for (const k of COLOURS) if (o[k] != null) assert.match(o[k], hex, `${b.addr}: ${k}`);
  if (b.second) assert.deepEqual(Object.keys(b.second).filter(k => !['front', 'shops', 'top'].includes(k)), [], `${b.addr}: second`);
  for (const s of [...(b.shops || []), ...sideShops(b)]) {
    for (const k of Object.keys(s)) assert(SHOP.has(k), `${b.addr}: shop field ${k}`); for (const k of Object.keys(s.look || {})) assert(LOOK.has(k), `${b.addr}: look field ${k}`);
    if (!s.name) continue; named++;
    assert(s.name === s.name.trim() && s.name.length <= 36 && !/\s\s|\d{5}|\bllc\b|\binc\b/i.test(s.name), `not clean: "${s.name}"`);
    for (const ch of s.name) assert(ch === ' ' || GLYPHS.includes(ch), `"${s.name}": the signs have no "${ch}"`);
  }
}
// ---- on the map
const HEAD = 2.3, seen = new Map(), worst = { low: 0, tris: 0 }, course = races.challenges || races; let letters = 0, stood = 0;
for (const [name, town] of STORE_TILES) {
  const data = towns.get(town), td = await loadTile(name), roads = roadContext(td.renderRoads), street = streetGrid(td.renderRoads), posts = [], s = signs.tiles[name]?.s || []; let here = 0;
  for (let i = 0; i < s.length; i += 7) posts.push([s[i + 1], s[i + 2]]);
  assert.equal(applyStorefronts({ ...td, buildings: td.buildings.map(b => ({ ...b })) }, data), td.buildings.filter(b => b.store).length, 'one entry to a building');
  for (const b of td.buildings) {
    if (!b.store) continue; here++; const { addr } = b.store; assert(!seen.has(addr), `${addr} stands twice`); seen.set(addr, name);
    const plan = planFootprint(b, roads), floor = floorOf(plan.parts[0].pts, td.terrainAt), draw = bare => { const m = townMeshes(plan.parts), names = drawTown(plan, m, floor, td.terrainAt, street, undefined, bare); return { m, names }; };
    const { m, names } = draw(false), shell = draw(true).m; assert(m.p.every(Number.isFinite) && m.distant.p.every(Number.isFinite), addr); worst.tris = Math.max(worst.tris, m.indices.length / 3);
    const want = [...(b.store.shops || []), ...sideShops(b.store)].filter(q => q.name); letters += names.length;
    for (const q of want) assert(names.some(n => n.lines.join(' ') === q.name || n.lines.length > 1 && n.lines.join(' ') === q.name), `${addr}: ${q.name} has no sign`);
    if (b.store.form !== 'house') assert(Math.abs(plan.parts[0].h - storeHeight(b.store)) < 1e-9 && drawnTop(planRoofs(plan, floor, street)) >= floor + plan.top, addr);
    const wallsAt = edges(b.pts), off = (x, z) => inPoly(b.pts, x, z) ? 0 : Math.min(...wallsAt.map(e => { const u = Math.max(0, Math.min(e.L, (x - e.p[0]) * e.ux + (z - e.p[1]) * e.uz)); return Math.hypot(x - e.p[0] - e.ux * u, z - e.p[1] - e.uz * u); }));
    const each = (p, from, f) => { for (let i = from; i < p.length; i += 3) f(p[i], p[i + 1] - td.terrainAt(p[i], p[i + 2]), p[i + 2]); };
    if (b.store.form !== 'house') each(shell.p, 0, (x, up, z) => { const o = off(x, z); if (o > .2 && up < HEAD) { worst.low++; assert.fail(`${addr}: something sticks out ${o.toFixed(2)} m at ${up.toFixed(2)} m`); } });
    // furniture is drawn last: whatever comes after the bare building
    each(m.p, b.store.form === 'house' ? m.p.length : shell.p.length, (x, up, z) => {
      const g = street(x, z); stood++;
      assert(g.gap + g.walk > .02, `${addr}: ${up.toFixed(1)} m up, ${(-g.gap - g.walk).toFixed(2)} m over the road`);
      if (up > 2.3) return;
      assert(g.gap > 0, `${addr}: on the walking line by ${(-g.gap).toFixed(2)} m`);
      for (const [px, pz] of posts) assert(Math.hypot(px - x, pz - z) > .25, `${addr}: at a road sign`);
      for (const r of course) for (const q of r.track || []) if (Math.abs(q[0] - x) < 30 && Math.abs(q[1] - z) < 30) assert(Math.hypot(q[0] - x, q[1] - z) > q[2], `${addr}: on the course of ${r.id}`);
    });
  }
  assert(here, `STORE_TILES names ${name}, which has none`); if (v) console.log(name, here);
}
const all = [...towns.values()].flatMap(d => d.buildings), lost = all.filter(b => !seen.has(b.addr)); assert.equal(lost.length, 0, 'no building for ' + lost.map(b => b.addr).join(', '));
console.log(`${seen.size} buildings, ${named} names, ${letters} signs, ${all.filter(b => b.general).length} general, largest ${worst.tris} triangles, ${stood} furniture corners clear`);
console.log('PASS storefronts: data, places, names, head room, furniture');
