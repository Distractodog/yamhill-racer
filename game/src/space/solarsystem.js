import * as THREE from 'three';

export const R_EARTH = 6371000, C_LIGHT = 299792458, SPACE_ALT = 100000, G_GAME = 24, G_EARTH = 9.81;
export const AU = 149597870700;
const DEG = Math.PI / 180, TAU = 2 * Math.PI, DAY = 86400000, J2000 = 946728000000;
const LAT = 45.2 * DEG, LON = -123.2, OBLIQUITY = 23.43928 * DEG;

// JPL Table 1: a (AU), e, I, L, longitude of perihelion, ascending node (degrees),
// followed by their rates per Julian century. Intended for 1800–2050, not navigation.
// https://ssd.jpl.nasa.gov/planets/approx_pos.html
const ELEMENTS = {
  mercury: [[.38709927,.20563593,7.00497902,252.25032350,77.45779628,48.33076593], [.00000037,.00001906,-.00594749,149472.67411175,.16047689,-.12534081]],
  venus: [[.72333566,.00677672,3.39467605,181.97909950,131.60246718,76.67984255], [.00000390,-.00004107,-.00078890,58517.81538729,.00268329,-.27769418]],
  earth: [[1.00000261,.01671123,-.00001531,100.46457166,102.93768193,0], [.00000562,-.00004392,-.01294668,35999.37244981,.32327364,0]],
  mars: [[1.52371034,.09339410,1.84969142,-4.55343205,-23.94362959,49.55953891], [.00001847,.00007882,-.00813131,19140.30268499,.44441088,-.29257343]],
  jupiter: [[5.20288700,.04838624,1.30439695,34.39644051,14.72847983,100.47390909], [-.00011607,-.00013253,-.00183714,3034.74612775,.21252668,.20469106]],
  saturn: [[9.53667594,.05386179,2.48599187,49.95424423,92.59887831,113.66242448], [-.00125060,-.00050991,.00193609,1222.49362201,-.41897216,-.28867794]],
  uranus: [[19.18916464,.04725744,.77263783,313.23810451,170.95427630,74.01692503], [-.00196176,-.00004397,-.00242939,428.48202785,.40805281,.04240589]],
  neptune: [[30.06992276,.00859048,1.77004347,-55.12002969,44.96476227,131.78422574], [.00026291,.00005105,.00035372,218.45945325,-.32241464,-.00508664]],
};

// Small bodies: JPL SBDB osculating elements, J2000 ecliptic, epoch JD 2461200.5.
// Back-propagate mean longitude to J2000 with constant mean motion. No perturbations.
// https://ssd-api.jpl.nasa.gov/sbdb.api?sstr=1&full-prec=true (and sstr=4)
function minorElements(a, e, i, node, peri, anomaly, motion) {
  return [[a,e,i,anomaly + peri + node - motion * (2461200.5 - 2451545),peri + node,node], [0,0,0,motion * 36525,0,0]];
}
ELEMENTS.ceres = minorElements(2.765552595,.079692295,10.588028,80.248627,73.294215,274.419346,.21430445064843);
ELEMENTS.vesta = minorElements(2.361365965,.090203744,7.143926,103.701293,151.468648,81.190156,.27161836135999);

