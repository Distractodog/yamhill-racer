import assert from 'node:assert/strict';
import { createWorldSettings } from '../game/src/mp/menu.js';
import { createDayCycle } from '../game/src/daycycle.js';
class FakeNet {
  me = { id: 'guest' }; inGame = true; isHost = false; players = new Map([['host', { host: true }]]); listeners = new Map(); sent = [];
  on(t, fn) { if (!this.listeners.has(t)) this.listeners.set(t, new Set()); this.listeners.get(t).add(fn); }
  off(t, fn) { this.listeners.get(t)?.delete(fn); }
  emit(t, msg = {}) { this.listeners.get(t)?.forEach(fn => fn(msg)); }
  send(msg) { this.sent.push(msg); }
}
const timeouts = new Map(); let poll, tick = 0;
const timers = { setInterval(fn) { poll = fn; return 1; }, clearInterval() { poll = null; }, setTimeout(fn, ms) { assert.equal(ms, 300); timeouts.set(++tick, fn); return tick; }, clearTimeout(id) { timeouts.delete(id); } };
const mp = new FakeNet(), tuning = { car: { accel: 23 }, bike: { accel: 14 }, jet: { thrust: 11 } };
let locked = false, refreshes = 0;
// Applying or restoring world state must never use the persistent atmosphere path.
const atmosphere = { preset: 'golden', setPreset(id, persist) { assert.equal(persist, false); this.preset = id; } };
const own = structuredClone(tuning);
const controller = createWorldSettings({ mp, tuning, atmosphere, timers, lock: value => { locked = value; }, refresh: () => refreshes++ });
const remote = { t: 'world', from: 'host', mode: 'host', settings: { tuning: { car: { accel: 40 }, bike: { accel: 30 }, jet: { thrust: 25 } }, atmosphere: { preset: 'night' } } };
mp.emit('world', { ...remote, from: 'impostor' }); assert.deepEqual(tuning, own);
mp.emit('world', remote); assert.equal(locked, true); assert.equal(tuning.car.accel, 40); assert.equal(atmosphere.preset, 'night');
mp.emit('world', { ...remote, settings: { ...remote.settings, tuning: { car: { accel: 50 } } } });
mp.emit('world', { ...remote, mode: 'own' }); assert.deepEqual(tuning, own); assert.equal(atmosphere.preset, 'golden'); assert.equal(locked, false);
// A second host-mode transition snapshots newly chosen personal settings.
tuning.car.accel = 29;
for (const event of ['kicked', 'closed', 'disconnected']) { mp.emit('world', remote); mp.emit(event); assert.equal(tuning.car.accel, 29); assert.equal(atmosphere.preset, 'golden'); assert.equal(locked, false); }
mp.isHost = true; mp.emit('connected'); assert.equal(mp.sent.length, 1); assert.equal(mp.sent[0].mode, 'host');
tuning.car.accel = 32; poll(); tuning.bike.accel = 18; poll(); assert.equal(timeouts.size, 1); for (const fn of timeouts.values()) fn(); timeouts.clear();
assert.equal(mp.sent.length, 2); assert.equal(mp.sent[1].settings.tuning.bike.accel, 18);
atmosphere.preset = 'midday'; poll(); assert.equal(timeouts.size, 1); for (const fn of timeouts.values()) fn(); timeouts.clear(); assert.equal(mp.sent.at(-1).settings.atmosphere.preset, 'midday');
controller.setMode('own'); assert.equal(mp.sent.at(-1).mode, 'own');
// fast travel: on by default, the host switches it for everyone, and it stays with either mode
assert.equal(controller.travel, true); assert.equal(mp.sent.at(-1).settings.travel, true); controller.setTravel(false); assert.equal(mp.sent.at(-1).settings.travel, false); assert.equal(controller.travel, false);
mp.isHost = false; const count = mp.sent.length; controller.setMode('host'); controller.setTravel(true); assert.equal(controller.travel, false); assert.equal(mp.sent.length, count);
controller.dispose(); assert.equal(poll, null); assert.equal([...mp.listeners.values()].every(set => set.size === 0), true); assert.ok(refreshes > 0);
// Day/night cycle (daycycle.js): the host sends its clock with every change and every 30 s; a guest follows it and
// goes back to its own settings afterwards.
{
  const hostCycle = createDayCycle({ seed: 2 }), guestCycle = createDayCycle({ seed: 8, settings: { cycle: false, look: 'golden', weather: 'clear' } });
  const hostNet = new FakeNet(); hostNet.isHost = true; hostNet.me = { id: 'host' };
  const hostWorld = createWorldSettings({ mp: hostNet, tuning: structuredClone(own), atmosphere: hostCycle, timers });
  hostNet.emit('connected'); const first = hostNet.sent.at(-1).settings.atmosphere;
  assert.equal(first.cycle, true); assert.equal(first.time, 9 * 60); assert.equal(first.speed, 1); assert.equal(typeof first.raining, 'boolean');
  for (let i = 0; i < 100; i++) hostCycle.update(1);
  for (let i = 0; i < 299; i++) poll();
  assert.equal(hostNet.sent.length, 1, 'no clock resend before 30 s'); poll(); assert.equal(hostNet.sent.length, 2, 'clock resent every 30 s');
  assert.equal(hostNet.sent.at(-1).settings.atmosphere.time, first.time + 100);
  hostCycle.jump('night'); poll(); assert.equal(timeouts.size, 1, 'a jump is a change'); for (const fn of timeouts.values()) fn(); timeouts.clear();
  const sent = hostNet.sent.at(-1); assert.equal(sent.settings.atmosphere.time, 33 * 60);
  hostWorld.dispose();
  const guestNet = new FakeNet(), guestWorld = createWorldSettings({ mp: guestNet, tuning: structuredClone(own), atmosphere: guestCycle, timers });
  guestNet.emit('world', { ...sent, from: 'host' });
  assert(guestCycle.following); assert.equal(guestCycle.phase, 'night'); assert.equal(guestCycle.settings.cycle, true);
  guestNet.emit('world', { ...sent, from: 'host', mode: 'own' });
  assert(!guestCycle.following); assert.deepEqual(guestCycle.settings, { cycle: false, look: 'golden', weather: 'clear', season: 'summer' });
  guestNet.emit('world', { ...sent, from: 'host' }); guestNet.emit('disconnected'); assert(!guestCycle.following);
  const rule = travel => { guestNet.emit('world', { ...sent, from: 'host', mode: 'own', settings: { ...sent.settings, travel } }); return guestWorld.travel; };
  assert.equal(rule(false), false, 'also when everyone uses their own settings'); assert.equal(rule(undefined), true, 'an older host does not know the rule: allowed'); assert.equal(rule(false), false);
  guestWorld.setTravel(true); assert.equal(guestWorld.travel, false, 'a guest cannot change it'); guestNet.emit('disconnected'); assert.equal(guestWorld.travel, true);
  guestWorld.dispose();
}
console.log('PASS: world sync, repeated snapshots/restores, all disconnect paths, host authorization, debounce, atmosphere persistence, disposal, day/night clock + weather to guests');

