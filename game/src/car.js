import { realism } from './realism.js';
// Arcade car on the heightfield. Fixed 120 Hz step. Car local axes: +z forward, +y up, +x = car's left.
//
// Vertical: four suspension rays (springs) hold the car up and give pitch/roll over terrain.
// Horizontal: arcade model, not tyre physics —
//   * steering sets a target yaw rate (kinematic at low speed, capped by grip at high speed);
//   * grip rotates the velocity toward where the car points (fast normally, slowly while drifting);
//   * drifting starts on the handbrake (or when the car slides too far) and ends when you straighten out.
// A ground "snap" stops the car floating off small crests; big ramps still launch it.
import * as THREE from 'three';
import { breakTrunk } from './treebreak.js';
import { wetGrip, wetBraking } from './wetgrip.js';
import { beginTerrainStep, endTerrainStep, terrainWheel, terrainGrip, terrainHold, terrainSlide, terrainLift } from './steepterrain.js';
import { buildCarModel, WHEEL_POS } from './carmodel.js';
import { Vehicle } from './vehicle.js';
import { drawnWheelY, primeWheelArch } from './wheeltravel.js';
import { keepBodyAboveGround, bodyLiftCap } from './bodyclearance.js';
import { collideBuilding } from './roofs.js';
import { CarDamage } from './cardamage.js';
import { planeHold, planeGrip, planeDamp, skimRelief, floodRate, bedGrip, nearestBank, UNDER_SECS, BOG_SECS } from './water.js';

export const TUNING_DEFAULTS = {
  accel: 30,              // m/s² from standstill (was 17 before 2026-11-11)
  topSpeed: 1000,         // km/h, real flat-out top on asphalt (was ~232, then 600, on 2026-11-11 – for fun)
  brakeDecel: 60,         // m/s² (was 32 before 2026-11-11)
  steerLock: 0.6,         // rad, low-speed wheel angle
  steerRate: 7,           // how fast steering winds on (1/s)
  cornerGrip: 30,         // m/s² of sideways grip (≈3 g) – sets how tight you turn at speed
  turnResponse: 18,       // how quickly the car's rotation follows the steering (1/s)
  gripAlign: 16,          // how quickly the car stops sliding when not drifting (1/s)
  driftAlign: 2.4,        // the same while drifting – lower = wider drifts
  driftTurn: 1.0,         // how fast the car rotates while drifting (rad/s at full steer)
  driftMaxAngle: 50,      // degrees – the slide never gets wider than this
  driftSpeedLoss: 0.22,   // speed scrubbed per second at full sideways
  driftBoost: 3,          // m/s² extra push while drifting on throttle
  springK: 60000,
  damping: 5600,
  restLength: 0.42,
  snap: 70,               // m/s² pull back to the ground when a crest would lift you off
  downforce: 0.004,       // extra load per (m/s)²
  gravity: 24,
  airControl: 2.6,
  airStabilize: 2.5,
  skimSpeed: 85,          // km/h – faster than this you skip across water, slower you sink in
};
const GRIP = [0.86, 0.8, 0.93, 1.0, 0.9, 0.45, 0.97, 0.98];      // per surface class
const TOP_DRAG = 5.6;        // m/s² of drag at top speed (measured flat out on asphalt; see CLAUDE.md gotchas)
const DRAG = [0.25, 0.35, 0.1, 0.0, 0.12, 5.0, 0.0, 0.0];        // extra rolling drag, m/s²
const DEFAULT_MASS = 900, WHEELBASE = 2.78;
const DEFAULT_HALF = new THREE.Vector3(0.9, 0.38, 2.15);              // inertia only
// hard collision box for the body: sits above the floor so only the tyres touch normal ground
const BOX_C = new THREE.Vector3(0, 0.2, -0.1), BOX_H = new THREE.Vector3(0.8, 0.3, 1.85);
const DEFAULT_RADIUS = 0.38;
// water (water.js): the body floats on four columns under the floor's corners
const FLOAT = 1.5, FLOAT_H = 0.6;     // buoyancy × weight with the body fully in (floats ~2/3 in); column height, m
const FLOAT_DAMP = 10;                 // 1/s: heave / pitch / roll damping in the water (no bobbing)
const FLOOD_RATE = 0.3;                // 1/s: how fast it fills; a full car sinks nose-first
const ROOF = 0.6;                      // m above the centre: under this the car is fully under
const WADE = 3.7;                      // 1/s: wading drag with the tyres fully in (× speed; less when skimming)
const SKIM_DRAG = 0.35;                // 1/s: the water grabbing at skimming tyres (as before: caps a skim's speed)
const BODY_L = 1.2, BODY_Q = 0.04;     // the same for the body in the water
const _Y = new THREE.Vector3(0, 1, 0);

const _v = new THREE.Vector3(), _w = new THREE.Vector3(), _n = new THREE.Vector3(), _c = new THREE.Vector3(),
  _r = new THREE.Vector3(), _F = new THREE.Vector3(), _T = new THREE.Vector3(), _up = new THREE.Vector3(),
  _fw = new THREE.Vector3(), _lt = new THREE.Vector3(), _q = new THREE.Quaternion(), _nAvg = new THREE.Vector3(),
  _vp = new THREE.Vector3(), _hp = new THREE.Vector3(), _bu = new THREE.Vector3();
