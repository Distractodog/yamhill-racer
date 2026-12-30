// What is seen through the windows of a closed car: a dark tub, seats, a simple dash with a wheel, and a driver in a
// helmet. Shapes only, from the type's numbers (body space, metres: +x the car's left, +y up, +z forward):
//   { floor, seat: { x, z, y }, walls: [[z, x, y top], …] front to back, front, back: { z, top }, dash: { z, top }, wheel: [x, y, z], head: [x, y, z] }
// Returns { shell, occupants }: two merged meshes. The first-person view hides `occupants` and keeps `shell`.
import * as THREE from 'three';
import { material, mesh, box, rod, batch } from './truckbikeparts.js';
import { roundHead } from './vehiclelook.js';

const C = { tub: '#33363c', floor: '#141518', seat: '#4a4e56', insert: '#8d929b', suit: '#465a72', stripe: '#3d74ad', glove: '#26282d', helmet: '#dfe4ea', visor: '#10151b', belt: '#a8322c' };
export function buildCabin(spec) {
  const shell = new THREE.Group(), people = new THREE.Group(), m = {};
  for (const [k, c] of Object.entries(C)) m[k] = material(c);
  // the tub, seen from inside: its faces look toward the middle
  const p = [], quad = (a, b, c, d) => p.push(...a, ...b, ...c, ...a, ...c, ...d), { floor, walls } = spec;
  for (let i = 0; i < walls.length - 1; i++) {
    const [z0, x0, t0] = walls[i], [z1, x1, t1] = walls[i + 1];
    quad([x0, floor, z0], [x0, t0, z0], [x1, t1, z1], [x1, floor, z1]); quad([-x0, floor, z0], [-x1, floor, z1], [-x1, t1, z1], [-x0, t0, z0]);
    quad([x0, floor, z0], [x1, floor, z1], [-x1, floor, z1], [-x0, floor, z0]);
  }
  const [zf, xf] = walls[0], [zb, xb] = walls.at(-1);
  quad([-xf, floor, zf], [-xf, spec.front, zf], [xf, spec.front, zf], [xf, floor, zf]); quad([-xb, floor, zb], [xb, floor, zb], [xb, spec.back, zb], [-xb, spec.back, zb]);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.computeVertexNormals(); mesh(shell, g, m.tub);
  const { x: sx, z: sz, y: sy } = spec.seat;
  for (const s of [1, -1]) {
    const x = s * sx;
    box(shell, m.seat, .44, .12, .46, x, sy, sz + .16, -.1); box(shell, m.insert, .26, .02, .36, x, sy + .066, sz + .18, -.1);
    box(shell, m.seat, .42, .52, .11, x, sy + .29, sz - .17, -.32); box(shell, m.insert, .24, .36, .02, x, sy + .30, sz - .108, -.32);
    box(shell, m.seat, .24, .13, .09, x, sy + .56, sz - .275, -.2);
    for (const e of [1, -1]) { box(shell, m.seat, .07, .38, .16, x + e * .19, sy + .26, sz - .11, -.32); box(shell, m.seat, .06, .09, .42, x + e * .20, sy + .07, sz + .15, -.1); }
  }
  box(shell, m.tub, .20, .20, spec.dash.z - sz + .2, 0, floor + .10, (spec.dash.z + sz) / 2 - .1);
  // dash, wheel and driver
  const D = spec.dash, W = spec.wheel, H = spec.head;
  box(people, m.seat, walls[0][1] * 2 - .06, .20, .22, 0, D.top - .10, D.z); box(people, m.insert, walls[0][1] * 2 - .10, .02, .02, 0, D.top - .07, D.z - .115);
  box(people, m.seat, .32, .07, .16, W[0], D.top + .02, D.z - .02);
  const rim = mesh(people, new THREE.TorusGeometry(.16, .016, 4, 14), m.glove, ...W); rim.rotation.x = .33;
  box(people, m.glove, .30, .035, .02, ...W, .33); rod(people, m.glove, W, [W[0], W[1] - .06, D.z - .08], .022, 5);
  const x = W[0], hip = [x, sy + .10, sz + .06], neck = [x, H[1] - .16, H[2] - .02];
  const torso = mesh(people, new THREE.CylinderGeometry(.155, .125, Math.hypot(neck[1] - hip[1], neck[2] - hip[2]), 7), m.suit, x, (hip[1] + neck[1]) / 2, (hip[2] + neck[2]) / 2);
  torso.rotation.x = Math.atan2(neck[2] - hip[2], neck[1] - hip[1]); torso.scale.set(1.18, 1, .78);
  for (const s of [1, -1]) {
    const shoulder = [x + s * .185, H[1] - .20, H[2] - .01], elbow = [x + s * .265, H[1] - .37, (H[2] + W[2]) / 2 + .02], hand = [W[0] + s * .165, W[1] + .03, W[2] - .01];
    rod(people, m.suit, shoulder, elbow, .052, 6); rod(people, m.suit, elbow, hand, .042, 6); box(people, m.glove, .065, .10, .075, ...hand);
    rod(people, m.suit, [x + s * .09, hip[1], hip[2]], [x + s * .12, sy + .20, sz + .50], .075, 6);
    rod(people, m.suit, [x + s * .12, sy + .20, sz + .50], [x + s * .10, floor + .10, sz + .86], .055, 6);
    rod(people, m.belt, [x + s * .10, H[1] - .16, H[2] + .10], [x + s * .06, sy + .16, sz + .20], .016, 4);
    mesh(people, new THREE.SphereGeometry(.068, 6, 4), m.stripe, ...shoulder);
  }
  // full-face helmet: shell, dark visor band, a stripe over the top
  const fine = roundHead(), ball = (r, w, h, ...part) => new THREE.SphereGeometry(r, fine ? Math.ceil(w * fine) : w, fine ? Math.ceil(h * fine) : h, ...part);
  const shellGeo = ball(.127, 10, 7); shellGeo.scale(.93, 1, 1.08); mesh(people, shellGeo, m.helmet, ...H);
  const visor = ball(.131, 8, 3, Math.PI * .1, Math.PI * .8, Math.PI * .36, Math.PI * .23); visor.scale(.93, 1, 1.08); mesh(people, visor, m.visor, ...H);
  const band = ball(.13, 2, 8, Math.PI * .5 - .16, .32, 0, Math.PI * .36); band.scale(.95, 1, 1.08); mesh(people, band, m.stripe, ...H);
  const over = ball(.13, 2, 5, Math.PI * 1.5 - .16, .32, 0, Math.PI * .55); over.scale(.95, 1, 1.08); mesh(people, over, m.stripe, ...H);
  rod(people, m.glove, neck, [H[0], H[1] - .07, H[2]], .06, 6);
  batch(shell); batch(people);
  const out = { shell: shell.children[0], occupants: people.children[0] };
  if (fine) out.occupants.material.flatShading = false;
  out.shell.name = 'cabin-shell'; out.occupants.name = 'cabin-occupants';
  for (const o of Object.values(out)) { o.userData.noSoil = true; o.castShadow = false; }
  return out;
}
export const glassMaterial = () => { const g = new THREE.MeshLambertMaterial({ color: '#0f1a22', transparent: true, opacity: .46, depthWrite: false, flatShading: true }); g.name = 'car-glass'; return g; };
