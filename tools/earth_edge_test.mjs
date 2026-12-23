import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { Bike, BIKE } from '../game/src/bike.js';
import { Jet, JET } from '../game/src/jet.js';
import { createEarthMode } from '../game/src/earth/earthmode.js';
import { makeFrame } from '../game/src/earth/geo.js';
import { makeRim } from '../game/src/rim.js';
import { valley } from '../game/src/earth/crossing.js';
const home = {W:{rim:{cx:9000,cz:-5000,r:22500}}, group:new THREE.Group(), heightAt:()=>100,groundAt:()=>100,
  terrainAt:()=>100,loadedAt:()=>true,updateLOD(){},mapContains:()=>true,buildingsNear:()=>[],treesNear(){},
  surfaceAt:()=>3,waterLevelAt:()=>-Infinity,normalAt:(x,z,n)=>n.set(0,1,0),spawn:[0,0],extent:[-15000,-29000,33000,19000]};
const scene=new THREE.Scene(), group=new THREE.Group();group.name='challenge-markers';scene.add(group);
const vehicles={car:new Car(home,{...TUNING_DEFAULTS}),bike:new Bike(home,{...BIKE}),jet:new Jet(home,{...JET})};
const challenges={state:'idle',setCourseWorld(){}};
const createWorld=async ({lat,lon})=>({...home,lat,lon,group:new THREE.Group(),frame:makeFrame(lat,lon),heightAt:()=>140,
  update(){},dispose(){},cellInfo:()=>({missing:{terrain:0,of:4}}),readyAround:()=>true});
const earth=createEarthMode({world:home,vehicles,scene,createWorld,challenges,doc:null});
const rim=makeRim(home.W.rim);
let pending;
rim.cross=()=>{pending=earth.cross();return true;};
for(const v of [vehicles.car,vehicles.bike,vehicles.jet]){
  vehicles.current=v;
  const speed=v.kind==='jet'?480:35, yaw=1.45;
  v.reset(31500,-5000,yaw);
  if(v.kind==='jet') v.placeInAir(31500,750,-5000,yaw,speed*3.6);
  v.vel.set(speed,0,1);
  const start=v.quat.clone(), velocity=v.vel.clone(), y=v.pos.y;
  rim.constrain(v); await pending; earth.update(.01);
  assert(earth.active&&!earth.holding);
  const [x,z]=valley(...earth.world.frame.toLatLon(v.pos.x,v.pos.z));
  assert(Math.hypot(x-(9000+22500-(v.half?Math.hypot(v.half.x,Math.max(v.half.front,-v.half.back)):2.2)),z+5000)<.01);
  assert(Math.abs(v.pos.y-y-40)<.001 && v.vel.equals(velocity) && v.quat.equals(start));
  v.pos.x=-45; v.vel.x=-speed; v.quat.setFromAxisAngle(new THREE.Vector3(0,1,0),-yaw);
  const back=v.quat.clone(), target=valley(...earth.world.frame.toLatLon(-45,0));
  home.loadedAt=()=>false; earth.update(.01); assert(earth.blocked);
  home.loadedAt=()=>true; earth.update(.01); assert(!earth.active);
  const error=Math.hypot(v.pos.x-target[0],v.pos.z-target[1],v.pos.y-y);
  assert(error<.001 && v.quat.equals(back) && v.vel.x===-speed);
  console.log(v.kind,'round trip error',error);
}

// Service outage keeps the current world and momentum, with no guesses about missing elevation.
const failed=createEarthMode({world:home,vehicles,scene,challenges,doc:null,createWorld:async options=>{
  const w=await createWorld(options);
  w.cellInfo=()=>({missing:{terrain:4,vector:4,of:4}});
  return w;
}});
const velocity=vehicles.current.vel.clone();
await failed.cross();
assert(!failed.active && !failed.blocked && failed.retryAt>performance.now());
assert(vehicles.current.vel.equals(velocity));

// The prediction may be hundreds of metres off. Preserve the actual crossing, including angular motion.
const jobs=[];
const warm=createEarthMode({world:home,vehicles,scene,challenges,doc:null,createWorld:options=>{
  jobs.push(options); return createWorld(options);
}});
const v=vehicles.jet;
v.placeInAir(21500,750,-5000,Math.PI/2,1733);
v.vel.set(1733/3.6,0,0);
const point=rim.approach(v);
assert.deepEqual(point,{x:31500,z:-5000});
v.vel.x=200/3.6;
assert.equal(rim.approach(v),null);
v.pos.x=30300;
assert.deepEqual(rim.approach(v),point);
v.vel.x*=-1;
assert.equal(rim.approach(v),null);
warm.prepare(point,0);
warm.prepare(null,3500);
warm.prepare(point,4000);
assert.equal(jobs.length,1);
v.pos.set(31494,700,-4600);
v.vel.set(490,-12,4); v.ang.set(.1,.2,.3);
const before=[v.vel.clone(),v.ang.clone(),v.quat.clone()];
await warm.cross(); warm.update(.01);
assert(warm.active && !warm.blocked && jobs.length===1);
const [x,z]=valley(...warm.world.frame.toLatLon(v.pos.x,v.pos.z));
assert(Math.hypot(x-31494,z+4600,v.pos.y-740)<1e-5);
assert(v.vel.equals(before[0]) && v.ang.equals(before[1]) && v.quat.equals(before[2]));
warm.leave();
warm.prepare(point,21000); warm.prepare(null,26000);
assert(jobs[1].preparation.signal.aborted && !warm.preparing);
warm.prepare(point,27000);
assert.equal(jobs.length,2);
warm.prepare(point,42000);
v.pos.z=-6200;
await warm.cross(); warm.update(.01);
assert(jobs[2].preparation.signal.aborted && jobs.length===4 && v.pos.x===0 && v.pos.z===0);
warm.leave();
console.log('Prediction, cancellation, cooldown, offset motion and cold fallback passed');
