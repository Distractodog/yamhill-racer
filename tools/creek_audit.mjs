// All shared edges at 1 m, plus transverse road profiles at the game's
// own strip stations. Compare the actual drawn water triangles, not the
// waterLevelAt query (that query explicitly excludes road contacts).
import fs from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { makeTileData } from '../game/src/data.js';
import { decodeGeometry } from '../game/src/geometrycodec_v3.js';
import { decodeHeightsV3 } from '../game/src/heightcodec_v3.js';
import { meshGround } from '../game/src/meshground.js';
import { waterInput, waterMesh } from '../game/src/watermesh.js';
import { culverts } from '../game/src/culverts.js';

const base='game/assets/', W=JSON.parse(fs.readFileSync(base+'world.json'));
const edges=new Map(), stats=()=>({waterOnRoad:0,bankAboveRoad:0,seamGaps:0,waterSteps:0,groundSteps:0});
const before=stats(),after=stats();
let tiles=0, samples=0, shared=0, newBanks=0, pipes=0, wetEdges=0, newGaps=0;
function index(vertices,td) {
  const buckets=new Map();
  if (vertices) for (let i=0;i<vertices.length;i+=9) {
    const x=vertices[i], z=vertices[i+2], a=vertices[i+3], b=vertices[i+5], c=vertices[i+6], d=vertices[i+8];
    const k=Math.floor((Math.min(x,a,c)-td.x0)/4)+512*Math.floor((Math.min(z,b,d)-td.z0)/4);
    if (!buckets.has(k)) buckets.set(k,[]);
    buckets.get(k).push(i);
  }
  return (x,z)=>{
    const j=Math.min(499,Math.floor((x-td.x0)/4)), l=Math.min(499,Math.floor((z-td.z0)/4));
    const list=buckets.get(j+l*512);
    let h=-Infinity;
    if (list) for (const i of list) {
      const p=vertices, X=p[i], Z=p[i+2], a=p[i+3]-X, b=p[i+5]-Z, c=p[i+6]-X, d=p[i+8]-Z;
      const u=((x-X)*d-(z-Z)*c)/(a*d-b*c), v=((z-Z)*a-(x-X)*b)/(a*d-b*c);
      if (u>=-1e-6 && v>=-1e-6 && u+v<=1.000001) h=Math.max(h,p[i+1]*(1-u-v)+u*p[i+4]+v*p[i+7]);
    }
    return h;
  };
}
for (const [tx,tz] of W.tiles.toSorted((a,b)=>a[1]-b[1] || a[0]-b[0])) {
  const name=tx+'_'+tz, read=f=>new Uint8Array(gunzipSync(fs.readFileSync(base+'tiles/'+name+'/'+f+'.gz'))).buffer;
  const raw=JSON.parse(new TextDecoder().decode(read('tile.json')));
  // Trees, surface colours and house models aren't used by these queries.
  raw.tile.buildings=[]; raw.tile.paths={$p:[]}; raw.tile.junctions=[];
  const tile=decodeGeometry(raw);
  const td=makeTileData(W,tx,tz,{tile,hbuf:decodeHeightsV3(read('height.bin')),pbuf:read('ponds.bin'),sbuf:new ArrayBuffer(0),tbuf:new ArrayBuffer(0)});
  const old=meshGround(td), full=waterInput(td,W);
  const legacy=full && {...full,levels:td.waterLevel};
  const a=index(waterMesh(legacy,{...td,channel:null},W),td), b=td.channel ? index(waterMesh(full,td,W),td) : a;
  const {x0,z0}=td;
  for (const r of td.roads) {
    if (r.kind!=='asphalt' && r.kind!=='gravel') continue;
    for (let i=0;i<r.n;i++) {
      const dx=r.x[i]-x0,dz=r.z[i]-z0;
      if (dx<-20 || dx>2020 || dz<-20 || dz>2020) continue;
      const step=Math.ceil(r.hw);
      for (let j=-step;j<=step;j++) {
        const off=(r.hw-.02)*j/step, x=r.x[i]+r.lx[i]*off,z=r.z[i]+r.lz[i]*off;
        if (x<x0 || z<z0 || x>=x0+2000 || z>=z0+2000) continue;
        const k=Math.floor((z-td.gz0)/4)*td.NN+Math.floor((x-td.gx0)/4);
        if (!td.channel?.slot[k] && !td.pondId[k] && !td.pondId[k+1] && !td.pondId[k+td.NN] && !td.pondId[k+td.NN+1]) continue;
        samples++;
        const deck=td.overlayAt(x,z);
        if (!Number.isFinite(deck)) continue;
        const A=old(x,z), B=td.terrainAt(x,z);
        if (a(x,z)>deck) before.waterOnRoad++;
        if (b(x,z)>deck && after.waterOnRoad++<8) console.log('wet',name,x,z,deck,b(x,z),r.bridge);
        if (A>deck+.005) before.bankAboveRoad++;
        if (B>deck+.005) {
          after.bankAboveRoad++;
          if (B>A+.005 && newBanks++<10) console.log('high',name,x,z,deck,B,A,r.bridge);
        }
      }
    }
  }
  for (const side of [0,1,2,3]) {
    const vertical=side<2, high=side%2, key=vertical ? 'x'+(tx+high)+'_'+tz : 'z'+tx+'_'+(tz+high);
    const prev=edges.get(key), here=prev || new Float32Array(4*2001);
    if (prev) { shared++; edges.delete(key); } else edges.set(key,here);
    for (let j=0;j<=2000;j++) {
      const x=x0+(vertical ? high*2000:j),z=z0+(vertical ? j:high*2000);
      const G=old(x,z), H=td.terrainAt(x,z), A=a(x,z), B=b(x,z), k=j*4;
      if (!prev) { here[k]=G;here[k+1]=A;here[k+2]=H;here[k+3]=B; continue; }
      const differs=(g,h,y,w,stats)=>{
        if (Math.abs(g-h)>.005) stats.groundSteps++;
        if (Math.min(y-g,w-h)>.005 && Math.abs(y-w)>.005) stats.waterSteps++;
        if (Math.max(y-g,w-h)>.005 && Math.min(y-g,w-h)<=0) { stats.seamGaps++; return true; }
      };
      if ((Math.abs(H-here[k+2])>.005 || Math.abs(B-here[k+3])>.005 && B>H && here[k+3]>here[k+2]) && j%2===0)
        console.log('mismatch',name,x,z,H,here[k+2],B,here[k+3]);
      const was=differs(G,here[k],A,here[k+1],before);
      if (B>H) wetEdges++;
      if (differs(H,here[k+2],B,here[k+3],after) && !was && newGaps++<8) console.log('gap',name,x,z,H,here[k+2],B,here[k+3]);
    }
  }
  if (td.channel) for (const [x,z,u,v,m,deck,h] of td.channel.pipes) {
    if (x<x0 || x>=x0+2000 || z<z0 || z>=z0+2000) continue;
    pipes++;
    if (deck-.55<h+1.71) throw Error('barrel height '+name);
  }
  if (++tiles%200===0) console.log(tiles, before,after,newBanks,newGaps);
}
console.log({tiles,shared,wetEdges,samples,pipes,before,after,newBanks,newGaps});
if (after.waterOnRoad>before.waterOnRoad || newBanks || newGaps || pipes!==culverts.length || after.groundSteps>before.groundSteps || after.waterSteps>before.waterSteps) process.exitCode=1;
