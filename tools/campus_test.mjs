import fs from 'node:fs';
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { CAMPUS, partPts, inPoly } from '../game/src/campus.js';
import { makeTileData } from '../game/src/data.js';
import { buildRoads, buildJunctions, campusRoad } from '../game/src/roads.js';
import { mapRoadKind, campusRoute } from '../game/src/campusdrive.js';
import { readTileData } from '../game/src/tilepack.js';
const A=(process.env.YR_ASSETS||'game/assets').replace(/\/?$/,'/');      // YR_ASSETS=dir tests another assets folder
const W = JSON.parse(fs.readFileSync(A+'world.json')), dir=A+'tiles/0_0/';
const ab=f=>{const b=fs.readFileSync(dir+f);return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);};
const data=await readTileData(async f=>ab(f),W.packed), raw=data.tile;
const td=makeTileData(W,0,0,data);
const kitchen=CAMPUS.find(b=>b.name==='Back kitchen'), poly=partPts(kitchen.parts[0]);
assert.equal(kitchen.parts[0].win.rows,1);
assert.equal(kitchen.parts[0].win.basementRows,1);
assert(kitchen.floor-td.terrainAt(...kitchen.floorAt)<0.3);
assert.equal(kitchen.parts[0].h,3.6);
assert(Math.max(...poly.map(p=>kitchen.floor-td.terrainAt(...p)))>3);
const collision=td.buildings.find(b=>b.campus===kitchen);
assert(Math.abs(collision.top-(kitchen.floor+4.2))<1e-8);
let clearance=Infinity;
for(const road of raw.paths)for(const [x,z]of road.pts){
 const d=inPoly(poly,x,z)?0:Math.min(...poly.map((a,i)=>{const b=poly[(i+1)%poly.length],dx=b[0]-a[0],dz=b[1]-a[1];const u=Math.max(0,Math.min(1,((x-a[0])*dx+(z-a[1])*dz)/(dx*dx+dz*dz)));return Math.hypot(x-a[0]-u*dx,z-a[1]-u*dz);}));
 clearance=Math.min(clearance,d-road.w/2);
}
assert(clearance>1.2,`Road shoulder blocked: clearance ${clearance}`);
const mat=new THREE.MeshBasicMaterial();
const colors=(kind,x,z)=>{
 const r={kind,x:[x,x+2],z:[z,z],y:[0,0],c:[0,0],lx:[0,0],lz:[1,1],hw:6};
 return buildRoads(null,mat,[{r,a:0,b:1}]).geometry.attributes.color.array;
};
const color=new THREE.Color(0xf3c63c),yellow=[color.r,color.g,color.b];
const has=(arr,c)=>{for(let i=0;i<arr.length;i+=3)if(c.every((v,k)=>Math.abs(v-arr[i+k])<1e-6))return true;return false;};
const asphalt=new THREE.Color(0x50535c),grey=[asphalt.r,asphalt.g,asphalt.b];
assert(has(colors('asphalt',2000,2000),yellow));
assert(!has(colors('asphalt',-550,300),yellow));
assert(has(colors('gravel',-550,300),grey));
assert(has(colors('trail',-550,300),grey));
assert(!campusRoad(-800,700,'trail'));assert(!campusRoad(-800,400,'trail'));
const junction=buildJunctions([{kind:'gravel',c:[-550,300,0],ring:[[-555,295,0,1],[-545,295,0,1],[-550,305,0,1]]}],mat);
assert(has(junction.geometry.attributes.color.array,grey));
for (const [x,z] of [[690,280],[520,472],[270,469],[120,280],[-200,-27],[-502,-175],[-477,70],[-480,180]]) {
  assert(campusRoad(x,z,'gravel'), `Approach missing at ${x},${z}`);
  assert(has(colors('gravel',x,z),grey), `Approach not asphalt grey at ${x},${z}`);
}
// The approach: one solid white line down the middle, 0.35 m wide, whichever kind its strip is stored as; no yellow, no
// edge lines, none in the far version. Rock Creek Road beside it keeps its yellow. The maps draw it as a paved road.
const white=new THREE.Color(0xf2f2ea).toArray();
const strip=(kind,x,z,osm,far)=>buildRoads(null,mat,[{r:{kind,osm,sw:[0,0],n:9,x:Array.from({length:9},(_,i)=>x+i),z:Array(9).fill(z),y:Array(9).fill(0),c:Array(9).fill(0),lx:Array(9).fill(0),lz:Array(9).fill(1),s:Array.from({length:9},(_,i)=>i),hw:6},a:0,b:8}],far).geometry.attributes;
const whiteOf=({position,color})=>{const points=[];let area=0;
 for(let i=0;i<color.count;i+=3) if(white.every((v,k)=>Math.abs(v-color.array[i*3+k])<1e-6)) {
  const p=[0,1,2].map(k=>[position.getX(i+k),position.getZ(i+k)]);points.push(...p);
  area+=Math.abs((p[1][0]-p[0][0])*(p[2][1]-p[0][1])-(p[2][0]-p[0][0])*(p[1][1]-p[0][1]))/2;
 }
 return {points,area};};
for(const kind of ['gravel','asphalt']) for(const [x,z] of [[520,472],[270,469]]) {
 const near=strip(kind,x,z,'service',false),line=whiteOf(near),offs=new Set(line.points.map(q=>(q[1]-z).toFixed(3)));
 assert.deepEqual([...offs].sort(),['-0.175','0.175'],'one centre line');assert(Math.abs(line.area-8*.35)<.01,'solid line');
 assert(!has(near.color.array,yellow));assert(has(near.color.array,grey));
 assert(!has(strip(kind,x,z,'service',true).color.array,white));
}
assert(has(strip('asphalt',708,240,'tertiary',false).color.array,yellow),'Rock Creek Road keeps its own lines');
const approach=raw.paths.filter(p=>p.kind==='gravel'&&mapRoadKind(p)==='asphalt');
assert(approach.reduce((n,p)=>n+p.pts.slice(1).reduce((s,q,i)=>s+Math.hypot(q[0]-p.pts[i][0],q[1]-p.pts[i][1]),0),0)>2000,'maps draw the whole approach paved');
const real=td.renderRoads.filter(r=>r.kind==='gravel'),painted=real.reduce((n,r)=>n+whiteOf(buildRoads(td,mat,[{r,a:0,b:r.n-1}]).geometry.attributes).area,0);
const long=real.filter(r=>campusRoute(r.x[r.n>>1],r.z[r.n>>1])).reduce((n,r)=>n+r.s[r.n-1],0);
assert(long>2000&&Math.abs(painted/(long*.35)-1)<.01,`centre line unbroken on the real approach: ${painted.toFixed(0)} m² on ${long.toFixed(0)} m`);
for (const [x,z] of [[694.01,270.67],[527.07,472.1],[263.41,468.06],[122.59,282.81],[-477.49,66.6]]) assert.equal(td.surfaceAt(x,z),3, 'Approach has asphalt grip');
assert(!CAMPUS.find(b=>b.name.startsWith('Larson')).parts[0].boxes?.length);
assert(!CAMPUS[0].parts.find(p=>p.name==='east wing').boxes?.length);
console.log(`PASS: kitchen uphill floor + one storey, downhill lower storey, separate collision top; road clearance ${clearance.toFixed(2)} m beyond driving edge; asphalt school strips/junctions without yellow; approach grey with one white line; town yellow and woodland dirt retained.`);
