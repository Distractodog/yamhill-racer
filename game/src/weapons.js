import * as THREE from 'three';
import { createWeaponsCore, armed, ROUND_CAP, MISSILE_CAP, SHELL_SPEED } from './weaponscore.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { encodeShot, validShot, validPlayerId } from './weaponswire.js';
import { damageFor, sphereEntry } from './combatcore.js';
import { createLock, createStores, createDrones, steerGuided, fuseAt, inSeeker, decoyed, guidedAircraft,
  FLARE_COUNT, FLARE_LIFE, FLARE_ACTIVE, DRONE_RADIUS } from './guidedcore.js';
import { isTank, updateTankGun, tankGunRay } from './tankgun.js';
import { buildingRoofAt } from './roofs.js';
import { keyDown, keyText, actionKeys, onKeys } from './keys.js';
import { fxLook } from './fxlook.js';
import { padDown, padButton, buttonName, onPad } from './gamepad.js';

// Caller updates the camera matrices after its chase/cockpit pose; out is reused every frame.
export function projectWeaponAim(mesh, camera, out) {
  const muzzle = mesh.userData.guns?.[0];
  if (!muzzle) return false;
  out.copy(muzzle); out.z += 600;
  out.applyMatrix4(mesh.matrixWorld).applyMatrix4(camera.matrixWorldInverse);
  if (out.z >= 0) return false;
  out.applyMatrix4(camera.projectionMatrix);
  return Math.abs(out.x) <= 1 && Math.abs(out.y) <= 1;
}

// Single-player practice target: orange low-poly drone, nose along +z (two shared materials).
function droneGeometry(sides = 6) {
  const body = mergeGeometries([new THREE.CylinderGeometry(.55, .4, 6, sides).rotateX(Math.PI / 2),
    new THREE.ConeGeometry(.55, 1.6, sides).rotateX(Math.PI / 2).translate(0, 0, 3.75)]);
  const trim = mergeGeometries([new THREE.BoxGeometry(9, .14, 1.6).translate(0, 0, .4),
    new THREE.BoxGeometry(.12, 1.4, 1).translate(0, .8, -2.4), new THREE.BoxGeometry(3, .1, .8).translate(0, .2, -2.5)]);
  return [body, trim];
}

