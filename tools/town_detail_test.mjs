// Both levels must agree on window layout, night lighting and opaque door panels.
import assert from 'node:assert/strict';
import { footprintMeshes, planFootprint, roadContext, townBlocks } from '../game/src/townmodel.js';

const house = x => ({ pts: [[x, 0], [x + 12, 0], [x + 12, 9], [x, 9]], h: 6 });
const homes = [house(-100), house(500), house(100), house(300), house(330)];
const blocks = townBlocks([...homes, { campusPart: true }, { landmarkPart: true }], { x: 250, z: 0 });
assert.deepEqual(blocks.map(b => b.cx), [300, 100, 500, -100]);
assert.deepEqual(blocks[0].buildings, homes.slice(3));

const roads = roadContext([]);
for (const home of homes) {
  const plan = planFootprint(home, roads);
  assert.equal(plan.kind, 'house');
  const { near, far } = footprintMeshes(plan, () => 0);
  // Project each opening onto its wall, ignoring the extra depth offset of the far copy.
  function openings(g) {
    const { position: p, normal: n, color: c, nightStart: light } = g.attributes;
    const result = [];
    for (let k = 0; k < g.index.count; k += 3) {
      const i = g.index.getX(k);
      if (Math.abs(n.getY(i)) > .01 || p.getY(i) < 0) continue;
      const axis = Math.abs(n.getX(i)) > .9 ? 2 : 0;
      const point = j => [p.getComponent(j, axis), p.getY(j)];
      const xy = [i, g.index.getX(k + 1), g.index.getX(k + 2)].map(point);
      if (Math.max(...xy.map(a => a[1])) > 6) continue;
      result.push(JSON.stringify([xy, n.getX(i), n.getZ(i), c.getX(i), c.getY(i), c.getZ(i), light.getX(i)]));
    }
    return result;
  }
  const close = new Set(openings(near)), distant = openings(far);
  assert(distant.length > 10 && far.attributes.nightStart.array.some(v => v > 0));
  const doors = distant.filter(face => {
    const ys = JSON.parse(face)[0].map(point => point[1]);
    return Math.min(...ys) === 0 && Math.abs(Math.max(...ys) - 2.12) < .001;
  });
  assert.equal(doors.length, 2, 'one flat front door');
  for (const face of distant) assert(close.has(face), 'far pane or door missing from detailed facade');
  assert(far.index.count < near.index.count / 2);
  near.dispose(); far.dispose();
}
console.log('PASS town block priority, shared openings, night thresholds and simplified geometry');
