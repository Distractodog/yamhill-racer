// Opt-in live test. Uses the same vector tiles and elevation as the game.
import { applyVehicleType } from '../game/src/vehicletypes.js';
import { disposeCosmeticPreview } from '../game/src/cosmetics.js';
import assert from 'node:assert/strict';
import { createEarthWorld } from '../game/src/earth/earthworld.js';
import { decodeImage } from './earth_paris_fixture.mjs';
import { Jet, JET } from '../game/src/jet.js';
import { Autoland, navRoads } from '../game/src/autoland.js';
const world = await createEarthWorld({lat:47.458,lon:8.55,decodeImage,imagery:false,concurrency:2});
try {
  const j = new Jet(world,{...JET});
  disposeCosmeticPreview(applyVehicleType(j,'prop',{getItem:()=>null,setItem(){}}));
  j.placeInAir(0,world.heightAt(0,0)+300,0,1,210);
  const pilot = new Autoland(world,navRoads({nodes:[],edges:[]}));
  assert.equal(pilot.start(j),false);
  assert.equal(pilot.msg,'No runway nearby');
  const data=world.network(j.pos,true);
  console.log('Runway edges',data.edges.length);
  pilot.nav=navRoads(data);
  assert(pilot.start(j),pilot.msg);
  console.log('Zürich runway',pilot.rw.tx,pilot.rw.tz,pilot.rw.len);
  const input={jet:{thr:0,pitch:0,roll:0,yaw:0}};
  for(let i=0; i<120*400 && pilot.active; i++) {
    pilot.step(1/120,j,input); j.step(1/120,input);
  }
  console.log(pilot.result,pilot.msg,j.mode,j.vel.length());
  assert(pilot.result==="landed" && j.mode==='ground' && j.vel.length()<1);
} finally {world.dispose();}