const DIST = [0, 0, 0, 0];             // syncMesh: each wheel mount's height over the road, as drawn
const DROP = [0, 0, 0, 0];             // syncMesh: each wheel's drawn drop below its mount (0 … restLength)
const _impactArm = new THREE.Vector3(), _impactNormal = new THREE.Vector3(), _impactSpin = new THREE.Vector3();
const _wallPos = new THREE.Vector3(), _supportCenter = new THREE.Vector3();
function airNudge(ang, axis, accel, dt) {
  const rate = ang.dot(axis);
  // Each of two axes gets 1.5 / sqrt(2), keeping their combined input rate below 1.5.
  const room = Math.max(0, 1.5 / Math.SQRT2 - Math.sign(accel) * rate);
  ang.addScaledVector(axis, Math.sign(accel) * Math.min(Math.abs(accel) * dt, room));
}

export class Car extends Vehicle {
  constructor(world, tuning) {
    super(world, 'car');
    this.name = 'Race car'; this.t = tuning;
    this.pos = new THREE.Vector3(); this.quat = new THREE.Quaternion();
    this.vel = new THREE.Vector3(); this.ang = new THREE.Vector3();
    this.steer = 0; this.drifting = false; this.driftDir = 0; this.slip = 0; this.slipSigned = 0;
    this.wheels = WHEEL_POS.map(([x, y, z, front]) => ({
      mount: new THREE.Vector3(x, y + 0.3, z), front, comp: 0, prevComp: 0, contact: false, surf: 0,
      contactPoint: new THREE.Vector3(), spin: 0 }));
    this.mesh = primeWheelArch(buildCarModel());
    this.damage = new CarDamage(this);
    this.surface = 0; this.grounded = false; this.airTime = 0; this.contacts = 0;
    this.latAcc = 0; this.lonAcc = 0; this.hit = 0; this.landing = 0;
    this.safe = []; this.stuck = 0; this.straightT = 0; this.wasGrounded = false;
    this.flood = 0; this.underT = 0; this.bogT = 0; this.bankT = 0; this.waterSub = 0; this.skimming = false;
    this._prevVel = new THREE.Vector3();
    this.prevPos = new THREE.Vector3(); this.prevQuat = new THREE.Quaternion();
    this.renderPos = new THREE.Vector3(); this.renderQuat = new THREE.Quaternion();
  }