function body(id, name, kind, radiusKm, gravity, color, parent = 'sun', tilt = 0) {
  return { id, name, kind, radius: radiusKm * 1000, gravity, parent, color, tilt, elements: ELEMENTS[id] };
}
// Mean radii, rounded real surface gravity; Earth radius follows the shared contract.
// https://ssd.jpl.nasa.gov/planets/phys_par.html
// https://ssd.jpl.nasa.gov/sats/phys_par/ and https://ssd.jpl.nasa.gov/sats/elem/
export const BODIES = [
  body('sun','Sun','star',695700,274,0xffe7a0,null),
  body('mercury','Mercury','solid',2439.4,3.70,0x9c9287),
  body('venus','Venus','solid',6051.8,8.87,0xd8bd82),
  body('earth','Earth','earth',R_EARTH / 1000,G_EARTH,0x246bab,'sun',23.44),
  body('mars','Mars','solid',3389.5,3.71,0xb6613e,'sun',25.19),
  body('jupiter','Jupiter','gas',69911,24.79,0xd8b58d,'sun',3.13),
  body('saturn','Saturn','gas',58232,10.44,0xd8c49a,'sun',26.73),
  body('uranus','Uranus','gas',25362,8.87,0x92cdd1,'sun',97.77),
  body('neptune','Neptune','gas',24622,11.15,0x4269c4,'sun',28.32),
  body('ceres','Ceres','solid',469.7,.27,0x928e84),
  body('vesta','Vesta','solid',262.7,.25,0xa49a88),
];
function moon(id, name, parent, radius, gravity, aKm, periodDays, phase, inclination = 0, node = 0, color = 0xb7b3a9) {
  const b = body(id, name, 'solid', radius, gravity, color, parent);
  // Circular, date-driven phases are illustrative, not a lunar ephemeris. Inclinations
  // are to the ecliptic (parent-equator tilts approximated for the outer moons).
  b.orbit = { semiMajorAxis: aKm * 1000, periodDays, phase, inclination, node };
  BODIES.push(b);
}
moon('moon','Moon','earth',1737.4,1.62,384400,27.321661,218.32,5.145,125.08);
moon('phobos','Phobos','mars',11.08,.0057,9376,.31891,35,25.2);
moon('deimos','Deimos','mars',6.2,.003,23463,1.26244,165,25.2);
moon('io','Io','jupiter',1821.6,1.796,421800,1.769138,20,3.1,0,0xd4bf60);
moon('europa','Europa','jupiter',1560.8,1.315,671100,3.551181,130,3.1,0,0xd0bba0);
moon('ganymede','Ganymede','jupiter',2634.1,1.428,1070400,7.154553,250,3.1);
moon('callisto','Callisto','jupiter',2410.3,1.236,1882700,16.689018,310,3.1,0,0x81786d);
moon('titan','Titan','saturn',2574.76,1.352,1221870,15.945421,45,26.7,0,0xc6a25f);
moon('rhea','Rhea','saturn',763.5,.264,527070,4.518212,200,26.7);
moon('iapetus','Iapetus','saturn',734.3,.223,3560820,79.3215,290,17.3);
moon('dione','Dione','saturn',561.4,.232,377420,2.736915,80,26.7);
moon('tethys','Tethys','saturn',531.1,.145,294670,1.887802,155,26.7);
moon('enceladus','Enceladus','saturn',252.1,.113,238040,1.370218,220,26.7,0,0xe4e6df);
moon('mimas','Mimas','saturn',198.2,.064,185540,.942422,340,26.7);
moon('titania','Titania','uranus',788.9,.379,435910,8.705872,30,97.8);
moon('oberon','Oberon','uranus',761.4,.347,583520,13.463239,120,97.8);
moon('miranda','Miranda','uranus',235.8,.079,129900,1.413479,210,97.8);
moon('ariel','Ariel','uranus',578.9,.269,190900,2.520379,300,97.8);
moon('umbriel','Umbriel','uranus',584.7,.234,266000,4.144177,65,97.8,0,0x88847e);
moon('triton','Triton','neptune',1353.4,.779,354759,5.876854,180,156.9);

const earthHelio = new THREE.Vector3(), rotation = new THREE.Matrix3();
function days(date) { return (Number(date) - J2000) / DAY; }

// Freeze the local sky orientation for the session: sidereal rotation at outer
// planet distances would otherwise introduce apparent velocities near light speed.
let frameReady = false;
export function setFrameEpoch(date) {
  localRotation(date, rotation);
  frameReady = true;
}

// The same inertial rotation orients bodies, asteroids and the distant stars.
export function eclipticRotation(date, out = new THREE.Matrix3()) {
  if (!frameReady) setFrameEpoch(date);
  return out.copy(rotation);
}

// Rotation only at the session epoch.
// Ecliptic -> equatorial -> local east/up/south at Yamhill; UTC is sufficient here.
function localRotation(date, out) {
  const d = days(date), t = d / 36525;
  const theta = ((280.46061837 + 360.98564736629 * d + .000387933 * t * t + LON) % 360) * DEG;
  const s = Math.sin(theta), c = Math.cos(theta), sp = Math.sin(LAT), cp = Math.cos(LAT);
  const se = Math.sin(OBLIQUITY), ce = Math.cos(OBLIQUITY);
  return out.set(-s, c * ce, -c * se,
    cp * c, cp * s * ce + sp * se, -cp * s * se + sp * ce,
    sp * c, sp * s * ce - cp * se, -sp * s * se - cp * ce);
}

