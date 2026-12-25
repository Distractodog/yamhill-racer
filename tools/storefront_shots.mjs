// Pictures of a street with storefronts (assets/storefronts/) from fixed cameras. Serve game/ at YR_URL:
//   node tools/storefront_shots.mjs --out <dir> [--only west,seat] [--street newberg|forest-grove|woodburn|salem|sheridan|carlton|yamhill|dayton|amity] [--level low] [--extra '{"name":{"eye":[x,h,z,x,h,z]}}']
// eye: x, height over the ground there, z, then the point looked at the same way; t: minute of the day cycle; seat: from
// the car standing at x, z, with the game's own camera. Look at the PNGs.
import { mkdir } from 'node:fs/promises';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { GAME_URL, startGame, holdCar, watchErrors } from './lib/startgame.mjs';
const { values: v } = parseArgs({ options: { out: { type: 'string' }, only: { type: 'string' }, level: { type: 'string', default: 'high' }, extra: { type: 'string' }, street: { type: 'string', default: 'mcminnville' } } });
const out = v.out || 'storefront-shots', only = v.only?.split(','), CHROME = process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome');
await mkdir(out, { recursive: true });
const STREETS = { sheridan: {                    // S Bridge Street, W Main Street
  seat: { seat: [3582, 1452, 0] },
  block: { eye: [3588, 3, 1506, 3564, 4.6, 1515] },
  tire: { eye: [3600, 3, 1515, 3604, 3, 1540] },
  market: { eye: [3612, 4, 1385, 3640, 3, 1405] },
  american: { eye: [3585, 3, 1298, 3575, 3, 1272] },
  plane: { eye: [3680, 60, 1620, 3600, 0, 1480] },
}, carlton: {                       // Main Street
  seat: { seat: [20610, -20428, Math.PI / 2] },
  block: { eye: [20680, 6, -20411, 20680, 4, -20434] },
  west: { eye: [20730, 3, -20428, 20690, 4.5, -20434] },
  bank: { eye: [20740, 3, -20424, 20715, 4.5, -20436] },
  south: { eye: [20690, 3, -20433, 20702, 4, -20417] },
  market: { eye: [20660, 3, -20433, 20665, 3, -20410] },
  depot: { eye: [20757, 3, -20436, 20752, 3, -20450] },
  plane: { eye: [20790, 45, -20380, 20690, 0, -20435] },
  night: { eye: [20735, 2.4, -20428, 20690, 4, -20434], t: 40 },
}, yamhill: {                       // Maple Street
  seat: { seat: [19889, -25600, Math.PI] },
  block: { eye: [19893, 5, -25672, 19873, 3.8, -25680] },
  store: { eye: [19892, 3, -25712, 19868, 4.5, -25700] },
  hall: { eye: [19889, 3, -25590, 19906, 3, -25607] },
  north: { eye: [19889, 3, -25712, 19880, 4, -25750] },
  plane: { eye: [19960, 45, -25580, 19880, 0, -25680] },
  snow: { eye: [19889, 2.6, -25628, 19872, 3.6, -25690], sky: { season: 'winter', weather: 'snow' } },
}, dayton: {                        // Ferry Street
  seat: { seat: [28735, -12257, -.67] },
  block: { eye: [28680, 6, -12218, 28698, 4, -12196] },
  east: { eye: [28725, 3, -12243, 28705, 4.5, -12208] },
  foster: { eye: [28738, 3, -12265, 28754, 3, -12248] },
  fourth: { eye: [28610, 3, -12143, 28586, 4, -12165] },
  bypass: { eye: [28610, 3, -12160, 28622, 3.5, -12140] },
  hall: { eye: [28548, 3, -12125, 28570, 3, -12106] },
  bay: { eye: [28645, 4, -12300, 28618, 5, -12322] },
  plane: { eye: [28780, 50, -12290, 28690, 0, -12200] },
}, amity: {                         // S Trade Street
  seat: { seat: [18448, -405, Math.PI] },
  block: { eye: [18452, 6, -470, 18428, 3.8, -470] },
  fifth: { eye: [18440, 3, -505, 18420, 4, -526] },
  east: { eye: [18440, 3, -515, 18466, 3, -495] },
  toro: { eye: [18446, 3, -450, 18478, 3, -432] },
  plane: { eye: [18510, 45, -400, 18425, 0, -480] },
}, salem: {                       // State, Court, Commercial, Liberty and High Street
  west: { eye: [31352, 3, 18927, 31440, 5, 18951] },
  seat: { seat: [31485, 18973, 1.22] },
  block: { eye: [31507, 5, 18912, 31470, 5.4, 18899] },
  bank: { eye: [31462, 2.6, 18956, 31488, 5, 18992] },
  corner: { eye: [31474, 2.6, 18980, 31448, 6.5, 18920] },
  liberty: { eye: [31598, 3, 18998, 31622, 6, 18915] },
  reed: { eye: [31640, 2.6, 18886, 31600, 6.5, 18905] },
  adolph: { eye: [31545, 3, 18993, 31541, 5, 19015] },
  court: { eye: [31640, 3, 18883, 31560, 5, 18838] },
  courteast: { eye: [31672, 3, 18901, 31740, 5, 18890] },
  commercial: { eye: [31518, 3, 18815, 31490, 5, 18770] },
  grand: { eye: [31762, 2.6, 18926, 31722, 6, 18948] },
  high: { eye: [31752, 3, 18965, 31715, 8, 19012] },
  elsinore: { eye: [31697, 2.6, 19116, 31733, 7.5, 19127] },
  plane: { eye: [31440, 60, 19060, 31570, 0, 18900] },
  night: { eye: [31720, 2.4, 18913, 31690, 4.4, 18920], t: 40 },
  snow: { eye: [31603, 2.6, 18985, 31580, 5, 18945], sky: { season: 'winter', weather: 'snow' } },
  rain: { eye: [31560, 2.6, 18861, 31500, 4, 18815], sky: { weather: 'rain' } },
}, woodburn: {                       // N Front Street along the railroad, and round the plaza
  south: { eye: [45838, 3, -3412, 45872, 4, -3462] },
  seat: { seat: [45866, -3444, 2.42] },
  block: { eye: [45884, 7, -3441, 45863, 3.8, -3459] },
  market: { eye: [45944, 7, -3498, 45917, 3.8, -3520] },
  blue: { eye: [46046, 6, -3616, 46021, 4, -3638] },
  corner: { eye: [45842, 2.4, -3407, 45822, 4.6, -3424] },
  pix: { eye: [45925, 2.4, -3640, 45898, 4.6, -3632] },
  garfield: { eye: [45857, 2.6, -3523, 45838, 3.2, -3510] },
  hall: { eye: [45962, 3, -3712, 45984, 4.4, -3682] },
  plane: { eye: [45960, 50, -3440, 45900, 0, -3540] },
  night: { eye: [45902, 2.4, -3486, 45921, 4, -3522], t: 40 },
  pixnight: { eye: [45925, 2.4, -3640, 45898, 4.6, -3632], t: 40 },
  snow: { eye: [46008, 2.6, -3602, 46018, 4, -3634], sky: { season: 'winter', weather: 'snow' } },
  rain: { eye: [45960, 2.6, -3546, 45980, 4, -3590], sky: { weather: 'rain' } },
}, 'forest-grove': {                // Main Street, 21st and Pacific Avenue
  south: { eye: [25846, 3, -45655, 25838, 4.5, -45715] },
  north: { eye: [25846, 3, -45806, 25833, 4.5, -45740] },
  seat: { seat: [25844, -45690, 0] },
  block: { eye: [25850, 6, -45752, 25829, 4.6, -45760] },
  east: { eye: [25833, 3, -45690, 25852, 4.6, -45692] },
  caples: { eye: [25846, 2.4, -45708, 25830, 5, -45724] },
  corner: { eye: [25853, 2.4, -45651, 25826, 6.5, -45676] },
  pythias: { eye: [25776, 2.6, -45657, 25800, 5.5, -45646] },
  forest: { eye: [25783, 2.6, -45652, 25752, 5.5, -45667] },
  theatre: { eye: [25946, 2.6, -45661, 25934, 4.6, -45644] },
  creamery: { eye: [25916, 2.6, -45798, 25890, 3.6, -45810] },
  lodge: { eye: [25835, 2.4, -45733, 25851, 5, -45719] },
  half: { eye: [25841, 3, -45632, 25856, 3, -45600] },
  plane: { eye: [25900, 50, -45570, 25830, 0, -45712] },
  night: { eye: [25846, 2.4, -45742, 25832, 4.2, -45700], t: 40 },
  snow: { eye: [25838, 2.6, -45775, 25852, 4.4, -45700], sky: { season: 'winter', weather: 'snow' } },
  rain: { eye: [25846, 2.6, -45665, 25834, 4, -45720], sky: { weather: 'rain' } },
}, newberg: {                       // E 1st Street
  west: { eye: [36437, 3, -21108, 36500, 4, -21105] },
  seat: { seat: [36638, -21107, Math.PI / 2] },
  block: { eye: [36660, 7, -21118, 36660, 4, -21096] },
  north: { eye: [36634, 5, -21098, 36634, 3.6, -21119] },
  union: { eye: [36786, 2.4, -21113, 36762, 5, -21092] },
  bank: { eye: [36446, 2.4, -21113, 36424, 5, -21092] },
  cameo: { eye: [36486, 2.4, -21114, 36474, 5.2, -21096] },
  hall: { eye: [36600, 2.4, -21114, 36582, 5, -21094] },
  edwards: { eye: [36884, 2.4, -21108, 36850, 4, -21098] },
  meridian: { eye: [36952, 2.6, -21108, 36900, 4, -21110] },
  plane: { eye: [36560, 45, -21150, 36690, 0, -21095] },
  night: { eye: [36545, 2.4, -21109, 36480, 4.2, -21099], t: 40 },
  snow: { eye: [36690, 2.6, -21109, 36760, 4, -21102], sky: { season: 'winter', weather: 'snow' } },
  rain: { eye: [36610, 2.6, -21108, 36680, 4, -21104], sky: { weather: 'rain' } },
}, mcminnville: {
  west: { eye: [19098, 3, -11029, 19160, 3.6, -11033] },
  seat: { seat: [19288, -11028.5, Math.PI / 2] },
  block: { eye: [19366, 9, -11030, 19340, 3.2, -11036] },
  facade: { eye: [19331, 2.4, -11025.5, 19334, 4.4, -11039] },
  south: { eye: [19322, 2.4, -11037.5, 19319, 4.3, -11021] },
  corner: { eye: [19360, 2.4, -11021, 19388, 5.6, -11045] },
  plane: { eye: [19215, 42, -11080, 19350, 0, -11025] },
  night: { eye: [19392, 2.4, -11029, 19340, 3.4, -11033], t: 40 },
  snow: { eye: [19178, 2.6, -11029, 19240, 3.8, -11034], sky: { season: 'winter', weather: 'snow' } },
  rain: { eye: [19452, 2.6, -11029, 19400, 3.8, -11034], sky: { weather: 'rain' } },
} };
const VIEWS = { ...STREETS[v.street], ...(v.extra ? JSON.parse(v.extra) : {}) };
const errors = [], wait = ms => new Promise(r => setTimeout(r, ms));
const browser = await puppeteer.launch({ executablePath: CHROME, headless: true, protocolTimeout: 120000,
  args: ['--enable-gpu', '--ignore-gpu-blocklist', `--use-angle=${process.platform === 'darwin' ? 'metal' : 'd3d11'}`] });
