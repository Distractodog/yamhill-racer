// Local-player fittings only. Lazily built per cached model; never added to Garage/thumbnail models.
import * as THREE from 'three';
import { insideLook } from './vehiclelook.js';
import { buildSportsInterior } from './sportsinterior.js';
import { seatIn } from './carseats.js';
import { insideFile } from './carinside.js';
import { buildFormulaInterior } from './formulainterior.js';
import { buildRaceInterior } from './raceinterior.js';
import { buildRallyInterior } from './rallyinterior.js';
import { buildMuscleInterior } from './muscleinterior.js';
import { buildClassicInterior } from './classicinterior.js';
import { buildTruckInterior } from './truckinterior.js';
import { buildTankInterior } from './tankinterior.js';
import { buildDirtInterior } from './dirtinterior.js';
import { buildSportBikeInterior } from './sportbikeinterior.js';

// types with a dashboard of their own (AGENTS.md "Fitting a vehicle"): builder(model.userData, body paint, model) → the parts below
const OWN = { 'car/sports': buildSportsInterior, 'car/race': buildRaceInterior, 'car/formula': buildFormulaInterior, 'car/rally': buildRallyInterior,
  'car/muscle': buildMuscleInterior, 'car/classic': buildClassicInterior, 'car/truck': buildTruckInterior, 'car/tank': buildTankInterior, 'bike/dirt': buildDirtInterior, 'bike/sport': buildSportBikeInterior };

// A type's own inside view: nothing of the body is cut away (its faces look outward, so the shell can't be seen from
// inside); only the parts it names (the driver figure) are hidden while you sit there. An open car whose driver is part of
// its one body mesh gives `cut(point, mesh)` instead: those faces are left out while you sit there. A bike gives `level`: how much of
// the lean your head takes back, as a rider's does.
function ownInterior(model, build, name) {
  const ud = model.userData, mount = ud.bodyPivot ?? ud.bars.parent; let paint = null;
  mount.traverse(o => { if (!paint && o.material?.userData.cosmeticRole === 'body') paint = o.material; });
  const place = seatIn(model), part = insideLook(name, () => build(place ? place.ud : ud, paint, model)), { group, eye, hidden, update, pitch } = part, masks = part.cut ? faceMasks(mount, mount, part.cut) : [], look = new THREE.Vector3(); let active = false;
  if (place) { place.at.to.decompose(group.position, group.quaternion, group.scale); if (part.shell?.length) group.add(...part.shell); }
  group.name = 'ground-interior'; group.userData.damageRigid = true; group.visible = false;
  group.traverse(o => { o.castShadow = !!part.casts && !o.material?.transparent; });
  return Object.assign(part, {
    mount, masks,
    setVisible(on) {
      if (on === active) return; active = on; group.visible = on;
      if (on) mount.add(group); else group.removeFromParent();
      for (const o of hidden) o.visible = !on;
      place?.show(on ? eye : null);
      for (const k of masks) k.mesh.geometry.setIndex(on ? k.filtered : k.original);
    },
    update(v, env) { if (active) update(v, env); },
    camera(camera) {
      camera.position.copy(eye); if (place) camera.position.applyMatrix4(place.at.to); camera.position.applyMatrix4(mount.matrixWorld);
      look.set(0, -Math.sin(pitch), Math.cos(pitch)).transformDirection(mount.matrixWorld);
      camera.up.set(0, 1, 0).transformDirection(mount.matrixWorld); if (part.level) camera.up.applyAxisAngle(look, -part.level * ud.lean.rotation.z); camera.lookAt(look.add(camera.position));
    },
  });
}

// The exteriors batch glass/roof/helmet faces with other parts. Swap only the triangle index;
// positions, paint bindings and damage buffers stay owned by the exterior. Restore on exit.
function faceMasks(parent, frame, remove) {
  frame.updateWorldMatrix(true, true);
  const inverse = frame.matrixWorld.clone().invert(), matrix = new THREE.Matrix4();
  const point = new THREE.Vector3(), centre = new THREE.Vector3(), masks = [];
  parent.traverse(o => {
    if (!o.isMesh || o.userData.damageRigid) return;
    const g = o.geometry, p = g.attributes.position, original = g.index, kept = [];
    matrix.multiplyMatrices(inverse, o.matrixWorld);
    const count = original?.count ?? p.count;
    for (let i = 0; i < count; i += 3) {
      centre.set(0, 0, 0);
      for (let j = 0; j < 3; j++) centre.add(point.fromBufferAttribute(p, original ? original.getX(i + j) : i + j).applyMatrix4(matrix));
      centre.multiplyScalar(1 / 3);
      if (!remove(centre, o)) for (let j = 0; j < 3; j++) kept.push(original ? original.getX(i + j) : i + j);
    }
    if (kept.length !== count) masks.push({ mesh: o, original, filtered: new THREE.Uint32BufferAttribute(kept, 1) });
  });
  return masks;
}

export function ensureGroundInterior(model, kind, type) {
  if (kind !== 'car' && kind !== 'bike') return null;
  const own = OWN[`${kind}/${type}`]; if (!own) return null;
  if (model.userData.interior) return model.userData.interior;
  const file = own.file ? insideFile(own.file) : null; if (own.file && !file) return null;      // (asked for; the caller tries again next frame)
  return model.userData.interior = ownInterior(model, file ? (ud, paint, m) => own(ud, paint, m, file) : own, `${kind}/${type}`);
}
