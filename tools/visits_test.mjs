import test from 'node:test';
import assert from 'node:assert/strict';
import { webcrypto } from 'node:crypto';
import { countVisit } from '../game/src/visits.js';
function fixture(search = '', hostname = 'distractodog.github.io') {
  let now = 0;
  const store = new Map(), listeners = new Map(), timers = new Map(), bodies = [], fetches = [];
  const scope = { crypto: webcrypto, location: { hostname, search }, screen: { width: 1680 }, Date: { now: () => now },
    localStorage: { getItem: k => store.get(k), setItem: (k, v) => store.set(k, v) },
    navigator: { userAgent: 'Mozilla Chrome/1 Safari/1 Edg/1', sendBeacon(url, blob) { assert.equal(this, scope.navigator); bodies.push(blob.text().then(JSON.parse)); return true; } },
    fetch(url, opts) { assert.equal(this, scope); fetches.push(opts); return Promise.resolve(); },
    document: { hidden: false, addEventListener: (k, f) => listeners.set(k, f), removeEventListener: k => listeners.delete(k) },
    addEventListener: (k, f) => listeners.set(k, f), removeEventListener: k => listeners.delete(k),
    setInterval: (fn, ms) => { timers.set(ms, fn); return ms; }, clearInterval: id => timers.delete(id),
  };
  return { scope, bodies, fetches, store, timers, emit: (k,e) => listeners.get(k)?.(e), advance: ms => { now += ms; } };
}
test('start/60s heartbeat/end, hidden silence, visible resume and pagehide deduplication', async () => {
  const f = fixture(), tracker = countVisit(f.scope);
  assert.equal(f.timers.has(60000), true);
  const first = await f.bodies[0]; assert.equal(first.event, 'start'); assert.equal(first.browser, 'Edge'); assert.equal(first.screen, 'large');
  f.advance(60000); f.timers.get(60000)();
  assert.equal((await f.bodies[1]).activeMs, 60000);
  f.advance(5000); f.scope.document.hidden = true; f.emit('visibilitychange'); f.emit('pagehide');
  assert.equal(f.bodies.length, 3); assert.equal((await f.bodies[2]).event, 'end');
  f.advance(600000); f.timers.get(60000)(); assert.equal(f.bodies.length, 3);
  f.scope.document.hidden = false; f.emit('visibilitychange');
  assert.equal((await f.bodies[3]).activeMs, 65000);
  f.advance(60000); f.timers.get(60000)(); assert.equal((await f.bodies[4]).activeMs, 125000);
  tracker.stop(); assert.equal(f.timers.size, 0);
  const all = await Promise.all(f.bodies); assert.equal(new Set(all.map(b => b.s)).size, 1); assert.deepEqual(all.map(b => b.seq), [1, 2, 3, 4, 5, 6]);
});
test('nostats and loopback send nothing, blocked storage still works and fetch is keepalive', async () => {
  for (const [q, host] of [['?foo=1&nostats', 'live'], ['', 'localhost'], ['', '127.0.0.1'], ['', '[::1]']]) {
    const f = fixture(q, host); assert.equal(countVisit(f.scope), undefined); assert.equal(f.bodies.length, 0); assert.equal(f.timers.size, 0);
  }
  const f = fixture(); f.scope.localStorage.getItem = () => { throw Error(); }; f.scope.localStorage.setItem = () => { throw Error(); };
  f.scope.navigator.sendBeacon = () => false;
  const tracker = countVisit(f.scope); assert.equal(f.fetches.length, 1); assert.equal(f.fetches[0].keepalive, true); assert.equal(f.fetches[0].credentials, 'omit'); tracker.stop();
});
test('collects gameplay snapshots and race counters; IDs are per load, visitor ID persists', async () => {
  const f = fixture();
  f.scope.game = { vehicles: { current: { kind: 'jet', type: 'stealth' } }, builder: { open: true }, graphics: { mode: 'medium' },
    multiplayer: { mp: { inGame: true, statsGameId: 'unique-game', roomCode: 'ABCDE', me: { name: 'Ada' }, players: new Map([['a', {}], ['b', {}]]) } } };
  const tracker = countVisit(f.scope); tracker.event('race-start'); tracker.event('race-finish', 'gold');
  const b = await f.bodies.at(-1); assert.deepEqual(b.vehicles, ['aircraft:stealth']); assert.equal(b.mp.maxPlayers, 2); assert.equal(b.builder, true); assert.equal(b.graphics, 'medium');
  assert.deepEqual(b.races, { started: 1, finished: 1, medals: { gold: 1, silver: 0, bronze: 0 } }); tracker.stop();
  const other = countVisit(f.scope); const second = await f.bodies.at(-1); assert.equal(second.v, b.v); assert.notEqual(second.s, b.s); other.stop();
});

test('only three anonymous errors, no free text, URL, identity or saved data', async () => {
  const f = fixture('?room=ABCDE');
  f.scope.game = {graphics:{level:'ultra'},vehicles:{current:{kind:'car',pos:[123,456]}},multiplayer:{name:'Alice'}};
  f.store.set('secret','stored data');
  const tracker = countVisit(f.scope);
  const e = {message:'Cannot read properties of null (Alice, chat, ABCDE, 123,456, stored data, mail@example.com)',
    filename:'https://example.com/code/abcdef1234567890/main.js?room=ABCDE#spot=123,456',lineno:321,colno:123456};
  f.store.set('yr-errors-1','off'); await f.emit('error',e);
  assert.equal(f.fetches.length,0);
  f.store.delete('yr-errors-1');
  for (let i=0;i<5;i++) await f.emit('error',e);
  assert.equal(f.fetches.length,3);
  for (const req of f.fetches) {
    assert.equal(req.referrerPolicy,'no-referrer'); assert.equal(req.credentials,'omit');
    assert.deepEqual(JSON.parse(req.body),{message:'Cannot read properties of null',file:'main.js',line:321,version:'abcdef1234567890',column:123456,graphics:'ultra',vehicle:'car',browser:'Edge'});
  }
  console.log('Complete error body',f.fetches[0].body);
  tracker.stop();
  for (const g of [fixture('?nostats'),fixture('','localhost'),fixture('','127.0.0.1')]) {
    countVisit(g.scope); await g.emit('error',e); assert.equal(g.fetches.length,0);
  }
});

test('future bundle hashes decode from stacks without the invite or exception text', async () => {
  const { describeError, cleanReport } = await import('../game/src/errorreport.js');
  const report = describeError({type:'unhandledrejection', reason:{message:'Private name #join=ABCDE.1234',
    stack:'at drive (https://example.org/code/abcdef0123456789/chunk-A23BCDEF.js:1:456789)'}});
  assert.equal(report.version,'abcdef0123456789');
  assert.equal(report.file,'chunk-A23BCDEF.js');
  assert.equal(report.column,456789);
  assert.equal(report.message,'Unhandled rejection');
  assert.doesNotMatch(JSON.stringify(report),/Private|join=|example\.org/);
  for (const file of ['chunk-A23BCDEF.js#join=ABCDE.1234','../main.js','chunk-secret.js','chunk-12345678.js']) {
    assert.equal(cleanReport({...report,file}).file,'unknown');
  }
  assert.equal(cleanReport({...report,version:'abcdef0123456789?'}).version,'unknown');
});
