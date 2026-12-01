import * as THREE from 'three';
import { Vehicle } from './vehicle.js';
import { collideBuilding } from './roofs.js';
import { buildSpaceshipModel, SHIP_SKIDS, SHIP_SKID_H } from './models/spaceship.js';
import { R_EARTH, C_LIGHT, SPACE_ALT, G_GAME, G_EARTH, worldToSpace, altitude } from './space/solarsystem.js';

const MAX_AIR = 25000 / 3.6, MAX_SPACE = 100 * C_LIGHT;
const EMPTY = Object.freeze([]), IDLE = Object.freeze({ thr: 0, pitch: 0, roll: 0, yaw: 0 });
const noBodies = () => EMPTY;
const BODY = [[0, 0, 13], [0, -.7, -11], [-9, 0, -8.5], [9, 0, -8.5], [0, -.9, 0]];
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const fw = new THREE.Vector3(), up = new THREE.Vector3(), point = new THREE.Vector3(), delta = new THREE.Vector3();
const axis = new THREE.Vector3(), rotation = new THREE.Quaternion(), euler = new THREE.Euler(0, 0, 0, 'YXZ');
const pitchPose = new THREE.Quaternion();

// Segment entry, using the perpendicular distance instead of subtracting two huge
// squared distances: small moons must still be hit on a 100c step. Starts inside count.
function entry(a, b, center, radius) {
  const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z;
  const x = center.x - a.x, y = center.y - a.y, z = center.z - a.z;
  if (Math.hypot(x, y, z) <= radius) return 0;
  const length = Math.hypot(dx, dy, dz);
  if (!length) return Infinity;
  const ux = dx / length, uy = dy / length, uz = dz / length;
  const along = x * ux + y * uy + z * uz;
  if (along < 0 || along > length + radius) return Infinity;
  const perpendicular = Math.hypot(x - along * ux, y - along * uy, z - along * uz);
  if (perpendicular > radius) return Infinity;
  const t = (along - Math.sqrt(Math.max(0, (radius - perpendicular) * (radius + perpendicular)))) / length;
  return t >= 0 && t <= 1 ? t : Infinity;
}

export class Ship extends Vehicle {
  constructor(world) {
    super(world, 'jet');
    this.type = 'ship'; this.name = 'Spaceship';
    this.t = { gravity: G_GAME }; // Garage / planet-world tuning interface; flight uses the constants above.
    this.help = 'W/S thrust · arrows pitch/roll · A/D yaw · Space air brake';
    this.mesh = buildSpaceshipModel();
    this.cam = { dist: 32, high: 10, distPerSpeed: .002, nose: [0, 2, 7] };
    this.half = { x: 9, front: 13, back: -12 };
    this.wheels = SHIP_SKIDS.map(([x, z], i) => ({ x, z, front: i < 2, contact: false, surf: 0, comp: 0, spin: 0, contactPoint: new THREE.Vector3() }));
    this.spacePos = new THREE.Vector3(); this.spaceVel = new THREE.Vector3();
    this._oldSpace = new THREE.Vector3();
    this._surfaceNormal = new THREE.Vector3(); this._bodyOffset = new THREE.Vector3();
    this._bodies = noBodies; this.onEvent = null;
    this.inSpace = false; this.landedOn = null; this.mode = 'ground';
    this.yaw = this.pitch = this.roll = this.throttle = this.agl = this.crashT = this.sinkT = 0;
    this.gear = 1; this.burning = false; this.respawn = null; this._sinkBody = null;
    this._skidGround = SHIP_SKIDS.map(() => new THREE.Vector3());
    this._wallProbe = { pos: new THREE.Vector3(), vel: this.vel, world: this.world, hit: 0 };
    // Broad-phase radius only gathers trees; contacts use the actual nose, tail, wings and belly.
    this._treeCheck = (x, z, radius, height = 14, broad) => {
      const floor = this.world.terrainAt?.(x, z) ?? this.world.heightAt(x, z);
      for (const [bx, by, bz] of BODY) {
        point.set(bx, by, bz).applyQuaternion(this.quat).add(this.pos);
        const y = point.y - floor;
        if (y < -1 || y > height + .5) continue;
        const crown = y > height * .35 ? height * (broad ? .3 : .15) : 0;
        const reach = Math.max(radius, crown) + .5;
        const dx = point.x - x, dz = point.z - z, d = Math.hypot(dx, dz);
        if (d >= reach) continue;
        if (this._contactSpeed > 15) { this._treeHit = true; return; }
        const nx = d > 1e-6 ? dx / d : 1, nz = d > 1e-6 ? dz / d : 0;
        this.pos.x += nx * (reach - d); this.pos.z += nz * (reach - d);
        const inward = this.vel.x * nx + this.vel.z * nz;
        if (inward < 0) { this.vel.x -= nx * inward; this.vel.z -= nz * inward; }
      }
    };
  }

