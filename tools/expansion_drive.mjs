// YR_ASSETS=<staging> node tools/expansion_drive.mjs, through the heavy gate.
// Compare the two independent tile queries, then drive the shipped west edge.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeTileData, makeWorld } from '../game/src/data.js';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { readTileData } from '../game/src/tilepack.js';

const assets = process.env.YR_ASSETS, W = JSON.parse(fs.readFileSync(assets+'/world.json'));
const world = makeWorld(W), edge = -15000, results = [];
const controls = { throttle: 0, brake: 0, steer: 0, handbrake: false };
const dt = 1/120;
let roads = 0, maxStep = 0, maxWidth = 0, maxGrade = 0, wet = 0;
function drive(route, direction) {
  const car = new Car(world, { ...TUNING_DEFAULTS });
  car.wind = null;
  const path = direction > 0 ? route : route.toReversed();
  const start = path.findIndex(([x]) => direction*(x-edge) > -33);
  const [x, z] = path[start], [x1, z1] = path[start+1];
  car.reset(x, z, Math.atan2(x1-x, z1-z));
  for (let i=0; i<120; ++i) car.step(dt, controls);
  const accel = [0, 0], speed = [], surfaces = new Set();
  let target = start, air = 0;
  for (let i=0; i<900; i++) {
    const s = direction*(car.pos.x-edge);
    if (s > 20) break;
    while (target < path.length-1 && Math.hypot(path[target][0]-car.pos.x, path[target][1]-car.pos.z) < 8) ++target;
    const [tx, tz] = path[target], q = car.quat;
    const d = Math.atan2(tx-car.pos.x, tz-car.pos.z) - Math.atan2(2*(q.x*q.z+q.w*q.y), 1-2*(q.x*q.x+q.y*q.y));
    const steer = Math.max(-1, Math.min(1, -2.5*Math.atan2(Math.sin(d), Math.cos(d))));
    const vy = car.vel.y;
    car.step(dt, { ...controls, steer, throttle: Math.max(0, Math.min(1, (16.7-car.vel.length())*.5)) });
    assert(Number.isFinite(car.pos.y) && 1-2*(q.x*q.x+q.z*q.z) > .5);
    if (Math.abs(s) < 18) {
      const k = Math.abs(s) < 3 ? 0 : 1;
      accel[k] = Math.max(accel[k], Math.abs(car.vel.y-vy)/dt);
      surfaces.add(world.surfaceAt(car.pos.x, car.pos.z));
      if (!k) {
        speed.push(car.vel.length()*3.6);
        if (!car.grounded) air++;
      }
    }
  }
  assert(direction*(car.pos.x-edge) >= 20 && speed.length && !air && [...surfaces].every(v=>v===3 || v===4));
  return { direction, kmh: Math.round(Math.min(...speed)), air, peakVerticalMS2: accel.map(x=>+x.toFixed(3)) };
}

for (let tz=-6; tz<=1; ++tz) {
  const [west, east] = await Promise.all([-8,-7].map(async tx=>{
    const data = await readTileData(async file => {
      const b = fs.readFileSync(assets+'/tiles/'+tx+'_'+tz+'/'+file);
      return b.buffer.slice(b.byteOffset, b.byteOffset+b.byteLength);
    }, W.packed);
    const tile = makeTileData(W, tx, tz, data);
    world.add(tile);
    return { tile, paths: data.tile.paths };
  }));
  for (let sample=0; sample<20000; ++sample) {
    const z=tz*2000-1000+sample/10;
    const a = west.tile.waterLevelAt(edge,z), b = east.tile.waterLevelAt(edge,z);
    assert.equal(a,b);
    if (Number.isFinite(a)) wet++;
    const sw=west.tile.surfaceAt(edge,z), se=east.tile.surfaceAt(edge,z);
    const road = s => s===3 || s===4;
    if (road(sw) || road(se)) {
      if (sw!==se) maxWidth++;
      const step = Math.abs(west.tile.heightAt(edge,z)-east.tile.heightAt(edge,z));
      if (step>=.01 || sw!==se) console.error('Mismatch', z, step, sw, se);
      maxStep = Math.max(maxStep,step);
    }
  }
  for (const p of east.paths) for (const i of [0,-1]) {
    if (p.pts.at(i)[0] !== edge) continue;
    const z = p.pts.at(i)[1];
    const q = west.paths.find(q=>[q.pts[0],q.pts.at(-1)].some(([x,v])=>x===edge && v===z));
    assert(q && q.kind===p.kind && q.w===p.w);
    const j = q.pts[0][0] === edge && q.pts[0][1] === z ? 0 : -1;
    assert.deepEqual(q.yc.at(j),p.yc.at(i));
    roads++;
    const westPoints = j===0 ? q.pts.toReversed() : q.pts;
    const eastPoints = i===0 ? p.pts : p.pts.toReversed();
    const route = [...westPoints.slice(0,-1), ...eastPoints];
    const grade = pts => (pts.yc[1][0]-pts.yc[0][0])/Math.hypot(pts.pts[1][0]-pts.pts[0][0],pts.pts[1][1]-pts.pts[0][1]);
    const slope = (r,k)=> k===0 ? grade(r) : -grade({yc:r.yc.slice(-2),pts:r.pts.slice(-2)});
    maxGrade = Math.max(maxGrade,Math.abs(slope(q,j)+slope(p,i)));
    if ([-7921.22, -6514.14, -8697.07, -109.88, -7181.84, -894.34].includes(z)) {
      for (const direction of [1,-1]) results.push({z, ...drive(route,direction)});
    }
  }
}
console.log(JSON.stringify({roads,maxStep,maxGrade,widthSampleDisagreements:maxWidth,wet,results},null,2));
assert(roads>=3 && results.length>=6 && maxStep<.01 && !maxWidth);
// Compare peaks within 3 m with the adjacent 15 m on the same run.
const smooth = new Set(results.filter(({peakVerticalMS2: [seam, nearby]}) => seam <= nearby).map(r=>r.z));
for (const {z, peakVerticalMS2: [seam, nearby]} of results) if (seam > nearby) smooth.delete(z);
assert(smooth.size >= 3, 'need at least three smooth crossings in both directions');
