export const spots = [
  ['Paris, France',48.8584,2.2945],
  ['London, UK',51.5079,-.1281],
  ['Rome, Italy',41.8902,12.4922],
  ['Zürich Airport, Switzerland',47.458,8.55],
  ['Cortina d’Ampezzo, Italy',46.5369,12.1357],
  ['Bavaria, Germany',48.133,11.98],
  ['Monaco',43.7384,7.4246],
  ['Reykjavík, Iceland',64.1418,-21.9267],
  ['Cape Town, South Africa',-33.925,18.424],
  ['Cairo, Egypt',30.0444,31.2357],
  ['Dubai, UAE',25.1972,55.2744],
  ['Tokyo, Japan',35.6595,139.7005],
  ['Kyoto, Japan',35.0116,135.7681],
  ['Sydney, Australia',-33.8688,151.2093],
  ['Queenstown, New Zealand',-45.0312,168.6626],
  ['Vancouver, Canada',49.2827,-123.1207],
  ['San Francisco, USA',37.8021,-122.4187],
  ['New York, USA',40.758,-73.9855],
  ['Rio de Janeiro, Brazil',-22.9711,-43.1822],
  ['Buenos Aires, Argentina',-34.6037,-58.3816],
].map(([name,lat,lon])=>({name,lat,lon}));
export const surprise = () => spots[Math.floor(Math.random()*spots.length)];

const KEY = 'yr-earth-favourites-1';
export function favourites(storage) {
  let saved = [];
  try {
    const list = JSON.parse(storage.getItem(KEY));
    if (Array.isArray(list)) saved = list.filter(p=>typeof p?.name==='string' && Number.isFinite(p.lat) && Number.isFinite(p.lon));
  } catch {}
  function write(next) {
    storage.setItem(KEY, JSON.stringify(next)); saved=next;
  }
  return {
    get list() { return saved; },
    save({lat,lon,name}) {
      const rest = saved.filter(p=>p.lat!==lat || p.lon!==lon);
      if (rest.length>=100) throw Error('Remove a favourite first.');
      write([{lat,lon,name:name.slice(0,100)},...rest]);
    },
    rename(p,name) { if(name?.trim()) write(saved.map(q=>q===p ? {...q,name:name.trim().slice(0,100)} : q)); },
    remove(p) { write(saved.filter(q=>q!==p)); },
  };
}

export function spotControls(root,bar,list,current,choose,note) {
  let store;
  try { store=favourites(globalThis.localStorage); } catch {}
  function button(parent,label,action) {
    const b=document.createElement('button'); b.type='button'; b.textContent=label;
    b.style.cssText='padding:7px 10px;border:1px solid #ffffff40;border-radius:7px;background:#244c40;color:white;cursor:pointer;font:600 13px system-ui';
    b.addEventListener('click',()=>{
      try { action(); } catch { note('Could not save. Check browser storage or remove a favourite.'); }
    });
    parent.append(b);
    return b;
  }
  function show() {
    list.innerHTML=''; list.hidden=false;
    for(const p of [...(store?.list || []),...spots]) {
      const row=document.createElement('div'); row.style.cssText='display:flex;gap:4px;margin:2px';
      button(row,p.name,()=>{list.hidden=true;choose(p,false);}).style.flex='1';
      if (!spots.includes(p)) {
        button(row,'Rename',()=>{store.rename(p,prompt('Name this favourite',p.name));show();});
        button(row,'Remove',()=>{store.remove(p);show();});
      }
      list.append(row);
    }
  }
  list.style.maxHeight='55vh'; list.style.overflowY='auto';
  const actions=document.createElement('div'); actions.className='pp-actions';
  actions.style.cssText='position:absolute;right:8px;top:8px;display:flex;gap:6px';
  root.append(actions);
  button(actions,'Places and favourites',()=>list.hidden ? show() : list.hidden=true);
  button(actions,'Surprise me',()=>{list.hidden=true;choose(surprise(),true);});
  const save=button(bar,'Save favourite',()=>{store.save(current());save.textContent='Saved';});
  return ()=>{save.textContent='Save favourite';};
}
