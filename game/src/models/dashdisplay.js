// Digital dash read-outs drawn as geometry (no canvas, no picture files): seven-segment numbers, small stroke words and
// lamps in one mesh. set… writes vertex colours, and only when what is shown changed. Local space: x to the driver's
// LEFT, y up, facing the driver (-z). Also the display-only gearbox.
import * as THREE from 'three';
import { readDrive } from './signals.js';
import { seatForm } from './vehiclelook.js';
import { ENGINES, engineKey, newEngineState, stepEngine } from '../audio/engines.js';

//    a
//  f   b     segments a b c d e f g
//    g
//  e   c
//    d
const SEGMENTS = { 0: 'abcdef', 1: 'bc', 2: 'abged', 3: 'abgcd', 4: 'fgbc', 5: 'afgcd', 6: 'afgedc', 7: 'abc', 8: 'abcdefg', 9: 'abcdfg', R: 'eg', N: 'ceg', ' ': '' };
const NAMES = 'abcdefg';
// strokes on a 0..2 × 0..4 grid (x to the right as read)
const LETTERS = { K: [[0, 0, 0, 4], [2, 4, 0, 1.8], [.6, 2.3, 2, 0]], M: [[0, 0, 0, 4], [0, 4, 1, 2], [1, 2, 2, 4], [2, 4, 2, 0]], H: [[0, 0, 0, 4], [2, 0, 2, 4], [0, 2, 2, 2]],
  P: [[0, 0, 0, 4], [0, 4, 2, 4], [2, 4, 2, 2], [2, 2, 0, 2]], '/': [[0, 0, 2, 4]], R: [[0, 0, 0, 4], [0, 4, 2, 4], [2, 4, 2, 2], [2, 2, 0, 2], [.8, 2, 2, 0]],
  A: [[0, 0, 0, 3], [0, 3, 1, 4], [1, 4, 2, 3], [2, 3, 2, 0], [0, 1.7, 2, 1.7]], B: [[0, 0, 0, 4], [0, 4, 1.7, 3.6], [1.7, 3.6, 1.6, 2.1], [0, 2.1, 2, 2], [2, 2, 2, 0], [2, 0, 0, 0]], C: [[2, 4, 0, 4], [0, 4, 0, 0], [0, 0, 2, 0]],
  D: [[0, 0, 0, 4], [0, 4, 1.4, 4], [1.4, 4, 2, 3], [2, 3, 2, 1], [2, 1, 1.4, 0], [1.4, 0, 0, 0]], E: [[2, 4, 0, 4], [0, 4, 0, 0], [0, 0, 2, 0], [0, 2, 1.6, 2]], F: [[2, 4, 0, 4], [0, 4, 0, 0], [0, 2, 1.6, 2]],
  G: [[2, 4, 0, 4], [0, 4, 0, 0], [0, 0, 2, 0], [2, 0, 2, 1.8], [2, 1.8, 1, 1.8]], I: [[1, 0, 1, 4]], L: [[0, 4, 0, 0], [0, 0, 2, 0]], N: [[0, 0, 0, 4], [0, 4, 2, 0], [2, 0, 2, 4]], O: [[0, 0, 0, 4], [0, 4, 2, 4], [2, 4, 2, 0], [2, 0, 0, 0]],
  S: [[2, 4, 0, 4], [0, 4, 0, 2], [0, 2, 2, 2], [2, 2, 2, 0], [2, 0, 0, 0]], T: [[0, 4, 2, 4], [1, 4, 1, 0]], U: [[0, 4, 0, 0], [0, 0, 2, 0], [2, 0, 2, 4]], V: [[0, 4, 1, 0], [1, 0, 2, 4]],
  W: [[0, 4, .4, 0], [.4, 0, 1, 2], [1, 2, 1.6, 0], [1.6, 0, 2, 4]], Y: [[0, 4, 1, 2], [2, 4, 1, 2], [1, 2, 1, 0]], '-': [[0, 2, 2, 2]] };

