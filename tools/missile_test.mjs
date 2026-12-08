// Guided missiles, lock-on, flares, stores, practice drones and their wire/relay rules (no browser).
import assert from 'node:assert/strict';
import { createLock, steerGuided, fuseAt, inSeeker, decoyed, roll, createStores, createDrones, guidedAircraft,
  LOCK_CONE, LOCK_RANGE, LOCK_TIME, GUIDED_SPEED, GUIDED_TURN, GUIDED_LIFE, GUIDED_FUSE, GUIDED_LOAD, FLARE_LOAD,
  SEEKER_CONE, DECOY_CHANCE, DRONE_HEALTH, DRONE_RESPAWN, DRONE_ORBITS } from '../game/src/guidedcore.js';
import { createWeaponsCore } from '../game/src/weaponscore.js';
import { validShot, encodeShot, validHit, DAMAGE } from '../game/src/weaponswire.js';
import { damageFor } from '../game/src/combatcore.js';
import { Room } from '../server/relay.mjs';

const deg = Math.PI / 180, v3 = (x = 0, y = 0, z = 0) => ({ x, y, z });
const ahead = (range, angle, up = 0) => v3(Math.sin(angle) * range, 1000 + up, Math.cos(angle) * range);
let checks = 0; const ok = (c, m) => { assert.ok(c, m); checks++; };

// ---- lock acquisition and loss
{
  const lock = createLock(), pos = v3(0, 1000, 0), fwd = v3(0, 0, 1);
  let target = ahead(2000, 12 * deg), began = 0;
  const each = fn => fn('a', target);
  for (let t = 0; t < LOCK_TIME - .05; t += 1 / 60) if (lock.update(1 / 60, pos, fwd, each)) began++;
  ok(lock.id === 'a' && !lock.locked && began === 0, 'acquiring, not yet locked before 1.2 s');
  for (let i = 0; i < 6; i++) if (lock.update(1 / 60, pos, fwd, each)) began++;
  ok(lock.locked && began === 1, 'LOCKED after 1.2 s, signalled once');
  target = ahead(2000, LOCK_CONE + 2 * deg); lock.update(1 / 60, pos, fwd, each);
  ok(!lock.locked && !lock.id && lock.progress === 0, 'leaving the cone breaks the lock');
  target = ahead(LOCK_RANGE + 50, 0); lock.update(1, pos, fwd, each);
  ok(!lock.id, 'beyond 4 km: no lock');
  target = ahead(-2000, 0); lock.update(1, pos, fwd, each);
  ok(!lock.id, 'behind: no lock');
  // Nearest by angle wins; changing candidate restarts the timer.
  let a = ahead(3000, 15 * deg), b = ahead(1500, 5 * deg);
  const two = fn => { fn('a', a); fn('b', b); };
  for (let i = 0; i < 90; i++) lock.update(1 / 60, pos, fwd, two);
  ok(lock.id === 'b' && lock.locked, 'smallest angle target locked');
  b = ahead(1500, 40 * deg); lock.update(1 / 60, pos, fwd, two);
  ok(lock.id === 'a' && !lock.locked && lock.progress < .02, 'new candidate restarts');
}

// ---- homing: straight crossing and hard-turning targets; turn-rate and speed limits
function fly(target, { start = v3(0, 1000, 0), dir = v3(0, 0, 1), speed = 250, dt = 1 / 120 } = {}) {
  const m = { p: { ...start }, v: v3(dir.x * speed, dir.y * speed, dir.z * speed) };
  let maxTurn = 0, maxSpeed = 0;
  for (let t = 0; t < GUIDED_LIFE; t += dt) {
    const tp = target.at(t), tv = target.vel(t), before = { ...m.v };
    steerGuided(m, tp, tv, dt);
    const c = (before.x * m.v.x + before.y * m.v.y + before.z * m.v.z) / (Math.hypot(before.x, before.y, before.z) * Math.hypot(m.v.x, m.v.y, m.v.z));
    maxTurn = Math.max(maxTurn, Math.acos(Math.min(1, c)) / dt); maxSpeed = Math.max(maxSpeed, Math.hypot(m.v.x, m.v.y, m.v.z));
    if (fuseAt(m, tp, tv, dt) >= 0) return { hit: true, t, maxTurn, maxSpeed };
    m.p.x += m.v.x * dt; m.p.y += m.v.y * dt; m.p.z += m.v.z * dt;
  }
  return { hit: false, maxTurn, maxSpeed };
}
{
  const straight = { at: t => v3(-400 + 220 * t, 1150, 2500), vel: () => v3(220, 0, 0) };
  const r1 = fly(straight);
  ok(r1.hit && r1.t < 5, `hits a crossing target (${r1.t?.toFixed(2)} s)`);
  ok(r1.maxTurn <= GUIDED_TURN + 1e-6, `turn rate limited (${(r1.maxTurn / deg).toFixed(1)}°/s)`);
  ok(r1.maxSpeed <= GUIDED_SPEED + 1e-6, 'speed capped at 900 m/s');
  // 4 g level turn at 250 m/s (radius ≈ 1.6 km) starting 2.5 km ahead.
  const w = 4 * 9.81 / 250, R = 250 / w;
  const turning = { at: t => v3(R - R * Math.cos(w * t), 1000, 2500 + R * Math.sin(w * t)), vel: t => v3(250 * Math.sin(w * t), 0, 250 * Math.cos(w * t)) };
  const r2 = fly(turning);
  ok(r2.hit, 'hits a 4 g turning target');
  const fleeing = { at: t => v3(0, 1000, 3000 + 300 * t), vel: () => v3(0, 0, 300) };
  ok(fly(fleeing).hit, 'runs down a fleeing target');
  const behind = { at: t => v3(0, 1000, -2500), vel: () => v3(0, 0, 0) };
  ok(!fly(behind).hit, 'a target behind the launch cannot be reached in 8 s (turn limit)');
  ok(fuseAt({ p: v3(0, 0, 0), v: v3(0, 0, 900) }, v3(GUIDED_FUSE - .5, 0, 5), null, 1 / 120) >= 0, 'proximity fuse within 8 m');
  ok(fuseAt({ p: v3(0, 0, 0), v: v3(0, 0, 900) }, v3(GUIDED_FUSE + .5, 0, 5), null, 1 / 120) < 0, 'no fuse beyond 8 m');
}

