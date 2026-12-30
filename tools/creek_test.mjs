// Load the committed tile. Compare ground above the culvert with the original
// road, then drive a stock car across the channel and along the road.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { tileMeshes, restoreGeometry, restoreRoad } from '../game/src/tilemeshes.js';
import { makeWorld, makeTileData } from '../game/src/data.js';
import { readTileData } from '../game/src/tilepack.js';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { Bike } from '../game/src/bike.js';
import { meshGround } from '../game/src/meshground.js';
import { Jet } from '../game/src/jet.js';

// Independent stations from the approved survey of Tindle Creek.
const line = [
  [-166,-5472.9,-853.3,90.764], [-129,-5449.55,-824.46,90.68], [-86,-5428.56,-786.59,90.55],
  [-37,-5428.95,-737.43,90.42], [-16,-5421.6,-712.1,90.34],
  [0,-5405.73,-709.6,90.29], [16,-5389.9,-707.1,90.24],
  [29,-5380.8,-696,90.08], [85,-5373.87,-641.21,89.56], [102,-5378.13,-625.32,89.48],
  [130,-5370.84,-597.22,89.36], [166,-5353.6,-566.2,89.279],
];
const mix = (a,b,t) => a + t*(b-a);
function along(s, k) {
  let i = 1;
  while (i < line.length-1 && s > line[i][0]) i++;
  const a = line[i-1], b = line[i];
  return mix(a[k], b[k], (s-a[0])/(b[0]-a[0]));
}
// Smooth the sharp survey corners before offsetting. Keep the barrel straight.
function smoothed(s, k) {
  let v = 0, n = 0;
  for (let i = -18; i <= 18; i++) {
    const w = Math.exp(-i*i/128);
    v += w*along(s+i,k); n += w;
  }
  return v/n;
}
function centre(s,k) {
  const sign=Math.sign(s), u=Math.abs(s), axis=k===1 ? .989 : .148;
  const start=k===1 ? -5405.73 : -709.6;
  if (u<=9) return start+axis*s;
  if (u>=42) return smoothed(s,k);
  // Ease into the straight pipe with room for both offset banks. The end
  // tangents follow the pipe and the surveyed course respectively.
  const a=start+axis*sign*9, b=a+axis*sign*(sign<0 ? 17.5:15), d=smoothed(sign*42,k);
  const c=d-38*(smoothed(sign*42.1,k)-smoothed(sign*41.9,k));
  const t=(u-9)/33, v=1-t;
  return v*v*v*a+3*v*v*t*b+3*v*t*t*c+t*t*t*d;
}
function section(s) {
  const x = centre(s,1), z = centre(s,2), y = along(s,3);
  const u = centre(s+.1,1)-centre(s-.1,1), v = centre(s+.1,2)-centre(s-.1,2), l = Math.hypot(u,v);
  return { s, x, z, y, u:u/l, v:v/l, point: (d,h) => [x-v/l*d, y+h, z+u/l*d] };
}

const timeout = setTimeout(() => { throw new Error('Creek test timed out'); }, 30000);
timeout.unref();
const W = JSON.parse(fs.readFileSync('game/assets/world.json'));
const data = await readTileData(async f => {
  const b = fs.readFileSync('game/assets/tiles/-3_0/'+f);
  return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
},W.packed);
const load = () => makeTileData(W,-3,0,structuredClone(data));
// The stored height field and road overlays are immutable. Compare the dry
// road run to those original triangles, with their original gradient.
const original=load();
original.terrainAt=meshGround(original);
original.heightAt=(x,z,y)=>Math.max(original.terrainAt(x,z),original.overlayAt(x,z,y));
original.deckNormal=()=>false;

