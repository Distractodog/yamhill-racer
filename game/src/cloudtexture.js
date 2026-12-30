// Periodic turbulence for the wet cloud deck. Make once, then let the mip chain
// remove detail towards the horizon. All octaves wrap at the same boundary.
import * as THREE from 'three';

export function cloudTexture() {
  const n = 256, field = new Float32Array(n * n), values = new Float32Array(n * n);
  let seed = 3209;
  for (let i = 0; i < values.length; i++) values[i] = (seed = seed * 16807 % 2147483647) / 2147483647 - .5;
  for (let size = 32, weight = .69; size >= 1; size /= 2, weight *= .64) {
    const mask = n / size - 1;
    for (let y = 0; y < n; y++) {
      const j = Math.floor(y / size), a = j * n, b = ((j + 1) & mask) * n;
      let v = y / size - j; v *= v * (3 - 2 * v);
      for (let x = 0; x < n; x++) {
        const i = Math.floor(x / size), k = (i + 1) & mask;
        let u = x / size - i; u *= u * (3 - 2 * u);
        field[y * n + x] += weight * ((1 - v) * ((1 - u) * values[a + i] + u * values[a + k])
          + v * ((1 - u) * values[b + i] + u * values[b + k]));
      }
    }
  }
  const pixels = new Uint8Array(n * n);
  for (let i = 0; i < pixels.length; i++) pixels[i] = Math.max(0, Math.min(255, 128 + 240 * field[i]));
  const texture = new THREE.DataTexture(pixels, n, n, THREE.RedFormat);
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  texture.generateMipmaps = true; texture.magFilter = THREE.LinearFilter;
  texture.minFilter = THREE.LinearMipmapLinearFilter; texture.needsUpdate = true;
  return texture;
}
