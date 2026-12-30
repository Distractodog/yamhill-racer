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

function fitSeat(ud,{eye,shorten}) {
  ud.cockpit.again?.();
  const first = ud.cockpit;
  // Keep the original cutaway in its own coordinates. Translate the entire cabin,
  // including the eye, once the player sits in the new body.
  ud.cockpit = { ...first, eye, build() {
    const cockpit = first.build();
    cockpit.eye = eye; cockpit.group.position.set(eye[2] || 0,eye[0],eye[1]);
    if (shorten) {
      // The trainer has a short cowling. Leave the dashboard and windscreen in place.
      const p = cockpit.cabin.shell.geometry.attributes.position;
      for (let i=0;i<p.count;i++) if (p.getZ(i)>1.25) p.setZ(i,1.25+(p.getZ(i)-1.25)*shorten);
      p.needsUpdate = true;
    }
    return cockpit;
  } };
}

function controls(ud,kit,bones) {
  const turns = kit.bones.map(({name,axis},i) => ({name, dir:vector(axis).normalize(), o:bones[i+1]}));
  // Retraction carries the axles and their steering forks with the strut. The
  // wheel spins are still the ones integrated at the game's three contact points.
  const gear = [], wheels = [];
  kit.bones.forEach(({name,wheel},i) => {
    const o = bones[i+1];
    if (name.startsWith('gear')) gear.push(o);
    if (!wheel) return;
    const [parent,index] = wheel;
    if (parent) {
      const leg = bones[1+kit.bones.findIndex(b => b.name === parent)];
      o.position.sub(leg.position); leg.add(o);
    }
    o.rotation.order = 'YXZ';
    wheels.push({o,index});
  });
  if (gear.length) ud.setGear = amount => {
    for (const leg of gear) leg.scale.set(1,Math.max(.001,amount),1);
  };
  const prop = ud.propeller;
  if (prop) {
    const {at} = kit.bones.find(b => b.name==='prop');
    prop.disc.position.fromArray(at);
    prop.disc.scale.setScalar(kit.fittings.propScale);
  }
  const fans = turns.some(b => b.name === 'fan0');
  let brake = 0, flap = 0, fan = 0;
  ud.setSpeedBrake = a => { brake = a; };
  ud.setFlaps = p => { flap = flapAngle(p); };
  ud.animate = (v,dt) => {
    if (prop) {
      prop.spin(v,dt || 0);
      // The larger disc now fills much of the windscreen at speed.
      prop.disc.material.opacity *= .38;
    }
    if (fans) fan = (fan + (v.mode === 'crashed' ? 0 : 6+v.throttle*72)*(dt || 0)) % (2*Math.PI);
    for (const {name,dir,o} of turns) {
      let angle;
      switch (name) {
        case 'flap1': case 'flap-1': angle = -flap - brake*.30; break;
        case 'roll1': angle = ud.aileronL.rotation.x + brake*.45 - (kit.fittings.flaperons ? flap*.6 : 0); break;
        case 'roll-1': angle = ud.aileronR.rotation.x + brake*.45 - (kit.fittings.flaperons ? flap*.6 : 0); break;
        case 'tail1': case 'tail-1': angle = ud.elevator.rotation.x - (kit.fittings.elevons ? flap*.6 : 0); break;
        case 'rudder1': case 'rudder-1': angle = ud.rudder.rotation.y; break;
        case 'prop':
          angle = prop.hub.rotation.z;
          o.scale.setScalar(prop.blades.visible ? 1 : .001);
          break;
        case 'fan0': case 'fan1': case 'fan2': case 'fan3': angle = fan; break;
        default: continue;
      }
      o.quaternion.setFromAxisAngle(dir,angle);
    }
    if (kit.fittings.gear) for (let i=0;i<ud.wheels.length;i++) ud.wheels[i].spin.rotation.x = v.wheels[i].spin;
    for (const {o,index} of wheels) {
      o.rotation.x = v.wheels[index].spin;
      if (!index) o.rotation.y = ud.noseWheel.rotation.y;
    }
  };
}

export function fitPlane(model,kit,lite) {
  const ud = model.userData, f = kit.fittings, hidden = seatBlockers.get(model);
  ud.breakup?.drop();
  fitSeat(ud,f);
  const keep = new Set([ud.flame,ud.propeller?.disc,ud.disc,ud.tailDisc]), roles = new Map(), gone = [];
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
  if (ud.mainRotor) {
    // Keep the existing throttle, blur and cyclic tilt animation for local and remote pilots.
    ud.mainRotor.position.copy(bones[1].position); ud.tailRotor.position.copy(bones[2].position);
    ud.head.add(bones[1]); ud.tailRotor.add(bones[2]);
    bones[1].position.setScalar(0); bones[2].position.setScalar(0);
    ud.disc.scale.setScalar(5.1/5); ud.tailDisc.scale.setScalar(.58/.72);
  } else controls(ud,kit,bones);
  if (ud.flame) {
    ud.flame.geometry.dispose(); ud.flame.geometry = view(kit.flame[+lite]);
    ud.flame.position.set(0,0,f.burners[2]);
  }
  ud.blob = f.blob; ud.tips = f.tips; ud.chaseScale = f.chase;
  if (f.wreckFit) {
    // The original break planes are in the smaller flight model's coordinates.
    const [x,y,z,cy,cz] = f.wreckFit;
    ud.wreckFit = new THREE.Matrix4().makeScale(x,y,z).setPosition(0,-cy*y,-cz*z);
  }
  ud.lights.nav = kit.nav;
  if (f.head) ud.lights.head = f.head.map(vector);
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
