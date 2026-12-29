// Where the detailed look (look/race.js, only with ?look=real) takes hold of race things, ramps, builder pieces, the ghost
// and other players far away. Without it `raceLook.on` stays null and all of them are drawn as they always were.
export const raceLook = { on: null };
export const useRaceLook = l => { raceLook.on = l; };
