import test from 'node:test';
import assert from 'node:assert/strict';
import { games, startRound, updateRound, validRound } from '../game/src/mp/round.js';
const driver = (n,x) => ({id:String(n).padStart(12,'0'),x,y:0,z:0,speed:12});
const a=driver(0,0), b=driver(1,4), c=driver(2,40);
const start = mode=>startRound(mode,60,250,a,0);
const row = (r,d)=>r.rows.find(p=>p.id===d.id);
test('tag passes once on touch and cannot bounce back immediately',()=>{
  const r=start('tag');
  assert.equal(row(updateRound(r,[a,b],1000),b).score,1);
  assert.equal(row(updateRound(r,[a,b],2000),b).role,'It');
  assert.equal(row(updateRound(r,[a,b],2500),b).role,'It');
});
test('cops catch once per five seconds, distant robber earns escape points',()=>{
  const r=start('cops');
  const s=updateRound(r,[a,b,c],2000);
  assert.equal(row(s,a).score,5); assert.equal(row(s,b).role,'Caught');
  assert.equal(row(s,c).score,1);
  assert.equal(row(updateRound(r,[a,b,c],6000),a).score,5);
  assert.equal(row(updateRound(r,[a,b,c],7000),a).score,10);
});
test('convoy needs two moving drivers close to the leader',()=>{
  const r=start('convoy');
  assert.equal(row(updateRound(r,[a,{...b,speed:0}],1000),a).score,0);
  const s=updateRound(r,[a,b,{...c,x:80}],2000);
  assert.equal(row(s,a).score,1); assert.equal(row(s,b).score,1); assert.equal(row(s,c).score,0);
});
test('hill pays only the closest driver inside 30 metres',()=>{
  const r=start('hill');
  const s=updateRound(r,[a,b,c],1000);
  assert.equal(row(s,a).score,1); assert.equal(row(s,b).score,0);
  assert.equal(row(updateRound(r,[b,c],2000),b).score,1);
});
for (const mode of Object.keys(games)) test(mode+' handles late join, departure, return, empty area and timeout',()=>{
  const r=start(mode);
  const drivers=Array.from({length:8},(_,i)=>driver(i,10*i));
  const s=updateRound(r,drivers.slice(0,7),1000);
  const late=updateRound(r,drivers,1250);
  assert.equal(late.rows.length,8); assert.equal(row(late,drivers[7]).score,0);
  assert.equal(updateRound(r,drivers.slice(1),1500).rows.length,7);
  assert.equal(row(updateRound(r,drivers,1750),a).score,row(s,a).score);
  assert.ok(updateRound(r,[a,driver(1,251)],2000).waiting);
  const end=updateRound(r,drivers,61000);
  assert.equal(end.left,0); assert.ok(validRound(end));
  assert.ok(!validRound({...end,rows:[...end.rows,...end.rows,...end.rows]}));
});
