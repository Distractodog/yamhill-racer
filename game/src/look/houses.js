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
  body: [...palette(1, 0xbba98c, 0xa4b5ac, 0xd7cdb8, 0x9c9d85), ...palette(2, 0xa66b54, 0xb8896c)],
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
