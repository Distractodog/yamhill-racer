// A cuts.json from expansion_join identifies the neighbours, never their heights.
// Read those from the assembled tile packs using the game decoder and road queries.
import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { buildJunctions, buildRoads, drawnJunctions } from '../game/src/roads.js';
import { makeTileData } from '../game/src/data.js';
import { decodeTile, loadTile, W } from './lib/disktile.mjs';

const old = new Set(JSON.parse(fs.readFileSync(process.env.YR_BASE ? process.env.YR_BASE + '/world.json' : new URL('../game/assets/world.json', import.meta.url))).tiles.map(String));
const cuts = JSON.parse(fs.readFileSync(process.argv.slice(2).find(a => !a.startsWith('--')) || process.env.YR_ASSETS + '.regions/cuts.json'));
const groups = {}, worst = [], faults = [];
const cache = new Map();
// --no-sidewalks: a second look at the roads alone. Tells a gap in a sidewalk corner from one in a road.
// It does not replace the full check.
const bare = process.argv.includes('--no-sidewalks');
async function bareTile(key) {
  const data = await decodeTile(key);
  for (const p of [...data.tile.paths, ...data.tile.physPaths]) delete p.sidewalk;
  return data;
}
async function tile(coords) {
  const key = coords.join('_');
  if (!cache.has(key)) {
    if (cache.size >= 4) cache.delete(cache.keys().next().value);
    cache.set(key, bare ? makeTileData(W,...coords,await bareTile(key)) : await loadTile(key));
  }
  return cache.get(key);
}

function ends(t, axis, cut) {
  const list = [];
  for (const r of t.renderRoads) for (const i of [0,r.n-1]) {
    if (r[axis][i] === cut) list.push({r, i, x:r.x[i], z:r.z[i]});
  }
  return list;
}

// A duplicate clip vertex has a zero normal. The connector then lives
// in the new tile's junctions. Cast through the open sector, excluding
// points that are already over either of the strips.
const material = new THREE.MeshBasicMaterial();
let tips = 0, rays = 0;
function tip(a, b, r, i, s, j) {
  if ((r.lx[i] || r.lz[i]) && (s.lx[j] || s.lz[j])) return;
  tips++;
  const x = r.x[i], z = r.z[i];
  const fans = a.renderJunctions.filter(f => f.c[0] === x && f.c[1] === z);
  const join = buildJunctions(drawnJunctions(a.renderRoads,fans),material,false);
  const strips = [r,s].map((road,k) =>
    buildRoads(k ? b : a,material,[{r:road,a:0,b:road.n-1}]));
  function normal(road,k) {
    const dir = k ? -1 : 1;
    while (!road.lx[k] && !road.lz[k]) {
      k += dir;
      assert(k >= 0 && k < road.n, 'zero length road');
    }
    return [road.lx[k]*dir,road.lz[k]*dir];
  }
  const [ux,uz] = normal(r,i), [vx,vz] = normal(s,j);
  const side = Math.sign(ux*vz-vx*uz);
  if (!side) return;
  for (const t of [.15,.3,.5,.7,.85]) for (const f of [.1,.25,.5,.75,.95]) {
    const offset = side*r.hw*f;
    const origin = new THREE.Vector3(x+offset*(t*ux-(1-t)*vx),r.y[i]+5,z+offset*(t*uz-(1-t)*vz));
    const ray = new THREE.Raycaster(origin,new THREE.Vector3(0,-1,0));
    if (ray.intersectObjects(strips).length) continue;
    rays++;
    if (!ray.intersectObject(join).length) faults.push(['open sector',x,z]);
  }
}

// Intersect each padded centreline separately. Use a common direction for
// cross slope, so roads stored in opposite orders still compare left to left.
function section(t, axis, end) {
  const across = axis === 'x' ? 'z' : 'x';
  let best;
  for (const r of t.roads) {
    if (r.kind !== end.r.kind || r.hw !== end.r.hw) continue;
    const d = r[axis], v = r[across];
    for (let i = 1; i < r.n; i++) {
      if (d[i] === d[i-1]) continue;
      const u = (end[axis]-d[i-1])/(d[i]-d[i-1]);
      if (u < 0 || u > 1) continue;
      const lerp = a => a[i-1]+u*(a[i]-a[i-1]);
      const error = Math.abs(lerp(v)-end[across]);
      if (!best || error < best.error) {
        best = { error, y:lerp(r.y), slope:lerp(r.c)*Math.sign(d[i]-d[i-1]) };
      }
    }
  }
  return best;
}

