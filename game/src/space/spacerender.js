import * as THREE from 'three';
import { createNearSurface } from './nearsurface.js';
import { BODIES, bodyPositions, asteroidField, eclipticRotation, C_LIGHT, R_EARTH } from './solarsystem.js';

const DEG = Math.PI / 180;
// SphereGeometry's u=(longitude+180)/360, v=(latitude+90)/180 gives
// (cos(lat) cos(lon), sin(lat), -cos(lat) sin(lon). Rows are local east/up/south.
export function earthTextureRotation(out = new THREE.Quaternion()) {
  const lat = 45.2 * DEG, lon = -123.2 * DEG;
  const s = Math.sin(lat), c = Math.cos(lat), sl = Math.sin(lon), cl = Math.cos(lon);
  return out.setFromRotationMatrix(new THREE.Matrix4().set(
    -sl, 0, -cl, 0,
    c * cl, s, -c * sl, 0,
    s * cl, -c, -s * sl, 0,
    0, 0, 0, 1));
}
const vertexShader = `
  varying vec3 vPoint;

  void main() {
    vPoint = position;

    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;
const surfaceFragment = `
  uniform vec3 baseColor, landColor, sandColor, spotColor, sunDirection;
  uniform float style, redSpot, smoothSurface;
  varying vec3 vPoint;

  float noise(vec3 p) {
    return sin(p.x * 7.0 + sin(p.z * 5.0)) * sin(p.y * 8.0 - p.z * 3.0)
      + 0.35 * sin(dot(p, vec3(19.0, 13.0, 23.0)));
  }
  void main() {
    vec3 p = normalize(vPoint), col = baseColor;
    if (style > 1.5 && style < 2.5) {
      float bands = sin(p.y * 57.0 + sin(p.x * 8.0 + p.z * 9.0) * 0.5);
      col *= 0.86 + 0.14 * bands + 0.05 * sin(p.y * 113.0);
      float lon = atan(p.z, p.x);
      float oval = pow((lon - 0.45) / 0.22, 2.0) + pow((p.y + 0.36) / 0.085, 2.0);
      col = mix(col, spotColor, redSpot * (1.0 - smoothstep(0.65, 1.0, oval)));
    } else if (style > 2.5) {
      float continent = noise(p);
      vec3 land = mix(landColor, sandColor, smoothstep(0.15, 0.8, abs(p.y)));
      col = mix(col, land, smoothstep(0.12, 0.20, continent));
      col = mix(col, vec3(0.82, 0.88, 0.90), smoothstep(0.88, 0.97, abs(p.y)));
    }
    vec3 n = normalize(cross(dFdx(vPoint), dFdy(vPoint)));
    if (dot(n, p) < 0.0) n = -n;
    n = smoothSurface >= .999 ? p : normalize(mix(n, p, smoothSurface));
    float light = style < 0.5 ? 1.0 : 0.025 + 0.975 * max(0.0, dot(n, sunDirection));
    gl_FragColor = vec4(col * light, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

function surfaceMaterial(body) {
  return new THREE.ShaderMaterial({ vertexShader, fragmentShader: surfaceFragment,
    uniforms: {
      baseColor: { value: new THREE.Color(body.color) },
      landColor: { value: new THREE.Color(0x63845b) }, sandColor: { value: new THREE.Color(0xb9a373) },
      spotColor: { value: new THREE.Color(0xaa4e35) }, sunDirection: { value: new THREE.Vector3(1, 0, 0) },
      style: { value: body.kind === 'star' ? 0 : body.kind === 'gas' ? 2 : body.kind === 'earth' ? 3 : 1 },
      redSpot: { value: body.id === 'jupiter' ? 1 : 0 }, smoothSurface: { value: 0 },
    }, toneMapped: false });
}

// Camera-relative centres and radii receive exactly the same factor, preserving
// angular silhouettes. Within 1 Mm of a surface retain true metres; blend out
// over the next 4 Mm so landing approaches never change scale abruptly.
function renderScale(distance, radius) {
  const gap = Math.max(0, distance - radius);
  if (gap <= 1e6 || distance <= 1e6) return 1;
  let t = Math.min(1, (gap - 1e6) / 4e6);
  t *= t * (3 - 2 * t);
  const compressed = Math.min(9e6, 1e6 + 1e5 * Math.log1p((distance - 1e6) / 1e6));
  return (1 - t) + compressed / distance * t;
}

/** Standalone pass: call update then render before the world/ship foreground.
 * render preserves renderer.autoClear and clears only depth; the caller owns the
 * colour clear and sky blend. Earth's photo is requested only above the sky fade.
 */
export function createSpaceView({ renderer }) {
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(60, 1, 1, 1e7);
  scene.name = 'space';
  const nearSurface = createNearSurface(scene);
  const low = new THREE.IcosahedronGeometry(1, 4), high = new THREE.IcosahedronGeometry(1, 64);
  const positions = bodyPositions(Date.now()), field = asteroidField(7183), entries = [];
  const frame = new THREE.Matrix3(), frame4 = new THREE.Matrix4(), frameQuat = new THREE.Quaternion();
  const inverse = new THREE.Quaternion(), delta = new THREE.Vector3();
  const axis = new THREE.Vector3(1, 0, 0), instance = new THREE.Object3D();
  const sunLight = new THREE.DirectionalLight(0xffffff, 2);
  scene.add(sunLight, sunLight.target, new THREE.AmbientLight(0xffffff, .025));
  for (let j = 0; j < BODIES.length; j++) {
    const body = BODIES[j], root = new THREE.Group(), material = surfaceMaterial(body);
    const mesh = new THREE.Mesh(low, material);
    root.name = body.id; mesh.name = `${body.id}-surface`; root.add(mesh); scene.add(root);
    // Local +y is the pole; rotate it to ecliptic +z, then apply a simple axial tilt.
    const tilt = new THREE.Quaternion().setFromAxisAngle(axis, (90 + body.tilt) * DEG);
    entries.push({ body, root, mesh, material, tilt });
  }

  const saturn = entries.find(e => e.body.id === 'saturn');
  const ringGeometry = new THREE.RingGeometry(1.21, 2.40, 160, 1);
  ringGeometry.rotateX(-Math.PI / 2);
  const ringMaterial = new THREE.ShaderMaterial({ vertexShader, fragmentShader: `
    uniform vec3 tint;
    varying vec3 vPoint;
    void main() {
      float r = length(vPoint.xz);
      float band = 0.58 + 0.20 * sin(r * 110.0) + 0.10 * sin(r * 261.0);
      float gap = smoothstep(2.00, 2.025, r) * (1.0 - smoothstep(2.085, 2.11, r));
      float edge = smoothstep(1.21, 1.28, r) * (1.0 - smoothstep(2.34, 2.40, r));
      gl_FragColor = vec4(tint * (0.75 + band * 0.25), edge * band * (1.0 - 0.96 * gap));
      #include <colorspace_fragment>
    }`, uniforms: { tint: { value: new THREE.Color(0xc6b58c) } },
    transparent: true, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true, toneMapped: false });
  const rings = new THREE.Mesh(ringGeometry, ringMaterial); rings.name = 'saturn-rings'; saturn.root.add(rings);

  const earth = entries.find(e => e.body.id === 'earth');
  const earthGeometry = new THREE.SphereGeometry(1, 256, 128);
  const earthRotation = earthTextureRotation();
  const earthPhotoMaterial = new THREE.MeshLambertMaterial({ toneMapped: false });
  earth.mesh.geometry = earthGeometry;
  let earthRequested = false, earthTexture = null;
  function loadEarthTexture() {
    if (earthRequested || disposed) return;
    earthRequested = true;
    // NASA Blue Marble Next Generation, July 2004, topography/bathymetry.
    try {
      new THREE.TextureLoader().load(new URL('../../assets/space/earth.jpg', import.meta.url).href, texture => {
        if (disposed) { texture.dispose(); return; }
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.anisotropy = renderer.capabilities?.getMaxAnisotropy() ?? 1;
        texture.generateMipmaps = true;
        texture.minFilter = THREE.LinearMipmapLinearFilter;
        earthTexture = texture;
        earthPhotoMaterial.map = texture;
        earthPhotoMaterial.needsUpdate = true;
        earth.mesh.material = earthPhotoMaterial;
        earth.root.quaternion.copy(earthRotation);
      }, undefined, () => {});
    } catch { /* No image support (e.g. Node), retain the procedural fallback. */ }
  }
  const atmosphereMaterial = new THREE.ShaderMaterial({
    vertexShader: `varying vec3 n, eye;
      void main() { vec4 p = modelViewMatrix * vec4(position, 1.0);
        n = normalize(normalMatrix * normal); eye = -p.xyz; gl_Position = projectionMatrix * p; }`,
    fragmentShader: `varying vec3 n, eye;
      void main() { float rim = pow(1.0 - abs(dot(normalize(n), normalize(eye))), 3.0);
        gl_FragColor = vec4(0.06, 0.24, 0.65, rim * 0.48);
        #include <colorspace_fragment>
      }`, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const atmosphere = new THREE.Mesh(high, atmosphereMaterial);
  atmosphere.name = 'earth-atmosphere'; atmosphere.scale.setScalar(1.012); earth.root.add(atmosphere);

  // A camera-facing procedural sprite: no canvas/texture or image download.
  const glowGeometry = new THREE.PlaneGeometry(1, 1);
  const glowMaterial = new THREE.ShaderMaterial({
    vertexShader: `varying vec2 vUv;
      void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: `varying vec2 vUv;
      void main() { float r = length(vUv - 0.5) * 2.0;
        float glow = pow(max(0.0, 1.0 - r), 3.0);
        gl_FragColor = vec4(1.0, 0.56, 0.14, glow * 0.6);
        #include <colorspace_fragment>
      }`, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  const glow = new THREE.Mesh(glowGeometry, glowMaterial); glow.name = 'sun-glow'; scene.add(glow);

  const starPositions = new Float32Array(3000 * 3), starColors = new Float32Array(3000 * 3);
  let randomState = 379;
  function random() { randomState = (Math.imul(randomState, 1664525) + 1013904223) >>> 0; return randomState / 4294967296; }
  for (let j = 0; j < 3000; j++) {
    const y = random() * 2 - 1, a = random() * Math.PI * 2, r = Math.sqrt(1 - y * y), bright = .3 + random() * .7;
    starPositions.set([r * Math.cos(a) * 9e6, y * 9e6, r * Math.sin(a) * 9e6], j * 3);
    starColors.set([bright, bright * .93, bright * .86], j * 3);
  }
  const starGeometry = new THREE.BufferGeometry();
  starGeometry.setAttribute('position', new THREE.BufferAttribute(starPositions, 3));
  starGeometry.setAttribute('color', new THREE.BufferAttribute(starColors, 3));
  const starMaterial = new THREE.PointsMaterial({ size: 1.3, sizeAttenuation: false, vertexColors: true,
    depthWrite: false, depthTest: false, toneMapped: false });
  const stars = new THREE.Points(starGeometry, starMaterial);
  stars.name = 'space-stars'; stars.renderOrder = -1000; stars.frustumCulled = false; scene.add(stars);

  // Camera-relative particles in a cylinder whose +z axis follows velocity.
  // All buffers and scratch objects are created once; slow flight skips the loop.
  const streakCount = 800, streakData = new Float32Array(streakCount * 6);
  const streakSeeds = new Float32Array(streakCount * 3);
  for (let j = 0; j < streakCount; j++) {
    const a = random() * Math.PI * 2, r = 1800 + random() * 10000;
    streakSeeds[j * 3] = Math.cos(a) * r;
    streakSeeds[j * 3 + 1] = Math.sin(a) * r;
    streakSeeds[j * 3 + 2] = random() * 24000 - 12000;
  }
  const streakGeometry = new THREE.BufferGeometry();
  const streakAttribute = new THREE.BufferAttribute(streakData, 3).setUsage(THREE.DynamicDrawUsage);
  streakGeometry.setAttribute('position', streakAttribute);
  const streakMaterial = new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true,
    opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true, toneMapped: false });
  const streaks = new THREE.LineSegments(streakGeometry, streakMaterial);
  streaks.name = 'warp-streaks'; streaks.frustumCulled = false; streaks.visible = false;
  scene.add(streaks);
  const streakAxis = new THREE.Vector3(0, 0, 1), velocityDirection = new THREE.Vector3();
  let lastTime = NaN, fovKick = 0;

  const rockGeometry = new THREE.IcosahedronGeometry(1, 0);
  const rockMaterial = new THREE.MeshLambertMaterial({ color: 0x8b8375, flatShading: true });
  const rocks = new THREE.InstancedMesh(rockGeometry, rockMaterial, 200);
  rocks.name = 'belt-asteroids'; rocks.count = 0; rocks.frustumCulled = false;
  rocks.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(rocks);
  let lastDate = NaN, disposed = false;

  function update(camPosS, camQuat, fovDeg, aspect, nowDate, hiddenBodyId = null, opts = null) {
    if (disposed) return;
    if (skyFade(camPosS.length() - R_EARTH) > 0) loadEarthTexture();
    const time = performance.now() / 1000;
    const dt = Math.max(0, Math.min(.1, opts?.dt ?? (Number.isFinite(lastTime) ? time - lastTime : 1 / 60)));
    lastTime = time;
    const speed = opts?.velocity?.length() ?? 0, fraction = speed / C_LIGHT;
    const strength = Math.max(0, Math.min(1, Math.log10(Math.max(.001, fraction) / .001) / 3));
    fovKick += (strength * 10 - fovKick) * (1 - Math.exp(-dt / .35));
    fovDeg += fovKick;
    streaks.visible = fraction > .001;
    if (streaks.visible) {
      velocityDirection.copy(opts.velocity).multiplyScalar(1 / speed);
      streaks.quaternion.setFromUnitVectors(streakAxis, velocityDirection);
      streakMaterial.opacity = strength * .85;
      const length = 40 + strength * 2400, travel = dt * (2000 + strength * 30000);
      for (let j = 0; j < streakCount; j++) {
        const k = j * 3, v = j * 6;
        const z = ((streakSeeds[k + 2] - travel + 12000) % 24000 + 24000) % 24000 - 12000;
        streakSeeds[k + 2] = z;
        streakData[v] = streakData[v + 3] = streakSeeds[k];
        streakData[v + 1] = streakData[v + 4] = streakSeeds[k + 1];
        streakData[v + 2] = z; streakData[v + 5] = z + length;
      }
      streakAttribute.needsUpdate = true;
    }
    const stamp = Number(nowDate);
    if (stamp !== lastDate) {
      bodyPositions(stamp, positions); field.update(stamp); eclipticRotation(stamp, frame);
      frame4.setFromMatrix3(frame); frameQuat.setFromRotationMatrix(frame4); lastDate = stamp;
    }
    camera.position.set(0, 0, 0); camera.quaternion.copy(camQuat);
    const sun = positions.get('sun');
    sunLight.position.subVectors(sun, camPosS).normalize().multiplyScalar(1000);
    stars.quaternion.copy(frameQuat);
    let nearest = -1, closest = Infinity;
    for (let j = 0; j < entries.length; j++) {
      const e = entries[j], gap = positions.get(e.body.id).distanceTo(camPosS) - e.body.radius;
      if (gap < closest) { closest = gap; nearest = j; }
    }
    const nearBody = entries[nearest]?.body;
    nearSurface.update(nearBody, nearBody && positions.get(nearBody.id), camPosS, sun);
    let far = 1e7;
    for (let j = 0; j < entries.length; j++) {
      const e = entries[j], p = positions.get(e.body.id);
      e.root.visible = e.body.id !== hiddenBodyId;
      if (!e.root.visible) continue;
      const clearance = camPosS.distanceTo(p) - e.body.radius;
      e.material.uniforms.smoothSurface.value = Math.max(0, Math.min(1, (500000 - clearance) / 200000));
      delta.subVectors(p, camPosS);
      const d = delta.length(), scale = renderScale(d, e.body.radius);
      e.root.position.copy(delta).multiplyScalar(scale);
      e.root.scale.setScalar(e.body.radius * scale);
      e.root.quaternion.copy(frameQuat).multiply(e.tilt);
      // Earth is fixed to the local map frame; procedural geography must not slide
      // under a stationary ship as the sidereal rotation changes.
      if (e.body.id === 'earth') {
        if (earthTexture) e.root.quaternion.copy(earthRotation);
        else e.root.quaternion.setFromAxisAngle(axis, -(90 - 45.2) * DEG);
      }
      inverse.copy(e.root.quaternion).invert();
      e.material.uniforms.sunDirection.value.subVectors(sun, p).normalize().applyQuaternion(inverse);
      e.mesh.geometry = e === earth ? earthGeometry : j === nearest && closest < e.body.radius * 4 ? high : low;
      // At a giant's surface its true-scale centre can be > 10 Mm away. Expand
      // far only then; near also adapts to surface clearance to retain precision.
      far = Math.max(far, (d + e.body.radius * (e.body.id === 'saturn' ? 2.4 : 1.02)) * scale * 1.1);
      if (e.body.id === 'sun') {
        glow.position.copy(e.root.position); glow.quaternion.copy(camQuat);
        glow.scale.setScalar(e.body.radius * scale * 6);
      }
    }
    atmosphere.geometry = earth.mesh.geometry;
    rocks.count = 0;
    for (let j = 0; j < field.length && rocks.count < 200; j++) {
      const rock = field[j]; delta.subVectors(rock.pos, camPosS);
      const d = delta.length();
      if (d > 5e7) continue;
      const scale = renderScale(d, rock.radius);
      instance.position.copy(delta).multiplyScalar(scale);
      instance.scale.setScalar(rock.radius * scale); instance.updateMatrix();
      rocks.setMatrixAt(rocks.count++, instance.matrix);
    }
    if (rocks.count) rocks.instanceMatrix.needsUpdate = true;
    const near = Math.max(1, Math.min(1000, Math.max(0, closest) * .001));
    if (camera.fov !== fovDeg || camera.aspect !== aspect || camera.far !== far || camera.near !== near) {
      camera.fov = fovDeg; camera.aspect = aspect; camera.far = far; camera.near = near; camera.updateProjectionMatrix();
    }
    camera.updateMatrixWorld(); scene.updateMatrixWorld();
  }
  function render() {
    if (disposed) return;
    const old = renderer.autoClear;
    try { renderer.autoClear = false; renderer.clearDepth(); renderer.render(scene, camera); }
    finally { renderer.autoClear = old; }
  }
  function skyFade(altitudeM) {
    const t = Math.max(0, Math.min(1, (altitudeM - 15000) / 45000));
    return t * t * (3 - 2 * t);
  }
  function dispose() {
    if (disposed) return;
    disposed = true; nearSurface.dispose();
    earthTexture?.dispose(); earthPhotoMaterial.dispose(); earthGeometry.dispose();
    low.dispose(); high.dispose(); ringGeometry.dispose(); glowGeometry.dispose(); starGeometry.dispose(); streakGeometry.dispose(); rockGeometry.dispose();
    for (let j = 0; j < entries.length; j++) entries[j].material.dispose();
    ringMaterial.dispose(); atmosphereMaterial.dispose(); glowMaterial.dispose(); starMaterial.dispose(); streakMaterial.dispose(); rockMaterial.dispose();
    rocks.dispose(); scene.clear();
  }
  return { scene, camera, update, render, skyFade, dispose };
}
