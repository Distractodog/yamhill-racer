// Load the committed tile. Compare ground above the culvert with the original
// road, then drive a stock car across the channel and along the road.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import * as THREE from 'three';
import { tileMeshes, restoreGeometry, restoreRoad } from '../game/src/tilemeshes.js';
import { makeWorld, makeTileData } from '../game/src/data.js';
import { readTileData } from '../game/src/tilepack.js';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { prepare, section } from '../game/src/creek.js';

const timeout = setTimeout(() => { throw new Error('Creek test timed out'); }, 30000);
timeout.unref();
const W = JSON.parse(fs.readFileSync('game/assets/world.json'));
const data = await readTileData(async f => {
  const b = fs.readFileSync('game/assets/tiles/-3_0/'+f);
  return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
},W.packed);
const load = () => makeTileData(W,-3,0,structuredClone(data));
const original=load();
function drive(world,street) {
  const car=new Car(world,{...TUNING_DEFAULTS});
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
    if (!street) input.throttle=Math.min(.32,Math.max(0,(6-car.vel.length())*.25));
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
  assert.fail('car stopped before the far bank');
}
{
  const td=load(), world=makeWorld(W), t=performance.now();
  const build=prepare(td);
  let result;
  do { result=build.next(); } while (!result.done);
  const prepareMs=performance.now()-t;
  const tiles=tileMeshes(td,W,{x:-5406,z:-710});
  let part;
  do { part=tiles.next(); } while (!part.done);
  const pack=part.value;
  const out={group:new THREE.Group(),materials:[]}, mat=new THREE.MeshLambertMaterial();
  const start=performance.now();
  result.value.attach(pack,out,[mat,mat,mat,mat],restoreGeometry,mat);
  const ms=performance.now()-start+prepareMs;
  const roads=[];
  for (const road of pack.roads) {
    const object=restoreRoad(road,mat);
    object.updateMatrixWorld();
    object.traverse(o=>{ if (o.isMesh) roads.push(o); });
  }
  world.add(td);
  const [patch,banks,objects,sheet]=out.group.children;
  const ray=new THREE.Raycaster(); ray.ray.direction.set(0,-1,0);
  let error=0, checks=0;
  // Probe the actual triangles with a ray, independent of the spatial grid.
  for (const s of [-143,-90,-67,-24,-13,-9,0,9,12,24,38,68,130,150]) {
    const q=section(s+.17);
    for (let i=-16;i<=16;i++) {
      const [x,,z]=q.point(i*.81+.03,0);
      ray.ray.origin.set(x,120,z);
      const drawn=ray.intersectObjects([banks,patch],false)[0].point.y;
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
    const hit=ray.intersectObjects([patch,banks,objects,...roads],false)[0];
    assert(!hit,'obstruction inside pipe at '+hit?.point.toArray());
  }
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
  assert(bump<.001 && dry===0 && up<.001);
}
