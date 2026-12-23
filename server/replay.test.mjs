// Exercise the published course versions, including air rings and narrow trails.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import races from '../game/assets/challenges.json' with { type:'json' };
import { ghostCourse } from '../game/src/ghostformat.js';
import { compact } from '../game/src/scores.js';
import { crossedRaceGate } from '../game/src/racecourse.js';
import { MAX_BYTES, plausible } from './scores.mjs';

function path(c) {
  if (c.track) return c.track.map(([x,z]) => ({x,y:100,z}));
  const points = [{...c.start,y:100}];
  for (const gate of c.gates.slice(1)) {
    const a = points.at(-1), count = Math.ceil(Math.hypot(gate.x-a.x,gate.z-a.z)/16);
    for (let i=1;i<count;i++) points.push({
      x:a.x+(gate.x-a.x)*i/count, y:a.y+(gate.y-a.y)*i/count, z:a.z+(gate.z-a.z)*i/count
    });
    points.push(gate);
  }
  return points;
}
for (const c of races) test('round trip '+c.id, () => {
  const samples = [], splits = [];
  let prev;
  for (const p of path(c)) {
    const t = samples.length*.05;
    samples.push([t,p.x,p.y,p.z,0,0,0,1]);
    if (prev && crossedRaceGate(c.gates[splits.length+1],prev,p)) {
      if (splits.length === c.gates.length-2) break;
      splits.push(t);
    }
    prev = p;
  }
  const run = compact({ kind:c.vehicle, course:ghostCourse(c), samples, time:samples.at(-1)[0] },splits);
  assert.equal(splits.length,c.gates.length-2);
  assert(JSON.stringify(run).length < MAX_BYTES);
  assert(plausible(c,run,splits));
  if (!c.track) {
    for (const s of run.samples) s[2]+=100;
    assert(!plausible(c,run,splits),'missing the rings');
  }
});

test('a 15 minute bike run fits the public replay budget', async () => {
  const {createGhostRecorder} = await import('../game/src/ghost.js');
  const c = races.find(r=>r.id==='bike-north-scramble');
  const v = {pos:{toArray:()=>[-625.179,220.671,254.337]},quat:{toArray:()=>[.7071,0,.7071,0]}};
  const recorder = createGhostRecorder(ghostCourse(c),'bike',v,.1);
  for (let i=1;i<=9000;i++) recorder.sample(i/10,v);
  const run = compact(recorder.finish(900,v),[]);
  assert.equal(run.time,900);
  assert(JSON.stringify(run).length < MAX_BYTES);
});
