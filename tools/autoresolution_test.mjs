// Settings → Graphics → Automatic resolution in Node (game/src/autoresolution.js): simulated graphics chips, processors
// and screens. node tools/autoresolution_test.mjs
import assert from 'node:assert/strict';
import { SCALES, createAutoResolution } from '../game/src/autoresolution.js';

// a computer: the frame takes the longer of the processor's and the graphics chip's time (pixel part × scale²), never
// less than the screen's refresh; frames that miss it land on either side of it, like a real queue. Returns every change.
function play(c, seconds, { gpu = 0, fixed = 0, cpu = 5, hz = 60, playing = true, loading = false, spike = null, noise = 0 } = {}, log = []) {
  const refresh = 1000 / hz; let t = 0, owed = 0, k = 0;
  while (t < seconds * 1000) {
    const wobble = 1 + noise * Math.sin(k * 0.7) * Math.cos(k * 0.013);
    const work = Math.max(cpu, fixed + gpu * c.scale ** 2) * wobble;
    owed += Math.max(work, refresh);
    let ms = Math.max(refresh, Math.floor(owed / refresh + 1e-9) * refresh); owed -= ms;
    if (spike && k % spike.every === spike.every - 1) ms = spike.ms;
    k++; t += ms;
    if (c.add(Math.min(ms, 100), playing, loading)) log.push([Math.round(t / 100) / 10, c.scale]);   // main.js caps dt at 100 ms
  }
  return log;
}
let n = 0;
const test = (name, fn) => { fn(); n++; console.log('ok', name); };

test('steady slow graphics chip: steps down until smooth, then stays', () => {
  const c = createAutoResolution(), log = play(c, 60, { gpu: 24 });
  assert.deepEqual(log.map(l => l[1]).slice(0, 2), [0.9, 0.8]);
  assert(log[0][0] >= 7, `several seconds of evidence first (${log[0][0]} s)`);
  assert(log[1][0] - log[0][0] >= 7, 'and between changes');
  const long = play(c, 1800, { gpu: 24 });
  assert(long.length <= 14, `half an hour: at most 7 tries upward, further and further apart (${long.length} changes)`);
  assert(long.every(l => l[1] >= 0.8), 'no more than one step around the right one');
  assert(long.at(-1)[0] - long.at(-3)[0] > 300, 'the waits grow');
});
test('hopelessly slow graphics chip: stops at 60%', () => {
  const c = createAutoResolution(), log = play(c, 200, { gpu: 90 });
  assert.deepEqual(log.map(l => l[1]), [0.9, 0.8, 0.7, 0.6]); assert.equal(Math.min(...SCALES), 0.6);
});
test('slow processor: two tries, back to full resolution, left alone', () => {
  for (const cpu of [22, 28, 40]) for (const noise of [0, 0.1]) {
    const c = createAutoResolution(), log = play(c, 280, { gpu: 8, cpu, noise });
    assert.deepEqual(log.map(l => l[1]), [0.9, 0.8, 1], `${cpu} ms, noise ${noise}`); assert(c.leaving);
  }
});
test('graphics chip slow, then the processor is the limit: keeps the step that helped', () => {
  const c = createAutoResolution(), log = play(c, 120, { gpu: 34, cpu: 24 });
  assert.deepEqual(log.map(l => l[1]), [0.9, 0.8, 0.7, 0.6, 0.8]);
});
test('slowness that begins part-way through a window still finds its step', () => {
  for (let at = 10; at < 13; at += 0.25) {
    const c = createAutoResolution(); play(c, at, { gpu: 8 });
    const log = play(c, 40, { gpu: 62 }); assert.deepEqual(log.map(l => l[1]), [0.9, 0.8, 0.7, 0.6], `begins at ${at} s`);
  }
});
test('single long frames change nothing', () => {
  assert.deepEqual(play(createAutoResolution(), 300, { gpu: 8, spike: { every: 60, ms: 90 } }), []);
  assert.deepEqual(play(createAutoResolution(), 300, { gpu: 8, spike: { every: 100, ms: 900 } }), []);
});
test('120 and 144 Hz screens: fine at 120 and at 70 fps; slow under 54', () => {
  for (const hz of [120, 144]) {
    assert.deepEqual(play(createAutoResolution(), 120, { gpu: 5, hz }), []);
    assert.deepEqual(play(createAutoResolution(), 120, { gpu: 14, hz }), []);
    const c = createAutoResolution(); play(c, 60, { gpu: 24, hz }); assert(c.scale <= 0.9 && c.scale >= 0.8);
  }
});
test('a 50 Hz screen is not slow for ever: resolution does not help, left alone', () => {
  const c = createAutoResolution(); play(c, 60, { gpu: 5, hz: 50 }); assert.equal(c.scale, 1); assert(c.leaving);
});
test('hidden tab, menus and loading are not evidence', () => {
  const c = createAutoResolution();
  assert.deepEqual(play(c, 120, { gpu: 60, playing: false }), []);
  assert.deepEqual(play(c, 120, { gpu: 60, loading: true }), []);
  for (let i = 0; i < 40; i++) { play(c, 5, { gpu: 60 }); play(c, 1, { gpu: 60, playing: false }); }
  assert.equal(c.scale, 1, 'a menu every 5 s: the evidence starts over');
  for (let i = 0; i < 6; i++) { play(c, 2, { gpu: 60 }); play(c, 2, { gpu: 60, loading: true }); }
  assert(c.scale < 1, 'play between loading tiles adds up');
});
test('recovery: up again one step at a time when the slow scene is over', () => {
  const c = createAutoResolution(); play(c, 90, { gpu: 40 }); assert(c.scale <= 0.7);
  const log = play(c, 300, { gpu: 10 });
  assert.equal(c.scale, 1); assert(log.every((l, i) => i === 0 || l[1] > log[i - 1][1]), 'only upward');
  assert(log.every((l, i) => i === 0 || l[0] - log[i - 1][0] >= 20), 'at least 20 s apart');
});
test('noise around the limit does not hunt', () => {
  for (const gpu of [16, 17, 18, 19]) {
    const log = play(createAutoResolution(), 900, { gpu, noise: 0.08 });
    assert(log.length <= 14, `${gpu} ms: ${log.length} changes in 15 min`);
  }
});
test('reset: full resolution, evidence and waits forgotten', () => {
  const c = createAutoResolution(); play(c, 60, { gpu: 60 }); c.reset(); assert.equal(c.scale, 1); assert(!c.leaving);
});
console.log(`PASS autoresolution_test: ${n} tests`);
