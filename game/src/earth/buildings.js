// Earth buildings in three switchable looks (?bstyle=A|B|C). Pure: no three.js, no DOM (cell worker + Node tests).
// A footprint from features.js ({ pts, h, minH, colour, seed, use, shop, worship }) becomes walls, an inferred roof
// and, per look, extras. The roof shape is not in the data: small houses (< 250 m², ≤ 3 storeys) in a residential or
// unknown setting get a gabled roof along their long axis (hipped when near square), churches a steep gable, the rest
// a flat roof behind a parapet; towers over 45 m a set-back crown. Colours: OSM colour first, else a palette by kind,
// picked by the building's seed (its OSM id) so it never changes between builds.
//   A "Clean": roofs, colours, window rows.  B "Detailed": window grids, shopfronts, doors, roof boxes, chimneys.
//   C "Stylised": the Yamhill town look made bolder: chunky overhanging roofs, coping, a strong palette, inset panes.
// Windows are not geometry: wall vertices carry wuv = (u in window bays round the building · 256: every wall holds a
// whole number of bays, so corners share vertices and no pane is cut; v in m above the base · 32),
// the colour's spare 4th byte a tag (pattern << 5 | 5 seed bits) and the normal's spare 4th byte how many storeys
// have windows; the material draws them and lights them at night (earthworld.js buildingMaterial).
export const BSTYLES = ['A', 'B', 'C'];
export const bstyleOf = s => (BSTYLES.includes(String(s || '').toUpperCase()) ? String(s).toUpperCase() : 'A');
export const FLOOR = 3.2, SHOP_H = 4;
export const WIN = { PLAIN: 0, ROWS: 1, GLASS_ROWS: 2, GRID: 3, GRID_SHOP: 4, GLASS: 5, INSET: 6, INSET_SHOP: 7 };

const lin = c => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
export const rgbOf = hex => [lin((hex >> 16 & 255) / 255), lin((hex >> 8 & 255) / 255), lin((hex & 255) / 255)];
const scale = (c, k) => c.map(v => Math.min(1, v * k));
const saturate = (c, k) => { const l = 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2]; return c.map(v => Math.min(1, Math.max(0, l + (v - l) * k))); };
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// sRGB hex palettes by kind; roofs pitched / flat
const PAL = {
  A: {
    house: [0xe8dcc0, 0xeeeae2, 0xe6d29a, 0xb8c4c8, 0xb6bf9c, 0xc9a982, 0xd9a58a, 0xf0e4d0],
    res: [0xd8cdb8, 0xc9b9a0, 0xe0d6c4, 0xb59a80, 0xa65f48, 0xe6dccb],
    com: [0x9ea3a8, 0xb8bcc0, 0x8c96a0, 0x7f8a96, 0xc8c2b8, 0x6f8aa3],
    ind: [0xa39e92, 0x8e8b84, 0xb0aa98, 0x7d8a8a, 0x9a8f7a],
    civic: [0xc9b79c, 0xb88a6a, 0xd8d0c0, 0xa86a50],
    church: [0xd9d2c3, 0xc2b8a3, 0xb8ab94],
    pitched: [0x5a5550, 0x6b4a3a, 0xa0533a, 0x4c5257, 0x7a6650, 0x8e4a35],
    flat: [0x6f6d6a, 0x85827c, 0x5e5f61, 0x9a968e, 0x77726a],
  },
  C: {
    house: [0xf2e2b8, 0xf4efe6, 0xe9b97a, 0x9cc3c9, 0xb9cf8f, 0xe59f86, 0xf3d36b],
    res: [0xe7d3ac, 0xd9b48a, 0xb8563f, 0xf0e8d8, 0x9fb6c2, 0xc98b5e],
    com: [0xb8563f, 0xd9cfbf, 0x8fa3b5, 0x5d7fa3, 0xc9b28a, 0x7b8f9e],
    ind: [0xb7ae96, 0x8fa0a0, 0xc2a56e, 0x9a8a78],
    civic: [0xd9b98c, 0xb8563f, 0xe8dcc4],
    church: [0xf0e8d8, 0xd9cdb4],
    pitched: [0xb5523b, 0x4a5a6e, 0x7a3f2e, 0x3f4a3c, 0x9c3f2c],
    flat: [0x6a6a70, 0x8a857c, 0x5a6066],
  },
};
PAL.B = PAL.A;
const TRIM = rgbOf(0xf1ece0), METAL = rgbOf(0xb9bcbe), VENT = rgbOf(0x7d8084), BRICK = rgbOf(0x8a4a3a), ROLLER = rgbOf(0x8c9094);
const DOORS = [0x5a3d2b, 0x2f4a5e, 0x6d2a2a, 0x2e4a33].map(rgbOf), AWNINGS = [0xa8322d, 0x2f6b45, 0x2b4c7e, 0xc9932e].map(rgbOf);
const NAMED = { white: 0xf2f2ee, black: 0x3a3a3a, grey: 0x9a9a9a, gray: 0x9a9a9a, silver: 0xc0c0c0, red: 0xa8503c,
  maroon: 0x803030, brown: 0x8a6a50, tan: 0xc8a880, beige: 0xd8c8a8, cream: 0xf0e6c8, yellow: 0xe0cc80, orange: 0xd89060,
  pink: 0xe0b0a8, blue: 0x7a90a8, green: 0x8aa080 };

