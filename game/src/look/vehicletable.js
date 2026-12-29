// One row for each vehicle of the detailed look (see vehicles.js for what the words mean).
import { sportsDetails, sportBikeDetails, roadDetails, dirtBikeDetails, truckDetails, tankDetails, oldSpokes } from './vehicledetails.js';
import { fighterDetails, jumboDetails, jumboWheels, propDetails, stuntDetails, stealthDetails, blackbirdDetails, heliDetails, roundDiscs } from './aircraftdetails.js';

// colours that mean the same on every vehicle
export const COMMON = {
  body: 'paint', trim: 'satin', wheels: 'alloy', helmet: 'paint', jacket: 'leather', gloves: 'leather',
  '#0b0c0e': 'dark', '#1a1c20': 'dark', '#15161a': 'plastic', '#16181b': 'plastic', '#15171a': 'plastic', '#26292e': 'plastic', '#2b2e33': 'plastic', '#202328': 'dark',
  '#24394a': ['glass', '#0d151b'], '#2b4456': ['glass', '#111b22'], '#d6dde3': 'lamp', '#3b4149': 'gloss', '#f3f5f7': 'bulb', '#eef1f4': 'bulb', '#a5121c': 'red', '#5e0a10': 'red', '#eeede4': 'plate', '#b9bec4': 'chrome', '#566472': 'mirror',
};
const sizeOf = o => { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox; return [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z]; };
// the everyday cars share one skin (models/shapedbody.js) and most of what is on it
const HOUSE = (x, y, z) => (c, size) => Math.abs(Math.abs(c[0]) - x) < .01 && Math.abs(c[1] - y) < .01 && Math.abs(c[2] - z) < .01 && size[0] > .1 || Math.abs(c[0]) < .4 && size[0] > .55 && size[0] < .75 && size[1] < .04 && c[2] > .6 && c[2] < .95;      // the blocks that were a door mirror and a wiper
const ROAD = { shell: true, rims: false, crease: 36, bevel: .008, parts: 3 }, SHAPED = { '#d6dde3': ['gloss', '#4a525b'], '#3b4149': ['gloss', '#14171b'], '#30353c': 'gloss', '#2d3137': 'grille', '#4b525b': 'chrome', '#30343a': 'plastic', '#cdd3d8': 'lamp', '#e9e9e3': 'lamp', '#7d0d15': 'red', '#1d1e22': 'rubber' };
const wheel = (more, share) => w => ({ r: w.r, w: w.hubWidth - .01, rim: w.r * share, tread: 'road', disc: 0, hollow: true, ...more });
// parts of aircraft that details() draws again: flaps and speed brakes on their hinges, plain gear legs
const HINGED = o => o.parent?.name === 'flap' || o.parent?.name === 'speed-brake', LEG = o => o.geometry.type === 'CylinderGeometry' && o.geometry.parameters.height > .9 && Math.abs(o.position.y + .5) < .01, PANT = (r, w) => ({ n: 3.1, rows: [[r * 1.56, w * .06, r * .04, r * .12], [r * 1.5, w * .25, -r * .1, r * .28], [r * 1.2, w * .53, -r * .25, r * .72], [r * .6, w * .75, -r * .35, r * 1.04], [-r * .5, w * .75, -r * .3, r * 1.05], [-r * 1.35, w * .50, -r * .04, r * .84], [-r * 2.1, w * .2, r * .2, r * .55], [-r * 2.15, w * .06, r * .31, r * .44]] }), SCREW = o => o.rotation.y === .35 || o.geometry.type === 'ConeGeometry';
export const VEHICLES = {
  'car/hatch': { ...ROAD, drop: HOUSE(1.04, .57, .655), surfaces: { ...SHAPED }, wheels: wheel({ style: 'five', spokes: 5, fat: .8 }, .68), details: (add, m) => roadDetails(add, m, { share: .68, exhaust: [[-.46, -.235, .036, -1.752]], mirrors: [1.04, .57, .655, .17, .105, .13], front: [[.55, .18, .050], [.72, .18, .050]], screen: [.455, .80, .915, .08] }) },
  'car/suv': { ...ROAD, drop: HOUSE(1.285, .63, .86), surfaces: { ...SHAPED, trim: 'satin' }, wheels: wheel({ style: 'twin', spokes: 6, tread: 'block', fat: 1.1 }, .62), details: (add, m) => roadDetails(add, m, { share: .62, exhaust: [[-.62, -.43, .040, -2.240]], colour: '#5a5e63', mirrors: [1.285, .63, .86, .21, .14, .15], front: [[.82, .29, .056], [.99, .29, .056]], screen: [.535, .98, 1.05, .40, .014] }) },
  'car/rally': { ...ROAD, crease: 24, drop: HOUSE(1.04, .57, .655), surfaces: SHAPED, wheels: wheel({ style: 'multi', spokes: 10, tread: 'block' }, .66), details: (add, m) => roadDetails(add, m, { share: .66, exhaust: [[-.46, -.235, .036, -1.752]], mirrors: [1.04, .57, .655, .17, .105, .13], front: [[.55, .18, .050], [.72, .18, .050]], screen: [.455, .80, .915, .08], colour: '#c0261c', lamps: [-.435, -.145, .145, .435].map(x => [x, .39, 2.0165, .106]) }) },
  'car/sports': {
    shell: true, crease: 34, bevel: .006, parts: 3, drop: c => Math.abs(c[1] - .524) < .012 && Math.abs(c[2] - .75) < .03 && Math.abs(c[0]) > .98,      // (the blocks that were its mirrors)
    surfaces: { trim: 'carbon', '#2a2c31': 'grille', '#16222c': ['glass', '#0b1116'], '#1b2833': ['gloss', '#10151a'], '#eef4ff': 'bulb', '#8b9aa5': 'mirror', '#6b3a0c': ['amber', '#c4600c'], '#9aa1a8': 'lamp', '#f0202a': 'red', '#4a0a0e': 'red', '#4b4e54': 'chrome', '#6b6e73': 'steel', '#d9a300': 'gloss' },
    seams: [{ z: .60, y: [-.12, .42], along: [.80, 1.1], lean: -.25 }, { z: -.36, y: [-.12, .44], along: [.80, 1.1], lean: .35 }, { at: -.13, along: [-.36, .62], min: .80, max: 1.1 }, { x: .60, along: [.98, 2.05], y: [0, .6], lean: 0 }, { z: 2.02, y: [.05, .4], along: [0, .60] }, { x: .50, along: [-1.98, -1.22], y: [.4, .7] }],
    wheels: w => ({ r: w.r, w: w.front ? .27 : .36, rim: w.r * .765, tread: 'road', style: 'y', spokes: 5, disc: 0, hollow: true, through: true, fat: 1.15 }),
    details: sportsDetails,
  },
  'car/truck': {
    crease: 34, bevel: .016, parts: 3, pieces: o => o.geometry.type === 'BufferGeometry' ? { crease: 40, bevel: .022, bulge: .8 } : null,
    surfaces: { '#252b32': 'plastic', '#727e87': 'chrome', '#213744': ['glass', '#0f181e'], '#fff1cf': 'lamp', '#c52c35': 'red', '#eb9a28': 'amber', '#1d1e22': 'rubber' },
    seams: [{ z: .72, y: [.02, .84], along: [.9, 1.2], wide: .003 }, { z: -.98, y: [.02, .85], along: [.9, 1.2], wide: .003 }],
    wheels: w => ({ r: w.r, w: .48, rim: .37, tread: 'block', style: 'beadlock', both: true, spokes: 5, lugs: 24, disc: .8, deep: .14 }), gone: oldSpokes, details: truckDetails,
  },
  'car/tank': {
    crease: 30, bevel: .014, parts: 2,
    surfaces: { body: 'armour', trim: 'armour', wheels: 'armour', '#242623': 'rubber', '#45483e': 'worn', '#233b3b': ['glass', '#101b1b'], '#fff1cf': 'lamp', '#a3221c': 'red' },
    wheels: w => ({ r: w.r, w: .42, rim: .36, tread: 'plain', style: 'plate', spokes: 6, disc: 0, both: true, shoulder: .06, fine: 28 }), details: tankDetails,
  },
  'bike/dirt': {
    crease: 34, bevel: .005, parts: 3, pieces: o => o.geometry.type === 'BufferGeometry' ? { crease: 58, parts: 4 } : { bevel: .012 },
    surfaces: { jacket: 'cloth', '#1d1f24': 'plastic', '#727e88': 'steel', '#bba16a': 'gold', '#274351': ['glass', '#121c24'], '#fff0d1': 'lamp', '#c52337': 'red' },
    wheels: w => ({ r: .334, w: w.front ? .11 : .14, rim: .25, tread: 'bike', style: 'wire', spokes: 32, disc: 0, crown: .045, knobs: 26 }), both: true, details: dirtBikeDetails,
  },
  'bike/sport': {
    crease: 34, bevel: .005, parts: 3, pieces: o => { const [w, h, z] = sizeOf(o), hull = o.geometry.type === 'BufferGeometry'; return hull && o.material.color.getHexString() === '273f50' && w > .4 || !hull && h === .035 && z === .54 ? { skip: true } : hull ? { crease: 58, parts: 4, bulge: w > .35 || h > .3 ? .28 : .85 } : { bevel: .013 }; },
    surfaces: { '#20252c': 'satin', '#727e88': 'steel', '#273f50': ['glass', '#121c24'], '#39414a': 'iron', '#9ba4aa': 'steel', '#11151b': 'leather', '#bfa05b': 'gold', '#fff0d1': 'lamp', '#c52337': 'red', '#1d1e22': 'rubber' }, rider: { '#20252c': 'leather', trim: 'satin' },
    wheels: w => ({ r: .34, w: w.front ? .12 : .18, rim: .236, tread: 'bike', style: 'cast', spokes: 5, disc: 0, crown: w.front ? .052 : .062 }),
    both: true, details: sportBikeDetails,
  },
  // ---- aircraft (see aircraft.js)
  'jet/fighter': {
    air: true, see: true, ink: { color: '#14181c', opacity: .55, near: 26, far: 70 }, flame: [[0, 0, .45, 2.2]],
    bodies: { hull: { rows: [[7.35, .035, -.05, 0], [6.7, .2, -.24, .13], [5.6, .4, -.43, .32], [4.25, .58, -.56, .5], [3, .68, -.62, .58], [1.4, .78, -.66, .66], [-1, .84, -.66, .72], [-3.2, .78, -.62, .7], [-4.85, .62, -.58, .6]] }, intake: { rows: [[2.25, .24, -.52, .3], [1.1, .29, -.56, .36], [-.8, .29, -.5, .34], [-2.4, .13, -.3, .22], [-3.3, .02, -.1, .08]], k: .72 }, canopy: { rows: [[4.05, .06, .44, .5], [3.3, .36, .42, .98], [2.6, .43, .44, 1.17], [1.9, .41, .46, 1.15], [1.5, .37, .48, 1.06]] } },
    pieces: (o, role) => { const g = o.geometry, p = o.position; return g.type !== 'BufferGeometry' && p.z < -4.8 || Math.abs(Math.abs(p.x) - 1) < .01 && g.type === 'BufferGeometry' && !role !== (role === 'body') || role === 'trim' && g.attributes.position.count === 24 && !g.userData.form || HINGED(o) || LEG(o) ? { skip: 'always' } : null; },
    surfaces: { body: 'military', trim: 'military', '#2a2e36': 'plastic', '#101318': 'dark', '#747b83': 'steel', '#565d66': 'satin' },
    wheels: (w, i) => ({ r: .35, w: .25, rim: .20 }), details: fighterDetails,
  },
  'jet/airliner': {
    air: true, ink: { color: '#3c454d', opacity: .6, near: 40, far: 120 },
    bodies: { hull: { blunt: true, seg: 60, rows: [[18, .02, -.42, -.38, -.4], [17.97, .36, -.8, 0, -.4], [17.72, .8, -1.2, .42, -.37], [17, 1.2, -1.46, .9, -.28], [16.1, 1.4, -1.56, 1.24, -.16], [15.2, 1.47, -1.57, 1.5, -.09], [14.45, 1.55, -1.6, 2.12, -.03], [13.5, 1.59, -1.6, 2.42, 0], [11.5, 1.6, -1.6, 2.52, 0], [8.6, 1.6, -1.6, 2.46, 0], [6.2, 1.6, -1.6, 2.04, 0], [4, 1.6, -1.6, 1.68, 0], [1.5, 1.6, -1.6, 1.6, 0], [-9.5, 1.6, -1.6, 1.6, 0], [-13.2, 1.32, -1.05, 1.56, .2], [-16.4, .7, -.12, 1.2, .55], [-17.95, .2, .38, .86, .62]] } },
    pieces: o => o.geometry.userData.form ? null : { skip: 'always' }, surfaces: { body: 'enamel', trim: 'enamel', wheels: 'chrome', '#202a32': 'dark' }, details: jumboDetails, after: jumboWheels,
  },
  'jet/prop': {
    air: true, ink: { color: '#2c343b', opacity: .5, near: 18, far: 45 },
    bodies: { hull: { k: .75, rows: [[3.82, .335, -.335, .195], [3.78, .36, -.36, .22], [3.3, .5, -.52, .36], [2.2, .57, -.6, .42], [1.35, .6, -.62, .3], [-.6, .6, -.6, .3], [-1.9, .46, -.42, .66], [-3.6, .2, -.05, .5], [-4.75, .08, .15, .4]] }, cabin: { k: .75, rows: [[2.2, .53, -.3, .4], [1.35, .58, -.3, .97], [-.6, .58, -.3, .97], [-1.95, .42, -.2, .62]] }, pant: PANT(.28, .16) },
    pieces: o => { const g = o.geometry, q = g.parameters; return HINGED(o) || SCREW(o) || g.type === 'BoxGeometry' && (q.height === .72 || q.width === 1.1 || q.width === .08 || q.width === .62) ? { skip: 'always' } : null; },
    surfaces: { body: 'enamel', trim: 'enamel', '#2a2e36': 'plastic', '#9aa0a8': 'gloss', '#24425a': ['glass', '#101b24'] }, wheels: () => ({ r: .28, w: .16, rim: .14 }), details: propDetails, after: roundDiscs,
  },
  'jet/stunt': {
    air: true, ink: { color: '#2c343b', opacity: .45, near: 16, far: 40 },
    bodies: { hull: { k: .55, rows: [[2.65, .275, -.275, .225], [2.62, .3, -.3, .25], [2.2, .44, -.42, .38], [1, .48, -.5, .46], [-.4, .46, -.48, .46], [-1.9, .36, -.36, .42], [-3.5, .17, -.12, .34], [-4.95, .06, .06, .28]] }, bubble: { rows: [[.3, .08, .36, .42], [-.2, .32, .3, .8], [-1.2, .34, .3, .88], [-2, .24, .3, .66], [-2.55, .06, .32, .42]] }, pant: PANT(.28, .15) },
    pieces: o => { const q = o.geometry.parameters; return HINGED(o) || SCREW(o) || o.geometry.type === 'BoxGeometry' && (q.width === .66 || q.width === .06 || q.width === .4) ? { skip: 'always' } : null; },
    surfaces: { body: 'enamel', trim: 'enamel', '#24272e': 'plastic', '#9aa0a8': 'gloss', '#2a4a63': ['glass', '#101b24'] }, wheels: (w, i) => i ? { r: .28, w: .15, rim: .14 } : { r: .1, w: .06, rim: .05 }, details: stuntDetails, after: roundDiscs,
  },
  'jet/stealth': {
    air: true, hull: 'flat', ink: { color: '#0a0d10', opacity: .6, near: 24, far: 65 }, flame: [[.73, -.02, .42, 2, 1.2, .45], [-.73, -.02, .42, 2, 1.2, .45]],
    pieces: (o, role) => { const g = o.geometry, q = g.parameters, p = o.position; return HINGED(o) || g.type === 'BoxGeometry' && (q.depth === .7 || q.depth === .8 || q.width === .54 || q.height === .95) || g.type === 'BufferGeometry' && role === 'trim' && Math.abs(Math.abs(o.parent.position.x) - 1.14) < 1e-6 ? { skip: 'always' } : g.type === 'BufferGeometry' && !g.userData.form && p.x === 0 ? { refine: { crease: 3, bevel: .014, parts: 1, round: 0 } } : null; },
    surfaces: { body: 'coated', trim: 'coated', '#161c23': 'plastic', '#574d35': ['tinted', '#8a6a34'] }, wheels: () => ({ r: .35, w: .25, rim: .20 }), details: stealthDetails,
  },
  'jet/blackbird': {
    air: true, ink: { color: '#7c8792', opacity: .42, near: 30, far: 75 }, flame: [[3.1, 0, .48, 2.5], [-3.1, 0, .48, 2.5]],
    bodies: { hull: { form: 'chine', rows: [[11.5, .025, -.015, .015, 0], [9.2, .38, -.23, .24, 0], [6.3, .66, -.46, .48, 0], [2.8, .85, -.55, .52, 0], [-3.5, .9, -.5, .45, 0], [-7.4, .55, -.22, .18, 0], [-8.1, .03, -.02, .02, 0]] } },
    pieces: o => { const g = o.geometry; return HINGED(o) || LEG(o) || g.type === 'BoxGeometry' && g.parameters.height === .95 || o.parent.position.z === -6.4 || /Cylinder|Cone/.test(g.type) && Math.abs(Math.abs(o.position.x) - 3.1) < 1e-6 ? { skip: 'always' } : null; },
    surfaces: { body: 'coated', trim: 'coated', '#161c23': 'plastic', '#485562': ['glass', '#131a20'] }, wheels: () => ({ r: .35, w: .25, rim: .20 }), details: blackbirdDetails,
  },
  'jet/heli': {
    air: true, whole: true, ink: { color: '#2c343b', opacity: .5, near: 16, far: 42 },
    bodies: { egg: { blunt: true, n: 2.5, rows: [[2.57, .03, -.40, -.34, -.37], [2.55, .22, -.56, -.10, -.33], [2.44, .48, -.70, .13, -.20], [2.2, .74, -.86, .5, 0], [1.35, .93, -.95, .9, .05], [.35, .93, -.94, .96, .05], [-.9, .92, -.92, .96, .05], [-1.85, .6, -.6, .82, .12], [-2.45, .3, .3, .7, .5]] }, cowl: { k: .75, rows: [[.35, .34, .92, 1.14], [.15, .44, .9, 1.28], [-.4, .475, .9, 1.33], [-1.1, .46, .9, 1.33], [-1.45, .38, .85, 1.22]] }, hump: { k: .6, rows: [[-.05, .2, 1.2, 1.34], [-.3, .33, 1.2, 1.46], [-1, .34, 1.2, 1.47], [-1.25, .22, 1.2, 1.38]] } },
    pieces: o => { const g = o.geometry, q = g.parameters; return g.userData.form === 'body' || /Box|Cone/.test(g.type) || g.type === 'CylinderGeometry' && q.radiusTop > .06 ? { skip: 'always' } : null; },
    surfaces: { body: 'enamel', trim: 'enamel', '#2a2e36': 'plastic', '#9aa0a8': 'steel', '#30343a': 'satin' }, details: heliDetails, after: roundDiscs,
  },
  // the glider wing over the car and the bike (gliderlook.js)
  'glider/car': { sail: true }, 'glider/bike': { sail: true },
};
