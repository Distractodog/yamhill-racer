import * as THREE from 'three';

// A hemisphere with densely spaced rings at the camera's sub-point. Geometry is
// built once in surface-local coordinates: subtracting a planet-sized centre in
// a GPU vertex shader would lose the centimetres needed at touchdown.
export function createNearSurface(scene) {
  const rings = 192, slices = 128, positions = [], normals = [], indices = [];
  for (let r = 0; r <= rings; r++) {
    const angle = Math.PI / 2 * (r / rings) ** 3;
    const y = -2 * Math.sin(angle / 2) ** 2, radius = Math.sin(angle);
    for (let s = 0; s <= slices; s++) {
      const azimuth = s / slices * Math.PI * 2;
      const x = radius * Math.cos(azimuth), z = radius * Math.sin(azimuth);
      positions.push(x, y, z); normals.push(x, 1 + y, z);
      if (r < rings && s < slices) {
        const a = r * (slices + 1) + s, b = a + slices + 1;
        indices.push(a, a + 1, b, a + 1, b + 1, b);
      }
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geometry.setIndex(indices);
  const material = new THREE.ShaderMaterial({
    uniforms: { tint: { value: new THREE.Color() }, sunDirection: { value: new THREE.Vector3() } },
    vertexShader: 'varying vec3 n; void main() { n = normal; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `uniform vec3 tint, sunDirection; varying vec3 n;
      void main() { gl_FragColor = vec4(tint * (.025 + .975 * max(0.0, dot(normalize(n), sunDirection))), 1.0);
      #include <colorspace_fragment>
      }`,
    toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
  });
  const mesh = new THREE.Mesh(geometry, material); mesh.name = 'near-body-curvature';
  mesh.visible = false; scene.add(mesh);
  const up = new THREE.Vector3(0, 1, 0), normal = new THREE.Vector3(), inverse = new THREE.Quaternion();
  return {
    update(body, center, camera, sun) {
      mesh.visible = !!body && body.kind === 'solid' && camera.distanceTo(center) - body.radius < 300000;
      if (!mesh.visible) return;
      normal.subVectors(camera, center).normalize();
      mesh.position.subVectors(center, camera).addScaledVector(normal, body.radius);
      mesh.quaternion.setFromUnitVectors(up, normal); mesh.scale.setScalar(body.radius);
      inverse.copy(mesh.quaternion).invert();
      material.uniforms.tint.value.set(body.color);
      material.uniforms.sunDirection.value.subVectors(sun, center).normalize().applyQuaternion(inverse);
    },
    dispose() { geometry.dispose(); material.dispose(); scene.remove(mesh); },
  };
}
