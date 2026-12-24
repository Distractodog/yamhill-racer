// The driver's hands from the seat and close up:  YR_URL=… ~/argus-runs/.heavy/heavy node tools/hand_shots.mjs --out <dir> [--types car/sports,jet/fighter]
// Seat: wheel straight, half and full lock both ways (fighter: stick centred, full left, full right). Close-ups: each hand, from the eye's side and from two other sides.
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import puppeteer from 'puppeteer-core';
import { startGame, watchErrors } from './lib/startgame.mjs';
const { values } = parseArgs({ options: { out: { type: 'string', default: '/tmp/yr-hands' }, types: { type: 'string', default: 'car/sports,jet/fighter' } } });
const errors = [], wait = ms => new Promise(r => setTimeout(r, ms)), S = { x: 387.57, z: 470.58, yaw: -Math.PI / 2 }; await mkdir(values.out, { recursive: true });
const browser = await puppeteer.launch({ executablePath: process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] });
const limit = setTimeout(() => { console.log('TIME LIMIT'); browser.process()?.kill('SIGKILL'); process.exit(1); }, 70000);
try {
  const page = await browser.newPage(); await page.setViewport({ width: 1440, height: 900 }); watchErrors(page, 'hands', errors);
  await startGame(page, { hold: { ...S, kind: 'car' } }); await page.addStyleTag({ content: 'body > *:not(canvas) { visibility: hidden !important; }' });
  for (const type of values.types.split(',')) {
    const [kind, id] = type.split('/'), jet = kind === 'jet', shots = [];
    const steerTo = async to => { if (jet) { for (const k of ['ArrowLeft', 'ArrowRight']) await page.keyboard.up(k); if (to) await page.keyboard.down(to < 0 ? 'ArrowLeft' : 'ArrowRight'); } else await page.evaluate(s => { pose.steer = s; }, to); };
    await page.evaluate(async (kind, id, S, jet) => {
      const g = game; g.setCam(0); g.vehicles.setType(kind, id); g.vehicles.switchTo(kind, { place: false }); const v = g.vehicles.current; v.reset(S.x, S.z, S.yaw); await new Promise(r => setTimeout(r, 900));
      window.pose = { steer: 0 }; const home = v.pos.clone(), flat = v.quat.clone(); if (jet) { home.y += 300; v.throttle = .7; v.mesh.userData.setGear?.(0); }
      v.step = () => { v.pos.copy(home); v.quat.copy(flat); v.vel.set(Math.sin(S.yaw), 0, Math.cos(S.yaw)).multiplyScalar(jet ? 170 : 20); v.hit = 0; if (jet) { v.mode = 'air'; v.input = g.input; } else v.steer = pose.steer; v.savePrev?.(); }; g.setCam(2);
    }, kind, id, S, jet);
    await wait(700);
    const save = async (name, data) => { const file = join(values.out, `${id}-${name}.jpg`); if (data) await writeFile(file, Buffer.from(data.split(',')[1], 'base64')); else await page.screenshot({ path: file, type: 'jpeg', quality: 88 }); shots.push([name, file]); };
    for (const [name, steer] of jet ? [['ahead', 0]] : [['straight', 0], ['half-left', -.5], ['full-left', -1], ['half-right', .5], ['full-right', 1]]) { await steerTo(steer); await wait(jet ? 700 : 250); await save(name); }
    if (jet) { await page.mouse.move(720, 450); await page.mouse.down({ button: 'middle' }); await page.mouse.move(720, 640, { steps: 6 }); for (const [name, steer] of [['down', 0], ['down-full-left', -1], ['down-full-right', 1]]) { await steerTo(steer); await wait(700); await save(name); } await page.mouse.up({ button: 'middle' }); await wait(500); }
    for (const [lock, steer] of [['', 0], ['lock-', -1]]) {
      await steerTo(steer); await wait(jet ? 700 : 250);
      for (const side of ['left', 'right']) for (const view of lock ? ['eye'] : ['eye', 'top', 'side']) await save(`${lock}${side}-hand-${view}`, await page.evaluate((jet, side, view) => {
        const g = game, v = g.vehicles.current, V = v.pos.constructor, at = new V(), cam = g.camera.clone(), C = v.mesh.userData.cockpit?.cabin;
        if (jet) { const o = side === 'left' ? C.lever : C.stick; o.localToWorld(at.fromArray(side === 'left' ? [0, .175, 0] : [0, .375, -.116])); } else v.mesh.getObjectByName('driver-hands').children[side === 'left' ? 0 : 2].getWorldPosition(at);
        const eye = g.camera.getWorldPosition(new V()), d = eye.clone().sub(at), up = new V(0, 1, 0), q = v.mesh.quaternion, L = new V(1, 0, 0).applyQuaternion(q), s = side === 'left' ? 1 : -1;
        if (view === 'top') d.set(0, jet ? .2 : .42, 0).addScaledVector(new V(0, 0, -1).applyQuaternion(q), .1); if (view === 'side') d.copy(L).multiplyScalar(-s * (jet ? .22 : .4)).addScaledVector(up, .16).addScaledVector(new V(0, 0, 1).applyQuaternion(q), .12);
        cam.position.copy(at).add(d); cam.up.copy(up); cam.near = .02; cam.fov = 2 * Math.atan(.17 / d.length()) * 57.3; cam.updateProjectionMatrix(); cam.lookAt(at); cam.updateMatrixWorld(true);
        g.renderer.render(g.scene, cam); return g.renderer.domElement.toDataURL('image/jpeg', .88);
      }, jet, side, view));
    }
    await steerTo(0); const cells = await Promise.all(shots.map(async ([n, f]) => `<figure><img src="data:image/jpeg;base64,${(await readFile(f)).toString('base64')}"><figcaption>${n}</figcaption></figure>`));
    const sheet = await browser.newPage(); await sheet.setViewport({ width: 1920, height: 800 });
    await sheet.setContent(`<style>body{margin:0;background:#111;color:#eee;font:16px system-ui;display:grid;grid-template-columns:repeat(4,1fr);gap:4px}figure{margin:0}img{width:100%;display:block}figcaption{padding:2px 6px}</style>${cells.join('')}`);
    await sheet.screenshot({ path: join(values.out, `${id}-hands.jpg`), type: 'jpeg', quality: 86, fullPage: true }); await sheet.close(); await page.bringToFront(); console.log(type, shots.length, 'pictures');
  }
  console.log('page errors', errors.length, errors.slice(0, 3).join(' | ').slice(0, 500));
} finally { clearTimeout(limit); await Promise.race([browser.close(), wait(4000)]); browser.process()?.kill('SIGKILL'); }
process.exit(errors.length ? 1 : 0);
