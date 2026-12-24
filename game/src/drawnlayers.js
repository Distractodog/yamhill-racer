// Flat things drawn a few centimetres above the ground vehicles drive on: the soccer field and lanes, the jumps runway,
// the tennis courts, the plaza, painted lots. Tyre effects ask how much higher the drawn layer is, so that tracks lie on
// it and not under it. Read from the very triangles that are drawn. Physics never asks. Pure (no three.js).
const CELL = 2, HIGHEST = 0.8;                      // metres; what stands higher than this over the tyre is not a floor
const layers = new Map();                           // name → { x0, z0, x1, z1, nx, cells: [first index into T, …], T }

// positions: the floor's triangles in world space, not indexed; without lines painted a centimetre or two over it, which
// the tracks' own height clears. The same name again replaces it (its tile was rebuilt)
export function addDrawnLayer(name, P) {
  const T = [], L = { x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity };
  for (let i = 0; i < P.length; i += 9) {
    const ax = P[i], ay = P[i + 1], az = P[i + 2], ux = P[i + 3] - ax, uy = P[i + 4] - ay, uz = P[i + 5] - az;
    const vx = P[i + 6] - ax, vy = P[i + 7] - ay, vz = P[i + 8] - az;
    const area = uz * vx - ux * vz, slope = Math.hypot(uy * vz - uz * vy, ux * vy - uy * vx);
    if (Math.abs(area) < 1e-6 || slope > Math.abs(area) * 0.5) continue;                // upright
    T.push(ax, az, (uz * vy - uy * vz) / area, (uy * vx - ux * vy) / area, ay, ux, uz, vx, vz, area);   // y = ay + gx·dx + gz·dz
    L.x0 = Math.min(L.x0, ax, ax + ux, ax + vx); L.x1 = Math.max(L.x1, ax, ax + ux, ax + vx);
    L.z0 = Math.min(L.z0, az, az + uz, az + vz); L.z1 = Math.max(L.z1, az, az + uz, az + vz);
  }
  if (!T.length) { layers.delete(name); return; }
  L.T = Float64Array.from(T); L.nx = Math.floor((L.x1 - L.x0) / CELL) + 1;
  L.cells = Array.from({ length: L.nx * (Math.floor((L.z1 - L.z0) / CELL) + 1) }, () => []);
  for (let k = 0; k < T.length; k += 10) {
    const [ax, az, , , , ux, uz, vx, vz] = T.slice(k, k + 10), at = (v, o) => Math.floor((v - o) / CELL);
    for (let j = at(az + Math.min(0, uz, vz), L.z0); j <= at(az + Math.max(0, uz, vz), L.z0); j++)
      for (let i = at(ax + Math.min(0, ux, vx), L.x0); i <= at(ax + Math.max(0, ux, vx), L.x0); i++) L.cells[j * L.nx + i].push(k);
  }
  layers.set(name, L);
}

// how far above y (the ground under a tyre) the highest drawn layer is at (x, z); 0 where there is none
export function drawnLift(x, z, y) {
  let lift = 0;
  for (const L of layers.values()) {
    if (!(x >= L.x0 && x <= L.x1 && z >= L.z0 && z <= L.z1)) continue;
    for (const k of L.cells[Math.floor((z - L.z0) / CELL) * L.nx + Math.floor((x - L.x0) / CELL)]) {
      const T = L.T, dx = x - T[k], dz = z - T[k + 1], up = T[k + 4] + T[k + 2] * dx + T[k + 3] * dz - y;
      if (up <= lift || up > HIGHEST) continue;
      const a = (dz * T[k + 7] - dx * T[k + 8]) / T[k + 9], b = (dx * T[k + 6] - dz * T[k + 5]) / T[k + 9];   // inside the triangle?
      if (a >= -1e-6 && b >= -1e-6 && a + b <= 1 + 1e-6) lift = up;
    }
  }
  return lift;
}
