// Owns the boundary between Yamhill coordinates, camera-relative space and a planet's tangent patch.
import * as THREE from 'three';
import { BODIES, AU, C_LIGHT, bodyPositions, worldToSpace, altitude } from './solarsystem.js';
import { createSpaceView } from './spacerender.js';
import { createPlanetWorld, usePlanetWorld } from './planetworld.js';
import { createSpaceUnlock } from '../spaceunlock.js';
import { applyVehicleType } from '../vehicletypes.js';
import { formatETA } from './autopilot.js';

export function createSpaceIntegration({ renderer, scene, world, vehicles, home, respawnHold }) {
  const ship = vehicles.ship, view = createSpaceView({ renderer }), unlock = createSpaceUnlock();
  const date = new Date(), positions = bodyPositions(date);
  const bodies = BODIES.map(b => ({ ...b, pos: positions.get(b.id), velocity: new THREE.Vector3(), previousPos: new THREE.Vector3() }));
  const byId = new Map(bodies.map(b => [b.id, b])), planets = new Map();
  const targets = bodies.filter(b => b.parent === null || b.parent === 'sun' || b.id === 'moon');
  const up = new THREE.Vector3(0, 1, 0), forward = new THREE.Vector3(0, 0, 1);
  const radial = new THREE.Vector3(), camS = new THREE.Vector3(), offset = new THREE.Vector3(), projected = new THREE.Vector3();
  const relativeVelocity = new THREE.Vector3(), clearColor = new THREE.Color();
  const tangent = new THREE.Quaternion(), skyQuat = new THREE.Quaternion(), inverse = new THREE.Quaternion();
  let starting = false;
  let planet = null, planetBody = null, stamp = date.getTime(), dying = 0, fade = 0, target = null;
  let nav = null, marker = null, nearGround = null, farBeforeSurface = null;
  const surfaceRoot = new THREE.Group(); surfaceRoot.name = 'space-surface'; surfaceRoot.visible = false; scene.add(surfaceRoot);
  const surfaceUp = new THREE.Vector3(), surfaceQuat = new THREE.Quaternion();
  const awayObjects = ['race-markers', 'challenge-markers', 'pin-ribbon', 'pin-beacon'].map(n => scene.getObjectByName(n)).filter(Boolean);
  const savedVisibility = new Map();
  let overlaysHidden = false, chaseMode = -1;
  const chaseOffset = new THREE.Vector3(), chaseLook = new THREE.Vector3(), chaseUp = new THREE.Vector3();
  const idealLook = new THREE.Vector3(), idealUp = new THREE.Vector3(), guideStart = new THREE.Vector3(), guideDirection = new THREE.Vector3();
  const guideMaterial = new THREE.LineBasicMaterial({ color: '#83edff', toneMapped: false, fog: false, depthWrite: false, depthTest: false });
  function makeGuide(parent, name) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(new Float32Array(6), 3).setUsage(THREE.DynamicDrawUsage));
    const line = new THREE.Line(geometry, guideMaterial);
    line.name = name; line.frustumCulled = false; line.visible = false; parent.add(line); return line;
  }
  const spaceGuide = makeGuide(view.scene, 'space-guide'), climbGuide = makeGuide(scene, 'space-climb-guide');
  // Draw the guide as a navigation overlay after foreground terrain, which lives
  // in a separate depth buffer and would otherwise cover the approach direction.
  spaceGuide.layers.set(1);
  if (typeof document !== 'undefined') {
    const style = document.createElement('style');
    style.textContent = 'body.space-away:not(.space-map-ready) #fullmap, body.space-away #pin-hud, body.space-away .mm-route, body.space-away #ch-hud, body.space-away #ch-split { display:none !important; }';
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
      pw = createPlanetWorld(body); pw.mesh.material.dispose();
      // Match the sphere's linear colour and solar lighting, fading the outer
      // kilometre into the curved surface instead of drawing a square edge.
      const sunDirection = new THREE.Vector3();
      pw.mesh.material = new THREE.MeshBasicMaterial({ color: body.color, transparent: true, toneMapped: false, fog: false });
      pw.mesh.material.userData.sunDirection = sunDirection;
      pw.mesh.material.onBeforeCompile = shader => {
        shader.uniforms.surfaceSun = { value: sunDirection };
        shader.vertexShader = 'varying vec3 surfacePoint, surfaceNormal;\n' + shader.vertexShader;
        shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>',
          '#include <begin_vertex>\nsurfacePoint = position; surfaceNormal = normal;');
        shader.fragmentShader = 'uniform vec3 surfaceSun; varying vec3 surfacePoint, surfaceNormal;\n' + shader.fragmentShader;
        shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>',
          '#include <color_fragment>\ndiffuseColor.rgb *= .025 + .975 * max(0.0, dot(normalize(surfaceNormal), surfaceSun));\ndiffuseColor.a *= 1.0 - smoothstep(2000.0, 3000.0, length(surfacePoint.xz));');
      };
      planets.set(body.id, pw);
    }
    return pw;
  }
  function clearSurface() {
    if (nearGround?.mesh.parent === surfaceRoot) surfaceRoot.remove(nearGround.mesh);
    nearGround = null; surfaceRoot.visible = false;
  }
  function prepareSurface(camera) {
    if (planet) {
      clearSurface(); planet.mesh.material.opacity = 1;
      inverse.copy(tangent).invert();
      planet.mesh.material.userData.sunDirection.subVectors(byId.get('sun').pos, planetBody.pos).normalize().applyQuaternion(inverse);
      return null;
    }
    let nearest = null, gap = 3000;
    if (ship.inSpace) for (const body of bodies) {
      const d = ship.spacePos.distanceTo(body.pos) - body.radius;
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
    inverse.copy(surfaceQuat).invert();
    pw.mesh.material.userData.sunDirection.subVectors(byId.get('sun').pos, nearest.pos).normalize().applyQuaternion(inverse);
    surfaceRoot.position.copy(ship.renderPos).addScaledVector(surfaceUp, -height - pw.heightAt(0, 0));
    // True metre-scale terrain only fades in during the final approach. Keep the
    // curved body behind it: the foreground pass has its own depth buffer.
    const alpha = THREE.MathUtils.smoothstep(3000 - height, 0, 2000);
    pw.mesh.material.transparent = true; pw.mesh.material.opacity = alpha;
    surfaceRoot.scale.setScalar(1); surfaceRoot.visible = alpha > 0;
    farBeforeSurface = camera.far;
    camera.far = Math.max(camera.far, Math.max(0, height) + 6000);
    camera.updateProjectionMatrix();
    return null;
  }
  ship.setBodies(dt => { if (dt > 0) refresh(dt); return bodies; });

  // Blend the existing sky over space, so even the first stars fade in rather than popping in at 15 km.
  const veilMaterial = new THREE.ShaderMaterial({ transparent: true, depthTest: false, depthWrite: false,
    uniforms: { tint: { value: new THREE.Color() }, alpha: { value: 0 } },
    vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: 'uniform vec3 tint; uniform float alpha; void main() { gl_FragColor = vec4(tint, alpha);\n#include <colorspace_fragment>\n}',
    toneMapped: false });
  const veil = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), veilMaterial);
  veil.frustumCulled = false; veil.renderOrder = 10000; view.scene.add(veil);
  const skyObjects = ['night-stars', 'sky-sun-halo', 'sky-sun', 'sky-moon'].map(n => scene.getObjectByName(n)).filter(Boolean);

  function refresh(dt = 0) {
    // Active space flight advances at 120 Hz, including several physics steps per
    // drawn frame. Render calls must not advance bodies again or jump on unpause.
    if (!dt && ship.inSpace && !planet) return;
    const now = dt > 0 ? stamp + dt * 1000 : Date.now();
    const elapsed = (now - stamp) / 1000;
    if (!(elapsed > 0)) return;
    for (const body of bodies) body.previousPos.copy(body.pos);
    bodyPositions(now, positions); date.setTime(now); stamp = now;
    for (const body of bodies) body.velocity.subVectors(body.pos, body.previousPos).divideScalar(elapsed);
  }
  function leavePlanet() {
    if (!planet) return;
    usePlanetWorld(vehicles, null); scene.remove(planet.mesh); planet = planetBody = null;
    // Keep type selections made on the planet, with their ordinary Earth tuning.
    for (const v of [vehicles.car, vehicles.bike]) applyVehicleType(v, vehicles.getType(v.kind));
  }
  function restoreWorld() {
    ship.autopilot.cancel();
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
    if (starting) return kind === 'jet' && selected === 'ship';
    if (dying) return false;
    if (planet || (ship.inSpace && ship.landedOn)) return kind === 'car' || kind === 'bike' || (kind === 'jet' && selected === 'ship');
    if (ship.inSpace) return false;
    if (kind === 'jet' && selected === 'ship' && current !== ship) return !!current.grounded;
    return true;
  }
  vehicles.setSwitchPlacement((next, previous) => {
    if (starting) return true;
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
    if (ship.inSpace || planet || target) refresh();
    if (dying > 0) { dying -= dt; if (dying <= 0) respawn(); }
    world.group.visible = !(ship.inSpace || planet);
    hideOverlays(!!(ship.inSpace || planet));
    if (planet) planet.follow(vehicles.current.pos.x, vehicles.current.pos.z);
  }
  function updateCamera(camera, mode, dt = 1 / 60) {
    if (vehicles.current !== ship || !ship.inSpace) { chaseMode = -1; return false; }
    // Ease small offsets, not astronomical translations: even at 100c the ship
    // stays in frame while turns, rolls and changes in speed have a little lag.
    const speedPull = Math.min(24, Math.log1p(ship.spaceVel.length() / C_LIGHT) * 5);
    offset.set(0, mode === 2 ? 2 : mode === 1 ? 20 : 12, mode === 2 ? 8 : -(mode === 1 ? 80 : 42) - speedPull).applyQuaternion(ship.renderQuat);
    idealLook.copy(forward).applyQuaternion(ship.renderQuat).multiplyScalar(35);
    idealUp.copy(up).applyQuaternion(ship.renderQuat);
    if (mode === 2 || chaseMode !== mode) {
      chaseOffset.copy(offset); chaseLook.copy(idealLook); chaseUp.copy(idealUp);
    } else {
      const ease = 1 - Math.exp(-Math.max(0, dt) / .22);
      chaseOffset.lerp(offset, ease); chaseLook.lerp(idealLook, ease); chaseUp.lerp(idealUp, ease);
      if (chaseUp.lengthSq() < 1e-8) chaseUp.copy(idealUp);
      chaseUp.normalize();
    }
    chaseMode = mode;
    camera.position.copy(ship.renderPos).add(chaseOffset);
    camera.up.copy(chaseUp);
    offset.copy(ship.renderPos).add(chaseLook); camera.lookAt(offset); camera.updateMatrixWorld();
    return true;
  }
  const viewOptions = { velocity: null };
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
      viewOptions.velocity = ship.inSpace ? ship.spaceVel : null;
      view.update(camS, skyQuat, camera.fov, camera.aspect, date, hiddenBodyId, viewOptions);
    }
    if (!fade) clearSurface();
    updateNavigation(camera);
  }
  function render(camera) {
    if (!fade) { renderer.render(scene, camera); return; }
    const background = scene.background, auto = renderer.autoClear, alpha = renderer.getClearAlpha();
    renderer.getClearColor(clearColor);
    try {
      renderer.autoClear = false; renderer.setClearColor(0, 1); renderer.clear(); view.render(); renderer.clearDepth();
      scene.background = null; renderer.render(scene, camera);
      if (spaceGuide.visible) {
        const mask = view.camera.layers.mask;
        try { view.camera.layers.set(1); renderer.render(view.scene, view.camera); }
        finally { view.camera.layers.mask = mask; }
      }
    } finally { scene.background = background; renderer.autoClear = auto; renderer.setClearColor(clearColor, alpha);
      if (farBeforeSurface !== null) { camera.far = farBeforeSurface; camera.updateProjectionMatrix(); farBeforeSurface = null; }
    }
  }
  function setTarget(id) {
    if (!unlock.unlocked || (id !== null && !byId.has(id))) return false;
    target = id; ship.autopilot.setTarget(id);
    if (id !== null && !nav && typeof document !== 'undefined') {
      nav = document.createElement('div'); nav.id = 'space-navigation';
      nav.style.cssText = 'position:fixed;top:16px;left:50%;transform:translateX(-50%);text-align:center;color:white;font:14px sans-serif;text-shadow:0 1px 3px #000;pointer-events:none;z-index:10;';
      marker = document.createElement('div'); marker.id = 'space-target'; marker.textContent = '◇';
      marker.style.cssText = 'position:fixed;color:white;font:24px sans-serif;transform:translate(-50%,-50%);pointer-events:none;';
      document.body.append(nav, marker);
    }
    if (id === null) {
      spaceGuide.visible = climbGuide.visible = false;
      if (nav) nav.hidden = marker.hidden = true;
    }
    return true;
  }
  function cycleTarget() {
    if (vehicles.current !== ship || !unlock.unlocked) return false;
    const next = targets.findIndex(b => b.id === target) + 1;
    return setTarget(next < targets.length ? targets[next].id : null);
  }
  function updateNavigation(camera) {
    const active = unlock.unlocked && target !== null;
    spaceGuide.visible = active && (ship.inSpace || !!planet);
    climbGuide.visible = active && !spaceGuide.visible;
    if (nav) nav.hidden = !active;
    if (!active) return;
    const body = byId.get(target);
    if (ship.inSpace || planet) guideStart.copy(ship.spacePos);
    else worldToSpace(vehicles.current.renderPos, guideStart);
    const metres = guideStart.distanceTo(body.pos);
    const surfaceMetres = Math.max(0, metres - body.radius);
    const nearSurface = surfaceMetres <= 1000.01;
    spaceGuide.visible = active && !nearSurface && (ship.inSpace || !!planet);
    climbGuide.visible = active && !nearSurface && !spaceGuide.visible;
    if (marker) marker.hidden = !active || nearSurface;
    if (spaceGuide.visible) {
      guideDirection.subVectors(body.pos, guideStart).normalize();
      // Only a short camera-relative segment goes to Float32. Never upload S.
      guideStart.sub(camS).addScaledVector(offset.copy(forward).applyQuaternion(ship.renderQuat), 16);
      const positions = spaceGuide.geometry.attributes.position;
      positions.setXYZ(0, guideStart.x, guideStart.y, guideStart.z);
      guideStart.addScaledVector(guideDirection, Math.min(metres, 1e5));
      positions.setXYZ(1, guideStart.x, guideStart.y, guideStart.z); positions.needsUpdate = true;
    } else {
      climbGuide.position.copy(vehicles.current.renderPos);
      const positions = climbGuide.geometry.attributes.position;
      positions.setXYZ(0, 0, 3, 0); positions.setXYZ(1, 0, Math.min(1500, camera.far * .85), 0); positions.needsUpdate = true;
    }
    if (!nav) return;
    const distance = surfaceMetres >= AU * .1 ? `${(surfaceMetres / AU).toFixed(2)} AU` : surfaceMetres >= 1e9 ? `${(surfaceMetres / 1e9).toFixed(2)} million km` : `${Math.round(surfaceMetres / 1000).toLocaleString('en-US')} km`;
    guideDirection.subVectors(body.pos, ship.spacePos).normalize();
    const closing = ship.inSpace ? ship.velocityRelativeTo(body, relativeVelocity).dot(guideDirection) : 0;
    const eta = formatETA(surfaceMetres, closing);
    const label = `${body.name} · ${distance} · ETA ${eta}${ship.autopilot.active ? ' · AUTOPILOT' : ''}`;
    if (nav.textContent !== label) nav.textContent = label;
    // On Earth project the real sky direction through the main camera, even
    // below the altitude at which the separate space pass starts rendering.
    const projectionCamera = fade ? view.camera : camera;
    projected.subVectors(body.pos, camS).normalize().applyQuaternion(inverse.copy(projectionCamera.quaternion).invert());
    const behind = projected.z >= 0;
    // Project direction without flipping arrows for targets behind the camera.
    const depth = Math.max(1e-6, Math.abs(projected.z));
    let x = projected.x * projectionCamera.projectionMatrix.elements[0] / depth;
    let y = -projected.y * projectionCamera.projectionMatrix.elements[5] / depth;
    const edge = behind || Math.abs(x) > .9 || Math.abs(y) > .86;
    if (edge) {
      if (Math.abs(x) + Math.abs(y) < 1e-6) y = .86;
      const scale = Math.min(.9 / Math.max(1e-9, Math.abs(x)), .86 / Math.max(1e-9, Math.abs(y)));
      x *= scale; y *= scale;
    }
    marker.textContent = edge ? '➤' : '◇';
    const angle = Math.atan2(y / projectionCamera.aspect, x);
    marker.style.transform = `translate(-50%,-50%) rotate(${edge ? angle : 0}rad)`;
    marker.style.left = `${(x + 1) * 50}%`; marker.style.top = `${(y + 1) * 50}%`;
  }
  function goTo(bodyId, altitudeM = 2000) {
    const body = byId.get(bodyId);
    if (!body || !Number.isFinite(altitudeM) || altitudeM < 0) throw new Error('Invalid space destination');
    if (vehicles.current !== ship) throw new Error('Select the ship on the ground first');
    leavePlanet(); respawnHold.cancel(); refresh(); dying = 0; chaseMode = -1;
    ship.reset(ship.pos.x, ship.pos.z, 0);
    ship.inSpace = true; ship.mode = 'space'; ship.grounded = false; ship.contacts = 0;
    ship.spacePos.copy(body.pos).addScaledVector(up, body.radius + altitudeM);
    ship.spaceVel.set(0, 0, 0); ship.quat.setFromUnitVectors(forward, offset.copy(up).negate()); ship.afterReset();
    world.group.visible = false;
  }
  function startAt(bodyId) {
    const body = byId.get(bodyId);
    if (!unlock.unlocked || !body || ship.inSpace || planet) return false;
    // Session start may precede loaded ground; ordinary in-flight switching stays refused.
    starting = true;
    try { if (!vehicles.choose('jet', 'ship')) return false; }
    finally { starting = false; }
    const height = bodyId === 'earth' ? 1000000 : body.radius * (body.kind === 'star' ? 10 : 3);
    goTo(bodyId, height); setTarget(bodyId);
    ship.autopilot.offset.subVectors(ship.spacePos, body.pos);
    ship.autopilot.holding = true;
    return true;
  }
  return { ship, view, unlock, goTo, startAt, canSwitch, update, updateCamera, prepare, render, cycleTarget, setTarget, restoreWorld,
    toggleAutopilot: () => vehicles.current === ship && ship.autopilot.toggle(ship),
    get targetId() { return target; },
    get away() { return !!(ship.inSpace || planet); }, get planet() { return planet; } };
}
