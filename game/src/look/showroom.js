// The detailed look of small helpers: the pin's beacon and ribbon (pin.js) and the Garage's stand (garage.js)
import * as THREE from 'three';

// the beacon: a round shaft of light, soft at its edges, brightest near the ground
export function beacon(old, color) {
  const g = new THREE.CylinderGeometry(3, 3, 220, 64, 1, true); g.computeBoundingSphere();
  const m = new THREE.MeshBasicMaterial({ color, transparent: true, opacity: .28, depthWrite: false, fog: false, side: THREE.FrontSide });
  m.onBeforeCompile = shader => {
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBn, vBe; varying float vBy;').replace('#include <project_vertex>', '#include <project_vertex>\nvBn = normalMatrix * normal; vBe = -mvPosition.xyz; vBy = position.y + 110.0;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBn, vBe; varying float vBy;')
      .replace('#include <opaque_fragment>', `float thick = abs(dot(normalize(vBn), normalize(vBe))); diffuseColor.a = min(0.75, (0.12 + 0.62 * thick) * mix(0.72, 1.15, exp(-vBy / 14.0))) * (1.0 - smoothstep(190.0, 220.0, vBy)); outgoingLight *= 1.0 + 0.25 * thick;\n#include <opaque_fragment>`);
  };
  m.customProgramCacheKey = () => 'yr-pin-beacon'; old.geometry.dispose(); old.material.dispose(); old.geometry = g; old.material = m;
}

// chevrons with round ends on a strip whose edges melt into the road
export function chevrons() {
  const n = 512, c = document.createElement('canvas'); c.width = c.height = n; const g = c.getContext('2d');
  const soft = g.createLinearGradient(0, 0, n, 0); for (const [at, a] of [[0, 0], [.06, .75], [.14, 1], [.86, 1], [.94, .75], [1, 0]]) soft.addColorStop(at, `rgba(154,154,154,${a})`);
  g.fillStyle = soft; g.fillRect(0, 0, n, n);
  g.strokeStyle = '#fff'; g.lineCap = 'round'; g.lineJoin = 'round'; g.lineWidth = n * .135; g.beginPath(); g.moveTo(n * .17, n * .69); g.lineTo(n * .5, n * .33); g.lineTo(n * .83, n * .69); g.stroke();
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.ClampToEdgeWrapping; t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// the Garage's round stand: a chamfered dark plate with a steel edge, a satin floor with fine rings, and the soft shade under
// a vehicle. Its size is set by garage.js: one unit is the plate's radius
export function stand() {
  const at = [[0, .075], [.955, .075], [.972, .071], [.985, .057], [.99, .04], [.99, .01]], g = new THREE.LatheGeometry(at.map(p => new THREE.Vector2(...p)).reverse(), 160);
  const n = 1024, c = document.createElement('canvas'); c.width = c.height = n; const x = c.getContext('2d'), h = n / 2;
  x.fillStyle = '#26302e'; x.fillRect(0, 0, n, n); const light = x.createRadialGradient(h, h, 0, h, h, h); light.addColorStop(0, '#46534f'); light.addColorStop(.6, '#2c3835'); light.addColorStop(1, '#1b2321'); x.fillStyle = light; x.fillRect(0, 0, n, n);
  for (let r = 6; r < h; r += 3) { x.strokeStyle = `rgba(${r % 2 ? '255,255,255' : '0,0,0'},${.012 + .02 * ((r * 7919) % 13) / 13})`; x.lineWidth = 1.5; x.beginPath(); x.arc(h, h, r, 0, 7); x.stroke(); }
  x.strokeStyle = '#8fa39c'; x.lineWidth = 3; x.beginPath(); x.arc(h, h, h * .9, 0, 7); x.stroke();
  const p = g.attributes.position, uv = g.attributes.uv; for (let i = 0; i < p.count; i++) uv.setXY(i, .5 + p.getX(i) / 2, .5 - p.getZ(i) / 2);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
  const plate = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: t, roughness: .72, metalness: .05, envMapIntensity: .35 })); plate.position.y = -.08;
  const shade = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, color: '#000000' })); shade.position.y = .079;
  shade.material.onBeforeCompile = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vAt;').replace('#include <project_vertex>', '#include <project_vertex>\nvAt = position.xz;'); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vAt;').replace('#include <opaque_fragment>', `vec2 q = max(abs(vAt) * 2.0 - 0.42, 0.0) / 0.58; diffuseColor.a = 0.78 * pow(max(0.0, 1.0 - dot(q, q)), 1.6);\n#include <opaque_fragment>`); };
  shade.material.customProgramCacheKey = () => 'yr-stand-shade'; plate.add(shade);
  // the shade is as wide and long as what stands on it, whatever the plate's scale
  plate.userData.under = (size, scale) => shade.scale.set(size.x * 1.35 / scale, 1, size.z * 1.18 / scale);
  return plate;
}
