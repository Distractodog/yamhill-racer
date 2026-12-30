// First person while an aircraft crashes. The wreck tumbles (jet.js / heli.js stepWreck), and a camera bolted to its seat
// tumbled too: through the ground, into houses, with the burnt hull cut open by the near plane. Instead the hit is felt
// from the seat (the cabin held as it was, a short shake), then the camera glides out behind and above the wreck and stays
// steady until the respawn, which is in first person again at once. Only the drawing: the vehicle is read, never changed;
// the model's own pose is written again by syncMesh every frame.
import * as THREE from 'three';
import { roofSurfaceAt, solidTopAt } from './roofs.js';

export const HIT = .3;                           // s felt from the seat
const GLIDE = 1.5, BLEND = 1;                   // s: seat -> behind the wreck; held cabin -> the wreck's own tumbling pose
const BACK = 19, HIGH = 7;                       // m behind and above, times the type's chase scales
const CLEAR = .8;                                // m from the seat: now outside, the whole aircraft is drawn
const TURN = 2, CATCH = 45, CLIMB = 20;          // rad/s the view turns, m/s it may gain on the wreck, m/s up over a roof in its way
const LIFT = 26;                                 // m more, at most, to see over trees
const FOV = 68, ROOM = 1;                        // m kept from walls
const UP = new THREE.Vector3(0, 1, 0), AROUND = [[0, 0], [ROOM, 0], [-ROOM, 0], [0, ROOM], [0, -ROOM]];
const ease = t => { t = Math.min(1, Math.max(0, t)); return t * t * t * (t * (t * 6 - 15) + 10); };

// the few buildings with a corner within reach m, asked again every 8 m and when the world round here changes
function createNear(reach) {
  let near = [], nx = NaN, nz = NaN, tiles = -1, placed = -1;
  const buildings = (W, x, z) => {
    if (!(Math.hypot(x - nx, z - nz) < 8) || W.tiles?.size !== tiles || W.placedPiecesRevision !== placed) {
      nx = x; nz = z; tiles = W.tiles?.size; placed = W.placedPiecesRevision; near = [];
      for (const b of W.buildingsNear?.(x, z, 60) || []) if (b.pts?.some(p => Math.abs(p[0] - x) < reach && Math.abs(p[1] - z) < reach)) near.push(b);
    }
    return near;
  };
  buildings.reset = () => { near = []; nx = NaN; };
  return buildings;
}

// Cars and bikes stay in the seat when they roll over or fall, but the seat is bolted to the body: on its roof or side the
// eye of an open car or a bike came under the ground, or into the wall beside it. After the camera of a frame is placed the
// eye is moved the least that keeps it clear: up off the ground; out of a wall toward the vehicle, or up over a low one. It
// remembers nothing, so upright again it is the usual view at once. ground(x, z, y): terrain, roads and decks, no roofs.
export const EYE_ROOM = .12;                     // m; the near plane's corners are .1 m from the eye
const RING = [[0, 0], [EYE_ROOM, 0], [-EYE_ROOM, 0], [0, EYE_ROOM], [0, -EYE_ROOM]];
const seatBuildings = createNear(90);
export function keepSeatClear(camera, v, ground) {
  const p = camera.position, c = v.renderPos, W = v.world, ref = c.y + 1; if (!ground || !W) return;
  let low = -Infinity; for (const [x, z] of RING) low = Math.max(low, ground(p.x + x, p.z + z, ref));
  if (p.y < low + EYE_ROOM) p.y = low + EYE_ROOM;
  const near = seatBuildings(W, p.x, p.z); if (!near.length) return;
  const top = (x, z) => { let h = -Infinity; for (const b of near) if (b.pts?.length && !(p.y < b.bottom - EYE_ROOM)) for (const [ax, az] of RING) h = Math.max(h, solidTopAt(b, x + ax, z + az, W)); return h + EYE_ROOM; };
  const up = top(p.x, p.z) - p.y; if (!(up > 0)) return;
  const dx = c.x - p.x, dz = c.z - p.z, far = Math.hypot(dx, dz); let a = 0, b = 0;
  while (b < 1) { a = b; b = Math.min(1, b + .1); if (top(p.x + dx * b, p.z + dz * b) <= p.y) break; }
  if (top(p.x + dx * b, p.z + dz * b) > p.y || a * far > up) { p.y += up; return; }      // on its roof, or a low wall
  for (let i = 0; i < 7; i++) { const m = (a + b) / 2; if (top(p.x + dx * m, p.z + dz * m) > p.y) a = m; else b = m; }
  if (b * far > up) { p.y += up; return; }
  p.x += dx * b; p.z += dz * b;
  for (const [x, z] of RING) p.y = Math.max(p.y, ground(p.x + x, p.z + z, ref) + EYE_ROOM);
}

