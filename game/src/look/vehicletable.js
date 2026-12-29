// One row for each vehicle of the detailed look (see vehicles.js for what the words mean).
import { sportsDetails, sportBikeDetails } from './vehicledetails.js';

// colours that mean the same on every vehicle
export const COMMON = {
  body: 'paint', trim: 'satin', wheels: 'alloy', helmet: 'paint', jacket: 'leather', gloves: 'leather',
  '#0b0c0e': 'dark', '#1a1c20': 'dark', '#15161a': 'plastic', '#16181b': 'plastic', '#15171a': 'plastic', '#26292e': 'plastic', '#2b2e33': 'plastic', '#202328': 'dark',
  '#24394a': ['glass', '#0d151b'], '#2b4456': ['glass', '#111b22'], '#d6dde3': 'lamp', '#3b4149': 'gloss', '#f3f5f7': 'bulb', '#eef1f4': 'bulb', '#a5121c': 'red', '#5e0a10': 'red', '#eeede4': 'plate', '#b9bec4': 'chrome', '#566472': 'mirror',
};
const sizeOf = o => { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox; return [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z]; };
export const VEHICLES = {
  'car/sports': {
    shell: true, crease: 34, bevel: .006, parts: 3,
    surfaces: { trim: 'carbon', '#2a2c31': 'grille', '#16222c': ['glass', '#0b1116'], '#1b2833': ['lamp', '#aab4bd'], '#eef4ff': 'bulb', '#8b9aa5': 'mirror', '#6b3a0c': ['amber', '#c4600c'], '#9aa1a8': 'lamp', '#f0202a': 'red', '#4a0a0e': 'red', '#4b4e54': 'chrome', '#6b6e73': 'steel', '#d9a300': 'gloss' },
    seams: [{ z: .60, y: [-.12, .42], along: [.80, 1.1], lean: -.25 }, { z: -.36, y: [-.12, .44], along: [.80, 1.1], lean: .35 }, { at: -.13, along: [-.36, .62], min: .80, max: 1.1 }, { x: .60, along: [.98, 2.05], y: [0, .6], lean: 0 }, { z: 2.02, y: [.05, .4], along: [0, .60] }, { x: .50, along: [-1.98, -1.22], y: [.4, .7] }],
    wheels: w => ({ r: w.r, w: w.front ? .27 : .36, rim: w.r * .765, tread: 'road', style: 'y', spokes: 5, disc: 0, hollow: true, fat: 1.15 }),
    details: sportsDetails,
  },
  'bike/sport': {
    crease: 34, bevel: .005, parts: 3, pieces: o => { const [w, h, z] = sizeOf(o), hull = o.geometry.type === 'BufferGeometry'; return hull && o.material.color.getHexString() === '273f50' && w > .4 || !hull && h === .035 && z === .54 ? { skip: true } : hull ? { crease: 58, parts: 4, bulge: w > .35 || h > .3 ? .28 : .85 } : { bevel: .013 }; },
    surfaces: { '#20252c': 'satin', '#727e88': 'steel', '#273f50': ['glass', '#121c24'], '#39414a': 'iron', '#9ba4aa': 'steel', '#11151b': 'leather', '#bfa05b': 'gold', '#fff0d1': 'lamp', '#c52337': 'red', '#1d1e22': 'rubber' }, rider: { '#20252c': 'leather', trim: 'satin' },
    wheels: w => ({ r: .34, w: w.front ? .12 : .18, rim: .236, tread: 'bike', style: 'cast', spokes: 5, disc: 0, crown: w.front ? .052 : .062 }),
    details: sportBikeDetails,
  },
};
