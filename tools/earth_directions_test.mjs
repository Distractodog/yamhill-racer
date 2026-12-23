import assert from 'node:assert/strict';
import { makeFrame } from '../game/src/earth/geo.js';
import { roadNetwork, makeCourse } from '../game/src/earth/courses.js';
import { createDirections } from '../game/src/directions.js';
const frame = makeFrame(48,2);
const pts=[];
for (const [x,z,dx,dz] of [[0,0,1,0],[128,0,0,1],[128,128,-1,0],[0,128,0,-1]]) {
  for(let i=0;i<128;i+=4) pts.push([x+dx*i,z+dz*i]);
}
pts.push(pts[0]);
const world = {lat:48,lon:2,frame,network:pos=>roadNetwork(world,pos),loadedAt:()=>true,surfaceAt:()=>3,
  cellRoads:(i,j)=>i||j?[]:[{cls:3,w:8,pts}]};
const car={pos:{x:0,z:0,y:45},grounded:true};
assert(makeCourse(world,car.pos,500,true,'bike')?.length>450);
let route, line;
const minimap={setEarthRoute:f=>route=f,setDirections:p=>line=p,setDirectionsStatus(){},onPin(){},setDirectionHandlers(){},setDirectionMode(){},toggle(){}};
const directions=createDirections({minimap,car,world});
directions.setArea(world);
for (const [x,z,name] of [[128,10,'Pin'],[118,136,'Search']]) {
  const [lat,lon]=frame.toLatLon(x,z);
  await route({lat,lon,name});
  assert(line.length>10 && directions.active.distance>130);
}
directions.setArea(null);
assert(!route && !line);
console.log('Passed loop, pin and search destinations, and area cleanup');