export class Display {
  // weight: stroke width of figures and words, as a part of their height; outline: also store which way each corner grows, for a dark edge
  constructor({ weight = .13, outline = false } = {}) { this.p = []; this.c = []; this.grow = outline ? [] : null; this.weight = weight; this.uploads = 0; }
  // a bar between two points, width w; returns its handle [first vertex, count]
  bar(x0, y0, x1, y1, w, color, z = 0) {
    const l = Math.hypot(x1 - x0, y1 - y0) || 1, nx = -(y1 - y0) / l * w / 2, ny = (x1 - x0) / l * w / 2, fine = seatForm('bar', x0, y0, x1, y1, w); if (fine) return this.poly(fine, color, z);
    return this.poly([[x0 + nx, y0 + ny], [x1 + nx, y1 + ny], [x1 - nx, y1 - ny], [x0 - nx, y0 - ny]], color, z);
  }
  poly(pts, color, z = 0) {
    const first = this.p.length / 3; let area = 0;
    for (let i = 0; i < pts.length; i++) { const a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
    const q = area > 0 ? [...pts].reverse() : pts;                      // faces -z
    for (let i = 1; i < q.length - 1; i++) for (const [x, y] of [q[0], q[i], q[i + 1]]) { this.p.push(x, y, z); this.c.push(0, 0, 0); }
    if (this.grow) {
      const out = q.map((v, i) => {                                       // a corner moves along both of its edges' outward normals
        const n = [q[(i + q.length - 1) % q.length], v, q[(i + 1) % q.length]], a = [0, 1].map(k => { const dx = n[k + 1][0] - n[k][0], dy = n[k + 1][1] - n[k][1], l = Math.hypot(dx, dy) || 1; return [-dy / l, dx / l]; });
        const k = 1 / Math.max(.35, 1 + a[0][0] * a[1][0] + a[0][1] * a[1][1]); return [(a[0][0] + a[1][0]) * k, (a[0][1] + a[1][1]) * k];
      });
      for (let i = 1; i < q.length - 1; i++) this.grow.push(...out[0], ...out[i], ...out[i + 1]);
    }
    const h = [first, this.p.length / 3 - first]; if (color) this.paint(h, color); return h;
  }
  paint([first, count], c) { const a = this.mesh?.geometry.attributes.color, to = a ? a.array : this.c; for (let i = first; i < first + count; i++) { to[i * 3] = c.r; to[i * 3 + 1] = c.g; to[i * 3 + 2] = c.b; } if (a) this.dirty = true; }
  // one seven-segment digit, h high, its right side (as read) at x - .5 h; leaning a little
  digit(x, y, h, on, off, z = 0) {
    const w = h * .5, t = h * this.weight, lean = v => v * .12, P = (u, v) => [x + w / 2 - u * w - lean(v * h), y + v * h], s = {};
    const at = { a: [0, 1, 1, 1], b: [1, 1, 1, .5], c: [1, .5, 1, 0], d: [0, 0, 1, 0], e: [0, .5, 0, 0], f: [0, 1, 0, .5], g: [0, .5, 1, .5] };
    for (const [k, [a, b, c, d]] of Object.entries(at)) { const A = P(a, b), B = P(c, d), g = this.weight > .13 ? .02 : .16; s[k] = this.bar(A[0] + (B[0] - A[0]) * g, A[1] + (B[1] - A[1]) * g, B[0] - (B[0] - A[0]) * g, B[1] - (B[1] - A[1]) * g, t, off, z); }
    return { s, on, off, shown: ' ' };
  }
  setDigit(d, char) {
    if (d.shown === char) return; d.shown = char; const lit = SEGMENTS[char] ?? '';
    for (const k of NAMES) this.paint(d.s[k], lit.includes(k) ? d.on : d.off);
  }
  // a small word, its left end (as read) at x
  word(text, x, y, h, color, z = 0) {
    const u = h / 4, out = []; let at = x;
    for (const ch of text) { for (const [a, b, c, d] of LETTERS[ch] || []) out.push(this.bar(at - a * u, y + b * u, at - c * u, y + d * u, h * this.weight, color, z)); at -= u * 3; }
    return out;
  }
  build(material) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 3));
    if (this.grow) g.setAttribute('grow', new THREE.Float32BufferAttribute(this.grow, 2));
    this.mesh = new THREE.Mesh(g, material); this.mesh.name = 'dash-display'; return this.mesh;
  }
  // hand the changed colours to the graphics card, once a frame at most
  flush() { if (this.dirty) { this.dirty = false; this.uploads++; this.mesh.geometry.attributes.color.needsUpdate = true; } }
}
// a number on a row of digits (first digit = most significant), blank in front
export function setNumber(display, digits, value) {
  let v = Math.max(0, Math.min(10 ** digits.length - 1, Math.round(value)));
  for (let i = digits.length - 1; i >= 0; i--) { display.setDigit(digits[i], v > 0 || i === digits.length - 1 ? v % 10 : ' '); v = Math.floor(v / 10); }
}

const NONE = {};
// The gear shown and the engine speed (0..1 of the redline). The engine sound's own gearbox while it runs (heard = its
// state), else the same stepEngine on a state of our own. Shown only: the driving physics has no gears.
export function createGearbox() {
  const own = newEngineState(), out = { gear: '1', revs: 0 }, s = { kmh: 0, throttle: 0, grounded: true, slip: 0, topKmh: 0 };
  return function read(v, input, dt, heard = null) {
    const p = ENGINES[engineKey(v)]; s.kmh = v.vel.length() * 3.6;
    let st = heard;
    if (!st || !(st.rpm > 0)) {
      s.throttle = input?.throttle || 0; s.grounded = v.grounded || (v.airTime || 0) < .2; s.slip = v.slip || 0; s.topKmh = v.t?.topSpeed || 300;
      st = own; stepEngine(own, p, s, dt);
    }
    const along = readDrive(v, input || NONE).along;
    out.gear = along < -.5 ? 'R' : s.kmh < 1 && !(input?.throttle > .05) ? 'N' : st.gear + 1; out.revs = Math.max(0, Math.min(1.05, st.rpm / p.redline));
    return out;
  };
}