function orbitPosition(elements, t, out) {
  const b = elements[0], r = elements[1];
  const a = (b[0] + r[0] * t) * AU, e = b[1] + r[1] * t;
  const i = (b[2] + r[2] * t) * DEG, node = (b[5] + r[5] * t) * DEG;
  const peri = b[4] + r[4] * t, w = peri * DEG - node;
  const m = ((b[3] + r[3] * t - peri) % 360) * DEG;
  let E = m;
  for (let j = 0; j < 8; j++) E -= (E - e * Math.sin(E) - m) / (1 - e * Math.cos(E));
  const x = a * (Math.cos(E) - e), y = a * Math.sqrt(1 - e * e) * Math.sin(E);
  const cw = Math.cos(w), sw = Math.sin(w), cn = Math.cos(node), sn = Math.sin(node), ci = Math.cos(i), si = Math.sin(i);
  return out.set((cw * cn - sw * sn * ci) * x + (-sw * cn - cw * sn * ci) * y,
    (cw * sn + sw * cn * ci) * x + (-sw * sn + cw * cn * ci) * y, sw * si * x + cw * si * y);
}
function circularPosition(o, d, out) {
  const p = (o.phase * DEG + TAU * (d / o.periodDays % 1));
  const x = o.semiMajorAxis * Math.cos(p), y = o.semiMajorAxis * Math.sin(p);
  const n = o.node * DEG, i = o.inclination * DEG;
  return out.set(Math.cos(n) * x - Math.sin(n) * Math.cos(i) * y,
    Math.sin(n) * x + Math.cos(n) * Math.cos(i) * y, Math.sin(i) * y);
}

// Reuses the supplied Map AND its Vector3 entries after the first call.
export function bodyPositions(date, out = new Map()) {
  const d = days(date);
  eclipticRotation(date, rotation);
  orbitPosition(ELEMENTS.earth, d / 36525, earthHelio);
  for (let j = 0; j < BODIES.length; j++) {
    const b = BODIES[j];
    let p = out.get(b.id);
    if (!p) { p = new THREE.Vector3(); out.set(b.id, p); }
    if (b.id === 'earth') p.set(0, 0, 0);
    else if (b.orbit) circularPosition(b.orbit, d, p).applyMatrix3(rotation).add(out.get(b.parent));
    else {
      if (b.id === 'sun') p.set(0, 0, 0);
      else orbitPosition(b.elements, d / 36525, p);
      p.sub(earthHelio).applyMatrix3(rotation);
    }
  }
  return out;
}

export function worldToSpace(p, out = new THREE.Vector3()) { return out.set(p.x, p.y + R_EARTH, p.z); }
export function spaceToWorld(p, out = new THREE.Vector3()) { return out.set(p.x, p.y - R_EARTH, p.z); }
export function altitude(p) { return Math.hypot(p.x, p.y, p.z) - R_EARTH; }

// Array of { id, radius, pos, orbit }; field.update(date) updates every pos in place.
// Optional initial date makes deterministic tests/replays possible. No assets or catalogue download.
export function asteroidField(seed = 1, date = Date.now()) {
  let state = seed >>> 0;
  function random() { state = (Math.imul(state, 1664525) + 1013904223) >>> 0; return state / 4294967296; }
  const field = [], earth = new THREE.Vector3(), frame = new THREE.Matrix3();
  for (let j = 0; j < 2000; j++) {
    const a = 2.1 + random() * 1.2;
    field.push({ id: `asteroid-${j}`, radius: 500 + 49500 * random() ** 4, pos: new THREE.Vector3(),
      orbit: { semiMajorAxis: a * AU, periodDays: 365.256 * a ** 1.5,
        phase: random() * 360, inclination: random() * 12, node: random() * 360 } });
  }
  field.update = function (now) {
    const d = days(now);
    eclipticRotation(now, frame);
    orbitPosition(ELEMENTS.earth, d / 36525, earth);
    for (let j = 0; j < field.length; j++) circularPosition(field[j].orbit, d, field[j].pos).sub(earth).applyMatrix3(frame);
    return field;
  };
  return field.update(date);
}
