// Owns the boundary between Yamhill coordinates, camera-relative space and a planet's tangent patch.
import * as THREE from 'three';
import { BODIES, AU, bodyPositions, worldToSpace, altitude } from './solarsystem.js';
import { createSpaceView } from './spacerender.js';
import { createPlanetWorld, usePlanetWorld } from './planetworld.js';
import { createSpaceUnlock } from '../spaceunlock.js';
import { applyVehicleType } from '../vehicletypes.js';

export function createSpaceIntegration({ renderer, scene, world, vehicles, home, respawnHold }) {
  const ship = vehicles.ship, view = createSpaceView({ renderer }), unlock = createSpaceUnlock();
  const date = new Date(), positions = bodyPositions(date);
  const bodies = BODIES.map(b => ({ ...b, pos: positions.get(b.id) }));
  const byId = new Map(bodies.map(b => [b.id, b])), planets = new Map();
  const targets = bodies.filter(b => b.parent === null || b.parent === 'sun' || b.id === 'moon');
  const up = new THREE.Vector3(0, 1, 0), forward = new THREE.Vector3(0, 0, 1);
  const radial = new THREE.Vector3(), camS = new THREE.Vector3(), offset = new THREE.Vector3(), projected = new THREE.Vector3();
  const bodyMotion = new THREE.Vector3(), clearColor = new THREE.Color();
  const tangent = new THREE.Quaternion(), skyQuat = new THREE.Quaternion(), inverse = new THREE.Quaternion();
  let planet = null, planetBody = null, stamp = date.getTime(), dying = 0, fade = 0, target = -1;
  let nav = null, marker = null, nearGround = null, farBeforeSurface = null;
  const surfaceRoot = new THREE.Group(); surfaceRoot.name = 'space-surface'; surfaceRoot.visible = false; scene.add(surfaceRoot);
  const surfaceUp = new THREE.Vector3(), surfaceQuat = new THREE.Quaternion();
  const awayObjects = ['race-markers', 'challenge-markers', 'pin-ribbon', 'pin-beacon'].map(n => scene.getObjectByName(n)).filter(Boolean);
  const savedVisibility = new Map();
  let overlaysHidden = false;
  if (typeof document !== 'undefined') {
    const style = document.createElement('style');
    style.textContent = 'body.space-away #minimap, body.space-away #fullmap, body.space-away #pin-hud, body.space-away .mm-route, body.space-away #ch-hud, body.space-away #ch-split { display:none !important; }';
    document.head.append(style);
  }
  function hideOverlays(away) {
    if (away === overlaysHidden) return;
    overlaysHidden = away;
    if (typeof document !== 'undefined') document.body.classList.toggle('space-away', away);
    for (const object of awayObjects) {
      if (away) { savedVisibility.set(object, object.visible); object.visible = false; }
      else object.visible = savedVisibility.get(object);
    }
    if (!away) savedVisibility.clear();
  }
  function planetFor(body) {
    let pw = planets.get(body.id);
    if (!pw) {
      pw = createPlanetWorld(body); pw.mesh.material.fog = false;
      planets.set(body.id, pw);
    }
    return pw;
  }
  function clearSurface() {
    if (nearGround?.mesh.parent === surfaceRoot) surfaceRoot.remove(nearGround.mesh);
    nearGround = null; surfaceRoot.visible = false;
  }
  function prepareSurface(camera) {
    if (planet) { clearSurface(); return planetBody.id; }
    let nearest = null, gap = 300000;
    if (ship.inSpace) for (const body of bodies) {
      const d = camS.distanceTo(body.pos) - body.radius;
      if (body.kind === 'solid' && d < gap) { nearest = body; gap = d; }
    }
    if (!nearest) { clearSurface(); return null; }
    const pw = planetFor(nearest);
    if (nearGround !== pw) { clearSurface(); nearGround = pw; surfaceRoot.add(pw.mesh); }
    // The tangent patch follows the ship's sub-point. Its parent transforms only small
    // local coordinates into the frozen game frame; S never enters a vertex buffer.
    surfaceUp.subVectors(ship.spacePos, nearest.pos);
    const height = surfaceUp.length() - nearest.radius; surfaceUp.normalize();
    surfaceQuat.setFromUnitVectors(up, surfaceUp);
    pw.follow(0, 0); surfaceRoot.quaternion.copy(surfaceQuat);
    surfaceRoot.position.copy(ship.renderPos).addScaledVector(surfaceUp, -height - pw.heightAt(0, 0));
    // Expand the distant visual footprint smoothly; the drivable patch remains true metres.
    const reach = Math.max(1, Math.max(0, height) / 750);
    surfaceRoot.scale.set(reach, 1, reach); surfaceRoot.visible = true;
    farBeforeSurface = camera.far;
    camera.far = Math.max(camera.far, Math.max(0, height) + 6000 * reach);
    camera.updateProjectionMatrix();
    return nearest.id;
  }
  ship.setBodies(() => bodies);

  // Blend the existing sky over space, so even the first stars fade in rather than popping in at 15 km.
  const veilMaterial = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false,
    uniforms: { tint: { value: new THREE.Color() }, alpha: { value: 0 } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform vec3 tint; uniform float alpha; void main() { gl_FragColor = vec4(tint, alpha);\n#include <colorspace_fragment>\n}',
    toneMapped: false });
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), veilMaterial);
  veil.frustumCulled = false; veil.renderOrder = 10000; view.scene.add(veil);
  const skyObjects = ['night-stars', 'sky-sun-halo', 'sky-sun', 'sky-moon'].map(n => scene.getObjectByName(n)).filter(Boolean);

  function refresh() {
    const now = Date.now();
    if (now - stamp < 1000) return;
    // The flight model measures near-surface velocity relative to the body. Carry that
    // frame with the ephemeris, otherwise a moon moves kilometres between landing steps.
    let carried = null, gap = 100000;
    if (ship.inSpace && !ship.landedOn && !planet) for (const body of bodies) {
      const distance = ship.spacePos.distanceTo(body.pos) - body.radius;
      if (body.kind === 'solid' && distance >= 0 && distance < gap) { carried = body; gap = distance; }
    }
    if (carried) bodyMotion.copy(carried.pos);
    date.setTime(now); bodyPositions(date, positions); stamp = now;
    if (carried) ship.spacePos.add(bodyMotion.subVectors(carried.pos, bodyMotion));
  }
  function leavePlanet() {
    if (!planet) return;
    usePlanetWorld(vehicles, null); scene.remove(planet.mesh); planet = planetBody = null;
    // Keep type selections made on the planet, with their ordinary Earth tuning.
    for (const v of [vehicles.car, vehicles.bike]) applyVehicleType(v, vehicles.getType(v.kind));
  }
  function restoreWorld() {
    leavePlanet(); clearSurface(); hideOverlays(false); dying = 0; ship.inSpace = false; ship.landedOn = null; world.group.visible = true;
    if (nav) nav.hidden = marker.hidden = true;
  }
  function respawn() {
    restoreWorld(); respawnHold.cancel();
    const p = home() || world.spawn;
    ship.reset(p[0], p[1], 0); ship.safe = []; ship._lastLoaded = null;
    respawnHold.request(ship);
  }
  ship.onEvent = (type, info) => {
    if (type === 'reentry') {
      const speed = Math.min(20000, ship.spaceVel.length() * 3.6), heading = ship.heading();
      restoreWorld();
      const p = home() || world.spawn;
      ship.placeInAir(p[0], 95000, p[1], heading, speed); ship.say('Welcome home', 3);
    } else if (type === 'burned' || type === 'crushed' || type === 'crashed') {
      dying = 3;
      ship.say(type === 'burned' ? 'Burned up' : type === 'crushed' ? `Crushed in ${info.name}'s atmosphere` : `Crashed into ${info.name || 'the ground'}`, 3);
    } else if (type === 'landed' && byId.get(info.body)?.kind === 'solid') {
      ship.say(`Landed on ${info.name} · V to drive`, 6);
    }
  };
  function canSwitch(kind, id) {
    const current = vehicles.current, selected = id || vehicles.getType(kind);
    if (dying) return false;
    if (planet || (ship.inSpace && ship.landedOn)) return kind === 'car' || kind === 'bike' || (kind === 'jet' && selected === 'ship');
    if (ship.inSpace) return false;
    if (kind === 'jet' && selected === 'ship' && current !== ship) return !!current.grounded;
    return true;
  }
  vehicles.setSwitchPlacement((next, previous) => {
    if (!planet && !(previous === ship && ship.landedOn && ship.inSpace)) return false;
    if (next === ship) {
      // The inactive ship retains its S pose and landing contact; don't reset it in Yamhill coordinates.
      leavePlanet(); ship.afterReset(); return true;
    }
    const first = !planet;
    if (first) {
      planetBody = byId.get(ship.landedOn);
      if (!planetBody || planetBody.kind !== 'solid') return false;
      radial.subVectors(ship.spacePos, planetBody.pos).normalize(); tangent.setFromUnitVectors(up, radial);
      clearSurface(); planet = planetFor(planetBody);
      // Establish garage tuning baselines before the planet adds its gravity override.
      for (const v of [vehicles.car, vehicles.bike]) applyVehicleType(v, vehicles.getType(v.kind));
      scene.add(planet.mesh);
    }
    usePlanetWorld(vehicles, planet);
    next.reset(first ? 0 : previous.pos.x, first ? 0 : previous.pos.z, first ? 0 : previous.heading());
    next.safe = []; next._lastLoaded = null;
    return true; // Garage removes the inactive ship mesh; no duplicate ship geometry is needed.
  });
  vehicles.onTypeChange(() => { if (planet) usePlanetWorld(vehicles, planet); });

  function update(dt) {
    unlock.update(vehicles.current, dt);
    if (ship.inSpace || planet) refresh();
    if (dying > 0) { dying -= dt; if (dying <= 0) respawn(); }
    world.group.visible = !(ship.inSpace || planet);
    hideOverlays(!!(ship.inSpace || planet));
    if (planet) planet.follow(vehicles.current.pos.x, vehicles.current.pos.z);
  }
  function updateCamera(camera, mode) {
    if (vehicles.current !== ship || !ship.inSpace) return false;
    // The ship's game-world position is frozen in space; only its camera offset reaches S.
    offset.set(0, mode === 2 ? 2 : 12, mode === 2 ? 8 : -42).applyQuaternion(ship.renderQuat);
    camera.position.copy(ship.renderPos).add(offset);
    camera.up.copy(up).applyQuaternion(ship.renderQuat);
    offset.copy(forward).applyQuaternion(ship.renderQuat).multiplyScalar(35).add(ship.renderPos);
    camera.lookAt(offset); camera.updateMatrixWorld();
    return true;
  }
  function prepare(camera) {
    if (farBeforeSurface !== null) { camera.far = farBeforeSurface; camera.updateProjectionMatrix(); farBeforeSurface = null; }
    hideOverlays(!!(ship.inSpace || planet));
    if (planet) {
      camS.copy(camera.position).applyQuaternion(tangent).addScaledVector(radial, planetBody.radius).add(planetBody.pos);
      skyQuat.copy(tangent).multiply(camera.quaternion); fade = 1;
    } else if (ship.inSpace) {
      camS.copy(camera.position).sub(ship.renderPos).add(ship.spacePos);
      skyQuat.copy(camera.quaternion); fade = 1;
    } else {
      worldToSpace(camera.position, camS); fade = view.skyFade(altitude(camS)); skyQuat.copy(camera.quaternion);
    }
    if (fade > 0) {
      refresh();
      veilMaterial.uniforms.tint.value.copy(scene.background);
      veilMaterial.uniforms.alpha.value = 1 - fade;
      scene.background.multiplyScalar(1 - fade);
      scene.fog?.color.multiplyScalar(1 - fade);
      for (const object of skyObjects) object.material.opacity *= 1 - fade;
      const hiddenBodyId = prepareSurface(camera);
      view.update(camS, skyQuat, camera.fov, camera.aspect, date, hiddenBodyId);
    }
    if (!fade) clearSurface();
    updateNavigation();
  }
  function render(camera) {
    if (!fade) { renderer.render(scene, camera); return; }
    const background = scene.background, auto = renderer.autoClear, alpha = renderer.getClearAlpha();
    renderer.getClearColor(clearColor);
    try {
      renderer.autoClear = false; renderer.setClearColor(0, 1); renderer.clear(); view.render(); renderer.clearDepth();
      scene.background = null; renderer.render(scene, camera);
    } finally { scene.background = background; renderer.autoClear = auto; renderer.setClearColor(clearColor, alpha);
      if (farBeforeSurface !== null) { camera.far = farBeforeSurface; camera.updateProjectionMatrix(); farBeforeSurface = null; }
    }
  }
  function cycleTarget() {
    if (vehicles.current !== ship || !ship.inSpace) return false;
    target = (target + 1) % targets.length;
    if (!nav) {
      nav = document.createElement('div'); nav.id = 'space-navigation';
      nav.style.cssText = 'position:fixed;top:16px;left:50%;transform:translateX(-50%);text-align:center;color:white;font:14px sans-serif;text-shadow:0 1px 3px #000;pointer-events:none;z-index:10;';
      marker = document.createElement('div'); marker.id = 'space-target'; marker.textContent = '◇';
      marker.style.cssText = 'position:fixed;color:white;font:24px sans-serif;transform:translate(-50%,-50%);pointer-events:none;';
      document.body.append(nav, marker);
    }
    return true;
  }
  function updateNavigation() {
    if (!nav) return;
    const active = vehicles.current === ship && ship.inSpace;
    nav.hidden = marker.hidden = !active;
    if (!active) return;
    const body = targets[target], metres = ship.spacePos.distanceTo(body.pos);
    const distance = metres >= AU * .1 ? `${(metres / AU).toFixed(2)} AU` : metres >= 1e9 ? `${(metres / 1e9).toFixed(2)} million km` : `${Math.round(metres / 1000).toLocaleString('en-US')} km`;
    const label = `${body.name} · ${distance}`;
    if (nav.textContent !== label) nav.textContent = label;
    // Project a normalized camera-relative direction, never astronomical values through float matrices.
    projected.subVectors(body.pos, camS).normalize().applyQuaternion(inverse.copy(view.camera.quaternion).invert());
    marker.hidden = projected.z >= 0;
    if (marker.hidden) return;
    projected.applyMatrix4(view.camera.projectionMatrix);
    marker.hidden = Math.abs(projected.x) > 1 || Math.abs(projected.y) > 1;
    marker.style.left = `${(projected.x + 1) * 50}%`; marker.style.top = `${(1 - projected.y) * 50}%`;
  }
  function goTo(bodyId, altitudeM = 2000) {
    const body = byId.get(bodyId);
    if (!body || !Number.isFinite(altitudeM) || altitudeM < 0) throw new Error('Invalid space destination');
    if (vehicles.current !== ship) throw new Error('Select the ship on the ground first');
    leavePlanet(); respawnHold.cancel(); refresh(); dying = 0;
    ship.reset(ship.pos.x, ship.pos.z, 0);
    ship.inSpace = true; ship.mode = 'space'; ship.grounded = false; ship.contacts = 0;
    ship.spacePos.copy(body.pos).addScaledVector(up, body.radius + altitudeM);
    ship.spaceVel.set(0, 0, 0); ship.quat.setFromUnitVectors(forward, offset.copy(up).negate()); ship.afterReset();
    world.group.visible = false;
  }
  return { ship, view, unlock, goTo, canSwitch, update, updateCamera, prepare, render, cycleTarget, restoreWorld,
    get away() { return !!(ship.inSpace || planet); }, get planet() { return planet; } };
}
