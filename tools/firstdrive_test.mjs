// The first drive's steps: cleared by doing them, in under a minute, shown once.   node tools/firstdrive_test.mjs
import assert from 'node:assert/strict';
import { STEPS, firstDriveSteps, isNewPlayer } from '../game/src/firstdrive.js';
const idle = () => ({ throttle: 0, brake: 0, steer: 0, speed: 0, resets: 0, camera: 0, map: false });
const DO = { drive: { throttle: 1, speed: 6 }, steer: { steer: 1, speed: 6 }, brake: { brake: 1 }, reset: { resets: 1 }, camera: { camera: 1 }, map: { map: true } };
let input = idle(), s = firstDriveSteps(input), t = 0;
const run = sec => { for (let i = 0; i < sec * 60; i++) { s.update(1 / 60, input); t += 1 / 60; } };
run(120); assert.equal(s.index, 0, 'waits for the player'); t = 0;
for (const [i, step] of STEPS.entries()) {
  assert.equal(s.index, i); Object.assign(input, DO[step.id]); run(.1); assert(s.ticked, step.id + ' is ticked off'); run(.9);
}
assert.equal(s.index, STEPS.length); assert(!s.finished, 'the closing line stays a while'); run(8); assert(s.finished); assert(t < 60);
// done early: passed over later
input = { ...idle(), resets: 3, camera: 1 }; s = firstDriveSteps(input); input.map = true; input.camera = 2; run(.1); input.map = false; assert.equal(s.index, 0);
Object.assign(input, DO.drive, DO.steer, DO.brake); run(1); assert.equal(STEPS[s.index].id, 'reset'); input.resets++; run(1); assert.equal(s.index, STEPS.length);
// steering while standing still, or throttle with no speed, is not driving
s = firstDriveSteps(input = { ...idle(), throttle: 1, steer: 1 }); run(1); assert.equal(s.index, 0); assert(!s.ticked);
const store = o => ({ getItem: k => o[k] ?? null });
assert(isNewPlayer(store({}))); assert(!isNewPlayer(store({ 'yr-first-drive-1': '1' }))); assert(!isNewPlayer(store({ 'yr-welcome-hidden-1': '1' })));
assert(!isNewPlayer({ getItem() { throw Error('blocked'); } }), 'no storage: it would come back every time');
console.log('PASS: six steps cleared by doing them, early ones passed over, under a minute, shown once');
