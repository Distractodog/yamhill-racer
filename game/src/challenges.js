import { recordPlayEvent } from './visits.js';
// Timed challenges: point-to-point runs through checkpoint arches (routes planned by tools/challenge_routes.py).
// J opens the race menu (racemenu.js), as does driving slowly into a race's start ring in free roam (racemarkers.js);
// starting one puts the car on the start line, counts 3-2-1-GO, then times you through every checkpoint in order to
// the finish. Best times (and their checkpoint splits) and the best medal per race (medals.js) are saved per browser.
import * as THREE from 'three';
import { RAMP, RAMP_LEN, rampShape } from './data.js';
import { makeTrack } from './track.js';
import { raceTrack, crossedRaceGate } from './racecourse.js';
import { makeRaceBarriers, raceBounds } from './racebarriers.js';
import { buildRaceBarrierModel } from './racebarriermodel.js';
import { gridTrack } from './gridtrack.js';
import { createGhost } from './ghost.js';
import { createRewards } from './rewards.js';
import { checkpointStart, drivingWrongWay } from './raceguidance.js';
import { fmtDist, fmtHeight } from './units.js';
import { isKey, shortcut, actionKeys } from './keys.js';
import { comfort, onComfort, signal } from './comfort.js';
import { createMedals, nextMedal, MEDALS, MEDAL_ICON, MEDAL_NAME } from './medals.js';
import { createRaceMenu } from './racemenu.js';
import { raceRefuses } from './racevehicles.js';
import { typeInfo, typeWords, vehicleTypes } from './vehicletypes.js';
import { createRaceMarkers } from './racemarkers.js';
import { raceLook } from './racelook.js';
import { raceLoadPoints, raceGroundProgress, createRaceLoadState, createRaceLoadingView } from './raceloading.js';

const BEST_KEY = 'yr-best-1';
const POST_H = 7, COUNTDOWN = 3;

const CSS = `
#ch-hud { position: fixed; top: 14px; left: 50%; transform: translateX(-50%); text-align: center; color: #fff;
  text-shadow: 0 1px 4px #000c; pointer-events: none; display: none; font-variant-numeric: tabular-nums; }
#fullmap.open ~ #ch-hud, #fullmap.open ~ #ch-split { display: none !important; }
#ch-hud .ch-name { font-size: 13px; font-weight: 700; opacity: .9; }
#ch-hud .ch-time { font-size: 40px; font-weight: 800; line-height: 1.05; }
#ch-hud .ch-sub { font-size: 13px; opacity: .92; }
#ch-split { position: fixed; top: 172px; left: 50%; transform: translateX(-50%); font: 800 26px system-ui, sans-serif;
  color: #fff; text-shadow: 0 1px 4px #000c; pointer-events: none; opacity: 0; transition: opacity .3s;
  font-variant-numeric: tabular-nums; white-space: nowrap; }
#ch-split .ahead { color: #5df07a; } #ch-split .behind { color: #ff6b5e; }
#ch-count { position: fixed; top: 34%; left: 50%; transform: translate(-50%, -50%); font: 900 120px system-ui, sans-serif;
  color: #fff; text-shadow: 0 4px 18px #000b; pointer-events: none; display: none; }
.ch-panel { position: fixed; top: 50%; left: 50%; transform: translate(-50%, -50%); width: min(460px, 90vw);
  background: #142016ee; color: #fff; border-radius: 16px; box-shadow: 0 10px 40px #0008; padding: 20px 22px;
  display: none; font-size: 14px; }
.ch-panel h2 { margin: 0 0 12px; font-size: 22px; }
.ch-panel .ch-hint { opacity: .65; font-size: 12px; margin-top: 10px; }
.ch-panel .ch-big { font-size: 48px; font-weight: 900; font-variant-numeric: tabular-nums; margin: 4px 0; }
.ch-panel .ch-new { color: #ffd23f; font-weight: 800; font-size: 18px; }
#ch-done .ch-medal { display: inline-flex; align-items: center; gap: 8px; margin: 2px 0 0; padding: 6px 16px 6px 10px; border-radius: 999px;
  font-weight: 900; font-size: 17px; letter-spacing: .02em; background: #ffffff10; border: 1px solid #ffffff30; }
#ch-done .ch-medal i { font-style: normal; font-size: 30px; line-height: 1; }
#ch-done .ch-medal.gold { background: #ffd23f26; border-color: #ffd23f; color: #ffe27a; }
#ch-done .ch-medal.silver { background: #dfe8ef1f; border-color: #cfd9e0; color: #eef4f8; }
#ch-done .ch-medal.bronze { background: #e0915326; border-color: #d98c55; color: #f2b98d; }
#ch-done .ch-medal.none { font-size: 14px; color: #c3d5c8; }
#ch-done .ch-medal-new { display: block; color: #ffd23f; font-weight: 800; font-size: 12px; letter-spacing: .12em; margin-top: 6px; }
#ch-done .ch-pb, #ch-done .ch-medal-next { color: #c3d5c8; font-size: 13px; margin-top: 4px; font-variant-numeric: tabular-nums; }
#ch-done .ch-pb b { color: #fff; }
#ch-done .ch-targets { display: flex; justify-content: center; gap: 6px; margin: 12px 0 0; flex-wrap: wrap; }
#ch-done .ch-targets span { padding: 3px 9px; border-radius: 999px; background: #ffffff0d; border: 1px solid #ffffff22; font-size: 12px;
  font-weight: 700; font-variant-numeric: tabular-nums; color: #9fb4a6; }
#ch-done .ch-targets span.got { color: #fff; border-color: #eac17c99; background: #eac17c22; }
#ch-done .ch-splits { margin: 14px auto 0; max-width: 340px; max-height: 168px; overflow-y: auto; text-align: left; font-size: 12.5px;
  font-variant-numeric: tabular-nums; border-top: 1px solid #ffffff18; padding-top: 6px; }
#ch-done .ch-splits div { display: flex; gap: 10px; padding: 2px 4px; }
#ch-done .ch-splits div:nth-child(odd) { background: #ffffff06; }
#ch-done .ch-splits span { width: 86px; color: #acc5b4; } #ch-done .ch-splits b { font-weight: 700; }
#ch-done .ch-splits em { margin-left: auto; font-style: normal; } #ch-done .ch-splits .ahead { color: #5df07a; } #ch-done .ch-splits .behind { color: #ff6b5e; }
#ch-done .ch-splits .ch-fin { border-top: 1px solid #ffffff18; font-weight: 800; }
`;

