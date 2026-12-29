// What an aircraft's instruments show and how they are drawn, for cockpits built with jetcockpit.js: read-outs (Sheet), round dials,
// screens, warning lamps, the artificial horizon, a compass card and head-up symbols. On a panel x is to the pilot's LEFT, y up,
// smaller z nearer the pilot. Everything is geometry; nothing here allocates per frame.
import * as THREE from 'three';
import { mesh, box } from './truckbikeparts.js';
import { Display, setNumber } from './dashdisplay.js';
import { seatForm } from './vehiclelook.js';
import { aircraftSpeed, MACH_MPS } from '../units.js';

const lerp = (a, b, t) => a + (b - a) * t;
export const hexColor = c => new THREE.Color(c);
export const GREEN = '#35e07c';
// unlit colours, black = nothing there
export function litMaterial(o = {}) {
  const mat = new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, toneMapped: false, ...o });
  mat.onBeforeCompile = s => { s.fragmentShader = s.fragmentShader.replace('#include <color_fragment>', 'if ( max( vColor.r, max( vColor.g, vColor.b ) ) < .004 ) discard;\n#include <color_fragment>'); };
  mat.customProgramCacheKey = () => 'cockpit-lit'; return mat;
}
const OFF = new THREE.Color(0, 0, 0);
// What all instruments show, worked out once: state.read(v, env)
export function flightState() {
  const s = { speed: 0, mach: false, machNow: 0, unit: 0, kmh: 0, alt: 0, agl: 0, up: 0, g: 1, throttle: 0, heading: 0, course: 0, bank: 0, pitch: 0, guided: 4, flares: 6, ready: true, locked: false, gear: false, flaps: false, brake: false, stall: false, pull: false, missile: false, rotor: 0 };
  return Object.assign(s, { read(v, env) {
    const q = v.renderQuat, ms = v.vel.length(), a = aircraftSpeed(ms, s.mach); s.kmh = ms * 3.6; s.machNow = ms / MACH_MPS; s.mach = a.inMach; s.speed = s.mach ? Math.round(a.value * 100) : a.value; s.unit = s.mach ? 2 : a.unit === 'mph' ? 1 : 0;
    s.alt = Math.max(0, v.renderPos.y); s.agl = v.agl ?? s.alt; s.up = v.vel.y; s.g = v.gLoad ?? 1; s.throttle = v.throttle ?? 0;
    s.heading = Math.atan2(2 * (q.x * q.z + q.w * q.y), 1 - 2 * (q.x * q.x + q.y * q.y)); s.course = Math.round((Math.PI - s.heading) / Math.PI * 180 + 360) % 360;
    s.bank = Math.atan2(2 * (q.x * q.y + q.w * q.z), 1 - 2 * (q.x * q.x + q.z * q.z)); s.pitch = Math.asin(Math.max(-1, Math.min(1, 2 * (q.y * q.z - q.w * q.x))));
    const w = env?.weapons; s.missile = false; if (w) { s.guided = w.guided.stores.guided; s.flares = w.guided.stores.flares; s.locked = w.guided.lock.locked; s.ready = !(w.core.cooldown > 0); s.missile = !!w.guided.warning; }
    s.gear = v.gear > .5; s.flaps = v.flaps > 0; s.brake = (v.speedBrake || 0) > .1 || !!v.braking; s.stall = !!v.stall; s.pull = !!v.pullUp; s.rotor = v.rotor ?? 0;
  } });
}
// A flat sheet of live numbers, words, bars and lamps. x is to the pilot's LEFT as everywhere; each read-out keeps its own update.
export class Sheet extends Display {
  constructor(o) { super(o); this.live = []; this.lamps = {}; }
  text(text, x, y, h, color, z = 0) { const long = (text.length * 3 - 1) * h / 4; return this.word(text, x + long / 2, y, h, hexColor(color), z); }
  // digits centred on x; get(state) → whole number, or null for none
  number(x, y, h, count, color, get, { z = 0, off = OFF, every = 6 } = {}) {
    const on = hexColor(color), step = h * .68, d = Array.from({ length: count }, (_, i) => this.digit(x + (count - 1) / 2 * step - i * step, y, h, on, off, z)); let tick = 0;
    this.live.push(s => { if (tick++ % every) return; const n = get(s); if (n === null) for (const q of d) this.setDigit(q, ' '); else setNumber(this, d, n); }); return d;
  }
  // a figure with one decimal, the point at x
  tenths(x, y, h, color, get, o = {}) { this.number(x + h * .56, y, h, 1, color, s => Math.min(9, Math.floor(get(s) + .05)), o); this.number(x - h * .40, y, h, 1, color, s => Math.round(get(s) * 10) % 10, o); this.poly(rect(x + h * .10, y + h * .06, h * .15, h * .15), hexColor(color), o.z); }
  // speed in the player's units, with the point of the Mach number and the right unit beside or below it
  speed(x, y, h, color, { unit = h * .5, below = true, z = 0 } = {}) {
    this.number(x, y, h, 4, color, s => s.mach ? null : s.speed, { z }); const on = hexColor(color), dot = this.poly(rect(x + h * .33, y + h * .08, h * .17, h * .17), OFF, z);
    for (const [at, ten] of [[.82, 100], [-.10, 10], [-.78, 1]]) this.number(x + h * at, y, h, 1, color, s => s.mach ? Math.floor(s.speed / ten) % 10 : null, { z: z - .0004 }); let was = -1;
    const words = ['KM/H', 'MPH', 'MACH'].map(t => this.text(t, below ? x : x - h * 2.3, below ? y - unit * 1.75 : y, unit, '#000000', z));
    this.live.push(s => { if (s.unit === was) return; was = s.unit; words.forEach((w, i) => w.forEach(b => this.paint(b, i === was ? on : OFF))); this.paint(dot, was === 2 ? on : OFF); });
  }
  // a Mach number with two decimals, the point between its digits
  mach(x, y, h, color, { z = 0 } = {}) { this.poly(rect(x + h * .33, y + h * .08, h * .17, h * .17), hexColor(color), z); for (const [at, ten] of [[.82, 100], [-.10, 10], [-.78, 1]]) this.number(x + h * at, y, h, 1, color, s => Math.floor(s.machNow * 100 / ten + 1e-6) % 10, { z }); }
  lamp(poly, on, off, get, z = 0) { const a = hexColor(on), b = hexColor(off), h = this.poly(poly, b, z); let was = false; this.live.push(s => { const n = !!get(s); if (n !== was) { was = n; this.paint(h, n ? a : b); } }); return h; }
  // n blocks from (x, y), step (dx, dy), size w × h, lit up to get(state) 0..1
  blocks(x, y, dx, dy, w, h, n, on, off, get, z = 0) { for (let i = 0; i < n; i++) this.lamp(rect(x + dx * i, y + dy * i, w, h), typeof on === 'function' ? on(i / n) : on, off, s => get(s) * n > i + .02, z); }
  update(s) { for (let i = 0; i < this.live.length; i++) this.live[i](s); this.flush(); }
}
export const rect = (x, y, w, h) => [[x - w / 2, y - h / 2], [x + w / 2, y - h / 2], [x + w / 2, y + h / 2], [x - w / 2, y + h / 2]];
export const disc = (x, y, r, n = 20) => seatForm('disc', x, y, r) || Array.from({ length: n }, (_, i) => [x + Math.cos(i / n * 2 * Math.PI) * r, y + Math.sin(i / n * 2 * Math.PI) * r]);
export function ringOn(d, x, y, r, w, color, n = 24, z = 0, from = 0, to = Math.PI * 2) { n = seatForm('sides', n) || n; for (let i = 0; i < n; i++) { const a = lerp(from, to, i / n), b = lerp(from, to, (i + 1) / n); d.poly([[x + Math.sin(a) * r, y + Math.cos(a) * r], [x + Math.sin(b) * r, y + Math.cos(b) * r], [x + Math.sin(b) * (r - w), y + Math.cos(b) * (r - w)], [x + Math.sin(a) * (r - w), y + Math.cos(a) * (r - w)]], hexColor(color), z); } }