// A road which only lends its outside edge to the other tile has no cut
// endpoints. Verify its padded centre samples in the visible tile against
// drawn segments, even when the winning collision surface is a junction.
function grazing(t, peer, axis, cut, group) {
  const across = axis === 'x' ? 'z' : 'x';
  const inside = Math.sign(t['t'+axis]*2000-cut);
  const centre = t['t'+across]*2000;
  for (const r of peer.roads) {
    if (r[axis].some(d => (d-cut)*inside <= 0)) continue;
    const near = [];
    for (let i = 0; i < r.n; i++) {
      if (Math.abs(r[axis][i]-cut) <= r.hw+1 && Math.abs(r[across][i]-centre) <= 1000) near.push(i);
    }
    if (!near.length) continue;
    group.grazes++;
    const paths = t.renderRoads.filter(s => s.kind === r.kind && s.hw === r.hw);
    for (const i of near) {
      const x = r.x[i], z = r.z[i];
      let dist = Infinity, step = Infinity;
      for (const s of paths) for (let j = 1; j < s.n; j++) {
        const u = x-s.x[j-1], v = z-s.z[j-1];
        if (Math.abs(u)>2 || Math.abs(v)>2) continue;
        const dx = s.x[j]-s.x[j-1], dz = s.z[j]-s.z[j-1];
        const k = Math.min(1,Math.max(0,(u*dx+v*dz)/(dx*dx+dz*dz || 1)));
        const distance = Math.hypot(u-k*dx,v-k*dz);
        if (distance >= dist) continue;
        dist = distance;
        const height = s.y[j-1]+k*(s.y[j]-s.y[j-1]);
        const sign = s.lx[j]*r.lx[i]+s.lz[j]*r.lz[i] < 0 ? -1 : 1;
        const cross = sign*(s.c[j-1]+k*(s.c[j]-s.c[j-1]));
        step = Math.abs(height-r.y[i])+r.hw*Math.abs(cross-r.c[i]);
      }
      group.grazeHeight = Math.max(group.grazeHeight,step);
      if (step > .02) faults.push(['grazing profile',x,z,step]);
      if (dist > .02) {
        group.missing++;
        faults.push(['missing drawing',x,z,dist]);
        break;
      }
    }
  }
}

