// The plan of the grounds in front of the Main Building. What is drawn (campusgrounds.js, campusdeco.js) and what a vehicle
// hits (campus.js, data.js) both come from here. Pure data, no three.js.
// Coordinates: u metres east along the front, n metres out from the doors.
const at = [-531.85, 397.45], U = [0.8829, -0.4695], N = [0.4695, 0.8829];
export const ENTRANCE = { at, N, U };
export const toWorld = (u, n) => [at[0] + U[0] * u + N[0] * n, at[1] + U[1] * u + N[1] * n];
export const toPlan = ([x, z]) => [(x - at[0]) * U[0] + (z - at[1]) * U[1], (x - at[0]) * N[0] + (z - at[1]) * N[1]];

// a line beside another that runs east: positive = downhill of it, away from the building
export function beside(line, d) {
  return line.map((p, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)], L = Math.hypot(b[0] - a[0], b[1] - a[1]); return [p[0] - (b[1] - a[1]) / L * d, p[1] + (b[0] - a[0]) / L * d]; });
}
// the stretch from u0 to u1 of a line that runs east
export function between(line, u0, u1) {
  const cut = u => { const i = line.findIndex(p => p[0] >= u); if (i <= 0) return line[i < 0 ? line.length - 1 : 0]; const a = line[i - 1], b = line[i], t = (u - a[0]) / (b[0] - a[0]); return [u, a[1] + (b[1] - a[1]) * t]; };
  return [cut(u0), ...line.filter(p => p[0] > u0 + 0.3 && p[0] < u1 - 0.3), cut(u1)];
}
// The two drives below the front (map data, west to east), and from their middle to the edge of the paving
export const UPPER = [[-563, 426], [-557, 422], [-549, 420], [-541, 419], [-533, 418], [-526, 415], [-519, 412], [-512, 408], [-505, 404], [-497, 402], [-489, 401], [-481, 400], [-474, 400], [-466, 399], [-458, 399], [-450, 398.4], [-442, 398]].map(toPlan);
export const LOWER = [[-552, 443], [-544, 440], [-536, 438], [-529, 436], [-521, 433], [-514, 430], [-506, 427], [-499, 425], [-491, 423], [-483, 421], [-475, 419], [-468, 417], [-460, 416], [-452, 415], [-444, 413.6], [-436, 411.5]].map(toPlan);
export const EDGE = 2.95, WALK = 1.75;

// the steps down the bank between the drives, to Larson Hall: straight down the slope, so a tread is level from side to side.
// [u at the upper drive, u at the lower drive], half their width, and the rise they aim at
export const BANK_STEPS = { u: [50, 46.6], half: 1, rise: 0.15 };
// a point s metres down them and o metres to their side; `length` from drive to drive, `end(o, low)` where one side meets a drive
export const bankSteps = (() => {
  const [u0, u1] = BANK_STEPS.u, edge = (line, u, d) => between(line, u - 0.01, u)[0][1] + d;
  const n0 = edge(UPPER, u0, EDGE), n1 = edge(LOWER, u1, -EDGE), length = Math.hypot(u1 - u0, n1 - n0), d = [(u1 - u0) / length, (n1 - n0) / length];
  const at = (s, o = 0) => [u0 + d[0] * s + d[1] * o, n0 + d[1] * s - d[0] * o];
  const end = (o, low) => { let s = low ? length : 0; for (let k = 0; k < 8; k++) { const [u, n] = at(s, o); s += edge(low ? LOWER : UPPER, u, low ? -EDGE : EDGE) - n; } return s; };
  return { length, d, at, end };
})();

// the brick plaza: half its width, where it starts at the steps and where it meets the walk
export const PLAZA = { half: 3.62, from: 3.7, to: Math.min(...beside(between(UPPER, -4, 4), -(EDGE + WALK)).map(p => p[1])) + 0.4 };

// the steps to the doors, heights above the building's floor: a landing, then five treads between two low walls
export const STEPS = { half: 3.2, land: 0.84, rise: 0.165, go: 0.34, out: 2.1, treads: 5, wall: { a: 3.2, b: 3.8, n0: 0.6, n1: 4.25, h: 1.2 } };

// a raised bed each side of the plaza, heights above its rim: a curved wall, brick toward the plaza, a pier at the end
const inner = PLAZA.half + 0.02, reach = PLAZA.to - 1.3;
export const BED = {
  inner, n0: 1.4, n1: reach, rim: 0, soil: -0.12, brick: { w: 0.34, n0: 4.3, h: 0.2 }, pier: { u: inner + 0.3, n: reach + 0.1, r: 0.42, h: 0.43 },
  curve: Array.from({ length: 13 }, (_, i) => { const t = i / 12 * Math.PI / 2; return [inner + 9.7 * Math.sin(t), 1.4 + (reach - 1.4) * Math.cos(t)]; }),
  shrubs: [[7.5, 4.7, 1.75, 2.0], [11.0, 4.3, 1.45, 1.7], [8.0, 8.4, 1.55, 1.65], [10.3, 6.9, 1.05, 1.35]],      // [u, n, radius, height]; soft, like the other bushes on campus
};
// the clipped hedge along the east wing, right at the wall so nothing gets stuck behind it
export const HEDGE = { u0: 19.4, u1: 52.5, n: -5.5, w: 1.1, h: 0.85 };

