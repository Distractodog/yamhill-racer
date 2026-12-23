import assert from 'node:assert/strict';
import fs from 'node:fs';
import zlib from 'node:zlib';
import {createMapDetail,traceWater} from '../game/src/minimapdetail.js';
import {paintStreets,waterOutlines,waterNeighbours,ROADS} from '../game/src/maptilepaint.js';
import {decodeGeometry} from '../game/src/geometrycodec_v3.js';
const tiles=[];for(let x=-5;x<=5;x++)for(let z=-5;z<=5;z++)tiles.push([x,z]);
const meta={mpp:5,extent:[-11000,-11000,11000,11000],detail:{tile:2000,tiles}};
globalThis.Path2D=class{constructor(){this.ops=[];}moveTo(...a){this.ops.push(a);}lineTo(...a){this.ops.push(a);}closePath(){}addPath(p,m){for(const [x,y] of p.ops)this.ops.push([x*m.a+m.e,y*m.d+m.f]);}};
const calls=[],draws=[],fills=[],jobs=[];let active=0,maxActive=0;
const detail=createMapDetail(meta,'assets/',key=>{calls.push(key);maxActive=Math.max(maxActive,++active);return new Promise(resolve=>jobs.push(()=>{active--;resolve({image:{key},water:key==='0_0'?[Float32Array.of(100,200,150,200,150,260)]:null});}));});
const ctx={canvas:{width:420,height:420},drawImage:(...args)=>draws.push(args),fill:p=>fills.push(p.ops)};
const tick=()=>new Promise(r=>setTimeout(r,0));
async function finish(){while(jobs.length){jobs.splice(0).forEach(f=>f());await tick();}}
const view=(x,z,scale=1)=>detail.draw(ctx,210-(x+11000)*scale,210-(z+11000)*scale,scale*5);
view(0,0,.01);assert.equal(calls.length,0,'overview must not download detail');
view(0,0);await finish();view(0,0);assert.equal(calls.length,1);assert.equal(draws.length,1);assert.equal(calls[0],'0_0');
draws.length=0;detail.drawWater(ctx,-10790,-10790,5);assert.deepEqual(fills,[[[-690,-590],[-640,-590],[-640,-530]]],'water outline at its place in the tile, one fill');
view(1000,1000);await finish();view(1000,1000);assert.equal(calls.length,4);assert.ok(maxActive<=2,'bounded request concurrency');
const before=calls.length;for(let i=0;i<100;i++)view(1000,1000);assert.equal(calls.length,before,'no duplicate loads every frame');
// Pan through more than twelve tiles, then return: old images must have been evicted.
for(let x=-4;x<=4;x++){view(x*2000,-4000);await finish();view(x*2000,4000);await finish();}
const count=calls.length;view(0,0);await finish();assert.equal(calls.length,count+1,'bounded decoded-image cache');
let failures=0;const broken=createMapDetail(meta,'assets/',async()=>{failures++;throw Error('offline');});
broken.draw(ctx,-10790,-10790,5);await tick();broken.draw(ctx,-10790,-10790,5);await tick();assert.equal(failures,1,'failed images back off rather than retrying every frame');
// The painter (maptilepaint.js): water outlines, paint order, and every road kind of a real tile.
const N=200,grid=wet=>{const g=new Uint8Array(N*N);for(let y=0;y<N;y++)for(let x=0;x<N;x++)if(wet(x+.5,y+.5))g[y*N+x]=5;return g;};
const alone=g=>waterOutlines((dx,dz)=>dx||dz?null:g);
const inside=(loops,x,y)=>{let w=0;for(const l of loops)for(let i=0;i<l.length;i+=2){const j=(i+2)%l.length,x0=l[i],y0=l[i+1],x1=l[j],y1=l[j+1];if((y0<=y)!==(y1<=y)&&x<x0+(y-y0)/(y1-y0)*(x1-x0))w+=y1>y0?1:-1;}return w!==0;};
const area=l=>{let a=0;for(let i=0;i<l.length;i+=2){const j=(i+2)%l.length;a+=l[i]*l[j+1]-l[j]*l[i+1];}return a/2;};
assert.deepEqual(alone(new Uint8Array(N*N)),[],'dry tile');
{ const loops=alone(grid((x,y)=>{const r=Math.hypot(x-100,y-100);return r<40&&r>15;}));       // a pond with an island
  assert.equal(loops.length,2);assert(area(loops[0])*area(loops[1])<0,'the island runs the other way round');
  for(const [k,r] of [[0,40],[1,15]]){const l=loops[k];for(let i=0;i<l.length;i+=2)assert(Math.abs(Math.hypot(l[i]-100,l[i+1]-100)-r)<.8,'a round edge, no stairs');}
  assert(inside(loops,130,100)&&!inside(loops,100,100)); }
{ const loops=alone(grid((x,y)=>Math.floor(y)===Math.floor(x*.6)+20));                        // a creek one square wide, touching at corners
  assert.equal(loops.length,1,'a thin creek stays in one piece');
  for(let x=5;x<195;x+=.5){let hit=false;for(let y=x*.6+17;y<x*.6+24;y+=.1)hit||=inside(loops,x,y);assert(hit,`thin creek visible at x=${x}`);} }
{ const [tiny]=alone(grid((x,y)=>x>50&&x<53&&y>50&&y<53));assert(area(tiny)>4,'a tiny pond does not vanish'); }
{ // a river over a tile border: both tiles work out the same curve there
  const river=(x,y)=>Math.abs(y-100-20*Math.sin(x/15))<4+2*Math.sin(x/7),west=grid(river),east=grid((x,y)=>river(x+N,y)),dry=new Uint8Array(N*N);
  assert.deepEqual(waterNeighbours(west),[[-1,0],[1,0]]);assert.deepEqual(waterNeighbours(dry),[]);
  const A=waterOutlines((dx,dz)=>dz?null:dx===0?west:dx===1?east:null),B=waterOutlines((dx,dz)=>dz?null:dx===0?east:dx===-1?west:null);
  let wet=0;for(let y=60;y<140;y+=.05){const a=inside(A,N,y);if(a)wet++;if(a!==inside(B,0,y))assert(inside(A,N,y+.12)!==inside(A,N,y-.12),`same river edge on both sides of the border (${y})`);}
  assert(wet>50);
  for(const l of [...A,...B])for(const v of l)assert(v>=-1&&v<=N+1,'at most 1 m over the border'); }
{ const p=new Path2D();traceWater(p,[Float32Array.of(1,2,3,4,5,6)]);assert.deepEqual(p.ops,[[1,2],[3,4],[5,6]]); }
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
console.log('Minimap detail: smooth water outlines, tile painter, shipped files, viewport loading, cache eviction, concurrency, reuse, and error backoff passed');