// Shipped outer edges can contain tiny loops which never led to another
// road. Verify their identities in the pack and check that the new ground
// is clear. Rebuild the reference without just those strips so a missing
// continuation underneath one would still fail the sweep.
async function continuing(a, owner, review, axis, cut) {
  // tools/repair_borders.py takes such strips out of the finished tile for good. Then nothing is left to retire.
  const same = (r,cls,first,last) => r.osm === cls && r.x[0] === first[0] && r.z[0] === first[1] && r.x.at(-1) === last[0] && r.z.at(-1) === last[1];
  const omitted = review.filter(([tag]) => tag === 'omitted scrap');
  const scraps = omitted.filter(([,cls,first,last]) => owner.roads.some(r => same(r,cls,first,last)));
  if (scraps.length < omitted.length) {
    assert(!scraps.length, 'Only some of the retired strips are gone from '+[owner.tx,owner.tz]);
    for (const [,cls,first,last] of omitted) console.log('Repaired: no fragment',cls,first,last);
  }
  if (!scraps.length) return owner;
  const coords = [owner.tx,owner.tz];
  assert(old.has(String(coords)), 'Only a shipped edge can have retired strips');
  const data = await (bare ? bareTile : decodeTile)(coords.join('_'));
  const phys = new Set(), drawn = new Set();
  const sign = Math.sign(a['t'+axis]*2000-cut);
  // Another fragment folded over the same spot may be closed off properly. Its ends are checked against the ground below.
  const tips = review.filter(([tag]) => tag === 'road end').flatMap(([,,...points]) => points);
  const ending = s => tips.some(q => [0,s.n-1].some(i => Math.hypot(s.x[i]-q[0],s.z[i]-q[1]) < .02));
  const closed = a.roads.filter(ending);
  for (const [,cls,first,last,index,clips,source] of scraps) {
    const r = owner.roads[index];
    // A road that wandered off its course in the old margin: the piece it broke off from must go on in the new tile.
    const replaced = [];
    if (source !== undefined) {
      const s = owner.roads[source];
      assert(s.osm === cls && s.hw === r.hw && s[axis].some(v => (v-cut)*sign < 0), 'Fragment without its crossing road');
      const [x,z] = [[s.x[0],s.z[0]],[s.x.at(-1),s.z.at(-1)]].find(q => [first,last].some(p => Math.hypot(p[0]-q[0],p[1]-q[1]) < r.hw));
      replaced.push(...a.roads.filter(q => q.osm === cls && q.hw === r.hw && q.x.some((v,i) => Math.hypot(v-x,q.z[i]-z) < r.hw)));
      assert.equal(replaced.length,1,'Fragment without one continuing road');
    }
    const covered = [...closed,...replaced];
    assert(!phys.has(index) && r.osm === cls && r.s.at(-1) < 40 && !r.bridge && !r.widen);
    assert.deepEqual([r.x[0],r.z[0]],first);
    assert.deepEqual([r.x.at(-1),r.z.at(-1)],last);
    assert([0,r.n-1].every(i => (r[axis][i]-cut)*sign >= 0));
    assert(r[axis].every(v => (v-cut)*sign >= -r.hw));
    phys.add(index);
    for (const k of clips) {
      const s = owner.renderRoads[k];
      assert(!drawn.has(k) && s.osm === cls && s[axis][0] === cut && s[axis].at(-1) === cut);
      assert(s.x.every((x,i) => r.x.some((v,j) => Math.hypot(x-v,s.z[i]-r.z[j]) < 1)));
      assert(!a.renderJunctions.some(j => [0,s.n-1].some(i => j.c[0] === s.x[i] && j.c[1] === s.z[i])),
        'Junction cap on retired strip');
      drawn.add(k);
    }
    for (let i = 0; i < r.n; i++) {
      if ((r[axis][i]-cut)*sign < 0) continue;
      const x = r.x[i], z = r.z[i];
      if (covered.some(s => s.x.some((v,j) => Math.hypot(v-x,s.z[j]-z) < s.hw))) continue;
      assert(!Number.isFinite(a.overlayAt(x,z)), 'Collision on retired strip at '+[x,z]);
      assert(!a.renderRoads.some(s => !ending(s) && s.x.some((v,j) => Math.hypot(v-x,s.z[j]-z) < r.hw)),
        'Drawing on retired strip at '+[x,z]);
    }
    console.log('Shipped fragment',cls,first,last,clips.length*2,'fixed ends');
  }
  data.tile.physPaths = data.tile.physPaths.filter((_,i) => !phys.has(i));
  data.tile.paths = data.tile.paths.filter((_,i) => !drawn.has(i));
  return makeTileData(W,...coords,data);
}

