import * as THREE from 'three';
import { Autopilot } from './space/autopilot.js';
import { Jet, JET } from './jet.js';
import { aircraftSpeed } from './units.js';
import { buildSpaceshipModel, SHIP_AIRFRAME, SHIP_GEAR_H } from './models/spaceship.js';
import { R_EARTH, C_LIGHT, SPACE_ALT, G_GAME, G_EARTH, worldToSpace, altitude } from './space/solarsystem.js';

const MAX_SPACE = 10000 * C_LIGHT;   // Ethan: "much farther past light speed"
// Gentle runway thrust; drag scaled with it for ≈ Mach 8 gear-up equilibrium
// and enough excess thrust for a sustained steep climb to space in two minutes.
export const SHIP_TUNING = { ...JET, thrust: 30, cd0: .001732, cdK: .02, maxG: 6, minG: -2,
  cl0: 0, stallA: .38, clA: 4, rollRate: 1.2, yawRate: .3, rotateKmh: 300, landKmh: 600 };
const EMPTY = Object.freeze([]), IDLE = Object.freeze({ thr: 0, pitch: 0, roll: 0, yaw: 0 });
const noBodies = () => EMPTY;
const ZERO = new THREE.Vector3();
const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
const fw = new THREE.Vector3(), point = new THREE.Vector3(), delta = new THREE.Vector3();
const landingBasis = new THREE.Matrix4();
const axis = new THREE.Vector3(), rotation = new THREE.Quaternion(), euler = new THREE.Euler(0, 0, 0, 'YXZ');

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

