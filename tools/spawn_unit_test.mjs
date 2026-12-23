import assert from 'node:assert/strict';
import { createSpawn, CAMPUS } from '../game/src/spawn.js';
import { buildCampusGateGeometry, CAMPUS_GATE } from '../game/src/campusgate.js';
const listeners=[];globalThis.addEventListener=(_,fn)=>listeners.push(fn);
// Everything spawn.js needs, faked: ground that loads when `state.loaded` is set, and a record of what it did.
function session(options={}) {
  const spawn=createSpawn(), state={loaded:true,done:2,resets:[],quit:0,starts:0,kinds:[],times:[],said:[],problem:null,screen:null,...options};
  const car={pos:{y:10,set(x,y,z){this.x=x;this.y=y;this.z=z;}},vel:{set(){}},savePrev(){},interpolate(){},reset(...p){state.resets.push(p);}};
  const minimap={open:false,pickSpawn(fn,hint){state.pick=fn;state.hint=hint;this.open=!!fn;},toggle(v){this.open=v;}};
  const screen={open:true,owns:()=>true,set(o){Object.assign(state,{drive:o.onDrive,again:o.onContinue,label:o.place});},
    choose(){state.screen='choose';},loading(t){state.screen=t;state.shown=[];},progress(p){state.shown.push(p.fraction);},
    error(t,retry){state.screen='error';state.error=t;state.retry=retry;},close(){state.screen=null;}};
  spawn.start({car,minimap,screen,world:{mapContains:x=>x>-2000,loadedAt:()=>state.loaded,spawnProgress:()=>({done:state.loaded?state.done:0,total:2})},
    clearKeys(){},challenges:{quit(){state.quit++;}},progress:{start(){},stop(){},read:t=>({fraction:t.done/t.total,problem:state.problem})},
    place:state.place,placeName:state.place&&'In your car.',useVehicle:k=>state.kinds.push(k),placeProblem:x=>x===110?'in a building':null,
    setTime:t=>state.times.push(t),say:t=>state.said.push(t),onStart(){state.starts++;},...state.deps});
  return {spawn,state,car};
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
{ // a click on the map: refused outside, then waits for the ground
  const {spawn,state}=session({loaded:false});
  assert.equal(state.screen,'choose');assert.equal(state.label,undefined);
  await state.pick(-5000,0);assert.equal(state.resets.length,0);assert(spawn.blocked);assert.equal(state.screen,'choose');
  const selecting=state.pick(3800,1400);assert(spawn.blocked);assert(spawn.loading);assert.equal(state.resets.length,0);
  state.loaded=true;state.done=1;await wait(150);assert(spawn.blocked,'the centre piece alone is not enough');assert.deepEqual(state.shown.at(-1),.5);
  state.done=2;await selecting;assert.deepEqual(spawn.point,[3800,1400]);assert.equal(state.starts,1);assert(!spawn.blocked);assert.equal(state.screen,null);
  await spawn.goHome();assert.equal(state.quit,1);assert.deepEqual(state.resets.at(-1),[3800,1400,0]);
}
{ // Drive: the campus, in the car, with one click
  const {spawn,state}=session();await state.drive();
  assert.deepEqual(state.resets,[CAMPUS]);assert.deepEqual(state.kinds,['car']);assert.deepEqual(spawn.point,CAMPUS.slice(0,2));assert.equal(state.starts,1);
}
{ // Continue: place, heading, vehicle and time; no first drive
  const place={x:50,z:60,yaw:1.2,kind:'jet',time:700},{spawn,state}=session({place});assert.equal(state.label,'In your car.');
  await state.again();assert.deepEqual(state.resets,[[50,60,1.2]]);assert.deepEqual(state.kinds,['jet']);assert.deepEqual(state.times,[700]);
  assert.equal(state.starts,0);assert.deepEqual(state.said,[]);assert(!spawn.blocked);
}
{ // ... an unsafe one is never driven on: the campus instead, in the car, and it says so
  const {state}=session({place:{x:110,z:60,yaw:1.2,kind:'bike',time:700}});await state.again();
  assert.deepEqual(state.resets,[CAMPUS]);assert.deepEqual(state.kinds,['bike','car']);assert.deepEqual(state.times,[]);assert.equal(state.said.length,1);
}
{ // the internet drops: a message, still blocked, and Try again finishes the same start
  const {spawn,state}=session({loaded:false});const going=state.drive();state.problem='dropped';await going;
  assert.equal(state.screen,'error');assert.equal(state.error,'dropped');assert(spawn.blocked);assert(!spawn.loading);assert.equal(state.resets.length,0);
  state.problem=null;state.loaded=true;await state.retry();assert(!spawn.blocked);assert.deepEqual(state.resets,[CAMPUS]);
  // the same on the way home (H)
  state.loaded=false;state.problem='dropped';await spawn.goHome();assert(spawn.blocked);assert.equal(state.screen,'error');
  state.loaded=true;await state.retry();assert(!spawn.blocked);assert.deepEqual(state.resets.at(-1),CAMPUS);
}
assert.equal(createSpawn().point,null);
const g=buildCampusGateGeometry(()=>100);g.computeBoundingBox();assert(g.boundingBox.min.y>=100);
const p=g.attributes.position,c=Math.cos(CAMPUS_GATE.yaw),s=Math.sin(CAMPUS_GATE.yaw);
for(let i=0;i<p.count;i++){assert(Number.isFinite(p.getY(i)));const u=(p.getX(i)-CAMPUS_GATE.x)*c-(p.getZ(i)-CAMPUS_GATE.z)*s;assert(Math.abs(u)>7.8,'gate must leave the driveway open');}
g.dispose();console.log('PASS: Drive, Continue (safe and unsafe), map choice, terrain wait, dropped connection and Try again, home return, fresh session, open gate geometry');
