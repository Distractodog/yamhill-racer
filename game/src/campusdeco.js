// The detailed models of the campus: the front of the Main Building, the Gym and Larson Hall as real depth. Walls are cut
// into cells round their openings (no coplanar overlaps, no T-joints), openings have sides, a dark head and a stone sill,
// and the brick changes tone a little from course band to course band. Far copies keep the openings and drop the rest.
import * as THREE from '../vendor/three/three.module.js';
import { buildingSeed } from './nightwindows.js';
import { partPts, ENTRANCE, FRONT } from './campus.js';
import { STEPS, CANOPY } from './campusplan.js';
import { Mesh, box, cap, grow, edges, shade, buildCampusGeometry } from './campusmodel.js';
import { nameSign, nameLetters } from './campusprops.js';
import { addCourtyardDressing } from './campuscourt.js';
import { addCampusPaint } from './campuspaint.js';
import { addGrounds } from './campusgrounds.js';
import { REAL } from './look/look.js';
import { as, kinds } from './look/wallkinds.js';

const BRICK = [0.82, 0.585, 0.40], STONE = [0.90, 0.865, 0.785], STONE_D = [0.80, 0.765, 0.69];
const FRAME = [0.84, 0.83, 0.79], GLASS_HI = [0.45, 0.52, 0.57], GLASS_LO = [0.25, 0.31, 0.38], GLASS_FAR = [0.31, 0.37, 0.43];
const BRONZE = [0.23, 0.22, 0.21];
// the detailed look (look/campus.js): what things are made of, and who hears where windows, sills and copings are
if (REAL) { kinds([BRICK], 2); kinds([STONE, STONE_D], 11); kinds([FRAME, BRONZE], 10); }
export const trace = { on: null };

// A wall's own axes: s along it, y up, d out of it
export function frame(o, u, n, y0) {
  return { u, n, y0, at: (s, y, d) => [o[0] + u[0] * s + n[0] * d, y0 + y, o[1] + u[1] * s + n[1] * d], out: [n[0], 0, n[1]] };
}
export const noise = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v) - 0.5; };
// brick: one tone per band of courses, warm to buff, and a trace of it per panel
const BAND = 1.2;
export const brickTone = (base = BRICK, k = 1) => (s, y) => {
  const band = Math.floor(y / BAND), t = 1 + noise(band, 3) * 0.05 + noise(Math.floor(s / 2.4), band) * 0.03, warm = noise(band, 9) * 0.02;
  const c = [base[0] * t * k, base[1] * (t - warm) * k, base[2] * (t - warm * 2) * k]; return base.s ? as([c[0] * 1.03, c[1], c[2] * 0.84], base.s) : c;      // (the look's brick picture is a little pink)
};
const stoneTone = (s, y) => shade(STONE, 1 + noise(Math.floor(s / 1.3 + 0.5), Math.floor(y / 1.15)) * 0.055);