// artificial horizon on a pane w × h, `scale` radians per metre; a thin white horizon and a pitch line every 10 degrees
export function horizonPane(w, h, { round = false, lines = true, scale = 7, sky = 0x2f86c4, ground = 0x8a5a30 } = {}) {
  const mat = new THREE.ShaderMaterial({ side: THREE.DoubleSide, uniforms: { bank: { value: 0 }, pitch: { value: 0 }, dim: { value: 1 }, sky: { value: new THREE.Color(sky) }, ground: { value: new THREE.Color(ground) } },
    vertexShader: 'varying vec2 at; void main() { at = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 at; uniform float bank, pitch, dim; uniform vec3 sky, ground;
      void main() { float u = dot(at, vec2(cos(bank), -sin(bank))) * ${scale.toFixed(3)}, h = dot(at, vec2(sin(bank), cos(bank))) * ${scale.toFixed(3)} + pitch, px = fwidth(h) + 1e-5;
        vec3 c = mix(ground * (1.0 - .35 * clamp(-h * 1.6, 0.0, 1.0)), sky * (1.0 - .45 * clamp(h * 1.6, 0.0, 1.0)), smoothstep(-px, px, h));
        float k = abs(fract(h / .17453 + .5) - .5) * .17453, wide = abs(fract(h / .34907 + .5) - .5) < .25 ? .22 : .12;
        ${lines ? '' : '//'} c = mix(c, vec3(.9), (1.0 - smoothstep(px * .5, px * 1.3, k)) * step(abs(u), wide) * step(.05, abs(h)));
        ${lines ? '' : '//'} c = mix(c, vec3(1.0), 1.0 - smoothstep(px, px * 2.0, abs(h)));
        gl_FragColor = vec4(c * dim, 1.0);
        #include <colorspace_fragment>
      }` });
  const m = new THREE.Mesh(round ? new THREE.CircleGeometry(w / 2, 28) : new THREE.PlaneGeometry(w, h), mat); m.name = 'attitude'; return m;
}
const EDGE = .0024;                                                        // the dark edge round every head-up stroke, metres at the glass
// Head-up symbols at distance D that lie on the world: horizon and pitch lines, clipped to a window [half width, bottom, top].
export function ladder(D, window, { color, reach = 1, step = 5, gap = .035, long = .11 }) {
  const d = new Display({ outline: true }), c = hexColor(color), rad = Math.PI / 180;
  const figure = (n, x, y) => { for (const [i, seg] of [...'abcdefg'].entries()) if (!({ 0: 'g', 1: 'adefg', 2: 'cf', 3: 'ef', 4: 'ade', 5: 'be', 6: 'b', 7: 'defg', 8: '', 9: 'e' })[n].includes(seg)) { const [u, v, w, z] = [[0, 1, 1, 1], [1, 1, 1, .5], [1, .5, 1, 0], [0, 0, 1, 0], [0, .5, 0, 0], [0, 1, 0, .5], [0, .5, 1, .5]][i]; d.bar(x + .0025 - u * .005, y + v * .010, x + .0025 - w * .005, y + z * .010, .0020, c); } };
  for (let a = -90; a <= 90; a += Math.abs(a) >= 30 && a !== -30 ? 10 : step) {
    const y = a * rad * D; if (!a) { for (const s of [1, -1]) d.bar(s * gap, 0, s * reach, 0, .0032, c); continue; }
    for (const s of [1, -1]) {
      if (a > 0) d.bar(s * gap, y, s * long, y, .0026, c); else for (let i = 0; i < 3; i++) { const l = (long - gap) / 3; d.bar(s * (gap + l * i), y, s * (gap + l * (i + .6)), y, .0026, c); }
      d.bar(s * long, y, s * long, y - Math.sign(a) * .008, .0026, c);
      const t = String(Math.abs(a)); [...t].forEach((ch, i) => figure(+ch, s * (long + .010 + t.length * .003) + ((t.length - 1) / 2 - i) * .008, y - .005));
    }
  }
  const uniforms = { bank: { value: 0 }, pitch: { value: 0 }, box: { value: new THREE.Vector3(...window) }, dim: { value: 1 } };
  const make = (shadow) => new THREE.ShaderMaterial({ uniforms, transparent: true, depthWrite: false, side: THREE.DoubleSide, vertexColors: true,
    vertexShader: `uniform float bank, pitch; ${shadow ? 'attribute vec2 grow; ' : ''}varying vec2 at; varying vec3 tone; void main() { tone = color; vec2 q = vec2(position.x, position.y - pitch * ${D.toFixed(3)})${shadow ? ' + grow * ' + EDGE.toFixed(4) : ''}; float c = cos(bank), s = sin(bank);
      at = vec2(q.x * c + q.y * s, -q.x * s + q.y * c); gl_Position = projectionMatrix * modelViewMatrix * vec4(at, position.z${shadow ? ' + .002' : ''}, 1.0); }`,
    fragmentShader: `uniform vec3 box; uniform float dim; varying vec2 at; varying vec3 tone; void main() { if (max(tone.r, max(tone.g, tone.b)) < .004 || abs(at.x) > box.x || at.y < box.y || at.y > box.z) discard;
      ${shadow ? 'gl_FragColor = vec4(0.0, .03, .02, .62);' : 'gl_FragColor = vec4(tone * dim, .96);'}
      #include <colorspace_fragment>
    }` });
  const front = d.build(make(false)), back = new THREE.Mesh(front.geometry, make(true)); front.name = 'hud-ladder'; back.name = 'hud-ladder-shade'; front.renderOrder = 6; back.renderOrder = 5;
  for (const m of [front, back]) { m.position.z = D; m.frustumCulled = false; } return { meshes: [back, front], uniforms };
}
// a sheet (made with { outline: true }) in front of the eye, a dark edge round every stroke so it reads against sky and land
export function floating(sheet, D) {
  const front = sheet.build(litMaterial({ transparent: true, depthWrite: false })), dark = litMaterial({ transparent: true, depthWrite: false, opacity: .62 }), was = dark.onBeforeCompile;
  dark.onBeforeCompile = s => {
    was(s); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 grow;').replace('#include <begin_vertex>', `#include <begin_vertex>\ntransformed.xy += grow * ${EDGE.toFixed(4)};`);
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight = vec3( 0.0, .03, .02 );\n#include <opaque_fragment>');
  };
  dark.customProgramCacheKey = () => 'cockpit-edge';
  const back = new THREE.Mesh(front.geometry, dark); front.name = 'hud-numbers'; back.name = 'hud-numbers-shade'; front.position.z = D; back.position.z = D + .002; front.renderOrder = 6; back.renderOrder = 5;
  for (const m of [front, back]) m.frustumCulled = false; return [back, front];
}
// needles: [{ x, y, r, get(state) → 0..1, from, sweep }] on one instanced mesh
export function buildNeedles(dials) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([.07, -.18, 0, 0, .80, 0, -.07, -.18, 0], 3));
  const n = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ color: 0xfff0d0, side: THREE.DoubleSide, fog: false }), dials.length), M = new THREE.Matrix4(), p = new THREE.Vector3(), q = new THREE.Quaternion(), k = new THREE.Vector3(), Z = new THREE.Vector3(0, 0, 1);
  n.name = 'cockpit-needles'; n.frustumCulled = false; n.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  n.userData.turn = s => { for (let i = 0; i < dials.length; i++) { const d = dials[i]; p.set(d.x, d.y, -.010); k.setScalar(d.r); q.setFromAxisAngle(Z, (Math.max(0, Math.min(1, d.get(s))) - .5) * Math.PI * 1.5); M.compose(p, q, k); n.setMatrixAt(i, M); } n.instanceMatrix.needsUpdate = true; };
  return n;
}
// ---- instruments; (x, y) on the panel
export const screen = (g, m, x, y, w, h, keys = true) => {                         // bezel with its buttons round a dark glass
  box(g, m.black, w + .030, h + .030, .014, x, y, .001);
  if (keys) for (let i = 0; i < 5; i++) { const u = (i - 2) / 2.6; for (const s of [1, -1]) { box(g, m.metal, .010, .006, .006, x + u * w * .9, y + s * (h / 2 + .0085), -.008); box(g, m.metal, .006, .010, .006, x + s * (w / 2 + .0085), y + u * h * .9, -.008); } }
};
export function dial(d, dials, x, y, r, get, { ticks = 9, warn = 1, face = '#0b0e11', rim = '#c6ccd0' } = {}) {
  d.poly(disc(x, y, r), hexColor(rim), -.003); d.poly(disc(x, y, r * .90), hexColor(face), -.004);
  for (let i = 0; i <= ticks; i++) { const a = -(-.75 + i / ticks * 1.5) * Math.PI, c = i / ticks > warn - .001 && warn < 1 ? '#ff5a3c' : '#f3efdc', p = k => [x + Math.sin(a) * r * k, y + Math.cos(a) * r * k]; d.bar(...p(.66), ...p(.84), r * .06, hexColor(c), -.005); }
  dials.push({ x, y, r: r * .9, get });
}
// your aeroplane from above with its missiles and flares counted: goes dark as they are used up
const FIGHTER = { outline: [[0, 1], [.10, .62], [.13, .2], [.86, -.32], [.86, -.48], [.15, -.42], [.15, -.66], [.38, -.86], [.38, -.96], [0, -.88]], at: [.70, .42, -.42, -.70], low: -.42 };
export function stores(d, x, y, k, on = GREEN, { outline, at, low } = FIGHTER) {
  const c = hexColor(on), z = -.0105, P = pts => pts.map(([u, v]) => [x + u * k, y + v * k]), line = pts => { const p = P(pts); for (let i = 1; i < p.length; i++) d.bar(...p[i - 1], ...p[i], k * .045, c, z); };
  for (const s of [1, -1]) line(outline.map(([u, v]) => [s * u, v]));
  at.forEach((u, i) => d.lamp(P([[u - .05, low], [u + .05, low], [u + .05, low + .52], [u, low + .64], [u - .05, low + .52]]), '#ffd45a', '#20302b', s => s.guided > [0, 2, 3, 1][i], z - .001));
  for (let i = 0; i < 6; i++) d.lamp(rect(x + (2.5 - i) * k * .24, y - k * 1.22, k * .13, k * .13), '#ffa23c', '#2c2a22', s => s.flares > i, z);
}
// a strip of warning lamps [text, colour, get]: a dark pane with grey letters that lights up whole, with dark letters
export const words = (d, list, x, y, w, h, z = -.005) => { const was = d.weight; d.weight = .19; list.forEach(([text, on, get], i) => {
  const cx = x - i * (w + .004), size = Math.min(h * .56, w * .86 / (text.length * .75 - .25)); d.lamps[text] = d.lamp(rect(cx, y, w, h), on, '#191d20', get, z);
  const off = hexColor('#8d9599'), lit = hexColor('#241814'), t = d.text(text, cx, y - size / 2, size, '#8d9599', z - .001); let shown = false;
  d.live.push(s => { const n = !!get(s); if (n !== shown) { shown = n; for (const b of t) d.paint(b, n ? lit : off); } });
  d.lamps[text].letters = t;
}); d.weight = was; };
export const LAMPS = [['STALL', '#ff3b20', s => s.stall], ['PULL UP', '#ff3b20', s => s.pull], ['MISSILE', '#ff3b20', s => s.missile], ['LOCK', '#ffb02c', s => s.locked], ['BRAKE', '#ffb02c', s => s.brake], ['FLAPS', '#46d977', s => s.flaps], ['GEAR', '#46d977', s => s.gear]];
// lamps of the small aircraft and the helicopter
export const SMALL_LAMPS = { SINK: ['SINK', '#ffb02c', s => s.up < -12 && s.agl < 300], 'OVER G': ['OVER G', '#ffb02c', s => Math.abs(s.g) > 7], ROTOR: ['ROTOR', '#ff3b20', s => s.rotor < .9], TILT: ['TILT', '#ffb02c', s => Math.abs(s.bank) > .6], LOW: ['LOW', '#ffb02c', s => s.agl < 12], SPEED: ['SPEED', '#ffb02c', s => s.kmh > 235] };
// a compass card that turns with the aircraft
export function compass(r, color, letters = r * .2) {
  const d = new Sheet(), c = hexColor(color), S = ['N', 'E', 'S', 'W']; for (let i = 0; i < 36; i++) { const a = i * Math.PI / 18, k = i % 3 ? .93 : .86; d.bar(Math.sin(a) * r, Math.cos(a) * r, Math.sin(a) * r * k, Math.cos(a) * r * k, r * .025, c); }
  S.forEach((t, i) => { const a = -i * Math.PI / 2; d.text(t, Math.sin(a) * r * .68, Math.cos(a) * r * .68 - letters / 2, letters, i ? color : '#ff9a3c'); }); const m = d.build(litMaterial()); m.name = 'compass'; return m;
}
export const ownship = (d, x, y, k, color, z = -.008) => { const c = hexColor(color); d.poly([[x, y + k], [x + k * .7, y - k * .7], [x, y - k * .3]], c, z); d.poly([[x, y + k], [x, y - k * .3], [x - k * .7, y - k * .7]], c, z); };
