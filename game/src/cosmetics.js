import { refreshCarDamageAttachments, applyCarDamageSites } from './cardamage.js';
import { splitPanelGeometry } from './models/panelskin.js';
import { newSoil, clearSoil, stepSoil, soilModel, showSoil } from './models/dirt.js';
import * as THREE from 'three';
import { buildCarModel } from './carmodel.js';
import { buildBikeModel } from './bike.js';
import { buildJetModel } from './jet.js';
import { buildVehicleTypeModel, VEHICLE_TYPES, typeInfo } from './vehicletypes.js';
import { lightCopy, wantModel, onModel } from './models/vehiclelook.js';

export const COSMETIC_KEY = 'yr-cosmetics-1';
export const LIVERIES = [
  { id: 'classic', name: 'Classic', description: 'Clean factory finish' },
  { id: 'stripes', name: 'Twin stripes', description: 'A pair of racing stripes' },
  { id: 'number', name: 'Race number', description: 'Your own competition number' },
  { id: 'campus', name: 'Delphian green', unlock: 'campus', description: 'Finish the Long Walk race' },
  { id: 'trail', name: 'Trail explorer', unlock: 'trail', description: 'Complete the dirt-bike series' },
  { id: 'jet', name: 'Sky captain', unlock: 'jet', description: 'Complete the jet series' },
];
export const DEFAULT_COSMETICS = {
  car: { body: '#e8402f', trim: '#ffffff', wheels: '#d9dce2', helmet: '#ffd23a', jacket: '#ffffff', gloves: '#20242a', livery: 'classic', number: '07', wheelStyle: 'factory' },
  bike: { body: '#ff7a1a', trim: '#f2f2ee', wheels: '#8a9099', helmet: '#ff7a1a', jacket: '#f2f2ee', gloves: '#1d1f24', livery: 'classic', number: '07', wheelStyle: 'factory' },
  jet: { body: '#eef0f2', trim: '#ff6a1a', wheels: '#8a9099', helmet: '#ffd23a', jacket: '#ffffff', gloves: '#20242a', livery: 'classic', number: '07', wheelStyle: 'factory' },
};
const COLOR_FIELDS = ['body', 'trim', 'wheels', 'helmet', 'jacket', 'gloves'];
export function sanitizeCosmetics(value, kind = 'car', isUnlocked = () => false) {
  const base = { ...(Object.hasOwn(DEFAULT_COSMETICS, kind) ? DEFAULT_COSMETICS[kind] : DEFAULT_COSMETICS.car) };
  if (!value || typeof value !== 'object') return base;
  for (const key of COLOR_FIELDS) if (typeof value[key] === 'string' && /^#[0-9a-f]{6}$/i.test(value[key])) base[key] = value[key];
  const livery = LIVERIES.find(l => l.id === value.livery);
  if (livery && (!livery.unlock || isUnlocked(livery.unlock))) base.livery = livery.id;
  if (typeof value.number === 'string' && /^\d{1,2}$/.test(value.number)) base.number = value.number;
  if (['factory', 'sport', 'rally'].includes(value.wheelStyle)) base.wheelStyle = value.wheelStyle;
  return base;
}
// A vehicle type's own factory colours (vehicletypes.js `colors`, e.g. the Sports car's black trim). They replace the
// kind's defaults for every colour the player has not picked themselves (`custom`).
const typeColors = (kind, type) => (type && VEHICLE_TYPES[kind] && typeInfo(kind, type)?.colors) || {};
function withTypeColors(config, kind, type, custom = new Set()) {
  const out = { ...config };
  for (const [key, value] of Object.entries(typeColors(kind, type))) if (!custom.has(key)) out[key] = value;
  return out;
}
// colours the player picked: stored with the config; older saves count every colour that differs from the default
function pickedColors(saved, config, kind) {
  if (Array.isArray(saved?.custom)) return new Set(saved.custom.filter(key => COLOR_FIELDS.includes(key)));
  return new Set(COLOR_FIELDS.filter(key => config[key].toLowerCase() !== DEFAULT_COSMETICS[kind][key]));
}
const BUILDERS = { car: buildCarModel, bike: buildBikeModel, jet: buildJetModel };
const mudColor = new THREE.Color('#66523b'), scratchColor = new THREE.Color('#aeb2b3');
function disposeTree(group) {
  if (!group) return;
  const materials = new Set(), geometries = new Set(), textures = new Set();
  group.traverse(o => { if (o.geometry) geometries.add(o.geometry); for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) { materials.add(m); if (m.map) textures.add(m.map); } });
  geometries.forEach(g => g.dispose()); textures.forEach(t => t.dispose()); materials.forEach(m => m.dispose());
}
export { disposeTree as disposeCosmeticPreview };
function bindModel(model, kind) {
  const materials = new Map(), vertex = [], tyres = [], wheels = model.userData.wheels || [];
  model.traverse(o => {
    if (!o.isMesh) return;
    const role = o.material?.userData?.cosmeticRole;
    if (role) materials.set(o.material, role);
    if (kind === 'car' && !role && o.geometry?.attributes.color) {
      const a = o.geometry.attributes.color, mask = new Uint8Array(a.count);
      const palette = [null, new THREE.Color('#e8402f'), new THREE.Color('#ffffff'), new THREE.Color('#ffd23a')];
      for (let i = 0; i < a.count; i++) for (let j = 1; j < palette.length; j++) {
        const c = palette[j]; if (Math.abs(a.getX(i) - c.r) + Math.abs(a.getY(i) - c.g) + Math.abs(a.getZ(i) - c.b) < .001) { mask[i] = j; break; }
      }
      if (mask.some(Boolean)) vertex.push({ a, mask });
    }
  });
  if (kind === 'car') for (const w of wheels) materials.set(w.spin.children[1].material, 'wheels');
  for (const w of wheels) {
    const tyre = w.spin.children[0];
    if (tyre?.material?.color) { tyre.material = tyre.material.clone(); tyres.push(tyre.material); }
  }
  const parent = kind === 'car' ? model.userData.bodyPivot : kind === 'bike' ? model.userData.lean.children[0] : model;
  const decals = new THREE.Group(); decals.name = 'cosmetic-livery'; parent.add(decals);
  const scratches = makeScratches(kind, model.userData.decalSpots, model.userData.scuffPanels); parent.add(scratches);
  const trim = new THREE.MeshLambertMaterial({ color: '#ffffff', flatShading: true });
  const hubs = [];
  for (const w of wheels) {
    // Effects' spinning-rim overlay uses the same live paint (including wear). Keep the colour on the wheel
    // record: remote batching replaces its meshes with vertex-coloured geometry, but retains this record.
    w.rimColor = trim.color;
    const g = new THREE.CylinderGeometry(w.r * .72, w.r * .72, w.hubWidth ?? (kind === 'car' ? .48 : .17), 12).rotateZ(Math.PI / 2);
    const hub = new THREE.Mesh(g, trim); hub.visible = false; w.spin.add(hub); hubs.push(hub);
  }
  if (model.userData.soil) soilModel(model);                     // the tyres' own copies and the hubs above get dirty too
  return { model, kind, materials, vertex, tyres: [...new Set(tyres)], decals, scratches, hubs, trim, signature: '', wearSignature: '' };
}
// panels: a model's own scuff places (the race car's sidepod tops), else the car default
function makeScratches(kind, spots = [], panels = null) {
  const group = new THREE.Group(); group.name = 'cosmetic-scuffs';
  if (typeof document === 'undefined') return group;
  const canvas = document.createElement('canvas'); canvas.width = 128; canvas.height = 128;
  const ctx = canvas.getContext('2d'); ctx.strokeStyle = '#c4c7c3';
  for (let i=0;i<18;i++) { const x=(i*37)%110,y=(i*23)%110; ctx.lineWidth=i%3===0?2:1; ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+12+(i%9),y+5);ctx.stroke(); }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.MeshBasicMaterial({map:texture,transparent:true,opacity:0,depthWrite:false,side:THREE.DoubleSide,polygonOffset:true,polygonOffsetFactor:-3});
  const add=(w,h,x,y,z,rx,ry=0)=>{const mesh=new THREE.Mesh(new THREE.PlaneGeometry(w,h),material);mesh.position.set(x,y,z);mesh.rotation.set(rx,ry,0);mesh.renderOrder=4;group.add(mesh);};
  if(kind==='car'&&!panels)for(const side of [-1,1])add(.42,.65,side*.58,.278,-.22,-Math.PI/2);
  for(const panel of panels||[])add(...panel);
  if(kind==='bike')for(const side of [-1,1])add(.3,.16,side*.177,.22,-.45,0,side*Math.PI/2);
  if(kind==='jet'&&!panels&&!spots.length)for(const side of [-1,1])add(1.1,.65,side*2.5,.09,-1.2,-Math.PI/2);
  for(const spot of spots)add(...spot);
  return group;
}
function decalTexture(config) {
  if (typeof document === 'undefined') return null;
  const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 256, 256);
  ctx.fillStyle = config.trim;
  if (config.livery === 'stripes') { ctx.fillRect(55, 0, 44, 256); ctx.fillRect(157, 0, 44, 256); }
  else {
    ctx.fillStyle = ({ campus: '#164a39', trail: '#b97027', jet: '#244f8c' })[config.livery] || config.trim;
    ctx.fillRect(8, 8, 240, 240);
    ctx.strokeStyle = '#ffffff'; ctx.lineWidth = 8; ctx.strokeRect(16, 16, 224, 224);
    ctx.fillStyle = '#ffffff'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.font = '900 128px system-ui'; ctx.fillText(config.number, 128, 133);
    if (config.livery !== 'number') { ctx.font = '700 23px system-ui'; ctx.fillText(({campus:'DELPHIAN',trail:'TRAIL',jet:'SKY CAPTAIN'})[config.livery] || '',128,216); }
  }
  const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace; return texture;
}
function applyBinding(binding, config, wear) {
  const { kind, materials, vertex, decals, hubs, trim } = binding, dirt = binding.model.userData.soil ? 0 : wear.dirt;   // models with their own dirt (models/dirt.js) aren't tinted as well
  binding.wearSignature = [wear.dirt,wear.scuff,wear.wet].map(v=>Math.round(v*1000)).join('/');
  binding.scratches.visible = wear.scuff > .01;
  binding.scratches.children.forEach(mesh=>{mesh.material.opacity=Math.min(.7,wear.scuff);});
  const tint = role => new THREE.Color(config[role]).lerp(mudColor, role === 'body' || role === 'wheels' ? dirt * .55 : dirt * .18).lerp(scratchColor, role === 'body' ? wear.scuff * .12 : 0).multiplyScalar(1 - wear.wet * .12);
  for (const [material, role] of materials) material.color.copy(tint(role));
  const colors = [null, tint('body'), tint('trim'), tint('helmet')];
  for (const { a, mask } of vertex) { for (let i = 0; i < mask.length; i++) if (mask[i]) { const c = colors[mask[i]]; a.setXYZ(i, c.r, c.g, c.b); } a.needsUpdate = true; }
  for (const m of binding.tyres) m.color.set('#1d1e22').lerp(mudColor, dirt * .7).multiplyScalar(1 - wear.wet * .15);
  trim.color.copy(tint('wheels'));
  hubs.forEach(h => { h.visible = config.wheelStyle !== 'factory'; h.scale.set(1, config.wheelStyle === 'sport' ? .72 : 1, config.wheelStyle === 'sport' ? .72 : 1); });
  if (binding.model.userData.paintJob) { binding.model.userData.paintJob({ livery: config.livery, number: config.number, trim: tint('trim') }, wear); return; }      // stripes and number are in its skin (models/picturecar.js)
  const signature = [config.livery, config.trim, config.number].join('/');
  if (signature === binding.signature) return;
  binding.signature = signature;
  for (const child of [...decals.children]) { decals.remove(child); disposeTree(child); }
  if (config.livery === 'classic') { refreshCarDamageAttachments(binding.model); return; }
  const texture = decalTexture(config); if (!texture) return;
  const material = new THREE.MeshBasicMaterial({ map: texture, transparent: true, side: THREE.DoubleSide, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2 });
  const add = (w, h, x, y, z, rx, ry = 0) => { const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, h), material); mesh.position.set(x,y,z); mesh.rotation.set(rx,ry,0); mesh.updateMatrix(); mesh.geometry = splitPanelGeometry(mesh.geometry, binding.model.userData.damagePanels, mesh.matrix); mesh.renderOrder = 3; decals.add(mesh); };
  if (binding.model.userData.decalPanels) { for (const panel of binding.model.userData.decalPanels) add(...panel); }
  else if (kind === 'car') { add(.38,.65,0,.32,1.0,-Math.PI/2); for (const side of [-1,1]) add(.58,.72,side*.58,.272,-.2,-Math.PI/2); }
  if (kind === 'bike' && !binding.model.userData.decalPanels) for (const side of [-1,1]) add(.3,.16,side*.174,.22,-.45,0,side*Math.PI/2);
  if (kind === 'jet' && !binding.model.userData.decalPanels && !binding.model.userData.decalSpots) for (const side of [-1,1]) add(1.35,1.05,side*2.6,.085,-1.15,-Math.PI/2);
  for (const spot of binding.model.userData.decalSpots || []) add(...spot);
  refreshCarDamageAttachments(binding.model);
}