export function fmtTime(t) {
  if (t == null || !isFinite(t)) return '–';
  const m = Math.floor(t / 60), s = t - m * 60;
  return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`;
}
const fmtDelta = d => `${d < 0 ? '−' : '+'}${Math.abs(d).toFixed(2)}`;

// ---------------------------------------------------------------- arches
function checkerTexture() {
  const c = document.createElement('canvas'); c.width = 64; c.height = 8;
  const g = c.getContext('2d');
  for (let i = 0; i < 16; i++) for (let j = 0; j < 2; j++) { g.fillStyle = (i + j) % 2 ? '#111' : '#fff'; g.fillRect(i * 4, j * 4, 4, 4); }
  const t = new THREE.CanvasTexture(c); t.magFilter = THREE.NearestFilter; t.colorSpace = THREE.SRGBColorSpace; return t;
}
function nextTexture() {             // clear colours: white arrowheads on the next gate, so it is known by shape too
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); g.fillStyle = signal('next'); g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#fff'; g.beginPath(); g.moveTo(10, 12); g.lineTo(54, 12); g.lineTo(32, 54); g.fill();
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(10, 1); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const MAT = {
  next: new THREE.MeshBasicMaterial({ color: 0x35e0ff }),
  later: new THREE.MeshBasicMaterial({ color: 0xff9a2e, transparent: true, opacity: 0.55 }),
  start: new THREE.MeshBasicMaterial({ color: 0x3cdc68 }),
  post: new THREE.MeshLambertMaterial({ color: 0x2b2f36 }),
  finish: null,
  beam: new THREE.MeshBasicMaterial({ color: 0x35e0ff, transparent: true, opacity: 0.28, depthWrite: false, fog: false,
    blending: THREE.AdditiveBlending, side: THREE.DoubleSide }),
};
const POST = new THREE.BoxGeometry(0.9, POST_H, 0.9).translate(0, POST_H / 2, 0);
const BAR = new THREE.BoxGeometry(1, 1.4, 0.5);
const BEAM = new THREE.CylinderGeometry(2.2, 2.2, 260, 12, 1, true).translate(0, 130 + POST_H, 0);

function makeArch(g, kind) {
  if (raceLook.on) return raceLook.on.arch(g, kind, MAT);
  const grp = new THREE.Group();
  if (g.y !== undefined) {                 // jet races: a ring floating in the air, facing along the course
    const ring = new THREE.Mesh(new THREE.TorusGeometry(g.r, Math.max(1.2, g.r * 0.05), 8, 40), kind === 'finish' ? MAT.ringFinish : MAT.later);
    grp.add(ring); grp.position.set(g.x, g.y, g.z); grp.rotation.y = g.yaw; grp.visible = false;
    return { grp, bar: ring, kind, placed: true, ring: true };
  }
  const l = new THREE.Mesh(POST, MAT.post), r = new THREE.Mesh(POST, MAT.post);
  l.position.x = g.w / 2; r.position.x = -g.w / 2;
  const bar = new THREE.Mesh(BAR, kind === 'finish' ? MAT.finish : kind === 'start' ? MAT.start : MAT.later);
  bar.scale.x = g.w + 0.9; bar.position.y = POST_H - 0.7;
  for (const m of [l, r]) { m.castShadow = true; }
  grp.add(l, r, bar);
  grp.position.set(g.x, 0, g.z);
  grp.rotation.y = g.yaw;           // local x = across the road, local z = along the route
  grp.visible = false;
  return { grp, bar, kind, placed: false };
}

// ---------------------------------------------------------------- jump ramps
function chevronTexture() {          // yellow/black chevrons pointing up the ramp
  const c = document.createElement('canvas'); c.width = 64; c.height = 64;
  const g = c.getContext('2d');
  g.fillStyle = '#ffc61a'; g.fillRect(0, 0, 64, 64);
  g.fillStyle = '#1b1b1b';
  for (const y0 of [8, 40]) { g.beginPath(); g.moveTo(0, y0 + 16); g.lineTo(32, y0); g.lineTo(64, y0 + 16); g.lineTo(64, y0 + 26); g.lineTo(32, y0 + 10); g.lineTo(0, y0 + 26); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4; return t;
}
let RAMP_MAT = null;
const RAMP_SIDE = new THREE.MeshLambertMaterial({ color: 0x3a3d42 });
// one ramp as a mesh in world coordinates, laid on the road under it (groundAt = height without ramps)
function makeRamp(world, r) {
  const fx = Math.sin(r.yaw), fz = Math.cos(r.yaw), lx = fz, lz = -fx, hw = r.w / 2;
  const us = []; for (let u = 0; u <= RAMP_LEN + 1e-6; u += 1) us.push(u);
  for (const k of [RAMP.up, RAMP.up + RAMP.top]) if (!us.includes(k)) us.push(k);
  us.sort((a, b) => a - b);
  const top = [], side = [], uvs = [], ti = [], si = [];
  const P = (u, v) => [r.x + fx * u + lx * v, r.z + fz * u + lz * v];
  us.forEach((u, i) => {
    const h = rampShape(Math.min(Math.max(u, 1e-4), RAMP_LEN - 1e-4))[0] * (u === 0 || u === RAMP_LEN ? 0 : 1);
    for (const v of [-hw, hw]) {
      const [x, z] = P(u, v), g = world.groundAt(x, z);
      top.push(x, g + h + 0.03, z); uvs.push((v + hw) / 4, u / 4);
      side.push(x, g + h + 0.03, z, x, g - 0.4, z);
    }
    if (i) {
      const a = (i - 1) * 2, b = i * 2;
      ti.push(a, a + 1, b, b, a + 1, b + 1);
      for (const sd of [0, 1]) { const A = (a + sd) * 2, B = (b + sd) * 2; si.push(A, A + 1, B, B, A + 1, B + 1); }
    }
  });
  if (raceLook.on) return raceLook.on.ramp(world, r, us, top, uvs, ti);
  const gt = new THREE.BufferGeometry();
  gt.setAttribute('position', new THREE.Float32BufferAttribute(top, 3)); gt.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  gt.setIndex(ti); gt.computeVertexNormals();
  const gs = new THREE.BufferGeometry();
  gs.setAttribute('position', new THREE.Float32BufferAttribute(side, 3)); gs.setIndex(si); gs.computeVertexNormals();
  const grp = new THREE.Group();
  const mt = new THREE.Mesh(gt, RAMP_MAT); mt.receiveShadow = true; mt.castShadow = true;
  const ms = new THREE.Mesh(gs, RAMP_SIDE);
  RAMP_MAT.side = RAMP_SIDE.side = THREE.DoubleSide;
  grp.add(mt, ms);
  return grp;
}

// ---------------------------------------------------------------- manager
// onPlace(): a race is putting the car somewhere (start, restart, checkpoint): main.js drops a waiting respawn hold
// canOpenMenu(): false while the race menu may not open (the spawn map, the Garage); onMenuOpen(): it is opening (J, ☰
// Menu → Races, a start ring): main.js closes the other panels and drops held keys, as the V picker's onOpen does;
// canAutoOpen(): false while a start ring must not pop the menu up by itself (Settings, How to play, the ☰ Menu, …)
export async function createChallenges({ scene, world, car, minimap, vehicles = null, audio = null, base ='./assets/', onPlace = () => {},
  beforeStart = () => false, canOpenMenu = () => true, onMenuOpen = () => {}, canAutoOpen = () => true, compileRace = () => null }) {
  const homeWorld = world;
  let localMenu, dialog;
  const list = await fetch(base + 'challenges.json').then(r => r.json());
  const ghost = createGhost({ scene });
  let opponent = null;
  const rewards = createRewards();
  // the map's fixed ramps (always there, not part of any challenge)
  const fixedList = await fetch(base + 'ramps.json').then(r => r.ok ? r.json() : []).catch(() => []);
  const fixedRamps = fixedList.map(r => ({ r, grp: null }));
  world.setFixedRamps?.(fixedList);
  MAT.finish = new THREE.MeshBasicMaterial({ map: checkerTexture() });
  MAT.ringFinish = new THREE.MeshBasicMaterial({ color: 0xffd23f });
  RAMP_MAT = new THREE.MeshLambertMaterial({ map: chevronTexture() });
  MAT.finish.map.repeat.set(4, 1); MAT.finish.map.wrapS = THREE.RepeatWrapping;
  raceLook.on?.gateMaterials(MAT);
  let arrows = null, checks = null;
  const paintGates = () => {
    for (const k of ['later', 'start']) MAT[k].color.set(signal(k));
    if (comfort.clear && !arrows) { arrows = nextTexture(); checks = checkerTexture(); checks.wrapS = checks.wrapT = THREE.RepeatWrapping; checks.repeat.set(2, 6); }
    MAT.next.color.set(comfort.clear ? '#ffffff' : signal('next')); MAT.ringFinish.color.set(signal('finish'));
    MAT.next.map = comfort.clear ? arrows : null; MAT.ringFinish.map = comfort.clear ? checks : null; MAT.next.needsUpdate = MAT.ringFinish.needsUpdate = true;
  };
  paintGates(); onComfort(() => { paintGates(); if (ch) styleArches(); });

  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const hud = el('div', 'ch-hud'), split = el('div', 'ch-split'), count = el('div', 'ch-count');
  const done = el('div', 'ch-done', 'ch-panel');
  function el(tag, id, cls) { const e = document.createElement(tag); e.id = id; if (cls) e.className = cls; document.body.append(e); return e; }

  let best = {};
  try { best = JSON.parse(localStorage.getItem(BEST_KEY) || '{}'); } catch {}
  if (!best || typeof best !== 'object' || Array.isArray(best)) best = {};
  rewards.importBests(list, best);
  const medals = createMedals();
  medals.importBests(list, best);
  const saveBest = () => { try { localStorage.setItem(BEST_KEY, JSON.stringify(best)); } catch {} };
  // the race menu, built the first time it opens; menuClosed: it closed itself (Esc, ✕, a click outside), the finish
  // panel comes back if it was up
  let raceMenu = null, loading = null, loadStatus = null, departure = null;
  const loadingView = createRaceLoadingView({ fmtTime, base, onCancel: () => quit() });
  const menuUI = () => raceMenu ||= createRaceMenu({ list, best: () => best, medals, rewards, fmtTime, base, racing: () => state !== 'idle',
    refuses: c => refusal(c)?.reason, others: c => vehicleTypes(kindOf(c), { race: true }).filter(t => !raceRefuses(c, t.id)), onStart: (i, opponent, type) => start(i, { opponent, type }), onInvite: i => mpHook?.pick?.(i), canInvite: () => !!mpHook?.canInvite?.(), onClose: () => menuClosed() });

  const group = new THREE.Group(); group.name = 'challenge-markers'; scene.add(group);
  const beam = new THREE.Mesh(raceLook.on?.beamGeometry(POST_H) || BEAM, MAT.beam); beam.visible = false; beam.renderOrder = 5; beam.frustumCulled = false;
  group.add(beam);
  const markers = createRaceMarkers({ scene, world, list, car,
    isOpen: () => menuOpen || !!minimap.open || !!vehicles?.open || !canOpenMenu() || !canAutoOpen(),
    onEnter: i => openMenu(i, { filter: 'all' }) });

  // state: 'idle' | 'placing' | 'countdown' | 'running' | 'finished'
  let ch = null, arches = [], state = 'idle', t = 0, cd = 0, next = 1, splits = [], splitT = 0, sel = 0, result = null;
  world.racing = () => state === 'placing' || state === 'countdown' || state === 'running';      // no grip lost to snow (wetgrip.js)
  let menuOpen = false, placeToken = 0, returning = false, wrongWayTime = 0;
  // multiplayer (mp/races.js): optional hook + a relay-clock start { at, now }; a late player joins that shared clock
  let mpHook = null, sync = null;
  const lastPos = new THREE.Vector2(), curPos = new THREE.Vector2();
  let lastY = 0, curY = 0;

  // ---- sound blips (the game's shared audio context, through the Master volume; silent until the first input starts it)
  function blip(freq, dur = 0.12, vol = 0.18) {
    try {
      audio?.start();
      const ac = audio?.ctx, out = audio?.mixer?.master;
      if (!ac || !out) return;
      const o = ac.createOscillator(), g = ac.createGain(), now = ac.currentTime;
      o.type = 'square'; o.frequency.value = freq;
      g.gain.setValueAtTime(vol, now); g.gain.exponentialRampToValueAtTime(0.001, now + dur);
      o.connect(g).connect(out); o.start(now); o.stop(now + dur);
    } catch {}
  }

  let track = null, bounds = null, barrierModel = null, barrierTick = 0;
  function clearBarriers() {
    world.setRaceBarriers?.(null);
    if (barrierModel) { group.remove(barrierModel.mesh); barrierModel.dispose(); barrierModel = null; }
    bounds = null;
  }
  function clearArches() {
    for (const a of arches) { group.remove(a.grp); raceLook.on?.gone(a); } arches = []; beam.visible = false;
    clearBarriers(); track = null;
  }

  function buildArches() {
    clearArches();
    const n = ch.gates.length;
    arches = ch.gates.map((g, i) => makeArch(g, i === 0 ? 'start' : i === n - 1 ? 'finish' : 'cp'));
    for (const a of arches) group.add(a.grp);
  }

  function styleArches() {
    arches.forEach((a, i) => {
      a.grp.visible = i === 0 ? state !== 'running' || next <= 1 : i >= next;
      if (a.kind === 'cp') a.bar.material = i === next ? MAT.next : MAT.later;
      if (a.ring) a.grp.visible = i >= next || (i === 0 && state !== 'running');
    });
    const g = ch.gates[next];
    beam.visible = !!g && (state === 'running' || state === 'countdown');
    if (g) { beam.position.set(g.x, arches[next].grp.position.y, g.z); MAT.beam.color.set(signal(next === ch.gates.length - 1 ? 'finish' : 'next')); }
    minimap.setOverlay?.(ch && state !== 'idle' ? { route: ch.route, gates: ch.gates, next } : null);
  }

  // place the car on the start line once the tiles there have streamed in
  // A respawn waiting for its ground (respawnhold.js) is dropped when this begins and again right before the car is put
  // down (one could start meanwhile), so the race's placement always wins.
  async function placeCar(x, z, yaw, requireLoaded = false) {
    const token = ++placeToken;
    onPlace();
    for (let k = 0; k < 80 && !(world.loadedAt(x, z) && world.pendingTiles() === 0); k++) {
      car.pos.set(x, car.pos.y, z); car.vel.set(0, 0, 0); car._lastLoaded = null;
      await new Promise(r => setTimeout(r, 150));
      if (token !== placeToken) return false;
    }
    if (token !== placeToken || (requireLoaded && !world.loadedAt(x, z))) return false;
    onPlace();
    car.reset(x, z, yaw); car.safe = []; car._lastLoaded = null;
    return true;
  }

  async function returnToCheckpoint() {
    if (returning) return;
    returning = true; wrongWayTime = 0;
    const run = ch, token = placeToken + 1, p = checkpointStart(ch, next);
    car.glide?.cancel();
    const placed = await placeCar(p.x, p.z, p.yaw, true);
    if (ch !== run || state !== 'running' || placeToken !== token) return;
    returning = false;
    if (!placed) { split.textContent = `Checkpoint is still loading — try ${actionKeys('raceCheckpoint')} again`; split.style.opacity = 1; splitT = 2.5; return; }
    track?.reset(); bounds?.reset(); lastPos.set(car.pos.x, car.pos.z); curPos.copy(lastPos); lastY = curY = car.pos.y;
  }

  const kindOf = c => c.vehicle || 'car', refusal = c => raceRefuses(c, vehicles?.getType?.(kindOf(c)));
  // A type that cannot drive this race never starts it, however the race was started: another takes its place, and the
  // player is told. type: the one picked in the menu. While a swap is refused (a wreck online), the loading asks again.
  let swapped = '';
  function swapRefused(type) {
    const no = refusal(ch); if (!no) return;
    const id = type || no.instead; vehicles.setType(kindOf(ch), id);
    if (!type && !refusal(ch)) swapped = `${no.reason}. You drive the ${typeWords(typeInfo(kindOf(ch), id))}`;
  }

  async function start(i, opts = {}) {
    if (!!localMenu !== (typeof i === 'object')) return;
    if (!opts.mp && beforeStart(localMenu ? i : list[i], () => start(i, opts))) return;
    if (!opts.mp) mpHook?.onLocalStart?.();
    loading?.cancel(); loadingView.hide(); world.setRaceLoadPoints?.([]);
    sync = opts.sync || null; opponent = opts.opponent;
    // Preserve the original departure across a replacement start, before switching vehicles or teleporting.
    departure ||= { kind: car.kind, pos: car.pos.clone(), quat: car.quat.clone(), yaw: car.heading(),
      vel: car.vel.clone(), air: car.mode === 'air', carType: vehicles?.getType?.('car'), safe: car.safe.slice() };
    world.setRaceReturnPoint?.(departure.pos);
    const load = loading = createRaceLoadState({ sync });
    loadStatus = null;
    try {
      ghost.stop();
      ch = localMenu ? i : list[i]; sel = i; result = null; returning = false; wrongWayTime = 0;
      closeMenu(); done.style.display = 'none';
      vehicles?.switchTo(ch.vehicle || 'car', { place: false });
      car.glide?.cancel();
      // jet races: a crash (or R) puts you back in the air at the last ring you flew through
      if (vehicles) vehicles.jet.respawn = ch.vehicle === 'jet' ? () => {
        if (state !== 'running' || next < 2) return null;
        const g = ch.gates[next - 1]; return [g.x, g.y, g.z, g.yaw, 450];
      } : null;
      state = 'placing'; count.style.display = 'none';
      swapped = ''; swapRefused(opts.type);
      loadingView.show(ch);
      buildArches();
      const points = ch.vehicle !== 'jet' && ch.track
        ? raceTrack(opts.mp ? gridTrack(ch.track, ch.start, opts.gridCount, ch.vehicle) : ch.track, ch.gates.at(-1)) : null;
      track = points ? makeTrack(points) : null;
      if (track) {
        const layer = makeRaceBarriers(points, world);
        world.setRaceBarriers?.(layer); bounds = raceBounds(track);
        barrierModel = buildRaceBarrierModel(layer); group.add(barrierModel.mesh); barrierTick = 0;
      }
      state = 'placing'; next = 1; t = 0; splits = [];
      showHud(true); renderHud();
      const startPose = opts.mp && opts.grid ? opts.grid : ch.start;
      const token = ++placeToken, run = ch;
      const samples = raceLoadPoints(run, startPose);
      const nearbyArches = arches.filter(a => (!world.mapContains || world.mapContains(a.grp.position.x, a.grp.position.z, 0)) &&
        samples.some(([x, z]) => Math.hypot(a.grp.position.x - x, a.grp.position.z - z) < 150));
      // Readiness and requests share the same furniture footprint, including long wall segment endpoints.
      world.setRaceLoadPoints?.([...samples, ...(barrierModel?.loadPoints(samples) || []),
        ...nearbyArches.map(a => [a.grp.position.x, a.grp.position.z])]);
      onPlace();
      car.pos.set(startPose.x, car.pos.y, startPose.z); car.vel.set(0, 0, 0); car._lastLoaded = null;
      car.savePrev?.(); car.interpolate?.(0);
      let compiled = false, compiling = false, status;
      do {
        if (token !== placeToken || loading !== load) return;
        // Placement keeps ownership if a crash/remote control requests a respawn during the wait.
        onPlace(); swapRefused(opts.type); car.pos.x = startPose.x; car.pos.z = startPose.z; car.vel.set(0, 0, 0); car._lastLoaded = null;
        car.savePrev?.(); car.interpolate?.(0);
        barrierModel?.update(car.pos);
        // Only the prepared part of the course must be placed now; distant checkpoints stream normally during play.
        for (const a of arches) if (!a.placed && world.loadedAt(a.grp.position.x, a.grp.position.z)) {
          a.grp.position.y = world.heightAt(a.grp.position.x, a.grp.position.z) - .2; a.placed = true;
          raceLook.on?.line(a, run.gates[arches.indexOf(a)], world);
        }
        const ground = world.raceLoadProgress?.() ?? raceGroundProgress(world, samples);
        const furniture = (!barrierModel || barrierModel.readyNear(samples)) && nearbyArches.every(a => a.placed);
        if (ground === 1 && furniture && !compiling) {
          compiling = true;
          onPlace(); car.reset(startPose.x, startPose.z, startPose.yaw); car.safe = []; car._lastLoaded = null;
          styleArches(); car.syncMesh?.(0); ghost.soon(ch, car, opponent);
          // Compile the race scene (including the active vehicle, arches and new barrier material) with its real lights.
          Promise.resolve().then(() => token === placeToken && compileRace()).then(() => { compiled = true; }).catch(e => console.warn('race loading compile:', e));
        }
        status = load.update({ ground, furniture, compiled });
        loadStatus = { ...status, ground, furniture, compiled, compiling };
        loadingView.update(status);
        if (status.phase !== 'done') await new Promise(r => setTimeout(r, 50));
      } while (status.phase !== 'done');
      if (token !== placeToken || loading !== load) return;
      // A missing start tile cannot support a race. The deadline still releases loading, returning to retained ground.
      if (!world.loadedAt(startPose.x, startPose.z)) { quit(); car.say?.('Course unavailable — returned to your starting point', 6); return; }
      const no = refusal(ch);
      if (no) { quit(); car.say?.(no.reason, 6); return; }
      loading = null; loadingView.hide(); world.setRaceLoadPoints?.([]);
      onPlace(); car.reset(startPose.x, startPose.z, startPose.yaw); car.safe = []; car._lastLoaded = null;
      if (status.timedOut) { split.textContent = 'Course still loading — starting with available scenery'; split.style.opacity = 1; splitT = 6; }
      else if (swapped) { split.textContent = swapped; split.style.opacity = 1; splitT = 6; }
      if (opts.mp && sync) car.ghostUntil = Math.max(car.ghostUntil || 0, sync.at + 3000);
      state = 'countdown'; cd = sync ? (sync.at - sync.now()) / 1000 : COUNTDOWN; styleArches();
      count.style.display = 'block'; count.textContent = String(sync ? Math.max(1, Math.ceil(cd)) : 3); blip(440, 0.15);
      departure = null; world.setRaceReturnPoint?.(null);
    } catch (error) {
      quit();
      console.warn('race loading failed:', error);
      car.say?.('Course unavailable — returned to your starting point', 6);
    }
  }

  function quit() {
    mpHook?.onQuit?.(); sync = null;
    ghost.stop();
    loading?.cancel(); loading = null; loadingView.hide(); world.setRaceLoadPoints?.([]);
    returning = false; wrongWayTime = 0; placeToken++; state = 'idle'; ch = null; clearArches();
    if (departure?.carType && departure.carType !== vehicles.getType('car')) vehicles.setType('car', departure.carType);     // left before it began: the swapped car too
    onPlace(); // cancel any respawn hold created during preparation, even when no return is needed
    if (departure) {
      const p = departure; departure = null;
      vehicles?.switchTo(p.kind, { place: false });
      car.reset(p.pos.x, p.pos.z, p.yaw);
      if (p.air && car.placeInAir) car.placeInAir(p.pos.x, p.pos.y, p.pos.z, p.yaw, p.vel.length() * 3.6);
      car.pos.copy(p.pos); car.quat.copy(p.quat); car.vel.copy(p.vel); car.safe = p.safe; car._lastLoaded = null;
      car.savePrev?.(); car.interpolate?.(0);
    }
    world.setRaceReturnPoint?.(null);
    if (vehicles) vehicles.jet.respawn = null;
    showHud(false); count.style.display = 'none'; done.style.display = 'none'; split.style.opacity = 0;
    minimap.setOverlay?.(null);
  }

  // ---- finish screen: time, medal, personal best, medal targets, splits against the previous best, actions
  function medalHtml(won, time) {
    const up = nextMedal(time, ch.medals);
    const next = up ? `<div class="ch-medal-next">${MEDAL_ICON[up.medal]} ${MEDAL_NAME[up.medal]} needs ${fmtTime(up.target)} · ${fmtDelta(up.gap)}</div>` : '';
    if (!won.medal) return ch.medals ? `<div class="ch-medal none">No medal</div>${next}` : '';
    return `<div class="ch-medal ${won.medal}"><i>${MEDAL_ICON[won.medal]}</i>${MEDAL_NAME[won.medal]}</div>` +
      (won.improved ? `<span class="ch-medal-new">${won.prev ? 'BETTER MEDAL' : 'NEW MEDAL'}</span>` : '') + next;
  }
  function targetsHtml(have) {
    if (!ch.medals) return '';
    return `<div class="ch-targets">${MEDALS.map(m => `<span class="${have && MEDALS.indexOf(m) >= MEDALS.indexOf(have) ? 'got' : ''}">${MEDAL_ICON[m]} ${fmtTime(ch.medals[m])}</span>`).join('')}</div>`;
  }
  // this run's checkpoint times, each against the previous best run's (prevSplits / prevTime: null = first run)
  function splitsHtml(prevSplits, prevTime, time) {
    if (!splits.length) return '';
    const ring = ch.vehicle === 'jet', row = (label, v, b, cls = '') =>
      `<div class="${cls}"><span>${label}</span><b>${fmtTime(v)}</b>${b != null ? `<em class="${v <= b ? 'ahead' : 'behind'}">${fmtDelta(v - b)}</em>` : '<em></em>'}</div>`;
    return `<div class="ch-splits" aria-label="Splits">${splits.map((v, i) => row(`${ring ? 'Ring' : 'Checkpoint'} ${i + 1}`, v, prevSplits?.[i])).join('')}${row('Finish', time, prevTime, 'ch-fin')}</div>`;
  }
  const ACTIONS = `<div class="ch-actions"><button data-action="retry">Race again</button><button data-action="next">Next race</button><button data-action="races">Choose race</button><button data-action="roam">Free roam</button></div>
      <div class="ch-hint">${actionKeys('raceRetry')} race again · ${actionKeys('raceNext')} next race · ${actionKeys('races')} races · Esc free roam</div>`;
  function wireActions() {
    done.querySelector('[data-action="retry"]').addEventListener('click', () => start(sel));
    done.querySelector('[data-action="next"]').addEventListener('click', nextRace);
    done.querySelector('[data-action="races"]').addEventListener('click', () => openMenu());
    done.querySelector('[data-action="roam"]').addEventListener('click', quit);
  }
  const nextRace = () => localMenu ? openMenu() : start(raceMenu ? raceMenu.nextAfter(sel) : (sel + 1) % list.length);

  function finish() {
    state = 'finished'; clearBarriers();
    const prev = best[ch.id];
    const isBest = !prev || t < prev.time;
    const recording = ghost.finish(t, car, isBest);
    if (isBest) { best[ch.id] = { time: t, splits: splits.slice(), date: new Date().toLocaleDateString('en-CA') }; saveBest(); }
    const won = medals.record(ch, t);
    if (!localMenu) recordPlayEvent('race-finish', won.medal);
    result = { time: t, prev: prev?.time, isBest, medal: won.medal };
    const unlocked = localMenu ? [] : rewards.complete(ch, t);
    blip(880, 0.12); setTimeout(() => blip(1320, 0.3), 130);
    beam.visible = false; minimap.setOverlay?.(null); split.style.opacity = 0; splitT = 0;
    done.innerHTML = `<div class="ch-one"><h2>${ch.name}</h2>
      ${medalHtml(won, t)}
      <div class="ch-big">${fmtTime(t)}</div>
      ${isBest ? `<div class="ch-new">${prev ? `New best! ${fmtDelta(t - prev.time)}` : 'First time set!'}</div>`
               : `<div>Best ${fmtTime(prev.time)} · ${fmtDelta(t - prev.time)}</div>`}
      <div class="ch-pb">Personal best <b>${fmtTime(best[ch.id].time)}</b></div></div>
      <div class="ch-two">${targetsHtml(medals.get(ch.id))}
      ${splitsHtml(prev?.splits, prev?.time, t)}
      ${unlocked.map(r => `<div class="ch-reward"><span>NEW LIVERY UNLOCKED</span><strong>${r.name}</strong><small>Available in your Garage</small></div>`).join('')}
      <div id="ch-mp-results"></div>
      ${sync || localMenu ? '' : '<div class="score-tools"></div>'}</div>
      ${ACTIONS}`;
    wireActions();
    if (!sync && !localMenu && typeof window !== 'undefined') {
      const root = done.querySelector('.score-tools'), course = ch, index = sel, times = splits.slice();
      import('./scores.js').then(m => {
        if (root?.isConnected) m.finishTools(root, course, recording, times, opponent => start(index,{ opponent }), fmtTime);
      }).catch(() => { if (root) root.textContent = 'The times list is not available.'; });
    }
    done.style.display = 'block';
    mpHook?.onFinish?.(t);
  }

  // Barrier escape or multiplayer deadline: end the run as DNF, preserving free-roam driving control.
  function dnf(reason = null) {
    if (state !== 'placing' && state !== 'countdown' && state !== 'running') return;
    ghost.stop(); returning = false; wrongWayTime = 0; placeToken++; state = 'finished'; clearBarriers();
    result = { dnf: true, reason };
    beam.visible = false; count.style.display = 'none'; minimap.setOverlay?.(null); split.style.opacity = 0; splitT = 0;
    done.innerHTML = `<div class="ch-one"><h2>${ch.name}</h2>
      <div class="ch-big">DNF</div>
      ${reason ? `<div class="ch-new">${reason}</div>` : ''}
      ${best[ch.id] ? `<div class="ch-pb">Personal best <b>${fmtTime(best[ch.id].time)}</b></div>` : ''}</div>
      <div class="ch-two"><div id="ch-mp-results"></div></div>
      ${ACTIONS}`;
    wireActions();
    done.style.display = 'block';
    mpHook?.onDnf?.();
  }

  // ---- checkpoint crossing: the car's path this frame crosses the arch line between the posts
  function crossed(g, to = { x: curPos.x, y: curY, z: curPos.y }) {
    return crossedRaceGate(g, { x: lastPos.x, y: lastY, z: lastPos.y }, to,
      next === ch.gates.length - 1 ? track : null);
  }

  function passGate() {
    const isFinish = next === ch.gates.length - 1;
    if (!isFinish) {
      ghost.gate(t, car); splits.push(t);
      const b = best[ch.id]?.splits?.[splits.length - 1];
      split.innerHTML = `${fmtTime(t)}${b != null ? ` <span class="${t <= b ? 'ahead' : 'behind'}">${fmtDelta(t - b)}</span>` : ''}`;
      split.style.opacity = 1; splitT = 2.5;
      blip(990, 0.09);
    }
    next++;
    mpHook?.onGate?.(next);
    if (isFinish) finish(); else styleArches();
  }

  // (from the seat the speed strip keeps clear of the race's box: presentation.css .race-box)
  function showHud(on) { hud.style.display = on ? 'block' : 'none'; document.body.classList?.toggle('race-box', on); }
  function renderHud() {
    if (!ch) return;
    const n = ch.gates.length - 1;
    let sub = '';
    if (state === 'placing') sub = 'Getting to the start…';
    else if (state === 'running' || state === 'countdown') {
      const g = ch.gates[next], dist = g ? Math.hypot(g.x - car.pos.x, g.z - car.pos.z) : 0;
      sub = `${next === n ? 'Finish' : `${g?.y !== undefined ? 'Ring' : 'Checkpoint'} ${next}/${n - 1}`} · ${fmtDist(dist)}`;
      if (g?.y !== undefined) { const dy = g.y - car.pos.y; sub += ` · ${Math.abs(dy) < 8 ? 'level' : (dy > 0 ? '↑ ' : '↓ ') + fmtHeight(Math.abs(dy))}`; }
      if (returning) sub = 'Returning to checkpoint…';
      else if (wrongWayTime >= 1) sub += ' · WRONG WAY · turn around';
      const b = best[ch.id]; if (b) sub += ` · best ${fmtTime(b.time)}`;
    } else if (state === 'finished') sub = result?.dnf ? (result.reason || 'DNF') : 'Finished';
    hud.innerHTML = `<div class="ch-name">${ch.name}</div><div class="ch-time">${fmtTime(t)}</div><div class="ch-sub">${sub}</div>${mpHook?.hudHtml?.() || ''}`;
  }

  // ---- menu (racemenu.js); i: a race to select (a start ring); none (J, ☰ Menu, Choose race): the card and filter you
  // last had in the menu (the first time: the race you last started). opts.filter: 'car' | 'bike' | 'jet' | 'all';
  // opts.from: the button that opened it (the finish screen's): Esc / ✕ / a click outside give focus back there
  function openMenu(i = null, opts = {}) {
    if (state === 'placing') return;
    if (!menuOpen) { if (!canOpenMenu()) return; onMenuOpen(); }
    if (localMenu) {
      menuOpen = true; done.style.display = 'none';
      dialog = localMenu(world, car, start, closeMenu);
      if (!dialog) menuClosed();
      return;
    }
    const first = !raceMenu;
    menuOpen = true; done.style.display = 'none'; menuUI().show(i ?? (first ? sel : null), opts);
  }
  function menuClosed() { menuOpen = false; if (state === 'finished') done.style.display = 'block'; }
  function closeMenu() { dialog?.remove(); dialog = null; raceMenu?.close(); menuClosed(); }

  // capture phase: runs before the map's own Esc handler, so Esc with the full map open only closes the map
  addEventListener('keydown', e => {
    if (e.gameUI) return;
    if (e.target?.closest?.('#scores, .score-tools input')) { e.gameUI = true; return; }
    if (state === 'placing' && e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); quit(); return; }
    if (state === 'placing' && e.code !== 'Escape' && !isKey(e, 'home')) { e.preventDefault(); e.stopImmediatePropagation(); return; }
    // Let the focused finish action receive its native Enter/Space click instead of
    // interpreting every Enter as retry (or Space as a driving input).
    if (state === 'finished' && /^(Enter|NumpadEnter|Space)$/.test(e.code) && e.target?.closest?.('#ch-done button')) { e.gameUI = true; return; }
    if (isKey(e, 'raceCheckpoint') && state === 'running' && ch.vehicle !== 'jet') {
      e.preventDefault(); e.stopImmediatePropagation();
      if (!e.repeat) returnToCheckpoint();
      return;
    }
    // the menu's keys (held arrows repeat)
    if (dialog && !shortcut(e, 'races')) { e.gameUI = true; return; }
    if (menuOpen && !shortcut(e, 'races')) { if (!e.repeat || e.code.startsWith('Arrow')) menuUI().keydown(e); return; }
    if (e.repeat) return;
    if (isKey(e, 'glider') && car.glide && (state === 'placing' || state === 'countdown' || state === 'running')) {
      car.glide.cancel(); car.glide.say('No glider in races', 1.8);
      e.preventDefault(); e.stopImmediatePropagation(); return;
    }
    if (isKey(e, 'races')) { menuOpen ? closeMenu() : openMenu(); return; }
    if (minimap.open) return;          // Esc closes the full map first
    if (state === 'finished' && isKey(e, 'raceRetry')) start(sel);
    else if (state === 'finished' && isKey(e, 'raceNext')) nextRace();
    else if (state !== 'idle' && isKey(e, 'raceRestart')) { e.preventDefault(); start(sel); }
    else if (state !== 'idle' && (e.code === 'Escape' || isKey(e, 'home'))) quit();
  }, true);

  return {
    setCourseWorld(next, menu) {
      closeMenu(); quit(); world = next || homeWorld; localMenu = menu;
      sel = 0;
      for (const q of fixedRamps) if (q.grp) q.grp.visible = !next;
    },
    get blocked() { return state === 'placing'; },
    get loadingStatus() { return loadStatus; },
    list, get state() { return state; }, get vehicle() { return ch?.vehicle || 'car'; }, get time() { return t; }, get next() { return next; }, get menuOpen() { return menuOpen; },
    set mpHook(h) { mpHook = h; }, runInfo: () => ch && { id: ch.id, name: ch.name, gates: ch.gates, track: ch.track, route: ch.route, next, state, t },
    dnf, rewards, medals, get raceMenu() { return menuUI(); }, markers, best: () => best, start, quit, openMenu, closeMenu, get result() { return result; },
    // Race rules after each fixed physics step. Contacts are handled by the world collider layer.
    constrain(dt = 1 / 120) {
      if (returning || (state !== 'countdown' && state !== 'running')) return;
      // Also fold a wing opened before the race or through another control path.
      if (car.glide?.active) { car.glide.cancel(); car.glide.say('No glider in races', 1.8); }
      // Physics runs before update() awards the finish. A valid crossing wins even
      // if this frame carries the car beyond the run-off; update keeps the race clock.
      const finishing = state === 'running' && next === ch.gates.length - 1 && crossed(ch.gates[next], car.pos);
      if (!finishing && bounds?.update(car, dt)) dnf('Out of bounds — race over');
    },
    get track() { return track; },
    // hold the car on the line during the countdown (and while the menu is open)
    holdInput(input) {
      const hold = returning || state === 'placing' || state === 'countdown' || menuOpen;
      if (hold) { input.throttle = 0; input.brake = 0; input.handbrake = true; input.steer = 0; input.lean = false; }
      if (input.jet) input.jet.hold = hold;             // jet: brakes on (you can run the throttle up)   // no brake: at a standstill it means reverse
    },
    update(dt) {
      curPos.set(car.pos.x, car.pos.z); curY = car.pos.y;
      if (!localMenu) for (const q of fixedRamps) if (!q.grp) {           // fixed ramps: mesh once the road under them has loaded
        const { x, z, yaw } = q.r, ex = x + Math.sin(yaw) * RAMP_LEN, ez = z + Math.cos(yaw) * RAMP_LEN;
        if (world.loadedAt(x, z) && world.loadedAt(ex, ez)) { q.grp = makeRamp(world, q.r); group.add(q.grp); }
      }
      if (barrierModel && (barrierTick -= dt) <= 0) { barrierModel.update(car.pos); barrierTick = 0.25; }
      if (ch) {
        // drop arches onto the ground once their tile has streamed in
        for (const a of arches) if (!a.placed && world.loadedAt(a.grp.position.x, a.grp.position.z)) {
          a.grp.position.y = world.heightAt(a.grp.position.x, a.grp.position.z) - 0.2; a.placed = true;
          raceLook.on?.line(a, ch.gates[arches.indexOf(a)], world);
          if (state === 'running' || state === 'countdown') styleArches();
        }
      }
      if (state === 'countdown') {
        const before = Math.ceil(cd); if (sync) cd = (sync.at - sync.now()) / 1000; else cd -= dt; const now = Math.ceil(cd);
        if (cd <= 0) { state = 'running'; if (!localMenu) recordPlayEvent('race-start'); t = sync ? -cd : 0; ghost.start(ch, car, opponent); opponent = null; count.textContent = 'GO!'; blip(880, 0.35); setTimeout(() => { if (count.textContent === 'GO!') count.style.display = 'none'; }, 700); }
        else if (now !== before) { count.textContent = String(now); blip(440, 0.15); }
      } else if (state === 'running') {
        if (sync) t = Math.max(0, (sync.now() - sync.at) / 1000); else t += dt;
        ghost.update(t, car);
        wrongWayTime = !returning && track && drivingWrongWay(car.vel, ch.track, track.index) ? wrongWayTime + dt : 0;
        // a teleport (R reset) is not a crossing: only count normal movement
        if (!returning && curPos.distanceTo(lastPos) < 40 && crossed(ch.gates[next])) passGate();
      }
      if (!localMenu) markers.update(dt, state === 'idle');
      if (splitT > 0 && (splitT -= dt) <= 0) split.style.opacity = 0;
      if (state !== 'idle') renderHud();
      lastPos.copy(curPos); lastY = curY;
      if (beam.visible) { const p = 0.22 + 0.08 * Math.sin(performance.now() / 250); MAT.beam.opacity = p; }
    },
  };
}
