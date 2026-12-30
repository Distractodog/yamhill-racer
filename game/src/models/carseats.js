// Stands the cabins (carinside.js), made in the car's own space, in the picture cars (picturecar.js) and tells them where
// this body has its outside mirrors. Metres, the road at y = 0.
import * as THREE from 'three';
import { seatedIn } from './picturecar.js';

export function seatIn(model) {
  const pic = model.userData.picture; if (!pic) return null;
  const to = pic.seat.to.clone(), M = pic.row.mirror, at = model.userData.cabinAt = { to, from: to.clone().invert() };
  const ud = Object.create(model.userData, { sideMirror: { value: M ? s => { const [l, r] = s > 0 ? [M.x[1], M.x[0]] : M.x, [y0, y1] = M.y, [a, b] = M.taper || [0, 0], out = s > 0 ? l : r, up = x => x === out ? y1 - a : y1, low = x => x === out ? y0 + b : y0, point = (x, y) => [s * x, y, M.z + M.lean * (x - (M.x[0] + M.x[1]) / 2)]; return [point(l, up(l)), point(r, up(r)), point(r, low(r)), point(l, low(l))]; } : null } });
  return { ud, at, show(eye) { seatedIn(model, eye ? eye.clone().applyMatrix4(to) : null); } };
}
