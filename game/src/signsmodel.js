// The shared material of the road signs (signs.js) with its picture of the alphabet, and which blocks are drawn.
import * as THREE from 'three';
import { weathered } from './groundlook.js';
import { nightUniform } from './nightlights.js';
import { ATLAS, GLYPHS, glyphWidth } from './signs.js';

export const SIGN_R = 260;
let shared = null;
export function signMaterial() {
  if (shared) return shared;
  const { cols, rows, cell, font } = ATLAS, canvas = document.createElement('canvas');
  canvas.width = cols * cell; canvas.height = rows * cell;
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = '#fff'; ctx.font = `bold ${Math.round(font * 1.36)}px Arial, Helvetica, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  [...GLYPHS].forEach((ch, i) => ctx.fillText(ch, (i % cols + .5) * cell, (Math.floor(i / cols) + 1) * cell - cell * .2, Math.min(cell - 4, glyphWidth(ch) * font)));
  const map = new THREE.CanvasTexture(canvas); map.colorSpace = THREE.NoColorSpace; map.anisotropy = 8;
  const mat = new THREE.MeshLambertMaterial({ map, vertexColors: true, flatShading: true });
  mat.onBeforeCompile = sh => {
    sh.uniforms.townNight = nightUniform;
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute float ink; varying float vInk;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvInk = ink;');
    // sign film throws lamp light straight back: at night plates near the camera stay readable, no lamp of their own
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nuniform float townNight; varying float vInk;')
      .replace('#include <map_fragment>', '').replace('#include <color_fragment>', `#include <color_fragment>
        float letter = abs(vInk) > 0.5 ? texture2D(map, vMapUv).g : 0.0, lamps = step(1.5, abs(vInk)) * step(abs(vInk), 2.5);
        // shop names: only the letters shine at night, never the wall behind them; dark ones turn pale for it
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(max(step(0.0, vInk), lamps * smoothstep(0.0, 0.5, townNight)) * 0.85 + 0.01), letter);
        diffuseColor.a = 1.0;`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        totalEmissiveRadiance += diffuseColor.rgb * townNight * (abs(vInk) > 1.5 ? 0.8 * (lamps > 0.5 ? letter : 1.0) * (1.0 - smoothstep(120.0, 250.0, length(vViewPosition))) : 0.35 * (1.0 - smoothstep(20.0, 110.0, length(vViewPosition))));`);
  };
  mat.customProgramCacheKey = () => 'yr-sign';
  return shared = weathered(mat, 'roof');
}
// r: Settings → Graphics shortens it with the other props
export function showSigns(blocks, cam, r = SIGN_R) {
  for (const b of blocks) b.mesh.visible = Math.hypot(Math.max(0, Math.abs(b.cx - cam.x) - 125), Math.max(0, Math.abs(b.cz - cam.z) - 125)) < r && Math.abs(cam.y - b.y) < 300;
}
