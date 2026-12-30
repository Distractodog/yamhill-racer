// Way in to the detailed look: main.js loads this file only with ?look=real.
import { useLook } from '../groundlook.js';
import { useWood } from '../woodlook.js';
import { useCarLook } from '../models/racecar.js';
import { carLook } from './racecar.js';
import { useVehicleLook } from '../models/vehiclelook.js';
import { vehicleLook } from './vehicles.js';
import { useFxLook } from '../fxlook.js';
import { useCampusLook } from '../campusmodel.js';
import * as campus from './campus.js';
import * as effects from './effects.js';
import * as materials from './materials.js';
import { useRaceLook } from '../racelook.js';
import { raceThings } from './race.js';
import { filmChunks } from './film.js';
import { showCredits } from './credits.js';
import { loadSurfaces, quality, tierOf } from './surfaces.js';
export { createPipeline } from './pipeline.js';
export { clouds } from './clouds.js';

// before the world is made: its materials ask for the look when they are created
export async function prepare(renderer, level) {
  showCredits();
  useCarLook(carLook); useVehicleLook(vehicleLook); useFxLook(effects); useCampusLook(campus); useRaceLook(raceThings); filmChunks(); quality.tier = tierOf(level); await loadSurfaces(renderer);
  useWood(materials.woodNumbers);
  useLook({ tag: materials.tag, ground: materials.ground, far: materials.far, road: materials.road, roof: materials.walls, water: materials.water, flat: campus.flat, track: effects.track, wood: materials.wood });
}
