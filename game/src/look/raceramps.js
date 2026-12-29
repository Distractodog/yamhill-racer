// The jump ramps on the road (challenges.js makeRamp) in the detailed look: a deck of boards with worn chevrons, a steel
// edge beam, posts on foot plates, braces and a ribbed sheet behind them. The deck is the old one corner for corner: what
// is driven on keeps its shape and height; all the rest stays below it and inside its width.
import * as THREE from 'three';
import { IRON, STEEL, block, colour, corners, geometryOf, raceMaterial } from './racekit.js';

const SHEET = colour(0x565c60, 5), WOOD = colour(0x8a6a45, 0), SIZE = 1024;
// 4 × 4 m of deck, sixteen boards across it: wood, yellow and black paint rubbed off where wheels run and along the edges
function deckPicture() {
  const c = document.createElement('canvas'); c.width = c.height = SIZE; const g = c.getContext('2d'); let seed = 7; const rnd = () => (seed = seed * 48271 % 2147483647) / 2147483647, k = SIZE / 64, board = SIZE / 16;
  const wood = () => { for (let i = 0; i < 16; i++) { const y = i * board, l = 34 + rnd() * 9; g.fillStyle = `hsl(${28 + rnd() * 6},${26 + rnd() * 10}%,${l}%)`; g.fillRect(0, y, SIZE, board); for (let q = 0; q < 26; q++) { g.fillStyle = `rgba(${rnd() < .6 ? '40,24,12' : '225,195,150'},${.05 + rnd() * .12})`; const w = 200 + rnd() * 800; for (const x of [rnd() * SIZE]) { g.fillRect(x, y + rnd() * board, w, 1 + rnd() * 2); g.fillRect(x - SIZE, y + rnd() * board, w, 1 + rnd() * 2); } } } };
  g.fillStyle = '#f6bd06'; g.fillRect(0, 0, SIZE, SIZE); g.fillStyle = '#141414';
  for (const y0 of [8, 40]) { g.beginPath(); for (const [i, [x, y]] of [[0, y0 + 16], [32, y0], [64, y0 + 16], [64, y0 + 26], [32, y0 + 10], [0, y0 + 26]].entries()) g[i ? 'lineTo' : 'moveTo'](x * k, y * k); g.fill(); }
  const paint = g.getImageData(0, 0, SIZE, SIZE), P = paint.data; wood(); const under = g.getImageData(0, 0, SIZE, SIZE), W = under.data;
  const cells = n => { const a = Float32Array.from({ length: n * n }, rnd); return (x, y) => { const u = x / SIZE * n, v = y / SIZE * n, i = Math.floor(u), j = Math.floor(v), f = u - i, h = v - j, s = f * f * (3 - 2 * f), t = h * h * (3 - 2 * h), q = (p, r) => a[(r % n) * n + p % n]; return (q(i, j) * (1 - s) + q(i + 1, j) * s) * (1 - t) + (q(i, j + 1) * (1 - s) + q(i + 1, j + 1) * s) * t; }; }, big = cells(9), mid = cells(40), fine = cells(170), long = cells(16);
  for (let y = 0; y < SIZE; y++) for (let x = 0; x < SIZE; x++) {
    const i = (y * SIZE + x) * 4, e = Math.min(y % board, board - 1 - y % board), wear = .42 * big(x, y) + .33 * mid(x, y) + .25 * fine(x, y) + .10 * long(x / 4, y) + (e < 5 ? .10 - e * .018 : 0), a = Math.max(0, Math.min(1, (wear - .69) / .05)), shade = (.90 + .2 * mid(y, x)) * (e < 2 ? .34 : e < 4 ? .8 : 1);
    for (let q = 0; q < 3; q++) W[i + q] = (P[i + q] * (1 - a) + W[i + q] * a) * shade; }
  g.putImageData(under, 0, 0);
  for (let i = 0; i < 16; i++) for (const x of [64, 320, 576, 832]) for (const d of [.27, .73]) { g.fillStyle = '#3b3632'; g.beginPath(); g.arc(x, (i + d) * board, 4.2, 0, 7); g.fill(); g.fillStyle = '#9b958b'; g.beginPath(); g.arc(x - .8, (i + d) * board - .8, 2.4, 0, 7); g.fill(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}
let deck = null;
export const deckMaterial = () => deck ||= raceMaterial(.4, { map: deckPicture(), side: THREE.DoubleSide });
// top: the deck's corners (x, y, z; right and left in turn), us: metres along the ramp of each pair
export function ramp(world, r, us, top, uvs, index) {
  const grp = new THREE.Group(), fx = Math.sin(r.yaw), fz = Math.cos(r.yaw), hw = r.w / 2, g = new THREE.BufferGeometry(), n = top.length / 3;
  deckMaterial();
  g.setAttribute('position', new THREE.Float32BufferAttribute(top, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2)); g.setIndex(index); g.computeVertexNormals();
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3)); g.setAttribute('wall', new THREE.BufferAttribute(new Uint8Array(n).fill(0), 1));
  const plate = new THREE.Mesh(g, deck); plate.castShadow = plate.receiveShadow = true;
  // the frame, in the ramp's own directions: x to its left, z along it
  const y0 = world.groundAt(r.x, r.z), at = (u, v) => world.groundAt(r.x + fx * u + fz * v, r.z + fz * u - fx * v) - y0, frame = new THREE.Mesh(geometryOf(m => {
    for (const [side, s] of [[0, -1], [1, 1]]) {
      const Y = us.map((_, i) => top[(i * 2 + side) * 3 + 1] - y0), G = us.map(u => at(u, s * hw)), high = i => Y[i] - G[i], strip = (x0, x1, a, b, col, want) => { for (let i = 1; i < us.length; i++) corners(m, [s * x0, a(i - 1), us[i - 1]], [s * x0, a(i), us[i]], [s * x1, b(i), us[i]], [s * x1, b(i - 1), us[i - 1]], col, want); }, out = [s, 0, 0], down = [0, -1, 0];
      const low = d => i => Math.max(Y[i] - d, Math.min(Y[i], G[i] - .1));
      strip(hw, hw, i => Y[i], low(.055), WOOD, out); strip(hw, hw - .02, low(.055), low(.055), WOOD, down);                   // the boards' ends
      strip(hw - .02, hw - .02, low(.055), low(.10), STEEL, out); strip(hw - .02, hw - .075, low(.10), low(.10), STEEL, down); strip(hw - .075, hw - .075, low(.10), low(.235), IRON, out); strip(hw - .075, hw - .02, low(.235), low(.235), STEEL, [0, 1, 0]); strip(hw - .02, hw - .02, low(.235), low(.28), STEEL, out); strip(hw - .02, hw - .2, low(.28), low(.28), IRON, down);
      strip(hw - .2, hw - .2, low(.28), i => G[i] - .4, SHEET, out);
      const legs = us.map((u, i) => i).filter(i => high(i) > .42 && Math.round(us[i]) % 3 === 0 && Number.isInteger(us[i]));
      legs.forEach((i, k) => { const z = us[i], h = Y[i] - .28; block(m, s * (hw - .09), (G[i] - .3 + h) / 2, z, .1, h - G[i] + .3, .1, STEEL, .012, 'y-y+'); block(m, s * (hw - .1), G[i] + .02, z, .19, .035, .3, IRON, .006, 'y-'); for (const d of [-.1, .1]) m.lathe(s * (hw - .05), z + d, [[.016, G[i] + .035], [.016, G[i] + .055], [0, G[i] + .058]], 6, STEEL);
        const j = legs[k + 1]; if (j === undefined) return; const x = s * (hw - .125), a = Y[i] - .3, b = Y[j] - .3; if (high(i) > .8 && high(j) > .8) { m.tube([[x, G[i] + .08, z], [x, b, us[j]]], .028, 8, STEEL); m.tube([[x - s * .045, a, z], [x - s * .045, G[j] + .08, us[j]]], .028, 8, STEEL); } });
    }
  }, { size: 5000 }), raceMaterial(.8));
  frame.position.set(r.x, y0, r.z); frame.rotation.y = r.yaw; frame.castShadow = frame.receiveShadow = true; grp.add(plate, frame); return grp;
}
