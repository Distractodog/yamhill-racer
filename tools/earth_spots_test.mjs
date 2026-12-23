// One vector tile per stop, sequential. No geocoding or server-side directions.
import assert from 'node:assert/strict';
import {spots,surprise} from '../game/src/earth/spots.js';
import {makeFrame,latToTileY,lonToTileX} from '../game/src/earth/geo.js';
import {URLS} from '../game/src/earth/earthsource.js';
import {createEarthWorld} from '../game/src/earth/earthworld.js';
import {decodeImage} from './earth_paris_fixture.mjs';
import {processVectorTile} from '../game/src/earth/features.js';
import {decodeVectorTile} from '../game/src/vendor/mvt.js';
const template=(await (await fetch(URLS.tilejson)).json()).tiles[0];
const good=new Set();
for(const place of spots) {
  const {name,lat,lon}=place,x=Math.floor(lonToTileX(lon,14)),y=Math.floor(latToTileY(lat,14));
  const address = t=>t.replace('{z}',14).replace('{x}',x).replace('{y}',y);
  const res=await fetch(address(template));
  assert(res.ok,name);
  const vector=await res.arrayBuffer();
  const layers=decodeVectorTile(new Uint8Array(vector));
  const data=processVectorTile(layers,x,y,makeFrame(lat,lon),()=>10);
  const distance=data.roads.reduce((d,r)=>r.cls!==3 || r.bridge ? d : r.pts.reduce((d,[x,z])=>Math.min(d,Math.hypot(x,z)),d),Infinity);
  console.log(name,Math.round(distance),layers.place?.features.slice(0,2).map(f=>f.props.name));
  if (!process.argv.includes('--open')) { if(distance<250) good.add(place); continue; }
  // Replay the tile under the destination in the real spawn logic. Neighbouring tiles are offline.
  const terrain=await fetch(address(URLS.terrain));
  assert(terrain.ok,name);
  const height=await terrain.arrayBuffer();
  const fetchImpl=async url=>{
    if(url===URLS.tilejson) return Response.json({tiles:[template]});
    if(url===address(template)) return new Response(vector);
    if(url===address(URLS.terrain)) return new Response(height);
    return new Response(null,{status:404});
  };
  const w=await createEarthWorld({...place,fetchImpl,decodeImage,region:'world',imagery:false,log(){}});
  try {
    const [sx,sz]=w.spawnPoint();
    assert(w.loadedAt(sx,sz) && w.surfaceAt(sx,sz)===3 && w.waterLevelAt(sx,sz)<w.heightAt(sx,sz),name);
    if(distance<250) good.add(place);
  } finally { w.dispose(); }
}
assert.equal(good.size,spots.length);
for(let i=0;i<30;i++) assert(good.has(surprise()));