const face = (m, F, a, b, y0, y1, d, col) => m.quad(F.at(a, y0, d), F.at(b, y0, d), F.at(b, y1, d), F.at(a, y1, d), col, F.out);
const cuts = list => [...new Set(list.map(v => +v.toFixed(4)))].sort((a, b) => a - b);
// holes: [{ a, b, y0, y1 }]; seams: extra cuts { s: [], y: [] }
export function wall(m, F, s0, s1, y0, y1, d, tone, holes = [], far = false, seams = {}) {
  const S = cuts([s0, s1, ...holes.flatMap(h => [h.a, h.b]), ...(seams.s || [])].filter(v => v >= s0 && v <= s1));
  const ys = [y0, y1, ...holes.flatMap(h => [h.y0, h.y1]), ...(seams.y || [])];
  if (!far) for (let y = Math.ceil((y0 + 0.2) / BAND) * BAND; y < y1 - 0.2; y += BAND) if (!ys.some(v => Math.abs(v - y) < 0.12)) ys.push(y);
  const Y = cuts(ys.filter(v => v >= y0 && v <= y1));
  for (let i = 0; i + 1 < S.length; i++) for (let j = 0; j + 1 < Y.length; j++) {
    const s = (S[i] + S[i + 1]) / 2, y = (Y[j] + Y[j + 1]) / 2;
    if (holes.some(h => s > h.a && s < h.b && y > h.y0 && y < h.y1)) continue;
    face(m, F, S[i], S[i + 1], Y[j], Y[j + 1], d, tone(s, y));
  }
}
// a block standing on the wall: front, top, underside and both ends
export function slab(m, F, a, b, y0, y1, d0, d1, col, { top = true, under = true, ends = true, dark = 0.6 } = {}) {
  face(m, F, a, b, y0, y1, d1, col);
  const q = (p, c, w) => m.quad(...p, c, w), along = [F.u[0], 0, F.u[1]];
  if (top) q([F.at(a, y1, d0), F.at(b, y1, d0), F.at(b, y1, d1), F.at(a, y1, d1)], shade(col, 1.04), [0, 1, 0]);
  if (under) q([F.at(a, y0, d0), F.at(b, y0, d0), F.at(b, y0, d1), F.at(a, y0, d1)], shade(col, dark), [0, -1, 0]);
  if (ends) for (const [s, k] of [[a, -1], [b, 1]]) q([F.at(s, y0, d0), F.at(s, y0, d1), F.at(s, y1, d1), F.at(s, y1, d0)], shade(col, 0.94), along.map(v => v * k));
}
// the four sides of an opening, from the wall's face d back to d - deep
export function reveal(m, F, h, d, deep, col, { sill = true, sillCol = col } = {}) {
  const b = d - deep, along = [F.u[0], 0, F.u[1]];
  m.quad(F.at(h.a, h.y0, d), F.at(h.a, h.y0, b), F.at(h.a, h.y1, b), F.at(h.a, h.y1, d), shade(col, 0.82), along);
  m.quad(F.at(h.b, h.y0, d), F.at(h.b, h.y0, b), F.at(h.b, h.y1, b), F.at(h.b, h.y1, d), shade(col, 0.82), along.map(v => -v));
  m.quad(F.at(h.a, h.y1, d), F.at(h.b, h.y1, d), F.at(h.b, h.y1, b), F.at(h.a, h.y1, b), shade(col, 0.55), [0, -1, 0]);
  if (sill) m.quad(F.at(h.a, h.y0, d), F.at(h.b, h.y0, d), F.at(h.b, h.y0, b), F.at(h.a, h.y0, b), sillCol, [0, 1, 0]);
}
// panes and frame as one jigsaw in one plane. lights: panes across; rail: height of the split (0..1), 0 = none
export function glazing(m, F, h, d, far, { lights = 1, rail = 0.5, frameCol = FRAME, hi = GLASS_HI, lo = GLASS_LO, bar = 0.075, glow = null } = {}) {
  const lit = () => { if (glow === null) m.pane(F.at((h.a + h.b) / 2, h.y0, 0)); else m.glow = glow; };
  if (far) { lit(); face(m, F, h.a, h.b, h.y0, h.y1, d, GLASS_FAR); m.glow = -1; return; }
  trace.on?.window(F, h, d, { lights, rail, frameCol, bar });
  const S = [h.a, h.a + bar], Y = [h.y0, h.y0 + bar], w = (h.b - h.a - bar) / lights;
  for (let i = 1; i < lights; i++) S.push(h.a + bar / 2 + w * i - bar / 2, h.a + bar / 2 + w * i + bar / 2);
  S.push(h.b - bar, h.b);
  if (rail) { const y = h.y0 + (h.y1 - h.y0) * rail; Y.push(y - bar / 2, y + bar / 2); }
  // the lintel's shadow on the glass, built in so it is there far away and without shadows
  const shadeY = h.y1 - bar - Math.min(0.3, (h.y1 - h.y0) * 0.16);
  Y.push(Math.max(shadeY, Y.at(-1) + 0.02), h.y1 - bar, h.y1);
  for (let i = 0; i + 1 < S.length; i++) for (let j = 0; j + 1 < Y.length; j++) {
    const top = j === Y.length - 3, pane = i % 2 === 1 && (j % 2 === 1 || top);
    let col = frameCol;
    if (pane) { lit(); col = top ? shade(rail ? hi : lo, 0.62) : rail && j > 1 ? hi : lo; } else if (Y[j] >= shadeY - 1e-6) col = shade(frameCol, 0.75);
    face(m, F, S[i], S[i + 1], Y[j], Y[j + 1], d, col); m.glow = -1;
  }
}
export const sillOf = (m, F, h, d, far) => { if (!far) trace.on?.sill(F, h, d); if (!far) slab(m, F, h.a - 0.07, h.b + 0.07, h.y0 - 0.15, h.y0, d - 0.02, d + 0.07, STONE, { dark: 0.85 }); };       // (a darker line this thin would sparkle)
function windowIn(m, F, h, d, deep, far, revealCol, opts) {
  reveal(m, F, h, d, deep, revealCol, { sillCol: STONE_D });
  if (REAL && !far && revealCol === BRICK) {      // the head of standing bricks: its colour here, the bricks close up
    const p = (s, y) => F.at(s, y, d + 0.006); m.quad(p(h.a - 0.1, h.y1), p(h.b + 0.1, h.y1), p(h.b + 0.1, h.y1 + 0.222), p(h.a - 0.1, h.y1 + 0.222), as([0.69, 0.45, 0.32], 3), F.out); trace.on?.lintel(F, h, d);
  }
  glazing(m, F, h, d - deep, far, opts); sillOf(m, F, h, d, far);
}
export const hole = (c, w, y0, y1) => ({ a: c - w / 2, b: c + w / 2, y0, y1 });

