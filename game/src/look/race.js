// The detailed look of race things, ramps, builder pieces, the ghost and other players far away (../racelook.js calls these)
import { raceWalls } from './racewalls.js';
import * as gates from './racegates.js';
import { ramp } from './raceramps.js';
import { piece, picture } from './racepieces.js';
import { beacon, chevrons, stand } from './showroom.js';
import { other, otherLeft, fullBodies, ghost, ghostSoon } from './players.js';

export const raceThings = { walls: raceWalls, ...gates, ramp, piece, picture, other, otherLeft, fullBodies, ghost, ghostSoon, beacon, chevrons, stand };
