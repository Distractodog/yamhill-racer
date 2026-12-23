// Street imagery, independent of world streaming: only visible map tiles load. Each picture is painted in a worker
// (minimapdetailworker.js) from the tile's own files, so nothing is stored or downloaded for the map alone.
// Keep decoded images bounded (at most twelve 2000px tiles) and two requests in flight.
// loadImage(key 'tx_tz') → { image, water: { x, y, image } | null } (1 px per metre; tests pass their own).
export function createMapDetail(meta, base, loadImage = workerLoader(meta, base)) {
  const spec = meta.detail;
  if (!spec || !loadImage) return { draw() {}, drawWater() {}, revision: 0 };     // the overview stays
  const available = new Set(spec.tiles.map(([x,z])=>`${x}_${z}`));
  const cache = new Map(), retry = new Map();
  let visible = new Set(), pending = 0, queue = [], stamp = 0, revision = 0;
  const LIMIT = 12, T = spec.tile;
  function prune() {
    const unused = [...cache].filter(([key,entry])=>!visible.has(key) && entry.image).sort((a,b)=>a[1].used-b[1].used);
    while(cache.size>LIMIT && unused.length) {
      const [key,entry]=unused.shift(); entry.image?.close?.(); entry.water?.image.close?.(); cache.delete(key);
    }
  }
  function pump() {
    while(pending<2 && queue.length) {
      const key=queue.shift();
      if(!visible.has(key) || cache.has(key) || (retry.get(key)||0)>Date.now()) continue;
      const entry={image:null,water:null,used:++stamp}; cache.set(key,entry); pending++;
      loadImage(key).then(({image,water})=>{ entry.image=image; entry.water=water; revision++; retry.delete(key); })
        .catch(()=>{ if(cache.get(key)===entry) cache.delete(key); retry.set(key,Date.now()+30000); })
        .finally(()=>{ pending--; prune(); pump(); });
    }
    prune();
  }
  // ox/oy are the overview image origin, s is canvas pixels per overview pixel.
  // load = false (the full map while it moves): draw only images already shown, request nothing, keep the wanted set.
  // minScale: canvas px per metre below which the overview is enough.
  function draw(ctx, ox, oy, s, { load = true, minScale = 0.25 } = {}) {
    const scale=s/meta.mpp, w=ctx.canvas.width, h=ctx.canvas.height;
    const x0=meta.extent[0]-ox/scale, z0=meta.extent[1]-oy/scale;
    const x1=x0+w/scale, z1=z0+h/scale;
    const coords=[];
    // At wide zoom use the overview; never download the entire map while fitting it.
    if(scale>=minScale) {
      const minX=Math.floor((x0+T/2)/T),maxX=Math.floor((x1+T/2-1e-6)/T);
      const minZ=Math.floor((z0+T/2)/T),maxZ=Math.floor((z1+T/2-1e-6)/T);
      if((maxX-minX+1)*(maxZ-minZ+1)<=LIMIT)
        for(let z=minZ;z<=maxZ;z++) for(let x=minX;x<=maxX;x++) if(available.has(`${x}_${z}`)) coords.push([x,z]);
    }
    if(load) { visible = new Set(coords.map(([x,z])=>`${x}_${z}`)); queue=[]; }
    // The first draw of a newly loaded 2000px image is the costly one (scaled-down copies get built): at most one new
    // image per frame, so after a reset / respawn / H several don't land in the same frame. A skipped one shows on the
    // next frame (revision changes so a cached full map is redrawn too).
    let fresh=load?0:1;
    for(const [x,z] of coords) {
      const key=`${x}_${z}`,entry=cache.get(key);
      if(!entry) {if(load)queue.push(key);continue;}
      if(load) entry.used=++stamp;
      if(entry.image) {
        if(!entry.shown && fresh++) {if(load)revision++;continue;}
        entry.shown=true;
        const dx=ox+(x*T-T/2-meta.extent[0])*scale,dy=oy+(z*T-T/2-meta.extent[1])*scale;
        // Rounded adjoining boundaries prevent hairline seams between tile images.
        const left=Math.round(dx),top=Math.round(dy);
        ctx.drawImage(entry.image,left,top,Math.round(dx+T*scale)-left,Math.round(dy+T*scale)-top);
      }
    }
    if(load) pump();
  }
  // the blue shapes alone, of the tiles the last draw() wanted (the calm close-up map covers the pictures: mapdetail.js)
  function drawWater(ctx, ox, oy, s) {
    const scale=s/meta.mpp;
    for(const key of visible) {
      const water=cache.get(key)?.water; if(!water) continue;
      const [x,z]=key.split('_').map(Number);
      ctx.drawImage(water.image,ox+(x*T-T/2+water.x-meta.extent[0])*scale,oy+(z*T-T/2+water.y-meta.extent[1])*scale,
        water.image.width*scale,water.image.height*scale);
    }
  }
  return { draw, drawWater, get revision() { return revision; } };
}

// one worker per map; null where workers cannot run
function workerLoader(meta, base) {
  if (typeof Worker !== 'function' || typeof OffscreenCanvas !== 'function') return null;
  let worker, next = 0; const jobs = new Map();
  try { worker = new Worker(new URL('./minimapdetailworker.js', import.meta.url), { type: 'module' }); } catch { return null; }
  const fail = () => { for (const job of jobs.values()) job.reject(Error('Map picture worker')); jobs.clear(); };
  worker.onmessage = ({ data }) => { const job = jobs.get(data.id); jobs.delete(data.id); data.error ? job?.reject(Error(data.error)) : job?.resolve(data); };
  worker.onerror = fail;
  const from = new URL(base, document.baseURI).href;       // a worker resolves relative URLs from its own file
  return key => new Promise((resolve, reject) => {
    const id = ++next; jobs.set(id, { resolve, reject });
    worker.postMessage({ id, base: from, key, tile: meta.detail.tile, track: meta.detail.track });
  });
}