// Trees of their own shape: firs west of the doors, upright leafy trees along the east wing. They join the tile's tree
// list (data.js), so they stop a vehicle, break and grow back like every other tree. [u, n, height, leafy]
export const PLANTED = [[-25, 0.5, 21, 0], [-30.5, 4.5, 24, 0], [-36, 0.8, 22, 0], [21.5, -2.9, 10.5, 1], [31.2, -2.8, 8.6, 1], [36.4, -2.8, 9.4, 1], [41.6, -2.8, 7.8, 1]];
export function withPlanted(trees, tx, tz) {
  if (tx || tz || globalThis.process?.env?.NO_CAMPUS) return trees;
  const all = new Float32Array(trees.length + PLANTED.length * 4); all.set(trees);
  PLANTED.forEach(([u, n, h, leafy], i) => all.set([...toWorld(u, n), h, leafy], trees.length + i * 4));
  return all;
}

// The Gym's canopy (world x, z): its middle at the wall, half its width, how far it stands out, heights above the floor
export const CANOPY = { x: -517.1, z: 202.05, half: 2.9, out: 3.5, under: 2.99, top: 3.51, post: 0.62, inset: 0.55 };

// ---- the same things as solids for campus.js
const FLAT = { type: 'flat', parapet: 0 }, BRICK = [0.74, 0.53, 0.37], TAN = [0.78, 0.68, 0.52], STONE = [0.90, 0.865, 0.785], LEAF = [0.25, 0.36, 0.18];
const block = (name, un, h, wall, top = wall, extra = {}) => ({ name, pts: un.map(p => toWorld(...p)), h, wall, roof: { ...FLAT, color: top }, win: null, ...extra });
const rect = (u0, u1, n0, n1) => [[u0, n0], [u1, n0], [u1, n1], [u0, n1]];
// `with`: the detailed model that already draws it (campusdeco.js); 'grounds' is drawn for every graphics level
export function gardenSolids(floorAt) {
  const S = STEPS, w = S.wall, out = S.out + S.treads * S.go, flip = (un, k) => un.map(([u, n]) => [u * k, n]);
  const cheeks = [-1, 1].map(k => flip(rect(w.a, w.b, 0, w.n1), k));      // (from the wall: the tower's pier stands where the drawn one ends)
  const steps = { name: 'Entrance steps', with: 'Main Building', osm: [], floorAt, dy: 0.3,
    phys: [rect(-S.half, S.half, 0, out), ...cheeks].map(un => un.map(p => toWorld(...p))),
    parts: [block('landing', rect(-S.half, S.half, 0, S.out), S.land, STONE),
      ...Array.from({ length: S.treads }, (_, i) => block('tread', rect(-S.half, S.half, S.out + i * S.go, S.out + (i + 1) * S.go), S.land - (i + 1) * S.rise, STONE)),
      ...cheeks.map(un => block('step wall', un, w.h, BRICK, STONE))] };
  const beds = [-1, 1].map(k => {
    const B = BED, p = B.pier, line = flip([...B.curve, [B.inner, B.n0]], k), pier = flip(rect(p.u - p.r, p.u + p.r, p.n - p.r, p.n + p.r), k);
    return { name: 'Entrance bed', with: 'grounds', osm: [], floorAt: toWorld(0, 2), dy: 0, phys: [line, pier].map(un => un.map(q => toWorld(...q))),
      parts: [block('bed', line, B.rim, TAN, LEAF), block('brick wall', flip(rect(B.inner, B.inner + B.brick.w, B.brick.n0, B.n1), k), B.brick.h, BRICK, STONE), block('pier', pier, p.h, BRICK, STONE)] };
  });
  const n = 8, step = (HEDGE.u1 - HEDGE.u0) / n;
  const hedge = { name: 'East wing hedge', with: 'grounds', follow: true, osm: [], floorAt: toWorld(HEDGE.u0, HEDGE.n), dy: 0,
    parts: Array.from({ length: n }, (_, i) => block('hedge', rect(HEDGE.u0 + i * step, HEDGE.u0 + (i + 1) * step, HEDGE.n - HEDGE.w / 2, HEDGE.n + HEDGE.w / 2), HEDGE.h, LEAF)) };
  return [steps, ...beds, hedge];
}
export function canopySolids(floorAt, dy) {
  const C = CANOPY, box = (x, z, half, d) => ({ c: [x, z], L: half * 2, W: d, a: 0 }), SAND = [0.83, 0.775, 0.65], RUST = [0.66, 0.31, 0.19], DARK = [0.27, 0.29, 0.31];
  const roof = box(C.x, C.z + C.out / 2, C.half, C.out);
  return [
    { name: 'Gym canopy posts', with: 'Gym', osm: [], floorAt, dy, parts: [-1, 1].map(k => ({ name: 'post', rect: box(C.x + k * (C.half - C.inset), C.z + C.out - C.inset, C.post / 2, C.post), h: C.under, wall: SAND, roof: { ...FLAT, color: SAND }, win: null })) },
    { name: 'Gym canopy', with: 'Gym', elevated: true, osm: [], floorAt, dy: dy + C.under, parts: [{ name: 'canopy', rect: roof, openWalls: true, h: C.top - C.under, wall: RUST, roof: { ...FLAT, color: DARK }, win: null,
      boxes: [{ ...roof, y0: 0, y1: C.top - C.under - 0.02, color: RUST }] }] },
  ];
}
