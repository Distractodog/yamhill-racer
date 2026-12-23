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
  await startGame(page,{url:GAME_URL+hash,relay:RELAY_URL,storage:{'yr-mp-name-1':name}});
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
    await guest.keyboard.press('Semicolon');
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
    await host.bringToFront();
    for (const mode of ['tag','cops','convoy','hill']) {
      await menu(host);
      await host.select('#mp-mode',mode);
      await wait(600); await click(host,'#mp-round-controls button');
      await guest.waitForSelector('#mp-round',{visible:true,timeout:8000});
      await guest.waitForFunction(n=>document.querySelectorAll('#mp-round li').length===n,{},n);
      await wait(1150); await shot(host,mode+n);
      await menu(host); await wait(160);
      await click(host,'#mp-round-controls button:nth-of-type(2)');
      await guest.waitForFunction(()=>document.querySelector('#mp-round strong').textContent.includes('Results'),{timeout:5000});
      await shot(guest,'results-'+mode+n);
      for (const page of pages) await click(page,'#mp-round button:last-child');
    }
    console.log('PASS',n,'players, approval, quick chat, watch, resume, four games');
  }
  await menu(host); await click(host,'#mp-round-controls button');
  await pages[1].waitForSelector('#mp-round',{visible:true});
  await host.evaluate(()=>game.multiplayer.mp.leave());
  for (const p of pages.slice(1)) await p.waitForFunction(()=>!game.multiplayer.mp.inGame && document.querySelector('#mp-round').hidden);
  assert.deepEqual(errors,[]);
} catch (error) {
  for (const [i,p] of pages.entries()) await shot(p,'failure'+i).catch(()=>{});
  throw error;
} finally { await browser.close(); }
