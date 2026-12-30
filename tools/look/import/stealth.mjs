// The Stealth fighter, from "F22 Raptor FREE" by NLM (CC BY 4.0, see CREDITS.md). Source units: 1 = 4.75 m here (the old
// jet's span and length), nose to +z. Taken as it stands with its gear down; how the gear folds is in the file's animation.
const S = 4.75, UP = -.3, AHEAD = 1.0, FORE = .045, DOWN = 7;       // FORE: ahead of this (source z) the skin is hidden from the seat, where our own cockpit and nose are
const fore = (behind, ahead) => (x, y, z) => z > FORE * S + AHEAD ? ahead : behind;
const edge = (x, y, z, a, b, c) => c > .30 && Math.abs(b) < .93 && Math.abs(x) > 1.45;      // the slanted leading edges of wings and tails

export default {
  out: 'game/assets/look/vehicles/stealth.bin',
  time: DOWN,
  place: (x, y, z) => [x * S, (y - .13) * S + UP, z * S + AHEAD], even: S,
  nameOf: q => { const p = q.path.split('/'); return `${p.at(-2).replace(/_\d+$/, '')}/${q.material}`; },
  surfaces: {
    skin: ['body', 'coated'], front: ['seat body', 'coated'], edge: ['trim', 'coated'], radome: ['seat trim', 'coated'],
    rim: ['wheels', 'alloy'], glass: ['glass', 'glass', '#6b5630'],
    frame: ['seat fixed', 'satin', '#23272c'], cabin: ['seat fixed', 'plastic', '#1b1e22'], duct: ['fixed', 'plastic', '#3a4047'], grid: ['fixed', 'grille', '#1c1f23'], gridfore: ['seat fixed', 'grille', '#1c1f23'], gap: ['fixed', 'dark', '#101214'], gapfore: ['seat fixed', 'dark', '#101214'],
    petal: ['fixed', 'burnt', '#5b5651'], hot: ['fixed', 'hot', '#1b1816'], bay: ['fixed', 'satin', '#b9bec2'], leg: ['fixed', 'gloss', '#c6cbcf'], tyre: ['fixed', 'rubber', '#1b1c1f'], lamp: ['fixed', 'bulb', '#e8edf0'], black: ['fixed', 'dark', '#0b0c0e'],
  },
  levels: [{ share: .9, off: .0006, least: 12, range: [35000, 87000] }, { share: .20, off: .007, least: 8, range: [15000, 25000] }, { share: .016, off: .06, least: 2, range: [2000, 4000] }],
  cut: FORE,
  parts: [
    [/^(Circle_?47|Circle|Cube\.06[789]|Cube\.070|Cube\.06[56])\//, { is: 'black', till: -1 }],                                 // ladder, missiles, their racks and bays (the doors are shut)
    [/\/Tyre$/, { is: 'tyre', off: 1.2, share: .30, at: { 2: { is: 'tyre', off: .5, share: .6 } } }], [/\/White_disk$/, { is: 'rim', till: 1, share: .7 }],
    [/\/Glass$/, { is: 'glass' }], [/^Cube\.054\//, { is: 'cabin', till: 1 }], [/\/Cabin_black$/, { is: 'frame' }],
    [/\/Gray_nose$/, { is: 'radome' }], [/\/Air_tube\.001$/, { is: (x, y, z, a, b, c) => c > .25 ? 'radome' : 'front' }], [/\/Air_tube\.002$/, { is: 'duct', off: .5 }],
    [/\/Grid$/, { is: fore('grid', 'gridfore'), till: 1 }], [/\/Black$/, { is: fore('gap', 'gapfore'), till: 1 }], [/\/Material\.005$/, { is: 'hot' }],
    [/\/Tail$/, { is: 'petal' }], [/^(Cube\.017|Cube\.053)\//, { is: 'bay', till: 1 }], [/^Cylinder\.011\//, { is: 'lamp', till: 1 }],
    [/\/(material|Material\.\d+|Black\.001)$/, { is: 'leg', till: 1 }],
    [/^Cube\.04[89]\//, { is: 'skin' }],                                    // the nose gear's doors move, so they do not go with the skin ahead
    [/\/(Body|Body\.001|Body_1|Body_cabin)$/, { is: (...f) => edge(...f) ? 'edge' : f[2] > FORE * S + AHEAD ? 'front' : 'skin' }],
  ],
  // what moves. from: the node that carries it; parts: only these of its parts. keys: how it goes from folded (0) to
  // let down (1); swing: a control surface, its hinge found from how the file's animation swings it
  bones: [
    { name: 'leg0', from: 'Empty.003_12', keys: true }, { name: 'steer0', on: 'leg0', from: 'Empty.003_12', parts: /^Cylinder\.(003|017)\//, centre: /^Cylinder\.001\// }, { name: 'spin0', on: 'steer0', from: 'Empty.003_12', parts: /^Cylinder\.(001|007)\//, centre: /^Cylinder\.001\// },
    { name: 'brace', from: 'Empty.004_16', keys: true }, { name: 'plate', from: 'Empty.005_18', keys: true },
    { name: 'leg1', from: 'Cylinder.013_25', keys: true }, { name: 'spin1', on: 'leg1', from: 'Cylinder.013_25', parts: /^Cylinder\.(005|014)\//, centre: /^Cylinder\.005\// },
    { name: 'leg2', from: 'Cylinder.018_31', keys: true }, { name: 'spin2', on: 'leg2', from: 'Cylinder.018_31', parts: /^Cylinder\.(009|019)\//, centre: /^Cylinder\.009\// },
    ...['Cube.055_27', 'Cube.056_28', 'Cube.059_32', 'Cube.060_33', 'Cube.016_68', 'Cube.050_69', 'Cube.051_70', 'Cube.052_71', 'Cube.048_91', 'Cube.049_92'].map((from, i) => ({ name: `door${i}`, from, keys: true })),
    { name: 'rudderR', from: 'Empty.007_35', swing: [0, 1, 0] }, { name: 'rudderL', from: 'Empty.008_37', swing: [0, 1, 0] }, { name: 'flapL', from: 'Empty.009_39', swing: [1, 0, 0] }, { name: 'aileronL', from: 'Empty.010_41', swing: [1, 0, 0] },
    { name: 'flapR', from: 'Empty.011_43', swing: [1, 0, 0] }, { name: 'aileronR', from: 'Empty.012_45', swing: [1, 0, 0] }, { name: 'tailL', from: 'Cube.043_66', swing: [1, 0, 0] }, { name: 'tailR', from: 'Cube.044_79', swing: [1, 0, 0] },
  ],
  keyTimes: [0, .5, 1, 1.5, 2, 2.5, 3, 3.5, 4, 4.5, 5, 5.5, 6, 6.5, 7], swingTimes: Array.from({ length: 24 }, (_, i) => 15 + i * .4),
  decalOn: true, decals: [[.95, .75, 2.75, -1.55], [.95, .75, -2.75, -1.55]],
  // places the game asks for: [x, z] on the top of the skin → its height too
  spots: { strobe: [.08, .3] },
  forbidden: ['raptor', 'f-22', 'f22', 'lockheed', 'usaf', 'air force', 'nlm', 'sketchfab'],
};
