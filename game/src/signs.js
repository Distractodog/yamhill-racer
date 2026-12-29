// Road signs of one tile (assets/signs.json, baked by tools/build_signs.mjs) as one mesh per 250 m block: posts, plates
// and letters together, for a single draw call. Letters are quads over a shared picture of the alphabet (signsmodel.js).
// Built in the tile worker: no bare imports. Stop signs are props (props.js). Signs are not solid.
import * as THREE from '../vendor/three/three.module.js';
import { REAL } from './look/look.js';
import { blade, post, shield, speed } from './look/signshapes.js';

export const STOP = 0, SPEED = 1, NAMES = 2, ROUTE = 3;
const BLOCK = 250;
// the alphabet picture: 16 × 8 cells of 64 px, letters FONT px high (signsmodel.js draws it)
export const GLYPHS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-.'&/!";
export const ATLAS = { cols: 16, rows: 8, cell: 64, font: 50 };
// advance widths of a bold sans serif, in letter heights; the picture is squeezed to them, so no font is measured here
const WIDTH = { I: .3, J: .56, L: .61, M: .83, W: .94, i: .28, j: .28, l: .28, f: .33, t: .33, r: .39, m: .89, w: .78, '-': .33, '.': .28, "'": .24, '/': .28, '!': .33, ' ': .28 };
export const glyphWidth = ch => WIDTH[ch] ?? (/[A-Z&]/.test(ch) ? .72 : /[ckszvxy]/.test(ch) ? .56 : .6);
export const textWidth = text => [...text].reduce((w, ch) => w + glyphWidth(ch), 0);

const lin = hex => new THREE.Color(hex).toArray().map(v => Math.round(v * 255));
const POST = lin(0x7d8488), BACK = lin(0x9aa1a5), WHITE = lin(0xf4f4ef), BLACK = lin(0x1c1f22), GREEN = lin(0x146b43);
const PAINT = { POST, BACK, BLACK, WHITE }, SHIELD = [[-.44, .5], [.44, .5], [.5, .12], [.3, -.38], [0, -.56], [-.3, -.38], [-.5, .12]];