  setBodies(fn) { this._bodies = fn || noBodies; }
  emit(type, body = null, reason = '') { this.onEvent?.(type, { body: body?.id ?? null, name: body?.name ?? null, reason }); }
  reset(x, z, yaw = 0, y) {
    this.inSpace = false; this.landedOn = null; this._sinkBody = null; this.mode = 'ground';
    this.yaw = yaw; this.pitch = this.roll = this.throttle = this.agl = this.crashT = this.sinkT = 0;
    this.burning = false; this.gear = 1; this.mesh.userData.wreck(false);
    this.pos.set(x, y ?? this.world.terrainAt?.(x, z) ?? 0, z);
    this.pos.y = this.world.heightAt(x, z, y) + SHIP_SKID_H;
    this.quat.setFromEuler(euler.set(0, yaw, 0)); this.vel.set(0, 0, 0); this.ang.set(0, 0, 0);
    this.spaceVel.set(0, 0, 0); worldToSpace(this.pos, this.spacePos);
    this.grounded = true; this.contacts = 4; this.airTime = 0; this.msg = ''; this.msgT = 0;
    this.latAcc = this.lonAcc = 0; this.updateWheels(); this.afterReset();
  }
  resetToSafe() {
    const r = this.respawn?.();
    if (r) { this.placeInAir(...r); return; }
    const s = this.safe.length > 40 ? this.safe[this.safe.length - 40] : this.safe[0];
    if (s) this.reset(...s); else this.reset(...(this.world.spawn || [0, 0]), 0);
  }
  placeInAir(x, y, z, yaw = 0, kmh = 150) {
    this.reset(x, z, yaw); this.pos.y = Math.max(y, this.pos.y + 5);
    this.mode = 'air'; this.grounded = false; this.contacts = 0;
    this.vel.set(Math.sin(yaw), 0, Math.cos(yaw)).multiplyScalar(Math.min(MAX_AIR, kmh / 3.6));
    this.updateWheels(); this.afterReset();
  }
  respawnInAir(...args) { this.placeInAir(...args); }
  flipUpright() {
    if (this.burning || this.mode === 'sinking' || this.landedOn) return;
    this.yaw = this.heading(); this.pitch = this.roll = 0;
    this.quat.setFromEuler(euler.set(0, this.yaw, 0)); this.ang.set(0, 0, 0);
  }
  alignToSkids() {
    const c = Math.cos(this.yaw), s = Math.sin(this.yaw), pts = this._skidGround;
    for (let i = 0; i < SHIP_SKIDS.length; i++) {
      const [x, z] = SHIP_SKIDS[i], p = pts[i];
      p.set(this.pos.x + x * c + z * s, 0, this.pos.z - x * s + z * c);
      p.y = this.world.heightAt(p.x, p.z, this.pos.y);
    }
    fw.copy(pts[0]).add(pts[1]).sub(pts[2]).sub(pts[3]);
    delta.copy(pts[1]).add(pts[3]).sub(pts[0]).sub(pts[2]);
    up.crossVectors(fw, delta).normalize();
    if (up.y < .3) return;
    this.quat.setFromUnitVectors(axis.set(0, 1, 0), up);
    this.quat.multiply(rotation.setFromAxisAngle(axis, this.yaw));
    euler.setFromQuaternion(this.quat, 'YXZ'); this.pitch = euler.x; this.roll = euler.z;
    // Seat the lowest skid without suppressing an upward take-off velocity.
    let clearance = Infinity;
    for (const [x, z] of SHIP_SKIDS) {
      point.set(x, -SHIP_SKID_H, z).applyQuaternion(this.quat).add(this.pos);
      clearance = Math.min(clearance, point.y - this.world.heightAt(point.x, point.z, point.y + 1));
    }
    if (clearance < 0) this.pos.y -= clearance;
  }
  steerPose(dt, J) {
    // Positive pitch is Down/nose up, matching the jet input contract.
    let pitchStep = (J.pitch || 0) * dt * .65;
    if (!this.inSpace && pitchStep) {
      // Test the actual pitch-only pose: asin(nose.y) folds back after vertical,
      // and a banked launch can pitch over without ever reaching that angle.
      // Keep yaw/roll independent so this guard does not prevent deliberate rolls.
      rotation.setFromAxisAngle(axis.set(1, 0, 0), -pitchStep);
      pitchPose.copy(this.quat).multiply(rotation).normalize();
      fw.set(0, 0, 1).applyQuaternion(pitchPose);
      up.set(0, 1, 0).applyQuaternion(pitchPose);
      if (fw.y > 0 && up.y < 0) pitchStep = 0;
    }
    euler.set(-pitchStep, -(J.yaw || 0) * dt * .65, (J.roll || 0) * dt * 1.1, 'YXZ');
    rotation.setFromEuler(euler); this.quat.multiply(rotation).normalize();
    this.ang.set(-pitchStep / dt, -(J.yaw || 0) * .65, (J.roll || 0) * 1.1);
    euler.setFromQuaternion(this.quat, 'YXZ'); this.pitch = euler.x; this.yaw = euler.y; this.roll = euler.z;
  }
  step(dt, input = {}) {
    if (!(dt > 0)) return;
    const J = input.jet || IDLE;
    this.hit = 0; this.landing = Math.max(0, this.landing - dt); this._prevVel.copy(this.vel);
    if (this.burning) { if (!this.inSpace && this.crashT < 4.5) this.stepWreck(dt); return; }
    if (this.mode === 'reentry') return; // integration owns the return teleport
    this.throttle = J.hold ? 0 : clamp(J.thr || 0, 0, 1);
    if (this.inSpace) this.stepSpace(dt, J);
    else { this.stepAtmosphere(dt, J, !!(input.handbrake || J.brake)); this.trackAccel(dt); }
  }