// a tall recess between two brick piers, the storeys' windows one above the other in it
const DEEP = 0.42;
function channel(m, F, h, d, sills, winH, far) {
  reveal(m, F, h, d, DEEP, BRICK, { sillCol: STONE_D });
  const wins = sills.map(y => ({ a: h.a + 0.08, b: h.b - 0.08, y0: y, y1: y + winH })), dim = brickTone(BRICK, 0.84), head = h.y1 - 0.62;
  wall(m, F, h.a, h.b, h.y0, h.y1, d - DEEP, (s, y) => y > head ? shade(BRICK, 0.52) : dim(s, y), wins, far, { y: [head] });
  for (const w of wins) windowIn(m, F, w, d - DEEP, 0.13, far, BRICK);
}
function coping(m, pts, y, far, tall = 0.24, over = 0.1) {      // the thin light cap along a parapet, and the roof behind it
  if (!far) trace.on?.coping(pts, y, tall, over);
  const o = grow(pts, over), i = grow(pts, -0.38), t = y + tall;
  const E = edges(o), I = edges(i);
  E.forEach((e, k) => {
    const f = I[k];
    m.quad([e.p[0], y, e.p[1]], [e.q[0], y, e.q[1]], [e.q[0], t, e.q[1]], [e.p[0], t, e.p[1]], STONE, [e.ox, 0, e.oz]);
    m.quad([e.p[0], t, e.p[1]], [e.q[0], t, e.q[1]], [f.q[0], t, f.q[1]], [f.p[0], t, f.p[1]], shade(STONE, 1.03), [0, 1, 0]);
    m.quad([f.p[0], y - 0.8, f.p[1]], [f.q[0], y - 0.8, f.q[1]], [f.q[0], t, f.q[1]], [f.p[0], t, f.p[1]], shade(BRICK, 0.85), [-e.ox, 0, -e.oz]);
    if (!far) { const b = edges(pts)[k]; m.quad([e.p[0], y, e.p[1]], [e.q[0], y, e.q[1]], [b.q[0], y, b.q[1]], [b.p[0], y, b.p[1]], shade(STONE, 0.6), [0, -1, 0]); }
  });
  cap(m, i, y - 0.75, REAL ? as([0.80, 0.81, 0.80], 7) : [0.80, 0.81, 0.80]);
}