// per look: roof pitch factor, parapet height, extras (doors, shopfront, roof boxes, chimneys), C's chunky parts
const LOOKS = {
  A: { pitch: 1, parapet: 0.45, extras: false, props: 0, chimney: 0, over: 0, slab: 0, coping: 0 },
  B: { pitch: 1, parapet: 0.6, extras: true, props: 3, chimney: 0.4, over: 0, slab: 0, coping: 0 },
  C: { pitch: 1.3, parapet: 0.9, extras: true, props: 2, chimney: 0.6, over: 0.6, slab: 0.3, coping: 0.35, awning: true },
};
// bay width per window pattern (m); a wall holds a whole number of bays
const BAY = [3, 3, 3, 2.7, 2.7, 1.6, 3, 3];

// colour hex string or name (OSM colour / building:colour) → sRGB int, or null
export function parseColour(s) {
  if (typeof s !== 'string') return null;
  s = s.trim().toLowerCase();
  if (s[0] === '#') {
    if (s.length === 4) s = '#' + s[1] + s[1] + s[2] + s[2] + s[3] + s[3];
    return /^#[0-9a-f]{6}$/.test(s) ? parseInt(s.slice(1), 16) : null;
  }
  return NAMED[s] ?? null;
}
// a stable 32-bit seed from an OSM id (or anything numeric) and a part number
export function seedOf(id, k = 0) {
  let h = Math.imul((id % 4294967296) >>> 0 ^ 0x2545f491, 0x9e3779b1) ^ Math.imul(Math.floor(id / 4294967296) + k * 977, 0x85ebca77);
  h = Math.imul(h ^ h >>> 15, 0x2c1b3c6d); h = Math.imul(h ^ h >>> 12, 0x297a2d39);
  return (h ^ h >>> 15) >>> 0;
}
const rnd = (seed, k) => seedOf(seed, k + 1) / 4294967296;

export function signedArea(r) {
  let a = 0; for (let i = 0, j = r.length - 1; i < r.length; j = i++) a += r[j][0] * r[i][1] - r[i][0] * r[j][1];
  return a / 2;
}
export function pointIn(P, x, z) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    if ((P[i][1] > z) !== (P[j][1] > z) && x < (P[j][0] - P[i][0]) * (z - P[i][1]) / (P[j][1] - P[i][1]) + P[i][0]) c = !c;
  }
  return c;
}
// oriented box: the smallest of the boxes along each edge (≤ 24 corners), else along the longest edge; a = long axis
export function obbOf(P) {
  const n = P.length; let best = null, longest = -1, li = 0;
  for (let i = 0; i < n; i++) { const L = Math.hypot(P[(i + 1) % n][0] - P[i][0], P[(i + 1) % n][1] - P[i][1]); if (L > longest) { longest = L; li = i; } }
  for (let i = 0; i < n; i++) {
    if (n > 24 && i !== li) continue;
    const ex = P[(i + 1) % n][0] - P[i][0], ez = P[(i + 1) % n][1] - P[i][1], L = Math.hypot(ex, ez);
    if (L < 1e-6) continue;
    const ax = ex / L, az = ez / L;
    let a0 = Infinity, a1 = -Infinity, p0 = Infinity, p1 = -Infinity;
    for (const [x, z] of P) { const a = x * ax + z * az, p = -x * az + z * ax; a0 = Math.min(a0, a); a1 = Math.max(a1, a); p0 = Math.min(p0, p); p1 = Math.max(p1, p); }
    if (!best || (a1 - a0) * (p1 - p0) < best.area) best = { area: (a1 - a0) * (p1 - p0), ax, az, a0, a1, p0, p1 };
  }
  if (!best) return { cx: P[0][0], cz: P[0][1], ax: 1, az: 0, L: 0, W: 0, fill: 0 };
  let { ax, az, a0, a1, p0, p1 } = best;
  const ca = (a0 + a1) / 2, cp = (p0 + p1) / 2;
  const cx = ca * ax - cp * az, cz = ca * az + cp * ax;
  let L = a1 - a0, W = p1 - p0;
  if (W > L) { [L, W] = [W, L]; [ax, az] = [-az, ax]; }
  return { cx, cz, ax, az, L, W, fill: Math.abs(signedArea(P)) / Math.max(1e-6, best.area) };
}

