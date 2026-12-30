// Architectural families for the ordinary homes. A district favours one period, but
// later infill and older houses still turn up. The seed is independent of roof planning.
import { hash } from '../townbuild.js';
import { as, kinds } from './wallkinds.js';

const paint = (hex, kind = 10) => as([(hex >> 16) / 255, ((hex >> 8) & 255) / 255, (hex & 255) / 255], kind);
const palette = (kind, ...colours) => kinds(colours.map(c => paint(c)), kind);
const white = paint(0xf1eee2), cream = paint(0xeadab9), charcoal = paint(0x363b3c), pine = paint(0x2d4840);
const farm = {
  body: palette(1, 0xf0ebdc, 0xe5d2a5, 0xb7c7c6, 0xd8d7c7, 0xe7e1ce, 0xa9b59c),
  trim: [white, white, pine], doors: palette(10, 0x993d33, 0x355348, 0x374758, 0x784a2b),
  windows: [[.95, 1.53, 'cross', 2.55], [1.08, 1.55, 'sash', 2.75]],
};
const craftsman = {
  body: palette(1, 0x677a66, 0x9ba385, 0x526777, 0x896c55, 0x556f70, 0xb18554, 0x8e5144, 0x78878c),
  trim: [white, cream, paint(0xd8d3be)], doors: palette(10, 0xb16c36, 0x813c29, 0x754631, 0xa64732),
  windows: [[1.45, 1.4, 'craft', 3.15], [1.22, 1.5, 'craft', 2.78]],
};
const ranch = {
  body: [...palette(1, 0xbba98c, 0xa4b5ac, 0xd7cdb8, 0x9c9d85), ...palette(13, 0xa66b54, 0xb8896c)],
  trim: [white, paint(0x544739), cream], doors: palette(10, 0x804d32, 0xad512d, 0x3d6464),
  windows: [[1.85, 1.18, 'slide', 3.75], [1.65, 1.28, 'slide', 3.35]],
};
const suburban = {
  body: palette(1, 0x9eafba, 0xd7d2c6, 0xc2b49f, 0x889592, 0xbebdb3, 0xe0ded5),
  trim: [charcoal, white, charcoal], doors: palette(10, 0x273648, 0x833e34, 0x383532, 0x476267),
  windows: [[1.4, 1.45, 'cross', 3.18], [1.68, 1.35, 'slide', 3.4]],
};
const pick = (a, t) => a[Math.floor(t * a.length)];

export function houseStyle({ parts, role, r, front }, style) {
  const [x, z] = parts[0].part.pts[0], district = hash(Math.floor(x / 320), Math.floor(z / 320))();
  const age = .62 * r[12] + .38 * district, low = parts[0].part.h <= 3.1;
  const family = role === 'home' ? farm
    : style === 'a' ? (age < .8 ? farm : craftsman)
    : style === 'c' ? (low && age < .75 ? ranch : suburban)
    : age < .21 ? farm : age > .78 ? suburban : low && (age > .54 || front.L > 14) ? ranch : craftsman;
  const wall = pick(family.body, r[0]), trim = pick(family.trim, r[1]);
  const craft = family === craftsman, old = family === farm;
  const accent = craft ? as(wall.map(v => v * .72), 9) : family === suburban ? as(wall.map(v => v * .84), 1) : wall;
  return { wall, trim, accent, craft, old, door: pick(family.doors, r[8]), size: pick(family.windows, r[4]),
    shutters: old && r[5] < .55 ? pick([pine, charcoal, paint(0x614032)], r[6]) : null,
    porch: old || craft || r[10] < .54, lean: old || family === ranch || r[10] < .18,
    span: old ? 3.2 : craft ? 2.2 : 1.35 };
}

// A small loft inside the existing ridge height. The cheeks and the two
// shingled slopes end exactly where they enter the main roof. No wing
// junctions, garages or shallow roofs. Like the chimney this is trim only.
const glass = paint(0x394d60, 8), up = [0, 1, 0];
export function loft(c, p) {
  const { style, m, front } = c;
  if (!style || c.bare || p.garage || p.roofs?.length !== 1 || !p.walls.includes(front)) return;
  const R = p.roofs[0], { L, W, top, ridge, at } = R, rise = ridge - top;
  if (L < 7 || W < 6 || rise < 1.94 || !(style.old || style.craft && c.r[11] < .67)) return;
  const tan = rise * 2 / W, start = .64;
  if (tan < .34 || rise - start * tan < 1.61) return;
  const back = front.e.ox * R.vx + front.e.oz * R.vz > .5;
  const F = back ? [R.vx, 0, R.vz] : [-R.vx, 0, -R.vz];
  const centres = L > 12 && R.shape !== 'hip' && c.r[13] >= .45 ? [L * .29, L * .71] : [L / 2];
  for (const mid of centres) {
    const y = top + start * tan, roof = p.part.roof.color, { trim, wall } = style;
    const pt = (x, h, d = 0) => at(mid + x, back ? W - start - d : start + d, y + h);
    const face = (a, b, low, high, d, col) => m.quad(pt(a, low, d), pt(b, low, d), pt(b, high, d), pt(a, high, d), col, F);
    face(-.78, .78, -.045, 1.17, 0, wall);
    m.tri(pt(-.78, 1.17), pt(.78, 1.17), pt(0, 1.53), style.accent, F);
    for (const k of [-1, 1]) {
      const a = .78 * k, b = .94 * k, side = [R.ux * k, 0, R.uz * k];
      m.tri(pt(a, -.045), pt(a, 1.17), pt(a, 1.17, 1.17 / tan), wall, side);
      m.quad(pt(b, 1.12, -.16), pt(0, 1.56, -.16), pt(0, 1.56, 1.56 / tan), pt(b, 1.12, 1.12 / tan), roof, up);
      m.quad(pt(b, 1.12, -.16), pt(0, 1.56, -.16), pt(0, 1.45, -.16), pt(b, 1.01, -.16), trim, F);
      m.quad(pt(b, 1.12, -.16), pt(b, 1.01, -.16), pt(b, 1.01, 1.01 / tan), pt(b, 1.12, 1.12 / tan), trim, side);
      face(a - .06, a + .06, 0, 1.12, -.028, trim);
    }
    face(-.51, .51, .12, 1.09, -.04, trim);
    m.pane(pt(0, .2, -.061)); face(-.43, .43, .2, 1, -.061, glass); m.glow = -1;
    face(-.43, .43, .61, .66, -.078, trim);
    face(-.022, .022, .66, 1, -.078, trim);
    face(-.56, .56, .1, .19, -.09, trim);
  }
}