export const PARAPET = 0.72;                 // brick above the roof; the cap comes on top
export function mainBuilding(b, ground, far, m = new Mesh(buildingSeed(b.parts.flatMap(partPts))), others = buildCampusGeometry) {
  // everything that is not the front: today's builder (rear, courtyard, chapel); the front parts give their sides and backs
  others({ ...b, parts: b.parts.map(p => p.front ? { ...p, wall: BRICK, h: p.h + PARAPET, openFace: ENTRANCE.N, roof: null, boxes: null, doors: null } : p.wall[0] === 0.86 ? { ...p, wall: BRICK } : p) }, ground, far, m);
  for (const p of b.parts) if (p.front) coping(m, partPts(p), b.floor + p.h + PARAPET + (p.name === 'west wing' ? 0.02 : 0), far, p.name === 'tower' ? 0.34 : 0.24);
  const F = frame(ENTRANCE.at, ENTRANCE.U, ENTRANCE.N, b.floor), brick = brickTone(), low = -2.6;
  const { half, back, setback, west, east, hWing, hSet, hCore, hTower } = FRONT;
  const sills = [4.6, 8.3, 12.2], winH = 2.05;

  for (const k of [-1, 1]) {
    const span = (a, c) => k < 0 ? [-c, -a] : [a, c];
    // the four-storey core: three bays, a low storey under a stone string course
    const bays = [5.98, 8.72, 11.46].map(u => u * k), [a, c] = span(3.7, half), top = hCore + PARAPET;
    const tall = bays.map(u => hole(u, 1.46, 3.98, 15.0)), small = bays.map(u => hole(u, 1.46, 1.05, 2.95));
    wall(m, F, a, c, low, top, 0, brick, [...tall, ...small], far);
    tall.forEach(h => channel(m, F, h, 0, sills, winH, far));
    small.forEach(h => windowIn(m, F, h, 0, 0.34, far, BRICK));
    const [sa, sc] = span(4.46, half + 0.09);
    slab(m, F, sa, sc, 3.5, 3.72, 0, 0.1, STONE);
    // the shoulder beside the tower
    const [pa, pc] = span(3.7, 4.46);
    slab(m, F, pa, pc, low, 14.9, 0, 0.3, shade(BRICK, 0.98), { top: false }); slab(m, F, pa, pc + (k > 0 ? 0.05 : 0), 14.9, 15.15, 0, 0.36, STONE);
    // one bay set back, a little lower
    const [ba, bc] = span(half, half + setback), bay = hole((half + 2.3) * k, 1.46, 3.98, 14.9), foot = hole((half + 2.3) * k, 1.46, 1.05, 2.95);
    wall(m, F, ba, bc, low, hSet + PARAPET, back, brick, [bay, foot], far);
    channel(m, F, bay, back, sills, winH, far); windowIn(m, F, foot, back, 0.34, far, BRICK);
    // the three-storey wing: windows in pairs, then single ones in shallow bays to the end
    const end = k < 0 ? -west : east, [wa, wc] = span(half + setback, end), holes = [];
    for (let u = half + setback + 2.9; u < end - 13; u += 5.35) for (const o of [-0.74, 0.74]) for (const y of [1.0, 4.6, 8.2]) holes.push(hole((u + o) * k, 1.18, y, y + 2.0));
    const singles = []; for (let u = end - 1.9; u > end - 11.6; u -= 2.75) singles.push(u * k);
    const strips = singles.map(u => hole(u, 1.12, 0.9, 10.9));
    wall(m, F, wa, wc, low, hWing + PARAPET, back, brick, [...holes, ...strips], far);
    holes.forEach(h => windowIn(m, F, h, back, 0.3, far, BRICK));
    strips.forEach(h => channelWing(m, F, h, back, far));
  }

  // the tower: two brick piers, a stone frame, and the stone shaft set 0.75 m back between them
  const inner = 1.92, lip = 0.17, topIn = 25.35, T = hTower + PARAPET, dF = 0.6, dS = -0.15, H = { a: -inner, b: inner, y0: low, y1: topIn };
  wall(m, F, -3.7, 3.7, low, T, dF, (s, y) => Math.abs(s) < inner + lip && y < topIn + lip ? stoneTone(s, y) : y < 1.35 ? stoneTone(s, y) : brick(s, y), [H], far, { s: [-inner - lip, inner + lip], y: [topIn + lip, 1.35] });
  reveal(m, F, H, dF, dF - dS, STONE, { sill: false });
  const door = hole(0, 2.3, 0.84, 3.32), lights = [];
  const grid = [];
  for (let r = 0; r < 4; r++) for (const s of [-0.62, 0, 0.62]) grid.push(hole(s, 0.34, 21.6 + r * 0.6, 21.94 + r * 0.6));
  for (const y of [4.72, 8.3]) for (const s of [-0.86, 0.86]) lights.push(hole(s, 1.3, y, y + 2.0));
  const wide = hole(0, 3.1, 12.2, 14.25);
  wall(m, F, -inner, inner, low, topIn, dS, (s, y) => y > topIn - 1.35 ? shade(STONE, 0.58) : stoneTone(s, y), [door, wide, ...lights, ...grid], far, { y: [topIn - 1.35] });
  for (const h of grid) { if (!far) reveal(m, F, h, dS, 0.22, STONE_D); face(m, F, h.a, h.b, h.y0, h.y1, dS - 0.22, [0.17, 0.18, 0.20]); }
  for (const h of lights) windowIn(m, F, h, dS, 0.22, far, STONE);
  windowIn(m, F, wide, dS, 0.22, far, STONE, { lights: 3 });
  // the doors stand 1.4 m inside the wall
  reveal(m, F, door, dS, 1.4, STONE_D, { sillCol: STONE_D });
  glazing(m, F, door, dS - 1.4, far, { lights: 2, rail: 0.8, frameCol: BRONZE, hi: [0.30, 0.34, 0.37], lo: [0.17, 0.20, 0.23], bar: 0.11, glow: 0.12 });

  // the steps (campusplan.js): a landing, treads, a low brick wall with a stone cap each side
  const { land, rise, go, out, treads, wall: W } = STEPS, half3 = STEPS.half;
  for (let i = 0; i <= treads; i++) {
    const y = land - i * rise, d1 = out + i * go, d0 = i ? d1 - go : dS;
    face(m, F, -half3, half3, y - rise - (i === treads ? 0.5 : 0), y, d1, shade(STONE_D, 0.88));
    m.quad(F.at(-half3, y, d0), F.at(half3, y, d0), F.at(half3, y, d1), F.at(-half3, y, d1), i % 2 ? STONE_D : shade(STONE_D, 1.03), [0, 1, 0]);
  }
  for (const k of [-1, 1]) {
    const [a, c] = k < 0 ? [-W.b, -W.a] : [W.a, W.b];
    slab(m, F, a, c, low, W.h - 0.15, W.n0, W.n1, shade(BRICK, 0.95), { top: false, under: false });
    slab(m, F, a - 0.06, c + 0.06, W.h - 0.15, W.h, W.n0, W.n1 + 0.06, STONE);
    if (far || REAL) continue;                 // (the detailed look draws round ones: look/campusmain.js)
    // a plain tube rail beside each wall
    const s = 2.9 * k, rail = (d, y) => { slab(m, F, s - 0.025, s + 0.025, y, y + 0.92, d - 0.025, d + 0.025, BRONZE, { under: false }); };
    rail(2.0, land); rail(3.7, land - 5 * rise);
    m.quad(F.at(s - 0.03, land + 0.95, 1.95), F.at(s + 0.03, land + 0.95, 1.95), F.at(s + 0.03, land - 5 * rise + 0.95, 3.75), F.at(s - 0.03, land - 5 * rise + 0.95, 3.75), shade(BRONZE, 1.3), [0, 1, 0]);
    m.quad(F.at(s - 0.03 * k, land + 0.95, 1.95), F.at(s - 0.03 * k, land + 0.87, 1.95), F.at(s - 0.03 * k, land - 5 * rise + 0.87, 3.75), F.at(s - 0.03 * k, land - 5 * rise + 0.95, 3.75), BRONZE, [-F.u[0] * k, 0, -F.u[1] * k]);
  }
  return m.geometry();
}
function channelWing(m, F, h, d, far) {
  const deep = 0.26;
  reveal(m, F, h, d, deep, BRICK, { sillCol: STONE_D });
  const wins = [1.05, 4.65, 8.25].map(y => ({ a: h.a + 0.06, b: h.b - 0.06, y0: y, y1: y + 2.0 })), dim = brickTone(BRICK, 0.87), head = h.y1 - 0.4;
  wall(m, F, h.a, h.b, h.y0, h.y1, d - deep, (s, y) => y > head ? shade(BRICK, 0.56) : dim(s, y), wins, far, { y: [head] });
  for (const w of wins) windowIn(m, F, w, d - deep, 0.12, far, BRICK);
}