const IND = new Set(['industrial', 'railway', 'garages', 'quarry', 'landfill', 'military', 'brownfield']);
const COM = new Set(['commercial', 'retail']);
const CIVIC = new Set(['school', 'university', 'college', 'kindergarten', 'hospital', 'education', 'library', 'stadium']);
export function kindOf(b, area) {
  if (b.worship) return 'church';
  if (IND.has(b.use)) return 'ind';
  if (CIVIC.has(b.use)) return 'civic';
  if (b.shop || COM.has(b.use)) return 'com';
  if (area < 250 && b.h <= 12.5 && !((b.minH || 0) >= 2)) return 'house';
  if (!b.use && area > 2500 && b.h < 14) return 'ind';           // a big low shed with no setting
  if (b.h >= 30 && b.use !== 'residential') return 'com';         // an office tower
  return 'res';
}

// everything about a building that does not depend on where its cell is: kind, roof, colours, windows
export function planOf(b, style = 'A') {
  const look = LOOKS[style] || LOOKS.A, pal = PAL[style] || PAL.A, P = b.pts, n = P.length, seed = b.seed >>> 0;
  const r = k => rnd(seed, k), pick = (list, k) => list[Math.floor(r(k) * list.length)];
  const area = Math.abs(signedArea(P)), box = obbOf(P), kind = kindOf(b, area);
  let roof = { type: 'flat', rise: 0 };
  if (kind === 'house' && box.fill >= 0.6 && n <= 20 && box.W >= 3) {
    roof = { type: box.L / box.W < 1.25 || r(1) < 0.2 ? 'hip' : 'gable', rise: clamp(0.33 * box.W, 2, 3.5) * look.pitch };
  } else if (kind === 'church' && box.fill >= 0.7 && n <= 20 && b.h < 40 && box.W >= 4) {
    roof = { type: 'gable', rise: clamp(0.55 * box.W, 3, 10) };
  }
  const crown = roof.type === 'flat' && b.h > 45 && area > 150 && n <= 48 && !((b.minH || 0) >= 2);
  let wall = b.colour != null ? rgbOf(b.colour).map(v => clamp(v, 0.04, 0.8)) : rgbOf(pick(pal[kind], 2));
  if (style === 'C' && b.colour != null) wall = saturate(wall, 1.3);
  const roofCol = rgbOf(pick(roof.type === 'flat' ? pal.flat : pal.pitched, 3));
  const tall = kind === 'com' && b.h >= 30, shop = kind === 'com';
  const win = kind === 'ind' ? WIN.ROWS
    : style === 'A' ? (tall ? WIN.GLASS_ROWS : WIN.ROWS)
    : tall ? WIN.GLASS
    : style === 'B' ? (shop ? WIN.GRID_SHOP : WIN.GRID) : (shop ? WIN.INSET_SHOP : WIN.INSET);
  return { kind, area, box, roof, crown, wall, roofCol, win, tag: win << 5 | (seed & 31), seed, look, style };
}