  savePrev() { this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat); }
  interpolate(alpha) {
    // a reset/teleport moves the car far in one step: don't smear it across the map
    if (this.prevPos.distanceToSquared(this.pos) > 100) this.savePrev();
    this.renderPos.lerpVectors(this.prevPos, this.pos, alpha);
    this.renderQuat.slerpQuaternions(this.prevQuat, this.quat, alpha);
  }

  reset(x, z, yaw) {
    this.damage?.repair();
    this.glide?.cancel();
    const h = this.world.heightAt(x, z);
    this.pos.set(x, h + (this.typePhysics ? this.t.restLength + this.typePhysics.radius : 0.75), z);
    this.quat.setFromAxisAngle(_v.set(0, 1, 0), yaw);
    this.vel.set(0, 0, 0); this.ang.set(0, 0, 0); this.steer = 0; this.drifting = false;
    this.savePrev?.(); this.renderPos?.copy(this.pos); this.renderQuat?.copy(this.quat);
    for (const w of this.wheels) { w.comp = w.prevComp = 0; w.terrainHeight = undefined; w.contact = false; }
    this.flood = 0; this.underT = 0; this.bogT = 0; this.waterSub = 0; this.skimming = false;
  }

  // sunk or bogged in water: back on the nearest bank, facing away from the water (the safe trail if there is none)
  toBank() {
    const b = nearestBank(this.world, this.pos.x, this.pos.z);
    if (b) this.reset(b[0], b[1], b[2]); else this.resetToSafe();
    this.bankT = 2.5;
  }

  hudInfo() {
    if (this.underT > 0 || (this.waterSub > 0.3 && this.flood > 0.5)) return 'SINKING · ';
    return this.skimming ? 'SKIMMING · ' : '';
  }

  resetToSafe() {
    const s = this.safe.length > 40 ? this.safe[this.safe.length - 40] : this.safe[0];
    if (s) this.reset(s[0], s[1], s[2]);
  }

  recordImpact(...contact) { this.damage.impact(...contact); }

  // Effective COM height above the tyre patch: suspension travel and tyre size distinguish
  // low sports cars from lifted trucks; track width comes from the actual wheel mounts.
  rollHeight() { return Math.max(0.35, this.t.restLength + (this.typePhysics?.radius ?? DEFAULT_RADIUS) - 0.2); }

  // Unit-mass inverse inertia times r × n. The contact's effective mass limits the kick
  // on a corner; a broad flat contact has almost no lever arm and cannot invent a tumble.
  impactSpin(arm, normal, speed) {
    const h = this.typeHalf || DEFAULT_HALF;
    _q.copy(this.quat).invert();
    _impactSpin.crossVectors(arm, normal).applyQuaternion(_q);
    _impactSpin.set(_impactSpin.x * 3 / (h.y ** 2 + h.z ** 2),
      _impactSpin.y * 3 / (h.x ** 2 + h.z ** 2), _impactSpin.z * 3 / (h.x ** 2 + h.y ** 2)).applyQuaternion(this.quat);
    const effective = 1 + _impactSpin.dot(_c.crossVectors(arm, normal));
    const impulse = Math.max(0, speed) / effective;
    // Crush and suspension absorb the sharpest hits instead of producing helicopter spins.
    this.ang.addScaledVector(_impactSpin, Math.min(impulse, 20 / Math.max(1e-6, _impactSpin.length())));
    return impulse;
  }

  step(dt, input) {
    this.damage.step(dt);
    this.bankT -= dt;
    if (this.glide?.active) { this.glide.step(dt, input); return; }     // flying: glider.js
    const t = this.t, W = this.world;
    const MASS = this.typePhysics?.mass ?? DEFAULT_MASS, RADIUS = this.typePhysics?.radius ?? DEFAULT_RADIUS;
    const HALF = this.typeHalf || DEFAULT_HALF;
    beginTerrainStep(this, t.restLength + RADIUS);
    this._prevVel.copy(this.vel);
    _up.set(0, 1, 0).applyQuaternion(this.quat);
    _fw.set(0, 0, 1).applyQuaternion(this.quat);
    _lt.set(1, 0, 0).applyQuaternion(this.quat);
    const speed = this.vel.length();

    // ---------------------------------------------------------------- suspension
    _F.set(0, -t.gravity * MASS, 0); _T.set(0, 0, 0); _nAvg.set(0, 0, 0);
    const hSpeed = Math.hypot(this.vel.x, this.vel.z);
    const skimV = t.skimSpeed / 3.6, share = t.gravity * MASS / 4;
    let contacts = 0, near = 0, bed = 0, wade = 0, skim = 0, skimming = 0;
    const counts = [0, 0, 0, 0, 0, 0, 0, 0];
    const reach = t.restLength + RADIUS;
    for (const wh of this.wheels) {
      _w.copy(wh.mount).applyQuaternion(this.quat).add(this.pos);
      const gh = W.heightAt(_w.x, _w.z, _w.y);                // the tyres always ride on the bed, even under water
      const wl = W.waterLevelAt(_w.x, _w.z);
      const wet = wl > gh;
      W.normalAt(_w.x, _w.z, _n, _w.y);
      const blocked = terrainWheel(W, wh, _w, _n, gh, t.restLength);
      const denom = blocked ? 0 : _up.dot(_n);
      const dist = denom > 0.25 ? ((_w.y - gh) * _n.y) / denom : 99;
      wh.prevComp = wh.comp; wh.bed = false; wh.plane = 0;
      if (dist < reach + 0.7) near++;
      if (dist < reach) {
        wh.contact = true; contacts++; bed++; wh.bed = true;
        wh.comp = Math.min(reach - dist, t.restLength);
        const sc = W.surfaceAt(_w.x, _w.z, _w.y);
        wh.surf = wet ? 5 : (sc === 5 ? 0 : sc); counts[wh.surf]++;          // dry pond bank counts as grass
        const cv = (wh.comp - wh.prevComp) / dt;
        const Fz = Math.max(0, t.springK * wh.comp + t.damping * cv);
        _r.copy(_w).addScaledVector(_up, -dist).sub(this.pos);
        wh.contactPoint.copy(_r).add(this.pos);
        _F.addScaledVector(_up, Fz);
        addTorque(_T, _r, _up, Fz);
        _nAvg.add(_n);
      } else { wh.contact = false; wh.comp = 0; }
      if (wet) {
        // tyre in the water (water.js): planing lift that stiffens with speed², and wading drag (below)
        if (!wh.bed) _r.copy(_w).addScaledVector(_up, -reach).sub(this.pos);    // hanging tyre's lowest point
        const depth = Math.min(wl - this.pos.y - _r.y, 2 * RADIUS);
        if (depth > 0) {
          const hold = planeHold(depth, hSpeed, skimV);
          _v.copy(this.ang).cross(_r).add(this.vel);                              // the tyre's own velocity
          const Fz = Math.max(0, share * (hold - planeDamp(hSpeed, skimV, t.gravity) * _v.y / t.gravity));
          _F.y += Fz; addTorque(_T, _r, _Y, Fz);
          wh.plane = planeGrip(hold);
          wade += depth / (2 * RADIUS) / 4; skim += 0.25;
          if (!wh.contact && wh.plane > 0) {                                      // skimming on this tyre
            wh.contact = true; contacts++; wh.surf = 5; counts[5]++; skimming++;
            wh.contactPoint.copy(_r).add(this.pos); wh.contactPoint.y = wl;
            _nAvg.add(_Y);
          }
        }
      }
    }
    this.contacts = contacts;
    this.grounded = contacts > 0;
    const firm = contacts >= 2;
    if (contacts) { let b = 0; for (let i = 1; i < 8; i++) if (counts[i] > counts[b]) b = i; this.surface = b; }
    let terrainY = 1;
    for (const wh of this.wheels) if (wh.bed) terrainY = Math.min(terrainY, wh.terrainY);
    const slopeGrip = terrainGrip(terrainY, this.surface);
    const rainGrip = wetGrip(W, this.surface), brakeGrip = wetBraking(W, this.surface);
    const grip = slopeGrip * rainGrip * GRIP[this.surface] * (this.typePhysics?.grip?.[this.surface] ?? 1) * (W.roofGrip?.() ?? 1);   // steep roofs slip
    if (contacts) _nAvg.normalize(); else _nAvg.set(0, 1, 0);
    if (bed >= 2) _F.addScaledVector(_nAvg, -t.downforce * speed * speed * MASS);

    // ---------------------------------------------------------------- water: the body floats, floods nose-first
    const wlC = W.waterLevelAt(this.pos.x, this.pos.z);
    this.waterDepth = Math.max(0, wlC - (this.pos.y - 0.35));
    let sub = 0;                                            // how much of the body is under water, 0..1
    const bw = this.typePhysics?.width ?? 1, bl = this.typePhysics?.length ?? 1;
    for (let i = 0; i < 4; i++) {
      const front = i & 2;
      _r.set((i & 1 ? BOX_H.x : -BOX_H.x) * bw, BOX_C.y - BOX_H.y, (BOX_C.z + (front ? BOX_H.z : -BOX_H.z)) * bl).applyQuaternion(this.quat);
      const f = Math.min(1, (W.waterLevelAt(this.pos.x + _r.x, this.pos.z + _r.z) - this.pos.y - _r.y) / FLOAT_H);
      if (!(f > 0)) continue;
      sub += f / 4;
      _v.copy(this.ang).cross(_r).add(this.vel);
      const Fz = share * f * (FLOAT * (1 - this.flood * (front ? 0.62 : 0.4)) - FLOAT_DAMP * _v.y / t.gravity);
      _F.y += Fz; addTorque(_T, _r, _Y, Fz);
    }
    const inWater = sub > 0 || wade > 0;
    if (inWater) {
      const c = MASS * (WADE * wade * skimRelief(hSpeed, skimV) + SKIM_DRAG * skim + (BODY_L + BODY_Q * hSpeed) * sub);
      _F.x -= this.vel.x * c; _F.z -= this.vel.z * c;
    }
    this.flood = Math.min(1, Math.max(0, this.flood + dt * floodRate(sub, FLOOD_RATE)));
    this.waterSub = sub; this.skimming = skimming >= 2;
    this.onWater = contacts > 0 && counts[5] >= 2;
    // how much the tyres drive: on the bed (less as the body floats), or planing on the water
    let drive = 0;
    const bg = bedGrip(sub);
    for (const wh of this.wheels) if (wh.contact) drive += Math.max(wh.bed ? bg : 0, wh.plane);

    // Original arcade air control includes automatic levelling and yaw steering.
    if (!realism.on && !this.grounded && this.airTime > 0.12 && !inWater) {
      _T.addScaledVector(_lt, (input.throttle - input.brake) * t.airControl * MASS * 0.35);
      _T.addScaledVector(_up, -input.steer * t.airControl * MASS * 0.8);
      _v.crossVectors(_up, _n.set(0, 1, 0));
      _T.addScaledVector(_v, t.airStabilize * MASS * 1.5);
      _w.copy(this.ang).addScaledVector(_up, -this.ang.dot(_up));
      _T.addScaledVector(_w, -t.airStabilize * MASS * 0.6);
    }

    // ---------------------------------------------------------------- integrate forces
    this.vel.addScaledVector(_F, dt / MASS);
    _q.copy(this.quat).invert();
    _v.copy(_T).applyQuaternion(_q);
    const Ix = MASS * (HALF.y ** 2 + HALF.z ** 2) / 3, Iy = MASS * (HALF.x ** 2 + HALF.z ** 2) / 3, Iz = MASS * (HALF.x ** 2 + HALF.y ** 2) / 3;
    _v.set(_v.x / Ix, _v.y / Iy, _v.z / Iz).applyQuaternion(this.quat);
    this.ang.addScaledVector(_v, dt);

    // Small pitch/roll corrections, no automatic levelling or yaw steering. Limit only
    // input's contribution: a crash can still spin faster than this. Combined accel ≤ 1.
    if (realism.on && !this.grounded && this.airTime > 0.12 && !inWater) {
      const pitch = THREE.MathUtils.clamp(input.throttle - input.brake, -1, 1) * 0.7;
      const roll = THREE.MathUtils.clamp(-input.steer, -1, 1) * 0.7;
      airNudge(this.ang, _lt, pitch, dt);
      airNudge(this.ang, _fw, roll, dt);
    }

    // ---------------------------------------------------------------- steering wheel
    const target = input.steer;
    const rate = (Math.sign(target) !== Math.sign(this.steer) || target === 0) ? t.steerRate * 1.6 : t.steerRate;
    this.steer += Math.sign(target - this.steer) * Math.min(Math.abs(target - this.steer), rate * dt);

    // ---------------------------------------------------------------- arcade driving (on the ground)
    if (drive > 0) {
      const lateralBefore = this.vel.dot(_lt); // tyre impulse only; suspension already supplies its own torque
      const k = drive / 4, n = _nAvg;
      _hp.copy(_fw).addScaledVector(n, -_fw.dot(n)).normalize();             // heading on the ground
      _vp.copy(this.vel).addScaledVector(n, -this.vel.dot(n));                // velocity on the ground
      const vPlane = _vp.length(), vf = _vp.dot(_hp), reversing = vf < -0.5;
      // signed slip: angle from velocity to heading (+ = heading is rotated toward the car's left)
      let beta = 0;
      if (vPlane > 2) {
        _v.copy(_vp).multiplyScalar((reversing ? -1 : 1) / vPlane);
        beta = Math.atan2(_c.crossVectors(_v, _hp).dot(n), _v.dot(_hp));
      }
      this.slipSigned = beta; this.slip = Math.abs(beta);

      // drift state
      if (!this.drifting && vf > 12 && ((input.handbrake && Math.abs(this.steer) > 0.2) || this.slip > 0.42 * rainGrip)) {
        this.drifting = true; this.driftDir = Math.sign(this.steer) || -Math.sign(beta) || 1;
      }
      if (this.drifting) {
        const counter = this.steer * this.driftDir < -0.2;
        if (!input.handbrake && this.slip < 0.15 && (counter || Math.abs(this.steer) < 0.3)) this.straightT += dt; else this.straightT = 0;
        if (this.straightT > 0.2 || vf < 6) { this.drifting = false; this.straightT = 0; }
      }

      // yaw: chase a target rotation rate
      const wCur = this.ang.dot(n);
      const absV = Math.max(Math.abs(vf), 0.5);
      const cap = t.cornerGrip * grip / absV;
      let wTarget;
      if (this.drifting) {
        // steering into the drift tightens it, counter-steer opens it up and straightens you out
        const dy = THREE.MathUtils.clamp(cap * 1.6, t.driftTurn, 2.6);
        wTarget = -(this.steer * 0.75 + this.driftDir * 0.25) * dy;
      } else {
        const kin = vf * Math.tan(this.steer * t.steerLock) / WHEELBASE;
        wTarget = -Math.sign(kin) * Math.min(Math.abs(kin), cap);
        if (input.handbrake && vf > 5) wTarget *= 1.5;
      }
      this.ang.addScaledVector(n, (wTarget - wCur) * Math.min(1, t.turnResponse * dt) * k);

      // grip: swing the velocity round to where the car points
      if (vPlane > 0.3) {
        let align = (this.drifting ? t.driftAlign : t.gripAlign) * grip * (input.handbrake ? 0.45 : 1);
        if (this.drifting && this.slip > t.driftMaxAngle / 57.3) align *= 4;      // cap the drift angle
        // proportional: the slide settles where rotation rate = align × slip angle
        let turn = beta * (1 - Math.exp(-align * dt));
        if (!this.drifting) { const cap = t.cornerGrip * grip * 1.15 / vPlane * dt; turn = Math.max(-cap, Math.min(cap, turn)); }
        _vp.applyAxisAngle(n, turn * k);
        _vp.multiplyScalar(1 - Math.min(0.5, t.driftSpeedLoss * Math.abs(Math.sin(beta)) * dt * k * (this.drifting ? 1 : 2)));
      }
      // static grip: tyres resist sliding sideways (e.g. gravity across a slope) unless you're drifting
      if (!this.drifting && terrainHold(terrainY)) {
        _c.crossVectors(n, _hp);                                   // car's left, on the ground
        const lat = _vp.dot(_c), lim = t.cornerGrip * grip * 1.2 * dt;
        _vp.addScaledVector(_c, -Math.max(-lim, Math.min(lim, lat)) * k);
      }
      // engine and brakes along the heading
      // engine limit set above topSpeed so that, against the drag at top speed (TOP_DRAG m/s², the same at any
      // setting because air drag scales with topSpeed), flat out on asphalt tops out right at topSpeed
      const vmax = t.topSpeed / 3.6 / Math.sqrt(Math.max(0.05, 1 - TOP_DRAG / t.accel));
      let a = 0;
      if (input.throttle > 0) {
        a = reversing ? t.brakeDecel * brakeGrip * input.throttle : input.throttle * t.accel * (this.typePhysics?.drive?.[this.surface] ?? 1) * Math.max(0, 1 - (vf / vmax) ** 2);
        if (this.drifting) a += t.driftBoost * this.slip;
      }
      if (input.brake > 0) {
        if (vf > 1) a -= t.brakeDecel * brakeGrip * input.brake;
        else if (vf > -11) a -= input.brake * 9;
      }
      if (input.handbrake) a -= Math.sign(vf) * Math.min(Math.abs(vf) / dt, 7 * brakeGrip);
      const coast = input.throttle || input.brake ? 0 : 1.2;
      // parked or crawling with no pedals: hold the car on a hill instead of rolling away
      if (terrainHold(terrainY) && !input.throttle && !input.brake && Math.abs(vf) < 2) a -= Math.sign(vf) * Math.min(Math.abs(vf) / dt, 9);
      a -= (DRAG[this.surface] + coast) * Math.sign(vf) * Math.min(1, Math.abs(vf));
      a *= slopeGrip;
      if (slopeGrip < 1) a = THREE.MathUtils.clamp(a, -t.gravity * 0.8 * slopeGrip, t.gravity * 0.8 * slopeGrip);
      // cornering scrubs a little speed; in a drift the engine pushes mostly along the slide
      a -= Math.abs(this.latAcc) * 0.06;
      if (this.drifting && vPlane > 1) {
        _v.copy(_vp).divideScalar(vPlane);
        _vp.addScaledVector(_v, a * dt * k * 0.75).addScaledVector(_hp, a * dt * k * 0.25);
      } else _vp.addScaledVector(_hp, a * dt * k);
      const vNormal = this.vel.dot(n);                    // read before overwriting (keeps gravity/suspension motion)
      this.vel.copy(_vp).addScaledVector(n, vNormal);
      if (realism.on) {
        // Lateral tyre load acts below the COM. Below static stability (g × half-track / h),
        // retain bump damping. Above it the springs unload the inside wheels and the car
        // can tip; neither speed nor steering alone triggers a canned rollover.
        const lateral = (this.vel.dot(_lt) - lateralBefore) / dt;
        const height = this.rollHeight(), halfTrack = Math.abs(this.wheels[0].mount.x);
        const threshold = t.gravity * halfTrack / height;
        const overload = Math.max(0, Math.abs(lateral) - threshold);
        if (bed >= 2 && !inWater && overload > 0) {
          this.ang.addScaledVector(_hp, lateral * height * MASS / Iz * dt);
        }
        const rollRate = this.ang.dot(_hp);
        this.ang.addScaledVector(_hp, -rollRate * Math.min(1, (overload > 0 || Math.abs(rollRate) > 2 ? 0.6 : 6) * dt));
      } else {
        // The arcade chassis stays flat through corners; mesh lean is cosmetic.
        this.ang.addScaledVector(_hp, -this.ang.dot(_hp) * Math.min(1, 6 * dt));
      }
    } else {
      this.slip = 0;
    }

    if (bed) terrainSlide(this, _nAvg, terrainY, dt);

    // ground snap: grounded last step, wheels just lifted, not a big launch -> pull back down
    if (!firm && this.wasGrounded && near >= 2 && this.vel.y < 7 && !inWater) this.vel.y -= t.snap * dt;
    if (!this.wasGrounded && firm && this.airTime > 0.3) this.landing = Math.min(1, -this._prevVel.y / 15);
    this.wasGrounded = firm;
    this.airTime = this.grounded || inWater ? 0 : this.airTime + dt;

    // air drag, scaled with topSpeed so a higher setting is reachable (same drag at the same fraction of top speed)
    this.vel.addScaledVector(this.vel, -0.0009 * (270 / t.topSpeed) ** 2 * speed * dt);
    this.ang.multiplyScalar(this.grounded ? 1 - 2.5 * dt : 1 - 0.2 * dt);
    if (sub > 0) this.ang.multiplyScalar(1 - Math.min(0.5, 2 * sub * dt));     // water damps rocking

    this.pos.addScaledVector(this.vel, dt);
    const am = this.ang.length();
    if (am > 1e-6) { _q.setFromAxisAngle(_v.copy(this.ang).divideScalar(am), am * dt); this.quat.premultiply(_q).normalize(); }

    if (!realism.on && _up.y < 0.3 && speed < 4 && sub < 0.3) this.stuck += dt; else this.stuck = 0;
    if (this.stuck > 1.0) { this.stuck = 0; this.reset(this.pos.x, this.pos.z, Math.atan2(_fw.x, _fw.z)); return; }
    // sunk (roof under for 3 s), or bogged (wheels on the bed, body deep in, not moving): back to the nearest bank
    this.underT = wlC > this.pos.y + ROOF ? this.underT + dt : 0;
    this.bogT = sub > 0.3 && bed >= 2 && hSpeed < 3 ? this.bogT + dt : 0;
    if (this.underT > UNDER_SECS || this.bogT > BOG_SECS) { this.toBank(); return; }

    this.hit = 0;
    W.collideBridges?.(this, dt);                // before the ground: past the rail there is no deck to stand on
    endTerrainStep(this);
    this.collideGround();
    this.collideTrees();
    this.collideBuildings();
    W.collideRaceBarriers?.(this, dt);
    this.keepInBounds();

    // accelerations in the car's frame (body lean, camera, sound)
    _v.copy(this.vel).sub(this._prevVel).divideScalar(dt);
    this.latAcc += (_v.dot(_lt) - this.latAcc) * Math.min(1, 8 * dt);
    this.lonAcc += (_v.dot(_fw) - this.lonAcc) * Math.min(1, 8 * dt);
    const fwdSpeed = this.vel.dot(_fw);
    for (const wh of this.wheels) wh.spin += fwdSpeed * dt / RADIUS * (input.handbrake && !wh.front ? 0 : 1);

    if (firm && _up.y > 0.8 && speed > 3 && !this.drifting && !this.onWater && !this.waterDepth && !inWater && !W.onRoof?.()) {
      const last = this.safe[this.safe.length - 1];
      if (!last || Math.hypot(last[0] - this.pos.x, last[1] - this.pos.z) > 6) {
        this.safe.push([this.pos.x, this.pos.z, Math.atan2(_fw.x, _fw.z)]); if (this.safe.length > 200) this.safe.shift();
      }
    }
  }

  collideGround() {
    const W = this.world;
    const width = this.typePhysics?.width ?? 1, length = this.typePhysics?.length ?? 1;
    let worst = 0, contacts = 0, supports = 0;
    _damageCenter.set(0, 0, 0);
    _supportCenter.set(0, 0, 0);
    for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
      _w.set((BOX_C.x + sx * BOX_H.x) * width, BOX_C.y + sy * BOX_H.y, (BOX_C.z + sz * BOX_H.z) * length).applyQuaternion(this.quat).add(this.pos);
      const pen = terrainLift(W, _w, W.heightAt(_w.x, _w.z, _w.y) - _w.y, this.t.restLength);
      if (pen > 0) {
        // Cosmetic contacts cover the whole touching face, including the roof on a
        // rollover. Average the touching face for the rigid-body impulse below.
        _damageCenter.add(_w); contacts++;
        W.normalAt(this.pos.x, this.pos.z, _damageNormal, this.pos.y);
        _damageArm.copy(_w).sub(this.pos);
        _damageVelocity.copy(this.ang).cross(_damageArm).add(this.vel);
        this.recordImpact?.(_w.x, _w.y, _w.z, _damageNormal.x, _damageNormal.y, _damageNormal.z, -_damageVelocity.dot(_damageNormal), 'ground');
      }
      // Only the first/deepest face bears the impulse. Counting all penetrated corners
      // in a fast landing would shift a side contact across the COM and self-right it.
      if (pen > 0 && pen > worst + 0.015) { _supportCenter.copy(_w); supports = 1; }
      else if (pen > 0 && pen >= worst - 0.015) { _supportCenter.add(_w); supports++; }
      if (pen > worst) { worst = pen; _r.copy(_w).sub(this.pos); }
    }
    if (worst > 0) {
      const upright = (realism.on ? _up : _v).set(0, 1, 0).applyQuaternion(this.quat).y;
      const bottoming = upright > 0.95 && this.wasGrounded;
      if (realism.on && !bottoming && supports > 1) _r.copy(_supportCenter).divideScalar(supports).sub(this.pos);
      W.normalAt(this.pos.x, this.pos.z, _n, this.pos.y);
      const contactX = this.pos.x + _r.x, contactY = this.pos.y + _r.y, contactZ = this.pos.z + _r.z;
      _v.copy(this.ang).cross(_r).add(this.vel);
      const vn = _v.dot(_n);
      if (contacts > 1) {
        _damageCenter.divideScalar(contacts);
        _damageArm.copy(_damageCenter).sub(this.pos);
        _damageVelocity.copy(this.ang).cross(_damageArm).add(this.vel);
        this.recordImpact?.(_damageCenter.x, _damageCenter.y, _damageCenter.z, _n.x, _n.y, _n.z, -_damageVelocity.dot(_n), 'ground');
      }
      this.recordImpact?.(contactX, contactY, contactZ, _n.x, _n.y, _n.z, -vn, 'ground');
      this.pos.addScaledVector(_n, worst);
      if (vn < 0) {
        if (realism.on && ((!bottoming && vn < -8) || upright < 0.3)) {
          const impulse = this.impactSpin(_r, _n, -vn * 1.1);
          this.vel.addScaledVector(_n, impulse);
          // Body sliding friction lets a wreck settle on its roof/side, without righting it.
          _v.copy(this.vel).addScaledVector(_n, -this.vel.dot(_n));
          const slide = _v.length();
          if (slide > 0) this.vel.addScaledVector(_v, -Math.min(1, impulse * 0.55 / slide));
          this.ang.multiplyScalar(0.98);
        } else {
          // Suspension bottoming and ordinary road bumps retain their soft response.
          this.vel.addScaledVector(_n, -vn * 1.1);
          this.ang.multiplyScalar(0.85);
          this.ang.addScaledVector(_v.crossVectors(_r, _n), -vn * 0.05);
        }
        this.hit = Math.max(this.hit, -vn * 0.5);
      }
    }
  }

  collideTrees() {
    const R = 1.15 * (this.typePhysics?.width ?? 1);
    for (const zo of [-1.4, 0, 1.4]) {
      _w.set(0, 0, zo * (this.typePhysics?.length ?? 1)).applyQuaternion(this.quat).add(this.pos);
      if (_w.y - this.world.heightAt(_w.x, _w.z, _w.y) > 14) continue;
      this.world.treesNear(_w.x, _w.z, R + 1.2, (tx, tz, tr, h, broad, id) => {
        const dx = _w.x - tx, dz = _w.z - tz, d = Math.hypot(dx, dz), min = R + tr;
        if (d < min && d > 1e-4) {
          const nx = dx / d, nz = dz / d, pen = min - d;
          this.recordImpact?.(tx + nx * tr, _w.y, tz + nz * tr, nx, 0, nz, -(this.vel.x * nx + this.vel.z * nz), 'tree');
          if (breakTrunk(this, id, h, this.vel.x * nx + this.vel.z * nz)) return;
          this.pos.x += nx * pen; this.pos.z += nz * pen; _w.x += nx * pen; _w.z += nz * pen;
          const vn = this.vel.x * nx + this.vel.z * nz;
          if (vn < 0) {
            this.vel.x -= nx * vn * 1.3; this.vel.z -= nz * vn * 1.3;
            this.vel.multiplyScalar(0.82);
            if (realism.on) {
              _impactNormal.set(nx, 0, nz);
              _impactArm.set(0, -this.rollHeight(), zo * (this.typePhysics?.length ?? 1));
              _impactArm.applyQuaternion(this.quat).addScaledVector(_impactNormal, -R);
              this.impactSpin(_impactArm, _impactNormal, -vn * 1.3);
            } else {
              this.ang.y += Math.sign(zo) * (nx * _fw.z - nz * _fw.x) * vn * 0.05;
            }
            this.hit = Math.max(this.hit, -vn); this.drifting = false;
          }
        }
      });
    }
  }

  // Keep roofs.js's linear wall response; add the lower body's contact lever here.
  collideBuildings() {
    const R = 1.5 * (this.typePhysics?.width ?? 1);
    for (const b of this.world.buildingsNear(this.pos.x, this.pos.z)) {
      _wallPos.copy(this.pos);
      const speed = collideBuilding(this, b, R);
      if (speed > 0) {
        this.drifting = false;
        if (realism.on) {
          _impactNormal.subVectors(this.pos, _wallPos).normalize();
          _impactArm.set(0, -this.rollHeight(), 0).applyQuaternion(this.quat).addScaledVector(_impactNormal, -R);
          this.impactSpin(_impactArm, _impactNormal, speed * 1.3);
        }
      }
    }
  }

  keepInBounds() {
    // edge of the map, or a tile that hasn't streamed in yet: bounce back
    const [x0, z0, x1, z1] = this.world.extent, m = 6;
    if (this.pos.x < x0 + m) { this.pos.x = x0 + m; this.vel.x = Math.abs(this.vel.x) * 0.3; }
    if (this.pos.x > x1 - m) { this.pos.x = x1 - m; this.vel.x = -Math.abs(this.vel.x) * 0.3; }
    if (this.pos.z < z0 + m) { this.pos.z = z0 + m; this.vel.z = Math.abs(this.vel.z) * 0.3; }
    if (this.pos.z > z1 - m) { this.pos.z = z1 - m; this.vel.z = -Math.abs(this.vel.z) * 0.3; }
    if (!this.world.loadedAt(this.pos.x, this.pos.z) && this._lastLoaded) {
      this.pos.x = this._lastLoaded[0]; this.pos.z = this._lastLoaded[1]; this.vel.x *= -0.3; this.vel.z *= -0.3;
    } else this._lastLoaded = [this.pos.x, this.pos.z];
  }

  wheelReach() { return this.t.restLength + (this.typePhysics?.radius ?? DEFAULT_RADIUS); }

  syncMesh(dt) {
    this.damage?.update();
    const m = this.mesh, ud = m.userData;
    const RADIUS = this.typePhysics?.radius ?? DEFAULT_RADIUS, lean = this.typePhysics?.lean ?? 1;
    m.position.copy(this.renderPos); m.quaternion.copy(this.renderQuat);
    // Drawn on the road where the car is drawn (without a world: from the springs). Each wheel mount's height over the
    // road, vertically (a remote puppet's mount from its model): the springs' compression is from the start of the
    // step, and past full travel (downforce outgrows the springs from ~450 km/h; hard landings) the chassis sinks below
    // the tyres' reach onto its ground box. Then the whole car is drawn that much higher, tyres on the road. Physics is
    // untouched.
    const W = this.world?.heightAt ? this.world : null, ref = this.renderPos.y + 1;
    _bu.set(0, 1, 0).applyQuaternion(this.renderQuat);
    const onRoad = W && _bu.y > 0.3;
    let rise = 0;
    if (onRoad) this.wheels.forEach((wh, i) => {
      const g = ud.wheels[i];
      _w.copy(wh.mount ?? _c.set(g.holder.position.x, g.restY + 0.3, g.holder.position.z));
      _w.applyQuaternion(this.renderQuat).add(this.renderPos);
      DIST[i] = (_w.y - W.heightAt(_w.x, _w.z, _w.y)) / _bu.y;
      rise = Math.max(rise, Math.min(RADIUS, RADIUS - DIST[i]));
    });
    m.position.addScaledVector(_bu, rise);
    // body lean: roll toward the outside of the turn, squat / dive with throttle and brake
    const roll = THREE.MathUtils.clamp(this.latAcc * 0.0045 * lean, -0.09 * lean, 0.09 * lean);
    const pitch = THREE.MathUtils.clamp(-this.lonAcc * 0.0028 * lean, -0.06 * lean, 0.06 * lean);
    ud.bodyPivot.rotation.z += (roll - ud.bodyPivot.rotation.z) * Math.min(1, dt * 10);
    ud.bodyPivot.rotation.x += (pitch - ud.bodyPivot.rotation.x) * Math.min(1, dt * 10);
    // each wheel's drop below its mount (a remote puppet keeps the springs as sent: only the rise above is from the road)
    let maxDrop = 0;
    this.wheels.forEach((wh, i) => {
      DROP[i] = onRoad && wh.mount ? Math.min(this.t.restLength, Math.max(0, DIST[i] + rise - RADIUS))
        : wh.contact ? (this.t.restLength - wh.comp) : this.t.restLength;
      maxDrop = Math.max(maxDrop, DROP[i]);
    });
    // ...but never into the road, nor an arch onto a tyre on it (bodyclearance.js)
    // (exactly, while landing or tumbling: moving fast along its own up, or far from upright), and lifted off the wheels
    // no further than the springs have left to extend (where downforce or a landing squashed them: what the lift is for),
    // or the type's small cap (a crest under the parked body): a bank beside the road meets the body's edge instead
    ud.bodyLift = keepBodyAboveGround(m, ud.bodyPivot, W ? (x, z) => W.heightAt(x, z, ref) : null, Math.abs(this.vel?.dot(_bu) ?? 0) > 4 || _bu.y < 0.9, dt,
      Math.max(this.t.restLength - maxDrop, bodyLiftCap(m)));
    this.wheels.forEach((wh, i) => {
      const g = ud.wheels[i], drop = DROP[i];
      g.holder.rotation.y = wh.front ? -this.steer * this.t.steerLock * 0.9 : 0;
      g.holder.position.y = drawnWheelY(m, i, g.restY + 0.3 - drop - (RADIUS - g.r));
      g.spin.rotation.x = wh.spin;
    });
    this.damage?.setDrawOffset(m.position, this.renderPos, this.renderQuat);
    ud.linkage?.update();      // a model's suspension arms follow its wheels (models/racecar.js)
  }
}

function addTorque(T, r, dir, mag) { T.x += (r.y * dir.z - r.z * dir.y) * mag; T.y += (r.z * dir.x - r.x * dir.z) * mag; T.z += (r.x * dir.y - r.y * dir.x) * mag; }
const _damageCenter = new THREE.Vector3(), _damageArm = new THREE.Vector3();
const _damageNormal = new THREE.Vector3(), _damageVelocity = new THREE.Vector3();
