import assert from 'node:assert/strict';
import { Jet } from '../game/src/jet.js';
const world = { extent: [-10000,-10000,10000,10000], spawn:[0,0], heightAt:()=>0, surfaceAt:()=>0, treesNear(){}, buildingsNear:()=>[], waterLevelAt:()=>-Infinity, loadedAt:()=>true };
const j = new Jet(world);
j.reset(0,0,0); j.pos.y=3; j.vel.set(80,-35,60); j.mode='air';
const start=j.pos.clone(); j.crash('hard');
// exactly as it flew: its speed, place and attitude, the model in one piece at its own size
assert.equal(j.vel.length(),Math.hypot(80,35,60)); assert.equal(j.pos.y,3); assert.equal(j.mesh.scale.y,1);
let high=0, slow=0;
for(let n=0;n<780;n++) { j.savePrev(); j.step(1/120,{}); j.interpolate(1); j.syncMesh(1/120); if(n>60)high=Math.max(high,j.pos.y); if(j.vel.length()<2)slow++; assert(Number.isFinite(j.pos.y)); }
assert(high<8, `no rubber bounce, but it rose to ${high.toFixed(1)} m`); assert(slow>30, 'it comes to rest');
assert(j.pos.distanceTo(start)>20); assert.equal(j.mode,'crashed');
// what broke off is drawn where the physics has it, and the body has as many triangles less as the parts have
const cut=j.mesh.userData.breakup, shown=cut.groups.filter(g=>g.visible).length; assert.equal(shown,j.wreck.pieces.length); assert(shown>0);
j.mesh.updateMatrixWorld(true); for(const p of j.wreck.pieces) assert(cut.groups[p.part-1].getWorldPosition(p.pos.clone()).distanceTo(p.renderPos)<1e-3);
for(const s of cut.sheets) { let n=0; for(const [k,o] of s.pieces) if(cut.groups[k-1].visible) n+=o.geometry.drawRange.count; if(s.mesh.geometry===s.own) assert.equal(s.own.drawRange.count+n,(s.was.userData.n||s.was.index?.count||s.was.attributes.position.count)/3*3|0); }
let respawned=0;
j.respawn=()=>{respawned++;return [0,200,0,0,450];};
for(let n=0;n<65;n++)j.step(1/120,{});
assert.equal(j.wreck,null); assert(cut.groups.every(g=>!g.visible)); assert(cut.sheets.every(s=>s.mesh.geometry===s.was),'whole again');
assert.equal(respawned,1); assert.equal(j.mode,'air'); assert.equal(j.mesh.scale.y,1);
console.log(`PASS: ${shown} parts broke off, momentum retained, at rest, model whole again after 7 s and race air respawn called once`);