function drive(world,street,bike=false) {
  const car=bike ? new Bike(world) : new Car(world,{...TUNING_DEFAULTS});
  const cross = section(street ? 0 : -67);
  const point = d => cross.point(d,0);
  const [x,,z]=point(-14), end=point(14), yaw=Math.atan2(end[0]-x,end[2]-z);
  car.reset(x,z,yaw);
  const input={throttle:.32,brake:0,steer:0,handbrake:false,lean:false};
  if (process.env.V && !street) console.log('profile',Array.from({length:29},(_,n)=>{
    const [x,,z]=point(n-14);
    return world.heightAt(x,z).toFixed(2);
  }).join(' '));
  let entered=false, left=false, vy=0, step=0, before=car.pos.y, gap=0, maxGap=0, speed=0;
  for (let i=0;i<1200;i++) {
    // Keep a modest crossing speed even on the downhill approach.
    if (!street) input.throttle=bike ? .85 : Math.min(.32,Math.max(0,(6-car.vel.length())*.25));
    car.step(1/120,input);
    if (i>90) {
      gap=car.grounded ? 0 : gap+1;
      maxGap=Math.max(maxGap,gap);
      speed=Math.max(speed,car.vel.length()*3.6);
    }
    const {x:px,y,z:pz}=car.pos;
    assert(Number.isFinite(px+y+pz+car.vel.length()));
    const wet=world.waterLevelAt(px,pz)>-Infinity;
    if (wet) entered=true;
    else if (entered) left=true;
    if (i>90) vy=Math.max(vy,Math.abs(car.vel.y));
    step=Math.max(step,Math.abs(y-before)); before=y;
    if ((px-x)*Math.sin(yaw)+(pz-z)*Math.cos(yaw)>28) {
      assert(street ? !entered && vy<.7 : entered && left && !wet);
      assert(step<.12);
      return { peakKmh:+speed.toFixed(1), vertical:+vy.toFixed(3), step:+step.toFixed(3), airborneMs:Math.round(1000*maxGap/120) };
    }
  }
  assert.fail((bike ? 'bike' : 'car')+' stopped before the far bank');
}
{
  const t=performance.now(), td=load(), world=makeWorld(W);
  const ms=performance.now()-t;
  const tiles=tileMeshes(td,W,{x:-5406,z:-710});
  let part;
  do { part=tiles.next(); } while (!part.done);
  const pack=part.value;
  const mat=new THREE.MeshLambertMaterial({side:THREE.DoubleSide});
  const mesh=geo=>new THREE.Mesh(restoreGeometry(geo),mat);
  const roads=[];
  for (const road of pack.roads) {
    const object=restoreRoad(road,mat);
    object.updateMatrixWorld();
    object.traverse(o=>{ if (o.isMesh) roads.push(o); });
  }
  world.add(td);
  const patch=mesh(pack.chunks.find(c=>c.cx===-5250 && c.cz===-750).levels[0]);
  const objects=mesh(pack.banks.find(b=>Math.abs(b.center[0]+5406)<2 && Math.abs(b.center[2]+710)<2).near);
  const sheet=mesh(pack.water);
  const crossing=td.channel.pipes.find(p=>Math.abs(p[0]+5406)<2);
  const ray=new THREE.Raycaster(); ray.ray.direction.set(0,-1,0);
  let error=0, checks=0;
  // Probe the actual triangles with a ray, independent of the spatial grid.
  for (const s of [-143,-90,-67,-24,-13,-9,0,9,12,24,38,68,130,150]) {
    const q=section(s+.17);
    for (let i=-16;i<=16;i++) {
      const [x,,z]=q.point(i*.81+.03,0);
      ray.ray.origin.set(x,120,z);
      if (Math.abs(s)<8 && Math.abs(i)<=4) continue; // the headwall carries the road
      const drawn=ray.intersectObject(patch,false)[0].point.y;
      if (process.env.V && Math.abs(td.terrainAt(x,z)-drawn)>.002) console.log("mismatch",s,i,drawn,td.terrainAt(x,z));
      error=Math.max(error,Math.abs(td.terrainAt(x,z)-drawn)); checks++;
      const level=ray.intersectObject(sheet,false)[0]?.point.y ?? -Infinity;
      if (level>drawn+.001) assert(Math.abs(td.waterLevelAt(x,z)-level)<.001);
      else if (level<drawn-.001) assert.equal(td.waterLevelAt(x,z),-Infinity);
    }
  }
  console.log('ray checks',checks,'max terrain error m',error.toFixed(5));
  assert(error<.005);
  for (const d of [-.55,0,.55]) for (const sign of [-1,1]) {
    const a=section(-9*sign).point(d,.35), b=section(9*sign).point(d,.35);
    ray.ray.origin.fromArray(a);
    ray.ray.direction.fromArray(b).sub(ray.ray.origin).normalize();
    ray.far=18;
    const hit=ray.intersectObjects([patch,objects,...roads],false)[0];
    assert(!hit,'obstruction inside pipe at '+hit?.point.toArray());
  }
  assert(crossing[5]-.55-crossing[6]>1.7);
  let dry=0, up=0, last=Infinity, bump=0, depth=0;
  for (let i=-1650;i<=1650;i++) {
    const {x,z}=section(i/10), h=td.waterLevelAt(x,z);
    if (h===-Infinity) { if(Math.abs(i)>80) { dry++; if (process.env.V) console.log("dry",i) }; continue; }
    if (process.env.V && h>last+.001) console.log("up",i,h,last); up=Math.max(up,h-last); last=h;
    depth=Math.max(depth,h-td.heightAt(x,z));
  }
  for (let i=-60;i<=60;i++) for (let j=-16;j<=16;j++) {
    const [x,,z]=section(j*.25).point(i*.25,0);
    assert.equal(td.waterLevelAt(x,z),-Infinity);
    bump=Math.max(bump,Math.abs(td.heightAt(x,z)-original.heightAt(x,z)));
  }
  console.log('build ms',ms.toFixed(1),'dry samples',dry,'max uphill',up.toFixed(4),'depth',depth.toFixed(2),'road delta',bump.toFixed(5));
  const base=makeWorld(W);
  base.add(original);
  const street=drive(world,true);
  assert.deepEqual(street,drive(base,true),'road crossing should drive exactly as before');
  console.log('street',street,'bank',drive(world,false));
  console.log('bike',drive(world,false,true));
  assert(bump<.001 && dry===0 && up<.001);
  // A moving aircraft's wheels on the open South Yamhill surface hit water.
  const river=await readTileData(async f=>new Uint8Array(fs.readFileSync('game/assets/tiles/2_1/'+f)).buffer,W.packed);
  world.add(makeTileData(W,2,1,river));
  const jet=new Jet(world);
  jet.reset(3694,1350,0); jet.v=10;
  jet.step(1/120,{throttle:0,brake:0,steer:0,pitch:0,roll:0,yaw:0});
  assert.equal(jet.crashReason,'water');
  console.log('aircraft',jet.crashReason);
}
