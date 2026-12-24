// Exercise the actual drawn seam in both axes and both strip orientations.
// A downward ray through the open sector must hit exactly one road face.
import assert from 'node:assert/strict';
import * as THREE from 'three';
import { prepRoad } from '../game/src/data.js';
import { buildRoads, roadJoin, drawnJunctions } from '../game/src/roads.js';
import { loadTile, tileNames } from './lib/disktile.mjs';

const material = new THREE.MeshBasicMaterial();
function check(a,b,r,i,s,j) {
  const join = roadJoin({...a,renderRoads:[r]}, {...b,renderRoads:[s]}, material);
  const v = join.geometry.attributes.position.array;
  assert(v.every(Number.isFinite));
  const strips = [r,s].map((t,k) => buildRoads(k ? b : a,material,[{r:t,a:0,b:t.n-1}]));
  const flip = !!i === !!j ? -1 : 1;
  const turn = (r.lx[i]*s.lz[j] - r.lz[i]*s.lx[j])*flip;
  const side = Math.sign(turn)*(i ? 1 : -1);
  let gaps = 0;
  for (const u of [.1,.4,.7,.9]) for (const f of [.09,.31,.6,.81,.92,.98]) {
    const k = f*side*r.hw;
    const ray = new THREE.Raycaster(new THREE.Vector3(
      r.x[i]+k*(u*r.lx[i]+(1-u)*flip*s.lx[j]), r.y[i]+5,
      r.z[i]+k*(u*r.lz[i]+(1-u)*flip*s.lz[j])), new THREE.Vector3(0,-1,0));
    // A very short strip on a bend can already cover part of this sector.
    if (ray.intersectObjects(strips).length) continue;
    gaps++;
    assert.equal(ray.intersectObject(join).length,1);
  }
  assert(gaps > 0, 'fixture must expose the ground without the join');
}
for (const vertical of [false,true]) for (const reverse of [false,true]) for (const bend of [-1,1]) {
  const road = pts => prepRoad({pts, kind:'asphalt', w:12, cls:'primary'},0);
  const r = road(vertical ? [[-10,0],[0,0]] : [[0,-10],[0,0]]);
  const pts = [[0,0], vertical ? [10,bend] : [bend,10]];
  const s = road(reverse ? pts.reverse() : pts);
  check({tx:0,tz:0},{tx:+vertical,tz:+!vertical,x0:0,z0:0},r,r.n-1,s,reverse ? s.n-1 : 0);
}
const names = tileNames();
for (const [x,z,tx,tz,vertical] of [[-15000,-109.88,-8,0,true], [-15000,-8697.07,-8,-4,true],
  [-17000,-8084.79,-9,-4,true], [482.88,-1000,0,-1,false], [19000,-10368.81,9,-5,true]]) {
  if (!names.includes(`${tx}_${tz}`)) continue;
  const a = await loadTile(`${tx}_${tz}`), b = await loadTile(`${tx + +vertical}_${tz + +!vertical}`);
  const end = t => {
    for (const r of t.renderRoads) for (const i of [0,r.n-1]) if (r.x[i]===x && r.z[i]===z) return [r,i];
    throw Error(`No road end at ${x},${z}`);
  };
  check(a,b,...end(a),...end(b));
  console.log('PASS',x,z);
}

// The snow-campus hairline is at an interior gravel strip / junction, not a tile cut.
const campus = await loadTile('0_0');
const entry = campus.renderJunctions.find(j => j.c[0] === -548.51 && j.c[1] === 441.24);
const original = structuredClone(entry);
const [aligned] = drawnJunctions(campus.renderRoads, [entry]);
const r = campus.renderRoads.find(r => r.x.includes(-544.04) && r.z.includes(440.27));
const i = r.x.indexOf(-544.04);
for (const o of [-r.hw, r.hw]) {
  const x = r.x[i] + r.lx[i]*o, z = r.z[i] + r.lz[i]*o, y = r.y[i] + r.c[i]*o;
  assert(aligned.ring.some(q => q[0] === x && q[1] === z && q[2] === y));
}
assert.deepEqual(entry, original);
console.log('PASS campus opening');
