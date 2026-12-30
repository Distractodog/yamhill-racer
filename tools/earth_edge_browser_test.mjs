// YR_URL=<game server> node tools/earth_edge_browser_test.mjs <output directory> [fighter|stealth|car|off-fighter|off-car|baseline|blocked|home|race|pick|room ...]
// YR_EDGE=west selects the opposite crossing (default east).
// The room case also needs YR_MP_RELAY pointing at a local relay.
// Guide each vehicle along the same radius at a fixed speed. Real streamed tiles, workers, rim and transitions.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import puppeteer from 'puppeteer-core';
import { RELAY_URL, startGame, holdCar, openSettings, watchErrors } from './lib/startgame.mjs';
import { EARTH_KEY } from '../game/src/widerearth.js';
const [out, ...cases] = process.argv.slice(2);
await mkdir(out, { recursive: true });
for (const name of cases.length ? cases : ['off-car','off-fighter','fighter','stealth','car','blocked','home','race','pick']) {
  const browser = await puppeteer.launch({
    ...(process.env.CHROME ? {executablePath: process.env.CHROME} : {channel:'chrome'}),
  headless: true, args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal',
      ...(name === 'blocked' ? ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] : [])] });
  try {
    const context = await browser.createBrowserContext(), page = await context.newPage(), errors = [];
    watchErrors(page, name, errors);
    await page.setViewport({width:1120,height:700});
    const interrupt = ['home','race','pick','room'].includes(name);
    const off = name.startsWith('off-');
    const type = ['baseline','blocked'].includes(name) || interrupt ? 'fighter' : name.replace(/^off-/, '');
    const earthRequests = [];
    page.on('request', r => {
      if (/\/src\/earth\/|openfreemap|terrarium|s2cloudless|nationalmap\.gov/.test(r.url())) earthRequests.push(r.url());
    });
    const speed = {fighter:1733,stealth:2170,car:200}[type] / 3.6;
    const sign = process.env.YR_EDGE === 'west' ? -1 : 1;
    let room;
    if (name === 'room') {
      const host = await (await browser.createBrowserContext()).newPage();
      watchErrors(host,'host',errors);
      await startGame(host,{relay:RELAY_URL,storage:{'yr-mp-name-1':'Host'}});
      await host.waitForFunction(()=>game.multiplayer.mp.host);
      room = await host.evaluate(async () => {
        const {mp} = game.multiplayer;
        await mp.host(); mp.send({t:'join-policy',anyone:true});
        return mp.roomCode;
      });
      await startGame(page,{relay:RELAY_URL,storage:{'yr-mp-name-1':'Guest',[EARTH_KEY]:'1'}});
    } else await startGame(page, { storage: off || name === 'car' ? {} : {[EARTH_KEY]:'1'} });
    if (name === 'car') {
      await openSettings(page, 'world');
      assert.equal(await page.$eval('#wider-earth', input => input.checked), false);
      await page.click('#wider-earth');
      await page.screenshot({path:out+'/settings.png'});
      await page.reload({ waitUntil: 'load' });
      await page.waitForFunction(() => window.game?.sessionSpawn);
      assert.equal(await page.$eval('#wider-earth', input => input.checked), true);
      await page.click('#start-drive');
      await page.waitForFunction(() => !game.sessionSpawn.blocked);
    }
    if (off || name === 'car') {
      await page.evaluate(() => game.minimap.toggle(true));
      const tabs = await page.$$eval('.fm-tabs button', buttons => buttons.map(b => b.textContent));
      assert.equal(tabs.includes('Earth'), !off);
      await page.screenshot({path:out+'/'+name+'-map.png'});
      await page.evaluate(() => game.minimap.toggle(false));
    }
    const {cx,cz:z,r} = await page.evaluate(() => game.world.W.rim);
    const edge = cx + sign*r, x = edge - sign*speed * (off || name === 'blocked' ? 4 : interrupt ? 20 : 24);
    if (type !== 'car') await page.evaluate(t => game.vehicles.choose('jet', t), type);
    await holdCar(page,{x,z,yaw:sign*Math.PI/2});
    await page.evaluate(({x,z,speed,name,sign,edge}) => {
      const {vehicles,earth,world} = game, v = vehicles.current;
      if (name === 'baseline') Object.defineProperty(navigator,'onLine',{value:false});
      const run = window.run = {frames:[],phase:'out',kind:v.type,sign,boundary:edge};
      const step = v.step, start = performance.now();
      window.stopGuide = () => { v.step = step; run.phase = 'done'; };
      let last = start;
      if (v.kind === 'jet') v.placeInAir(x,900,z,sign*Math.PI/2,speed*3.6);
      const up = v.pos.clone().set(0,1,0);
      v.step = function(dt,input) {
        const px = v.pos.x;
        step.call(v,dt,input);
        if (run.phase === 'arrived') {
          v.pos.set(run.x,run.y,run.z); v.vel.set(sign*speed,0,0); v.quat.copy(run.attitude);
          return;
        }
        const dir = run.phase === 'out' ? 1 : -1;
        v.pos.x = px + sign*dir*speed*dt;
        v.pos.z = dir > 0 ? z : run.z;
        v.pos.y = v.kind === 'jet' ? 900 : v.world.heightAt(v.pos.x,v.pos.z)+0.55;
        v.quat.setFromAxisAngle(up,sign*dir*Math.PI/2);
        v.ang.set(0,0,0);
        v.vel.set(sign*dir*speed,0,0);
        if (dir > 0 && sign*(edge-v.pos.x) <= 10) run.edge ??= performance.now();
      };
      function tick() {
        const now = performance.now();
        if (earth.preparing) run.prep ??= now;
        if (run.phase === 'out' && !run.edge) run.frames.push(now-last);
        last = now;
        if (earth.mode === 'earth' && run.phase === 'out') {
          run.hold = now-run.edge; run.around = earth.world.readyAround(v.pos.x,v.pos.z); run.cell = earth.world.cellInfo(0,0)?.missing;
          run.x = v.pos.x; run.y = v.pos.y; run.z = v.pos.z; run.attitude = v.quat.clone(); run.phase = 'arrived';
        }
        if (run.phase === 'back' && !earth.active) {
          run.returnMs = now-run.backStart; run.phase = 'done'; v.step = step;
        }
        if (now-start < 85000 && run.phase !== 'done') requestAnimationFrame(tick);
      }
      requestAnimationFrame(tick);
    },{x,z,speed,name,sign,edge});
    if (interrupt) {
      await page.waitForFunction(()=>game.earth.preparing,{timeout:45000});
      await page.evaluate(()=>stopGuide());
      if (name === 'home') {
        await page.keyboard.press('KeyH');
        await page.waitForFunction(()=>!game.sessionSpawn.blocked && game.car.pos.x < 20000);
      } else if (name === 'race') {
        await page.evaluate(()=>game.challenges.start(0));
        await page.waitForFunction(()=>game.challenges.state === 'running',{timeout:60000});
      } else if (name === 'pick') {
        assert(await page.evaluate(()=>game.earth.go(45.2,-123.2,'Other place')));
        await page.waitForFunction(()=>game.earth.mode === 'earth' && game.earth.world.name === 'Other place');
      } else {
        await page.evaluate(code=>game.multiplayer.mp.join(code),room);
        await page.waitForFunction(()=>game.multiplayer.mp.inGame);
      }
      await page.waitForFunction(()=>!game.earth.preparing);
      assert.equal(await page.evaluate(()=>game.earth.mode),name==='pick'?'earth':'yamhill');
      assert.deepEqual(errors,[]);
      await context.close();
      console.log(name,'passed');
      continue;
    }
    await page.waitForFunction(n => n.startsWith('off-') ? run.edge && performance.now()-run.edge>800 :
      n === 'baseline' ? run.sign*(run.boundary-game.car.pos.x) < 100 :
      n === 'blocked' ? run.edge && game.earth.mode === 'yamhill' && !document.querySelector('#earth-status')?.hidden :
      run.phase === 'arrived' || (run.edge && game.earth.mode === 'yamhill' && performance.now()-run.edge>500),{timeout:75000},name);
    const data = await page.evaluate(() => {
      const {frames,attitude,...result} = run;
      return {...result, frames:frames.length,slow:frames.filter(t=>t>20).length,p95:frames.sort((a,b)=>a-b)[Math.floor(frames.length*.95)],
        mode:game.earth.mode,status:document.querySelector('#earth-status')?.textContent};
    });
    console.log(name,data,errors);
    await new Promise(r => setTimeout(r,700));
    await page.screenshot({path:out+'/'+name+'.png'});
    if (off) {
      assert.equal(data.mode,'yamhill');
      assert.equal(data.prep, undefined);
      assert.deepEqual(earthRequests, []);
      const { gap, vx } = await page.evaluate(() => ({
        gap: run.sign * (run.boundary - game.car.pos.x), vx: run.sign * game.car.vel.x,
      }));
      assert(gap >= 0 && gap < 20 && vx < 1e-3, JSON.stringify({ gap, vx }));
      await page.evaluate(() => stopGuide());
    } else if (name === 'blocked') {
      assert.equal(data.mode,'yamhill');
      assert.match(data.status,/unavailable|could not load/i);
      await page.evaluate(()=>stopGuide());
      await page.keyboard.press('KeyH');
      await page.waitForFunction(()=>!game.sessionSpawn.blocked && game.car.pos.x < 20000);
    } else if (name === 'car') {
      assert.equal(data.mode, 'earth');
      assert(data.prep < data.edge);
      await page.evaluate(() => stopGuide());
      await openSettings(page, 'world');
      await page.click('#wider-earth');
      await page.waitForFunction(() => !game.earth.active && !game.sessionSpawn.blocked && game.world.loadedAt(game.car.pos.x, game.car.pos.z));
      assert.equal(await page.evaluate(key => localStorage.getItem(key), EARTH_KEY), '0');
      await page.screenshot({path:out+'/car-home.png'});
    } else if (name !== 'baseline') {
      assert.equal(data.mode,'earth');
      assert(data.prep < data.edge);
      assert(data.cell?.terrain < data.cell?.of && data.cell.vector < data.cell.of);
      await page.evaluate(() => {
        const v = game.vehicles.current;
        v.pos.x = run.x + run.sign * 60; v.pos.z = run.z; v.vel.x = -run.sign * Math.abs(v.vel.x);
        v.quat.setFromAxisAngle(v.pos.clone().set(0,1,0),-run.sign*Math.PI/2);
        run.phase = 'back'; run.backStart = performance.now();
      });
      await page.waitForFunction(()=>run.phase==='done',{timeout:25000});
      const back = await page.evaluate(() => {
        const {pos,vel} = game.vehicles.current;
        return {ms:run.returnMs, x:pos.x, vx:vel.x, mode:game.earth.mode, loaded:game.world.loadedAt(pos.x,pos.z)};
      });
      console.log('back',back);
      assert(back.loaded && back.mode === 'yamhill' && sign*(edge-back.x) >= 19 && sign*back.vx < 0);
      assert(data.hold < 3000);
    }
    assert.deepEqual(errors,[]);
    await context.close();
  } finally {
    await Promise.allSettled(browser.browserContexts().filter(c=>c !== browser.defaultBrowserContext()).map(c=>c.close()));
    await browser.close();
  }
}
// Several sequential Chrome launches can leave Puppeteer transport handles alive in Node.
// Every browser has closed and all assertions and screenshots have completed here.
process.exit(0);