// ---- the Gym: a plain sand-coloured box with a dark metal edge, one brick strip at the corner by the door, a flat canopy
const SAND = [0.83, 0.775, 0.65], SAND_D = [0.70, 0.645, 0.53], EDGE = [0.27, 0.29, 0.31], RUST = [0.66, 0.31, 0.19], GREEN = [0.13, 0.25, 0.20];
if (REAL) { kinds([SAND, SAND_D], 3); kinds([EDGE, RUST, GREEN], 10); }
export function gym(b, ground, far, m = new Mesh(buildingSeed(partPts(b.parts[0])))) {
  const p = b.parts[0], pts = partPts(p), top = p.h + 0.35, low = -2.6;
  for (const e of edges(pts)) {
    const F = frame([(e.p[0] + e.q[0]) / 2, (e.p[1] + e.q[1]) / 2], [e.ux, e.uz], [e.ox, e.oz], b.floor), L = e.L / 2, south = e.oz > 0.9;
    const n = Math.round(e.L / 8.1), w = e.L / n, base = 1.9, panels = [], tone = (s, y) => y < base ? SAND_D : shade(SAND, 1 + noise(Math.floor((s + L) / w), 5) * 0.03);
    const strip = south ? (F.u[0] > 0 ? [-L, -L + 2.9] : [L - 2.9, L]) : null, cx = south ? (CANOPY.x - (e.p[0] + e.q[0]) / 2) * F.u[0] : 0;
    for (let i = 0; i < n; i++) panels.push(hole(-L + w * (i + 0.5), w - 0.9, base, top - 0.75));
    if (south) panels[F.u[0] > 0 ? 0 : n - 1] = null;      // the corner panel is the brick strip and the entrance wall
    const live = panels.filter(Boolean), door = south ? hole(cx, 2.1, 0.1, 2.5) : null;
    wall(m, F, -L, L, low, top, 0, tone, door ? [...live.filter(h => h.b < door.a - 0.4 || h.a > door.b + 0.4), door] : live, true, { y: [base] });
    for (const h of live) {
      if (door && !(h.b < door.a - 0.4 || h.a > door.b + 0.4)) continue;
      reveal(m, F, h, 0, 0.22, SAND, { sillCol: shade(SAND, 0.95) });
      const c = (h.a + h.b) / 2, win = hole(c, 3.2, 7.0, 8.5);
      wall(m, F, h.a, h.b, h.y0, h.y1, -0.22, (s, y) => shade(SAND, y > h.y1 - 0.45 ? 0.72 : 0.955), [win], true, { y: [h.y1 - 0.45] });
      reveal(m, F, win, -0.22, 0.2, SAND); glazing(m, F, win, -0.42, far, { lights: 3, rail: 0, frameCol: EDGE, lo: [0.33, 0.40, 0.45] });
    }
    slab(m, F, -L - 0.1, L + 0.1, top, top + 0.25, -0.35, 0.1, EDGE, { ends: false });     // the next side's front closes the corner
    if (!south) continue;
    // brick at the corner, then a narrow pilaster
    const tones = brickTone(), [a, c] = strip, in1 = F.u[0] > 0 ? c : a;
    wall(m, F, a, c, low, top, 0.12, tones, [], far);
    m.quad(F.at(in1, low, 0), F.at(in1, low, 0.12), F.at(in1, top, 0.12), F.at(in1, top, 0), shade(BRICK, 0.85), F.u[0] > 0 ? [1, 0, 0] : [1, 0, 0]);
    slab(m, F, F.u[0] > 0 ? c : a - 0.45, F.u[0] > 0 ? c + 0.45 : a, low, top, 0, 0.26, SAND, { top: false, under: false });
    // the door in its recess under a flat canopy on two square posts
    reveal(m, F, door, 0, 0.3, SAND); glazing(m, F, door, -0.3, far, { lights: 2, rail: 0.55, frameCol: GREEN, hi: [0.36, 0.42, 0.42], lo: shade(GREEN, 1.15), bar: 0.16 });
    const { half: hw, out, under, top: roofTop, post, inset } = CANOPY;
    slab(m, F, cx - hw, cx + hw, under, roofTop - 0.16, 0, out, RUST); slab(m, F, cx - hw - 0.12, cx + hw + 0.12, roofTop - 0.16, roofTop, 0, out + 0.12, EDGE);
    for (const k of [-1, 1]) {
      const q = F.at(cx + k * (hw - inset), 0, out - inset), g = ground(q[0], q[2]) - b.floor;
      box(m, { c: [q[0], q[2]], L: post, W: post, a: 0, y0: g - 0.3, y1: under, color: SAND }, b.floor);
    }
  }
  cap(m, grow(pts, -0.35), b.floor + p.h, REAL ? as([0.88, 0.88, 0.87], 7) : [0.88, 0.88, 0.87]);
  for (const e of edges(grow(pts, -0.35))) m.quad([e.p[0], b.floor + p.h, e.p[1]], [e.q[0], b.floor + p.h, e.q[1]], [e.q[0], b.floor + top + 0.25, e.q[1]], [e.p[0], b.floor + top + 0.25, e.p[1]], SAND_D, [-e.ox, 0, -e.oz]);
  for (const bx of p.boxes || []) box(m, bx, b.floor);
  return m.geometry();
}

