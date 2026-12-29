// Render-only sampler for the transferred padded mesh grid. Match the b-c diagonal,
// clamp and operation order of the tile query, including points outside the core.
export function meshGround({ H, NN, gx0, gz0, hs }) {
  return (x, z) => {
    const u = Math.min(Math.max((x - gx0) / hs, 0), NN - 1.001);
    const v = Math.min(Math.max((z - gz0) / hs, 0), NN - 1.001);
    const j = u | 0, i = v | 0, fx = u - j, fz = v - i, k = i * NN + j;
    const a = H[k], b = H[k + 1], c = H[k + NN], d = H[k + NN + 1];
    return fx + fz <= 1 ? a + (b - a) * fx + (c - a) * fz : d + (c - d) * (1 - fx) + (b - d) * (1 - fz);
  };
}