// ------------------------------------------------------------------------------------------------ geometry
// polygon P offset inwards by d (mitred), or null when that would fold it
export function insetPoly(P, d) {
  const n = P.length, sg = signedArea(P) >= 0 ? 1 : -1, Q = [];
  const nrm = i => { const a = P[i], b = P[(i + 1) % n], ex = b[0] - a[0], ez = b[1] - a[1], L = Math.hypot(ex, ez) || 1; return [-sg * ez / L, sg * ex / L]; };   // inward
  for (let i = 0; i < n; i++) {
    const m1 = nrm((i + n - 1) % n), m2 = nrm(i), k = 1 + m1[0] * m2[0] + m1[1] * m2[1];
    if (k < 0.3) return null;
    Q.push([P[i][0] + d * (m1[0] + m2[0]) / k, P[i][1] + d * (m1[1] + m2[1]) / k]);
  }
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n, ex = P[j][0] - P[i][0], ez = P[j][1] - P[i][1], fx = Q[j][0] - Q[i][0], fz = Q[j][1] - Q[i][1];
    if (ex * fx + ez * fz <= 0.05 * (ex * ex + ez * ez)) return null;
  }
  const a = signedArea(Q) * sg;
  return a > 0.3 * Math.abs(signedArea(P)) ? Q : null;
}
// convex polygon split by the line nx·x + nz·z = d → [one side, other side] (either may be empty)
function split(poly, [nx, nz, d]) {
  const A = [], B = [], n = poly.length;
  for (let i = 0; i < n; i++) {
    const p = poly[i], q = poly[(i + 1) % n], sp = p[0] * nx + p[1] * nz - d, sq = q[0] * nx + q[1] * nz - d;
    if (sp >= 0) A.push(p); if (sp <= 0) B.push(p);
    if ((sp > 0 && sq < 0) || (sp < 0 && sq > 0)) { const t = sp / (sp - sq), x = [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]; A.push(x); B.push(x); }
  }
  return [A, B].filter(x => x.length >= 3);
}
// parameters t ∈ (0, 1) where segment a→b crosses the lines, sorted, with 0 and 1
function cuts(a, b, lines) {
  const ts = [0];
  for (const [nx, nz, d] of lines) {
    const sa = a[0] * nx + a[1] * nz - d, sb = b[0] * nx + b[1] * nz - d;
    if ((sa > 0 && sb < 0) || (sa < 0 && sb > 0)) { const t = sa / (sa - sb); if (t > 1e-4 && t < 1 - 1e-4) ts.push(t); }
  }
  ts.push(1);
  return ts.sort((x, y) => x - y);
}
const lerp = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
// storeys (counted from vBase) whose window head (0.72 of a storey up) stays 0.35 m under y
const storeysUnder = (y, vBase) => clamp(Math.floor((y - 0.35 - vBase - 0.72 * FLOOR) / FLOOR) + 1, 0, 127);

// Every building of a cell into mb (cellbuild.js meshBuffer with wall coordinates). parts: { b, base, top, hi } in
// world metres; ground(x, z): the drawn ground height (doors and awnings stand on it); positions relative to x0, z0.
export function buildingsMesh(mb, triangulate, parts, x0, z0, style = 'A', ground = null) {
  for (const part of parts) building(mb, triangulate, part, x0, z0, bstyleOf(style), ground);
}