// ---- Larson Hall: a brick base cut into the hill, its top the entrance level; on it a blue-grey hall behind a terrace, all
// under one wide, low metal roof
const SIDING = [0.44, 0.50, 0.57], METAL = [0.56, 0.545, 0.52], POST = [0.86, 0.86, 0.83], PAVER = [0.60, 0.36, 0.28], LBRICK = [0.76, 0.555, 0.415], WHITE = [0.88, 0.88, 0.85];
if (REAL) { kinds([SIDING], 1); kinds([METAL, POST, WHITE], 10); kinds([PAVER], 11); kinds([LBRICK], 2); }
export function larson(b, ground, far, m = new Mesh(buildingSeed(partPts(b.parts[0])))) {
  const p = b.parts[0], r = p.rect, t = r.a * Math.PI / 180;
  const D = [Math.cos(t), Math.sin(t)], E = [D[1], -D[0]], L = r.L / 2, W = r.W / 2, UP = 3.5, eave = p.h, low = -5;      // D: down the hill, E: east
  const at = (s, e) => [r.c[0] + D[0] * s + E[0] * e, r.c[1] + D[1] * s + E[1] * e], brick = brickTone(LBRICK);
  const neg = v => [-v[0], -v[1]], F = (s, e, u, n) => frame(at(s, e), u, n, b.floor);
  // ground beside the base, relative to the floor
  const gnd = (s, e) => { const q = at(s, e); return ground(q[0], q[1]) - b.floor; };

  // the base: brick to the terrace, a stone cap; two rows of white-framed windows where the hill leaves room
  const south = F(L, 0, E, D), west = F(0, -W, D, neg(E)), eastF = F(0, W, D, E), north = F(-L, 0, E, neg(D));
  const base = (f, len, centres, g) => {
    const holes = [];
    for (const [c, w, n] of centres) for (const y of [-2.35, 0.85]) if (g(c - w / 2) < y - 0.25 && g(c + w / 2) < y - 0.25) holes.push({ ...hole(c, w, y, y + 1.75), n });
    wall(m, f, -len, len, low, UP - 0.2, 0, brick, holes, far);
    for (const h of holes) { reveal(m, f, h, 0, 0.26, LBRICK, { sillCol: STONE_D }); glazing(m, f, h, -0.26, far, { lights: h.n, rail: 0.68, frameCol: WHITE, hi: [0.40, 0.47, 0.52], bar: 0.09 }); sillOf(m, f, h, 0, far); }
    slab(m, f, -len - 0.08, len + 0.08, UP - 0.2, UP, 0, 0.08, STONE_D, { top: false, ends: false });
  };
  base(south, W, [[-5.9, 2.0, 2], [-2.0, 2.0, 2], [2.4, 3.0, 3], [6.2, 1.9, 2]], c => gnd(L + 0.5, c));
  base(west, L, [-10.5, -6.6, -2.7, 1.2, 5.1, 9.0, 12.9].map(c => [c, 2.0, 2]), c => gnd(c, -W - 0.5));
  base(eastF, L, [-9, -4.5, 0, 4.5, 9, 13].map(c => [c, 2.0, 2]), c => gnd(c, W + 0.5));
  base(north, W, [], () => 9);

  // the hall: set back 3.2 m from the west edge and 2.8 m from the south, 3.4 m of covered porch at the entrance
  const s0 = -L + 3.4, s1 = L - 2.8, e0 = -W + 3.2, e1 = W - 0.12, sm = (s0 + s1) / 2, em = (e0 + e1) / 2, hl = (s1 - s0) / 2, hw = (e1 - e0) / 2, topY = eave - 0.06;
  // (brick pavers; where the hill stands higher than the terrace they lie on the hill)
  const deck = (a, c, e, g) => {
    const k = Math.ceil((c - a) / 2.2), l = Math.ceil((g - e) / 2.2), v = (i, j) => { const x = a + (c - a) * i / k, y = e + (g - e) * j / l, q = at(x, y); return [q[0], b.floor + Math.max(UP, gnd(x, y) + 0.05), q[1]]; };
    for (let i = 0; i < k; i++) for (let j = 0; j < l; j++) m.quad(v(i, j), v(i + 1, j), v(i + 1, j + 1), v(i, j + 1), PAVER, [0, 1, 0]);
  };
  deck(-L, s0, -W, W); deck(s0, s1, -W, e0); deck(s1, L, -W, W); deck(s0, s1, e1, W);
  const siding = (s, y) => shade(SIDING, y > eave - 0.75 ? 0.66 : 1 + (Math.floor((y - UP) / 0.42) % 2 ? 0.018 : -0.018));
  const boards = far ? [] : Array.from({ length: 9 }, (_, i) => UP + 0.42 * (i + 1)).filter(y => y < topY - 0.05);
  const hall = (f, len, holes, glass) => {
    wall(m, f, -len, len, UP, topY, 0, siding, holes, true, { y: [...boards, eave - 0.75] });
    for (const h of holes) { reveal(m, f, h, 0, 0.16, SIDING, { sillCol: STONE_D }); glazing(m, f, h, -0.16, far, { frameCol: WHITE, bar: 0.09, hi: [0.40, 0.48, 0.54], lo: [0.29, 0.36, 0.42], ...(h.opt || glass) }); }
  };
  const big = (c, w, n, y0 = UP + 0.35, y1 = UP + 2.95) => ({ ...hole(c, w, y0, y1), opt: { lights: n, rail: 0.72 } });
  hall(F(s1, em, E, D), hw, [big(-hw / 2 - 0.05, hw - 1.1, 3), big(hw / 2 + 0.05, hw - 1.1, 3)]);
  hall(F(sm, e0, D, neg(E)), hl, [big(-hl + 2.3, 2.5, 2, UP + 0.9), ...[-3.9, 0.7, 5.3, 9.9].map(c => big(c, 4.1, 3))]);
  hall(F(sm, e1, D, E), hl, [-9.4, -4.7, 0, 4.7, 9.4].map(c => big(c, 2.6, 2, UP + 0.95)));
  // the entrance side: a low brick wainscot with a stone cap, one window, the white-framed glass doors at the terrace end
  const N = F(s0, em, E, neg(D)), door = { ...hole(-hw + 2.6, 3.7, UP + 0.02, UP + 2.95), opt: { lights: 4, rail: 0.76, bar: 0.1, glow: 0.15 } };
  hall(N, hw, [door, big(hw - 4.2, 1.2, 1, UP + 1.45, UP + 2.55)]);
  slab(m, N, door.b + 0.5, hw, UP, UP + 0.85, 0, 0.12, LBRICK, { top: false, under: false }); slab(m, N, door.b + 0.46, hw + 0.02, UP + 0.85, UP + 0.95, 0, 0.16, STONE);

  // the roof: the hip the landing rules know, with an edge you can see, standing seams, and a dark flat soffit
  const over = p.roof.over, tan = Math.tan(p.roof.pitch * Math.PI / 180), yE = b.floor + eave - over * tan, yR = b.floor + eave + W * tan, l = L + over, w = W + over;
  const v = (s, e, y) => { const q = at(s, e); return [q[0], y, q[1]]; }, k = L - W, thick = 0.26;
  const seams = (a, c, f1, f2, dir) => {      // f1 → f2: a line up the slope at position a..c
    const n = far ? 0 : Math.round(Math.abs(c - a) / 0.75);
    for (let i = 1; i < n; i++) {
      const q = a + (c - a) * i / n, A = f1(q), B = f2(q), o = 0.035, side = [dir[0] * o, dir[1] * o], up = 0.07;
      if (Math.hypot(A[0] - B[0], A[2] - B[2]) < 0.3) continue;
      const P = (X, sgn, lift) => [X[0] + side[0] * sgn, X[1] + lift, X[2] + side[1] * sgn];
      m.quad(P(A, -1, 0), P(B, -1, 0), P(B, 0, up), P(A, 0, up), shade(METAL, 1.05), [-dir[0], 1, -dir[1]]); m.quad(P(A, 1, 0), P(B, 1, 0), P(B, 0, up), P(A, 0, up), shade(METAL, 0.88), [dir[0], 1, dir[1]]);
    }
  };
  for (const e of [-1, 1]) {
    m.quad(v(-l, w * e, yE), v(l, w * e, yE), v(k, 0, yR), v(-k, 0, yR), METAL, [0, 1, 0]);
    seams(-l, l, q => v(q, w * e, yE), q => { const run = Math.min(1, (l - Math.abs(q)) / (l - k)); return v(q, w * e * (1 - run), yE + (yR - yE) * run); }, D);
    m.tri(v(l * e, -w, yE), v(l * e, w, yE), v(k * e, 0, yR), METAL, [0, 1, 0]);
    seams(-w, w, q => v(l * e, q, yE), q => { const run = 1 - Math.abs(q) / w; return v(e * (l - (l - k) * run), q, yE + (yR - yE) * run); }, E);
    m.quad(v(-l, w * e, yE - thick), v(l, w * e, yE - thick), v(l, w * e, yE), v(-l, w * e, yE), BRONZE, [E[0] * e, 0, E[1] * e]);
    m.quad(v(l * e, -w, yE - thick), v(l * e, w, yE - thick), v(l * e, w, yE), v(l * e, -w, yE), BRONZE, [D[0] * e, 0, D[1] * e]);
  }
  m.quad(v(-l, -w, yE - thick), v(l, -w, yE - thick), v(l, w, yE - thick), v(-l, w, yE - thick), [0.66, 0.63, 0.58], [0, -1, 0]);

  // slim round posts along the open edge, and a dark cable rail
  const inset = 0.45, posts = [[-L + inset, -W + inset], [-L + inset, 2.2], [-5.2, -W + inset], [5.2, -W + inset], [L - inset, -W + inset], [L - inset, W - inset]];
  const y0 = b.floor + UP, y1 = yE - thick;
  for (const [s, e] of posts) for (let i = 0; i < 6; i++) {
    const q = j => { const a = j * Math.PI / 3; return v(s + Math.cos(a) * 0.11, e + Math.sin(a) * 0.11, 0); }, A = q(i), B = q(i + 1), mid = [(A[0] + B[0]) / 2 - at(s, e)[0], 0, (A[2] + B[2]) / 2 - at(s, e)[1]];
    m.quad([A[0], y0, A[2]], [B[0], y0, B[2]], [B[0], y1, B[2]], [A[0], y1, A[2]], POST, mid);
  }
  if (!far) for (const [f, a, c] of [[west, -L, L], [south, -W, W]]) {
    const n = Math.round((c - a) / 1.8);
    for (let i = 0; i <= n; i++) { const s = a + 0.12 + (c - a - 0.24) * i / n; slab(m, f, s - 0.035, s + 0.035, UP, UP + 1.0, -0.2, -0.13, BRONZE, { under: false }); }
    slab(m, f, a + 0.08, c - 0.08, UP + 1.0, UP + 1.07, -0.22, -0.11, BRONZE);
    for (const y of [0.35, 0.68]) slab(m, f, a + 0.08, c - 0.08, UP + y, UP + y + 0.03, -0.18, -0.15, BRONZE);
  }
  return m.geometry();
}