class Block {
  constructor(cx, cz) { this.cx = cx; this.cz = cz; this.p = []; this.c = []; this.u = []; this.k = []; }
  // a, b, c: [x, y, z, u, v] in the sign's own frame (front +z, right +x as one reads it)
  tri(a, b, c, colour, ink) {
    for (const q of [a, b, c]) {
      this.p.push(this.x + q[0] * this.cos + q[2] * this.sin, this.y + q[1], this.z - q[0] * this.sin + q[2] * this.cos);
      this.c.push(...colour); this.u.push(q[3] || 0, q[4] || 0); this.k.push(ink);
    }
  }
  at(x, y, z, yaw) { this.x = x - this.cx; this.y = y; this.z = z - this.cz; this.turn(yaw); }
  turn(yaw) { this.cos = Math.cos(yaw); this.sin = Math.sin(yaw); }
  // upright rectangle facing +z, or -z when `back`
  plate(x0, x1, y0, y1, z, colour, back = false, uv = [0, 0, 0, 0], ink = 0) {
    const a = [x0, y0, z, uv[0], uv[1]], b = [x1, y0, z, uv[2], uv[1]], c = [x1, y1, z, uv[2], uv[3]], d = [x0, y1, z, uv[0], uv[3]];
    if (back) { this.tri(a, c, b, colour, ink); this.tri(a, d, c, colour, ink); } else { this.tri(a, b, c, colour, ink); this.tri(a, c, d, colour, ink); }
  }
  post(h) {
    const r = .04;
    for (const [z, s] of [[r, 1], [-r, -1]]) this.plate(-r, r, -.4, h, z, POST, s < 0);
    for (const s of [1, -1]) { const a = [s * r, -.4, s * r], b = [s * r, -.4, -s * r], c = [s * r, h, -s * r], d = [s * r, h, s * r]; this.tri(a, b, c, POST, 0); this.tri(a, c, d, POST, 0); }
  }
  // ink 2: letters lit at night (shop names); 3: a cinema's lit box, letters and board. Letters `h` high centred on x = 0, their feet at y; dark or white on `colour`
  text(text, y, h, z, colour, dark, fit = Infinity, ink = 1) {
    const full = textWidth(text) * h, squeeze = Math.min(1, fit / full); let x = -full * squeeze / 2;
    for (const ch of text) {
      const w = glyphWidth(ch) * h * squeeze, i = GLYPHS.indexOf(ch);
      if (i >= 0) {
        const { cols, rows, cell, font } = ATLAS, half = Math.min(.5, glyphWidth(ch) * font / cell / 2 + .02), u = i % cols + .5, v = Math.floor(i / cols);
        // the cell's row, a little taller than the letters for the feet of g, j, p, q and y
        this.plate(x, x + w, y - h * .26, y + h * 1.02, z, colour, false, [(u - half) / cols, 1 - (v + 1) / rows, (u + half) / cols, 1 - v / rows], dark ? -ink : ink);
      }
      x += w;
    }
  }
  geometry() {
    const g = new THREE.BufferGeometry(), n = this.k.length;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.p), 3));
    const c = new Uint8Array(n * 4); for (let i = 0; i < n; i++) c.set(this.c.slice(i * 3, i * 3 + 3).concat(255), i * 4);
    g.setAttribute('color', new THREE.BufferAttribute(c, 4, true));
    g.setAttribute('uv', new THREE.BufferAttribute(Uint16Array.from(this.u, v => Math.round(v * 65535)), 2, true));
    g.setAttribute('ink', new THREE.BufferAttribute(Int8Array.from(this.k), 1));
    g.computeVertexNormals(); g.computeBoundingSphere();
    return g;
  }
}

function draw(m, type, text, yaw2, text2, yaw) {
  if (type === SPEED) {
    if (REAL) speed(m, PAINT); else {
    m.post(2.75);
    m.plate(-.45, .45, 1.65, 2.8, .05, BLACK); m.plate(-.45, .45, 1.65, 2.8, .03, BACK, true);
    m.plate(-.41, .41, 1.69, 2.76, .065, WHITE); }
    m.text('SPEED', 2.52, .17, .08, WHITE, true); m.text('LIMIT', 2.29, .17, .08, WHITE, true); m.text(text, 1.8, .4, .08, WHITE, true, .72);
  } else if (type === ROUTE) {
    if (!REAL) m.post(2.6);
    const [n, bus] = text.split(' '), y = 2.25;
    const face = (k, z, colour, back) => { for (let i = 1; i < SHIELD.length - 1; i++) { const q = [0, i, i + 1].map(j => [SHIELD[j][0] * k, y + SHIELD[j][1] * k, z]); if (back) m.tri(q[0], q[1], q[2], colour, 0); else m.tri(q[0], q[2], q[1], colour, 0); } };
    if (REAL) shield(m, y, PAINT); else { face(1.12, .05, BLACK); face(1.12, .03, BACK, true); face(1.02, .065, WHITE); }
    m.text(bus || 'OREGON', y + .3, .13, .08, WHITE, true, .72); m.text(n, y - .2, .42, .08, WHITE, true, .76);
  } else if (type === NAMES) {
    if (REAL) post(m, 2.42, POST); else m.post(3.2);
    for (const [name, angle, y] of [[text, yaw, 3.0], [text2, yaw2, 2.55]]) {
      const h = .27, w = textWidth(name) * h / 2 + .12;
      if (REAL) { blade(m, w, y, flip => m.turn(angle + flip), GREEN, PAINT); for (const flip of [0, Math.PI]) { m.turn(angle + flip); m.text(name, y, h, .031, GREEN, false); } continue; }
      for (const flip of [0, Math.PI]) {
        m.turn(angle + flip); m.plate(-w, w, y - .1, y + .33, .05, GREEN); m.text(name, y, h, .065, GREEN, false);
      }
    }
  }
}

