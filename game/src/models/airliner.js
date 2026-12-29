// Playable half-scale jumbo: 36 m long, 32 m span. +z nose, +x left.
import * as THREE from 'three';
import { wing, upright, mirrored, pair, merge, tube as skinTube, hoops, crease, sectionAt, clip, fan, geometry, SOFT, LAYER, ink, addLines, lampGlass } from './airparts.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { addCockpit } from './cockpit.js';
import { airlinerSeat } from './airlinercockpit.js';
import { speedBrakePanels } from '../speedbrakes.js';
import { flapPanels } from '../flaps.js';
import { fineParts } from './vehiclelook.js';

export const AIRLINER_AIRFRAME = {
  gear: [[0, 11], [2.3, -2], [-2.3, -2]], gearH: 3.2, wb: 13, poseK: 2 / 13,
  body: [[0, 0, 18], [0, .3, -18], [16, .2, -5], [-16, .2, -5], [0, 7, -15]],
  half: { x: 16, front: 18, back: -18 }, rotMax: .16, scrapeZ: -15,
  // Forgiving wings on narrow roads; trunks along the fuselage still collide.
  treeR: 1.5, treeZ: [-15, -10, -5, 0, 5, 10, 15], wing: 1.5, buildingR: 3,
  // Eye: height, forward, captain's lateral seat coordinate in the first-person deck.
  authV: 85, eye: [2.15, 13.5, .43], maxStepDistance: 2, fixedGear: false, airKmh: 950,
  chaseDistance: 2, chaseHeight: 2.8,
};

