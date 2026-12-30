// Reads a GLB into plain triangles: one entry for each mesh part, placed as in its scene. No library needed.
// time: seconds into the file's own animation (a gear that is let down, say); left out: as the scene stands
import { readFileSync } from 'node:fs';

const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 };
const KIND = { 5120: ['getInt8', 1, 127], 5121: ['getUint8', 1, 255], 5122: ['getInt16', 2, 32767], 5123: ['getUint16', 2, 65535], 5125: ['getUint32', 4, 1], 5126: ['getFloat32', 4, 1] };
const mul = (a, b) => { const o = new Array(16).fill(0); for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) for (let k = 0; k < 4; k++) o[c * 4 + r] += a[k * 4 + r] * b[c * 4 + k]; return o; };
const matrixOf = n => {
  if (n.matrix) return n.matrix;
  const [x, y, z, w] = n.rotation || [0, 0, 0, 1], [a, b, c] = n.scale || [1, 1, 1], [p, q, r] = n.translation || [0, 0, 0];
  return [(1 - 2 * (y * y + z * z)) * a, 2 * (x * y + z * w) * a, 2 * (x * z - y * w) * a, 0, 2 * (x * y - z * w) * b, (1 - 2 * (x * x + z * z)) * b, 2 * (y * z + x * w) * b, 0,
    2 * (x * z + y * w) * c, 2 * (y * z - x * w) * c, (1 - 2 * (x * x + y * y)) * c, 0, p, q, r, 1];
};

export function readGlb(file, { time } = {}) {
  const buf = readFileSync(file); if (buf.toString('latin1', 0, 4) !== 'glTF') throw new Error(`${file} is not a GLB`);
  let json = null, bin = null;
  for (let at = 12; at < buf.length;) { const n = buf.readUInt32LE(at), type = buf.readUInt32LE(at + 4), part = buf.subarray(at + 8, at + 8 + n); if (type === 0x4e4f534a) json = JSON.parse(part.toString('utf8')); else if (type === 0x004e4942) bin = part; at += 8 + n; }
  const packed = (json.extensionsRequired || []).filter(e => /draco|meshopt/i.test(e)); if (packed.length) throw new Error(`packed with ${packed}: unpack it first`);
  const view = new DataView(bin.buffer, bin.byteOffset, bin.byteLength);
  const numbers = i => {
    const a = json.accessors[i], n = SIZE[a.type], [get, wide, top] = KIND[a.componentType], v = json.bufferViews[a.bufferView], step = v.byteStride || n * wide, from = (v.byteOffset || 0) + (a.byteOffset || 0), out = new Float64Array(a.count * n);
    if (a.sparse) throw new Error('sparse numbers are not read'); for (let k = 0; k < a.count; k++) for (let j = 0; j < n; j++) out[k * n + j] = view[get](from + k * step + j * wide, true) / (a.normalized ? top : 1); return out;
  };
  if (time !== undefined) for (const a of json.animations || []) for (const { sampler, target } of a.channels) {
    const q = a.samplers[sampler], T = numbers(q.input), V = numbers(q.output), n = target.path === 'rotation' ? 4 : 3, cubic = q.interpolation === 'CUBICSPLINE', at = (k, j) => V[(cubic ? k * 3 + 1 : k) * n + j]; let k = 0; while (k < T.length - 2 && time > T[k + 1]) k++;
    const last = Math.min(T.length - 1, k + 1), t = last === k || q.interpolation === 'STEP' ? 0 : Math.max(0, Math.min(1, (time - T[k]) / (T[last] - T[k]))), x = Array.from({ length: n }, (_, j) => at(k, j)), y = x.map((_, j) => at(last, j)), s = n === 4 && x.reduce((m, v, j) => m + v * y[j], 0) < 0 ? -1 : 1, v = x.map((e, j) => e + (s * y[j] - e) * t), l = n === 4 ? Math.hypot(...v) : 1;
    json.nodes[target.node][target.path] = v.map(e => e / l);
  }
  const parts = [], places = {};      // places: where each node stands
  const walk = (i, above, path) => {
    const node = json.nodes[i], m = mul(above, matrixOf(node)), here = [...path, node.name || `#${i}`]; places[node.name || `#${i}`] = m;
    if (node.mesh !== undefined) for (const prim of json.meshes[node.mesh].primitives) {
      if ((prim.mode ?? 4) !== 4) continue; const P = numbers(prim.attributes.POSITION), N = prim.attributes.NORMAL !== undefined ? numbers(prim.attributes.NORMAL) : null, UV = prim.attributes.TEXCOORD_0 !== undefined ? numbers(prim.attributes.TEXCOORD_0) : null;
      // the light directions turn with the inverse transpose; a mirrored part has its faces turned round
      const c = [m[5] * m[10] - m[6] * m[9], m[6] * m[8] - m[4] * m[10], m[4] * m[9] - m[5] * m[8], m[9] * m[2] - m[10] * m[1], m[10] * m[0] - m[8] * m[2], m[8] * m[1] - m[9] * m[0], m[1] * m[6] - m[2] * m[5], m[2] * m[4] - m[0] * m[6], m[0] * m[5] - m[1] * m[4]], turned = m[0] * c[0] + m[1] * c[1] + m[2] * c[2] < 0, s = turned ? -1 : 1;
      const p = new Float64Array(P.length), n = N && new Float64Array(N.length);
      for (let k = 0; k < P.length; k += 3) { const [x, y, z] = [P[k], P[k + 1], P[k + 2]]; for (let j = 0; j < 3; j++) p[k + j] = m[j] * x + m[4 + j] * y + m[8 + j] * z + m[12 + j]; if (n) { const [u, v, w] = [N[k], N[k + 1], N[k + 2]], q = [0, 1, 2].map(j => s * (c[j] * u + c[3 + j] * v + c[6 + j] * w)), l = Math.hypot(...q) || 1; for (let j = 0; j < 3; j++) n[k + j] = q[j] / l; } }
      const index = prim.indices !== undefined ? Uint32Array.from(numbers(prim.indices)) : Uint32Array.from({ length: P.length / 3 }, (_, k) => k); if (turned) for (let k = 0; k < index.length; k += 3) [index[k + 1], index[k + 2]] = [index[k + 2], index[k + 1]];
      parts.push({ path: here.join('/'), name: node.name || '', mesh: json.meshes[node.mesh].name || '', material: json.materials?.[prim.material]?.name || `material ${prim.material}`, p, n, uv: UV, index });
    }
    for (const k of node.children || []) walk(k, m, here);
  };
  for (const i of json.scenes[json.scene || 0].nodes) walk(i, [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1], []);
  const images = (json.images || []).map(i => { const v = json.bufferViews[i.bufferView]; return { name: i.name || '', type: i.mimeType, bytes: v && bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength) }; });
  return { parts, places, materials: json.materials || [], textures: json.textures || [], images, asset: json.asset };
}
