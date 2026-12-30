// Packed aircraft with rigid hinges (tools/look/import/airframe.mjs). Keep the flight model,
// its control pivots, and the hand-built first-person instrument panel and its working parts.
import * as THREE from 'three';
import { seatBlockers } from '../models/vehiclelook.js';
import { flapAngle } from '../flaps.js';
import { VehiclePaint } from './vehiclepaint.js';
import { navLamps } from './aircraftdetails.js';
import { flameGeometry } from './aircraft.js';
import { alike, drawn } from './realjet.js';
import { joined, withLight, lighter, view, quiet } from './realmodels.js';

const vector = p => new THREE.Vector3(...p);
export async function preparePlane(kit) {
  const { parts, fittings: f } = kit;
  kit.nav = Object.fromEntries(Object.entries(f.nav).map(([k,p]) => [k,vector(p)]));
  kit.shapes = [];
  for (const level of [0,1]) {
    const g = parts['fixed'+level];
    const lamps = drawn(k => navLamps(k,kit.nav,f.lamp || .05,!!level));
    parts['fixed'+level] = joined(g,alike(g,lamps));
  }
  for (const [key,near] of Object.entries(parts)) if (key.endsWith('0')) {
    const name = key.slice(0,-1), light = parts[name+'1'] || near, far = parts[name+'2'];
    kit.shapes.push({ name, near:withLight(near,light,...(far ? [far] : [])), light, far });
    await quiet();
  }
  if (f.burners) {
    const [x,y,,r,length] = f.burners;
    kit.flame = [false,true].map(lite => flameGeometry([[x,y,r,length],[-x,y,r,length]],lite));
  }
  return kit;
}

function fitSeat(ud,eye) {
  ud.cockpit.again?.();
  const first = ud.cockpit;
  // Keep the original cutaway in its own coordinates. Translate the entire cabin,
  // including the eye, once the player sits in the new body.
  ud.cockpit = { ...first, eye, build() {
    const cockpit = first.build();
    cockpit.eye = eye; cockpit.group.position.set(eye[2] || 0,eye[0],eye[1]);
    return cockpit;
  } };
}

function controls(ud,kit,bones) {
  const turns = kit.bones.map(({name,axis},i) => ({name, dir:vector(axis).normalize(), o:bones[i+1]}));
  let brake = 0, flap = 0;
  ud.setSpeedBrake = a => { brake = a; };
  ud.setFlaps = p => { flap = flapAngle(p); };
  ud.animate = v => {
    for (const {name,dir,o} of turns) {
      let angle;
      switch (name) {
        case 'flap1': case 'flap-1': angle = -flap - brake*.30; break;
        case 'roll1': angle = ud.aileronL.rotation.x + brake*.45; break;
        case 'roll-1': angle = ud.aileronR.rotation.x + brake*.45; break;
        case 'tail1': case 'tail-1': angle = ud.elevator.rotation.x; break;
        case 'rudder1': case 'rudder-1': angle = ud.rudder.rotation.y; break;
        default: continue;
      }
      o.quaternion.setFromAxisAngle(dir,angle);
    }
    for (let i=0;i<ud.wheels.length;i++) ud.wheels[i].spin.rotation.x = v.wheels[i].spin;
  };
}

export function fitPlane(model,kit,lite) {
  const ud = model.userData, f = kit.fittings, hidden = seatBlockers.get(model);
  ud.breakup?.drop();
  fitSeat(ud,f.eye);
  const keep = new Set([ud.flame]), roles = new Map(), gone = [];
  if (f.gear) ud.wheels.forEach((w,i) => {
    keep.add(w.leg);
    const [x,z] = f.gear[i]; w.leg.position.x = x; w.leg.position.z = z;
  });
  // Capture the same materials so a Garage paint binding made during the fetch stays live.
  model.traverse(o => { const role = o.material?.userData.cosmeticRole; if (role && !roles.has(role)) roles.set(role,o.material); });
  const walk = o => {
    if (keep.has(o) || /^(cabin-|vehicle-|cosmetic-|cockpit|wreck-)/.test(o.name)) return;
    if (o.isMesh) gone.push(o);
    for (const child of o.children) walk(child);
  };
  walk(model);
  for (const o of gone) { o.removeFromParent(); o.geometry.dispose(); }
  hidden.length = 0;
  const still = new THREE.Matrix4(), bones = [new THREE.Bone()], inverse = [still];
  model.add(bones[0]);
  for (const {name,at} of kit.bones) {
    const bone = new THREE.Bone(); bone.name = name; bone.position.fromArray(at); model.add(bone);
    bones.push(bone); inverse.push(new THREE.Matrix4().makeTranslation(-at[0],-at[1],-at[2]));
  }
  const skeleton = new THREE.Skeleton(bones,inverse);
  const plain = new VehiclePaint({ air:true, vertexColors:true, side:THREE.DoubleSide });
  ud.nearTriangles = 0;
  for (const {name,near,light,far} of kit.shapes) {
    const g = view(lite ? light : near);
    if (lite) g.userData.far = far || null;
    const material = roles.get(name.replace(/^seat /,'')) || plain;
    const mesh = new THREE.SkinnedMesh(g,material);
    mesh.name = 'skin-'+name; mesh.bind(skeleton,still);
    mesh.boundingSphere = g.boundingSphere.clone(); mesh.boundingSphere.radius *= 1.15;
    mesh.boundingBox = new THREE.Box3().setFromBufferAttribute(g.attributes.position);
    mesh.castShadow = mesh.receiveShadow = true;
    lighter(mesh,f.blob[1]*1.62); model.add(mesh);
    if (name.startsWith('seat ')) hidden.push(mesh);
    ud.nearTriangles += (g.userData.n || g.index.count)/3;
  }
  controls(ud,kit,bones);
  if (ud.flame) {
    ud.flame.geometry.dispose(); ud.flame.geometry = view(kit.flame[+lite]);
    ud.flame.position.set(0,0,f.burners[2]);
  }
  ud.blob = f.blob; ud.tips = f.tips; ud.chaseScale = f.chase;
  ud.lights.nav = kit.nav;
  if (f.guns) ud.guns = f.guns.map(vector);
  if (f.missiles) ud.missiles = f.missiles.map(vector);
  ud.decalPanels = f.panels; ud.decalSpots = []; ud.scuffPanels = f.panels;
  model.getObjectByName('cosmetic-scuffs')?.children.forEach((o,i) => {
    const p = f.panels[i]; if (!p) { o.visible = false; return; }
    o.position.fromArray(p,2); o.rotation.set(p[5],p[6] || 0,0);
    o.scale.set(p[0]/o.geometry.parameters.width,p[1]/o.geometry.parameters.height,1);
  });
  model.updateMatrixWorld(true);
}