// ---- flares: seeker cone and decoy probability
{
  const m = { p: v3(), v: v3(0, 0, 800) };
  ok(inSeeker(m, ahead(1000, SEEKER_CONE - 2 * deg, -1000)), 'flare inside 30° seen');
  ok(!inSeeker(m, ahead(1000, SEEKER_CONE + 2 * deg, -1000)), 'flare outside 30° ignored');
  ok(!inSeeker(m, v3(0, 0, -500)), 'flare behind ignored');
  ok(!inSeeker(m, v3(0, 0, 3500)), 'flare beyond seeker range ignored');
  let n = 0, yes = 0;
  for (let shot = 0; shot < 200; shot++) for (let salvo = 0; salvo < 50; salvo++, n++) if (decoyed('AAAAAAAAAAAA', shot, 'BBBBBBBBBBBB', salvo)) yes++;
  ok(Math.abs(yes / n - DECOY_CHANCE) < .02, `decoy rate ${(yes / n).toFixed(3)} ≈ 0.7`);
  ok(roll('x', 1, 'y', 2) === roll('x', 1, 'y', 2) && roll('x', 1, 'y', 2) !== roll('x', 2, 'y', 1), 'rolls are deterministic per shot/salvo');
}

// ---- guided round in the weapons core: 8 s life, guide hook fuses, onHit gets the target
{
  const hits = [], world = { heightAt: () => 0, terrainAt: () => 0 };
  const core = createWeaponsCore({ world, onImpact: (p, hit) => hits.push({ kind: p.kind, type: hit.type, id: hit.id }) });
  const target = v3(0, 1000, 2000), tv = v3(150, 0, 0);
  core.guide = (p, dt, hit) => {
    steerGuided(p, target, tv, dt);
    if (fuseAt(p, target, tv, dt) < 0) return false;
    hit.type = 'drone'; hit.id = p.to; return true;
  };
  const p = core.spawn('guided', v3(0, 1000, 0), v3(0, 0, 260), false, '', undefined, 'drone1');
  ok(p.life === GUIDED_LIFE && p.to === 'drone1' && p.decoy === null, 'guided spawn state');
  for (let i = 0; i < 600 && p.active; i++) { core.step(1 / 60); target.x += tv.x / 60; }
  ok(hits.length === 1 && hits[0].type === 'drone' && hits[0].id === 'drone1', 'guided round fused on its target');
  const lost = core.spawn('guided', v3(0, 1000, 0), v3(0, 0, 260), false, '', undefined, 'nobody');
  core.guide = (q, dt) => { steerGuided(q, null, null, dt); return false; };
  let t = 0; while (lost.active && t < 20) { core.step(1 / 60); t += 1 / 60; }
  ok(Math.abs(t - GUIDED_LIFE) < .05 && hits.at(-1).type === 'air', `self-destructs at 8 s (${t.toFixed(2)} s)`);
}

// ---- stores: 4 guided, 6 flare salvos per sortie
{
  const s = createStores();
  ok(s.guided === GUIDED_LOAD && GUIDED_LOAD === 4 && s.flares === FLARE_LOAD && FLARE_LOAD === 6, 'full load');
  let fired = 0; for (let i = 0; i < 6; i++) if (s.take('guided')) fired++;
  let salvos = 0; for (let i = 0; i < 9; i++) if (s.take('flares')) salvos++;
  ok(fired === 4 && salvos === 6 && s.guided === 0 && s.flares === 0, 'empty after 4 missiles / 6 salvos');
  s.refill(); ok(s.guided === 4 && s.flares === 6, 'refilled on respawn/landing');
  ok(guidedAircraft({ kind: 'jet', type: 'fighter' }) && guidedAircraft({ kind: 'jet', type: 'stealth' }), 'fighter and stealth carry guided');
  ok(!guidedAircraft({ kind: 'jet', type: 'heli' }) && !guidedAircraft({ kind: 'car', type: 'tank' }), 'heli keeps rockets, tank unchanged');
}

