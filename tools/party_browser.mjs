// Use explicit loopback URLs. One Chrome with up to three isolated tabs.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import puppeteer from 'puppeteer-core';
import { GAME_URL, RELAY_URL, startGame, watchErrors } from './lib/startgame.mjs';
const out = process.argv[2];
for (const url of [GAME_URL,RELAY_URL]) assert.equal(new URL(url).hostname,'127.0.0.1');
await mkdir(out,{recursive:true});
const browser = await puppeteer.launch({executablePath:process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless:true,args:['--enable-gpu','--ignore-gpu-blocklist','--use-angle=metal','--disable-background-timer-throttling','--disable-renderer-backgrounding']});
const errors = [];
const shot = (page,name) => page.screenshot({path:out+'/'+name+'.png'});
const wait = ms => new Promise(resolve=>setTimeout(resolve,ms));
const pages=[];
async function open(name, hash='') {
  const page=await (await browser.createBrowserContext()).newPage();
  pages.push(page); watchErrors(page,name,errors);
  await page.setViewport({width:1280,height:800});
  await startGame(page,{url:GAME_URL+hash,relay:RELAY_URL,storage:{'yr-mp-name-1':name,'yr-graphics-2':JSON.stringify({mode:'low'})}});
  await page.waitForFunction(()=>game.multiplayer.mp.host);
  return page;
}
const click = (p,id)=>p.evaluate(id=>document.querySelector(id).click(),id);
const menu = p=>p.evaluate(()=>{ if(document.querySelector('#mp-panel').hidden) game.multiplayer.menu.open(); });
const close = p=>p.evaluate(()=>{ if(!document.querySelector('#mp-panel').hidden) document.querySelector('#mp-close').click(); });
const admitted = p=>p.waitForFunction(()=>game.multiplayer.mp.inGame);
const disconnect = async p=>{
  await p.evaluate(()=>{ const mp=game.multiplayer.mp; window.beforePass=mp._pass; mp._socket.close(); });
  await p.waitForFunction(()=>game.multiplayer.mp.inGame && game.multiplayer.mp._pass!==window.beforePass);
};
try {
  const host=await open('Rowan');
  await host.evaluate(async()=>{const m=game.multiplayer.mp; await m.host(); m.send({t:'join-policy',anyone:true});});
  await menu(host);
  const hash=await host.evaluate(async()=>{
    let copied;
    Object.defineProperty(navigator,'clipboard',{value:{writeText:value=>{copied=value;}}});
    document.getElementById('mp-copy').click();
    return new URL(copied).hash;
  });
  assert.match(hash,/^#join=\w{5}\.\d+$/);
  for (const name of ['Alex','Piper']) {
    const n=pages.length+1;
    const guest=await open(name,hash);
    await host.waitForSelector('#mp-requests [data-action=accept]');
    assert.equal(await guest.evaluate(()=>location.hash),'');
    await shot(host,'approval'+n);
    await click(host,'[data-action=accept]'); await admitted(guest);
    await close(guest); await close(host);
    await guest.bringToFront();
    if (n===2) await guest.keyboard.press('Semicolon');
    else await guest.evaluate(()=>document.body.dispatchEvent(Object.assign(new KeyboardEvent('keydown',{bubbles:true}),{action:'quickChat'})));
    await guest.waitForSelector('#mp-quick',{visible:true});
    await shot(guest,'quick'+n);
    await guest.keyboard.press('Enter');
    await host.waitForSelector('.mp-bubble');
    await guest.waitForSelector('.mp-bubble');
    await shot(guest,'emote'+n);
    await menu(guest); await click(guest,'[data-watch]');
    await guest.waitForFunction(()=>!!game.multiplayer.mp.watching);
    await wait(500); await shot(guest,'watch'+n);
    if(n===3) {
      const before=await guest.evaluate(()=>game.multiplayer.mp.watching);
      await click(guest,'#mp-watch button');
      assert.notEqual(await guest.evaluate(()=>game.multiplayer.mp.watching),before);
    }
    await click(guest,'#mp-watch button:last-child');
    await disconnect(guest);
    await host.waitForFunction(n=>game.multiplayer.mp.players.size===n,{},n);
    if(n===3) await guest.evaluate(()=>game.vehicles.switchTo('bike'));
    await host.bringToFront();
    for (const mode of ['tag','cops','convoy','hill']) {
      await menu(host);
      await host.select('#mp-mode',mode);
      await wait(600); await click(host,'#mp-round-controls button');
      await guest.waitForSelector('#mp-round',{visible:true,timeout:30000});
      await guest.waitForFunction(n=>document.querySelectorAll('#mp-round li').length===n,{},n);
      await wait(1150); await shot(host,mode+n);
      await menu(host); await wait(160);
      await click(host,'#mp-round-controls button:nth-of-type(2)');
      await guest.waitForFunction(()=>document.querySelector('#mp-round strong').textContent.includes('Results'),{timeout:30000,polling:150});
      await shot(guest,'results-'+mode+n);
      if (mode==='hill') {
        await host.waitForSelector('#mp-round button:first-of-type',{visible:true});
        await wait(300);
        await click(host,'#mp-round button:first-of-type');
        await guest.waitForFunction(()=>!document.querySelector('#mp-round strong').textContent.includes('Results'));
        await menu(host); await click(host,'#mp-round-controls button:nth-of-type(2)');
        await guest.waitForFunction(()=>document.querySelector('#mp-round strong').textContent.includes('Results'));
      }
      for (const page of pages) await click(page,'#mp-round button:last-child');
    }
    console.log('PASS',n,'players, approval, quick chat, watch, resume, four games');
  }
  const [,racer,observer]=pages;
  await menu(observer); await click(observer,'[data-watch]');
  await host.waitForFunction(()=>[...game.multiplayer.mp.players.values()].some(p=>p.watching));
  await host.evaluate(()=>game.challenges.openMenu(0));
  await click(host,'#ch-menu .rm-invite');
  assert.equal(await host.$$eval('#mp-invite-out input',items=>items.length),1);
  await click(host,'#mp-invite-out [data-a=invite]');
  await racer.waitForSelector('#mp-invite-in [data-a=yes]',{visible:true});
  await click(racer,'#mp-invite-in [data-a=yes]');
  for (const p of [host,racer]) await p.waitForFunction(()=>game.challenges.state==='running',{timeout:45000});
  await racer.evaluate(async()=>{
    const {car,challenges}=game, gate=challenges.runInfo().gates[1];
    for (const d of [-4,3]) {
      car.pos.set(gate.x+Math.sin(gate.yaw)*d,gate.y ?? car.pos.y,gate.z+Math.cos(gate.yaw)*d);
      car.vel.set(0,0,0);
      for(let i=0;i<2;i++) await new Promise(requestAnimationFrame);
    }
  });
  await racer.waitForFunction(()=>game.challenges.next>1);
  const checkpoint=await racer.evaluate(()=>{
    const m=game.multiplayer.mp, connect=m._connect.bind(m);
    m._connect=()=>{m._connect=connect; setTimeout(connect,4600);};
    m._socket.close(); return game.challenges.next;
  });
  await host.waitForFunction(()=>game.multiplayer.mp.players.size===2);
  await shot(observer,'watch-race');
  await host.waitForFunction(()=>game.multiplayer.mp.players.size===3);
  await admitted(racer);
  assert.equal(await racer.evaluate(()=>game.challenges.state),'running');
  assert.equal(await racer.evaluate(()=>game.challenges.next),checkpoint);
  assert.equal(await observer.evaluate(()=>game.challenges.state),'idle');
  assert.equal(await racer.evaluate(()=>document.getElementById('mp-round').hidden),true);
  await wait(3200);
  await shot(racer,'resumed-race');
  await click(observer,'#mp-watch button:last-child');
  for (const p of [host,racer]) await p.evaluate(()=>game.challenges.quit());
  await wait(600);
  console.log('PASS spectator excluded from race and checkpoint kept after 5 s outage');
  await menu(host); await click(host,'#mp-round-controls button');
  await pages[1].waitForSelector('#mp-round',{visible:true});
  await host.evaluate(()=>game.multiplayer.mp.leave());
  for (const p of pages.slice(1)) await p.waitForFunction(()=>!game.multiplayer.mp.inGame && document.querySelector('#mp-round').hidden);
  await wait(300);
  await racer.evaluate(hash=>game.multiplayer.menu.invite(hash),hash);
  await racer.waitForFunction(()=>document.getElementById('mp-status').textContent.includes('expired'));
  await shot(racer,'expired-link');
  console.log('PASS rematch, host exit, expired link');
  assert.deepEqual(errors,[]);
} catch (error) {
  for (const [i,p] of pages.entries()) await shot(p,'failure'+i).catch(()=>{});
  throw error;
} finally { await browser.close(); }
