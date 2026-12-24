import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { Bike, BIKE } from '../game/src/bike.js';
import { Jet, JET } from '../game/src/jet.js';
import { createEarthMode } from '../game/src/earth/earthmode.js';
import { makeFrame } from '../game/src/earth/geo.js';
import { makeRim } from '../game/src/rim.js';
import { valley } from '../game/src/earth/crossing.js';
import { W } from './lib/disktile.mjs';
import { applyVehicleType } from '../game/src/vehicletypes.js';
const {cx,cz,r} = W.rim, east = cx + r;
const home = {W, group:new THREE.Group(), heightAt:()=>100,groundAt:()=>100,
  terrainAt:()=>100,loadedAt:()=>true,updateLOD(){},mapContains:()=>true,buildingsNear:()=>[],treesNear(){},
  surfaceAt:()=>3,waterLevelAt:()=>-Infinity,normalAt:(x,z,n)=>n.set(0,1,0),spawn:[0,0],extent:W.extent};
const scene=new THREE.Scene(), group=new THREE.Group();group.name='challenge-markers';scene.add(group);
const vehicles={car:new Car(home,{...TUNING_DEFAULTS}),bike:new Bike(home,{...BIKE}),jet:new Jet(home,{...JET})};
const challenges={state:'idle',setCourseWorld(){}};
const createWorld=async ({lat,lon})=>({...home,lat,lon,group:new THREE.Group(),frame:makeFrame(lat,lon),heightAt:()=>140,
  update(){},dispose(){},cellInfo:()=>({missing:{terrain:0,of:4}}),readyAround:()=>true});
const earth=createEarthMode({world:home,vehicles,scene,createWorld,challenges,doc:null});
const rim=makeRim(home.W.rim);
let pending;
rim.cross=()=>{pending=earth.cross();return true;};
for (const sign of [1,-1]) for (const [v,type,kmh] of [
  [vehicles.car,'car',200], [vehicles.bike,'bike',126], [vehicles.jet,'fighter',1733], [vehicles.jet,'stealth',2170]
]) {
  if (v.kind === 'jet') applyVehicleType(v,type,null);
  const edge = cx + sign*r;
  vehicles.current=v;
  const speed=sign*kmh/3.6, yaw=sign*1.45;
  v.reset(edge,cz,yaw);
  if(v.kind==='jet') v.placeInAir(edge,750,cz,yaw,kmh);
  v.vel.set(speed,0,1);
  const start=v.quat.clone(), velocity=v.vel.clone(), y=v.pos.y;
  rim.constrain(v); await pending; earth.update(.01);
  assert(earth.active&&!earth.holding);
  const [x,z]=valley(...earth.world.frame.toLatLon(v.pos.x,v.pos.z));
  assert(Math.hypot(x-(edge-sign*(v.half?Math.hypot(v.half.x,Math.max(v.half.front,-v.half.back)):2.2)),z-cz)<.01);
  assert(Math.abs(v.pos.y-y-40)<.001 && v.vel.equals(velocity) && v.quat.equals(start));
  v.pos.x=-sign*45; v.vel.x=-speed; v.quat.setFromAxisAngle(new THREE.Vector3(0,1,0),-yaw);
  const back=v.quat.clone(), target=valley(...earth.world.frame.toLatLon(-sign*45,0));
  home.loadedAt=()=>false; earth.update(.01); assert(earth.blocked);
  home.loadedAt=()=>true; earth.update(.01); assert(!earth.active);
  const error=Math.hypot(v.pos.x-target[0],v.pos.z-target[1],v.pos.y-y);
  assert(error<.001 && v.quat.equals(back) && v.vel.x===-speed);
  console.log(type,edge,kmh,'round trip error',error);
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
v.placeInAir(east-10000,750,cz,Math.PI/2,1733);
v.vel.set(1733/3.6,0,0);
const point=rim.approach(v);
assert.deepEqual(point,{x:east,z:cz});
v.vel.x=200/3.6;
assert.equal(rim.approach(v),null);
v.pos.x=east-1200;
assert.deepEqual(rim.approach(v),point);
v.vel.x*=-1;
assert.equal(rim.approach(v),null);
warm.prepare(point,0);
warm.prepare(null,3500);
warm.prepare(point,4000);
assert.equal(jobs.length,1);
v.pos.set(east-6,700,cz+400);
v.vel.set(490,-12,4); v.ang.set(.1,.2,.3);
const before=[v.vel.clone(),v.ang.clone(),v.quat.clone()];
await warm.cross(); warm.update(.01);
assert(warm.active && !warm.blocked && jobs.length===1);
const [x,z]=valley(...warm.world.frame.toLatLon(v.pos.x,v.pos.z));
assert(Math.hypot(x-(east-6),z-(cz+400),v.pos.y-740)<1e-5);
assert(v.vel.equals(before[0]) && v.ang.equals(before[1]) && v.quat.equals(before[2]));
warm.leave();
warm.prepare(point,21000); warm.prepare(null,26000);
assert(jobs[1].preparation.signal.aborted && !warm.preparing);
warm.prepare(point,27000);
assert.equal(jobs.length,2);
warm.prepare(point,42000);
v.pos.z=cz-1200;
await warm.cross(); warm.update(.01);
assert(jobs[2].preparation.signal.aborted && jobs.length===4 && v.pos.x===0 && v.pos.z===0);
warm.leave();
console.log('Prediction, cancellation, cooldown, offset motion and cold fallback passed');
