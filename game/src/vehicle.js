// Shared vehicle interface. Every vehicle (car.js, bike.js, jet.js) has the same outside: pos / quat / vel / ang,
// renderPos / renderQuat (drawn between physics steps), mesh, step(dt, input) at 120 Hz, reset(x, z, yaw),
// resetToSafe(), syncMesh(dt), and a few read-outs other code uses (grounded, surface, airTime, hit, landing, slip,
// drifting, latAcc, lonAcc, wheels for tyre marks/dust). Physics reads the world only through heightAt / surfaceAt /
// normalAt / treesNear / buildingsNear / waterLevelAt (+ terrainAt / loadedAt / extent for bookkeeping).
// The car keeps its own (older) copies of the collision helpers so its handling is byte-for-byte unchanged.
import * as THREE from 'three';
import { breakTrunk } from './treebreak.js';
import { createVehicleWorld, collideBuilding } from './roofs.js';

const _v = new THREE.Vector3(), _w = new THREE.Vector3();

export class Vehicle {
  constructor(world, kind) {
    this.world = createVehicleWorld(world, this); this.kind = kind;
    this.pos = new THREE.Vector3(); this.quat = new THREE.Quaternion();
    this.vel = new THREE.Vector3(); this.ang = new THREE.Vector3();
    this.prevPos = new THREE.Vector3(); this.prevQuat = new THREE.Quaternion();
    this.renderPos = new THREE.Vector3(); this.renderQuat = new THREE.Quaternion();
    this.surface = 0; this.grounded = false; this.airTime = 0; this.contacts = 0;
    this.latAcc = 0; this.lonAcc = 0; this.hit = 0; this.landing = 0;
    this.slip = 0; this.slipSigned = 0; this.drifting = false; this.steer = 0;
    this.onWater = false; this.waterDepth = 0; this.stuck = 0;
    this.safe = []; this.wheels = [];
    this._prevVel = new THREE.Vector3();
    this.msg = ''; this.msgT = 0;
  }

  say(m, secs = 2.5) { this.msg = m; this.msgT = secs; }

  savePrev() { this.prevPos.copy(this.pos); this.prevQuat.copy(this.quat); }
  interpolate(alpha) {
    if (this.prevPos.distanceToSquared(this.pos) > 100 && this.vel.lengthSq() < 2500) this.savePrev();   // teleport, not speed
    this.renderPos.lerpVectors(this.prevPos, this.pos, alpha);
    this.renderQuat.slerpQuaternions(this.prevQuat, this.quat, alpha);
  }
  afterReset() { this.savePrev(); this.renderPos.copy(this.pos); this.renderQuat.copy(this.quat); this.hit = 0; this.landing = 0; }

  heading() { _v.set(0, 0, 1).applyQuaternion(this.quat); return Math.atan2(_v.x, _v.z); }

  resetToSafe() {
    const s = this.safe.length > 40 ? this.safe[this.safe.length - 40] : this.safe[0];
    if (s) this.reset(s[0], s[1], s[2]);
  }
  rememberSafe() {
    if (this.world.onRoof?.()) return;            // a roof is no place to respawn (R would put you inside the building)
    _v.set(0, 0, 1).applyQuaternion(this.quat);
    const last = this.safe[this.safe.length - 1];
    if (!last || Math.hypot(last[0] - this.pos.x, last[1] - this.pos.z) > 6) {
      // [x, z, yaw, y]: the height lets an aircraft respawn on this ground, not on a deck above it (airrespawn.js)
      this.safe.push([this.pos.x, this.pos.z, Math.atan2(_v.x, _v.z), this.pos.y]); if (this.safe.length > 200) this.safe.shift();
    }
  }

  // tree trunks as circles at a few points along the body; returns the hardest hit (m/s into the trunk)
  collideTrees(R, offsets, bounce = 1.3, keep = 0.82) {
    let worst = 0;
    for (const zo of offsets) {
      _w.set(0, 0, zo).applyQuaternion(this.quat).add(this.pos);
      if (_w.y - this.world.heightAt(_w.x, _w.z, _w.y) > 14) continue;
      this.world.treesNear(_w.x, _w.z, R + 1.2, (tx, tz, tr, h, broad, id) => {
        const dx = _w.x - tx, dz = _w.z - tz, d = Math.hypot(dx, dz), min = R + tr;
        if (d < min && d > 1e-4) {
          const nx = dx / d, nz = dz / d, pen = min - d;
          if (breakTrunk(this, id, h, this.vel.x * nx + this.vel.z * nz)) return;
          this.pos.x += nx * pen; this.pos.z += nz * pen; _w.x += nx * pen; _w.z += nz * pen;
          const vn = this.vel.x * nx + this.vel.z * nz;
          if (vn < 0) {
            this.vel.x -= nx * vn * bounce; this.vel.z -= nz * vn * bounce;
            this.vel.multiplyScalar(keep);
            this.hit = Math.max(this.hit, -vn); worst = Math.max(worst, -vn);
          }
        }
      });
    }
    return worst;
  }

