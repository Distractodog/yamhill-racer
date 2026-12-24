// Flaps for the fixed-wing planes: UP / TAKE-OFF (1) / LANDING (2). The flap position (0..2) eases toward the setting
// over ~1 s; lift, drag, nose-down moment and the hinged panels all follow that position.
import * as THREE from 'three';

const CL = [0, 0.35, 0.7], CD = [0, 0.02, 0.06], DEG = [0, 15, 35];
const lerpAt = (tab, p) => { const i = Math.min(1, Math.floor(p)); return tab[i] + (tab[i + 1] - tab[i]) * (p - i); };
export const flapCl = (t, p) => lerpAt(CL, p) * (t.flapK ?? 1);
export const flapCd = p => lerpAt(CD, p);
export const flapPitch = p => -0.004 * p;                       // small nose-down change (angle of attack, rad)
export const flapAngle = p => lerpAt(DEG, p) * Math.PI / 180;
export const flapLimitKmh = t => t.flapKmh ?? 1.6 * (t.landKmh ?? 500);
export const FLAP_NAMES = ['UP', 'TAKE-OFF', 'LANDING'];

// Hinged panels on the inboard trailing edge, one per side. specs: { x, y, z, w, d, k, dihedral }: the panel starts at
// ±x (inner end) and runs w outward at height y (wing root height; dihedral lifts it with x); z = the wing's trailing
// edge there, k = how fast that edge moves back per metre outward (sweep), d = chord. The panel sits inside the wing
// outline when stowed, 4 cm proud of the edge and thinner than it, so no faces are coplanar.
export function flapPanels(root, material, specs) {
  const hinges = [];
  for (const { x, y, z, w, d, k = 0, dihedral = 0 } of specs) for (const s of [-1, 1]) {
    const hinge = new THREE.Group(); hinge.name = 'flap'; hinge.rotation.order = 'YXZ';
    hinge.position.set(s * x, y + x * dihedral, z + d - 0.04); hinge.rotation.y = -s * Math.atan(k); hinge.rotation.z = s * dihedral;
    const panel = new THREE.Mesh(new THREE.BoxGeometry(w, 0.036, d), material);
    panel.position.set(s * w / 2, 0, -d / 2); panel.castShadow = true;
    // Tucked into the wing, so without the paint's push toward the camera (models/airparts.js LAYER): it would show through.
    const units = material.polygonOffsetUnits; panel.userData.inset = true;
    panel.onBeforeRender = () => { material.polygonOffsetUnits = 0; }; panel.onAfterRender = () => { material.polygonOffsetUnits = units; };
    hinge.add(panel); root.add(hinge); hinges.push(hinge);
  }
  let last = -1;
  return p => { if (p === last) return; last = p; const a = -flapAngle(p); for (const h of hinges) h.rotation.x = a; };
}