const stop = setTimeout(() => { console.log('TIME LIMIT'); process.exitCode = 1; browser.close(); }, 4 * 60000);
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1600, height: 900 }); await page.bringToFront();
  watchErrors(page, 'storefronts', errors);
  const url = new URL(GAME_URL); url.searchParams.set('nostats', '');
  await startGame(page, { url: url.href, storage: { 'yr-graphics-2': JSON.stringify({ mode: v.level, auto: null, autoResolution: false }) } });
  await page.addStyleTag({ content: 'body > *:not(canvas) { visibility: hidden !important } canvas { visibility: visible } #hud, #minimap, #map { display: none !important }' });
  await page.evaluate(() => {
    const g = game; g.atmosphere.speed = 0;
    const draw = g.renderer.render, y = (x, z, h) => g.world.terrainAt(x, z) + h;
    g.renderer.render = function (scene, camera) { const q = g.eyeAt; if (q && camera === g.camera) { camera.position.set(q[0], y(q[0], q[2], q[1]), q[2]); camera.lookAt(q[3], y(q[3], q[5], q[4]), q[5]); camera.updateMatrixWorld(); } return draw.call(this, scene, camera); };
  });
  for (const [name, { eye, seat, t = 15, sky = {} }] of Object.entries(VIEWS)) {
    if (only && !only.includes(name)) continue;
    await page.evaluate(() => { game.eyeAt = null; });
    await holdCar(page, seat ? { x: seat[0], z: seat[1], yaw: seat[2] } : { x: eye[0], z: eye[2], yaw: Math.atan2(eye[3] - eye[0], eye[5] - eye[2]) });
    await page.evaluate((q, m, sky) => { game.eyeAt = q || null; game.vehicles.current.mesh.visible = !q; const a = game.atmosphere; a.set({ cycle: true, weather: 'clear', season: 'summer', ...sky }, false); a.jump(m * 60); a.settle?.(); game.clouds.settle(); }, eye, t, sky);
    await wait(500); await page.waitForFunction(() => game.world.pendingTiles() === 0, { timeout: 60000 }); await wait(sky.weather ? 1500 : seat ? 1500 : 500);
    await page.screenshot({ path: `${out}/${name}.png` });
    console.log(name, JSON.stringify(await page.evaluate(() => ({ calls: game.renderer.info.render.calls, tris: game.renderer.info.render.triangles }))));
  }
} finally { clearTimeout(stop); await browser.close().catch(() => {}); }
if (errors.length) { console.log(errors.length + ' page errors'); process.exitCode = 1; } else console.log('page errors 0');
