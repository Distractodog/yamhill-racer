// Real ground-vehicle contacts on a flat road, plus airborne escape and course-end rules.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { applyVehicleType } from '../game/src/vehicletypes.js';
import { makeWorld } from '../game/src/data.js';
import { Glider } from '../game/src/glider.js';
import { Bike } from '../game/src/bike.js';
import { makeTrack } from '../game/src/track.js';
import { makeRaceBarriers, raceBounds, BARRIER_WIDTH, BARRIER_HEIGHT } from '../game/src/racebarriers.js';
import { buildRaceBarrierModel } from '../game/src/racebarriermodel.js';

export function testRaceBarriers() {
  const points = Array.from({length: 526}, (_, i) => [0, -100 + i * 4, 6]);
  let layer;
  const world = { heightAt:()=>0, terrainAt:()=>0, groundAt:()=>0, surfaceAt:()=>3, waterLevelAt:()=>-Infinity,
    normalAt:(_x,_z,n)=>n.set(0,1,0), treesNear(){}, buildingsNear:()=>[], loadedAt:()=>true,
    extent:[-10000,-10000,10000,10000], rampAt:()=>0, collideRaceBarriers:(v,dt)=>layer?.collide(v,dt) };
  const input = {throttle:0,brake:0,steer:0,handbrake:false}, dt=1/120, up=new THREE.Vector3();
  const types = [['car','race'],['car','suv'],['car','truck'],['bike','dirt'],['bike','sport']];
  const footprint = v => v.half || {x:1.2,front:1.95,back:-1.95};
  const point = new THREE.Vector3();
  function bodyTop(v) {
    const h=footprint(v); let top=-Infinity;
    for(const x of [-h.x,h.x]) for(const z of [h.back,h.front])
      top=Math.max(top,point.set(x,0,z).applyQuaternion(v.quat).y+v.pos.y);
    return top;
  }
  function wheelBottoms(v) {
    const up=new THREE.Vector3(0,1,0).applyQuaternion(v.quat);
    return v.wheels.map(w => {
      if(w.mount) point.copy(w.mount); else point.set(0,0,w.z);
      return point.applyQuaternion(v.quat).add(v.pos).addScaledVector(up,-v.wheelReach()+w.comp).y;
    });
  }
  let cases=0, maxGain=0;
  for (const [kind,type] of (process.argv.includes('--funnel') ? [] : types)) {
    const v=kind==='car'?new Car(world,{...TUNING_DEFAULTS}):new Bike(world);
    applyVehicleType(v,type);
    for (const kmh of [60,150,300]) for (const angle of [5,15,30,45,60,85,90]) for (const side of [-1,1]) for(const throttle of [0,1]) {
      layer = makeRaceBarriers(points,world);
      const yaw=angle*Math.PI/180*side, h=footprint(v);
      const support=h.x*Math.abs(Math.cos(yaw))+Math.max(h.front,-h.back)*Math.abs(Math.sin(yaw));
      v.reset(side*(6-BARRIER_WIDTH/2-support-.8),0,yaw);
      for(let i=0;i<240;i++)v.step(dt,input);
      const baseBody=bodyTop(v), baseWheels=wheelBottoms(v), bounds=raceBounds(makeTrack(points));
      v.vel.set(Math.sin(yaw)*kmh/3.6,0,Math.cos(yaw)*kmh/3.6);
      let hit=false, gain=0;
      const label=`${type} ${kmh} km/h / ${angle}° / side ${side} / throttle ${throttle}`;
      for(let i=0;i<240;i++) {
        v.step(dt,{...input,throttle}); hit ||= v.hit>0;
        assert([...v.pos,...v.vel,...v.quat,...v.ang].every(Number.isFinite),`${label}: nonfinite state`);
        // Ethan (2026-11-30): crashes should flip cars. A severe hit (300 km/h at 45°+) may roll a car; milder ones must not.
        if(kmh<300||angle<45) assert(up.set(0,1,0).applyQuaternion(v.quat).y>0, `${label}: flipped`);
        assert(!bounds.update(v,dt),`${label}: left race`);
        for(const x of [-h.x,h.x]) for(const z of [h.back,h.front]) {
          point.set(x,0,z).applyQuaternion(v.quat).add(v.pos);
          assert(Math.abs(point.x)<=6-BARRIER_WIDTH/2+1e-3,`${label}: footprint inside barrier at ${point.x}`);
        }
        gain=Math.max(gain,bodyTop(v)-baseBody,...wheelBottoms(v).map((y,j)=>y-baseWheels[j]));
        // Rollover contact can raise the chassis during a scrape. It must never lift
        // the lowest tyre above the wall top, which would let the vehicle climb over.
        if(kmh<300||angle<45) assert(Math.min(...wheelBottoms(v))<BARRIER_HEIGHT,`${label}: tyres cleared wall top`);   // a rolled car's tyres face up; footprint check above still applies
      }
      assert(hit, `${label}: test must hit wall`);
      if(!throttle) assert(v.vel.length()<kmh/3.6, `${label}: impact loses speed`);
      maxGain=Math.max(maxGain,gain);cases++;
    }
  }
  if(cases) console.log(`PASS ${cases} barrier impacts: race/SUV/truck/dirt/sport, 60/150/300 km/h × 5/15/30/45/60/85/90° from parallel × both sides × coast/throttle; max body/wheel rise ${maxGain.toFixed(4)} m`);
  // Exercise the real world query layer: race barriers must never become wheel/ground support.
  const realWorld=makeWorld({tile:2000,hstep:1,tiles:[[0,0]],extent:[-1000,-1000,1000,1000],spawn:[0,0]});
  realWorld.add({...world,tx:0,tz:0,x0:-1000,z0:-1000,buildings:[],treeCount:0});
  const samples=[];
  for(let x=5.5;x<6.5;x+=.05) samples.push([x,realWorld.heightAt(x,0),realWorld.normalAt(x,0).toArray()]);
  realWorld.setRaceBarriers(makeRaceBarriers(points,realWorld));
  for(const [x,height,normal] of samples) {
    assert.equal(realWorld.heightAt(x,0),height,'barrier must not add ground height');
    assert.deepEqual(realWorld.normalAt(x,0).toArray(),normal,'barrier must not tilt ground normals');
  }
  // A real baked ramp profile must launch the vehicle before it can cross the wall; no injected height or vertical velocity.
  const jumpPoints=Array.from({length:51},(_,i)=>[0,-100+i*4,24]);
  realWorld.setFixedRamps([{x:-12,z:0,yaw:Math.PI/2,w:10}]);
  realWorld.setRaceBarriers(makeRaceBarriers(jumpPoints,realWorld));
  for(const kind of ['car','bike']) {
    const jumper=kind==='car'?new Car(realWorld,{...TUNING_DEFAULTS}):new Bike(realWorld);
    jumper.reset(-23,0,Math.PI/2);
    for(let i=0;i<240;i++)jumper.step(dt,input);
    jumper.vel.set(150/3.6,0,0);
    const bounds=raceBounds(makeTrack(jumpPoints)); let launched=false, crossed=false, dnf=false;
    for(let i=0;i<600&&!dnf;i++) {
      jumper.step(dt,input);
      launched ||= !jumper.grounded && jumper.pos.x>-12 && jumper.pos.y>2;
      if(jumper.pos.x>24 && !crossed) {
        assert(launched && !jumper.grounded,`${kind}: ramp jump must be airborne at crossing`);
        assert(Math.min(...wheelBottoms(jumper))>BARRIER_HEIGHT,`${kind}: tyres clear the wall top`);
        crossed=true;
      }
      dnf=bounds.update(jumper,dt);
    }
    assert(launched && !dnf,`${kind}: ramp-launched jump recovers inside the funnel`);
  }
  console.log('PASS real world height/normal isolation and car/bike ramp-launched funnel recovery');
  // A full-wall crossing in one step still hits, with no changes to height, vertical speed or rotation.
  layer=makeRaceBarriers(points,world);
  const fast=new Car(world,{...TUNING_DEFAULTS});fast.reset(0,0,Math.PI/2);
  fast.vel.set(300,1,12);fast.pos.x=10;fast.grounded=true;
  const beforeY=fast.pos.y, beforeQ=fast.quat.clone(), beforeAng=fast.ang.clone();
  assert(layer.collide(fast,1/30)>0,'swept footprint catches a full-wall crossing');
  assert(fast.pos.x<6 && fast.vel.x<0 && fast.vel.z>11,'wall bounces normal speed, retains scrape speed');
  assert.equal(fast.pos.y,beforeY);assert.equal(fast.vel.y,1);
  assert(fast.quat.equals(beforeQ)&&fast.ang.equals(beforeAng),'wall gives no angular impulse');
  fast.reset(4.8,0,0);fast.quat.setFromAxisAngle(new THREE.Vector3(0,0,1),Math.PI/6);
  fast.pos.y=fast.wheelReach()+BARRIER_HEIGHT+.1;fast.grounded=false;fast.vel.set(10,0,0);
  assert(layer.collide(fast,dt)>0,'a low tilted wheel still hits even when the centre clears');
  const junction=[[0,0,3],[4,0,7],[8,0,9],[12,0,7],[16,0,5],[17,-2,7],[15,-6,11],[13,-10,9],[12,-14,6]];
  const joined=makeRaceBarriers(junction,world), probe=new Car(world,{...TUNING_DEFAULTS});
  for(const [x,z] of junction) {
    probe.reset(x,z,0); const before=probe.pos.clone();joined.collide(probe,dt);
    assert(probe.pos.equals(before),'overlapping junction edges must not wall off the route centre');
  }
  layer=makeRaceBarriers(points,world);
  const car=new Car(world,{...TUNING_DEFAULTS}); car.reset(0,0,Math.PI/2);
  // Launch outwards from 1 m inside either wall at 30 m/s and 20 degrees up.
  for (const side of [-1,1]) {
    car.reset(side*5,0,side*Math.PI/2); car.pos.y=car.wheelReach()+BARRIER_HEIGHT+.1;
    car.grounded=false; car.vel.set(side*30*Math.cos(Math.PI/9),30*Math.sin(Math.PI/9),0);
    const bounds=raceBounds(makeTrack(points)); let contact=false, landed=false;
    for(let i=0;i<720;i++) {
      car.step(dt,input); contact ||= car.hit>0;
      assert(!bounds.update(car,dt),'funnel launch never DNFs or grounds outside');
      if(i>10 && car.grounded) { landed=true; break; }
    }
    assert(contact && landed,'outward launch meets funnel and lands inside');
  }
  // Direct plane response: inward/upward unit normal, tangential friction, no angular impulse.
  for(const height of [25,50]) {
    car.reset(height+5,0,0);car.pos.y=height;car.grounded=false;car.vel.set(30,-4,8);
    const planeQ=car.quat.clone(), planeAng=car.ang.clone();
    const tangent=(car.vel.x+car.vel.y)*Math.SQRT1_2, along=car.vel.z;
    assert(layer.collide(car,dt)>0,'slope catches contacts well outside the wall grid');
    assert(Math.abs(car.vel.y-car.vel.x)<1e-8,'normal velocity is removed');
    assert(Math.abs((car.vel.x+car.vel.y)*Math.SQRT1_2-tangent*.98)<1e-8);
    assert(Math.abs(car.vel.z-along*.98)<1e-8,'tangential friction is .98');
    assert(car.quat.equals(planeQ)&&car.ang.equals(planeAng),'slope adds no angular impulse');
  }
  // Both real glider paths must reach the shared collider before testing touchdown.
  for(const kind of ['car','bike']) {
    const flyer=kind==='car'?new Car(world,{...TUNING_DEFAULTS}):new Bike(world);
    const wing=new Glider(flyer);
    flyer.reset(30,0,Math.PI/2);flyer.pos.y=25;flyer.grounded=false;flyer.vel.set(30,0,0);
    wing.deploy();flyer.step(dt,input);
    assert(flyer.hit>0 && flyer.pos.x<30 && flyer.pos.y>25,`${kind} glider meets funnel`);
  }
  const hairpin=makeRaceBarriers([[0,-50,6],[0,50,6],[100,50,6],[100,-50,6]],world);
  car.reset(0,0,0);car.pos.y=4;car.grounded=false;car.vel.set(0,0,20);
  const hairpinPos=car.pos.clone();assert.equal(hairpin.collide(car,dt),0);
  assert(car.pos.equals(hairpinPos),'distant hairpin leg cannot pull a flyer off its own road');
  const hover={pos:new THREE.Vector3(20,100,0),grounded:false}; const timer=raceBounds(makeTrack(points));
  for(let i=0;i<360;i++)assert.equal(timer.update(hover,dt),false,'3 s airborne inside funnel is allowed');
  let dnf=false;
  for(let i=0;i<122;i++)dnf=timer.update(hover,dt);
  assert(dnf,'airborne outside for four seconds reaches safety timeout');
  const parked={pos:new THREE.Vector3(7.1,.6,2),quat:new THREE.Quaternion(),grounded:true};
  assert(raceBounds(makeTrack(points)).update(parked,dt),'parked parallel just fully outside must DNF');
  parked.pos.x=6.5;assert(!raceBounds(makeTrack(points)).update(parked,dt),'partially inside is not DNF');
  timer.reset(); hover.pos.x=0; assert.equal(timer.update(hover,2),false,'inside overhead stays in race');
  hover.pos.x=20; hover.grounded=true; assert(timer.update(hover,dt),'landing outside ends immediately');
  car.reset(0,-105,0);car.vel.set(0,0,10);const p=car.pos.clone();layer.collide(car,dt);
  assert(car.pos.equals(p),'start is physically open');
  car.reset(0,2005,0);const end=car.pos.clone();layer.collide(car,dt);assert(car.pos.equals(end),'finish is physically open');
  // The elevated slopes have no caps either, including outside the low-wall grid.
  for(const z of [-105,2005]) {
    car.reset(20,z,0);car.pos.y=10;car.grounded=false;car.vel.set(0,0,0);
    const before=car.pos.clone();layer.collide(car,dt);
    assert(car.pos.equals(before),'elevated course ends stay open');
  }
  car.reset(6-BARRIER_WIDTH/2-footprint(car).x-.3,0,0);car.vel.set(0,0,30);car.grounded=true;
  const parallel=car.pos.clone();assert.equal(layer.collide(car,dt),0);
  assert(car.pos.equals(parallel) && car.vel.z===30,'parallel driving .3 m from low wall is unaffected');
  // Real baked courses repeat their final point: neither side may collapse onto
  // the centreline and form a V-shaped cap. Include duplicate starts/interior points.
  const repeated=makeRaceBarriers([[0,0,6],[0,0,6],[0,10,6],[0,10,6],[0,20,6],[0,20,6]],world);
  for(const s of repeated.segments) {
    assert.equal(Math.abs(s.ax),6,'duplicate point keeps the wall at the road edge');
    assert.equal(Math.abs(s.bx),6,'duplicate finish cannot cap the road');
  }
  for(let z=16;z<=24;z+=.25) {
    car.reset(0,z,0);car.vel.set(0,0,80);const before=car.pos.clone();repeated.collide(car,dt);
    assert(car.pos.equals(before),'vehicle can cross repeated finish point with solid barriers');
  }
  // One mesh, low wall and cap, linear colour attributes, and finite geometry.
  const model=buildRaceBarrierModel(layer); assert(model.mesh.isMesh);assert.equal(model.mesh.children.length,0);
  const pos=model.mesh.geometry.attributes.position;
  for(let i=0;i<pos.count;i++) assert(pos.getY(i)<=0.65001 && pos.getY(i)>=-0.081);
  assert(model.mesh.geometry.attributes.normal.getY(24)>.99, 'top normals face upward');
  model.dispose();
  let loaded=false;
  const streamed=buildRaceBarrierModel(makeRaceBarriers([[0,0,6],[0,4,6]],{groundAt:()=>12,loadedAt:()=>loaded}));
  const geometry=streamed.mesh.geometry, attribute=geometry.attributes.position;
  assert.equal(geometry.drawRange.count,0,'unloaded ground draws no wall at sea level');
  loaded=true;streamed.update();assert.equal(geometry.attributes.position,attribute,'streaming reuses GPU buffers');
  assert.equal(geometry.drawRange.count,120);assert(Math.abs(geometry.boundingSphere.center.y-12.285)<.001);
  streamed.dispose();
  console.log('PASS barriers: no escape/flip/NaN/climb; funnel recovery/hover timeout/landing DNF; open ends; one low mesh');
}
if (process.argv[1]?.endsWith('race_barrier_test.mjs')) testRaceBarriers();