// Exercise the same listing controller used by the menu, including overlapping opens.
{
  const { createGameListing } = await import('../game/src/mp/menu.js');
  const requests = [], views = [];
  let available = true;
  const list = createGameListing({ available: () => available,
    load: () => new Promise((resolve, reject) => requests.push({ resolve, reject })),
    render: (games, message) => views.push({ games, message }) });
  const old = list.open();
  requests[0].resolve([{ id: 'old' }]); await old;
  assert.equal(views.at(-1).games[0].id, 'old');
  const pending = list.refresh(); list.close(); const fresh = list.open();
  assert.deepEqual(views.at(-1).games, [], 'reopening immediately clears stale rows');
  requests[2].resolve([{ id: 'fresh' }]); await fresh;
  requests[1].resolve([{ id: 'stale' }]); await pending;
  assert.equal(views.at(-1).games[0].id, 'fresh', 'late response cannot replace the newer open');
  const failed = list.refresh(); requests[3].reject(Error('offline')); await failed;
  assert.deepEqual(views.at(-1).games, []); assert.match(views.at(-1).message, /Could not refresh/);
  const closed = list.refresh(); list.close(); requests[4].reject(Error('offline')); await closed;
  assert.equal(views.length, 5, 'late failures do not redraw a closed menu');
  const connected = list.open(); available = false; requests[5].resolve([{ id: 'ignored' }]); await connected;
  assert.deepEqual(views.at(-1).games, []);
  list.close();
}
console.log('PASS distractodog: menu listing clear/reopen, refresh failure and asynchronous generation ordering');
