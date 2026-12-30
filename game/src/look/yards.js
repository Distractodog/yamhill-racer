// Ground dressing is part of the existing block mesh. Neither the pavement nor
// the plants add a collision surface. Keep both versions on the same terrain.
import { inPoly } from '../campus.js';
import { shade } from '../campusmodel.js';
import { hash } from '../townbuild.js';
import { as } from './wallkinds.js';

const UP = [0, 1, 0], SLAB = as([.74, .72, .67], 11), ASPHALT = as([.44, .44, .43], 11);
const GREEN = [[.29, .38, .20], [.34, .43, .24], [.23, .35, .24], [.34, .40, .20], [.28, .37, .28]].map(c => as(c, 12));
const key = (x, z) => Math.floor(x / 32) * 65536 + Math.floor(z / 32);

// Keep paths out of neighbouring houses and wings of the same house. Index
// outlines once per tile, including the large ones occupying several cells.
export function yardSites(buildings) {
  const cells = new Map();
  for (const { pts } of buildings) {
    if (!pts?.length) continue;
    let x0 = Infinity, z0 = Infinity, x1 = -Infinity, z1 = -Infinity;
    for (const [x, z] of pts) { x0 = Math.min(x0, x); z0 = Math.min(z0, z); x1 = Math.max(x1, x); z1 = Math.max(z1, z); }
    for (let x = x0; x < x1 + 32; x += 32) for (let z = z0; z < z1 + 32; z += 32) {
      const k = key(x, z); if (!cells.has(k)) cells.set(k, []);
      cells.get(k).push(pts);
    }
  }
  return (x, z) => cells.get(key(x, z))?.some(pts => inPoly(pts, x, z));
}

function paving(c, w, s, half, drive) {
  if (!w.faces || w.gap > 20 || w.gap < 1.7) return;
  const { street, m } = c;
  // Find the two ends separately so the last slab follows an angled walk.
  function end(a) {
    let d = w.gap;
    for (let i = 0; i < 3; i++) {
      const [x, , z] = w.at(a, 0, d), gap = street(x, z).gap;
      d += gap;
      if (Math.abs(gap) < .1) break;
    }
    return d + .14;
  }
  const l = end(s - half), r = end(s + half), length = Math.max(l, r);
  if (Math.min(l, r) < 1.4 || length > 22 || Math.abs(l - r) > half * 1.8) return;
  const n = Math.ceil(length / (drive ? 1.9 : 1.42)), rows = [];
  for (let i = 0; i <= n; i++) {
    const row = [];
    for (const k of [-1, 1]) {
      const d = (k < 0 ? l : r) * i / n, p = w.at(s + k * half, 0, d);
      if (i && street.occupied?.(p[0], p[2])) return;
      const y = w.ground(p[0], p[2]);
      p[1] = i ? y + .052 : Math.max(y + .02, Math.min(y + .26, c.floor + .015));
      if (i && Math.abs(p[1] - rows[i - 1][row.length][1]) > .38 * length / n) return;
      row.push(p);
    }
    rows.push(row);
  }
  const asphalt = drive && c.r[14] > .74, col = asphalt ? ASPHALT : SLAB;
  for (let i = 0; i < n; i++) {
    const [a, b] = rows[i], [d, e] = rows[i + 1];
    m.quad(a, b, e, d, i % 2 && !asphalt ? shade(col, .97) : col, UP);
    if (c.fine && i && !asphalt) {
      const lip = p => [p[0] + w.e.ox * .026, p[1] + .008, p[2] + w.e.oz * .026];
      m.quad(a, b, lip(b), lip(a), shade(col, .58), UP);
    }
  }
  const mid = w.at(s, 0, length * .5);
  street.paving?.push(mid[0], mid[2], w.e.ox, w.e.oz, length * .5, half);
}