// signs: a tile's `s` list; texts: the file's; ground(x, z). One record per block: { cx, cz, y, geometry }
// names: shop names from townfronts.js, { x, y, z: middle of the board, yaw, wide, high, lines, h, room, colour (sRGB), dark, lit }
export function signBlocks(signs, texts, ground, names = []) {
  const blocks = new Map(), rad = Math.PI / 180, block = (x, z) => {
    const bx = Math.floor(x / BLOCK), bz = Math.floor(z / BLOCK), key = bx + ',' + bz;
    let m = blocks.get(key); if (!m) blocks.set(key, m = new Block((bx + .5) * BLOCK, (bz + .5) * BLOCK)); return m;
  };
  for (let i = 0; i < (signs?.length || 0); i += 7) {
    const [type, x, z, yaw, t, yaw2, t2] = signs.slice(i, i + 7); if (type === STOP) continue;
    const m = block(x, z);
    m.at(x, ground(x, z), z, yaw * rad); draw(m, type, texts[t], yaw2 * rad, texts[t2], yaw * rad);
  }
  for (const q of names) {
    const m = block(q.x, q.z), colour = new THREE.Color().setRGB(...q.colour, THREE.SRGBColorSpace).toArray().map(v => Math.round(Math.min(1, v) * 255)), n = q.lines.length, step = q.high * .46;
    m.at(q.x, q.y, q.z, q.yaw); m.plate(-q.wide / 2, q.wide / 2, -q.high / 2, q.high / 2, 0, colour, false, [0, 0, 0, 0], q.lit === 'box' ? 3 : q.lit ? 2 : 0);
    q.lines.forEach((line, i) => m.text(line, ((n - 1) / 2 - i) * step - q.h * .36, q.h, .012, colour, q.dark, q.room, q.lit === 'box' ? 3 : q.lit ? 2 : 1));
  }
  return [...blocks.values()].map(m => ({ cx: m.cx, cz: m.cz, geometry: m.geometry() }));
}
export function stopSigns(signs) {
  const out = [];
  for (let i = 0; i < (signs?.length || 0); i += 7) if (signs[i] === STOP) out.push({ x: signs[i + 1], z: signs[i + 2], yaw: signs[i + 3] * Math.PI / 180 });
  return out;
}
// Street props the bake found standing where one drives (a road beside their own, a race course, a ramp, water): left out,
// with the wires to them. off: x, z in whole metres.
export function dropProps(placed, off) {
  if (!off?.length) return placed;
  const gone = new Set(); for (let i = 0; i < off.length; i += 2) gone.add(off[i] + ',' + off[i + 1]);
  const stays = (x, z) => !gone.has(Math.round(x) + ',' + Math.round(z));
  return Object.fromEntries(Object.entries(placed).map(([k, list]) => [k, list.filter(p => (p.ends || [p.from || p]).every(q => stays(q.x, q.z)))]));
}
// Road paint from the same file goes onto the tile's strips for roads.js: r.line (stop lines), r.cross, r.arrows
export function tagPaint(roads, paint, texts) {
  for (const r of roads) r.line = r.cross = r.arrows = undefined;
  for (let i = 0; i < (paint?.stop?.length || 0); i += 2) { const r = roads[paint.stop[i]]; if (r) (r.line ||= [false, false])[paint.stop[i + 1]] = true; }
  for (let i = 0; i < (paint?.cross?.length || 0); i += 2) { const r = roads[paint.cross[i]]; if (r) (r.cross ||= []).push(paint.cross[i + 1]); }
  for (let i = 0; i < (paint?.arrow?.length || 0); i += 3) { const r = roads[paint.arrow[i]]; if (r) (r.arrows ||= []).push([paint.arrow[i + 1], texts[paint.arrow[i + 2]].split('|')]); }
}