function building(mb, triangulate, part, x0, z0, style, ground) {
  const b = part.b, plan = planOf(b, style), look = plan.look, r = k => rnd(plan.seed, k);
  const P = b.pts.map(([x, z]) => [x - x0, z - z0]), sg = signedArea(P) >= 0 ? 1 : -1, T = triangulate(P);
  const base = part.base, top = part.top, wall = plan.wall, inner = scale(wall, 0.72), tag = plan.tag;
  const box = { ...plan.box, cx: plan.box.cx - x0, cz: plan.box.cz - z0 };
  const groundAt = (x, z) => (ground ? ground(x + x0, z + z0) : base + 0.3);

  // one wall piece a→b from ya0/yb0 up to ya1/yb1; u0, u1 in bays along the wall; windows below ns storeys
  const wallPiece = (a, bb, ya0, yb0, ya1, yb1, rgb, t, ns, u0, u1, vBase, out = sg) => {
    const ex = bb[0] - a[0], ez = bb[1] - a[1], nx = out * ez, nz = -out * ex;
    const w = t >> 5 && ns > 0, p = (q, y, u) => (w ? [q[0], y, q[1], u * 256, (y - vBase) * 32, ns] : [q[0], y, q[1]]);
    const A = p(a, ya0, u0), B = p(bb, yb0, u1), C = p(bb, yb1, u1), D = p(a, ya1, u0);
    if (yb1 - yb0 > 1e-3) mb.tri(A, B, C, rgb, nx, 0, nz, w ? t : 0);
    if (ya1 - ya0 > 1e-3) mb.tri(A, C, D, rgb, nx, 0, nz, w ? t : 0);
  };
  const bays = (a, bb) => { const L = Math.hypot(bb[0] - a[0], bb[1] - a[1]); return L < 1.2 ? 0 : Math.max(1, Math.round(L / BAY[plan.win])); };
  const flatRoof = (Q, y, rgb) => {
    for (let i = 0; i < T.length; i += 3) mb.tri([Q[T[i]][0], y, Q[T[i]][1]], [Q[T[i + 1]][0], y, Q[T[i + 1]][1]], [Q[T[i + 2]][0], y, Q[T[i + 2]][1]], rgb, 0, 1, 0, 0);
  };
  // a flat-topped block on Q from y0 to y1 behind a parapet of height p (inner faces, C: a coping ring)
  const flatBlock = (Q, y0, y1, p, vBase) => {
    const ns = storeysUnder(y1, vBase), n = Q.length;
    for (let i = 0, j = n - 1, U = 0; i < n; j = i++) {
      const nb = bays(Q[j], Q[i]); U = U + nb > 255 ? 0 : U;
      wallPiece(Q[j], Q[i], y0, y0, y1 + p, y1 + p, wall, nb ? tag : 0, ns, U, U + nb, vBase); U += nb;
    }
    const cope = p > 0 && look.coping ? insetPoly(Q, look.coping) : null, R = cope || Q;
    if (p > 0) for (let i = 0, j = n - 1; i < n; j = i++) wallPiece(R[j], R[i], y1, y1, y1 + p, y1 + p, inner, 0, 0, 0, 0, 0, -sg);
    if (cope) for (let i = 0, j = n - 1; i < n; j = i++) {
      const y = y1 + p; mb.tri([Q[j][0], y, Q[j][1]], [Q[i][0], y, Q[i][1]], [R[i][0], y, R[i][1]], TRIM, 0, 1, 0, 0);
      mb.tri([Q[j][0], y, Q[j][1]], [R[i][0], y, R[i][1]], [R[j][0], y, R[j][1]], TRIM, 0, 1, 0, 0);
    }
    flatRoof(R, y1, plan.roofCol);
  };
  const boxAt = (x, z, ax, az, hw, hd, y0, y1, rgb) => {
    const c = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([u, v]) => [x + u * ax - v * az, z + u * az + v * ax]);
    for (let i = 0, j = 3; i < 4; j = i++) {
      const mx = (c[i][0] + c[j][0]) / 2 - x, mz = (c[i][1] + c[j][1]) / 2 - z;
      mb.tri([c[j][0], y0, c[j][1]], [c[i][0], y0, c[i][1]], [c[i][0], y1, c[i][1]], rgb, mx, 0, mz, 0);
      mb.tri([c[j][0], y0, c[j][1]], [c[i][0], y1, c[i][1]], [c[j][0], y1, c[j][1]], rgb, mx, 0, mz, 0);
    }
    mb.tri([c[0][0], y1, c[0][1]], [c[1][0], y1, c[1][1]], [c[2][0], y1, c[2][1]], rgb, 0, 1, 0, 0);
    mb.tri([c[0][0], y1, c[0][1]], [c[2][0], y1, c[2][1]], [c[3][0], y1, c[3][1]], rgb, 0, 1, 0, 0);
  };

  if ((b.minH || 0) >= 2) for (let i = 0; i < T.length; i += 3) {             // a part in the air: its underside
    mb.tri([P[T[i]][0], base, P[T[i]][1]], [P[T[i + 1]][0], base, P[T[i + 1]][1]], [P[T[i + 2]][0], base, P[T[i + 2]][1]], scale(wall, 0.55), 0, -1, 0, 0);
  }

  let roofTop = top, roofPoly = P;
  if (plan.roof.type !== 'flat') {
    // pitched: y = eave + s · (W/2 − |across|) (gable), or the lower of that and the same along the length (hip)
    const { cx, cz, ax, az, L, W } = box, rise = plan.roof.rise, s = rise / (W / 2), hip = plan.roof.type === 'hip';
    const eave = Math.max(top - rise, part.hi + 2.6);
    const roofY = (x, z) => {
      const dx = x - cx, dz = z - cz, da = dx * ax + dz * az, dp = -dx * az + dz * ax;
      return eave + s * (hip ? Math.min(W / 2 - Math.abs(dp), L / 2 - Math.abs(da)) : W / 2 - Math.abs(dp));
    };
    // creases (α·along + β·across = k) as lines in x, z
    const line = (al, be, k) => { const nx = al * ax - be * az, nz = al * az + be * ax; return [nx, nz, k + nx * cx + nz * cz]; };
    const kk = (L - W) / 2, lines = hip ? [line(0, 1, 0), line(1, -1, kk), line(1, -1, -kk), line(1, 1, kk), line(1, 1, -kk)] : [line(0, 1, 0)];
    const ns = storeysUnder(eave, base), n = P.length;
    for (let i = 0, j = n - 1, U = 0; i < n; j = i++) {
      const a = P[j], bb = P[i], nb = bays(a, bb), ts = cuts(a, bb, lines); U = U + nb > 255 ? 0 : U;
      for (let k = 0; k + 1 < ts.length; k++) {
        const p0 = lerp(a, bb, ts[k]), p1 = lerp(a, bb, ts[k + 1]);
        wallPiece(p0, p1, base, base, roofY(...p0), roofY(...p1), wall, nb ? tag : 0, ns, U + ts[k] * nb, U + ts[k + 1] * nb, base);
      }
      U += nb;
    }
    // the roof surface (C: past the walls on a near-rectangle, with a fascia and a soffit)
    let poly = P, tris = T;
    if (look.over && box.fill >= 0.85) {
      const o = look.over, h = L / 2 + o, w = W / 2 + o;
      poly = [[-h, -w], [h, -w], [h, w], [-h, w]].map(([u, v]) => [cx + u * ax - v * az, cz + u * az + v * ax]); tris = [0, 1, 2, 0, 2, 3];
    }
    for (let i = 0; i < tris.length; i += 3) {
      let pieces = [[poly[tris[i]], poly[tris[i + 1]], poly[tris[i + 2]]]];
      for (const l of lines) pieces = pieces.flatMap(q => split(q, l));
      for (const q of pieces) for (let k = 1; k + 1 < q.length; k++) {
        const v = [q[0], q[k], q[k + 1]];
        mb.tri(...v.map(([x, z]) => [x, roofY(x, z), z]), plan.roofCol, 0, 1, 0, 0);
        if (look.slab) mb.tri(...v.map(([x, z]) => [x, roofY(x, z) - look.slab, z]), scale(wall, 0.7), 0, -1, 0, 0);
      }
    }
    if (look.slab) {
      const so = signedArea(poly) >= 0 ? 1 : -1;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const ts = cuts(poly[j], poly[i], lines);
        for (let k = 0; k + 1 < ts.length; k++) {
          const p0 = lerp(poly[j], poly[i], ts[k]), p1 = lerp(poly[j], poly[i], ts[k + 1]), y0 = roofY(...p0), y1 = roofY(...p1);
          wallPiece(p0, p1, y0 - look.slab, y1 - look.slab, y0, y1, TRIM, 0, 0, 0, 0, 0, so);
        }
      }
    }
    // a chimney through one slope
    if (r(5) < look.chimney) {
      const da = (r(6) < 0.5 ? -0.25 : 0.25) * L, dp = (r(7) < 0.5 ? -0.22 : 0.22) * W;
      const x = cx + da * ax - dp * az, z = cz + da * az + dp * ax, c = style === 'C' ? 0.45 : 0.32;
      if (pointIn(P, x, z)) boxAt(x, z, ax, az, c, c, roofY(x, z) - 0.8, eave + rise + (style === 'C' ? 0.9 : 0.6), BRICK);
    }
    roofTop = null;
  } else if (plan.crown) {
    // a tower: the top storeys set back, standing on a ledge
    const crownH = clamp(0.07 * b.h, 3.2, 9), topC = top - crownH, Q = insetPoly(P, clamp(0.08 * box.W, 1, 3));
    if (Q) {
      flatBlock(P, base, topC, 0, base);
      for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
        mb.tri([P[j][0], topC, P[j][1]], [P[i][0], topC, P[i][1]], [Q[i][0], topC, Q[i][1]], plan.roofCol, 0, 1, 0, 0);
        mb.tri([P[j][0], topC, P[j][1]], [Q[i][0], topC, Q[i][1]], [Q[j][0], topC, Q[j][1]], plan.roofCol, 0, 1, 0, 0);
      }
      flatBlock(Q, topC, top, look.parapet, base); roofPoly = Q;
    } else flatBlock(P, base, top, look.parapet, base);
  } else flatBlock(P, base, top, plan.kind === 'ind' ? Math.min(0.3, look.parapet) : look.parapet, base);

  if (!look.extras || (b.minH || 0) >= 2) return;
  // roof boxes (air conditioners, vents) on a flat roof
  if (roofTop != null && plan.area >= 100) {
    const k = Math.min(look.props, 1 + Math.floor(plan.area / 400));
    for (let i = 0; i < k; i++) {
      const vent = r(20 + i) < 0.35, hw = vent ? 0.35 : 0.9 + 0.6 * r(30 + i), hd = vent ? 0.35 : 0.6 + 0.4 * r(40 + i);
      const u = (r(50 + i) - 0.5) * 0.6 * box.L, v = (r(60 + i) - 0.5) * 0.6 * box.W;
      const x = box.cx + u * box.ax - v * box.az, z = box.cz + u * box.az + v * box.ax;
      const ok = [[-1, -1], [1, -1], [1, 1], [-1, 1]].every(([su, sv]) => pointIn(roofPoly, x + su * hw * box.ax - sv * hd * box.az, z + su * hw * box.az + sv * hd * box.ax));
      if (ok) boxAt(x, z, box.ax, box.az, hw, hd, roofTop - 0.05, roofTop + (vent ? 0.9 : 1 + 0.5 * r(70 + i)), vent ? VENT : METAL);
    }
  }
  // a door (sheds: a roller door) in the middle of the longest wall; C: a frame round it, shops an awning
  let li = 0, best = 0;
  for (let i = 0; i < P.length; i++) { const j = (i + 1) % P.length, L = Math.hypot(P[j][0] - P[i][0], P[j][1] - P[i][1]); if (L > best) { best = L; li = i; } }
  if (best < 3) return;
  const a = P[li], bb = P[(li + 1) % P.length], tx = (bb[0] - a[0]) / best, tz = (bb[1] - a[1]) / best, ox = sg * tz, oz = -sg * tx;
  const mx = (a[0] + bb[0]) / 2, mz = (a[1] + bb[1]) / 2, g = Math.max(base, groundAt(mx, mz)) + 0.02;
  const wallTop = plan.roof.type === 'flat' ? top : Math.max(top - plan.roof.rise, part.hi + 2.6);
  const panel = (hw, h, off, rgb) => {
    if (g + h > wallTop - 0.2) return;
    const A = [mx - tx * hw + ox * off, g, mz - tz * hw + oz * off], B = [mx + tx * hw + ox * off, g, mz + tz * hw + oz * off];
    const C = [B[0], g + h, B[2]], D = [A[0], g + h, A[2]];
    mb.tri(A, B, C, rgb, ox, 0, oz, 0); mb.tri(A, C, D, rgb, ox, 0, oz, 0);
  };
  if (plan.kind === 'ind') panel(Math.min(2, best / 4), 3.6, 0.05, ROLLER);
  else {
    if (style === 'C') panel(0.75, 2.6, 0.04, TRIM);
    panel(style === 'C' ? 0.55 : 0.5, style === 'C' ? 2.3 : 2.1, style === 'C' ? 0.08 : 0.05, DOORS[Math.floor(r(80) * DOORS.length)]);
  }
  if (look.awning && plan.kind === 'com' && best >= 5 && g + 3.3 < wallTop) {
    const hw = best / 2 - 0.5, rgb = AWNINGS[Math.floor(r(81) * AWNINGS.length)], y0 = g + 3.15, y1 = g + 2.75, d = 1.3;
    const A = [mx - tx * hw + ox * 0.03, y0, mz - tz * hw + oz * 0.03], B = [mx + tx * hw + ox * 0.03, y0, mz + tz * hw + oz * 0.03];
    const C = [B[0] + ox * d, y1, B[2] + oz * d], D = [A[0] + ox * d, y1, A[2] + oz * d];
    mb.tri(A, B, C, rgb, ox * 0.3, 1, oz * 0.3, 0); mb.tri(A, C, D, rgb, ox * 0.3, 1, oz * 0.3, 0);
    mb.tri(A, B, C, scale(rgb, 0.6), -ox * 0.3, -1, -oz * 0.3, 0); mb.tri(A, C, D, scale(rgb, 0.6), -ox * 0.3, -1, -oz * 0.3, 0);
  }
}
