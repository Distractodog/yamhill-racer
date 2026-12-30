// Load the committed tile. Compare ground above the culvert with the original
// road, then drive a stock car across the channel and along the road.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { makeWorld, makeTileData } from '../game/src/data.js';
import { readTileData } from '../game/src/tilepack.js';
import { Car, TUNING_DEFAULTS } from '../game/src/car.js';
import { prepare, section } from '../game/src/creek.js';

const W = JSON.parse(fs.readFileSync('game/assets/world.json'));
const data = await readTileData(async f => {
  const b = fs.readFileSync('game/assets/tiles/-3_0/'+f);
  return b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
},W.packed);
const load = () => makeTileData(W,-3,0,structuredClone(data));
const original=load();
function drive(world,street) {
  const car=new Car(world,{...TUNING_DEFAULTS});
  const point = street ? d=>section(0).point(d,0) : d=>section(-67).point(d,0);
  const [x,,z]=point(-14), end=point(14), yaw=Math.atan2(end[0]-x,end[2]-z);
  car.reset(x,z,yaw);
  const input={throttle:.32,brake:0,steer:0,handbrake:false,lean:false};
  let entered=false, left=false, vy=0, step=0, before=car.pos.y;
  for (let i=0;i<1200;i++) {
    car.step(1/120,input);
    const {x:px,y,z:pz}=car.pos;
    assert(Number.isFinite(px+y+pz+car.vel.length()));
    const wet=world.waterLevelAt(px,pz)>-Infinity;
    if (wet) entered=true;
    else if (entered) left=true;
    if (i>90) vy=Math.max(vy,Math.abs(car.vel.y));
    step=Math.max(step,Math.abs(y-before)); before=y;
    if ((px-x)*Math.sin(yaw)+(pz-z)*Math.cos(yaw)>28) {
      assert(street ? !entered && vy<.7 : entered && left && !wet);
      assert(step<.12);
      return [vy.toFixed(3),step.toFixed(3)];
    }
  }
  assert.fail('car stopped before the far bank');
}
{
  const td=load(), world=makeWorld(W), t=performance.now();
  const build=prepare(td);
  let result;
  do { result=build.next(); } while (!result.done);
  result.value.install();
  const ms=performance.now()-t;
  world.add(td);
  let dry=0, up=0, last=Infinity, bump=0, depth=0;
  for (let i=-1650;i<=1650;i++) {
    const {x,z}=section(i/10), h=td.waterLevelAt(x,z);
    if (h===-Infinity) { if(Math.abs(i)>80) { dry++; if (process.env.V) console.log("dry",i) }; continue; }
    if (process.env.V && h>last+.001) console.log("up",i,h,last); up=Math.max(up,h-last); last=h;
    depth=Math.max(depth,h-td.heightAt(x,z));
  }
  for (let i=-60;i<=60;i++) for (let j=-16;j<=16;j++) {
    const [x,,z]=section(j*.25).point(i*.25,0);
    assert.equal(td.waterLevelAt(x,z),-Infinity);
    bump=Math.max(bump,Math.abs(td.heightAt(x,z)-original.heightAt(x,z)));
  }
  console.log('build ms',ms.toFixed(1),'dry samples',dry,'max uphill',up.toFixed(4),'depth',depth.toFixed(2),'road delta',bump.toFixed(5));
  console.log('peak vertical m/s and step m, street',drive(world,true),'bank',drive(world,false));
  assert(bump<.001 && dry===0 && up<.001);
}
