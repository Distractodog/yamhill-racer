// All 24 trees of the detailed look side by side, rendered by the running game: near, middle and far version below each
// other (rows), so a change of level can be judged. node tools/look/zoo.mjs out.jpg [set 0-2] [season] [snow] [night]
import puppeteer from 'puppeteer-core';
import { startGame, watchErrors, GAME_URL } from '../lib/startgame.mjs';
const [out = '/tmp/zoo.jpg', set = '0', season = 'summer', snow = '0', night = '0'] = process.argv.slice(2), errors = [];
const browser = await puppeteer.launch({ executablePath: process.env.CHROME || (process.platform === 'win32' ? 'C:/Program Files/Google/Chrome/Application/chrome.exe' : '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'), headless: true, protocolTimeout: 60000, args: ['--enable-gpu', '--ignore-gpu-blocklist', process.platform === 'win32' ? '--use-angle=d3d11' : '--use-angle=metal'] });
const stop = setTimeout(() => browser.close(), 60000);
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1840, height: 1200 }); watchErrors(page, 'zoo', errors);
  await startGame(page, { url: GAME_URL + '?look=real', storage: { 'yr-graphics-2': JSON.stringify({ mode: 'high', auto: null, autoResolution: false }) } }); await page.waitForFunction(() => game.warmup.done, { timeout: 40000 });
  const url = await page.evaluate(async (set, season, snow, night) => {
    const THREE = await import('three'), look = await import(new URL('./src/groundlook.js', location)), leaf = await import(new URL('./src/look/foliage.js', location)), w = game.world.woods, r = game.renderer;
    look.setSeason(season); leaf.followSeason(); w.far.retake(); for (let i = 0; i < 13; i++) w.far.work(); look.lookUniforms.snowCover.value = +snow;
    game.world.updateLOD = game.world.updateShadows = () => {}; const s = new THREE.Scene(); s.background = new THREE.Color(+night ? 0x0b1220 : 0xa9c4dc); s.add(new THREE.HemisphereLight(0xdfefff, 0x4a5a3a, +night ? .15 : 1.4)); const sun = new THREE.DirectionalLight(0xfff1d6, +night ? .1 : 2.4); sun.position.set(-5, 7, 5); s.add(sun);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(900, 900).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ color: 0x5b7a3c })); 
    const cam = new THREE.PerspectiveCamera(20, 1840 / 400, 1, 900), c = document.createElement('canvas'); c.width = 1840; c.height = 1200; const g = c.getContext('2d');
    for (let row = 0; row < 3; row++) {
      const t = new THREE.Scene(); t.background = s.background; s.children.filter(o => o.isLight).forEach(o => t.add(o.clone())); t.add(ground);
      for (let k = 0; k < 8; k++) {
        const n = +set * 8 + k, broad = k > 3, h = [26, 20, 24, 24, 22, 22, 24, 24][k], wide = h * (broad ? .65 : .28), geo = row === 2 ? w.far.geometry : (row ? w.pools.mid : w.pools.near)[n].geometry, mat = row === 2 ? w.far.material : (row ? w.pools.mid : w.pools.near)[n].material;
        const m = new THREE.InstancedMesh(geo, mat, 1); m.setMatrixAt(0, new THREE.Matrix4().compose(new THREE.Vector3((k - 3.5) * 17.5, 0, 0), new THREE.Quaternion(), new THREE.Vector3(wide, h, wide))); m.setColorAt(0, new THREE.Color(1 + (row === 2 ? n * 4 : 0), 1, 1)); m.frustumCulled = false; t.add(m);
      }
      leaf.fades.near.value.set(...(row ? [1, 2] : [900, 901])); leaf.fades.mid.value.set(...(row === 2 ? [1, 2] : [900, 901])); cam.position.set(0, 10, 88); cam.lookAt(0, 12, 0); cam.updateMatrixWorld();
      const size = r.getSize(new THREE.Vector2()), px = r.getPixelRatio(); r.setPixelRatio(1); r.setSize(1840, 400, false); r.setRenderTarget(null); r.render(t, cam); g.drawImage(r.domElement, 0, row * 400); r.setPixelRatio(px); r.setSize(size.x, size.y, false);
    }
    return c.toDataURL('image/jpeg', .9);
  }, set, season, snow, night);
  (await import('node:fs')).writeFileSync(out, Buffer.from(url.split(',')[1], 'base64'));
} catch (e) { errors.push(String(e).slice(0, 600)); } finally { clearTimeout(stop); await browser.close(); }
console.log(errors.length ? 'ERRORS ' + errors[0] : 'ok');
