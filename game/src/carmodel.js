// The race car (default car type) mesh: a modern open-wheel single-seater, built in models/racecar.js. Local axes: +z
// forward, +y up, +x = car's left. Origin = centre of mass. WHEEL_POS is also the physics' wheel layout (car.js) and the
// base the other car types scale (vehicletypes.js): don't move it for looks.
import { buildRaceCarModel } from './models/racecar.js';

import { WHEEL_POS } from './wheelplaces.js';
export { WHEEL_POS };

// colors (optional): { paint, accent, helmet } in place of the factory body / trim / helmet colours
export function buildCarModel(colors = {}) {
  return buildRaceCarModel(WHEEL_POS, colors);
}