// The two flags of today's data on slimmer poles, hanging as flat cloth; the poles stand where they stood
function flags(b, ground, far) {
  const m = new Mesh(buildingSeed(b.parts.flatMap(partPts))), { U, N } = ENTRANCE;
  b.parts.forEach((p, i) => {
    const c = p.rect.c, y0 = ground(c[0], c[1]), top = b.floor + 8.4, k = i ? 1 : -1, F = frame(c, [U[0] * k, U[1] * k], N, 0), col = [0.80, 0.81, 0.82];
    for (let j = 0; j < 6; j++) {
      const q = (a, r, y) => [c[0] + Math.cos(a) * r, y, c[1] + Math.sin(a) * r], a0 = j * Math.PI / 3, a1 = a0 + Math.PI / 3;
      m.quad(q(a0, 0.07, y0 - 0.2), q(a1, 0.07, y0 - 0.2), q(a1, 0.045, top), q(a0, 0.045, top), col, [Math.cos(a0 + 0.5), 0, Math.sin(a0 + 0.5)]);
    }
    const w = 1.7, h = 1.0, hoist = top - 0.12, both = (a, c2, u, v, tone) => { for (const s of [1, -1]) { const d = x => 0.09 * Math.sin(x * 3.4); m.quad(F.at(a, u, d(a)), F.at(c2, u - 0.05, d(c2)), F.at(c2, v - 0.05, d(c2)), F.at(a, v, d(a)), shade(tone, s > 0 ? 1 : 0.9), [N[0] * s, 0, N[1] * s]); } };
    const S = [0.06, 0.4 * w, 0.7 * w, w], n = i ? 1 : 7;
    for (let x = 0; x < 3; x++) for (let y = 0; y < n; y++) {
      const v = hoist - h * y / n, u = hoist - h * (y + 1) / n;
      both(S[x], S[x + 1], u, v, i ? [0.14, 0.25, 0.50] : x === 0 && y < 4 ? [0.13, 0.18, 0.38] : y % 2 ? [0.88, 0.87, 0.84] : [0.62, 0.15, 0.16]);
    }
  });
  return m.geometry();
}

