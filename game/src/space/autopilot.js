import * as THREE from 'three';

// Integral of the existing S brake: exponential down to 300 m/s, then 210 m/s².
export function stoppingDistance(speed) {
  return speed > 300 ? (speed - 300) / .7 + 300 * 300 / 420 : speed * speed / 420;
}

export function formatETA(metres, closing) {
  const seconds = Math.ceil(metres / closing);
  if (closing < 1 || !Number.isFinite(seconds) || seconds < 0 || seconds > 99 * 3600) return '—';
  const tail = `${String(Math.floor(seconds / 60) % 60).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`;
  return seconds >= 3600 ? `${Math.floor(seconds / 3600)}:${tail}` : `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
}

export class Autopilot {
  constructor() {
    this.descending = false; this.target = null; this.active = false; this.holding = false; this.obstacle = null;
    this.aimWaypoint = new THREE.Vector3(); this.offset = new THREE.Vector3(); this.aim = new THREE.Vector3();
    this.direction = new THREE.Vector3(); this.side = new THREE.Vector3();
    this.relative = new THREE.Vector3(); this.pose = new THREE.Quaternion();
    this.forward = new THREE.Vector3(0, 0, 1); this.up = new THREE.Vector3(0, 1, 0);
  }
  cancel() { this.active = this.holding = this.descending = false; this.obstacle = null; }
  setTarget(id) { if (id !== this.target) this.cancel(); this.target = id; }
  toggle(ship) {
    if (!ship.inSpace || ship.burning || ship.landedOn || ship.mode !== 'space' || !this.target) return false;
    if (this.active) this.cancel();
    else { this.cancel(); this.active = true; }
    return true;
  }
  step(ship, bodies, dt, input) {
    let body = null;
    for (const candidate of bodies) if (candidate.id === this.target) { body = candidate; break; }
    if (!body) { this.cancel(); return null; }
    if (this.descending && input.thr < 0 && !input.pitch && !input.roll && !input.yaw) {
      ship.spaceVel.setLength(30); return 0;
    }
    this.descending = false;
    if (input.manual || input.thr || input.pitch || input.roll || input.yaw) {
      if (this.holding && input.thr) {
        // W departs outward; S begins a slow descent from the parked position.
        this.direction.copy(this.offset).normalize();
        ship.quat.setFromUnitVectors(this.forward, this.direction);
        if (input.thr < 0 && body.kind !== 'star') {
          this.cancel(); this.descending = true;
          this.direction.negate(); ship.quat.setFromUnitVectors(this.forward, this.direction);
          ship.spaceVel.copy(this.direction).multiplyScalar(30);
          return 0;
        }
      }
      this.cancel(); return null;
    }
    if (this.holding) {
      // The ship's local frame carries the parked ship, including curved orbits.
      return 0;
    }
    if (!this.active) return null;
    const radius = body.radius * (body.kind === 'star' ? 10 : 3);
    const distance = ship.spacePos.distanceTo(body.pos), remaining = distance - radius;
    const speed = ship.spaceVel.length(), tolerance = radius * .1;
    if (Math.abs(remaining) <= tolerance && ship.velocityRelativeTo(body, this.relative).length() < 50) {
      this.offset.subVectors(ship.spacePos, body.pos);
      ship.spaceVel.set(0, 0, 0);
      this.direction.copy(this.offset).negate().normalize();
      ship.quat.setFromUnitVectors(this.forward, this.direction);
      this.active = false; this.holding = true; this.obstacle = null;
      ship.say(`Arrived at ${body.name} · S to descend, W to fly`, 4);
      return 0;
    }
    if (Math.abs(remaining) <= tolerance && !this.obstacle) {
      // Brake facing the planet even if the last step crossed the intended radius.
      this.direction.subVectors(body.pos, ship.spacePos).normalize();
      this.pose.setFromUnitVectors(this.forward, this.direction);
      ship.quat.rotateTowards(this.pose, dt);
      return -1;
    }
    this.direction.subVectors(ship.spacePos, body.pos).normalize();
    this.aim.copy(body.pos).addScaledVector(this.direction, radius);
    // Retain a waypoint until reached; recomputing its side each tick can oscillate.
    if (this.obstacle && ship.spacePos.distanceTo(this.aimWaypoint) < this.obstacle.radius * .3) this.obstacle = null;
    if (!this.obstacle) {
      this.direction.subVectors(this.aim, ship.spacePos);
      const length = this.direction.length(); this.direction.normalize();
      let nearest = Infinity;
      for (const other of bodies) {
        if (other === body) continue;
        const danger = other.radius * (other.kind === 'star' ? 3 : 1.2);
        this.relative.subVectors(other.pos, ship.spacePos);
        const along = this.relative.dot(this.direction);
        if (along <= 0 || along >= length || along >= nearest ||
            this.relative.addScaledVector(this.direction, -along).length() > danger * 1.5) continue;
        nearest = along; this.obstacle = other;
      }
      if (this.obstacle) {
        this.relative.subVectors(this.obstacle.pos, ship.spacePos);
        this.side.copy(this.direction).multiplyScalar(this.relative.dot(this.direction)).sub(this.relative);
        if (this.side.lengthSq() < 1) this.side.crossVectors(this.direction, Math.abs(this.direction.y) < .9 ? this.up : this.forward);
        const danger = this.obstacle.radius * (this.obstacle.kind === 'star' ? 3 : 1.2);
        this.aimWaypoint.copy(this.obstacle.pos).addScaledVector(this.side.normalize(), danger * 2);
      }
    }
    if (this.obstacle) this.aim.copy(this.aimWaypoint);
    this.direction.subVectors(this.aim, ship.spacePos);
    const gap = this.direction.length(); this.direction.normalize();
    this.pose.setFromUnitVectors(this.forward, this.direction);
    ship.quat.rotateTowards(this.pose, dt); // At most one radian per second.
    // Include a full next step and turning margin before committing to acceleration.
    const brake = stoppingDistance(speed) + speed * (dt * 2 + .15);
    const room = Math.max(0, gap - tolerance * .5);
    if (ship.quat.angleTo(this.pose) > .15) return -1;
    if (brake >= room) return -1;
    // Coast through the linear tail rather than repeatedly invoking W's 300 m/s floor.
    if (speed < 300 && room < 1000) return speed < 20 ? .01 : 0;
    return 1;
  }
}
