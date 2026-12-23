// Real physics, course loading, barriers, checkpoints, local records and DNF. Paris runs offline.
// --live also uses Terrarium and OpenFreeMap for a farm road and an Alpine valley.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { createChallenges } from '../game/src/challenges.js';
import { createEarthWorld } from '../game/src/earth/earthworld.js';
import { makeCourse } from '../game/src/earth/courses.js';
import { parisFetch, decodeImage, PARIS } from './earth_paris_fixture.mjs';

const live = globalThis.fetch;
const el = () => ({style:{},append(){},querySelectorAll:()=>[],querySelector:()=>({addEventListener(){}}),
  getContext:()=>({fillRect(){},beginPath(){},moveTo(){},lineTo(){},fill(){}})});
globalThis.localStorage = {getItem:k=>localStorage[k],setItem:(k,v)=>localStorage[k]=v};
globalThis.addEventListener = ()=>{};
globalThis.fetch = async()=>({ok:true,json:async()=>[]});
const places = [{...PARIS,name:'Paris',fetchImpl:parisFetch()}];
if (process.argv.includes('--live')) places.push({lat:48.133,lon:11.98,name:'Bavaria'}, {lat:46.62,lon:12.294,name:'Dolomites'});
for (const place of places) {
  delete globalThis.document;
  const w = await createEarthWorld({fetchImpl:live, ...place, decodeImage, imagery:false, concurrency:2, log(){}});
  try {
    const [x,z] = w.spawnPoint();
    const race = makeCourse(w,{x,z},500,false,'car');
    assert(race,place.name+' needs roads');
    globalThis.document={createElement:el,head:el(),body:el()};
    const car = new Car(w,{...TUNING_DEFAULTS}), dt = 1/120;
    const ch = await createChallenges({world:w,scene:new THREE.Scene(),car,minimap:{}});
    ch.setCourseWorld(w,()=>{});
    const R = race.track, inp={throttle:0,brake:0,steer:0,handbrake:false};
    await ch.start(race); assert.equal(ch.state,'countdown'); ch.update(3.1);
    for (let i=0,tgt=0; i<120*90 && ch.state==='running'; i++) {
      const speed=car.vel.length(), look=5+speed*.3;
      while (R[tgt+1] && Math.hypot(R[tgt][0]-car.pos.x,R[tgt][1]-car.pos.z)<look) tgt++;
      const angle=Math.atan2(R[tgt][0]-car.pos.x,R[tgt][1]-car.pos.z)-car.heading();
      inp.steer=THREE.MathUtils.clamp(-Math.atan2(Math.sin(angle),Math.cos(angle))*2.5,-1,1);
      inp.throttle=+(speed<11); inp.brake=+(speed>13);
      car.savePrev(); car.step(dt,inp); ch.constrain(); ch.update(dt);
    }
    assert(ch.result?.time && !ch.result.dnf, JSON.stringify([place.name,ch.result,ch.next,car.pos]));
    assert.equal(JSON.parse(localStorage['yr-best-1'])[race.id].time,ch.result.time);
    console.log(place.name,race.id,ch.result.time.toFixed(2));
    await ch.start(race); ch.update(3.1); car.pos.x+=1000; car.pos.z+=1000; car.grounded=true; for(let i=0;i<120;i++) ch.constrain();
    assert(ch.result?.dnf); ch.quit();
  } finally { w.dispose(); }
}