// Another player's vehicle (mp/remotes.js): the same model (of their type, vehicletypes.js) and paint rules, in their
// colours (no wear, no unlock check); colours they don't send take their type's factory colours.
export function paintedModel(kind, colors, type = null, full = false) {      // full (detailed look only): as fine as your own
  kind = Object.hasOwn(BUILDERS, kind) ? kind : 'car'; if (type) wantModel(kind, type);
  const build = () => type && VEHICLE_TYPES[kind] ? buildVehicleTypeModel(kind, type) : BUILDERS[kind](), model = full ? build() : lightCopy(build);
  applyBinding(bindModel(model, kind), sanitizeCosmetics({ ...typeColors(kind, type), ...colors }, kind, () => true), { dirt: 0, scuff: 0, wet: 0 }); return model;
}

const CLEAN = newSoil();
function browserStorage() { try { return globalThis.localStorage; } catch { return null; } }
export function createCosmetics(vehicles, { isUnlocked = () => false, storage = browserStorage() } = {}) {
  let saved = {}, raw = null; try { raw = storage?.getItem(COSMETIC_KEY); saved = JSON.parse(raw || '{}'); } catch {}
  const configs = {}, custom = {}, bindings = {}, wear = {}, listeners = new Set(); let accumulator = 0, forcedWet = 0;
  // dirt on the models that show it (models/dirt.js), one state per kind; repairs = the car's resets seen so far
  const soil = {}, weather = { surface: 0, speed: 0, grounded: false, wetness: 0, rain: 0, snow: 0, snowing: false }; let repairs = 0;
  // one binding per model, made once: type models are kept and reused (vehicletypes.js typeModel), and binding a model
  // twice would add its livery / scuff / hub pieces twice
  const bound = new WeakMap(), previews = new Map(), previewDamage = new WeakMap();
  const bindingFor = (model, kind) => { let b = bound.get(model); if (!b) bound.set(model, b = bindModel(model, kind)); return b; };
  // what a kind is painted with now: the player's config, with the current type's factory colours where they picked none
  const effective = kind => withTypeColors(configs[kind], kind, vehicles.getType?.(kind), custom[kind]);
  for (const kind of Object.keys(BUILDERS).filter(k => vehicles.all[k])) { configs[kind] = sanitizeCosmetics(saved?.[kind], kind, isUnlocked); custom[kind] = pickedColors(saved?.[kind], configs[kind], kind); bindings[kind] = bindingFor(vehicles.all[kind].mesh, kind); wear[kind] = { dirt: 0, scuff: 0, wet: 0 }; applyBinding(bindings[kind], effective(kind), wear[kind]); }
  // a model got its shape from a file: its livery lies on the new body
  onModel((name, model) => { const b = bound.get(model); if (!b) return; b.signature = ''; previewDamage.delete(model); const [kind, type] = name.split('/'); applyBinding(b, api.colorsFor(kind, type), wear[kind]); });
  const persist = () => {
    try {
      if (!storage) return false;
      storage.setItem(COSMETIC_KEY, JSON.stringify(Object.fromEntries(Object.entries(configs).map(([kind, c]) => [kind, { ...c, custom: [...custom[kind]] }]))));
      return true;
    } catch { return false; }
  };
  // Rewrite existing saves only when sanitization changed them (`custom` is optional while no colour was picked).
  const unchanged = saved && typeof saved === 'object' && !Array.isArray(saved) &&
    Object.keys(saved).length === Object.keys(configs).length && Object.entries(configs).every(([kind, config]) => {
      const prior = saved[kind];
      if (!prior || typeof prior !== 'object' || Array.isArray(prior)) return false;
      const { custom: priorCustom, ...rest } = prior;
      return Object.keys(rest).length === Object.keys(config).length && Object.entries(config).every(([key, value]) => rest[key] === value) &&
        JSON.stringify(priorCustom ?? []) === JSON.stringify([...custom[kind]]);
    });
  if (raw != null && !unchanged) persist();
  const notify = kind => listeners.forEach(fn => fn(kind));
  const api = {
    get: kind => effective(kind),
    getWear: kind => ({ ...wear[kind] }),
    isUnlocked,
    set(kind, patch) {
      if (!configs[kind]) return;
      const before = effective(kind), next = sanitizeCosmetics({ ...configs[kind], ...patch }, kind, isUnlocked);
      // a colour counts as the player's own once they change what they see (then it beats the type's factory colour)
      for (const key of COLOR_FIELDS) if (key in patch && next[key] === patch[key] && next[key].toLowerCase() !== before[key].toLowerCase()) custom[kind].add(key);
      configs[kind] = next; applyBinding(bindings[kind], effective(kind), wear[kind]); const saved = persist(); notify(kind); return saved;
    },
    reset(kind) {
      if (!configs[kind]) return;
      configs[kind] = sanitizeCosmetics(DEFAULT_COSMETICS[kind], kind, isUnlocked); custom[kind].clear(); persist(); api.wash(kind);
    },
    wash(kind) {
      if (kind === 'car') vehicles.all.car?.damage?.repair();
      if (!wear[kind]) return;
      wear[kind] = { dirt: 0, scuff: 0, wet: 0 }; if (soil[kind]) showSoil(vehicles.all[kind].mesh, clearSoil(soil[kind]));
      applyBinding(bindings[kind], effective(kind), wear[kind]); notify(kind);
    },
    setWetness(value) { forcedWet = Number.isFinite(value) ? Math.max(0, Math.min(1, value)) : 0; },
    // the ground's wetness, the rain (or snow) falling and the snow lying, 0..1 each; snowing: snow falls, not rain
    setWeather(wetness = 0, rain = 0, snow = 0, snowing = snow > .05) { weather.wetness = wetness; weather.rain = rain; weather.snow = snow; weather.snowing = snowing; },
    getSoil: kind => ({ ...(soil[kind] || newSoil()) }),
    setSoil(kind, value) { Object.assign(soil[kind] ||= newSoil(), value); if (vehicles.all[kind]) showSoil(vehicles.all[kind].mesh, soil[kind]); },
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    refreshUnlocks() { notify(vehicles.current.kind); },
    // the Garage's preview model of a kind's current type: built once per type and repainted on each call
    // type: another one than the player's (the Garage shows it before it is chosen), in the paint it would wear, clean
    createPreview(kind, type = vehicles.getType?.(kind) || null) {
      const key = `${kind}/${type}`, own = type === (vehicles.getType?.(kind) || null);
      let model = previews.get(key);
      if (!model) { model = type ? buildVehicleTypeModel(kind, type) : BUILDERS[kind](); previews.set(key, model); }
      if (!own) { api.paintType(kind, type, model); showSoil(model, CLEAN); return model; }
      applyBinding(bindingFor(model, kind), effective(kind), wear[kind]);
      showSoil(model, soil[kind] || CLEAN);
      const car = kind === 'car' ? vehicles.all.car : null, damage = car?.damage;
      if (damage && previewDamage.get(model) !== damage.revision) {
        applyCarDamageSites(model, car.type === type ? damage.sites : []);
        previewDamage.set(model, damage.revision);
      }
      return model;
    },
    // paint a model that isn't driven yet (warmup.js), so its livery pieces exist when its shaders are compiled
    prepare(kind, model) { if (wear[kind]) applyBinding(bindingFor(model, kind), effective(kind), wear[kind]); },
    // the paint a kind's type would wear (the player's colours, that type's factory colours where they picked none), and
    // a clean model of that type painted with it: the V picker's thumbnails (vehiclethumbs.js)
    colorsFor: (kind, type) => configs[kind] && withTypeColors(configs[kind], kind, type, custom[kind]),
    paintType(kind, type, model) { if (configs[kind]) applyBinding(bindingFor(model, kind), api.colorsFor(kind, type), { dirt: 0, scuff: 0, wet: 0 }); },
    update(dt, vehicle = vehicles.current) {
      if (!vehicle || !wear[vehicle.kind] || !Number.isFinite(dt)) return;
      const kind = vehicle.kind, state = wear[kind], speed = vehicle.vel.length();
      // The paint shows at once whatever put this model on screen or brought it back: a type or vehicle swap (a model
      // without its binding yet), or the respawn after a crash. A wreck (jet.js / models wreck()) is grey while it
      // tumbles and puts back the paint it had at the crash, which can be stale (painted in the Garage meanwhile);
      // wear isn't painted over the wreck.
      const wrecked = vehicle.mode === 'crashed';
      if (bindings[kind].model !== vehicle.mesh || (bindings[kind].wrecked && !wrecked)) {
        bindings[kind] = bindingFor(vehicle.mesh, kind); applyBinding(bindings[kind], effective(kind), state);
      }
      bindings[kind].wrecked = wrecked;
      const dirty = vehicle.grounded && [0,1,2,4].includes(vehicle.surface) && speed > 2;
      state.dirt = Math.min(1, state.dirt + (dirty ? dt * Math.min(speed, 50) * .00015 : 0));
      state.scuff = Math.min(1, state.scuff + (vehicle.hit > .1 ? dt * .06 : 0));
      state.wet = vehicle.surface === 5 ? 1 : Math.max(forcedWet, state.wet - dt * .02);
      if (vehicle.mesh.userData.soil) {
        const s = soil[kind] ||= newSoil(), fixes = vehicle.damage?.revision ?? 0;
        if (fixes !== repairs) { repairs = fixes; if (vehicle.damage && !vehicle.damage.sites.length) clearSoil(s); }     // put back on the road: clean again
        weather.surface = vehicle.surface; weather.speed = speed; weather.grounded = !!vehicle.grounded;
        showSoil(vehicle.mesh, stepSoil(s, weather, dt));
      }
      accumulator += dt; if (accumulator < .2 || wrecked) return; accumulator = 0;
      const wearSignature = [state.dirt,state.scuff,state.wet].map(v=>Math.round(v*1000)).join('/');
      if (wearSignature !== bindings[vehicle.kind].wearSignature) applyBinding(bindings[vehicle.kind], effective(vehicle.kind), state);
    },
  };
  vehicles.onTypeChange?.(kind => {
    bindings[kind] = bindingFor(vehicles.all[kind].mesh, kind);
    applyBinding(bindings[kind], effective(kind), wear[kind]); notify(kind);    // the new type's factory colours too
  });
  return api;
}
