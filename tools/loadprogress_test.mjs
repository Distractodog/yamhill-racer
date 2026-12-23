// The start screen's loading bar: real bytes and pieces, full only at the end, and a dropped connection noticed.
import assert from 'node:assert/strict';
import { createLoadProgress, progressText, LOST, SLOW } from '../game/src/loadprogress.js';
let time = 0, reply, online = true, hidden = false;
const scope = { fetch(url) { assert.equal(this, scope, 'fetch keeps its own this'); return reply(url); }, navigator: { get onLine() { return online; } } };
const p = createLoadProgress({ scope, now: () => time, hidden: () => hidden });
const url = (t, f) => `assets/tiles/${t}/${f}`;
const body = (chunks, size) => { let give; const s = new ReadableStream({ start(c) { give = c; } });
  return { response: new Response(s, { headers: { 'content-length': size } }), push: n => give.enqueue(new Uint8Array(n)), end: () => give.close(), break: () => give.error(new TypeError('network')) }; };
const settle = () => new Promise(r => setTimeout(r, 5));

const plain = new Response('x'); reply = () => Promise.resolve(plain);
assert.equal(await scope.fetch(url('0_0', 'a')), plain, 'nothing is wrapped while no start is loading');
p.start();
assert.equal(await scope.fetch('assets/world.json'), plain, 'only map pieces are counted');
let s = p.read({ done: 0, total: 1 }); assert.equal(s.fraction, 0);
const parts = Array.from({ length: 6 }, () => body([], 100)); let i = 0; reply = () => Promise.resolve(parts[i++].response);
const got = await Promise.all(parts.map((_, n) => scope.fetch(url('0_0', 'f' + n)))), read = got.map(r => r.arrayBuffer());
parts[0].push(50); await settle(); time += 100;
s = p.read({ done: 0, total: 1 }); assert.equal(s.bytes, 50); assert(Math.abs(s.fraction - .85 * .5 / 6) < 1e-9, 'half of one of six files');
parts[0].push(50); for (const b of parts.slice(1)) b.push(100); for (const b of parts) b.end();
assert.deepEqual((await Promise.all(read)).map(b => b.byteLength), Array(6).fill(100), 'the data arrives unchanged');
s = p.read({ done: 0, total: 1 }); assert(Math.abs(s.fraction - .85) < 1e-9, 'downloaded but not built: not full');
s = p.read({ done: 1, total: 1 }); assert.equal(s.fraction, 1); assert.equal(s.problem, null);
assert.equal(progressText({ done: 2, total: 4, bytes: 3.14e6 }), '2 of 4 map pieces · 3.1 MB');
p.stop();

// pieces that were already there count from the start; the bar never goes back
p.start(); assert.equal(p.read({ done: 2, total: 4 }).fraction, .5); assert.equal(p.read({ done: 1, total: 4 }).fraction, .5);
// a failed download is a dropped connection only if nothing arrives for 3 s
p.start(); reply = () => Promise.reject(new TypeError('Failed to fetch'));
await assert.rejects(scope.fetch(url('0_0', 'a')), TypeError); time += 2000; assert.equal(p.read({ done: 0, total: 2 }).problem, null);
const ok = body([], 10); reply = () => Promise.resolve(ok.response); const r = (await scope.fetch(url('0_0', 'b'))).arrayBuffer(); ok.push(10); ok.end(); await r;
time += 1900; assert.equal(p.read({ done: 0, total: 2 }).problem, null, 'one failed file, then data again');
// broken off half way
const cut = body([], 10); reply = () => Promise.resolve(cut.response); const c = (await scope.fetch(url('0_0', 'c'))).arrayBuffer(); cut.push(5); await settle(); cut.break();
await assert.rejects(c); for (let n = 0; n < 4; n++) { time += 1000; s = p.read({ done: 0, total: 2 }); } assert.equal(s.problem, LOST);
// a server error counts as a failure too
p.start(); reply = () => Promise.resolve(new Response('', { status: 503 })); assert.equal((await scope.fetch(url('0_0', 'd'))).status, 503);
for (let n = 0; n < 4; n++) { time += 1000; s = p.read({ done: 0, total: 2 }); } assert.equal(s.problem, LOST);
// offline with the request hanging; and a stall while online, not counted while the tab is hidden
p.start(); online = false; for (let n = 0; n < 5; n++) { time += 1000; s = p.read({ done: 0, total: 2 }); } assert.equal(s.problem, LOST); online = true;
p.start(); hidden = true; for (let n = 0; n < 60; n++) { time += 1000; s = p.read({ done: 0, total: 2 }); } assert.equal(s.problem, null);
hidden = false; for (let n = 0; n < 29; n++) { time += 1000; s = p.read({ done: 0, total: 2 }); } assert.equal(s.problem, null);
time += 1500; assert.equal(p.read({ done: 0, total: 2 }).problem, SLOW);
console.log('PASS: byte and piece progress, full only when built, data unchanged, dropped / broken / failing / hanging downloads noticed');
