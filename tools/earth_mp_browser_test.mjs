import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import {GAME_URL,openSettings,startGame,watchErrors} from './lib/startgame.mjs';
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
    await startGame(p,{relay,storage:{'yr-mp-name-1':name,...(name==='Host' && {'yr-wider-earth-1':'1'})}});
    await p.waitForFunction(()=>game.multiplayer.mp.host);
  }
  const [host,guest]=pages;
  await host.evaluate(()=>game.earth.go(48.8584,2.2945,'Paris'));
  await host.waitForFunction(()=>game.earth.mode==='earth',{timeout:90000});
  const invite=await host.evaluate(async()=>{
    const m=game.multiplayer.mp;
    await m.host(); return `#join=${m.roomCode}.${m.created}`;
  });
  const accept='#mp-requests [data-action="accept"]';
  const acceptGuest=async()=>{
    await host.waitForSelector(accept,{visible:true});
    await host.$eval(accept, button=>button.click());
  };
  const earthRequests=[];
  guest.on('request', r => { if (/\/src\/earth\//.test(r.url())) earthRequests.push(r.url()); });
  const url=GAME_URL+invite;
  await startGame(guest,{relay,url});
  await acceptGuest();
  await guest.waitForFunction(()=>document.querySelector('#mp-toasts')?.textContent.includes('Turn on Wider Earth'));
  assert.equal(await guest.evaluate(()=>game.earth.mode),'yamhill');
  assert.deepEqual(earthRequests,[]);
  await guest.screenshot({path:out+'/invite-off.png'});
  await guest.click('#mp-close');
  await openSettings(guest,'world');
  await guest.click('#wider-earth');
  await startGame(guest,{relay,url});
  await acceptGuest();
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
