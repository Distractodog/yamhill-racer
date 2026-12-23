import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import {createMapDetail} from '../game/src/minimapdetail.js';
import {paintStreets,waterPixels,ROADS} from '../game/src/maptilepaint.js';
import {decodeGeometry} from '../game/src/geometrycodec_v3.js';
const tiles=[];for(let x=-5;x<=5;x++)for(let z=-5;z<=5;z++)tiles.push([x,z]);
const meta={mpp:5,extent:[-11000,-11000,11000,11000],detail:{tile:2000,tiles}};
const calls=[],draws=[],jobs=[];let active=0,maxActive=0;
const detail=createMapDetail(meta,'assets/',key=>{calls.push(key);maxActive=Math.max(maxActive,++active);return new Promise(resolve=>jobs.push(()=>{active--;resolve({image:{key},water:key==='0_0'?{x:100,y:200,image:{width:50,height:60}}:null});}));});
const ctx={canvas:{width:420,height:420},drawImage:(...args)=>draws.push(args)};
const tick=()=>new Promise(r=>setTimeout(r,0));
async function finish(){while(jobs.length){jobs.splice(0).forEach(f=>f());await tick();}}
const view=(x,z,scale=1)=>detail.draw(ctx,210-(x+11000)*scale,210-(z+11000)*scale,scale*5);
view(0,0,.01);assert.equal(calls.length,0,'overview must not download detail');
view(0,0);await finish();view(0,0);assert.equal(calls.length,1);assert.equal(draws.length,1);assert.equal(calls[0],'0_0');
draws.length=0;detail.drawWater(ctx,-10790,-10790,5);assert.deepEqual(draws.map(a=>a.slice(1)),[[-690,-590,50,60]],'water shape at its place in the tile');
view(1000,1000);await finish();view(1000,1000);assert.equal(calls.length,4);assert.ok(maxActive<=2,'bounded request concurrency');
const before=calls.length;for(let i=0;i<100;i++)view(1000,1000);assert.equal(calls.length,before,'no duplicate loads every frame');
// Pan through more than twelve tiles, then return: old images must have been evicted.
for(let x=-4;x<=4;x++){view(x*2000,-4000);await finish();view(x*2000,4000);await finish();}
const count=calls.length;view(0,0);await finish();assert.equal(calls.length,count+1,'bounded decoded-image cache');
let failures=0;const broken=createMapDetail(meta,'assets/',async()=>{failures++;throw Error('offline');});
broken.draw(ctx,-10790,-10790,5);await tick();broken.draw(ctx,-10790,-10790,5);await tick();assert.equal(failures,1,'failed images back off rather than retrying every frame');
// The painter (maptilepaint.js): water box, paint order, and every road kind of a real tile.
const surface=new Uint8Array(100);surface[23]=surface[45]=5;const wet=waterPixels(surface);
assert.deepEqual([wet.x,wet.y,wet.w,wet.h],[3,2,3,3]);assert.deepEqual([...wet.pixels.slice(0,8)],[86,150,205,255,0,0,0,0]);
assert.equal(waterPixels(new Uint8Array(100)),null);
const strokes=[];const pen={beginPath(){this.n=0;},moveTo(){this.n++;},lineTo(){this.n++;},closePath(){},fill(){},stroke(){strokes.push([this.strokeStyle,this.lineWidth]);}};
paintStreets(pen,{buildings:[],paths:[{kind:'asphalt',cls:'primary',w:9,pts:[[0,0],[9,9]]},{kind:'asphalt',cls:'primary_link:x',w:6,pts:[[0,0],[9,9]]},{kind:'trail',w:3,pts:[[0,0],[5,5]]}],
  junctions:[{kind:'asphalt',c:[0,0],ring:[[1,0,0,0],[0,1,0,1]]}]});
assert.deepEqual(strokes.map(s=>s[1]),[12,8,18,10,18,14,6,14],'trails under asphalt, outline under fill, a link keeps its width, a spoke per open junction edge');
const real=decodeGeometry(JSON.parse(zlib.gunzipSync(fs.readFileSync(new URL('../game/assets/tiles/0_0/tile.json.gz',import.meta.url)))));
strokes.length=0;paintStreets(pen,real);for(const [fill] of Object.values(ROADS))assert(strokes.some(s=>s[0]===fill),'campus tile paints '+fill);
// The shipped map files: everything minimap.json names exists, one entry per world tile.
const assets=new URL('../game/assets/',import.meta.url),json=n=>JSON.parse(fs.readFileSync(new URL(n,assets))),mm=json('minimap.json');
for(const f of [mm.full,mm.preview,mm.detail.track.file])assert(fs.existsSync(new URL(f,assets)),f);
assert(fs.statSync(new URL(mm.preview,assets)).size<1.5e6,'the opening picture stays small');
assert.deepEqual(mm.detail.tiles,json('world.json').tiles);
console.log('Minimap detail: tile painter, shipped files, viewport loading, cache eviction, concurrency, reuse, and error backoff passed');
