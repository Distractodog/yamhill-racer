// Road signs with a body, for the detailed look: round posts, plates of sheet metal with round corners, an edge and a
// back. The words, their sizes and places are those of signs.js, which calls this in the tile worker.
const arc = (x, y, r, a, b, n) => Array.from({ length: n + 1 }, (_, i) => { const t = (a + (b - a) * i / n) * Math.PI / 180; return [x + Math.cos(t) * r, y + Math.sin(t) * r]; });
const rounded = (x0, x1, y0, y1, r) => [...arc(x1 - r, y0 + r, r, -90, 0, 4), ...arc(x1 - r, y1 - r, r, 0, 90, 4), ...arc(x0 + r, y1 - r, r, 90, 180, 4), ...arc(x0 + r, y0 + r, r, 180, 270, 4)];

function face(m, line, z, colour, back = false) {
  let x = 0, y = 0; for (const p of line) { x += p[0] / line.length; y += p[1] / line.length; }
  line.forEach((p, i) => { const q = line[(i + 1) % line.length]; if (back) m.tri([x, y, z], [...q, z], [...p, z], colour, 0); else m.tri([x, y, z], [...p, z], [...q, z], colour, 0); });
}
function edge(m, line, z0, z1, colour) {
  line.forEach((p, i) => { const q = line[(i + 1) % line.length]; m.tri([...p, z0], [...q, z0], [...q, z1], colour, 0); m.tri([...p, z0], [...q, z1], [...p, z1], colour, 0); });
}
export function post(m, h, colour, r = .034) {
  const n = 12, ring = Array.from({ length: n }, (_, i) => { const a = i / n * Math.PI * 2; return [Math.cos(a) * r, Math.sin(a) * r]; });
  ring.forEach(([x, z], i) => { const [u, w] = ring[(i + 1) % n]; m.tri([x, -.4, z], [x, h, z], [u, h, w], colour, 0); m.tri([x, -.4, z], [u, h, w], [u, -.4, w], colour, 0); m.tri([0, h + .012, 0], [u, h, w], [x, h, z], colour, 0); });
}
const bolts = (m, ys, z, colour) => { for (const y of ys) { const c = arc(0, y, .016, 0, 315, 7); face(m, c, z + .008, colour); edge(m, c, z, z + .008, colour); } };
// a speed limit: black edge line set in from the rim of a white plate
export function speed(m, { POST, BACK, BLACK, WHITE }) {
  post(m, 2.77, POST); const out = rounded(-.45, .45, 1.65, 2.8, .055);
  face(m, out, .05, WHITE); face(m, out, .036, BACK, true); edge(m, out, .036, .05, BACK); face(m, rounded(-.432, .432, 1.668, 2.782, .045), .0575, BLACK); face(m, rounded(-.412, .412, 1.688, 2.762, .03), .065, WHITE); bolts(m, [1.735, 2.735], .065, BACK);
}
export function shield(m, y, { POST, BACK, BLACK, WHITE }) {
  post(m, 2.72, POST);
  const half = [[0, .47], [.12, .5], [.27, .55], [.4, .5], [.455, .38], [.5, .22], [.505, .04], [.45, -.17], [.34, -.33], [.19, -.46], [0, -.56]], line = [...half, ...half.slice(1, -1).reverse().map(([a, b]) => [-a, b])].reverse(), at = k => line.map(([a, b]) => [a * k, y + b * k]);
  face(m, at(1.12), .05, BLACK); face(m, at(1.12), .036, BACK, true); edge(m, at(1.12), .036, .05, BACK); face(m, at(1.03), .065, WHITE);
}
// a street's name: a blade read from both sides, on a cross piece over the post. turn: the frame is already the blade's
export function blade(m, w, y, turn, green, { POST, WHITE }) {
  const line = rounded(-w, w, y - .1, y + .33, .05);
  for (const flip of [0, Math.PI]) { turn(flip); face(m, line, .018, green); const rim = rounded(-w + .018, w - .018, y - .082, y + .312, .036), out = rounded(-w + .032, w - .032, y - .068, y + .298, .028); rim.forEach((p, i) => { const j = (i + 1) % rim.length; m.tri([...p, .026], [...rim[j], .026], [...out[j], .026], WHITE, 0); m.tri([...p, .026], [...out[j], .026], [...out[i], .026], WHITE, 0); }); if (!flip) edge(m, line, -.018, .018, POST); }
  turn(0); const foot = rounded(-.07, .07, y - .125, y - .07, .012); for (const [z, b] of [[.032, false], [-.032, true]]) face(m, foot, z, POST, b); edge(m, foot, -.032, .032, POST);
}