// ---- practice drones: placement, damage, respawn
{
  const d = createDrones();
  ok(d.list.length === 3, 'three drones');
  for (const o of d.list) {
    const far = Math.hypot(o.pos.x + 542, o.pos.z - 440);
    ok(o.pos.y >= 1000 && o.pos.y <= 2000 && far > 1500 && far < 4500 && o.speed < 80, `${o.id}: 1–2 km up, a few km from campus, slow`);
  }
  ok(damageFor('guided', 0) >= DRONE_HEALTH, 'one guided missile downs a drone');
  for (let i = 0; i < 9; i++) ok(!d.damage('drone0', damageFor('cannon', 0)), 'cannon hit survives');
  ok(d.damage('drone0', damageFor('cannon', 0)), 'tenth cannon hit downs it');
  const ids = []; d.forEach(id => ids.push(id));
  ok(!ids.includes('drone0') && !d.get('drone0') && !d.damage('drone0', 99), 'downed drone is not a target');
  for (let t = 0; t < DRONE_RESPAWN - .2; t += .1) d.update(.1);
  ok(!d.get('drone0'), 'still down before 20 s');
  d.update(.3);
  ok(d.get('drone0')?.health === DRONE_HEALTH, 'respawned at full health after 20 s');
  const before = { ...d.list[1].pos }; d.update(1);
  ok(Math.hypot(d.list[1].pos.x - before.x, d.list[1].pos.z - before.z) > 30, 'drones keep orbiting');
  ok(DRONE_ORBITS.every(o => /^drone\d$/.test(o.id)), 'drone ids never look like player ids');
}

// ---- wire format
{
  const to = '000000000002', p = v3(0, 900, 0), vel = v3(0, 0, 250);
  ok(validShot(encodeShot('guided', 1, p, vel, to)) && encodeShot('guided', 1, p, vel, to).to === to, 'guided shot carries a target');
  ok(!('to' in encodeShot('missile', 1, p, vel, to)), 'unguided shots carry no target');
  ok(!validShot({ ...encodeShot('guided', 1, p, vel, to), to: 'drone0' }) && !validShot({ ...encodeShot('guided', 1, p, vel), to: undefined }), 'guided needs a player id');
  ok(!validShot({ ...encodeShot('cannon', 1, p, v3(0, 0, 1000)), to }), 'target on an unguided shot rejected');
  ok(validShot(encodeShot('flare', 1, p, v3())) && !validShot(encodeShot('flare', 1, p, v3(0, 0, 2500))), 'flare event bounded');
  ok(validHit({ t: 'hit', to, k: 'guided', n: 1, d: DAMAGE.guided, p: [0, 0, 0] }) && DAMAGE.guided === 70, 'guided hits use the missile damage');
}

// ---- relay: bad targets and flare spam (full cases in server/relay.test.mjs)
{
  let time = 1000;
  const room = new Room('ABCDE', { now: () => time }), id = n => String(n).padStart(12, '0');
  const sock = () => ({ messages: [], send(t) { this.messages.push(JSON.parse(t)); }, close() {}, serializeAttachment(a) { this.a = structuredClone(a); }, deserializeAttachment() { return this.a; } });
  const send = (s, m) => room.receive(s, JSON.stringify(m)), skin = { vehicle: 'car', colors: { body: '#ff0000' }, glider: {} };
  const host = sock(); room.connect(id(1), host); send(host, { t: 'hello', name: 'H', code: 'ABCDE', host: true, skin });
  const guest = sock(); room.connect(id(2), guest); send(guest, { t: 'join-request', name: 'G', code: 'ABCDE', host: false, skin });
  send(host, { t: 'join-accept', id: id(2) });
  const shots = () => guest.messages.filter(m => m.t === 'shot');
  const guided = { t: 'shot', k: 'guided', n: 1, p: [0, 900, 0], v: [0, 0, 250] };
  for (const to of ['', 'abc', id(1), id(7), 'drone0']) send(host, { ...guided, to });
  ok(shots().length === 0, 'relay rejects bad / self / unknown targets');
  send(host, { ...guided, to: id(2) }); ok(shots().length === 1 && shots()[0].to === id(2), 'relay forwards a valid target');
  for (let i = 0; i < 30; i++) send(host, { t: 'shot', k: 'flare', n: i, p: [0, 900, 0], v: [0, 0, 200] });
  ok(shots().filter(m => m.k === 'flare').length === 6, 'relay caps flare spam');
  time += 5000; send(host, { t: 'shot', k: 'flare', n: 99, p: [0, 900, 0], v: [0, 0, 200] });
  ok(shots().filter(m => m.k === 'flare').length === 7, 'flare bucket refills slowly');
}
console.log(`missile_test: ${checks} checks passed`);
