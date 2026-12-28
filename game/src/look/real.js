// Way in to the detailed look: main.js loads this file only with ?look=real.
import { useLook } from '../groundlook.js';
import * as materials from './materials.js';
import { filmChunks } from './film.js';
import { loadSurfaces } from './surfaces.js';
export { createPipeline } from './pipeline.js';
export { clouds } from './clouds.js';

// before the world is made: its materials ask for the look when they are created
export async function prepare(renderer) {
  filmChunks(); await loadSurfaces(renderer);
  useLook({ tag: materials.tag, ground: materials.ground, far: materials.far, road: materials.road, roof: materials.walls, water: materials.water });
}
