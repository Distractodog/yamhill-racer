// The two trial looks (?town=a, ?town=b): every building of three towns and a farm tile. node tools/town_looks_test.mjs [tiles]
import assert from 'node:assert/strict';
import { loadTile } from './lib/disktile.mjs';
import { farmRoles, footprintMeshes, planFootprint, roadContext, streetGrid } from '../game/src/townmodel.js';
import { setTownLook } from '../game/src/townlooks.js';
import { planBuilding } from '../game/src/townbuild.js';

const bytes = g => JSON.stringify([...g.attributes.position.array.slice(0, 600), ...g.attributes.color.array.slice(0, 600), g.index.count]);
const shape = plan => JSON.stringify(plan.parts.map(({ pts, h, roof, doors }) => [pts, h, roof.type, roof.pitch, roof.parapet, doors.map(d => d.edge)]));
for (const name of process.argv.length > 2 ? process.argv.slice(2) : ['10_-6', '2_1', '-2_2', '7_1']) {
  const td = await loadTile(name), roads = roadContext(td.renderRoads), street = streetGrid(td.renderRoads), roles = farmRoles(td.buildings, street);
  for (const look of ['now', 'a', 'b']) {
    setTownLook(look); let near = 0, far = 0, n = 0, lit = 0, reach = 0; const at = performance.now();
    for (const b of td.buildings) {
      if (b.campusPart || b.landmarkPart || !(b.pts?.length > 2)) continue;
      const plan = planFootprint(b, roads), g = footprintMeshes(plan, td.terrainAt, street, roles.get(b));
      assert(g, `${name} ${look}: no mesh for ${plan.kind} at ${b.pts[0]}`);
      near += g.near.index.count / 3; far += g.far.index.count / 3; n++; lit += g.near.attributes.nightStart.array.some(v => v > 0);
      if (look === 'now') continue;
      assert.equal(shape(plan), shape(planBuilding(b, { roads })), 'the look must not change what can be hit');
      for (const m of [g.near, g.far]) {
        for (const k of ['position', 'color', 'normal']) assert(m.attributes[k].array.every(Number.isFinite), `${name} ${look}: bad ${k} at ${b.pts[0]}`);
        const p = m.attributes.position.array, xs = b.pts.map(q => q[0]), zs = b.pts.map(q => q[1]), box = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
        for (let i = 0; i < p.length; i += 3) reach = Math.max(reach, box[0] - p[i], p[i] - box[1], box[2] - p[i + 2], p[i + 2] - box[3]);
      }
      if (n % 25 === 0) assert.equal(bytes(g.near), bytes(footprintMeshes(planFootprint(b, roads), td.terrainAt, street, roles.get(b)).near), 'the same building every time');
    }
    assert(reach < 3, `${name} ${look}: something stands ${reach.toFixed(2)} m outside its outline`);
    console.log(name, look, `${n} buildings, near ${Math.round(near / n)} far ${Math.round(far / n)} triangles each, ${lit} with lit windows, reaches ${reach.toFixed(2)} m out, ${Math.round(performance.now() - at)} ms`);
  }
}
console.log('PASS trial town looks: outlines, repeatability, finite meshes');
