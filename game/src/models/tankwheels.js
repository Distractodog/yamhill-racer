// The Tank's wheels: tyre and rim (spin.children[0] and [1]) in a holder at each wheel place, parked on their springs.
import * as THREE from 'three';

function wheelGeometry(r, width, { rimR = r * .64, spokes = 5, segs = 16, side = 1, spokeW = .05 } = {}) {
  const hw = width / 2, V = (a, b) => new THREE.Vector2(a, b);
  const lathe = (pts, n = segs) => new THREE.LatheGeometry(pts, n).toNonIndexed();
  // lathe turns about +y: profile points (radius, axial). Order makes the surfaces face outward.
  const tyreParts = [
    lathe([V(rimR, -hw + .02), V(r - .045, -hw), V(r, -hw + .05), V(r, hw - .05), V(r - .045, hw), V(rimR, hw - .02)]),
    lathe([V(rimR, hw - .02), V(rimR * .84, hw - .072), V(.001, hw - .075)]),   // dark face behind the spokes
    lathe([V(.001, -hw + .02), V(rimR, -hw + .02)]),                          // inner side, closed
  ];
  const rimParts = [
    lathe([V(rimR * 1.015, hw - .005), V(rimR * .88, hw - .03), V(rimR * .86, hw - .07)]),  // rim lip
    lathe([V(rimR * .2, hw - .06), V(rimR * .2, hw - .012), V(rimR * .08, hw - .004), V(.001, hw - .004)], 8),
  ];
  for (let i = 0; i < spokes; i++) {
    const a = i / spokes * Math.PI * 2, len = rimR * .7, g = new THREE.BoxGeometry(spokeW, len, .025).toNonIndexed();
    // box in the wheel face plane (axial = y here, so the spoke runs in x/z), tapered back toward the face
    g.rotateX(Math.PI / 2).translate(0, hw - .03, 0); g.translate(0, 0, rimR * .18 + len / 2); g.rotateY(a);
    rimParts.push(g);
  }
  const join = parts => {
    const pos = [];
    for (const g of parts) { pos.push(...g.attributes.position.array); g.dispose(); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.rotateZ(-Math.PI / 2);               // lathe axis +y → +x (outer face)
    if (side < 0) g.rotateY(Math.PI);
    g.computeVertexNormals(); return g;
  };
  return { tyre: join(tyreParts), rim: join(rimParts) };
}

// Wheels at the physics mounts (carmodel.js WHEEL_POS scaled by the type), sat at the parked suspension stance.
// Returns userData.wheels entries { holder, spin, restY, r, front, hubWidth } (hubWidth: the Garage hub / disc wheel
// styles, cosmetics.js, sized to these tyres).
export function buildWheels(root, wheelPos, p, suspension, tyreMat, rimMat, opts) {
  const stance = .3 - suspension.restLength + p.mass * 24 / (4 * suspension.springK);
  return wheelPos.map(([x, y, z, front]) => {
    const holder = new THREE.Group(); holder.position.set(x * p.width, y + stance, z * p.length); root.add(holder);
    const spin = new THREE.Group(); holder.add(spin);
    const g = wheelGeometry(p.radius, opts.width, { ...opts, side: Math.sign(x) });
    const tyre = new THREE.Mesh(g.tyre, tyreMat), rim = new THREE.Mesh(g.rim, rimMat);
    tyre.castShadow = true; spin.add(tyre, rim);
    return { holder, spin, restY: y, r: p.radius, front, hubWidth: opts.width + .01 };
  });
}