export function createWeapons({ scene, world, effects, audio, mp, camera, canvas, vehicle, blocked, combat, practice = () => false }) {
  const origin = new THREE.Vector3(), velocity = new THREE.Vector3(), direction = new THREE.Vector3(), axis = new THREE.Vector3(0, 0, 1);
  const shellAim = new THREE.Vector3();
  let aimTimer = 0;
  const aim = new THREE.Vector3(), hot = new THREE.Color(0xfff4cf), flame = new THREE.Color(0xffa52d);
  const pose = new THREE.Object3D(), zero = { x: 0, y: 0, z: 0 };
  const puff = { x: 0, y: 0, z: 0, vx: 0, vy: 1, vz: 0, life: 1.4, size: .4, grow: 2, rot: 0, spin: .2, r: .2, g: .2, b: .2, alpha: .6, ground: -100000, drag: 1, lift: 1, kind: 0 };
  const column = { ...puff, life: 1.6, size: 9, grow: 4, vy: 3, lift: 2, r: .025, g: .022, b: .02, alpha: .95 };
  const dust = { ...puff, life: .9, size: .7, grow: 3, vy: 1, lift: .2, r: .24, g: .17, b: .09, alpha: .65 };
  const chip = { x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, life: 1, size: .12, flat: .4, ax: .2, ay: .4, wx: 4, wy: 3, drag: .8, r: .17, g: .10, b: .04, ground: 0 };
  const flashes = Array.from({ length: 32 }, () => ({ x: 0, y: 0, z: 0, life: 0, max: 0, size: 0, bright: false }));
  const clouds = Array.from({ length: 48 }, () => ({ x: 0, y: 0, z: 0, life: 0, size: 0 }));
  let cloudCursor = 0;
  let flashCursor = 0, mousePrimary = false, mouseSecondary = false, shake = 0, clock = 0, wasBlocked = false;
  const look = fxLook(), shapes = look?.weaponShapes, blasts = look?.blasts(scene, effects, world);      // the detailed look
  const tracer = shapes?.tracer(ROUND_CAP) || new THREE.InstancedMesh(new THREE.BoxGeometry(.065, .065, 9), new THREE.MeshBasicMaterial({ color: 0xffe9a3, toneMapped: false }), ROUND_CAP);
  const missiles = shapes?.missile(MISSILE_CAP) || new THREE.InstancedMesh(new THREE.ConeGeometry(.18, 1.8, 6).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0xd1d5d6, flatShading: true }), MISSILE_CAP);
  const fireballs = shapes?.flash(flashes.length) || new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false, fog: false }), flashes.length);
  // Low-poly volume keeps the smoke legible at long range; shared sprites soften its edges.
  const smokeVolumes = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1),
    new THREE.MeshBasicMaterial({ color: 0x292622, transparent: true, opacity: .8, depthWrite: false }), clouds.length);
  fireballs.setColorAt(0, flame); // Allocate instance colours once.
  // Flare salvos: a white-hot core and a short additive glow per decoy.
  const SALVO_CAP = 12, FLARE_CAP = SALVO_CAP * FLARE_COUNT;
  const flareCores = shapes?.flare(FLARE_CAP) || new THREE.InstancedMesh(new THREE.IcosahedronGeometry(.6, 0), new THREE.MeshBasicMaterial({ color: 0xfff6d8, toneMapped: false, fog: false }), FLARE_CAP);
  const flareGlow = shapes?.flare(FLARE_CAP) || new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xffa040, transparent: true, opacity: .3,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false, fog: false }), FLARE_CAP);
  const meshes = [tracer, missiles, fireballs, smokeVolumes, flareCores, flareGlow];
  for (const mesh of meshes) { mesh.frustumCulled = false; mesh.count = 0; mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(mesh); }
  const hud = document.createElement('div'); hud.className = 'weapons-hud'; hud.hidden = true;
  hud.innerHTML = '<span class="weapons-reticle" aria-hidden="true">+</span><span class="weapons-ready"></span>';
  const help = document.createElement('div'); help.className = 'weapons-help'; help.hidden = true;
  // Aircraft: what is ready and the key hints sit in the bottom right corner, clear of the view ahead and the instruments.
  const corner = document.createElement('div'); corner.className = 'weapons-corner'; corner.hidden = true;
  // Lock box over the target (dashed while acquiring, solid red when LOCKED), practice drone markers, missile warning.
  const lockBox = document.createElement('div'); lockBox.className = 'weapons-lock'; lockBox.hidden = true; lockBox.innerHTML = '<span>LOCK</span>';
  const warn = document.createElement('div'); warn.className = 'weapons-warning'; warn.hidden = true; warn.textContent = 'MISSILE WARNING';
  const markers = Array.from({ length: 3 }, () => { const m = document.createElement('div'); m.className = 'weapons-drone'; m.hidden = true; m.textContent = '◇'; m.x = NaN; m.y = NaN; return m; });
  const style = document.createElement('style'); style.textContent = '.weapons-hud,.weapons-help,.weapons-lock,.weapons-warning,.weapons-drone{position:fixed;pointer-events:none;color:#ddffe9;font:11px system-ui;text-shadow:0 1px 3px #000;z-index:4}.weapons-hud,.weapons-lock,.weapons-drone{transform:translate(-50%,-50%)}.weapons-hud[hidden],.weapons-help[hidden],.weapons-lock[hidden],.weapons-warning[hidden],.weapons-drone[hidden]{display:none}.weapons-reticle{display:block;font:28px monospace;line-height:28px}.weapons-ready{position:absolute;top:8px;left:25px;white-space:nowrap}.weapons-help{bottom:24px;left:50%;transform:translateX(-50%);white-space:nowrap;font-size:clamp(8px,1.5vw,11px)}' +
    '.weapons-corner{position:fixed;right:16px;bottom:14px;max-width:min(290px,22vw);box-sizing:border-box;padding:9px 13px;border-radius:11px;background:#102a25c8;color:#ddffe9;font:600 12px/1.45 system-ui;text-align:right;pointer-events:none;z-index:4}.weapons-corner[hidden]{display:none}.weapons-corner .weapons-ready,.weapons-corner .weapons-help{position:static;transform:none;white-space:normal;max-width:none;text-shadow:none}.weapons-corner .weapons-ready{display:block}.weapons-corner .weapons-help{margin-top:4px;font:11px/1.45 system-ui;opacity:.85;white-space:pre-line}' +
    '.weapons-lock{width:40px;height:40px;border:2px dashed #ffd23f;box-sizing:border-box}.weapons-lock span{display:none;position:absolute;top:100%;left:50%;transform:translateX(-50%);margin-top:3px;font-weight:700;color:#ff4a3d}.weapons-lock.locked{border:2px solid #ff4a3d}.weapons-lock.locked span{display:block}' +
    '.weapons-warning{top:18%;left:50%;transform:translateX(-50%);font:700 18px system-ui;color:#ff3b30;letter-spacing:.08em;animation:weapons-blink .5s steps(2) infinite}@keyframes weapons-blink{50%{opacity:.25}}.weapons-drone{font:16px monospace;color:#ffb35c}';
  document.head.append(style); document.body.append(hud, help, corner, lockBox, warn, ...markers);
  const ready = hud.querySelector('.weapons-ready');
  let hudTick = -1, hudType = '', hudStock = -1, hintVehicle = null, hintType = '', hintTime = 0, hudVisible = false, aimX = NaN, aimY = NaN;
  const renamed = () => { hudType = ''; hudTick = -1; };
  onKeys(renamed); onPad(renamed);
  const padName = id => (padButton(id) === null ? '' : ' / ' + buttonName(padButton(id)));
  function clearInput() { mousePrimary = mouseSecondary = false; }
  function down(e) {
    if (blocked() || !armed(vehicle())) return;
    if (e.button === 0) mousePrimary = true;
    if (e.button === 2) mouseSecondary = true;
    if (e.button === 0 || e.button === 2) e.preventDefault();
  }
  function up(e) { if (e.button === 0) mousePrimary = false; if (e.button === 2) mouseSecondary = false; }
  function context(e) { if (!blocked() && armed(vehicle())) e.preventDefault(); }
  canvas.addEventListener('pointerdown', down); canvas.addEventListener('contextmenu', context);
  addEventListener('pointerup', up); addEventListener('pointercancel', clearInput); addEventListener('blur', clearInput); addEventListener('visibilitychange', clearInput);
  function flash(p, size, life, bright = false, lift = 0) { const f = flashes[flashCursor++ % flashes.length]; f.x = p.x; f.y = p.y + lift; f.z = p.z; f.size = size; f.bright = bright; f.life = f.max = life; }
  function smoke(p, size = .4) { puff.x = p.x; puff.y = p.y; puff.z = p.z; puff.size = size; effects.puffs.spawn(puff, effects.time); }
  function sound(kind, p) { const d = Math.hypot(p.x - camera.position.x, p.y - camera.position.y, p.z - camera.position.z); if (d < 900) audio.weapon?.(kind, 1 / (1 + d * d / 1600)); }
  function explosion(p, large, terrain = false) {
    if (!large) {
      if (terrain) { dust.x = p.x; dust.y = p.y + .15; dust.z = p.z; dust.ground = p.y; effects.puffs.spawn(dust, effects.time); }
      else { flash(p, .6, .12); smoke(p, .5); }
      return;
    }
    if (blasts) blasts.big(p); else flash(p, 9, .85, false, 3);
    flash(p, 11, .14, true, 3);
    // A rising column, with all particles written once into the shared fixed-capacity pool.
    if (!blasts) for (let i = 0; i < 6; i++) {
      const c = clouds[cloudCursor++ % clouds.length];
      c.x = p.x + (i % 2 ? 1 : -1); c.y = p.y + 3 + i * 3; c.z = p.z; c.life = 3.2; c.size = 3.5 + i * .35;
    }
    column.x = p.x; column.z = p.z; column.ground = p.y - 1;
    if (!blasts) for (let wave = 0; wave < 4; wave++) for (let i = 0; i < 6; i++) {
      column.birth = effects.time + wave * .6; column.y = p.y + i * 3 + wave * 2; column.size = 9 + i * .5;
      effects.puffs.spawn(column, effects.time);
    }
    sound('explosion', p);
    const d = Math.hypot(p.x - camera.position.x, p.y - camera.position.y, p.z - camera.position.z);
    shake = Math.max(shake, Math.max(0, 1 - d / 100) * .32);
    chip.x = p.x; chip.y = p.y; chip.z = p.z; chip.ground = world.heightAt(p.x, p.z);
    for (let i = 0; i < 12; i++) { const a = i * 2.39996; chip.vx = Math.sin(a) * 14; chip.vz = Math.cos(a) * 14; chip.vy = 5 + (i % 4) * 3; effects.chips.spawn(chip, effects.time); }
  }
  const core = createWeaponsCore({ world, roofAt: buildingRoofAt,
    onFire(p) {
      flash(p.p, p.kind === 'shell' ? 2 : p.kind === 'cannon' ? .45 : .8, p.kind === 'shell' ? .12 : .07);
      if (p.kind === 'shell') { smoke(p.p, 2); if (!p.remote) { vehicle().mesh.userData.gunRecoil = .22; shake = Math.max(shake, .12); } }
      if (!p.remote) combat?.fired();
      // Shots at practice drones stay local.
      sound(p.kind, p.p); if (!p.remote && (p.kind !== 'guided' || validPlayerId(p.to))) mp?.send(encodeShot(p.kind, p.n, p.p, p.v, p.to));
    },
    onTrail(p) { smoke(p.p); },
    onImpact(p, hit) {
      // Authoritative blast packets avoid a remotely broken tree making a replay overshoot its impact.
      if (p.remote && p.kind !== 'cannon') return;
      explosion(p.p, p.kind !== 'cannon', hit.type === 'terrain');
      if (!p.remote && p.kind !== 'cannon') mp?.send(encodeShot('blast', p.n, p.p, zero));
    },
  });
  // ---- guided missiles, flares and single-player practice drones (rules in guidedcore.js)
  const lock = createLock(), stores = createStores(), drones = createDrones();
  const forward = new THREE.Vector3(), screen = new THREE.Vector3();
  const myId = () => mp?.inGame ? mp.me.id : 'local';
  let practiceOn = false, sortie = null, sortieType = '', sortieMode = '', flareKey = false, flareCooldown = 0, warnTime = 0, warning = false, lockShown = false;
  const [droneBody, droneTrim] = droneGeometry(look ? 28 : 6);
  const droneMaterials = [new THREE.MeshStandardMaterial({ color: 0xff5a1f, flatShading: !look }), new THREE.MeshStandardMaterial({ color: 0xf2f2ee, flatShading: true })];
  const droneGroup = new THREE.Group(); droneGroup.visible = false; scene.add(droneGroup);
  const droneMeshes = drones.list.map(() => {
    const g = new THREE.Group(); g.add(new THREE.Mesh(droneBody, droneMaterials[0]), new THREE.Mesh(droneTrim, droneMaterials[1])); g.scale.setScalar(1.6); droneGroup.add(g); return g;
  });
  // Other players' positions with a smoothed velocity, for proportional navigation.
  const tracks = Array.from({ length: 32 }, () => ({ id: '', pos: null, x: 0, y: 0, z: 0, vel: { x: 0, y: 0, z: 0 }, frame: -9 }));
  let frame = 0, trackDt = 1 / 60;
  function track(id, pos) {
    let t = null, free = null;
    for (const s of tracks) { if (s.id === id) { t = s; break; } if (!free && s.frame < frame - 1) free = s; }
    if (!t) { if (!free) return; t = free; t.id = id; t.vel.x = t.vel.y = t.vel.z = 0; t.x = pos.x; t.y = pos.y; t.z = pos.z; }
    if (t.frame === frame - 1) {
      const k = Math.min(1, trackDt * 6), dt = Math.max(trackDt, 1e-3);
      t.vel.x += ((pos.x - t.x) / dt - t.vel.x) * k; t.vel.y += ((pos.y - t.y) / dt - t.vel.y) * k; t.vel.z += ((pos.z - t.z) / dt - t.vel.z) * k;
    } else t.vel.x = t.vel.y = t.vel.z = 0;
    t.x = pos.x; t.y = pos.y; t.z = pos.z; t.pos = pos; t.frame = frame;
  }
  const aimAt = { pos: null, vel: null, kind: '' };
  function targetOf(id) {
    const d = practiceOn && id ? drones.get(id) : null;
    if (d) { aimAt.pos = d.pos; aimAt.vel = d.vel; aimAt.kind = 'drone'; return true; }
    if (!id || !mp?.inGame) return false;
    if (id === mp.me.id) {
      const v = vehicle(); if (v.mode === 'crashed' || combat?.state.wrecked) return false;
      aimAt.pos = v.pos; aimAt.vel = v.vel; aimAt.kind = 'player'; return true;
    }
    for (const t of tracks) if (t.id === id && t.frame >= frame - 1) { aimAt.pos = t.pos; aimAt.vel = t.vel; aimAt.kind = 'player'; return true; }
    return false;
  }
  const lockTargets = fn => { if (practiceOn) drones.forEach(fn); if (mp?.inGame) combat?.forEachTarget(fn); };
  // Salvos are visible to everyone; only the position and velocity at release are sent, so every client ejects alike.
  const salvos = Array.from({ length: SALVO_CAP }, (_, i) => ({ active: false, from: '', n: 0, stamp: -1, age: 0, first: i * FLARE_COUNT }));
  const flares = Array.from({ length: FLARE_CAP }, () => ({ p: { x: 0, y: 0, z: 0 }, v: { x: 0, y: 0, z: 0 }, life: 0, smoke: 0 }));
  const flareSmoke = { ...puff, life: 2.2, size: .8, grow: 2.5, vy: .5, lift: .3, r: .62, g: .6, b: .58, alpha: .45 };
  let salvoCursor = 0, stamp = 0;
  function release(from, n, at, vel) {
    const s = salvos[salvoCursor++ % SALVO_CAP]; s.active = true; s.from = from; s.n = n; s.stamp = stamp++; s.age = 0;
    const flat = Math.hypot(vel.x, vel.z), rx = flat > 1e-6 ? vel.z / flat : 1, rz = flat > 1e-6 ? -vel.x / flat : 0;
    for (let i = 0; i < FLARE_COUNT; i++) {
      const f = flares[s.first + i], side = (i % 2 ? 1 : -1) * (10 + i * 4);
      f.p.x = at.x; f.p.y = at.y - 1; f.p.z = at.z;
      f.v.x = vel.x * .9 + rx * side; f.v.y = vel.y * .9 - 12 - i * 3; f.v.z = vel.z * .9 + rz * side;
      f.life = FLARE_LIFE; f.smoke = i * .03;
    }
    sound('flare', at);
  }
  function salvoOf(id) { for (const s of salvos) if (s.active && s.stamp === id) return s; return null; }
  core.guide = (p, dt, hit) => {
    const shooter = p.remote ? p.from : myId();
    // One deterministic roll per missile and salvo the seeker sees (not the shooter's own flares).
    if (p.decoy === null && p.to) for (const s of salvos) {
      if (!s.active || s.age > FLARE_ACTIVE || s.from === shooter || p.checked.includes(s.stamp) || !inSeeker(p, flares[s.first].p)) continue;
      p.checked[p.checkCursor++ % p.checked.length] = s.stamp;
      if (decoyed(shooter, p.n, s.from, s.n)) { p.decoy = s.stamp; break; }
    }
    let pos = null, vel = null, kind = 'air';
    if (p.decoy !== null) { const s = salvoOf(p.decoy); if (s) { pos = flares[s.first].p; vel = flares[s.first].v; } }
    else if (targetOf(p.to)) { pos = aimAt.pos; vel = aimAt.vel; kind = aimAt.kind; }
    steerGuided(p, pos, vel, dt);
    if (!pos) return false;
    const s = fuseAt(p, pos, vel, dt);
    if (s < 0) return false;
    p.p.x += p.v.x * dt * s; p.p.y += p.v.y * dt * s; p.p.z += p.v.z * dt * s;
    hit.type = kind; hit.id = kind === 'air' ? null : p.to; return true;
  };
  function droneImpact(target, point, kind) {
    if (!practiceOn) return;
    for (const d of drones.list) if (d.alive) {
      const amount = target.type === 'drone' && target.id === d.id ? damageFor(kind, 0)
        : kind === 'cannon' ? 0 : damageFor(kind, Math.hypot(d.pos.x - point.x, d.pos.y - point.y, d.pos.z - point.z));
      if (drones.damage(d.id, amount)) explosion(d.pos, true);
    }
  }
  const worldHit = core.onHit;
  core.onHit = (target, point, kind, n) => { worldHit(target, point, kind); combat?.impact(target, point, kind, n); droneImpact(target, point, kind); };
  core.sweepPlayers = (x, y, z, dx, dy, dz, limit, hit) => {
    let best = combat ? combat.sweep(x, y, z, dx, dy, dz, limit, hit) : limit;
    if (practiceOn) for (const d of drones.list) if (d.alive) {
      const t = sphereEntry(x, y, z, dx, dy, dz, d.pos, DRONE_RADIUS);
      if (t < best) { best = t; hit.type = 'drone'; hit.id = d.id; }
    }
    return best;
  };
  const off = mp?.on('shot', m => {
    if (m.from === mp.me.id || !validShot(m) || blocked()) return;
    origin.fromArray(m.p); velocity.fromArray(m.v);
    if (m.k === 'blast') { for (const p of core.pool) if (p.remote && p.from === m.from && p.n === m.n) p.active = false; explosion(origin, true); }
    else if (m.k === 'flare') release(m.from, m.n, origin, velocity);
    else core.spawn(m.k, origin, velocity, true, m.from, m.n, m.to || '');
  });
  function fire(kind) {
    const v = vehicle();
    if (kind === 'shell') {
      if (!tankGunRay(v.mesh, origin, direction)) return;
      velocity.copy(direction).multiplyScalar(SHELL_SPEED).add(v.vel);
      core.spawn(kind, origin, velocity); return;
    }
    // Q with LOCKED (and a guided round left) launches a guided missile; otherwise the unguided one.
    const guided = kind === 'missile' && guidedAircraft(v) && lock.locked && stores.guided > 0;
    const anchors = v.mesh.userData[kind === 'cannon' ? 'guns' : 'missiles'];
    if (!anchors?.length) return;
    origin.copy(anchors[0]).applyMatrix4(v.mesh.matrixWorld);
    direction.set(0, 0, 1).transformDirection(v.mesh.matrixWorld);
    velocity.copy(direction).multiplyScalar(kind === 'cannon' ? 1000 : guided ? 60 : 280).add(v.vel);
    if (guided) { stores.take('guided'); core.spawn('guided', origin, velocity, false, '', undefined, lock.id); }
    else core.spawn(kind, origin, velocity);
  }
  function flare(v) {
    if (flareCooldown > 0 || !stores.take('flares')) return;
    const n = core.serial(); flareCooldown = .4;
    release(myId(), n, v.pos, v.vel);
    if (mp?.inGame) mp.send(encodeShot('flare', n, v.pos, v.vel));
  }
  function draw(mesh, p, n, scale = 1) {
    pose.position.set(p.x, p.y, p.z); pose.scale.setScalar(scale); pose.updateMatrix(); mesh.setMatrixAt(n, pose.matrix);
  }
  // Screen placement of a world point for the lock box / drone markers (rounded so styles change rarely).
  // Only "in front of the camera" counts: locks reach 4 km, beyond the camera far plane (2200 m at default graphics).
  function place(el, p) {
    screen.set(p.x, p.y, p.z).applyMatrix4(camera.matrixWorldInverse);
    if (screen.z >= -1e-3) return false;
    screen.applyMatrix4(camera.projectionMatrix);
    if (Math.abs(screen.x) > 1 || Math.abs(screen.y) > 1) return false;
    const x = Math.round((screen.x + 1) * 5000) / 100, y = Math.round((1 - screen.y) * 5000) / 100;
    if (x !== el.x) { el.x = x; el.style.left = x + '%'; }
    if (y !== el.y) { el.y = y; el.style.top = y + '%'; }
    return true;
  }
  return {
    core, clearInput,
    // a fuel fire going up (wreckfx.js): the same blast as a missile's, bigger ones with a second one beside it
    boom(p, size = 1) { explosion(p, true); if (size > 1.4) { p.x += 5; p.z += 3; p.y += 2; if (blasts) blasts.big(p); flash(p, 16, .2, true, 3); } },
    guided: { lock, stores, drones, salvos, flares, get warning() { return warning; }, get practice() { return practiceOn; } },
    update(dt, keys, pad) {
      const v = vehicle(), locked = blocked(), visible = !locked && armed(v) && v.mode !== 'crashed';
      if (locked) { clearInput(); if (!wasBlocked) core.clear(); }
      wasBlocked = locked;
      updateTankGun(v, dt, keys, pad, locked);
      aimTimer -= dt;
      if (visible && isTank(v) && (aimTimer <= 0 || hintVehicle !== v || hintType !== v.type)) {
        tankGunRay(v.mesh, origin, direction);
        velocity.copy(direction).multiplyScalar(SHELL_SPEED).add(v.vel);
        core.aimShell(origin, velocity, shellAim); aimTimer = .05;
      }
      // A sortie's stores refill on a new aircraft, after a respawn and on touchdown.
      const guidedJet = guidedAircraft(v);
      if (v !== sortie || v.type !== sortieType || sortieMode === 'crashed' && v.mode !== 'crashed' || sortieMode === 'air' && v.mode === 'ground') stores.refill();
      sortie = v; sortieType = v.type; sortieMode = v.mode;
      practiceOn = guidedJet && practice();
      if (practiceOn) drones.update(dt);
      if (mp?.inGame && combat) { frame++; trackDt = dt; combat.forEachTarget(track); }
      if (visible && guidedJet && v.mode === 'air' && (practiceOn || mp?.inGame)) {
        forward.set(0, 0, 1).applyQuaternion(v.quat || v.mesh.quaternion);
        if (lock.update(dt, v.pos, forward, lockTargets)) audio.weapon?.('lock', .5);
      } else if (lock.id) lock.reset();
      flareCooldown = Math.max(0, flareCooldown - dt);
      const flarePress = keyDown('flares', keys) || padDown(pad, 'flares');
      if (flarePress && !flareKey && visible && guidedJet && v.mode === 'air') flare(v);
      flareKey = flarePress;
      core.control(dt, v, keyDown('cannon', keys) || mousePrimary || padDown(pad, 'cannon'),
        keyDown('missile', keys) || mouseSecondary || padDown(pad, 'missile'), locked, fire);
      core.step(dt); clock += dt; blasts?.update();
      let rounds = 0, rockets = 0, balls = 0, smokeCount = 0, cores = 0;
      warning = false;
      for (const p of core.pool) if (p.active) {
        direction.set(p.v.x, p.v.y, p.v.z).normalize(); pose.quaternion.setFromUnitVectors(axis, direction);
        if (p.kind === 'cannon') draw(tracer, p.p, rounds++); else draw(missiles, p.p, rockets++);
        if (p.kind === 'guided' && p.remote && p.decoy === null && mp?.inGame && p.to === mp.me.id) warning = true;
      }
      pose.quaternion.identity();
      warn.hidden = !warning || !visible;
      warnTime -= dt;
      if (warning && warnTime <= 0) { audio.weapon?.('lock', .35); warnTime = .5; }
      for (const s of salvos) if (s.active && (s.age += dt) >= FLARE_LIFE) s.active = false;
      const drag = Math.exp(-.9 * dt);
      for (const s of salvos) if (s.active) for (let i = s.first; i < s.first + FLARE_COUNT; i++) {
        const f = flares[i];
        if (f.life <= 0) continue;
        f.v.x *= drag; f.v.z *= drag; f.v.y = f.v.y * drag - 9.8 * dt;
        f.p.x += f.v.x * dt; f.p.y += f.v.y * dt; f.p.z += f.v.z * dt; f.life -= dt;
        if (f.life <= 0 || f.p.y < world.heightAt(f.p.x, f.p.z)) { f.life = 0; continue; }
        if ((f.smoke -= dt) <= 0) { f.smoke = .15; flareSmoke.x = f.p.x; flareSmoke.y = f.p.y; flareSmoke.z = f.p.z; effects.puffs.spawn(flareSmoke, effects.time); }
        // Bright for the first ~1.2 s, then a dimming ember.
        const glow = Math.max(0, (f.life - (FLARE_LIFE - 1.2)) / 1.2);
        draw(flareCores, f.p, cores, .4 + .4 * f.life / FLARE_LIFE); draw(flareGlow, f.p, cores++, 1 + 1.6 * glow);
      }
      flareCores.count = flareGlow.count = cores;
      droneGroup.visible = practiceOn;
      if (practiceOn) for (let i = 0; i < drones.list.length; i++) {
        const d = drones.list[i], m = droneMeshes[i];
        m.visible = d.alive; m.position.set(d.pos.x, d.pos.y, d.pos.z); m.rotation.set(0, d.yaw, -.35);
      }
      for (const f of flashes) if (f.life > 0) { f.life -= dt; if (f.life > 0) { fireballs.setColorAt(balls, f.bright ? hot : flame); draw(fireballs, f, balls++, f.size * (.65 + .35 * f.life / f.max)); } }
      for (const c of clouds) if (c.life > 0) {
        c.life = Math.max(0, c.life - dt); c.y += dt * 2.5;
        if (c.life > 0) draw(smokeVolumes, c, smokeCount++, (c.size + (3.2 - c.life) * 1.2) * Math.min(1, c.life / .5));
      }
      smokeVolumes.count = smokeCount;
      tracer.count = rounds; missiles.count = rockets; fireballs.count = balls;
      for (const mesh of meshes) if (mesh.count) mesh.instanceMatrix.needsUpdate = true;
      if (balls) fireballs.instanceColor.needsUpdate = true;
      hudVisible = visible;
      if (!visible) hud.hidden = true;
      if (corner.hidden !== !(visible && !isTank(v))) corner.hidden = !corner.hidden;
      if (hintVehicle !== v || hintType !== v.type) {
        hintVehicle = v; hintType = v.type; hintTime = armed(v) ? 8 : 0;
      }
      help.hidden = !visible || hintTime <= 0;
      if (visible) hintTime = Math.max(0, hintTime - dt);
      if (visible) {
        const tank = isTank(v), label = tank ? 'Cannon' : v.type === 'heli' ? 'Rocket' : guidedJet && lock.locked && stores.guided ? 'Guided' : 'Missile';
        const tick = Math.ceil((tank ? core.shellCooldown : core.cooldown) * 10), stock = guidedJet ? 1 + stores.guided * 10 + stores.flares * 100 : 0;
        if (tick !== hudTick || label !== hudType || stock !== hudStock) {
          hudTick = tick; hudStock = stock;
          ready.textContent = (tick ? `${label} · ${(tick / 10).toFixed(1)} s` : `${label} READY`) + (guidedJet ? ` · ${stores.guided} guided · ${stores.flares} flares` : '');
        }
        if (label !== hudType) {
          hudType = label;
          const home = tank ? hud : corner;
          if (ready.parentNode !== home) { home.append(ready); if (tank) hud.after(help); else corner.append(help); }
          const gun = `{cannon} / LMB${padName('cannon')}`, second = `{missile} / RMB${padName('missile')}`;
          help.textContent = tank ? keyText(`{turretLeft} {turretRight} {gunUp} {gunDown} / Right stick · Aim\n${gun} · Cannon\n`) + actionKeys('throttle steerLeft brake steerRight', { tank: true }) + ' / Left stick + triggers · Drive'
            : keyText(guidedJet ? `Hold ${gun} · Cannon\n${second} · Missile (guided when LOCKED)\n{flares}${padName('flares')} · Flares` : `Hold ${gun} · Cannon\nPress ${second} · ${label}`);
        }
      }
    },
    shakeCamera(dt, amount = 1) {
      if (shake > 0) { camera.position.x += Math.sin(clock * 127) * shake * amount; camera.position.y += Math.cos(clock * 103) * shake * amount; shake = Math.max(0, shake - dt); }
      // main.js calls this after updating either camera, so projection uses this frame's actual view.
      camera.updateMatrixWorld();
      if (hudVisible && isTank(vehicle())) {
        aim.copy(shellAim).applyMatrix4(camera.matrixWorldInverse);
        const front = aim.z < 0; aim.applyMatrix4(camera.projectionMatrix);
        hud.hidden = !front || Math.abs(aim.x) > 1 || Math.abs(aim.y) > 1;
      } else hud.hidden = !hudVisible || !projectWeaponAim(vehicle().mesh, camera, aim);
      if (!hud.hidden) {
        const x = Math.round((aim.x + 1) * 5000) / 100, y = Math.round((1 - aim.y) * 5000) / 100;
        if (x !== aimX) { aimX = x; hud.style.left = x + '%'; }
        if (y !== aimY) { aimY = y; hud.style.top = y + '%'; }
      }
      lockBox.hidden = !hudVisible || !lock.pos || !place(lockBox, lock.pos);
      if (!lockBox.hidden && lock.locked !== lockShown) { lockShown = lock.locked; lockBox.classList.toggle('locked', lockShown); }
      for (let i = 0; i < markers.length; i++) {
        const d = drones.list[i];
        markers[i].hidden = !hudVisible || !practiceOn || !d?.alive || d.id === lock.id || !place(markers[i], d.pos);
      }
    },
    dispose() {
      blasts?.dispose(); off?.(); canvas.removeEventListener('pointerdown', down); canvas.removeEventListener('contextmenu', context);
      removeEventListener('pointerup', up); removeEventListener('pointercancel', clearInput); removeEventListener('blur', clearInput); removeEventListener('visibilitychange', clearInput);
      hud.remove(); help.remove(); corner.remove(); lockBox.remove(); warn.remove(); for (const m of markers) m.remove(); style.remove();
      for (const m of meshes) { scene.remove(m); m.geometry.dispose(); m.material.dispose(); }
      scene.remove(droneGroup); droneBody.dispose(); droneTrim.dispose(); for (const m of droneMaterials) m.dispose();
    },
  };
}
