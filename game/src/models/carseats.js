// Where the cabins stand in the picture cars (picturecar.js), whose windows are elsewhere than those of the bodies they were
// made for: moved, and made narrower or longer. Body space, metres.
//   at: how far [x, y, z]; size: [x, y, z] shares. tub: what cabin.js makes the seats of, if the cabin needs it
import * as THREE from 'three';
import { buildCabin } from './cabin.js';
import { seatedIn } from './picturecar.js';
import { CABIN_FIT } from './sportscabin.js';

const SEATS = {
  sports: { at: [0, .175, .27], size: [.93, 1, 1], tub: CABIN_FIT },
};
export function seatIn(model) {
  const pic = model.userData.picture, row = pic && SEATS[pic.type]; if (!row) return null;
  const to = new THREE.Matrix4().compose(new THREE.Vector3(...row.at), new THREE.Quaternion(), new THREE.Vector3(...row.size)), from = to.clone().invert(), M = pic.row.mirror, v = new THREE.Vector3(), at = model.userData.cabinAt = { to, from };
  const point = (s, x, y) => v.set(s * x, y, M.z + M.lean * (x - (M.x[0] + M.x[1]) / 2)).applyMatrix4(pic.seat.to).applyMatrix4(from).toArray();
  const ud = Object.create(model.userData, { sideMirror: { value: M ? s => { const [l, r] = s > 0 ? [M.x[1], M.x[0]] : M.x, [y0, y1] = M.y; return [point(s, l, y1), point(s, r, y1), point(s, r, y0), point(s, l, y0)]; } : null } });
  if (row.tub) { const cabin = buildCabin(row.tub); cabin.occupants.geometry.dispose(); ud.cabin = { shell: cabin.shell }; }
  return { ud, at, show(eye) { seatedIn(model, eye ? eye.clone().applyMatrix4(to) : null); } };
}
