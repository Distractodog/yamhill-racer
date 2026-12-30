import puppeteer from 'puppeteer-core';
import assert from 'node:assert/strict';
import { startGame, watchErrors } from './lib/startgame.mjs';
import { mkdir } from 'node:fs/promises';
const out = process.argv[2];
await mkdir(out,{recursive:true});
const browser = await puppeteer.launch({executablePath:process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',headless:true,
  args:['--disable-background-timer-throttling','--disable-renderer-backgrounding','--host-resolver-rules=MAP *.workers.dev ~NOTFOUND']});
try {
  const page = await browser.newPage(), errors=[];
  await page.setViewport({width:1280,height:800});
  watchErrors(page,'course',errors);
  await startGame(page, { storage: { 'yr-wider-earth-1': '1' } });
  await page.evaluate(()=>game.earth.go(48.8584,2.2945,'Paris'));
  await page.waitForFunction(()=>game.earth.mode==='earth',{timeout:90000});
  const destination = await page.evaluate(async()=>{
    const {makeCourse}=await import('./src/earth/courses.js');
    const w=game.earth.world,race=makeCourse(w,game.car.pos,500,false,'car');
    const {x,z}=race.gates[1], [lat,lon]=w.frame.toLatLon(x,z);
    game.minimap.toggle(true);
    return {lat,lon,display_name:'Paris street'};
  });
  await page.setRequestInterception(true);
  page.on('request',req=>req.url().startsWith('https://nominatim.openstreetmap.org/') ?
    req.respond({status:200,contentType:'application/json',headers:{'Access-Control-Allow-Origin':'*'},body:JSON.stringify([destination])}) : req.continue());
  await page.waitForSelector('.pp-search',{visible:true});
  await page.type('.pp-search','Paris street'); await page.keyboard.press('Enter');
  await page.waitForSelector('.pp-result',{visible:true}); await page.click('.pp-result');
  await page.click('.pp-go button:last-child');
  await page.screenshot({path:out+'/places.png'});
  await page.click('.pp-go button:nth-of-type(2)');
  await page.waitForFunction(()=>game.directions.active && !game.minimap.open,{timeout:10000});
  await page.waitForFunction(()=> {
    const badge=document.querySelector('#minimap .mm-route');
    return !badge.hidden && getComputedStyle(badge).zIndex==='1' && game.minimap.earthCornerMap.view.metresAcross<2000;
  });
  await page.screenshot({path:out+'/directions.png'});
  await page.keyboard.press('j');
  await page.waitForSelector('dialog[open]');
  await page.screenshot({path:out+'/picker.png'});
  await page.click('dialog[open] button');
  await page.waitForFunction(()=>game.challenges.state==='running',{timeout:30000});
  await page.screenshot({path:out+'/race.png'});
  console.log(await page.evaluate(()=>game.challenges.runInfo().id));
  await page.evaluate(()=>{game.car.pos.x+=80;});
  await page.waitForFunction(()=>game.challenges.result?.dnf,{timeout:5000});
  await page.screenshot({path:out+'/dnf.png'});
  assert.deepEqual(errors,[]);
} finally { await browser.close(); }
