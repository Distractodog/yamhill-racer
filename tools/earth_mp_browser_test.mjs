import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import {startGame,watchErrors} from './lib/startgame.mjs';
const relay=process.env.YR_MP_RELAY, out=process.argv[2];
assert(/^ws:\/\/127\.0\.0\.1:\d+$/.test(relay));
const browser=await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  args:['--disable-background-timer-throttling','--disable-renderer-backgrounding','--disable-backgrounding-occluded-windows','--host-resolver-rules=MAP *.workers.dev ~NOTFOUND']});
const errors=[];
try {
  const pages=[];
  for(const name of ['Host','Guest']){
    const p=await (await browser.createBrowserContext()).newPage();
    pages.push(p); watchErrors(p,name,errors);
    await p.setViewport({width:1024,height:680});
    await startGame(p,{relay,storage:{'yr-mp-name-1':name}});
    await p.waitForFunction(()=>game.multiplayer.mp.host);
  }
  const [host,guest]=pages;
  await host.evaluate(()=>game.earth.go(48.8584,2.2945,'Paris'));
  await host.waitForFunction(()=>game.earth.mode==='earth',{timeout:90000});
  const code=await host.evaluate(async()=>{
    const m=game.multiplayer.mp;
    await m.host(); m.send({t:'join-policy',anyone:true}); return m.me.code;
  });
  await guest.evaluate(code=>game.multiplayer.mp.join(code),code);
  await guest.waitForFunction(()=>game.earth.mode==='earth',{timeout:90000});
  for(const p of pages) await p.evaluate(()=>{const c=game.car;c.vel.set(0,0,0);game.multiplayer.mp.send({t:'ping',c:performance.now()});});
  await guest.evaluate(()=>{const c=game.car; c.pos.x+=Math.sin(c.heading())*9;c.pos.z+=Math.cos(c.heading())*9;});
  for(const p of pages) await p.waitForFunction(()=>game.remotes.list()[0]?.visible,{timeout:20000});
  for(const p of pages){
    const other=pages.find(q=>p!==q);
    const actual=await other.evaluate(()=>game.car.pos.toArray());
    const distance=await p.evaluate(([x,y,z])=>{const r=game.remotes.list()[0];return Math.hypot(x-r.x,y-r.y,z-r.z);},actual);
    console.log('Remote error',distance); assert(distance<1);
  }
  await host.bringToFront(); await host.keyboard.press('j');
  await host.waitForFunction(()=>document.querySelector('#earth-status').textContent.includes('single players'));
  await host.screenshot({path:out+'/multiplayer.png'});
  assert.deepEqual(errors,[]);
} finally {await browser.close();}
