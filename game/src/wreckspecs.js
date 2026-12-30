// What each aircraft weighs, where it touches first and which parts can come off: wreck.js (physics) and wrecklook.js
// (drawing) both read it. No drawing in here. Model space as everywhere: +z nose, +y up, +x left wing, metres.
//   mass kg · box [w, h, l] turning resistance · hull { w, h half sizes, y, front, back } the body between the parts
//   part: c centre, half its box, share of the weight, hold: m/s a contact there may stop at once before it breaks off,
//   shake: m/s the body may stop at once before it is torn off, pts: where it touches, at(x, y, z): is this drawn point
//   part of it (asked in the order of the list), on: rides on that part, fuel: burns
const both = (make) => [make(1, 'L'), make(-1, 'R')];
const pair = (s, pts) => pts.map(([x, y, z]) => [s * x, y, z]);

const fighter = {
  mass: 9000, box: [8, 1.8, 12.5], hull: { w: .8, h: .64, y: .02, front: 3.9, back: -3.4 },
  parts: [
    { name: 'tail', c: [0, .5, -4.7], half: [2.1, .9, 1.1], share: .17, hold: 15, shake: 34, pts: [[0, 3, -5.3], [2.4, .1, -5.9], [-2.4, .1, -5.9], [0, -.6, -4.6], [0, 0, -5.8]], at: (x, y, z) => z < -3.5 },
    { name: 'nose', c: [0, -.02, 5.2], half: [.42, .4, 1.4], share: .08, hold: 15, shake: 30, pts: [[0, -.05, 7.2], [0, -.42, 4.7]], at: (x, y, z) => z > 3.95 },
    ...both((s, n) => ({ name: 'wing' + n, side: s, c: [s * 2.9, 0, -1.1], half: [1.9, .08, 1.5], share: .1, hold: 11, shake: 24, fuel: true, pts: pair(s, [[4.95, 0, -1.6], [4.9, 0, -2.3], [3, 0, .1]]), at: (x) => s * x > 1.32 })),
  ],
};
const stealth = {
  mass: 19000, box: [9, 1.8, 12.5], hull: { w: 1.35, h: .55, y: 0, front: 3.9, back: -3.3 },
  parts: [
    { name: 'tail', c: [0, .3, -4.6], half: [2.6, .8, 1.1], share: .17, hold: 15, shake: 34, pts: [[2, 1.9, -5], [-2, 1.9, -5], [3.1, 0, -5.4], [-3.1, 0, -5.4], [0, -.35, -5.5]], at: (x, y, z) => z < -3.4 },
    { name: 'nose', c: [0, 0, 5.3], half: [.55, .4, 1.4], share: .08, hold: 15, shake: 30, pts: [[0, -.05, 6.9], [0, -.35, 4.6]], at: (x, y, z) => z > 4.05 },
    ...both((s, n) => ({ name: 'wing' + n, side: s, c: [s * 3.3, -.05, -1], half: [1.55, .09, 1.7], share: .1, hold: 11, shake: 24, fuel: true, pts: pair(s, [[4.88, -.1, -1.6], [4.8, -.1, -2.4], [3.3, 0, .4]]), at: (x) => s * x > 1.78 })),
  ],
};
const blackbird = {
  mass: 32000, box: [9, 2, 19], hull: { w: .9, h: .52, y: 0, front: 5.4, back: -5.2 },
  parts: [
    ...both((s, n) => ({ name: 'wing' + n, side: s, c: [s * 3.5, 0, -2.6], half: [1.4, .62, 4.2], share: .2, hold: 11, shake: 24, fuel: true, pts: pair(s, [[5.05, 0, -5.4], [3.1, -.68, 2.6], [3.1, -.68, -6.8], [2.8, 2.4, -6.3]]), at: (x) => s * x > 2.2 })),
    { name: 'tail', c: [0, 0, -6.6], half: [1.8, .2, 1.3], share: .08, hold: 15, shake: 34, pts: [[0, 0, -8.05], [1.9, 0, -7.2], [-1.9, 0, -7.2]], at: (x, y, z) => z < -5.3 },
    { name: 'nose', c: [0, .1, 8.2], half: [.5, .45, 2.8], share: .1, hold: 14, shake: 26, pts: [[0, 0, 11.4], [0, -.42, 6.6]], at: (x, y, z) => z > 5.5 },
  ],
};
const engine = (s, n, i, x, z) => ({ name: 'engine' + n + i, side: s, on: 'wing' + n, c: [s * x, -1.3, z], half: [.8, .8, 1.7], share: .025, hold: 6, shake: 14, pts: pair(s, [[x, -2.15, z + 1.5], [x, -2.1, z - 1.2]]), at: (px, y) => s * px > 4 && y < -.42 && (i === 1 ? s * px < 7.8 : s * px >= 7.8) });
const airliner = {
  mass: 170000, box: [22, 5, 34], hull: { w: 1.55, h: 1.65, y: .05, front: 10.2, back: -10.2 },
  parts: [
    { name: 'tail', c: [0, 1.4, -14.4], half: [3.4, 1.9, 3.4], share: .1, hold: 12, shake: 24, pts: [[0, 7, -17], [6, .7, -16.6], [-6, .7, -16.6], [0, .4, -18], [0, -.9, -13]], at: (x, y, z) => z < -10.6 },
    { name: 'nose', c: [0, .3, 14], half: [1.5, 1.8, 3.4], share: .11, hold: 13, shake: 22, pts: [[0, -.3, 17.9], [0, -1.58, 13.6]], at: (x, y, z) => z > 10.6 },
    engine(1, 'L', 1, 5.3, 1.6), engine(1, 'L', 2, 10.3, -.9), engine(-1, 'R', 1, 5.3, 1.6), engine(-1, 'R', 2, 10.3, -.9),
    ...both((s, n) => ({ name: 'wing' + n, side: s, c: [s * 8.4, 0, -1.6], half: [6.4, .2, 2.3], share: .11, hold: 11, shake: 20, fuel: true, pts: pair(s, [[16, .1, -5.4], [9, -.1, -2]]), at: (x) => s * x > 1.95 })),
  ],
};
const prop = {
  mass: 1100, box: [8.5, 1.8, 7.5], hull: { w: .58, h: .72, y: .2, front: 1.85, back: -2 },
  parts: [
    { name: 'tail', c: [0, .5, -3.6], half: [1.6, .5, 1.3], share: .1, hold: 14, shake: 26, pts: [[0, 1.85, -4.7], [1.75, .3, -4.5], [-1.75, .3, -4.5], [0, .1, -4.9]], at: (x, y, z) => z < -2.1 },
    { name: 'gear', c: [0, -1, .8], half: [1.2, .28, 1.4], share: .05, hold: 7, shake: 12, pts: [[0, -1.33, 2.55], [1.25, -1.33, -.35], [-1.25, -1.33, -.35]], at: (x, y) => y < -.66 },
    { name: 'nose', c: [0, -.05, 3], half: [.48, .45, .95], share: .24, hold: 14, shake: 24, pts: [[0, -.08, 4.2], [0, -.55, 3.2]], at: (x, y, z) => z > 1.95 && y < .7 },
    ...both((s, n) => ({ name: 'wing' + n, side: s, c: [s * 3.2, 1.1, .65], half: [2.4, .08, .7], share: .1, hold: 11, shake: 20, fuel: true, pts: pair(s, [[5.6, 1.15, .7], [3, 1.1, 1.3]]), at: (x) => s * x > .68 })),
  ],
};
const stunt = {
  mass: 800, box: [6, 1.4, 7], hull: { w: .47, h: .5, y: 0, front: 1.4, back: -2 },
  parts: [
    { name: 'tail', c: [0, .35, -3.7], half: [1.4, .45, 1.2], share: .1, hold: 15, shake: 28, pts: [[0, 1.35, -4.8], [1.5, .15, -4.6], [-1.5, .15, -4.6], [0, 0, -4.95]], at: (x, y, z) => z < -2.1 },
    { name: 'gear', c: [0, -.95, .9], half: [1, .32, .3], share: .05, hold: 7, shake: 12, pts: [[.95, -1.43, .9], [-.95, -1.43, .9]], at: (x, y) => y < -.6 },
    { name: 'nose', c: [0, 0, 2.3], half: [.44, .42, .75], share: .28, hold: 14, shake: 26, pts: [[0, 0, 3.05], [0, -.42, 2.2]], at: (x, y, z) => z > 1.5 },
    ...both((s, n) => ({ name: 'wing' + n, side: s, c: [s * 2.35, -.33, .25], half: [1.75, .08, .6], share: .1, hold: 13, shake: 24, fuel: true, pts: pair(s, [[4.15, -.28, .3], [2.2, -.38, .9]]), at: (x) => s * x > .52 })),
  ],
};
const heli = {
  mass: 1700, box: [2.4, 2.6, 6.5], hull: { w: .9, h: 1.05, y: .15, front: 2.3, back: -2.2 },
  parts: [
    { name: 'tail', c: [0, .6, -4.7], half: [.8, .45, 2.2], share: .1, hold: 9, shake: 16, pts: [[0, .1, -6.9], [0, 1.6, -6.9], [.16, .23, -6.55]], at: (x, y, z) => z < -2.4 && y < 1.75 && y > -.9 },
    { name: 'rotor', c: [0, 1.66, -.15], half: [.25, .06, 4.9], share: .06, hold: 3, shake: 9, pts: Array.from({ length: 8 }, (_, i) => [Math.sin(i * Math.PI / 4) * 5, 1.62, Math.cos(i * Math.PI / 4) * 5 - .15]), at: (x, y) => y > 1.53 },
    { name: 'skids', c: [0, -1.4, -.05], half: [1.1, .2, 1.75], share: .05, hold: 6, shake: 12, pts: [[1.1, -1.58, 1.55], [-1.1, -1.58, 1.55], [1.1, -1.58, -1.65], [-1.1, -1.58, -1.65]], at: (x, y) => y < -.98 },
  ],
};
export const WRECKS = { fighter, stealth, blackbird, airliner, prop, stunt, heli };
export const wreckSpec = type => WRECKS[type] || fighter;
// the part a drawn point belongs to: 1.. in the order of the list, 0 = the body
export function partAt(spec, x, y, z) { for (let i = 0; i < spec.parts.length; i++) if (spec.parts[i].at(x, y, z)) return i + 1; return 0; }