for (const {tile:coords, neighbour, review} of cuts) {
  const a = await tile(coords), owner = await tile(neighbour);
  const axis = a.tx === owner.tx ? 'z' : 'x', cut = (a['t'+axis]+owner['t'+axis])*1000;
  const b = await continuing(a,owner,review,axis,cut);
  const type = old.has(String(neighbour)) ? 'shipped' : 'region';
  const group = groups[type] ??= { seams:0, crossings:0, grazes:0, unpaired:0, missing:0, gaps:0,
    drawn:0, centre:0, left:0, right:0, surface:0, grazeHeight:0 };
  group.seams++;
  for (const [tag,cls,...points] of review) {
    if (tag !== 'road end') continue;
    for (const [x,z] of points) {
      const r = a.renderRoads.find(r => r.osm === cls && [0,r.n-1].some(i => r.x[i] === x && r.z[i] === z));
      assert(r, `Missing road end at ${x},${z}`);
      const i = r.x[0] === x && r.z[0] === z ? 0 : r.n-1;
      const diff = Math.max(...[-r.hw,0,r.hw].map(o =>
        Math.abs(r.y[i]+r.c[i]*o-a.terrainAt(x+r.lx[i]*o,z+r.lz[i]*o))));
      console.log('Road end',cls,x,z,'max ground difference',diff);
      if (diff > .02) faults.push(['road end',x,z,diff]);
    }
  }
  const targets = ends(b,axis,cut);
  for (const e of ends(a,axis,cut)) {
    const {r,i,x,z} = e;
    const k = targets.findIndex(f => f.x === x && f.z === z && f.r.kind === r.kind && f.r.hw === r.hw);
    if (k < 0) {
      faults.push(['unpaired',x,z]);
      group.unpaired++;
      continue;
    }
    const [{r:s,i:j}] = targets.splice(k,1);
    tip(a,b,r,i,s,j);
    const flip = !!i === !!j ? -1 : 1;
    const p = section(a,axis,e), q = section(b,axis,e);
    if (!p || !q || Math.max(p.error,q.error) > .1) {
      group.gaps++;
      faults.push(['no collision strip',x,z,p,q]);
      continue;
    }
    group.crossings++;
    let peak = 0;
    for (const [key,off] of [['left',r.hw],['centre',0],['right',-r.hw]]) {
      const drawn = Math.abs(r.y[i]-s.y[j]+(r.c[i]-flip*s.c[j])*off);
      const delta = Math.abs(p.y-q.y+(p.slope-q.slope)*off);
      group[key] = Math.max(group[key],delta);
      group.drawn = Math.max(group.drawn,drawn);
      peak = Math.max(peak,drawn,delta);
    }
    worst.push([peak,x,z,type,'crossing']);
    if (peak > .02) faults.push(['crossing step',x,z,peak,coords,neighbour]);
  }
  group.unpaired += targets.length;
  for (const f of targets) faults.push(['unpaired',f.x,f.z]);
  grazing(a,b,axis,cut,group);
  grazing(b,a,axis,cut,group);
  // Scan the entire cut at 5 cm, including junctions, sidewalks, road
  // edges at oblique angles and places without centreline crossings.
  const centre = (axis === 'x' ? a.tz : a.tx)*2000;
  let max = -1, point, gap = false, fixed = 0, step = 0, where;
  for (let i = -20000; i <= 20000; i++) {
    const u = centre+i/20, x = axis === 'x' ? cut : u, z = axis === 'x' ? u : cut;
    const p = a.overlayAt(x,z), q = b.overlayAt(x,z);
    if (b !== owner && owner.overlayAt(x,z) !== q) {
      fixed++;
      assert(!Number.isFinite(q), 'Retired strip overlaps continuing road at '+[x,z]);
      const diff = Math.abs(owner.heightAt(x,z)-a.heightAt(x,z));
      if (diff > step) { step = diff; where = [x,z]; }
    }
    if (Number.isFinite(p) !== Number.isFinite(q)) {
      if (!gap) { faults.push(['one-sided collision',x,z,p,q,coords,neighbour]); group.gaps++; }
      gap = true;
      continue;
    }
    gap = false;
    const d = Math.abs(p-q);
    if (d > max) { max = d; point = [x,z]; }
  }
  if (b !== owner) console.log(coords,'fixed-only samples at 5 cm',fixed,'max step to ground',step,where);
  group.surface = Math.max(group.surface,max);
  if (point) worst.push([max,...point,type,'surface']);
  if (max > .02) faults.push(['surface step',...point,max,coords,neighbour]);
}
console.log(tips,'duplicate clips,',rays,'rays through open sectors');
console.table(groups);
console.table(worst.sort((a,b) => b[0]-a[0]).slice(0,10));
for (const f of faults) console.log(JSON.stringify(f));
assert(cuts.length, 'no cuts to check: these squares touch no other region and no finished square');
assert(worst.length, 'no road crosses the cuts: nothing was checked');
assert(!faults.length && worst[0][0] <= .02, 'road discontinuities');