export class Ship extends Jet {
  constructor(world) {
    super(world, { ...SHIP_TUNING }); this.plainWreck = true;
    this.type = 'ship'; this.name = 'Spaceship';
    this.help = 'W/S throttle · arrows pitch/roll · A/D rudder · Space air brake · N space autopilot';
    // Jet owns the physics; the ship supplies only its airframe, tuning and model.
    const materials = new Set();
    this.mesh.traverse(m => { if (m.isMesh) { m.geometry.dispose(); materials.add(m.material); } });
    for (const material of materials) material.dispose();
    this.mesh = buildSpaceshipModel();
    this.autopilot = new Autopilot();
    this.spacePos = new THREE.Vector3(); this.spaceVel = new THREE.Vector3();
    this._oldSpace = new THREE.Vector3();
    this._spaceFrame = null; this._frameReady = false;
    this._framePos = new THREE.Vector3(); this._frameVelocity = new THREE.Vector3();
    this._surfaceNormal = new THREE.Vector3(); this._bodyOffset = new THREE.Vector3();
    this._landingBody = null;
    this._rollingDeparture = false;
    this._bodies = noBodies; this.onEvent = null;
    this.inSpace = false; this.landedOn = null; this.sinkT = 0; this._sinkBody = null;
    this._climbInput = { thr: 0, pitch: 0, roll: 0, yaw: 0 };
  }
  setAirframe(physics) { super.setAirframe({ ...physics, ...SHIP_AIRFRAME }); }
  setBodies(fn) { this._bodies = fn || noBodies; this._frameReady = false; }
  velocityRelativeTo(body, out) {
    return out.copy(this.spaceVel).add(this._frameVelocity).sub(body.velocity || ZERO);
  }
  setSpaceFrame(body) {
    this._spaceFrame = body; this._frameReady = true;
    this._framePos.copy(body?.pos || ZERO); this._frameVelocity.copy(body?.velocity || ZERO);
  }
  carrySpaceFrame() {
    if (this._frameReady && this._spaceFrame) {
      this.spacePos.add(delta.subVectors(this._spaceFrame.pos, this._framePos));
      this._frameVelocity.copy(this._spaceFrame.velocity || ZERO);
      this._framePos.copy(this._spaceFrame.pos);
    }
  }
  updateSpaceFrame(bodies) {
    // Relative velocity stays constant within a frame; switching preserves the
    // velocity measured in S. Choose before advancing the bodies for this step.
    this.carrySpaceFrame();
    let nearest = null, strength = -1; // Outside every sphere of influence, use S.
    for (const body of bodies) {
      const d = this.spacePos.distanceTo(body.pos) / body.radius;
      if (d > 50) continue;
      const g = Math.max(body.gravity, 1e-9) / Math.max(d * d, 1e-12);
      if (g > strength) { nearest = body; strength = g; }
    }
    if (this._frameReady && nearest !== this._spaceFrame) {
      this.spaceVel.add(this._frameVelocity).sub(nearest?.velocity || ZERO);
    }
    this.setSpaceFrame(nearest);
  }
  emit(type, body = null, reason = '') { this.onEvent?.(type, { body: body?.id ?? null, name: body?.name ?? null, reason }); }
  reset(x, z, yaw = 0, y) {
    this._rollingDeparture = false;
    this._frameReady = false; this._spaceFrame = null; this._frameVelocity.set(0, 0, 0);
    this.autopilot.cancel(); this._landingBody = null;
    this.inSpace = false; this.landedOn = null; this._sinkBody = null; this.sinkT = 0;
    super.reset(x, z, yaw, y);
    this.spaceVel.set(0, 0, 0); worldToSpace(this.pos, this.spacePos);
    this.grounded = true; this.contacts = 3; this.msg = ''; this.msgT = 0;
    this.updateWheels();
  }
  placeInAir(x, y, z, yaw = 0, kmh = 450) {
    this._rollingDeparture = false;
    super.placeInAir(x, y, z, yaw, kmh);
    this.grounded = false; this.contacts = 0; this.updateWheels();
  }
  flipUpright() { if (!this.inSpace) super.flipUpright(); }
  steerPose(dt, J) {
    // Space thrusters rotate directly; atmospheric control belongs to Jet.stepAir.
    euler.set(-(J.pitch || 0) * dt * .65, -(J.yaw || 0) * dt * .65, (J.roll || 0) * dt * 1.1, 'YXZ');
    rotation.setFromEuler(euler); this.quat.multiply(rotation).normalize();
    this.ang.set(-(J.pitch || 0) * .65, -(J.yaw || 0) * .65, (J.roll || 0) * 1.1);
  }
  step(dt, input = {}) {
    if (!(dt > 0) || this.mode === 'reentry') return;
    const J = input.jet || IDLE;
    if (this.inSpace) {
      if (this.burning) return;
      this.throttle = J.hold ? 0 : clamp(J.thr || 0, 0, 1);
      this.stepSpace(dt, J);
      this.gear += ((this.landedOn ? 1 : 0) - this.gear) * Math.min(1, dt * 5);
      this.updateWheels();
      return;
    }
    super.step(dt, input);
    if (!this.burning && !this.inSpace) {
      worldToSpace(this.pos, point);
      if (altitude(point) >= SPACE_ALT) {
        this.spacePos.copy(point); this.spaceVel.copy(this.vel); this.inSpace = true; this.mode = 'space';
        this.grounded = false; this.contacts = 0;
        this.say('Space thrusters engaged', 3); this.emit('space-enter');
      }
    }
  }
  stepAir(dt, J, input) {
    // A true flight clears the runway-contact allowance. The low-lift ship can
    // briefly leave a downhill road and touch it again before gaining clearance.
    if (this._rollingDeparture && this.wheelsAGL() > this.air.gearH) this._rollingDeparture = false;
    // Keep a held pull in a steep climb instead of repeating loops. Below this
    // climb angle the jet's stick-to-g response, stall and forces are unchanged.
    const path = Math.atan2(this.vel.y, Math.hypot(this.vel.x, this.vel.z));
    if (J.pitch > 0 && path > Math.PI / 3) {
      Object.assign(this._climbInput, J);
      this._climbInput.pitch = Math.min(J.pitch, Math.max(0, (Math.PI * 4 / 9 - path) * 2));
      J = this._climbInput;
    }
    super.stepAir(dt, J, input);
  }
  toAir() {
    this._rollingDeparture = this.mode === 'ground' && this.rot === 0;
    super.toAir(); this.emit('takeoff');
  }
  land(sink) { this._rollingDeparture = false; super.land(sink); this.emit('landed'); }
  rollingContact() {
    if (!this._rollingDeparture || this.mode !== 'air' || this.gear <= .8 || this.vel.length() * 3.6 >= this.t.landKmh) return false;
    const W = this.world, A = this.air;
    // Never excuse a nose, belly or wing strike, or a water landing.
    for (const [x, y, z] of A.body) {
      point.set(x, y, z).applyQuaternion(this.quat).add(this.pos);
      if (W.heightAt(point.x, point.z, point.y) - .1 > point.y) return false;
    }
    let contact = false;
    for (const wh of this.wheels) {
      point.set(wh.x, -wh.h, wh.z).applyQuaternion(this.quat).add(this.pos);
      const h = W.heightAt(point.x, point.z, point.y);
      if (point.y >= h) continue;
      if (W.waterLevelAt(point.x, point.z) > h) return false;
      W.normalAt(point.x, point.z, this._surfaceNormal);
      // Landing limits measured into the road, rather than vertically: rolling
      // down a slope is not a hard landing just because its vertical speed is high.
      axis.set(0, 1, 0).applyQuaternion(this.quat);
      fw.set(0, 0, 1).applyQuaternion(this.quat);
      delta.set(1, 0, 0).applyQuaternion(this.quat);
      if (axis.dot(this._surfaceNormal) <= this.t.landUp || fw.dot(this._surfaceNormal) <= -.12 ||
          -this.vel.dot(this._surfaceNormal) >= this.t.landSink || Math.abs(this.vel.dot(delta)) >= 12) return false;
      contact = true;
    }
    return contact;
  }
  crash(reason) {
    if ((reason === 'hard' || reason === 'impact') && this.rollingContact()) {
      this.land(Math.max(0, -this.vel.dot(this._surfaceNormal))); return;
    }
    const wasCrashed = this.mode === 'crashed';
    super.crash(reason);
    if (!wasCrashed && this.mode === 'crashed') this.emit('crashed', null, reason);
  }
  updateWheels() {
    for (const wh of this.wheels) {
      wh.contact = this.grounded; wh.comp = this.grounded ? .2 : 0;
      wh.contactPoint.set(wh.x, -wh.h, wh.z).applyQuaternion(this.quat).add(this.pos);
      if (!this.inSpace) wh.surf = this.world.surfaceAt(wh.contactPoint.x, wh.contactPoint.z, wh.contactPoint.y);
    }
    if (!this.inSpace) this.surface = this.world.surfaceAt(this.pos.x, this.pos.z, this.pos.y);
  }

