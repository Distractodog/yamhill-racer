// Stands the cabins (carinside.js), made in the car's own space, in the picture cars (picturecar.js) and tells them where
// this body has its outside mirrors. Metres, the road at y = 0.
import * as THREE from 'three';
import { seatedIn } from './picturecar.js';
import { DOOR_GLASS, doorGlass } from './mirrorshapes.js';

export function seatIn(model) {
  const pic = model.userData.picture; if (!pic) return null;
  const to = pic.seat.to.clone(), at = model.userData.cabinAt = { to, from: to.clone().invert() };
  const ud = Object.create(model.userData, { sideMirror: { value: DOOR_GLASS[pic.type] ? s => doorGlass(pic.type, s) : null } });
  return { ud, at, show(eye) { seatedIn(model, eye ? eye.clone().applyMatrix4(to) : null); } };
}
