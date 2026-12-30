import { releaseFocus } from './gamefocus.js';
import { VEHICLE_TYPES, typeInfo } from './vehicletypes.js';
import { LIVERIES, sanitizeCosmetics } from './cosmetics.js';
import { CLOSE } from './vehiclepicker.js';

let activeKeyboard = null;
// Registered during module evaluation, before settings/vehicle/race capture handlers.
if (typeof addEventListener === 'function') addEventListener('keydown', e => activeKeyboard?.(e), true);
const PRESET_KEY = 'yr-garage-presets-1';
const NAMES = { car: 'Car', bike: 'Bike', jet: 'Aircraft' };
const RIDERS = ['bike'], NO_WHEELS = ['jet'];   // which kinds show rider / wheel colours
// opened from the V picker (its Garage button), or with show(kind)
export function createGarage({ cosmetics, vehicles, gliderColors = null, onOpen = () => {}, onClose = () => {}, canOpen = () => true, rewards = null, stage = null }) {
  const dialog = document.createElement('section'); dialog.id = 'cosmetic-garage'; dialog.hidden = true; dialog.setAttribute('role','dialog'); dialog.setAttribute('aria-modal','true'); dialog.setAttribute('aria-labelledby','garage-title');
  const paint = list => list.map(([key, label]) => `<label data-role="${key}"><input type="color" name="${key}" aria-label="${label} color"><span>${label}</span></label>`).join('');
  dialog.innerHTML = `<div class="room-turn" aria-hidden="true"></div>
    <header class="room-head"><h2 id="garage-title">Paint</h2><nav class="garage-tabs room-tabs" aria-label="Customize vehicle">${Object.entries(NAMES).map(([k, n]) => `<button type="button" data-kind="${k}" aria-pressed="false">${n}</button>`).join('')}</nav>
      <button type="button" class="garage-close room-close" aria-label="Close garage">${CLOSE}</button></header>
    <div class="garage-shown"><h3 class="garage-name"></h3><p class="garage-type-help"></p><div class="garage-wear"><span class="garage-condition"></span><button type="button" class="garage-wash">Wash and repair</button></div></div>
    <form class="garage-controls"><div class="garage-scroll">
      <label class="garage-type set-row"><span>Type</span><select name="vehicleType" aria-label="Vehicle type"></select></label>
      <h3>Colors</h3><div class="garage-colors">${paint([['body', 'Body'], ['trim', 'Trim'], ['wheels', 'Wheels'], ['helmet', 'Helmet'], ['jacket', 'Jacket'], ['gloves', 'Gloves']])}</div>
      <div class="garage-pair"><label><span>Wheel style</span><select name="wheelStyle"><option value="factory">Factory</option><option value="sport">Sport</option><option value="rally">Rally</option></select></label><label><span>Race number</span><input name="number" inputmode="numeric" maxlength="2" pattern="[0-9]{1,2}" aria-label="Race number"></label></div>
      <h3>Livery</h3><div class="garage-liveries"></div>
      <div class="garage-glider" hidden><h3>Glider</h3><div class="garage-colors">${[['wing', 'Wing'], ['stripe', 'Stripe'], ['accent', 'Panels']].map(([key, label]) => `<label><input type="color" data-glider-color="${key}" aria-label="Glider ${label.toLowerCase()}"><span>${label}</span></label>`).join('')}</div><div class="garage-actions"><button type="button" class="glider-solid">One color</button><button type="button" class="glider-reset">Factory glider</button></div></div>
      <h3>Saved looks</h3><div class="garage-presets">${[0, 1, 2].map(i => `<div><b>${i + 1}</b><button type="button" data-load="${i}" aria-label="Load look ${i + 1}">Load</button><button type="button" data-save="${i}" aria-label="Save look ${i + 1}">Save</button></div>`).join('')}</div>
      <div class="garage-actions"><button type="button" class="garage-reset">Factory colors</button></div></div>
      <footer><p class="garage-status" role="status" aria-live="polite"></p><button type="button" class="garage-done go">Done</button></footer></form>`;
  document.body.append(dialog);
  const status = dialog.querySelector('.garage-status');
  let open = false, kind = vehicles.current.kind, goBack = null, presets = {};
  stage?.handle(dialog.querySelector('.room-turn'));
  try { const saved = JSON.parse(localStorage.getItem(PRESET_KEY) || '{}'); if (saved && typeof saved === 'object' && !Array.isArray(saved)) presets = Object.fromEntries(Object.keys(NAMES).filter(k => Array.isArray(saved[k])).map(k => [k, saved[k]])); } catch {}
  const message = text => { status.textContent = text; };
  function refreshGlider() {
    const palette = gliderColors?.get(kind);
    dialog.querySelector('.garage-glider').hidden = !palette;
    if (palette) dialog.querySelectorAll('[data-glider-color]').forEach(field => { field.value = palette[field.dataset.gliderColor]; });
  }
  function gliderMessage(saved) {
    refreshGlider();
    message(saved ? 'Saved.' : 'Browser storage is unavailable; changes last until you reload.');
  }
  function refresh() {
    refreshGlider();
    const typeSelect = dialog.querySelector('[name="vehicleType"]'), types = VEHICLE_TYPES[kind];
    typeSelect.closest('label').hidden = !types;
    typeSelect.replaceChildren(...(types || []).map(t => Object.assign(document.createElement('option'), { value: t.id, textContent: t.name })));
    typeSelect.value = vehicles.getType?.(kind) || types?.[0].id || '';
    dialog.querySelector('.garage-type-help').textContent = typeInfo(kind, typeSelect.value)?.description || '';
    dialog.querySelector('.garage-name').textContent = typeInfo(kind, typeSelect.value)?.name || '';
    const focusedLivery = dialog.contains(document.activeElement) ? document.activeElement?.dataset?.livery : null;
    const config=cosmetics.get(kind);
    dialog.querySelectorAll('[data-kind]').forEach(b=>b.setAttribute('aria-pressed',String(b.dataset.kind===kind)));
    for(const [name,value] of Object.entries(config)){const field=dialog.querySelector(`[name="${name}"]`);if(field)field.value=value;}
    for(const role of ['jacket','gloves'])dialog.querySelector(`[data-role="${role}"]`).hidden=!RIDERS.includes(kind);
    dialog.querySelector('[data-role="helmet"]').hidden=kind!=='bike';
    dialog.querySelector('[name="wheelStyle"]').closest('label').hidden=NO_WHEELS.includes(kind);
    dialog.querySelector('[data-role="wheels"]').hidden=NO_WHEELS.includes(kind);
    const list=dialog.querySelector('.garage-liveries');list.replaceChildren();
    for(const livery of LIVERIES){
      const b=document.createElement('button');b.type='button';b.dataset.livery=livery.id;
      const locked=livery.unlock&&!cosmetics.isUnlocked(livery.unlock);b.disabled=locked;b.setAttribute('aria-pressed',String(config.livery===livery.id));
      const title=document.createElement('strong');title.textContent=livery.name;b.classList.toggle('locked',!!locked);
      const detail=document.createElement('span');detail.textContent=locked?livery.description:'';b.append(title,detail);list.append(b);
      b.addEventListener('click',()=>{const saved=cosmetics.set(kind,{livery:livery.id});message(saved?'Saved.':'Browser storage is unavailable; changes last until you reload.');});
    }
    dialog.querySelectorAll('[data-load]').forEach(b=>b.disabled=!presets[kind]?.[+b.dataset.load]);
    const wear=cosmetics.getWear(kind);dialog.querySelector('.garage-condition').textContent=wear.dirt>.1?'Dusty':wear.scuff>.1?'Scuffed':wear.wet>.1?'Wet finish':'Clean';
    if (focusedLivery) list.querySelector(`[data-livery="${focusedLivery}"]`)?.focus();
  }
  // back(): where Esc goes, one level up; ✕ and Done go to the game
  function show(which = vehicles.current.kind, back = null) {
    if(open||!canOpen())return;
    onOpen();goBack=back;open=true;kind=which;dialog.hidden=false;document.body.classList.add('room-open');message('');
    refresh();dialog.querySelector('.garage-close').focus();
  }
  function close() { if(!open)return;open=false;dialog.hidden=true;document.body.classList.remove('room-open');releaseFocus();onClose(); }
  dialog.querySelector('.garage-close').addEventListener('click',close);dialog.querySelector('.garage-done').addEventListener('click',close);
  dialog.querySelector('form').addEventListener('submit',e=>e.preventDefault());
  dialog.querySelectorAll('[data-kind]').forEach(b=>b.addEventListener('click',()=>{kind=b.dataset.kind;refresh();}));
  dialog.querySelectorAll('input[name],select[name]').forEach(field=>field.addEventListener('input',()=>{if(field.name==='vehicleType'){const saved=vehicles.setType(kind,field.value,{activate:true});refresh();message(saved?'Type saved to this browser.':'Browser storage is unavailable; changes last until you reload.');return;}if(field.name==='number'&&!/^\d{1,2}$/.test(field.value))return;const saved=cosmetics.set(kind,{[field.name]:field.value});message(saved?'Saved.':'Browser storage is unavailable; changes last until you reload.');}));
  dialog.querySelectorAll('[data-glider-color]').forEach(field => field.addEventListener('input', () => {
    gliderMessage(gliderColors.set(kind, { [field.dataset.gliderColor]: field.value }));
  }));
  dialog.querySelector('.glider-solid').addEventListener('click', () => gliderMessage(gliderColors.solid(kind)));
  dialog.querySelector('.glider-reset').addEventListener('click', () => gliderMessage(gliderColors.reset(kind)));
  dialog.querySelector('.garage-wash').addEventListener('click',()=>{cosmetics.wash(kind);message('Washed, repaired and polished.');});
  dialog.querySelector('.garage-reset').addEventListener('click',()=>{cosmetics.reset(kind);message('Factory colors restored. Saved looks are still available.');});
  dialog.querySelectorAll('[data-save]').forEach(b=>b.addEventListener('click',()=>{const slot=+b.dataset.save;if(!Array.isArray(presets[kind]))presets[kind]=[];presets[kind][slot]=cosmetics.get(kind);try{localStorage.setItem(PRESET_KEY,JSON.stringify(presets));message(`Look ${slot+1} saved for your ${NAMES[kind].toLowerCase()}.`);}catch{message('Browser storage is unavailable; this look lasts until you reload.');}refresh();}));
  dialog.querySelectorAll('[data-load]').forEach(b=>b.addEventListener('click',()=>{const p=presets[kind]?.[+b.dataset.load];if(p){cosmetics.set(kind,sanitizeCosmetics(p,kind,cosmetics.isUnlocked));message(`Look ${+b.dataset.load+1} loaded.`);}}));
  const keyboard=e=>{
    if(!open)return;e.gameUI=true;
    if(e.code==='Escape'){e.preventDefault();e.stopImmediatePropagation();close();goBack?.();return;}
    if(e.code==='Tab'){
      const items=[...dialog.querySelectorAll('button,input,select')].filter(el=>!el.disabled&&el.getClientRects().length);const first=items[0],last=items.at(-1);
      if(!items.length){e.preventDefault();return;}
      if(e.shiftKey&&(document.activeElement===first||!dialog.contains(document.activeElement))){e.preventDefault();last.focus();}else if(!e.shiftKey&&(document.activeElement===last||!dialog.contains(document.activeElement))){e.preventDefault();first.focus();}
    }
    // Keep gameplay listeners from handling keys while preserving native form controls.
    e.stopImmediatePropagation();
  };
  activeKeyboard = keyboard;
  cosmetics.subscribe(()=>{if(open)refresh();});rewards?.subscribe?.(()=>{cosmetics.refreshUnlocks();});
  return { show,close,get open(){return open;},get kind(){return kind;},get selectedKind(){return kind;} };
}
