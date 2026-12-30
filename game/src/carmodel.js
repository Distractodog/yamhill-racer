// The car the game starts with (vehicletypes.js: race), as car.js and cosmetics.js ask for it; WHEEL_POS: wheelplaces.js.
import { buildPictureCar } from './models/picturecar.js';
import { TUNING_DEFAULTS } from './cartuning.js';
export { WHEEL_POS } from './wheelplaces.js';
export const buildCarModel = () => buildPictureCar('race', null, TUNING_DEFAULTS);