export function buildAirlinerModel() {
  const root = new THREE.Group(); root.name = 'jet-airliner';
  const mat = (color, role) => {
    const m = new THREE.MeshLambertMaterial({ color, flatShading: true, ...(role === 'trim' || role === 'glass' ? LAYER : null) });
    if (role && role !== 'glass') m.userData.cosmeticRole = role;
    return m;
  };
  const body = mat('#f2f2ee','body'), trim = mat('#1f5fae','trim'), dark = mat('#202a32'), mouth = mat('#202a32','glass'), glass = mat('#263e50','glass'), metal = mat('#899298','wheels');
  const add = (p,g,m,x=0,y=0,z=0) => { const o = new THREE.Mesh(g,m); o.position.set(x,y,z); o.castShadow=true; p.add(o); return o; };
  const box = (p,m,w,h,d,x,y,z) => add(p,new THREE.BoxGeometry(w,h,d),m,x,y,z);
  const pivot = (x=0,y=0,z=0,p=root) => { const g=new THREE.Group();g.position.set(x,y,z);p.add(g);return g; };
  const tube = (p,m,r1,r2,len,x,y,z,segments=10) =>
    add(p,new THREE.CylinderGeometry(r1,r2,len,segments).rotateX(Math.PI/2),m,x,y,z);
  // Fuselage sections [z, half width, bottom, top, widest height]: a blunt rounded nose set low, a flight deck above it
  // and an upper deck that runs back into the crown. Sixteen sides; the upper half is an ellipse up to the top.
  const BODY = [[17.97,.36,-.8,0,-.4],[17.72,.8,-1.2,.42,-.37],[17,1.2,-1.46,.9,-.28],[16.1,1.4,-1.56,1.24,-.16],[15.2,1.47,-1.57,1.5,-.09],
    [14.45,1.55,-1.6,2.12,-.03],[13.5,1.59,-1.6,2.42,0],[11.5,1.6,-1.6,2.52,0],[8.6,1.6,-1.6,2.46,0],[6.2,1.6,-1.6,2.04,0],[4,1.6,-1.6,1.68,0],
    [1.5,1.6,-1.6,1.6,0],[-9.5,1.6,-1.6,1.6,0],[-13.2,1.32,-1.05,1.56,.2],[-16.4,.7,-.12,1.2,.55],[-17.95,.2,.38,.86,.62]];
  const SIDES = 16, ring = ([z,w,b,t,m]) => Array.from({ length: SIDES }, (_, i) => {
    const a = i / SIDES * Math.PI * 2, y = Math.sin(a); return [w*Math.cos(a), m+(y>0?t-m:m-b)*y, z]; });
  const ringAt = z => ring(sectionAt(BODY, z));
  // Separate shell lets the cockpit hide occluding geometry without hiding the wings.
  const shell = pivot();
  add(shell,skinTube(BODY.map(ring)),body);
  // Glass and paint lying on the skin: side face k (0 = just above the widest line, on the left), across it from u0 to
  // u1, between z0 (front) and z1, cut at the sections and where the face bends so it follows the skin; both sides of the
  // aircraft. A panel line also says how far each point lies from its middle (airparts.js ink).
  const STOPS=BODY.map(s=>s[0]);
  const panel = (k,u0,u1,z0,z1,lift=.012,across=null) => {
    const zs=[z0,...STOPS.filter(z=>z<z0-.01&&z>z1+.01),z1], pos=[], ink=[], i=(k+SIDES)%SIDES, n=(k+.5)/SIDES*Math.PI*2;
    for (let j=1;j<zs.length;j++) {
      const mid=(zs[j-1]+zs[j])/2, bend=z=>crease(ringAt,STOPS,i,mid+(z-mid)*.99999);
      const at=([z,u]) => { const r=ringAt(z),{t,p}=bend(z),[a,b,s]=u<t?[r[i],p,u/t]:[p,r[(i+1)%SIDES],(u-t)/(1-t||1)];
        return [a[0]+(b[0]-a[0])*s+Math.cos(n)*lift, a[1]+(b[1]-a[1])*s+Math.sin(n)*lift, z]; };
      const box=[[zs[j-1],u0],[zs[j],u0],[zs[j],u1],[zs[j-1],u1]], side=([z,u])=>u-bend(z).t;
      for (const part of bend(mid).deepest<.003?[box]:[clip(box,side),clip(box,p=>-side(p))]) fan(part,(...t)=>{ for (const p of t) { pos.push(...at(p)); if (across) ink.push(...across(p)); } });
    }
    return pair(geometry(pos,across&&ink));
  };
  const hoopLine=(k,u0,u1,z,w)=>panel(k,u0,u1,z+w/2+SOFT,z-w/2-SOFT,.02,p=>[p[0]-z,w/2]);
  const longLine=(k,u,z0,z1,w)=>{ const r=ringAt((z0+z1)/2),a=r[k],b=r[k+1],m=Math.hypot(b[0]-a[0],b[1]-a[1]),s=(w/2+SOFT)/m; return panel(k,u-s,u+s,z0,z1,.02,p=>[(p[1]-u)*m,w/2]); };
  const doors=[12.6,3.4,-8.6], deck=[];
  for (let z=11.6;z>-10.4;z-=.98) if (doors.every(d=>Math.abs(z-d)>.75)) deck.push(panel(0,.42,.84,z+.17,z-.17));
  for (let z=12;z>7.6;z-=.8) deck.push(panel(1,.55,.8,z+.15,z-.15));
  add(shell,merge(deck),glass);
  add(shell,panel(-1,.45,.95,15.1,-13.1,.01),trim); add(shell,panel(0,.03,.2,14.9,-13.1,.01),trim);     // cheat lines under the windows
  const lines=ink(0x39424a,{opacity:.6,near:34,far:75});
  // doors as outlines, and the fuselage joints
  const doorLines=doors.flatMap(z=>[hoopLine(0,.1,1,z+.395,.05),hoopLine(0,.1,1,z-.395,.05),longLine(0,.975,z+.42,z-.42,.031),longLine(0,.125,z+.42,z-.42,.031)]);
  addLines(shell,[...doorLines,hoops(ringAt,[15.9,6.9,-1.2,-9.6,-14.2],.05,{lift:.014,sections:BODY})],lines);
  // Flight-deck windows: two panes ahead and two round each side, on the slope between nose and upper deck.
  const canopy = pivot();
  add(canopy,merge([panel(3,.08,.93,15.12,14.52,.02),panel(2,.06,.94,15.1,14.52,.02),panel(2,.12,.94,14.4,13.86,.02),panel(1,.62,.96,15.02,14.5,.02)]),glass);
  const elevator = pivot(0,.65,-14), rudder = pivot(0,1,-13);
  const aileronL=pivot(12,0,-5), aileronR=pivot(-12,0,-5);
  const sym={symmetric:true};
  const W=wing([[1.2,4,-3.674,.42,.12],[8,.003,-4.742,.26,.15],[15.4,-4.35,-5.906,.1,.2],[16,-4.75,-5.98,.05,.2]]);
  const T=wing([[.4,1,-1.5,.15],[5.6,-1.8,-2.9,.07],[6,-2.12,-2.98,.035]],sym);
  const A=wing([[-1,-.17,-.66,.06,.2],[3,-.8,-1.2,.035,.2]],sym);
  addLines(root,[pair(W.lines({ribs:[3,6.6,8.8,12.2],spars:[.13,.68],from:1.7,to:15.4,width:.05}))],lines);
  for (const s of [-1,1]) {
    const half=g=>s>0?g.clone():mirrored(g);
    add(root,half(W.geometry),body);add(elevator,half(T.geometry),body);
    add(s>0?aileronL:aileronR,half(A.geometry),trim);
    for (const [x,z] of [[5.3,2],[10.3,-.6]]) {
      box(root,trim,.2,1.1,1.86,s*x,-.6,z-.45);
      tube(root,body,.8,.72,2.8,s*x,-1.35,z);
      tube(root,metal,.815,.815,.18,s*x,-1.35,z+1.42);
      tube(root,mouth,.68,.68,.02,s*x,-1.35,z+1.52);
      tube(root,metal,.42,.28,.65,s*x,-1.35,z-1.6);
      tube(root,dark,.26,.26,.02,s*x,-1.35,z-1.94);
      add(root,new THREE.ConeGeometry(.22,.45,8).rotateX(Math.PI/2),metal,s*x,-1.35,z+1.6);
    }
    box(root,metal,.34,.18,.12,s*2.2,-.12,3.43);
  }
  const fin=upright(wing([[-.4,.15,-4.7,.2],[0,0,-4.7,.2],[5.7,-2.565,-3.94,.08],[6,-2.9,-3.9,.04]],sym).geometry);
  add(rudder,fin,trim);
  const wheels=[], rolling=[];
  for (const [i,[x,z]] of AIRLINER_AIRFRAME.gear.entries()) {
    const leg=pivot(x,-1.3,z);box(leg,metal,.15,1.35,.15,0,-.65,0);
    const holder=pivot(0,-1.4,0,leg),spin=pivot(0,0,0,holder);
    // Main gear represents paired four-wheel bogies, nose gear a twin wheel.
    for (const dx of i ? [-.65,-.25,.25,.65] : [-.24,.24]) for (const dz of i ? [-.52,.52] : [0]) {
      const axle=pivot(dx,0,dz,spin);
      add(axle,new THREE.CylinderGeometry(.5,.5,.24,6).rotateZ(Math.PI/2).rotateX(Math.PI/6),dark);
      add(axle,new THREE.CylinderGeometry(.24,.24,.255,4).rotateZ(Math.PI/2),metal);
      rolling.push({axle,i});
    }
    wheels.push({leg,holder,spin,r:.5,front:i===0});
  }
  const setGear = k => {
    for (const w of wheels) { w.leg.scale.y = Math.max(.05,k); w.leg.visible = k > .06; }
  };
  const wreckMats = [body,trim], wreckColor = 0x34363a;
  let wrecked = false, paint = [];
  const wreck = on => {
    if (on && !wrecked) paint = wreckMats.map(m => m.color.getHex());
    if (on || wrecked) wreckMats.forEach((m,i) => m.color.setHex(on ? wreckColor : paint[i]));
    wrecked = on; canopy.visible = !on;
    root.scale.set(1, on ? .65 : 1, on ? .85 : 1);
  };
  // Merge static geometry per material/pivot; individual wheel pivots survive remote batching.
  const groups = []; root.traverse(o => { if (o.isGroup) groups.push(o); });
  for (const g of groups) {
    fineParts(g);
    const batches = new Map();
    for (const m of [...g.children]) if (m.isMesh && !m.material.transparent) {
      m.updateMatrix();
      const geo = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
      geo.deleteAttribute('uv');
      if (!batches.has(m.material)) batches.set(m.material, []);
      batches.get(m.material).push(geo); m.geometry.dispose(); g.remove(m);
    }
    for (const [m,parts] of batches) { add(g,mergeGeometries(parts),m); parts.forEach(p => p.dispose()); }
  }
  const setFlaps = flapPanels(root,trim,[{ x:3, y:0, z:-3.96, w:7, d:.9, k:-.157 }]);
  const setSpeedBrake = speedBrakePanels(root,trim,[-1,1].flatMap(s => [4,7,10].map(x => ({
    x:s*x, y:.48-x*.0245, z:.75-x*.44, w:2.1, d:.8, axis:'x', side:0, angle:1.1,
  }))));
  const nav={
    left:new THREE.Vector3(16.02,.02,-5.1), right:new THREE.Vector3(-16.02,.02,-5.1),
    tail:new THREE.Vector3(0,.62,-18), strobe:new THREE.Vector3(0,2.58,10),
  };
  lampGlass(root,nav,.09);
  root.userData = {
    setGear, setSpeedBrake, setFlaps, wheels, noseWheel:wheels[0].holder, elevator, rudder, aileronL, aileronR,
    canopy, wreck, wreckMats, wreckColor, blob:[32,36],
    animate(vehicle) { for (const w of rolling) w.axle.rotation.x = vehicle.wheels[w.i].spin; },
    lights: {
      head:[new THREE.Vector3(2.2,-.12,3.5),new THREE.Vector3(-2.2,-.12,3.5)], tail:[], nav, halo:1.7,
    },
  };
  addCockpit(root,{blockers:[shell],fit:airlinerSeat({hull:shell.children.find(o => o.material===body),trim})});
  return root;
}