export function frontGarden(c, w, holes, kit) {
  if (!c.style || c.bare || !holes.length) return;
  // Leave the whole stoop and the garage mouth clear, even if the ground
  // was too steep for a path to the street.
  if (c.street.paving) for (const h of holes) {
    const deck = h.s1 - h.s0 < 2 && w.deck;
    const a = deck ? deck.a : h.s0, b = deck ? deck.b : h.s1;
    const depth = deck ? deck.depth + .5 : 1.3, mid = w.at((a + b) / 2, 0, depth / 2);
    c.street.paving.push(mid[0], mid[2], w.e.ox, w.e.oz, depth / 2, (b - a) / 2 + .15);
  }
  if (w.gap < 1.7) return;
  const spans = []; let a = .18;
  for (const h of [...holes].sort((a, b) => a.s0 - b.s0)) {
    const s = (h.s0 + h.s1) / 2, drive = h.s1 - h.s0 > 2;
    paving(c, w, s, drive ? (h.s1 - h.s0) / 2 + .24 : .63, drive);
    spans.push([a, h.s0 - .46]); a = h.s1 + .46;
  }
  spans.push([a, w.L - .18]);
  const rng = hash(w.e.p[0] + .4, w.e.p[1] - .5);
  for (const [start, stop] of spans) {
    if (stop - start < 1.05) continue;
    const n = Math.min(5, Math.max(1, Math.floor((stop - start) / (1.02 + .5 * rng())))), tone = GREEN[Math.floor(rng() * GREEN.length)];
    for (let i = 0; i < n; i++) {
      const s = start + (stop - start) * (i + .44 + .12 * rng()) / n, radius = .44 + rng() * .24;
      const d = (w.deck && s > w.deck.a - radius && s < w.deck.b + radius ? w.deck.depth : 0) + radius + .08 + rng() * .24;
      const h = (.57 + .39 * rng()) * (i === 0 && c.r[7] > .55 ? 1.55 : 1), col = shade(tone, .85 + rng() * .32);
      const p = w.at(s, 0, d);
      if (d + radius > w.gap - .25 || c.street.occupied?.(p[0], p[2]) || c.street(p[0], p[2]).gap < radius + .26) continue;
      p[1] = w.ground(p[0], p[2]);
      if (kit) kit.shrub(w, p, radius, h, col);
      else {
        const top = [p[0], p[1] + h, p[2]], ring = [];
        for (let k = 0; k < 5; k++) ring.push([p[0] + radius * Math.cos(k * 1.257), p[1] + .32 * h, p[2] + radius * Math.sin(k * 1.257)]);
        for (let k = 0; k < 5; k++) {
          const a = ring[k], b = ring[(k + 1) % 5];
          w.m.tri(a, b, top, col, UP); w.m.tri(b, a, [p[0], p[1] - .36, p[2]], shade(col, .68), [0,-1,0]);
        }
      }
    }
  }
}


// Drop a panel when its rail crosses the walking or driving line. Test
// projections on the two paving axes and on the normal to the rail.
export function clearGates(fences, blocks) {
  return fences.filter(({ x, z, yaw, span }) => {
    const ex = Math.cos(yaw), ez = -Math.sin(yaw), half = span / 2;
    for (const block of blocks) {
      if (Math.abs(x - block.cx) > 150 || Math.abs(z - block.cz) > 150) continue;
      const p = block.close.paving;
      for (let i = 0; i < p.length; i += 6) {
        const dx = x - p[i], dz = z - p[i + 1], u = p[i + 2], v = p[i + 3], l = p[i + 4] + .1, w = p[i + 5] + .1;
        const along = Math.abs(ex * u + ez * v), across = Math.abs(ex * v - ez * u);
        if (Math.abs(dx * u + dz * v) < l + half * along && Math.abs(dx * v - dz * u) < w + half * across
          && Math.abs(dx * ez - dz * ex) < l * across + w * along) return false;
      }
    }
    return true;
  });
}