  stepAtmosphere(dt, J, brake) {
    if (this.grounded) {
      this.alignToSkids();
      this.vel.set(0, 0, 0); this.updateWheels();
      if (J.thr > 0 && !J.hold) {
        this.mode = 'air'; this.grounded = false; this.contacts = 0; this.vel.y = 3; this.emit('takeoff');
      } else { this.rememberSafe(); return; }
    }
    this.steerPose(dt, J); this.airTime += dt;
    if (this.agl < 3 && this.vel.length() < 15) this.alignToSkids();
    fw.set(0, 0, 1).applyQuaternion(this.quat); up.set(0, 1, 0).applyQuaternion(this.quat);
    const ground = Math.max(this.world.heightAt(this.pos.x, this.pos.z, this.pos.y), this.world.waterLevelAt(this.pos.x, this.pos.z));
    this.agl = this.pos.y - ground - SHIP_SKID_H;
    let speed = Math.max(0, this.vel.dot(fw));
    const thr = J.hold ? 0 : (J.thr || 0);
    if (thr > 0 && this.agl > 8) speed += (200 + speed * .5) * thr * dt;
    else if (thr < 0) speed = Math.max(0, speed - (200 + speed) * -thr * dt);
    speed *= Math.exp(-(brake ? 3 : .015) * dt); speed = Math.min(MAX_AIR, speed);
    // VTOL at low speed; cruise lift balances game gravity while upright.
    // Hover controls vertical speed only while upright. Nose-up thrust must be able
    // to accelerate through the hover band instead of being pulled back to 18 m/s.
    const hover = clamp(1 - speed / 100, 0, 1) * clamp(up.y, 0, 1);
    const climb = thr > 0 ? 18 : thr < 0 ? -Math.min(6, 1.5 + Math.max(0, this.agl) * .2) : 0;
    const vertical = this.vel.y + (climb - this.vel.y) * Math.min(1, dt * 3);
    this.vel.lerp(point.copy(fw).multiplyScalar(speed), Math.min(1, dt * 4)).setLength(speed);
    this.vel.y += (vertical - this.vel.y) * hover;
    this.vel.y -= G_GAME * dt;
    this.vel.y += G_GAME * Math.max(0, up.y) * dt;
    this.vel.clampLength(0, MAX_AIR);
    // Bound near-ground travel to 2 m samples for terrain, buildings and trees.
    const n = this.agl < 100 ? Math.max(1, Math.ceil(this.vel.length() * dt / 2)) : 1;
    for (let i = 0; i < n; i++) {
      this.pos.addScaledVector(this.vel, dt / n);
      if (this.checkWorld()) return;
    }
    worldToSpace(this.pos, point);
    if (altitude(point) >= SPACE_ALT) {
      this.spacePos.copy(point); this.spaceVel.copy(this.vel); this.inSpace = true; this.mode = 'space';
      this.emit('space-enter');
    }
    this.updateWheels();
  }
  checkWorld() {
    const W = this.world;
    let clearance = Infinity, wet = false, settle = false;
    up.set(0, 1, 0).applyQuaternion(this.quat);
    for (const [x, z] of SHIP_SKIDS) {
      point.set(x, -SHIP_SKID_H, z).applyQuaternion(this.quat).add(this.pos);
      const ground = W.heightAt(point.x, point.z, point.y + 1), water = W.waterLevelAt(point.x, point.z);
      clearance = Math.min(clearance, point.y - Math.max(ground, water)); wet ||= water > ground + .3;
    }
    this.agl = clearance;
    const speed = this.vel.length(), horizontal = Math.hypot(this.vel.x, this.vel.z);
    if (clearance <= 0) {
      if (wet) { this.crash('water'); return true; }
      const safeContact = speed < 15 || this.vel.y >= 0;
      if (!safeContact && (this.vel.y < -8 || horizontal > 60)) { this.crash('impact'); return true; }
      this.pos.y -= clearance;
      settle = this.vel.y <= 0 && up.y > .94 && horizontal < 60;
      this.vel.y = Math.max(0, this.vel.y);
    }
    for (const [x, y, z] of BODY) {
      point.set(x, y, z).applyQuaternion(this.quat).add(this.pos);
      const ground = W.heightAt(point.x, point.z, point.y + .5), water = W.waterLevelAt(point.x, point.z);
      const penetration = Math.max(ground, water) - point.y;
      if (penetration <= 0) continue;
      if (speed > 15 || water > ground + .3) { this.crash(water > ground + .3 ? 'water' : 'impact'); return true; }
      this.pos.y += penetration; this.vel.y = Math.max(0, this.vel.y);
    }
    if (clearance < 100) {
      this._contactSpeed = speed; this._treeHit = false;
      W.treesNear(this.pos.x, this.pos.z, 18, this._treeCheck);
      if (this._treeHit) { this.crash('tree'); return true; }
      const buildings = W.buildingsNear(this.pos.x, this.pos.z, 18), probe = this._wallProbe;
      for (const building of buildings) for (const [x, y, z] of BODY) {
        point.set(x, y, z).applyQuaternion(this.quat).add(this.pos); probe.pos.copy(point);
        const hit = collideBuilding(probe, building, .5);
        delta.subVectors(probe.pos, point);
        if (hit <= 0 && delta.lengthSq() < 1e-12) continue;
        if (speed > 15) { this.crash('building'); return true; }
        this.pos.add(delta);
      }
    }
    // Check the hull and obstacles before accepting a skid touchdown: a fast nose
    // impact must not be hidden by another skid touching an ordinary patch of ground.
    if (settle) {
      this.vel.set(0, 0, 0); this.grounded = true; this.contacts = 4; this.mode = 'ground';
      this.landing = 1; this.updateWheels(); this.rememberSafe(); this.emit('landed');
      return true;
    }
    return false;
  }
  updateWheels() {
    for (const wh of this.wheels) {
      wh.contact = this.grounded; wh.comp = this.grounded ? .2 : 0;
      wh.contactPoint.set(wh.x, -SHIP_SKID_H, wh.z).applyQuaternion(this.quat).add(this.pos);
      if (!this.inSpace) wh.surf = this.world.surfaceAt(wh.contactPoint.x, wh.contactPoint.z, wh.contactPoint.y);
    }
    if (!this.inSpace) this.surface = this.world.surfaceAt(this.pos.x, this.pos.z, this.pos.y);
  }

