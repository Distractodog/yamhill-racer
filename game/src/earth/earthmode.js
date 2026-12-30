// Earth mode: a place picked on the map's Earth tab (or the spawn picker) is built in the browser
// (earthworld.js) and every vehicle moves onto it. Meanwhile Yamhill's world is hidden and does not stream, its races,
// challenges, ramps, pins and directions are off, and room positions use the shared origin.
// H goes home: the vehicles get their Yamhill world back exactly and the earth world is disposed. The ship flying up
// past the atmosphere goes to space as usual; its re-entry (or dying in space) returns to Yamhill.
//   const earth = createEarthMode({ scene, world, vehicles, respawnHold, space, minimap });
//   earth.go(lat, lon, name); earth.update(dt, camera) each frame after space.update; earth.leave() before going home.
import { coordinates, valley, capture, restore } from './crossing.js';
import { racePicker } from './courses.js';
import { createEarthWorld } from './earthworld.js';

export const HOLD_MAX = 20;             // s: stop waiting for neighbours once this spot has ground
// s: once the ground under the spot is built, the cells around it may take this much longer (they stream in after,
// quick first: earthworld.js), so a slow neighbour never keeps the player waiting
export const AROUND_MAX = 3;
const HIDE = ['race-markers', 'challenge-markers', 'pin-ribbon', 'pin-beacon', 'map-rim-ring'];
// the corner map stays: minimap.js draws the Earth map there (setEarthAway / setEarthFrame)
const CSS = 'body.earth-mode #pin-hud { display:none !important; }' +
  '#earth-credits { position:fixed; left:8px; bottom:4px; max-width:min(62vw, 720px); font:10px/1.3 system-ui, sans-serif; ' +
  'color:#fffc; text-shadow:0 1px 2px #000c; pointer-events:none; z-index:4; }' +
  '@media (max-width: 600px) { #earth-label { top:162px !important; } }' +
  '#earth-label { position:fixed; top:232px; right:14px; max-width:210px; padding:4px 9px; border-radius:8px; background:#0007; color:#fff; ' +
  'font:700 12px system-ui, sans-serif; pointer-events:none; z-index:4; }' +
  '#earth-status { position:fixed; top:22%; left:50%; transform:translateX(-50%); padding:8px 16px; border-radius:10px; ' +
  'background:#000a; color:#fff; font:700 16px system-ui, sans-serif; pointer-events:none; z-index:6; }';

const visits = new WeakMap();
// Like space/planetworld.js usePlanetWorld, but on Earth each vehicle keeps its own tuning (gravity included).
// Call with the earth world on entry (again after a new aircraft appears or another place is picked), null to restore.
export function useEarthWorld(vehicles, earthWorld) {
  let saved = visits.get(vehicles);
  if (!earthWorld) {
    if (!saved) return;
    for (const [v, state] of saved) { v.world.setWorld(state.world); v.safe = state.safe; v._lastLoaded = state.lastLoaded; }
    visits.delete(vehicles);
    return;
  }
  if (!saved) { saved = new Map(); visits.set(vehicles, saved); }
  const all = new Set([vehicles.car, vehicles.bike, vehicles.jet, vehicles.heli,
    ...Object.values(vehicles.all || {}), ...(vehicles.aircraft || [])]);
  for (const v of all) {
    if (!v) continue;
    if (!saved.has(v)) saved.set(v, { world: v.world.setWorld(earthWorld), safe: v.safe, lastLoaded: v._lastLoaded });
    else if (v.world.setWorld(earthWorld) === earthWorld) continue;
    v.safe = []; v._lastLoaded = null;
  }
}

