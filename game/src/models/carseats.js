// Where the cabins stand in the picture cars (picturecar.js), whose windows are elsewhere than those of the bodies they were
// made for: moved, and made narrower or longer. Body space, metres.
//   own: made in the car's own space (carinside.js)
//   apron: a dark panel from the cabin's front edge up to the bonnet, [[y, z] there, [y, z] here, half width], where the bonnet starts higher
//   at: how far [x, y, z]; size: [x, y, z] shares. tub: what cabin.js makes the seats of, if the cabin needs it
import * as THREE from 'three';
import { buildCabin } from './cabin.js';
import { seatedIn } from './picturecar.js';
import { CABIN_FIT } from './sportscabin.js';

const SEATS = {
  race: { at: [0, 0, 0], size: [1, 1, 1] },
  rally: { own: true },
  muscle: { at: [0, .085, .03], size: [.92, 1, 1], section: true },
  truck: { at: [0, -.48, .30], size: [1, 1, 1], apron: [[.862, .84], [1.03, 1.08], .97] },
  sports: { at: [0, .175, .27], size: [.93, 1, 1], tub: CABIN_FIT },
};
// Cross sections of the glasshouse the Rally car's and the Vandal's cabins are lined with (carcabin.js shell): z, then half
// width and height of the belt, the glass's top, the roof's edge, and the height of the roof's middle
const HOUSE = [[1.2, .893, .391, .632, .418, .326, .432, .436], [1, .894, .419, .638, .444, .329, .458, .462], [.9, .896, .432, .683, .453, .417, .466, .473], [.8, .9, .44, .9, .44, .85, .455, .48], [.08, .9, .45, .8, .86, .745, .9, .93], [-.25, .897, .461, .797, .855, .742, .896, .926],
  [-1.02, .891, .486, .791, .842, .736, .887, .917], [-1.2, .888, .493, .785, .837, .729, .882, .911], [-1.44, .88, .51, .76, .82, .7, .865, .89], [-1.6, .86, .525, .84, .53, .7, .535, .54], [-1.7, .84, .48, .8, .49, .6, .495, .5]];
function section(z) {
  let i = 1; while (i < HOUSE.length - 1 && z < HOUSE[i][0]) i++; const a = HOUSE[i - 1], b = HOUSE[i], t = Math.min(1, Math.max(0, (a[0] - z) / (a[0] - b[0]))), v = k => a[k] + (b[k] - a[k]) * t;
  return { xB: v(1), yB: v(2), xG: v(3), yG: v(4), xR: v(5), yR: v(6), yC: v(7) };
}
export function seatIn(model) {
  const pic = model.userData.picture, row = pic && SEATS[pic.type]; if (!row) return null;
  const to = row.own ? pic.seat.to.clone() : new THREE.Matrix4().compose(new THREE.Vector3(...row.at), new THREE.Quaternion(), new THREE.Vector3(...row.size)), from = to.clone().invert(), M = pic.row.mirror, v = new THREE.Vector3(), at = model.userData.cabinAt = { to, from };
  const point = (s, x, y) => v.set(s * x, y, M.z + M.lean * (x - (M.x[0] + M.x[1]) / 2)).applyMatrix4(pic.seat.to).applyMatrix4(from).toArray();
  const ud = Object.create(model.userData, { sideMirror: { value: M ? s => { const [l, r] = s > 0 ? [M.x[1], M.x[0]] : M.x, [y0, y1] = M.y; const [a, b] = M.taper || [0, 0], out = s > 0 ? l : r, up = x => x === out ? y1 - a : y1, low = x => x === out ? y0 + b : y0; return [point(s, l, up(l)), point(s, r, up(r)), point(s, r, low(r)), point(s, l, low(l))]; } : null } });
  if (row.section) ud.section = section;
  if (row.tub) { const cabin = buildCabin(row.tub); cabin.occupants.geometry.dispose(); ud.cabin = { shell: cabin.shell }; }
  let apron = null; if (row.apron) { const [[y0, z0], [y1, z1], w] = row.apron, g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([w, y0, z0, -w, y1, z1, w, y1, z1, w, y0, z0, -w, y0, z0, -w, y1, z1], 3)); g.computeVertexNormals(); apron = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ color: '#17191c', side: THREE.DoubleSide })); }
  return { ud, at, apron, show(eye) { seatedIn(model, eye ? eye.clone().applyMatrix4(to) : null); } };
}