  stepSpace(dt, J) {
    const bodies = this._bodies();
    if (this.mode === 'sinking') {
      this.sinkT += dt; this.spaceVel.multiplyScalar(Math.exp(-6 * dt));
      // Stay just inside the clouds, even if entry was at 100c; never cross the planet.
      let body = this._sinkBody;
      for (const candidate of bodies) if (candidate.id === body.id) { body = candidate; break; }
      this.spacePos.copy(body.pos).addScaledVector(this._surfaceNormal, body.radius * (1 - .02 * Math.min(1, this.sinkT / 4)));
      if (this.sinkT >= 4) this.stop('crushed', body);
      return;
    }
    if (this.landedOn) {
      let body = null;
      for (const candidate of bodies) if (candidate.id === this.landedOn) { body = candidate; break; }
      if (body) this.spacePos.copy(body.pos).add(this._bodyOffset);
      this.spaceVel.set(0, 0, 0);
      if (!(J.thr > 0) || J.hold) return;
      this.landedOn = null; this.grounded = false; this.contacts = 0; this.mode = 'space';
      this.spacePos.addScaledVector(this._surfaceNormal, 1);
      this.quat.setFromUnitVectors(axis.set(0, 0, 1), this._surfaceNormal);
      this.spaceVel.copy(this._surfaceNormal).multiplyScalar(300); this.emit('takeoff', body);
    }
    this.steerPose(dt, J);
    fw.set(0, 0, 1).applyQuaternion(this.quat);
    let speed = this.spaceVel.length(), thr = J.hold ? 0 : (J.thr || 0);
    if (thr > 0) speed = Math.max(300, speed) * Math.exp(.7 * thr * dt);
    else if (thr < 0) {
      // Integrate the threshold crossing exactly, including a large dt.
      const t = speed > 300 ? Math.min(dt, Math.log(speed / 300) / (-.7 * thr)) : 0;
      speed *= Math.exp(.7 * thr * t); speed = Math.max(0, speed + 210 * thr * (dt - t));
    }
    speed = Math.min(MAX_SPACE, speed);
    // Steering carries velocity with the nose. Hands off preserves gravitational
    // drift; replacing velocity with the nose every tick would erase that pull.
    if (J.pitch || J.roll || J.yaw || !this.spaceVel.lengthSq()) this.spaceVel.copy(fw).multiplyScalar(speed);
    else this.spaceVel.setLength(speed);
    let dominant = null, gravity = 0;
    for (const body of bodies) {
      const d = this.spacePos.distanceTo(body.pos);
      if (d > 20 * body.radius || d < body.radius) continue;
      const g = body.gravity * (body.radius / d) ** 2 * G_GAME / G_EARTH;
      if (g > gravity) { gravity = g; dominant = body; }
    }
    if (dominant) this.spaceVel.addScaledVector(delta.copy(dominant.pos).sub(this.spacePos).normalize(), gravity * dt);
    this.spaceVel.clampLength(0, MAX_SPACE);
    this._oldSpace.copy(this.spacePos); this.spacePos.addScaledVector(this.spaceVel, dt);
    let hit = null, first = Infinity;
    for (const body of bodies) {
      const radius = body.kind === 'star' ? 3 * body.radius : body.kind === 'earth' ? R_EARTH + SPACE_ALT : body.radius;
      // Earth is an outside-to-inside boundary, not an obstacle on outward departure.
      if (body.kind === 'earth' && this._oldSpace.distanceTo(body.pos) <= radius) continue;
      const t = entry(this._oldSpace, this.spacePos, body.pos, radius);
      if (t < first) { first = t; hit = body; }
    }
    if (!hit) return;
    this.spacePos.lerpVectors(this._oldSpace, this.spacePos, first);
    speed = this.spaceVel.length();
    this._surfaceNormal.copy(this.spacePos).sub(hit.pos).normalize();
    if (!this._surfaceNormal.lengthSq()) this._surfaceNormal.copy(fw).negate();
    if (hit.kind === 'star') this.stop('burned', hit);
    else if (hit.kind === 'earth') {
      if (speed >= 15000) this.stop('burned', hit);
      else { this.inSpace = false; this.mode = 'reentry'; this.vel.set(0, 0, 0); this.emit('reentry', hit); }
    } else if (hit.kind === 'gas') {
      this.mode = 'sinking'; this.sinkT = 0; this._sinkBody = hit;
      this.say(`SINKING INTO ${hit.name.toUpperCase()}'S CLOUDS`, 4);
    } else if (speed > 60) this.stop('crashed', hit);
    else {
      this.landedOn = hit.id; this.mode = 'landed'; this.grounded = true;
      this._bodyOffset.copy(this._surfaceNormal).multiplyScalar(hit.radius + SHIP_SKID_H);
      this.spacePos.copy(hit.pos).add(this._bodyOffset); this.spaceVel.set(0, 0, 0);
      this.quat.setFromUnitVectors(axis.set(0, 1, 0), this._surfaceNormal);
      this.emit('landed', hit);
    }
  }
  stop(type, body) {
    this.mode = type; this.burning = true; this.throttle = 0; this.grounded = false; this.landedOn = null;
    this.spaceVel.set(0, 0, 0); this.vel.set(0, 0, 0); this.ang.set(0, 0, 0);
    this.mesh.userData.wreck(true); this.say(type.toUpperCase()); this.emit(type, body);
  }
  crash(reason) {
    if (this.burning) return;
    this.mode = 'crashed'; this.burning = true; this.crashT = 0; this.grounded = false;
    this.vel.multiplyScalar(.4); this.ang.set(.7, 1.2, .9); this.hit = 40; this.throttle = 0;
    this.mesh.userData.wreck(true); this.updateWheels(); this.emit('crashed', null, reason);
  }
  stepWreck(dt) {
    this.crashT += dt; this.vel.y -= G_GAME * dt; this.vel.multiplyScalar(Math.exp(-dt));
    this.pos.addScaledVector(this.vel, dt);
    const spin = this.ang.length();
    if (spin > 0) this.quat.premultiply(rotation.setFromAxisAngle(axis.copy(this.ang).divideScalar(spin), spin * dt)).normalize();
    const floor = Math.max(this.world.heightAt(this.pos.x, this.pos.z, this.pos.y), this.world.waterLevelAt(this.pos.x, this.pos.z)) + SHIP_SKID_H;
    if (this.pos.y < floor) { this.pos.y = floor; this.vel.multiplyScalar(.4); this.vel.y = Math.abs(this.vel.y) * .3; this.ang.multiplyScalar(.7); }
    if (this.crashT >= 4.5) { this.vel.set(0, 0, 0); this.ang.set(0, 0, 0); }
  }
  speedReading() {
    const speed = (this.inSpace ? this.spaceVel : this.vel).length(), c = speed / C_LIGHT;
    return c >= .01 ? `${c.toFixed(c < 1 ? 3 : 1)}c` : `${Math.round(speed * 3.6).toLocaleString('en-US')} km/h`;
  }
  hudInfo() {
    if (this.mode === 'sinking') return `SINKING INTO ${this._sinkBody.name.toUpperCase()}'S CLOUDS`;
    if (this.burning) return this.mode.toUpperCase();
    if (this.landedOn) return 'SPACE · LANDED · W to take off';
    if (this.inSpace) return 'SPACE';
    if (this.mode === 'reentry') return 'REENTRY';
    return this.grounded ? 'ON THE GROUND · W to lift off' : `ALT ${Math.max(0, Math.round(this.agl))} m`;
  }
  syncMesh(dt) { this.mesh.userData.syncMesh.call(this, dt); }
}
