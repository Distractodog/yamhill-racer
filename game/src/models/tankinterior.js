// The tank from the driver's hatch: a painted steel box, five thick glass blocks in a row round your head, two steering
// levers, plain gauges and a pointer that shows where the gun looks. You see your own deck, track guards and gun outside.
// Your head sits a little higher than the low hull would allow, so the row of blocks stands on the deck.
import * as THREE from 'three';
import { mesh, box, rod, batch } from './truckbikeparts.js';
import { Display } from './dashdisplay.js';
import { gripHand, reachArms } from './hands.js';
import { limb, linings, seatedBody } from './cabinkit.js';
import { C, dialFace, disc, needleMesh, onPanel, palette, seatView, unitWords } from './carcabin.js';

const E = [.56, .85, .97], HEAD = { yaw: 2.3, up: .75, down: .96, lean: .05, forward: .04 }, DECK = .70, TOP = .990, FLOOR = -.20, BACK = -.33;
const PANEL = { at: [E[0], .668, E[2] + .418], tilt: .40 };
// the ring round your head, seen from above, from the middle of the front to the back: [x, z] from the eye, left side
const RING = [[.245, .440], [.405, .265], [.430, .010], [.430, BACK]], WALL = [[.285, .47], [.520, .40], [.520, .010], [.520, BACK]];
const SILL = .741, BROW = .976, THICK = .070;

