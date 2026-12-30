// Where the detailed look (look/vehicles.js, only with ?look=real) takes hold of vehicle models. Without it every
// function here hands back what it was given, so the old models are built exactly as before.
let look = null;
export const useVehicleLook = l => { look = l; };
// build(): the old model of that kind and type → the same model, dressed if the look has a table for it
export const dressed = (kind, type, build) => look ? look.build(kind, type, build) : build();
// a vehicle whose shape comes from a file of its own (look/realmodels.js): ask for it, and be told (kind/type, model; then
// once more without a model) when the models that are already there have been changed
// sources: the look's aircraft, and the cars of both looks (picturecar.js) → { want(name), onFitted(fn), fitted(name) }
const sources = []; export const addModelSource = s => { sources.push(s); };
const each = fn => { for (const s of sources) fn(s); if (look?.want) fn(look); };
export const wantModel = (kind, type) => { each(s => s.want(`${kind}/${type}`)); };
export const onModel = fn => { each(s => s.onFitted(fn)); };
export const modelReady = (kind, type) => { let ready = false; each(s => { ready ||= s.fitted(`${kind}/${type}`); }); return ready; };
// the materials of those cars in the detailed look (look/carskin.js), or null
export const formulaLook = () => light ? null : look?.formula;
export const carSkin = () => look?.carSkin || null;
// a driver behind glass: how many times finer the helmet is (0: the old one, flat faces)
export const roundHead = () => look?.round?.() || 0;
// other players' vehicles: a lighter copy, whose parts can be merged (mp/remotes.js)
let light = false; export const lightNow = () => light;
export const lightCopy = build => { const was = light; light = true; try { return look ? look.light(build) : build(); } finally { light = was; } };
// near parts just before they are merged (truckbikeparts.js batch)
export const fineParts = group => { look?.fine(group); };
// aircraft: the smooth form of a skin part while a dressed aircraft is being built, or null (look/aircraft.js)
//   loft / tube / hull / wing / ribbon: the same numbers the old part is made from; mirror / light: directions of the light
export const fineForm = (what, ...args) => look?.form(what, ...args) || null;
// the view from the seat (look/seats.js): `build` makes the old one, `name` is kind/type
export const insideLook = (name, build) => look?.inside ? look.inside(name, build) : build();
// its groups are merged by the look; seatForm: a new shape for one of its parts, or null
export const seatMerge = group => !!look?.seatMerge(group);
export const seatForm = (what, ...args) => look?.seatForm(what, ...args) || null;
// interiors built once and thrown away on the start map, [kind, type]: the first real look from inside finds everything ready
export const seatsToWarm = () => look?.warmSeats || [];
// what the view from the seat hides, by model (models/cockpit.js)
export const seatBlockers = new WeakMap();
// small pictures of a vehicle (picker, Garage): something for lacquer and chrome to mirror
export const studio = (renderer, scene) => { look?.studio(renderer, scene); };
// merged copies of other players' vehicles: their one material, and the surface of parts that have none of their own
export const fillFinish = g => { look?.fill(g); };
export const mergedPaint = seams => look?.merged(seams) || null;
