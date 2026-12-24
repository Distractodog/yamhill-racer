// Serve the staged game at YR_URL. Run through the heavy gate.
import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { startGame, holdCar, watchErrors } from './lib/startgame.mjs';
const out = process.argv[2], errors = [];
assert(out && process.env.YR_URL);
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
  for (const [name,x,z,yaw] of [['forest',-14991,-8702,-1.05],['valley',-14990,-108,-1.77]]) {
    await holdCar(page,{x,z,yaw});
    await new Promise(r=>setTimeout(r,1700));
    await page.screenshot({path:out+'/land2-'+name+'.png'});
  }
  // As in sky_shots, use a commanded straight flight to compare streaming
  // under identical speed and height, independent of the pilot and aircraft.
  await page.evaluate(()=>{
    const g=game;
    g.vehicles.choose('jet','fighter');
    const jet=g.vehicles.current;
    const start = g.world.W.rim.cx - g.world.W.rim.r + 1000;
    jet.placeInAir(start,770,-8400,Math.PI/2,300);
    const s=window.runWest={ x:start,z:-8400, y:770, speed:0 };
    jet.step=function(dt) {
      this._lastLoaded=null;
      s.x+=dt*s.speed;
      this.pos.set(s.x,s.y,s.z);
      this.vel.set(s.speed,0,0);
    };
    jet.step(0); jet.savePrev();
  });
  await page.waitForFunction(()=>game.world.loadedAt(runWest.x,runWest.z) && game.world.pendingTiles()===0,{timeout:90000});
  const flight=await page.evaluate(()=>new Promise((resolve,reject)=>{
    const w=game.world,s=runWest,times=[],start=performance.now();
    let last=start, missing=0;
    s.speed=2170/3.6;
    function tick(now) {
      if(now-start>90000) return reject(Error('West flight timed out'));
      if(!w.loadedAt(s.x,s.z)) ++missing;
      times.push(now-last); last=now;
      if(s.x < -12500) return requestAnimationFrame(tick);
      s.speed=0;
      times.sort((a,b)=>a-b);
      resolve({kmh:2170,seconds:(now-start)/1000,frames:times.length,missing,
        median:times[times.length>>1],p95:times[Math.floor(times.length*.95)],worst:times.at(-1)});
    }
    requestAnimationFrame(tick);
  }));
  await page.evaluate(()=>{
    const g=game, s=runWest, j=g.vehicles.current;
    s.x=-15240; s.z=-8550; s.y=590;
    j.placeInAir(s.x,s.y,s.z,Math.PI/2,100);
    j.quat.multiply(j.quat.clone().set(Math.sin(.22),0,0,Math.cos(.22)));
    j.savePrev();
  });
  await page.waitForFunction(()=>game.world.loadedAt(-15000,-8550) && game.world.pendingTiles()===0,{timeout:90000});
  await new Promise(r=>setTimeout(r,1800));
  await page.screenshot({path:out+'/land2-air.png'});
  console.log(JSON.stringify({flight,errors}));
  assert.equal(flight.missing,0);
  assert.equal(errors.length,0);
} finally {
  await browser.close();
}