export function buildTankInterior(ud, paint, model) {
  // the deck's faces: laid anew below, with the driver's place left open
  const cut = (p, o) => {
    for (let a = o; a; a = a.parent) if (a === ud.turret) return false;
    return Math.abs(p.x) < 1.27 && p.y > .68 && p.y < .80 && p.z > -.24 && p.z < 1.74;
  };
  const fixed = new THREE.Group(), soft = new THREE.Group(), steel = new THREE.Group(), glass = new THREE.Group(), W = ([x, y, z]) => [E[0] + x, y, E[2] + z];
  const m = palette({ wall: '#c6cfb8', wall2: '#a9b49a', low: '#8b967c', roof: '#d3dac8', floor: '#454a42', dark: '#2b302a', black: '#121512', rubber: '#1d211d', edge: '#7fb8a0', edge2: '#3f6355', steel: '#9aa19b', bolt: '#6f7a66', red: '#c9382a', yellow: '#dcae2e', green: '#4a9a58', cloth: '#5a4a35', suit: '#8b7850', boot: '#2c2520', belt: '#3a3d33', glove: '#9a7446', pad: '#5c4226' });
  const eye = [E[0], E[1], E[2]], both = f => { f(1); f(-1); };
  // the row of blocks: each wall has a deep slot with rubber round it and thick glass at its end
  const slot = (a, b, u0, u1) => {
    const at = (u, y, out = 0) => { const n = [b[1] - a[1], a[0] - b[0]], l = Math.hypot(...n), k = n[0] * a[0] + n[1] * a[1] > 0 ? out / l : -out / l; return W([a[0] + (b[0] - a[0]) * u + n[0] * k, y, a[1] + (b[1] - a[1]) * u + n[1] * k]); };
    const q = [[u0, SILL], [u1, SILL], [u1, BROW], [u0, BROW]], c = [[0, DECK], [1, DECK], [1, TOP], [0, TOP]], far = [[u0 - .02, SILL - .022], [u1 + .02, SILL - .022], [u1 + .02, BROW + .010], [u0 - .02, BROW + .010]];
    const inner = q.map(([u, y]) => at(u, y)), outer = far.map(([u, y]) => at(u, y, THICK)), mid = q.map(([u, y], i) => at(u, (y + far[i][1]) / 2, THICK * .5));
    for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; linings(steel, m.wall, eye, [[at(...c[i]), at(...c[j]), inner[j], inner[i]]]); linings(fixed, m.rubber, eye, [[inner[i], inner[j], mid[j], mid[i]]]); linings(fixed, i === 0 ? m.edge : m.edge2, eye, [[mid[i], mid[j], outer[j], outer[i]]]); limb(fixed, m.dark, at(q[i][0], q[i][1], -.003), at(q[j][0], q[j][1], -.003), .0048, .0048, 5); }
    linings(glass, m.edge, eye, [outer]);
  };
  slot([RING[0][0], RING[0][1]], [-RING[0][0], RING[0][1]], .035, .965);
  both(s => { for (let i = 1; i < 3; i++) slot([s * RING[i - 1][0], RING[i - 1][1]], [s * RING[i][0], RING[i][1]], .075, .925); });
  both(s => {
    const f = ([x, z], y) => W([s * x, y, z]);
    linings(steel, m.wall, eye, [[f(RING[2], DECK), f(RING[3], DECK), f(RING[3], TOP), f(RING[2], TOP)]]);
    for (let i = 1; i < 4; i++) { linings(steel, m.wall2, eye, [[f(RING[i - 1], DECK), f(RING[i], DECK), f(WALL[i], DECK - .012), f(WALL[i - 1], DECK - .012)]]); if (i < 2) linings(steel, m.wall2, eye, [[f(WALL[i - 1], DECK - .012), f(WALL[i], DECK - .012), f(WALL[i], .47), f(WALL[i - 1], .47)]]); }
    linings(steel, m.low, eye, [[W([s * .52, DECK - .012, BACK]), W([s * .52, DECK - .012, .40]), W([s * .52, FLOOR, .40]), W([s * .52, FLOOR, BACK])], [W([s * .52, .47, .40]), W([s * .52, .47, .92]), W([s * .52, FLOOR, .92]), W([s * .52, FLOOR, .40])]]);
  });
  linings(steel, m.wall2, eye, [[W([.245, DECK, .44]), W([-.245, DECK, .44]), W([-.285, DECK - .012, .47]), W([.285, DECK - .012, .47])], [W([.285, DECK - .012, .47]), W([-.285, DECK - .012, .47]), W([-.285, .47, .47]), W([.285, .47, .47])]]);
  linings(steel, m.low, [E[0], 0, E[2]], [[W([.52, .47, .40]), W([.285, .47, .47]), W([-.285, .47, .47]), W([-.52, .47, .40]), W([-.52, .47, .92]), W([.52, .47, .92])]]);
  linings(steel, m.low, eye, [[W([.52, .47, .92]), W([-.52, .47, .92]), W([-.52, FLOOR, .92]), W([.52, FLOOR, .92])], [W([.52, DECK - .012, BACK]), W([-.52, DECK - .012, BACK]), W([-.52, FLOOR, BACK]), W([.52, FLOOR, BACK])], [W([.52, DECK - .012, BACK]), W([-.52, DECK - .012, BACK]), W([-.43, DECK, BACK]), W([.43, DECK, BACK])]]);
  linings(steel, m.wall, eye, [[W([.43, DECK, BACK]), W([-.43, DECK, BACK]), W([-.43, TOP, BACK]), W([.43, TOP, BACK])]]); linings(fixed, m.floor, eye, [[W([.52, FLOOR, BACK]), W([-.52, FLOOR, BACK]), W([-.52, FLOOR, .92]), W([.52, FLOOR, .92])]]);
  const lid = [...RING.map(([x, z]) => W([x, TOP, z])), ...[...RING].reverse().map(([x, z]) => W([-x, TOP, z]))]; linings(steel, m.roof, eye, [lid]);
  // your own deck round the row of blocks, in your paint
  const [x0, x1, z0, z1] = [E[0] - .50, E[0] + .50, -.25, E[2] + .53], deck = (a, b, c, e) => [[a, DECK, c], [b, DECK, c], [b, DECK, e], [a, DECK, e]]; linings(fixed, paint, [0, 9, 0], [deck(-1.30, 1.30, z1, 1.75), deck(-1.30, x0, z0, z1), deck(x1, 1.30, z0, z1)]);
  // the gun, as outside (tank.js) but without its square root; the part next to the turret goes when it would swing through your roof
  const gun = new THREE.Group(), near = new THREE.Group(), own = ud.barrel.children.filter(o => o.isMesh), trim = own.find(o => o.material.userData.cosmeticRole === 'trim')?.material || m.dark;
  rod(near, paint, [0, 0, .375], [0, 0, .90], .095, 8); rod(gun, paint, [0, 0, .90], [0, 0, 4.6], .095, 8); rod(gun, trim, [0, 0, 1.5], [0, 0, 2.08], .15, 8); rod(gun, m.steel, [0, 0, 4.55], [0, 0, 4.67], .115, 8); batch(near); batch(gun); gun.add(near); gun.matrixAutoUpdate = false; gun.traverse(o => { if (o.isMesh) o.name = 'cabin-trim'; });
  const reachOf = Math.hypot(E[0], E[2] - ud.turret.position.z), bearing = Math.atan2(E[0], E[2] - ud.turret.position.z);
  // bolts and weld seams, hatch with its wheel, grab handle, lamp, headset, periscope
  for (const u of [-.19, -.095, 0, .095, .19]) disc(fixed, m.bolt, .0065, W([u, .9835, .435]), 0, 6, .008); both(s => { for (const [x, z, a] of [[.288, .386, .83], [.358, .302, .83], [.408, .20, 1.43], [.421, .10, 1.43]]) disc(fixed, m.bolt, .0065, W([s * x, .9835, z]), 0, 6, .008).rotation.y = s * a; });
  const ringOf = (r, y, h, mat) => mesh(fixed, new THREE.CylinderGeometry(r, r, h, 14), mat, ...W([0, y, -.06])); steel.add(ringOf(.245, .986, .012, m.wall2), ringOf(.215, .980, .012, m.roof)); steel.add(ringOf(.040, .974, .018, m.low)); for (const a of [0, 1, 2]) { const q = box(steel, m.wall2, .150, .010, .014, ...W([0, .967, -.06])); q.rotation.y = a * Math.PI / 3; }
  box(steel, m.low, .078, .030, .070, ...W([-.105, .976, .290])); box(fixed, m.black, .064, .022, .012, ...W([-.105, .966, .251]), -.3); both(s => limb(fixed, m.steel, W([-.105 + s * .040, .970, .288]), W([-.105 + s * .064, .962, .265]), .006, .006, 5));     // night periscope, folded up
  disc(fixed, m.steel, .030, W([.120, .974, .300]), Math.PI / 2, 8, .022); limb(fixed, m.dark, W([.375, .955, .14]), W([.375, .955, -.12]), .010, .010, 6); for (const z of [.14, -.12]) limb(fixed, m.dark, W([.375, .955, z]), W([.375, .989, z]), .010, .010, 5);
  // back wall: a locker, a map case, a coat of straps
  box(steel, m.wall2, .30, .16, .070, ...W([.10, .840, BACK + .035])); box(steel, m.roof, .27, .13, .010, ...W([.10, .840, BACK + .073])); box(fixed, m.dark, .050, .016, .014, ...W([.10, .885, BACK + .082])); box(fixed, m.cloth, .17, .13, .040, ...W([-.21, .825, BACK + .020])); box(fixed, m.belt, .020, .135, .046, ...W([-.17, .825, BACK + .020])); box(fixed, m.belt, .020, .135, .046, ...W([-.25, .825, BACK + .020]));
  // instrument plate under the blocks, with a switch box on each side
  const on = (x, y, z) => onPanel(PANEL, x, y, z); box(fixed, m.dark, .425, .138, .034, ...on(0, 0, .022), PANEL.tilt); box(fixed, m.black, .412, .125, .012, ...on(0, 0, .0085), PANEL.tilt); for (const x of [-.203, .203]) for (const y of [-.058, .058]) disc(fixed, m.steel, .0055, on(x, y, .003), PANEL.tilt, 6, .008);
  both(s => { const b = box(fixed, m.wall2, .135, .115, .050, ...W([s * .355, .640, .375])); b.rotation.set(PANEL.tilt, s * .52, 0, 'YXZ'); b.updateMatrix(); const v = new THREE.Vector3(); for (let i = 0; i < 3; i++) { const c = mesh(fixed, new THREE.CylinderGeometry(.0085, .0085, .020, 6).rotateX(Math.PI / 2), [m.red, m.yellow, m.green][i], ...v.set((i - 1) * .036, .024, -.030).applyMatrix4(b.matrix).toArray()); c.quaternion.copy(b.quaternion); const t = box(fixed, m.black, .009, .030, .014, ...v.set((i - 1) * .036, -.022, -.030).applyMatrix4(b.matrix).toArray()); t.quaternion.copy(b.quaternion); } });
  // pipes along the walls, ammunition box, extinguisher, seat
  both(s => { rod(fixed, m.steel, W([s * .500, .60, BACK]), W([s * .500, .60, .40]), .012, 6); rod(fixed, m.dark, W([s * .500, .565, BACK]), W([s * .500, .565, .40]), .008, 5); }); box(fixed, m.cloth, .10, .22, .26, ...W([-.455, .36, -.10])); limb(fixed, m.red, W([.450, .22, .14]), W([.450, .46, .14]), .045, .045, 8); limb(fixed, m.black, W([.450, .46, .14]), W([.450, .50, .14]), .016, .012, 6);
  box(fixed, m.cloth, .44, .09, .46, ...W([0, .035, -.03]), -.10); box(fixed, m.cloth, .42, .56, .08, ...W([0, .33, -.262]), -.10); box(fixed, m.dark, .30, .20, .30, ...W([0, -.10, -.03]));
  for (const x of [.10, -.10]) box(fixed, m.steel, .10, .12, .016, ...W([x, -.05, .80]), -.6);
  // you, and the two levers with your hands on them
  seatedBody(fixed, { suit: m.suit, dark: m.cloth, boot: m.boot, belt: m.belt }, { x: E[0], hip: [.105, .150, E[2] - .13], knee: [.150, .265, E[2] + .330], ankle: [.110, -.06, E[2] + .640], toe: [.105, -.10, E[2] + .770], chest: [.590, E[2] - .175], width: .180 });
  const arms = [], levers = [1, -1].map(s => {
    const g = new THREE.Group(); g.position.set(...W([s * .275, .02, .30])); const grip = [0, .645, .070], elbow = [s * .055, .395, -.300];
    limb(g, m.steel, [0, 0, 0], [0, .52, .045], .015, .013, 7); limb(g, m.steel, [0, .52, .045], grip, .013, .013, 7); limb(g, m.black, [0, .585, .058], [0, .715, .082], .0180, .0180, 8); limb(g, m.red, [0, .715, .082], [0, .728, .0845], .0165, .0120, 8); box(g, m.steel, .008, .070, .012, 0, .600, .092, -.15);
    const wrist = gripHand(g, { at: grip, axis: [0, .984, .178], elbow, side: s, thick: .0180, size: 1.08, colors: { glove: m.glove, pad: m.pad, cuff: m.belt, sleeve: m.suit } });
    const e = elbow.map((v, i) => v + g.position.getComponent(i)), sh = W([s * .185, .600, -.165]); limb(fixed, m.suit, e, sh, .056, .072, 8); mesh(fixed, new THREE.IcosahedronGeometry(.058, 0), m.suit, ...e); arms.push({ on: g, wrist, elbow: e }); batch(g); return g;
  }), reach = reachArms(m.suit, arms, 1.08);
  both(s => box(fixed, m.dark, .07, .05, .16, ...W([s * .275, .00, .30])));

  const d = new Display(), white = C('#eef2df'), off = C('#171b16'), amber = C('#ffb93a'), red = C('#ff4a34'), green = C('#5fe07c'), dull = C('#a3ad92'), ring = C('#8f9a82'), face = C('#101410'), R = .051, DX = .140;
  dialFace(d, DX, .004, R, { n: 8, sub: 2, red: 7, ink: white, ring, face }); dialFace(d, -DX, .004, R, { n: 4, sub: 2, red: 3, ink: white, ring, face });
  const speed = [0, 1].map(i => d.digit(DX + .0125 - i * .0145, -.040, .019, amber, face, -.004)), words = unitWords(DX + .010, -.0135, .0070, dull, -.004, .002), gear = d.digit(-DX + .006, -.040, .019, amber, face, -.004);
  // where the gun looks: the hull from above, the turret and gun turn
  const hullAt = [[-.022, -.036], [.022, -.036], [.022, .030], [.014, .040], [-.014, .040], [-.022, .030]].map(([x, y]) => [x * .9, y * .9 + .008]); d.poly(Array.from({ length: 20 }, (_, i) => [Math.sin(i / 10 * Math.PI) * .054, .004 + Math.cos(i / 10 * Math.PI) * .054]), C('#16241a')); d.poly(hullAt, C('#4c6a4a'), -.001); for (const s of [1, -1]) d.bar(s * .0235, -.022, s * .0235, .038, .0065, C('#83a07c'), -.001);
  for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; d.bar(Math.sin(a) * .047, .004 + Math.cos(a) * .047, Math.sin(a) * .053, .004 + Math.cos(a) * .053, .002, i ? dull : amber, -.001); } d.word('GUN', .0105, -.0600, .0070, dull, -.001);
  const t = new Display(); t.poly(Array.from({ length: 8 }, (_, i) => [Math.sin((i + .5) / 4 * Math.PI) * .017, Math.cos((i + .5) / 4 * Math.PI) * .017]), amber); t.bar(0, .010, 0, .045, .006, amber); const pointer = t.build(new THREE.MeshBasicMaterial({ vertexColors: true })); pointer.name = 'gun-pointer'; pointer.position.set(0, .004, -.004);
  const lamp = d.poly([[.066, -.058], [.080, -.058], [.080, -.051], [.066, -.051]], off, -.002), arrow = s => d.poly([[s * .078, .052], [s * .068, .058], [s * .068, .046]], off, -.002);
  batch(glass); const pane = glass.children[0]; pane.material = new THREE.MeshLambertMaterial({ color: '#a9dcc4', transparent: true, opacity: .085, depthWrite: false }); pane.name = 'cabin-panes'; pane.renderOrder = 2;
  const line = palette({ a: '#ffbe6a' }); box(soft, line.a, .050, .004, .030, ...W([.120, .9615, .300]));
  let left = 0, right = 0;
  const view = seatView({ ud, model, eye: E, pitch: .060, head: HEAD, fov: 60, pane, cut, fixed, roof: steel, roofColour: m.low.color, soft, column: new THREE.Group(), controls: new THREE.Group(), lock: 0, hidden: [ud.turret.children.find(o => o.isLOD), ...own], d, panel: { at: PANEL.at, tilt: PANEL.tilt }, speed, gear, words, arrows: { 1: arrow(1), [-1]: arrow(-1) }, lamp,
    needles: [{ mesh: needleMesh(DX, .004, R, '#ff8a3a'), show: 'speed', full: 80 }, { mesh: needleMesh(-DX, .004, R, '#ff8a3a'), show: 'revs' }],
    extra(v, env, _, dt) {
      // pulling a lever brakes that side's track: right lever back = to the right (steer + = right)
      const k = Math.min(1, dt * 14), steer = v.steer || 0, push = .05 * (env.input?.throttle || 0) - .05 * (env.input?.brake || 0), go = Math.max(-1, Math.min(1, steer));
      left += (push + (go < 0 ? .20 * go : .07 * go) - left) * k; right += (push - (go > 0 ? .20 * go : .07 * go) - right) * k;
      levers[0].rotation.x = left; levers[1].rotation.x = right; reach.update(); pointer.rotation.z = -ud.turret.rotation.y;
      ud.turret.updateMatrix(); ud.barrel.updateMatrix(); gun.matrix.multiplyMatrices(ud.turret.matrix, ud.barrel.matrix); gun.matrixWorldNeedsUpdate = true;
      const off = ud.turret.rotation.y - bearing; near.visible = Math.cos(off) < 0 || Math.abs(Math.sin(off)) * reachOf > .545;
    } });
  view.group.add(...levers, reach.group, gun); reach.update(); view.display.mesh.add(pointer); return Object.assign(view, { levers });
}