export function createCrashView(camera) {
  let who = null, mesh = null, seated = false, active = false, outside = false, held = false, start = 0, out = 0, landed = false, shake = false, lift = 0, gone = false;
  const eye = new THREE.Vector3(), turn = new THREE.Quaternion(), seat = new THREE.Vector3(), from = new THREE.Vector3(), anchor = new THREE.Vector3();
  const mark = new THREE.Vector3(), lastPos = new THREE.Vector3(), lastQuat = new THREE.Quaternion(), lastVel = new THREE.Vector3(), dir = new THREE.Vector3();
  const want = new THREE.Vector3(), step = new THREE.Vector3(), look = new THREE.Vector3(), goal = new THREE.Quaternion(), matrix = new THREE.Matrix4(), jolt = new THREE.Quaternion(), tilt = new THREE.Euler();
  const buildings = createNear(90);

  function solid(W, x, y, z) {                   // in a building, or in the slab of a bridge
    for (const b of buildings(W, x, z)) if (!(y < b.bottom - ROOM)) for (const [ax, az] of AROUND) if (y < roofSurfaceAt(b, x + ax, z + az, W) + ROOM) return true;
    const deck = W.heightAt(x, z);
    return y > deck - 1.5 && y < deck + ROOM && deck > W.heightAt(x, z, y - 2.5) + .5;
  }
  const under = (W, p) => { for (const b of buildings(W, p.x, p.z)) if (!(p.y < b.bottom) && p.y < roofSurfaceAt(b, p.x, p.z, W) - .5) return true; return false; };
  // how much higher the eye must be to stand clear of the trees round it and see past those on its side of the wreck
  let line = 0, share = 1, needed = 0;
  const tree = (x, z, r, h) => { if (h > 0) needed = Math.max(needed, (ground + h + 1.5 - line) / share); };
  let ground = 0;
  function overTrees(W, to) {
    needed = 0;
    for (share = 1; share > .4; share -= .2) {
      const x = mark.x + (to.x - mark.x) * share, z = mark.z + (to.z - mark.z) * share;
      ground = W.terrainAt?.(x, z) ?? 0; line = mark.y + (to.y - mark.y) * share; W.treesNear?.(x, z, 6, tree);
    }
    return Math.min(needed, LIFT);
  }
  // move the eye toward `to`: at most `reach` m, round nothing solid (wait and climb instead), over ground and water
  function go(W, to, reach, dt, room) {
    step.subVectors(to, eye); const d = step.length(); if (d > reach) step.multiplyScalar(reach / d);
    const x = eye.x + step.x, y = eye.y + step.y, z = eye.z + step.z, rise = eye.y + CLIMB * dt;
    if (!solid(W, x, y, z)) eye.set(x, y, z);
    else if (outside && !solid(W, x, Math.max(y, rise), z)) eye.set(x, Math.max(y, rise), z);
    else if (outside && !solid(W, eye.x, rise, eye.z)) eye.y = rise;
    else if (!solid(W, eye.x, y, eye.z)) eye.y = y;
    eye.y = Math.max(eye.y, Math.max(W.heightAt(eye.x, eye.z, eye.y), W.waterLevelAt?.(eye.x, eye.z) ?? -Infinity) + room);
  }
  function begin(v) {
    active = true; mesh = v.mesh; shake = seated; landed = gone = false; lift = 0; buildings.reset();
    anchor.copy(v.renderPos); mark.copy(anchor); eye.copy(camera.position); turn.copy(camera.quaternion);
    dir.copy(seated ? lastVel : look.set(0, 0, -1).applyQuaternion(turn)).setY(0);
    if (dir.length() < 5 && seated) dir.set(0, 0, 1).applyQuaternion(lastQuat).setY(0);
    if (dir.lengthSq() < .01) dir.set(0, 1, 0).applyQuaternion(turn).setY(0);
    dir.normalize();
    if (seated) {
      outside = false; held = true; seat.subVectors(eye, lastPos); mesh.userData.wreck?.(false);
      // the long nose of a jumbo is in the house before its middle touches the wall: back out the way it came
      const W = v.world; for (let i = 0; i < 80 && solid(W, eye.x, eye.y, eye.z); i++) eye.addScaledVector(dir, -.5);
      if (solid(W, eye.x, eye.y, eye.z)) for (let i = 0; i < 80 && solid(W, eye.x, eye.y, eye.z); i++) eye.y += .5;
    } else { outside = true; start = v.crashT; from.subVectors(eye, anchor); lastPos.copy(v.renderPos); }
  }
  function end() {
    if (!active) return;
    if (held && who?.mode === 'crashed' && who.mesh === mesh) mesh.userData.wreck?.(true);
    active = outside = held = seated = false; buildings.reset();
  }
  return {
    end,
    get active() { return active; },
    get outside() { return active && !held; },     // the seat is empty: cabin, dials and near plane as in the chase view
    // after syncMesh, before anything asks what the view is. first: the player's view is first person
    update(dt, v, first) {
      const crashed = v.mode === 'crashed' && !!v.world;
      if (active && (v !== who || v.mesh !== mesh || !crashed || !first)) end();
      if (!active && first && crashed) { if (v !== who || v.mesh !== mesh) seated = false; who = v; begin(v); }
      if (!active) {
        seated = first && v.kind === 'jet';
        if (seated) { who = v; mesh = v.mesh; lastPos.copy(v.renderPos); lastQuat.copy(v.renderQuat); lastVel.copy(v.vel); }
        return;
      }
      const W = v.world, p = v.renderPos, reach = p.distanceTo(lastPos) + CATCH * dt; lastPos.copy(p);
      // the anchor is the wreck, but it doesn't copy the hops after the first touch
      // and stays outside when the wreck goes through a wall
      if (!gone && !(gone = under(W, p))) mark.copy(p);
      landed ||= v.grounded; anchor.x = mark.x; anchor.z = mark.z;
      anchor.y = landed ? anchor.y + (mark.y - anchor.y) * (1 - Math.exp(-dt * (3 + Math.abs(mark.y - anchor.y) * .15))) : mark.y;
      if (!outside) {
        go(W, want.addVectors(p, seat), reach, dt, .6);
        if (v.crashT >= HIT) { start = v.crashT; from.subVectors(eye, anchor); outside = true; }
      } else {
        const t = (v.crashT - start) / GLIDE, k = ease(t), up = ease(t * 2.2), back = BACK * (v.cam?.chaseDistance ?? 1), high = HIGH * (v.cam?.chaseHeight ?? 1);
        want.set(from.x + (-dir.x * back - from.x) * k, from.y + (high - from.y) * up, from.z + (-dir.z * back - from.z) * k);
        if (held && want.distanceTo(from) > CLEAR) { held = false; out = v.crashT; mesh.userData.wreck?.(true); }
        want.add(anchor); lift += Math.max(0, overTrees(W, want) * k - lift) * (1 - Math.exp(-dt * 4)); want.y += lift;
        go(W, want, reach, dt, .6 + .6 * k);
        // ahead at first (the wreck is right under the eye), then the wreck
        look.set(mark.x, anchor.y + (mark.y - anchor.y) * .6 + 1, mark.z).addScaledVector(dir, 4 + 30 * (1 - k));
        goal.setFromRotationMatrix(matrix.lookAt(eye, look, UP));
        const angle = turn.angleTo(goal), most = TURN * dt * Math.min(1, (v.crashT - start) / .3 + .05);
        if (angle > 1e-5) turn.slerp(goal, Math.min(1 - Math.exp(-dt * 6), most / angle));
      }
      if (shake) {                                   // the cabin stays round the eye, then eases into the tumbling wreck
        const b = held ? 0 : ease((v.crashT - out) / BLEND);
        if (b < 1) {
          if (outside) want.addVectors(anchor, from); else want.copy(eye);
          mesh.position.lerpVectors(want.sub(seat), p, b); mesh.quaternion.slerpQuaternions(lastQuat, v.renderQuat, b); if (v.wreck) mesh.userData.breakup?.place(v.wreck); mesh.updateMatrixWorld(true);
        }
      }
    },
    // the camera of this frame; false: not crashing, or the player's view is another one. scale: Settings' camera shake
    place(dt, scale) {
      if (!active) return false;
      camera.position.copy(eye); camera.quaternion.copy(turn); camera.up.copy(UP);
      const t = who.crashT, a = shake ? scale * Math.exp(-t * 8) : 0;
      if (a > .004) {
        camera.position.x += Math.sin(t * 61) * .05 * a; camera.position.y += Math.sin(t * 47) * .05 * a;
        camera.quaternion.multiply(jolt.setFromEuler(tilt.set(Math.sin(t * 43) * .02 * a, 0, Math.sin(t * 37) * .015 * a)));
      }
      if (!held && Math.abs(camera.fov - FOV) > .01) { camera.fov += (FOV - camera.fov) * Math.min(1, dt * 3); camera.updateProjectionMatrix(); }
      return true;
    },
  };
}
