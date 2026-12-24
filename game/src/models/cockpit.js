// First-person-only fittings. +z forward; all dimensions are relative to the pilot's eye.
// Static fittings merge into two meshes. Needles share one instanced draw; instrument updates allocate nothing.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// The jets' panel: two screens and a dial, all above the bottom of the narrowest view (68°, -.50 on the panel) at any
// screen size. The spaceship keeps its own, deeper panel and no night lighting.
const JET_PANEL = { y: -.392, box: [.215, .172, -.397], screen: [.192, .15], keys: [.038, .016, .007, -.4775], horizon: .064, bezel: .069,
  wings: .05, post: [.02, -.402], rings: [.031, .062], axes: [.14, .13], returns: [[.022, .03], [-.033, -.019], [0, 0]], dial: .06, stick: -.462 };
const SHIP_PANEL = { y: -.43, box: [.235, .205, -.43], screen: [.207, .177], keys: [.043, .016, .008, -.535], horizon: .077, bezel: .082,
  wings: .06, post: [.023, -.442], rings: [.036, .071], axes: [.16, .15], returns: [[.026, .035], [-.038, -.022], [0, 0]], dial: .055, stick: -.43 };
const PANEL_LIGHT = 0xffc27a;                 // warm instrument lighting
// A finished, closed cabin (fighter): `fit` = { panel, head, fov, shield, build(tools) } (fightercockpit.js) takes the place of
// everything but the instruments, and nothing is built before the first look from inside: until then userData.cockpit
// only holds the eye and build().
export function addCockpit(root, spec) {
  if (!spec.fit) return build(root, spec);
  const wreck = root.userData.wreck, { head, fov, shield } = spec.fit; let wrecked = false;
  root.userData.wreck = on => { wreck(on); wrecked = on; };
  root.userData.cockpit = { eye: spec.eye, head, fov, shield, update() {}, build() { build(root, spec, wrecked); return root.userData.cockpit; } };
}
function build(root, { style, eye, width = .52, depth = .8, blockers = [], fit = null }, crashed = false) {
  const group = new THREE.Group(); group.name = 'cockpit'; group.visible = false;
  if (fit?.own) return buildOwn(root, group, eye, blockers, fit, crashed);
  // Optional lateral seat coordinate: translate the first-person deck around the eye.
  // The camera's existing height/forward convention and exterior framing stay unchanged.
  group.position.set(style === 'airliner' ? -(eye[2] ?? 0) : 0, eye[0], eye[1]); root.add(group);
  const solid = [], lit = [], night = [], dials = [];
  const ship = root.name === 'jet-ship', P = ship ? SHIP_PANEL : fit?.panel ?? JET_PANEL, top = P.top ?? -.31;
  let attitude = null;
  const dark = 0x30353a, edge = 0x788287, leather = 0x393532, face = style === 'prop' ? 0x59584f : 0x343e44;
  const jet = style === 'fighter' || style === 'stealth', heli = style === 'heli', airliner = style === 'airliner';
  function part(g, color, x, y, z, luminous = false) {
    const geo = g.index ? g.toNonIndexed() : g;
    if (geo !== g) g.dispose();
    geo.translate(x, y, z); geo.deleteAttribute('uv');
    const c = new THREE.Color(color), colors = new Float32Array(geo.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) { colors[i] = c.r; colors[i + 1] = c.g; colors[i + 2] = c.b; }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    (luminous ? lit : solid).push(geo);
  }
  const box = (w, h, d, x, y, z, color = dark, luminous = false) => part(new THREE.BoxGeometry(w, h, d), color, x, y, z, luminous);
  function bar(a, b, r = .009, color = edge) {
    const start = new THREE.Vector3(...a), end = new THREE.Vector3(...b), delta = end.clone().sub(start);
    const geo = new THREE.BoxGeometry(r * 2, delta.length(), r * 2);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), delta.normalize()));
    start.add(end).multiplyScalar(.5); part(geo, color, ...start);
  }
  // Slightly overhanging, warm charcoal coaming with a stitched-looking inset edge.
  if (!fit) {
    box(width * 2, .31, .09, 0, -.46, depth, face);
    box(width * 2 + .06, .035, .10, 0, -.29, depth - .015, leather);
    box(width * 2 + .04, .012, .018, 0, -.306, depth - .075, 0x696056);
  }
  const plane = (w, h, x, y, z, color, angle = 0) =>
    part(new THREE.PlaneGeometry(w, h).rotateZ(angle).rotateY(Math.PI), color, x, y, z, true);
  function ring(x, y, r, color, z = depth - .055, segments = 16) {
    part(new THREE.RingGeometry(r * .86, r, segments).rotateY(Math.PI), color, x, y, z, true);
  }
  function gauge(x, y, r = .066, signal = 'speed') {
    ring(x, y, r, 0x8e9999);
    part(new THREE.CircleGeometry(r * .85, 16).rotateY(Math.PI), 0x111d24, x, y, depth - .056, true);
    for (let i = 0; i < 8; i++) {
      const angle = -Math.PI * .75 + i / 7 * Math.PI * 1.5;
      plane(.004, r * .16, x - Math.sin(angle) * r * .68, y + Math.cos(angle) * r * .68,
        depth - .058, i === 7 ? 0xd98462 : 0xd5d6bc, -angle);
    }
    part(new THREE.CircleGeometry(r * .1, 8).rotateY(Math.PI), 0xbdbba7, x, y, depth - .063, true);
    dials.push({ x, y, r, signal });
    if (!airliner || x > 0) halo(x, y, r);           // (the jumbo's co-pilot side stays dark)
  }
  // Night lighting: soft pools of light on the panel round the instruments (fading to nothing at the edge) and
  // a flood strip under the glare shield. One mesh, drawn only while it's dark.
  function pool(g, shade, x, y, z) {
    const p = g.attributes.position, colors = new Float32Array(p.count * 4), c = new THREE.Color(PANEL_LIGHT);
    for (let i = 0; i < p.count; i++) colors.set([c.r, c.g, c.b, shade(p.getX(i), p.getY(i))], i * 4);
    g.setAttribute('color', new THREE.BufferAttribute(colors, 4)); g.deleteAttribute('uv');
    const flat = g.toNonIndexed(); g.dispose(); flat.rotateY(Math.PI).translate(x, y, z); night.push(flat);
    const q = flat.attributes.position;                              // never above the panel's top edge
    for (let i = 0; i < q.count; i++) if (q.getY(i) > top) q.setY(i, top);
  }
  function halo(x, y, r, z = depth - .052) {
    pool(new THREE.RingGeometry(r * .98, r * 1.7, 10), (px, py) => Math.hypot(px, py) < r * 1.2 ? .38 : 0, x, y, z);
  }
  if (jet) {
    for (const side of [-1, 1]) {
      const x = side * width * .56;
      box(P.box[0], P.box[1], .012, x, P.box[2], depth - .055, 0x151c20);
      plane(P.screen[0], P.screen[1], x, P.box[2], depth - .063, 0x102a2d);
      for (const k of [-2, -1, 0, 1, 2])
        plane(P.keys[1], P.keys[2], x + k * P.keys[0], P.keys[3], depth - .064, 0x93a899);
      halo(x, P.y, .088, depth - .052);
    }
    // A bounded circular attitude display. The shader moves only the horizon inside its fixed bezel.
    const uniforms = { bank: { value: 0 }, pitch: { value: 0 },
      sky: { value: new THREE.Color(0x397d9c) }, ground: { value: new THREE.Color(0x926843) } };
    const display = new THREE.ShaderMaterial({ uniforms, side: THREE.DoubleSide,
      vertexShader: `varying vec2 dial; void main() { dial = position.xy / ${P.horizon};
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: `varying vec2 dial; uniform float bank; uniform float pitch; uniform vec3 sky; uniform vec3 ground;
        void main() { float h = dot(dial, vec2(sin(bank), cos(bank))) + pitch;
          vec3 color = mix(ground, sky, smoothstep(-.02, .02, h));
          color = mix(color, vec3(.75), 1.0-smoothstep(.015, .035, abs(h)));
          gl_FragColor = vec4(color, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }` });
    attitude = new THREE.Mesh(new THREE.CircleGeometry(P.horizon, 24), display);
    attitude.position.set(width * .56, P.y, depth - .067); group.add(attitude);
    ring(width * .56, P.y, P.bezel, 0x668e8a, depth - .068);
    plane(P.wings, .005, width * .56, P.y, depth - .071, 0xefe5ad);
    plane(.005, P.post[0], width * .56, P.post[1], depth - .071, 0xefe5ad);
    // Radar range rings, cardinal axes, ownship and a pair of returns.
    const radarX = -width * .56;
    for (const r of P.rings) ring(radarX, P.y, r, 0x4c927f, depth - .067);
    plane(P.axes[0], .002, radarX, P.y, depth - .069, 0x4c927f);
    plane(.002, P.axes[1], radarX, P.y, depth - .069, 0x4c927f);
    for (const [x, y] of P.returns)
      plane(.009, .009, radarX + x, P.y + y, depth - .071, 0xc1e7ac, Math.PI / 4);
    gauge(0, P.y, P.dial);
    // Open HUD combiner frame: clear centre preserves the horizon, etched green reference marks.
    if (!fit) {
      for (const s of [-1, 1]) bar([s * .15, -.27, depth], [s * .15, .04, depth + .09], .006);
      bar([-.15, .04, depth + .09], [.15, .04, depth + .09], .006);
    }
    box(.10, .004, .004, 0, -.075, depth + .075, 0x68cda2, true);
    box(.004, .026, .004, 0, -.075, depth + .075, 0x68cda2, true);
  } else if (airliner) {
    // Captain's primary instruments sit ahead, clear of the lower-left HUD overlay.
    for (const side of [-1, 1]) {
      const x = side * .43;
      gauge(x + .12, -.39, .065, 'speed');
      gauge(x - .12, -.39, .065, 'altitude');
      const screenX = x - .31;
      box(.22, .14, .014, screenX, -.41, depth - .055, 0x151c20);
      plane(.20, .12, screenX, -.41, depth - .065, 0x143c40);
      plane(.15, .003, screenX, -.41, depth - .068, 0x7ba9a5);
      plane(.003, .09, screenX, -.41, depth - .068, 0x7ba9a5);
    }
    box(.29, .24, .6, 0, -.65, .33, face); // centre pedestal and four thrust levers
    for (const x of [-.09, -.03, .03, .09]) box(.025, .09, .04, x, -.49, .43, 0xd6d1b9);
    // Shallow, light overhead: only its front edge is in view, even at cruise FOV.
    box(.48, .035, .12, 0, .65, .72, 0x8b9499, true);
    for (const z of [.69, .75]) for (const x of [-.12, .12])
      box(.022, .012, .025, x, .625, z, 0xd7d4bd, true);
    bar([0, -.34, depth + .08], [0, .64, depth * .88], .0065); // windscreen centre post
  } else {
    // The three main dials ahead (airspeed on the left); throttle and heading beside them, or below in the deep
    // helicopter panel. All above the bottom of the narrowest view.
    gauge(heli ? .23 : .155, heli ? -.395 : -.393, .066, heli ? 'rotor' : 'speed');
    gauge(0, heli ? -.395 : -.393, .066, 'altitude');
    gauge(heli ? -.23 : -.155, heli ? -.395 : -.393, .066, 'climb');
    gauge(heli ? .115 : .29, heli ? -.525 : -.405, .05, 'throttle');
    gauge(heli ? -.115 : -.29, heli ? -.525 : -.405, .05, 'heading');
  }
  // floodlight strip under the glare shield, brightest at the top
  pool(new THREE.PlaneGeometry(width * 1.92, .17, 1, 2), (px, py) => py > .05 ? .24 : py > -.01 ? .07 : 0, 0, top - .085, depth - .0505);
  // Sills, side consoles, seat bolsters and the headrest behind the eye.
  if (!fit) for (const s of [-1, 1]) {
    box(.10, .44, depth + .45, s * (width + .035), -.45, depth * .4, face);
    box(.14, .035, depth + .47, s * (width + .035), -.22, depth * .4, leather);
    bar([s * (width - .025), -.20, -.08], [s * (width - .025), -.20, depth + .1], .006);
    box(.15, .045, .65, s * (width - .04), -.425, .16);
    box(.09, .35, .32, s * .24, -.61, -.17);
    for (const z of [.23, .34]) box(.025, .018, .04, s * width, -.395, z, 0xc2b89b);
    // Trainer's squared windscreen; the other aircraft have swept, faceted bubble bows.
    if (airliner) {
      bar([s * width, -.20, depth + .05], [s * width * .94, .64, depth * .96], .0045);
      bar([s * width * .94, .64, depth * .96], [0, .64, depth * .88], .0045);
    } else if (style === 'prop') {
      bar([s * width, -.20, depth + .05], [s * width * .94, .25, depth * .96], .0065);
      bar([s * width * .94, .25, depth * .96], [0, .25, depth * .96], .0065);
    } else {
      const top = heli ? .32 : .26, shoulder = (style === 'stealth' || style === 'blackbird') ? .78 : .83;
      bar([s * width, -.20, depth + .05], [s * width * .98, .02, depth * .95], .0065);
      bar([s * width * .98, .02, depth * .95], [s * width * shoulder, top * .6, depth * .83], .0065);
      bar([s * width * shoulder, top * .6, depth * .83], [s * width * .43, top, depth * .63], .0065);
      bar([s * width * .43, top, depth * .63], [0, top + .035, depth * .615], .0065);
    }
  }
  if (!fit) box(.26, .23, .12, 0, -.12, -.3);
  // Throttle / collective to the left; central stick or the trainer's forked yoke.
  if (!airliner && !fit) {
    bar([width - .07, -.57, .16], [width - .07, -.34, .30], .016);
    box(.095, .04, .05, width - .07, -.33, .30, heli ? 0x444c50 : 0xb38345);
  }
  if (airliner) {
    for (const x of [-.43, .43]) {
      bar([x, -.75, .24], [x, -.49, .70], .014);
      bar([x-.14, -.49, .70], [x+.14, -.49, .70], .012);
      for (const s of [-1, 1]) bar([x+s*.14, -.49, .70], [x+s*.14, -.45, .70], .016, dark);
      box(.3, .35, .12, x, -.55, -.28, leather);
    }
  } else if (style === 'prop') {
    bar([0, -.60, depth - .05], [0, -.515, depth - .12], .02);      // yoke low enough to leave the dials clear
    bar([-.15, -.515, depth - .12], [.15, -.515, depth - .12], .018);
    for (const s of [-1, 1]) bar([s * .15, -.515, depth - .12], [s * .15, -.455, depth - .12], .023, dark);
  } else if (!fit) {
    const top = heli ? -.565 : P.stick;                                // stick grip just below the dials
    bar([0, top - .36, depth - .32], [0, top - .03, depth - .08], .018);
    box(.05, .11, .06, 0, top - .06, depth - .08);
    box(.025, .014, .025, 0, top + .001, depth - .08, 0xbc5540);
  }
  if (heli) {
    box(1.7, .02, 1.155, 0, -.605, .3775, dark);  // floor, over the nose's skin
    box(.34, .055, .42, 0, .30, .63, face); // overhead switch panel
    for (const x of [-.09, 0, .09]) box(.024, .015, .04, x, .264, .72, 0xd3c8a1);
    for (const s of [-1, 1]) {
      bar([s * width, -.65, .1], [s * width, .25, .1], .011);
      box(.09, .03, .17, s * (width - .035), -.33, .08, edge); // door handles
    }
  }
  const cabin = fit?.build({ root, eye, blockers });                    // its own meshes, in model space
  if (cabin) { cabin.group.position.set(0, -eye[0], -eye[1]); group.add(cabin.group); }
  for (const [parts, material] of [[solid, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: 0x171c20 })],
    [lit, new THREE.MeshBasicMaterial({ vertexColors: true })]]) {
    const mesh = new THREE.Mesh(mergeGeometries(parts), material); mesh.name = 'cockpit-fittings';
    group.add(mesh); parts.forEach(g => g.dispose());
  }
  const [panel, marks] = group.children.slice(-2);
  if (ship) { night.forEach(g => g.dispose()); night.length = 0; }
  const glow = ship ? null : new THREE.Mesh(mergeGeometries(night), new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true,
    depthWrite: false, opacity: 0, fog: false }));
  if (glow) { night.forEach(g => g.dispose()); glow.name = 'cockpit-night'; glow.visible = false; panel.add(glow); }
  // All moving needles share a single tiny instanced mesh; every scratch object is built once.
  const needleGeometry = new THREE.BufferGeometry();
  needleGeometry.setAttribute('position', new THREE.Float32BufferAttribute([-.055, -.13, 0, 0, .60, 0, .055, -.13, 0], 3));
  const needles = new THREE.InstancedMesh(needleGeometry, new THREE.MeshBasicMaterial({ color: 0xf1dec0, side: THREE.DoubleSide }), dials.length);
  needles.name = 'cockpit-needles'; needles.frustumCulled = false;
  needles.instanceMatrix.setUsage(THREE.DynamicDrawUsage); group.add(needles);
  const needleDay = new THREE.Color(0xf1dec0), needleNight = new THREE.Color(0xffb050);
  const matrix = new THREE.Matrix4(), position = new THREE.Vector3(), scale = new THREE.Vector3(), rotation = new THREE.Quaternion();
  const axis = new THREE.Vector3(0, 0, 1);
  function update(v) {
    if (!group.visible) return;
    const q = v.renderQuat;
    const heading = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y));
    for (let i = 0; i < dials.length; i++) {
      const dial = dials[i];
      let value = 0;
      switch (dial.signal) {
        case 'speed': value = v.vel.length() * 3.6 / (style === 'blackbird' ? 3600 : airliner ? 1000 : jet ? 2000 : style === 'stunt' ? 450 : 300); break;
        case 'rotor': value = v.rotor ?? v.throttle ?? 0; break;
        case 'altitude': value = Math.max(0, v.renderPos.y) % 1000 / 1000; break;
        case 'climb': value = .5 + v.vel.y / 40; break;
        case 'throttle': value = v.throttle ?? 0; break;
        case 'heading': value = (heading + Math.PI * 2) % (Math.PI * 2) / (Math.PI * 2); break;
      }
      const angle = dial.signal === 'heading' ? value * Math.PI * 2 : (Math.max(0, Math.min(1, value)) - .5) * Math.PI * 1.5;
      position.set(dial.x, dial.y, depth - .061); scale.setScalar(dial.r); rotation.setFromAxisAngle(axis, angle);
      matrix.compose(position, rotation, scale); needles.setMatrixAt(i, matrix);
    }
    needles.instanceMatrix.needsUpdate = true;
    if (attitude) {
      attitude.material.uniforms.bank.value = Math.atan2(2 * (q.x * q.y + q.w * q.z), 1 - 2 * (q.x * q.x + q.z * q.z));
      attitude.material.uniforms.pitch.value = Math.max(-1.4, Math.min(1.4, Math.asin(Math.max(-1, Math.min(1, 2 * (q.y * q.z - q.w * q.x)))) * 2));
    }
    cabin?.update(v);
  }
  // night 0..1 (atmosphere.night): the panel lights fade in at dusk; the dials' own marks turn warmer
  let dark01 = 0;
  function setNight(night) {
    dark01 = night; glow.visible = night > .01; glow.material.opacity = night;
    marks.material.color.setRGB(1, 1 - .1 * night, 1 - .3 * night).multiplyScalar(1 + .25 * night);
    needles.material.color.copy(needleDay).lerp(needleNight, night); cabin?.setNight(night);
  }
  root.userData.cockpit = { group, eye, needles, attitude, update, cabin, head: fit?.head, fov: fit?.fov, shield: fit?.shield, glass: cabin?.glass, get night() { return dark01; }, setNight: ship ? null : setNight, setVisible: seatVisibility(root, group, blockers, cabin, crashed) };
}
// a cockpit that brings everything itself, instruments too (fighterseats.js): drawn from the eye
function buildOwn(root, group, eye, blockers, fit, crashed) {
  const cabin = fit.build(root); group.position.set(0, eye[0], eye[1]); group.add(cabin.group); root.add(group); let night = 0;
  root.userData.cockpit = { group, eye, needles: cabin.needles, attitude: cabin.attitude, cabin, head: fit.head, fov: fit.fov, shield: fit.shield, glass: cabin.glass, dials: true, version: fit.version,
    update(v, env) { if (group.visible) cabin.update(v, env); }, get night() { return night; }, setNight(n) { night = n; cabin.setNight(n); }, setVisible: seatVisibility(root, group, blockers, cabin, crashed) };
}
// setVisible(on): shows the inside and hides what it replaces outside; a wreck shows neither
function seatVisibility(root, group, blockers, cabin, crashed) {
  const hidden = [...new Set([root.userData.canopy, ...blockers].filter(Boolean))];
  let active = false, wrecked = crashed;
  const apply = () => {
    group.visible = active && !wrecked;
    if (group.visible) cabin?.show();
    for (const mesh of hidden) mesh.visible = !group.visible && (mesh !== root.userData.canopy || !wrecked);
  };
  const wreck = root.userData.wreck;
  root.userData.wreck = on => { wreck(on); wrecked = on; apply(); };
  return on => { active = on; apply(); };
}

// Called once a frame, but touches visibility/projection only when the model or mode changes.
export function createCockpitView(camera) {
  const near = camera.near;
  let current = null;
  return (model, enabled, vehicle, env) => {
    let next = enabled ? model?.userData.cockpit ?? model?.userData.interior : null;
    if (next?.build) next = next.build();                               // first look from this seat
    if (next !== current) {
      current?.setVisible(false); next?.setVisible(true); current = next;
      camera.near = next ? .06 : near; camera.updateProjectionMatrix();
    }
    const night = env?.night ?? 0;
    if (current?.setNight && Math.abs(current.night - night) > .004) current.setNight(night);
    if (vehicle) current?.update(vehicle, env);
  };
}