const MODELS = { 'Main Building': mainBuilding, Gym: gym, 'Larson Hall + Heron Books HQ': larson, 'Entrance flags': flags };
// Near and far, and a plain near and far for the Low level (world.js picks). True when this building was drawn here.
// Things that belong to a detailed model or to the grounds (campusplan.js, `with`) are not drawn a second time.
export function placeDetailed(group, lods, b, ground, mat) {
  if (b.with === 'grounds') return true;
  if (!b.with && !MODELS[b.name]) return false;
  const mesh = (far, model) => { const o = new THREE.Mesh(model(b, ground, far), mat); o.name = far ? 'campus-far' : 'campus-near'; o.castShadow = o.receiveShadow = true; return o; };
  const some = (...parts) => { const o = new THREE.Group(); o.visible = false; if (parts.length) o.add(...parts); group.add(o); return o; };
  const pair = model => ({ near: some(mesh(false, model)), far: some(mesh(true, model)) }), none = { near: some(), far: some() };
  const real = b.with ? none : pair(MODELS[b.name]), plain = pair(buildCampusGeometry);
  let cx = 0, cz = 0, n = 0;
  for (const p of b.parts) for (const q of partPts(p)) { cx += q[0]; cz += q[1]; n++; }
  if (b.name === 'Main Building') {
    addCourtyardDressing(group, ground); addCampusPaint(group, ground);
    const { at, N } = ENTRANCE, letters = nameLetters([at[0] - N[0] * 0.13, b.floor + 3.98, at[1] - N[1] * 0.13], N), sign = nameSign(ground);
    if (letters) real.near.add(letters);
    if (sign) plain.near.add(sign);
    const near = some(), far = some(); addGrounds(near, far, ground, mat);       // the same for every level
    lods.push({ near, far, cx: cx / n, cz: cz / n });
  }
  lods.push({ ...real, plain, cx: cx / n, cz: cz / n });
  return true;
}