  // building footprints (polygons) as walls up to their drawn roof (roofs.js); returns the hardest hit
  collideBuildings(R) {
    let worst = 0;
    for (const b of this.world.buildingsNear(this.pos.x, this.pos.z)) worst = Math.max(worst, collideBuilding(this, b, R));
    return worst;
  }

  // Aircraft slide along the widening map edge; ground vehicles retain the vertical bounce.
  keepInBounds(checkLoaded = true) {
    const [x0, z0, x1, z1] = this.world.extent, m = 6;
    if (this.kind === 'jet') {
      // Distance from the inset rectangle gives a 45-degree slope, rounded at corners.
      // Sample the edge, since heightAt outside the tile set has no terrain to query.
      const x = Math.max(x0 + m, Math.min(x1 - m, this.pos.x));
      const z = Math.max(z0 + m, Math.min(z1 - m, this.pos.z));
      const h = this.world.heightAt(x, z), altitude = Math.max(0, this.pos.y - h);
      const dx = this.pos.x - x, dz = this.pos.z - z, d = Math.hypot(dx, dz);
      if (d > altitude) {
        const nx = -dx / d, nz = -dz / d, push = (d - altitude) / 2;
        this.pos.x += nx * push; this.pos.z += nz * push; this.pos.y += push;
        // Inward/up normal is (nx, 1, nz)/sqrt(2). Preserve tangent momentum.
        const into = (this.vel.x * nx + this.vel.y + this.vel.z * nz) / 2;
        if (into < 0) {
          this.vel.x -= nx * into; this.vel.y -= into; this.vel.z -= nz * into;
          this.vel.multiplyScalar(0.999);   // per 120 Hz step: ~11%/s while pressed on the slope
        }
      }
      // Outside the rectangle is intentional flight; never snap back to a loaded tile.
      if (this.pos.x < x0 || this.pos.x > x1 || this.pos.z < z0 || this.pos.z > z1 || altitude >= 300) return;
    } else {
      if (this.pos.x < x0 + m) { this.pos.x = x0 + m; this.vel.x = Math.abs(this.vel.x) * 0.3; }
      if (this.pos.x > x1 - m) { this.pos.x = x1 - m; this.vel.x = -Math.abs(this.vel.x) * 0.3; }
      if (this.pos.z < z0 + m) { this.pos.z = z0 + m; this.vel.z = Math.abs(this.vel.z) * 0.3; }
      if (this.pos.z > z1 - m) { this.pos.z = z1 - m; this.vel.z = -Math.abs(this.vel.z) * 0.3; }
    }
    if (!checkLoaded) { if (this.world.loadedAt(this.pos.x, this.pos.z)) this._lastLoaded = [this.pos.x, this.pos.z]; return; }
    if (!this.world.loadedAt(this.pos.x, this.pos.z) && this._lastLoaded) {
      this.pos.x = this._lastLoaded[0]; this.pos.z = this._lastLoaded[1]; this.vel.x *= -0.3; this.vel.z *= -0.3;
    } else this._lastLoaded = [this.pos.x, this.pos.z];
  }

  // measured accelerations in the vehicle's frame (camera, sound, body lean)
  trackAccel(dt) {
    _v.copy(this.vel).sub(this._prevVel).divideScalar(dt);
    _w.set(1, 0, 0).applyQuaternion(this.quat);
    this.latAcc += (_v.dot(_w) - this.latAcc) * Math.min(1, 8 * dt);
    _w.set(0, 0, 1).applyQuaternion(this.quat);
    this.lonAcc += (_v.dot(_w) - this.lonAcc) * Math.min(1, 8 * dt);
  }
}

// a Proxy that always forwards to whichever vehicle is active, so modules that were handed "the car" once (challenges,
// pin guide, effects, audio) follow a vehicle switch without knowing about it
export function activeProxy(get) {
  return new Proxy({}, {
    get(_, k) { const v = get(), x = v[k]; return typeof x === 'function' ? x.bind(v) : x; },
    set(_, k, val) { get()[k] = val; return true; },
    has(_, k) { return k in get(); },
  });
}
