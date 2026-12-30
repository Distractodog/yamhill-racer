import assert from 'node:assert/strict';
import { createSpawn, CAMPUS } from '../game/src/spawn.js';
import { buildCampusGateGeometry, CAMPUS_GATE } from '../game/src/campusgate.js';
const listeners=[];globalThis.addEventListener=(_,fn)=>listeners.push(fn);
// Everything spawn.js needs, faked: ground that loads when `state.loaded` is set, and a record of what it did.
function session(options={}) {
  const spawn=createSpawn(), state={loaded:true,done:2,resets:[],quit:0,starts:0,kinds:[],times:[],said:[],problem:null,screen:null,...options};
  const car={pos:{y:10,set(x,y,z){this.x=x;this.y=y;this.z=z;}},vel:{set(){}},savePrev(){},interpolate(){},reset(...p){state.resets.push(p);}};
  const minimap={open:false,pickSpawn(fn,hint){state.pick=fn;state.hint=hint;this.open=!!fn;},toggle(v){this.open=v;}};
  const screen={open:true,owns:()=>true,set(o){Object.assign(state,{drive:o.onDrive,again:o.onContinue,openMap:o.onMap,label:o.place,shared:o.shared,badLink:o.badLink,go:o.onShared});},
    choose(){state.screen='choose';},loading(t){state.screen=t;state.shown=[];},progress(p){state.shown.push(p.fraction);},
    error(t,retry){state.screen='error';state.error=t;state.retry=retry;},close(){state.screen=null;},hide(){}};
  spawn.start({car,minimap,screen,world:{mapContains:x=>x>-2000,loadedAt:()=>state.loaded,spawnProgress:()=>({done:state.loaded?state.done:0,total:2})},
    clearKeys(){},challenges:{quit(){state.quit++;}},progress:{start(){},stop(){},read:t=>({fraction:t.done/t.total,problem:state.problem})},
    place:state.place,placeName:state.place&&'In your car.',useVehicle:k=>{state.kinds.push(k);},placeProblem:x=>x===110?'in a building':null,
    setTime:t=>state.times.push(t),say:t=>state.said.push(t),onStart(){state.starts++;},...state.deps});
  return {spawn,state,car};
}
const wait=ms=>new Promise(r=>setTimeout(r,ms));
// Fast tiles (or a space/Earth start without tiles) cannot uncover unfinished scenery.
for (const destination of ['drive', 'space', 'earth']) {
  let ready;
  const pictures = new Promise(resolve => { ready = resolve; });
  const space = { unlock: { unlocked: true }, startAt: () => true };
  const { spawn, state } = session({ deps: { pictures, space } });
  const action = destination === 'drive' ? state.drive() : destination === 'space' ? spawn.chooseSpace('mars') : spawn.chooseEarth();
  await Promise.resolve();
  assert(spawn.blocked && spawn.loading && state.screen, destination);
  assert.equal(state.resets.length, 0);
  ready(); await action;
  assert(!spawn.blocked && !spawn.loading && state.screen === null, destination);
  assert.equal(state.resets.length, destination === 'drive' ? 1 : 0);
}
{ // a click on the map: refused outside, then waits for the ground
  const {spawn,state}=session({loaded:false});
  assert.equal(state.screen,'choose');assert.equal(state.label,undefined);
  state.openMap();await state.pick(-5000,0);assert.equal(state.resets.length,0);assert(spawn.blocked);assert.equal(state.screen,'choose');
  const selecting=state.pick(3800,1400);assert(spawn.blocked);assert(spawn.loading);assert.equal(state.resets.length,0);
  state.loaded=true;state.done=1;await wait(150);assert(spawn.blocked,'the centre piece alone is not enough');assert.deepEqual(state.shown.at(-1),.5);
  state.done=2;await selecting;assert.deepEqual(spawn.point,[3800,1400]);assert.equal(state.starts,1);assert(!spawn.blocked);assert.equal(state.screen,null);
  await spawn.goHome();assert.equal(state.quit,1);assert.deepEqual(state.resets.at(-1),[3800,1400,0]);
}
{ // Drive: the campus, in the chosen vehicle, with one click
  const {spawn,state}=session();await state.drive();
  assert.deepEqual(state.resets,[CAMPUS]);assert.deepEqual(state.kinds,[],'the vehicle on the start screen stays');assert.deepEqual(spawn.point,CAMPUS.slice(0,2));assert.equal(state.starts,1);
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
{ // a shared link: its own button, nothing starts by itself; the vehicle's type too; an unsafe spot is the campus with the old type back
  const shared={x:50,z:60,yaw:1.2,kind:'bike',type:'sport',time:null},log=[];let undone=0,used=0;
  const deps={shared,sharedName:'Near Sheridan.',useVehicle:(k,t)=>{log.push([k,t]);return()=>undone++;},onShared:()=>used++};
  const a=session({deps});assert(a.spawn.blocked);assert.equal(a.state.shared,'Near Sheridan.');assert.equal(a.state.resets.length,0);
  await a.state.go();assert.deepEqual(a.state.resets,[[50,60,1.2]]);assert.deepEqual(log,[['bike','sport']]);assert.equal(undone,0);assert.equal(used,1);
  const b=session({deps:{...deps,shared:{...shared,x:110}}});await b.state.go();assert.deepEqual(b.state.resets,[CAMPUS]);assert.equal(undone,1);assert.deepEqual(log.at(-1),['car',undefined]);assert.match(b.state.said[0],/shared spot is not safe/);
  const c=session({deps:{badLink:true}});assert(c.state.badLink);assert.equal(c.state.shared,undefined);
}
{ // the internet drops: a message, still blocked, and Try again finishes the same start
  const {spawn,state}=session({loaded:false});const going=state.drive();state.problem='dropped';await going;
  assert.equal(state.screen,'error');assert.equal(state.error,'dropped');assert(spawn.blocked);assert(!spawn.loading);assert.equal(state.resets.length,0);
  state.problem=null;state.loaded=true;await state.retry();assert(!spawn.blocked);assert.deepEqual(state.resets,[CAMPUS]);
  // the same on the way home (H)
  state.loaded=false;state.problem='dropped';await spawn.goHome();assert(spawn.blocked);assert.equal(state.screen,'error');
  state.loaded=true;await state.retry();assert(!spawn.blocked);assert.deepEqual(state.resets.at(-1),CAMPUS);
}
{ // fast travel: onto the road by the place and along it; a street takes its own small road, a town or a plane the paved one
  const paths=[{kind:'gravel',w:4,pts:[[0,0],[0,100]]},{kind:'asphalt',w:10,pts:[[40,0],[40,100]]}],loaded={value:true};
  const world={tiles:new Map([[0,{sourcePaths:paths}]]),mapContains:()=>true,loadedAt:()=>loaded.value,spawnProgress:()=>({done:loaded.value?2:0,total:2}),
    heightAt:()=>5,waterLevelAt:()=>-1,surfaceAt:x=>x>20?3:4,buildingsNear:()=>[]};
  let back=0;const deps={world,remember:()=>()=>back++,distance:m=>`${Math.round(m)} m`},{spawn,state,car}=session({deps});car.kind='car';
  assert.equal(await spawn.travel({x:0,z:50,type:'street',name:'A Lane'}),'placed');assert(!spawn.choosing);assert.equal(state.starts,1);assert.equal(state.screen,null);
  assert.deepEqual(state.resets.at(-1).map(v=>+v.toFixed(2)),[-1,50,0]);assert.deepEqual(spawn.point.map(v=>+v.toFixed(2)),[-1,50],'H comes back here');
  const seen=[];assert.equal(await spawn.travel({x:0,z:50,type:'town'},{shown:s=>seen.push(s.fraction)}),'placed');assert(state.resets.at(-1)[0]>35);assert.deepEqual(seen,[1]);
  assert.equal(await spawn.travel({x:0,z:50,yaw:3.1,type:'pin'}),'placed');assert.deepEqual(state.resets.at(-1).map(v=>+Math.abs(v).toFixed(2)),[1,50,3.14],'the way round that is asked for');
  car.kind='jet';await spawn.travel({x:0,z:50,type:'street'});assert(state.resets.at(-1)[0]>35);car.kind='car';
  await spawn.travel({x:0,z:900,type:'town'});assert.match(state.said.at(-1),/nearest road is 81\d m/);
  const n=state.resets.length;loaded.value=false;state.problem='dropped';assert.equal(await spawn.travel({x:0,z:50,type:'town'}),'failed');assert.equal(back,1);assert.equal(state.said.at(-1),'dropped');assert(!spawn.blocked);
  state.problem=null;assert.equal(await spawn.travel({x:0,z:50,type:'town'},{stop:()=>true}),'stopped');assert.equal(back,1,'a race that took the vehicle keeps it');assert.equal(state.resets.length,n);
  loaded.value=true;paths.length=0;assert.equal(await spawn.travel({x:0,z:50,type:'town'}),'failed');assert.equal(back,2);assert.match(state.said.at(-1),/no safe road/);
}
assert.equal(createSpawn().point,null);
const g=buildCampusGateGeometry(()=>100);g.computeBoundingBox();assert(g.boundingBox.min.y>=100);
const p=g.attributes.position,c=Math.cos(CAMPUS_GATE.yaw),s=Math.sin(CAMPUS_GATE.yaw);
for(let i=0;i<p.count;i++){assert(Number.isFinite(p.getY(i)));const u=(p.getX(i)-CAMPUS_GATE.x)*c-(p.getZ(i)-CAMPUS_GATE.z)*s;assert(Math.abs(u)>7.8,'gate must leave the driveway open');}
g.dispose();console.log('PASS: Drive, Continue (safe and unsafe), shared links, fast travel, map choice, terrain wait, dropped connection and Try again, home return, fresh session, open gate geometry');
