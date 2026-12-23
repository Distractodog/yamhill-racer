import assert from 'node:assert/strict';
import puppeteer from 'puppeteer-core';
import { mkdirSync } from 'node:fs';
import { startGame, RELAY_URL, GAME_URL } from './lib/startgame.mjs';
import { createRaceBot } from './lib/racebot.mjs';

const out = process.argv[2];
mkdirSync(out,{recursive:true});
for (const url of [RELAY_URL,GAME_URL]) assert.equal(new URL(url).hostname,'127.0.0.1');
const browser = await puppeteer.launch({executablePath:process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless:true,args:['--enable-gpu','--ignore-gpu-blocklist','--use-angle=metal']});
try {
  for (const choice of ['yes','no']) {
    const ctx = await browser.createBrowserContext(), page = await ctx.newPage();
    const requests = [], errors = [];
    page.on('pageerror',e => errors.push(String(e)));
    page.on('request',r => { if (r.url().startsWith(RELAY_URL.replace('ws:','http:'))) requests.push([r.method(),r.url()]); });
    const shot = name => page.screenshot({path:out+'/'+choice+'-'+name+'.png'});
    await page.setViewport({width:1280,height:820});
    await startGame(page,{relay:RELAY_URL, storage:{'yr-graphics-2':'{"mode":"low"}'}});
    await page.evaluate(async source => {
      const {raceTrack} = await import('./src/racecourse.js');
      const ch = game.challenges, index = ch.list.findIndex(c => c.id === 'mcminnville-downtown');
      game.vehicles.choose('car','race'); await ch.start(index);
      const c = ch.list[index], v = game.vehicles.current, step = v.step;
      const bot = (0,eval)('('+source+')')(c,raceTrack(c.track,c.gates.at(-1)),ch.track);
      v.step = function(dt,input) {
        if (ch.state === 'running') bot.drive(this,input,dt);
        if (ch.state === 'finished') v.step = step;
        step.call(this,dt,input);
      };
    },createRaceBot.toString());
    await page.waitForFunction(()=>game.challenges.state==='finished',{timeout:180000});
    console.log(choice,await page.evaluate(()=>game.challenges.result));
    await page.waitForSelector('#ch-done .publish',{timeout:5000});
    await new Promise(r=>setTimeout(r,400));
    await shot('finish');
    if (choice === 'yes') {
      await page.type('#ch-done .score-tools input','Speed Test');
      await page.click('#ch-done .publish');
      await page.waitForFunction(()=>document.querySelector('#ch-done .score-tools span').textContent !== 'Saving…');
      console.log(await page.$eval('#ch-done .score-tools',e=>e.innerText));
      await page.click('#ch-done .score-tools button');
      await page.waitForSelector('#scores article button',{timeout:10000});
      await shot('list');
      await page.evaluate(()=>localStorage.removeItem('yr-ghost-1'));
      await page.click('#scores article button');
      await page.waitForFunction(()=>game.challenges.state==='running' && game.scene.getObjectByName('race-ghost')?.visible);
      await new Promise(r=>setTimeout(r,1300));
      await shot('ghost');
      assert.deepEqual(requests.map(r=>r[0]),['POST','GET','GET']);
    } else {
      await page.click('#ch-done .publish + button');
      await shot('private');
      assert.deepEqual(requests,[]);
      assert.equal(await page.evaluate(()=>localStorage.getItem('yr-publish-1')),'');
    }
    console.log(choice,requests,errors); assert.deepEqual(errors,[]);
    await ctx.close();
  }
} finally { await browser.close(); }
