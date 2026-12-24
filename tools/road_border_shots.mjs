// Serve the staged game at YR_URL. Run through the heavy gate.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { startGame, holdCar, watchErrors } from './lib/startgame.mjs';
const [out, phase] = process.argv.slice(2), errors = [];
assert(phase && out && process.env.YR_URL);
const browser = await puppeteer.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: 'new', args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'],
});
try {
  const page = await browser.newPage();
  await page.setViewport({ width: 1280, height: 800 });
  watchErrors(page, 'west', errors);
  page.on('console', m => {
    if (/Distant terrain/.test(m.text())) console.log(m.text());
    if (/GL_INVALID/.test(m.text())) errors.push(m.text());
  });
  page.on('response', r => {
    if (r.status() >= 400 && r.url().includes('/assets/')) errors.push(r.url());
  });
  page.on('requestfailed', r => {
    if (r.url().includes('/assets/')) errors.push(r.url());
  });
  await startGame(page, { url: process.env.YR_URL });
  await page.waitForFunction(()=>game.warmup.done,{timeout:120000});
  await page.evaluate(()=>{ game.atmosphere.speed=0; });
  await page.evaluate(() => {
    const g = game, draw = g.renderer.render.bind(g.renderer);
    g.renderer.render = (scene, camera) => {
      if (camera === g.camera && window.site) {
        const [x,y,z] = site;
        camera.position.set(x, y + 10, z + 5);
        camera.lookAt(x,y,z);
        camera.fov = 53;
        camera.updateProjectionMatrix();
        camera.updateMatrixWorld();
        g.vehicles.current.mesh.visible = false;
      }
      draw(scene,camera);
    };
  });
  // Old/new, new/new and shipped/shipped. The two ends have different strip angles.
  for (const [name,x,z] of [['valley',-15000,-109.88], ['forest',-15000,-8697.07],
    ['west',-17000,-8084.79], ['north',482.88,-1000], ['town',19000,-10368.81]]) {
    await page.evaluate(() => { window.site = null; });
    await holdCar(page,{x,z});
    await page.evaluate(([x,z]) => { window.site = [x,game.world.heightAt(x,z),z]; }, [x,z]);
    for (const weather of ['clear','snow']) {
      await page.evaluate(weather => {
        const a = game.atmosphere;
        a.set({ cycle:true, weather, season: weather === 'snow' ? 'winter' : 'summer' },false);
        a.jump(900); a.settle(); game.clouds.settle();
      },weather);
      await new Promise(r => setTimeout(r,1200));
      await page.waitForFunction(() => game.world.pendingTiles() === 0,{timeout:60000});
      await page.screenshot({path:out+'/'+phase+'-'+name+'-'+weather+'.png'});
      console.log(phase,name,weather);
    }
  }
  assert.deepEqual(errors, []);
} finally { await browser.close(); }