export function createEarthMode({ scene, world, vehicles, challenges, multiplayer, directions, respawnHold = null, space = null, minimap = null,
  createWorld = createEarthWorld, doc = globalThis.document, log = console.warn }) {
  let fromEdge = false, returning = null, retryAt = 0;
  let earth = null, loading = null, loads = 0, hold = null, statusTimer = 0;
  const holdPos = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; return this; } };
  const saved = new Map();
  let credits = null, label = null, status = null;
  if (doc) {
    const style = doc.createElement('style'); style.textContent = CSS; doc.head.append(style);
    credits = doc.createElement('div'); credits.id = 'earth-credits'; credits.hidden = true;
    label = doc.createElement('div'); label.id = 'earth-label'; label.hidden = true;
    status = doc.createElement('div'); status.id = 'earth-status'; status.hidden = true;
    doc.body.append(credits, label, status);
  }
  // Only reuse the middle of the centre cell, leaving room to steer before the next cell.
  let prepared = null, nextStart = 0;
  const nearby = p => Math.hypot(p.x - prepared.x, p.z - prepared.z) < 800;
  function cancelPreparation() {
    prepared?.controller.abort();
    prepared = null;
  }
  function prepare(point, now) {
    if (prepared) {
      if (point && nearby(point)) prepared.last = now;
      else if (now - prepared.last > 4000) cancelPreparation();
      return;
    }
    if (!point || now < nextStart || loading || earth) return;
    nextStart = now + 20000;
    const controller = new AbortController();
    const job = prepared = { ...point, controller, last: now };
    const {x, z} = vehicles.current.vel;
    job.promise = createWorld({ ...coordinates(point.x, point.z), name: 'Yamhill County', log,
      preparation: { signal: controller.signal, heading: Math.atan2(x,z) } }).catch(e => {
      if (!controller.signal.aborted) log('Earth preparation failed', e);
      return null;
    });
  }
  function say(text, seconds = 0) {
    statusTimer = seconds;
    if (status) { status.textContent = text; status.hidden = !text; }
  }
  function overlays(away) {
    doc?.body.classList.toggle('earth-mode', away);
    for (const name of HIDE) {
      const o = scene.getObjectByName(name); if (!o) continue;
      if (away && !saved.has(o)) { saved.set(o, o.visible); o.visible = false; }
      else if (!away && saved.has(o)) o.visible = saved.get(o);
    }
    if (!away) saved.clear();
    minimap?.setEarthAway?.(away);
  }
  // keep the vehicle at the spawn spot while the ground streams in (physics paused: earth.blocked)
  function freeze(v) {
    v.pos.set(hold.x, Math.max(v.pos.y, earth.heightAt(hold.x, hold.z) + 2), hold.z);
    v.vel.set(0, 0, 0); v.ang?.set(0, 0, 0); v._lastLoaded = null;
    v.savePrev(); v.interpolate?.(0);
  }
  function enter(next, place) {
    if (space?.away) space.restoreWorld();
    respawnHold?.cancel();
    const old = earth;
    if (old) { scene.remove(old.group); old.dispose(); } else overlays(true);
    directions?.setArea(next);
    challenges?.setCourseWorld(next, (...args) => {
      if (!multiplayer?.roomCode) {
        const [area,car,start,close] = args;
        return racePicker(area,car,race => { directions?.clear(); start(race); },close);
      }
      say('Earth races are for single players only.', 4);
    });
    if (challenges) scene.getObjectByName('challenge-markers').visible = true;
    earth = next; scene.add(next.group);
    minimap?.setEarthFrame?.(next.frame);
    useEarthWorld(vehicles, next);
    respawnHold?.setWorld?.(next);
    world.group.visible = false;
    if (credits) { credits.textContent = next.credits || ''; credits.hidden = false; }
    if (label) { label.textContent = `${place.lat.toFixed(4)}, ${place.lon.toFixed(4)} · ${place.name}`; label.hidden = false; }
    fromEdge = !!place.motion;
    returning = null;
    const [x, z, yaw] = fromEdge ? place.local : next.spawnPoint();
    hold = { x, z, yaw, motion:place.motion, deadline:place.deadline, t: 0 };
    const v = vehicles.current; v.pos.y = -Infinity; freeze(v);
  }
  function place(v) {
    if (hold.motion?.v === v) {
      restore(hold.motion,earth,hold.x,hold.z); hold=null; say(''); return;
    }
    const p = earth.spawnPoint();
    hold = null;
    v.reset(p[0], p[1], p[2]); v.safe = []; v._lastLoaded = null;
    say('');
  }

  async function cross() {
    const v = vehicles.current, {lat,lon}=coordinates(v.pos.x,v.pos.z);
    await go(lat,lon,'Yamhill County',capture(v,world));
    if (!earth) retryAt = performance.now()+5000;
  }
  function checkReturn(v) {
    const [x,z]=valley(...earth.frame.toLatLon(v.pos.x,v.pos.z));
    const {cx,cz,r}=world.W.rim;
    if (Math.hypot(x-cx,z-cz)>r-20 || !world.mapContains(x,z,6)) return;
    returning={x,z,started:performance.now(),motion:capture(v,earth),focus:v.pos.clone().set(x,v.pos.y,z)};
    say('Loading Yamhill…');
  }
  async function go(lat, lon, name, motion) {
    lat = Number(lat); lon = Number(lon);
    if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 85) return false;
    name = name || `${lat.toFixed(3)}, ${lon.toFixed(3)}`;
    const job = motion && prepared && nearby(motion.v.pos) ? prepared : null;
    loading?.controller.abort();
    const controller = job?.controller ?? new AbortController();
    const token = ++loads, where = { lat, lon, name, motion, controller };
    loading = where; say(`Loading ${name}…`);
    let next;
    if (job) {
      prepared = null;
      where.deadline = performance.now() + 1200;
    } else cancelPreparation();
    try {
      next = await (job ? job.promise : createWorld({ lat, lon, name, log, signal: controller.signal }));
      if (!next) throw new Error('Ground unavailable');
    } catch (e) {
      if (token === loads) { loading = null; say(`Could not load ${name}: ${e?.message || e}`, 6); }
      return false;
    }
    if (token !== loads) { next.dispose(); return false; }        // another place was picked, or H was pressed
    loading = null;

    where.local = job ? next.frame.toLocal(lat,lon) : [0,0];
    const [x,z] = where.local;
    const missing = next.cellInfo?.(0,0)?.missing;
    if (missing && (missing.terrain === missing.of || missing.vector === missing.of)) {
      next.dispose(); say('Map data unavailable. Check your connection and try again.',6);
      if (!earth && !world.loadedAt(vehicles.current.pos.x,vehicles.current.pos.z)) respawnHold?.request?.(vehicles.current);
      return false;
    }
    if (motion && (vehicles.current !== motion.v || multiplayer?.roomCode || challenges.state !== 'idle' ||
        !next.loadedAt(x,z) || !missing)) {
      next.dispose(); say('Could not load ground beyond the map.',5); return false;
    }
    if (job) next.activate?.();
    enter(next, where);
    return true;
  }
  function leave() {
    cancelPreparation();
    loads++;
    const wasLoading = !!loading; loading?.controller.abort(); loading = null;
    if (!earth) { if (wasLoading) say(''); return false; }
    fromEdge=false; returning=null;
    const w = earth; earth = null; hold = null;
    directions?.setArea(null);
    challenges?.setCourseWorld(null);
    useEarthWorld(vehicles, null);
    respawnHold?.setWorld?.(world); respawnHold?.cancel();
    scene.remove(w.group); w.dispose();
    world.group.visible = !space?.away;
    overlays(false);
    if (credits) credits.hidden = true;
    if (label) label.hidden = true;
    say('');
    return true;
  }

  // a new aircraft (Garage type with its own vehicle) joins the earth world; a planet visit keeps its own world
  vehicles.onTypeChange?.(() => { if (earth && !space?.planet) useEarthWorld(vehicles, earth); });
  // the ship's re-entry from space lands in Yamhill (Stage 1), so does dying out there
  if (space?.ship) registerShip(space.ship);
  function registerShip(ship) {
    const handler = ship.onEvent;
    ship.onEvent = (type, info) => {
      if (earth && (type === 'reentry' || (ship.inSpace && (type === 'burned' || type === 'crushed' || type === 'crashed')))) leave();
      return handler?.(type, info);
    };
  }

  function update(dt, camera) {
    if (statusTimer > 0 && (statusTimer -= dt) <= 0) say('');
    if (!earth) return;
    const away = !!space?.away;
    world.group.visible = false;               // space/integration.js shows it whenever the ship is not away
    earth.group.visible = !away;
    if (away) return;
    // stream around the spawn spot while holding, then around the vehicle (the camera trails it, and may still be
    // wherever the last place left it)
    if (hold) {
      const v = vehicles.current;
      hold.t += dt;
      holdPos.set(hold.x, 0, hold.z); earth.update(holdPos);
      // placed once the ground under the spot and the cells around it are built (or AROUND_MAX after the spot's own)
      const loaded = earth.loadedAt(hold.x, hold.z);
      if (loaded) hold.around = (hold.around || 0) + dt;
      // A warm crossing can leave as soon as its neighbours arrive. Bound the extra
      // wait by wall time, including time spent finishing the centre download.
      const ready = loaded && ((hold.deadline && performance.now() >= hold.deadline) || hold.around > AROUND_MAX || (earth.readyAround ? earth.readyAround(hold.x, hold.z) : earth.pendingTiles() === 0));
      if (ready || (loaded && hold.t > HOLD_MAX)) place(v);
      else freeze(v);
      return;
    }
    if (fromEdge && !returning && !loading && !multiplayer?.roomCode && challenges.state==='idle') checkReturn(vehicles.current);
    if (returning) {
      const {x,z,motion,focus}=returning;
      world.updateLOD(focus,null,8);
      if (motion.v !== vehicles.current || multiplayer?.roomCode) { returning=null; say(''); }
      else if (world.loadedAt(x,z)) { leave(); restore(motion,world,x,z); }
      else if (performance.now()-returning.started > 20000) {
        returning=null; fromEdge=false;
        say('Yamhill could not load. You can still drive here.',5);
      }
      return;
    }
    earth.update(vehicles.current?.pos || camera.position);
  }

  return {
    prepare, cancelPreparation, get preparing() { return !!prepared; },
    cross, get retryAt() { return retryAt; }, go, leave, update, useEarthWorld, registerShip,
    get active() { return !!earth; },
    get world() { return earth; },
    get loading() { return loading; },
    get holding() { return !!hold; },
    get blocked() { return !!(hold || loading || returning); },
    // 'loading' wins: while another place is on its way the current one is about to go
    get mode() { return loading ? 'loading' : earth ? (hold ? 'placing' : 'earth') : 'yamhill'; },
    get credits() { return credits; },
  };
}