  stepSpace(dt, J) {
    const bodies = this._bodies(0);
    this.updateSpaceFrame(bodies);
    this._bodies(dt); // Integration advances ephemerides at the physics timestep.
    this.carrySpaceFrame();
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
    const auto = this.autopilot.step(this, bodies, dt, J);
    if (this.autopilot.holding) return;
    let near = null, height = Infinity;
    for (const body of bodies) {
      const h = this.spacePos.distanceTo(body.pos) - body.radius;
      if ((body.kind === 'solid' || body.kind === 'gas') && h < 5 * body.radius && h < height) {
        near = body; height = h;
      }
    }
    const thr = auto ?? (J.hold ? 0 : (J.thr || 0));
    if (auto !== null || !near || near !== this._landingBody) this._landingBody = null;
    if (auto === null && near && thr < 0) this._landingBody = near;
    if (thr > 0 && this._landingBody) {
      // W leaves the hover outward even though assisted descent faces the horizon.
      axis.subVectors(this.spacePos, near.pos).normalize();
      this.quat.setFromUnitVectors(fw.set(0, 0, 1), axis);
      this._landingBody = null;
    }
    const assisted = !!this._landingBody;
    if (assisted) {
      axis.subVectors(this.spacePos, near.pos).normalize();
      // Align the belly with local up while preserving the horizontal heading.
      fw.set(0, 0, 1).applyQuaternion(this.quat).addScaledVector(axis, -fw.dot(axis));
      if (fw.lengthSq() < 1e-8) fw.set(1, 0, 0).addScaledVector(axis, -axis.x);
      if (fw.lengthSq() < 1e-8) fw.set(0, 0, 1).addScaledVector(axis, -axis.z);
      fw.normalize(); point.crossVectors(axis, fw);
      landingBasis.makeBasis(point, axis, fw); rotation.setFromRotationMatrix(landingBasis);
      this.quat.rotateTowards(rotation, dt * 2);
      const down = thr < 0 ? (height < 100 ? 5 : clamp(.1 * height, 8, 2000)) : 0;
      // The controller cancels gravity and body-relative drift. Release holds the
      // current altitude immediately, without a residual braking-distance drop.
      this.spaceVel.copy(near.velocity || ZERO).sub(this._frameVelocity).addScaledVector(axis, -down);
    } else {
      if (auto === null) this.steerPose(dt, J);
      fw.set(0, 0, 1).applyQuaternion(this.quat);
      if (auto === null && near?.kind === 'solid' && height < 20000) {
        this.velocityRelativeTo(near, delta).multiplyScalar(Math.exp(-.08 * dt));
        this.spaceVel.copy(delta).add(near.velocity || ZERO).sub(this._frameVelocity);
        this.spaceVel.addScaledVector(fw, Math.max(0, thr) * 60 * dt);
      } else {
        let speed = this.spaceVel.length();
        if (thr > 0) speed = Math.max(300, speed) * Math.exp(.7 * thr * dt);
        else if (thr < 0) {
          const t = speed > 300 ? Math.min(dt, Math.log(speed / 300) / (-.7 * thr)) : 0;
          speed *= Math.exp(.7 * thr * t); speed = Math.max(0, speed + 210 * thr * (dt - t));
        }
        speed = Math.min(MAX_SPACE, speed);
        if (auto !== null || J.pitch || J.roll || J.yaw || !this.spaceVel.lengthSq()) this.spaceVel.copy(fw).multiplyScalar(speed);
        else this.spaceVel.setLength(speed);
      }
    }
    let dominant = null, gravity = 0;
    for (const body of bodies) {
      const d = this.spacePos.distanceTo(body.pos);
      if (d > 20 * body.radius || d < body.radius) continue;
      const g = body.gravity * (body.radius / d) ** 2 * G_GAME / G_EARTH;
      if (g > gravity) { gravity = g; dominant = body; }
    }
    if (dominant && !assisted) this.spaceVel.addScaledVector(delta.copy(dominant.pos).sub(this.spacePos).normalize(), gravity * dt);
    this.spaceVel.clampLength(0, MAX_SPACE);
    this._oldSpace.copy(this.spacePos); this.spacePos.addScaledVector(this.spaceVel, dt);
    let hit = null, first = Infinity;
    for (const body of bodies) {
      const radius = body.kind === 'star' ? 3 * body.radius : body.kind === 'earth' ? R_EARTH + SPACE_ALT : body.radius + (body.kind === 'solid' ? SHIP_GEAR_H : 0);
      // Earth is an outside-to-inside boundary, not an obstacle on outward departure.
      if (body.kind === 'earth' && this._oldSpace.distanceTo(body.pos) <= radius) continue;
      const t = entry(this._oldSpace, this.spacePos, body.pos, radius);
      if (t < first) { first = t; hit = body; }
    }
    if (!hit) return;
    this.spacePos.lerpVectors(this._oldSpace, this.spacePos, first);
    const speed = this.velocityRelativeTo(hit, delta).length();
    this._surfaceNormal.copy(this.spacePos).sub(hit.pos).normalize();
    if (!this._surfaceNormal.lengthSq()) this._surfaceNormal.copy(fw).negate();
    if (hit.kind === 'star') this.stop('burned', hit);
    else if (hit.kind === 'earth') {
      if (speed >= 15000) this.stop('burned', hit);
      else { this.inSpace = false; this.mode = 'reentry'; this.vel.set(0, 0, 0); this.emit('reentry', hit); }
    } else if (hit.kind === 'gas') {
      this.mode = 'sinking'; this.sinkT = 0; this._sinkBody = hit;
      this.say(`SINKING INTO ${hit.name.toUpperCase()}'S CLOUDS`, 4);
    } else if (Math.abs(delta.dot(this._surfaceNormal)) >= 15 ||
      delta.addScaledVector(this._surfaceNormal, -delta.dot(this._surfaceNormal)).length() >= 10) this.stop('crashed', hit);
    else {
      this.setSpaceFrame(hit);
      this.landedOn = hit.id; this.mode = 'landed'; this.grounded = true;
      this._bodyOffset.copy(this._surfaceNormal).multiplyScalar(hit.radius + SHIP_GEAR_H);
      this.spacePos.copy(hit.pos).add(this._bodyOffset); this.spaceVel.set(0, 0, 0);
      this.quat.setFromUnitVectors(axis.set(0, 1, 0), this._surfaceNormal);
      this.emit('landed', hit);
    }
  }
  stop(type, body) {
    this.autopilot.cancel();
    this.mode = type; this.burning = true; this.throttle = 0; this.grounded = false; this.landedOn = null;
    this.spaceVel.set(0, 0, 0); this.vel.set(0, 0, 0); this.ang.set(0, 0, 0);
    this.mesh.userData.wreck(true); this.say(type.toUpperCase()); this.emit(type, body);
  }
  speedReading(wasMach = false) {
    if (!this.inSpace) return aircraftSpeed(this.vel.length(), wasMach);
    const percent = this.spaceVel.length() / C_LIGHT * 100;
    if (percent < 0.1) {
      const kmh = this.spaceVel.length() * 3.6;
      return { value: Math.round(kmh).toLocaleString('en-US'), unit: 'km/h', inMach: false };
    }
    const value = percent === 0 ? '0' : percent < 1 ? Number(percent.toPrecision(3)).toLocaleString('en-US', { maximumSignificantDigits: 3 })
      : percent < 1000 ? percent.toFixed(1) : Math.round(percent).toLocaleString('en-US');
    return { value, unit: '% light speed', inMach: false };
  }
  hudInfo() {
    if (this.mode === 'sinking') return `SINKING INTO ${this._sinkBody.name.toUpperCase()}'S CLOUDS`;
    if (this.burning) return this.mode.toUpperCase();
    if (this.landedOn) return 'SPACE · LANDED · W to take off';
    if (this.inSpace) return 'SPACE';
    if (this.mode === 'reentry') return 'REENTRY';
    return super.hudInfo();
  }
  syncMesh(dt) { this.mesh.userData.syncMesh.call(this, dt); }
}
