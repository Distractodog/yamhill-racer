// TEMPORARY: which campus look is drawn, while the options are being compared.
//   now = today's campus (default); a = buildings only; b = a + tended grounds; c = a + the building alone on a dry hill between tall firs (see campusgrounds.js)
// Choose with ?campus=a in the address, or localStorage 'yr-campus-look'. Read once, when the page loads. Node tests: YR_CAMPUS_LOOK=a.
const LOOKS = ['now', 'a', 'b', 'c'];
function read() {
  let v = null;
  try { v = new URLSearchParams(globalThis.location?.search || '').get('campus') || globalThis.localStorage?.getItem('yr-campus-look'); } catch {}
  v ||= globalThis.process?.env?.YR_CAMPUS_LOOK;
  return LOOKS.includes(v) ? v : 'now';
}
export const LOOK = read();
export const REAL_CAMPUS = LOOK !== 'now';

// The true massing of the front, from the photos: three-storey wings, a set-back bay each side, the four-storey core, the
// tower. The outline on the ground stays exactly what it was; only the roof heights follow what is drawn.
export const CORE = { half: 13.65, back: -6.1, setback: 4.55, west: -59.24, east: 54.72, hWing: 12.2, hSet: 16, hCore: 16.6, hTower: 26.5 };
export function realMassing(main, { V, U, N, A0, depth, add, brickWin, flat }) {
  const g = (name, a, b, h, rows, extra = {}) => ({ name, pts: [a, b, add(b, N, -depth), add(a, N, -depth)], h, wall: main.parts[0].wall, roof: flat(), front: true,
    win: brickWin(rows, { bays: { face: N, every: 3.3, sill: [0.93, 0.90, 0.82] } }), ...extra });
  const west = add(V[2], U, -CORE.setback), east = add(V[5], U, CORE.setback);
  const by = name => main.parts.find(p => p.name === name);
  const tower = by('tower'), courtyard = by('east wing');
  Object.assign(by('west wing'), { front: true, roof: flat() });
  Object.assign(by('centre'), { front: true });
  Object.assign(tower, { front: true, boxes: tower.boxes.filter(b => b.y1 <= 26.5) });
  Object.assign(courtyard, { h: 12, win: { ...courtyard.win, rows: 3 } });
  const rest = main.parts.filter(p => p.name !== 'front west' && p.name !== 'front east');
  main.parts = [...rest, g('wing west', A0, west, CORE.hWing, 3), g('set-back west', west, V[2], CORE.hSet, 4),
    g('set-back east', V[5], east, CORE.hSet, 4), g('wing east', east, V[6], CORE.hWing, 3)];
}
