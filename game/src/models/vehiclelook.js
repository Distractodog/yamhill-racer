// Where the detailed look (look/vehicles.js, only with ?look=real) takes hold of vehicle models. Without it every
// function here hands back what it was given, so the old models are built exactly as before.
let look = null;
export const useVehicleLook = l => { look = l; };
// build(): the old model of that kind and type → the same model, dressed if the look has a table for it
export const dressed = (kind, type, build) => look ? look.build(kind, type, build) : build();
// other players' vehicles: a lighter copy, whose parts can be merged (mp/remotes.js)
export const lightCopy = build => look ? look.light(build) : build();
// near parts just before they are merged (truckbikeparts.js batch)
export const fineParts = group => { look?.fine(group); };
// small pictures of a vehicle (picker, Garage): something for lacquer and chrome to mirror
export const studio = (renderer, scene) => { look?.studio(renderer, scene); };
// merged copies of other players' vehicles: their one material, and the surface of parts that have none of their own
export const fillFinish = g => { look?.fill(g); };
export const mergedPaint = () => look?.merged() || null;
