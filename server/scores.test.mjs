import test from 'node:test';
import assert from 'node:assert/strict';
import races from '../game/assets/challenges.json' with { type:'json' };
import { ghostCourse } from '../game/src/ghostformat.js';
import { crossedRaceGate } from '../game/src/racecourse.js';
import { memoryBoard } from './local-scores.mjs';
import { MAX_BYTES } from './scores.mjs';

const race = races[3], course = ghostCourse(race);
function entry(step = .05) {
  const samples = [], splits = [];
  let prev;
  for (const [x,z] of race.track.slice(0,-1)) {
    const t = samples.length*step, p = {x,z};
    samples.push([t,x,100,z,0,0,0,1]);
    if (prev && splits.length < race.gates.length-2 && crossedRaceGate(race.gates[splits.length+1],prev,p)) splits.push(t);
    prev = p;
  }
  return { key:'a'.repeat(32), name:'Test Driver', splits, run:{ course, kind:'car', time:samples.at(-1)[0], samples } };
}
const client = board => (body, suffix='') => board.fetch(new Request('http://test/scores?course='+course+suffix,
  body ? { method:'POST', body:JSON.stringify(body) } : {}));

test('save, anonymous list, replay, faster replacement, private removal', async () => {
  const call = client(memoryBoard()), b = entry();
  assert.equal(await (await call(b)).json(),'saved');
  const [row] = await (await call()).json();
  assert.deepEqual(Object.keys(row).sort(),['date','id','name','time']);
  assert.deepEqual(await (await call(null,'&ghost='+row.id)).json(),b.run);
  assert.equal(await (await call(entry(.06))).json(),'slower');
  assert.equal(await (await call(entry(.04))).json(),'saved');
  assert.equal((await call(null,'&ghost='+row.id)).status,404);
  await call({key:'b'.repeat(32),remove:true});
  assert.equal((await (await call()).json()).length,1);
  await call({key:b.key,remove:true});
  assert.deepEqual(await (await call()).json(),[]);
});
test('impossible, tampered, missing and oversized recordings', async () => {
  for (const mutate of [b=>b.name='!', b=>b.run.course='old', b=>b.run.kind='bike', b=>b.run.time++,
    b=>b.splits.reverse(), b=>b.splits[0]++, b=>b.run.samples[5][1]+=300, b=>b.run.samples.pop(),
    b=>{for(const s of b.run.samples) s[1]+=Math.min(30,s[0]*10);}, b=>b.run=null]) {
    const b = entry(); mutate(b);
    assert.equal((await client(memoryBoard())(b)).status,422,String(mutate));
  }
  assert.equal((await client(memoryBoard())(entry(.004))).status,422);
  assert.equal((await client(memoryBoard())('x'.repeat(MAX_BYTES))).status,413);
});
test('floods per key and across keys', async () => {
  const call = client(memoryBoard());
  for (let i=0;i<61;i++) {
    const res = await call({key:Math.max(0,i-6).toString(16).padStart(32,'0'),remove:true});
    assert.equal(res.status,i===6 || i===60 ? 429 : 200);
  }
});

test('ranking is sorted, capped, and evicts the displaced ghost', async () => {
  const call = client(memoryBoard());
  let first;
  for (let i=0; i<=20; i++) {
    const b = entry(.08-i*.001);
    b.key = i.toString(16).padStart(32,'0');
    assert.equal(await (await call(b)).json(),'saved');
    if (!i) first = (await (await call()).json())[0];
  }
  const rows = await (await call()).json();
  assert.equal(rows.length,20);
  assert(rows.every((r,i) => !i || rows[i-1].time < r.time));
  assert.equal((await call(null,'&ghost='+first.id)).status,404);
});
