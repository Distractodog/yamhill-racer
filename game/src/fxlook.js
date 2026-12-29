// Where the detailed look (look/effects.js, only with ?look=real) takes hold of effects: tyre marks, smoke, chips, rain,
// sparks, broken trees, explosions. Without it fxLook() is null and every effect is made exactly as before.
let look = null;
export const useFxLook = l => { look = l; };
export const fxLook = () => look;
