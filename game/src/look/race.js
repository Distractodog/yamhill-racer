// The detailed look of race things, ramps, builder pieces, the ghost and other players far away (../racelook.js calls these)
import * as THREE from 'three';
import { raceWalls } from './racewalls.js';
import * as gates from './racegates.js';
import { ramp, deckMaterial } from './raceramps.js';
import { piece, picture } from './racepieces.js';
import { raceMaterial } from './racekit.js';
import { beacon, chevrons, stand } from './showroom.js';
import { other, otherLeft, fullBodies, ghost, ghostSoon } from './players.js';

// one of everything a race draws, never shown: warmup.js has its shaders made while the player still chooses a place
function warm() {
  const g = new THREE.Group(), walls = raceWalls({ segments: [{ index: 0, ax: 0, az: 0, bx: 0, bz: 4, ay: 0, by: 0, nx: 1, nz: 0 }] });
  g.add(walls.mesh); for (const m of gates.samples()) g.add(m);
  const deck = new THREE.Mesh(new THREE.PlaneGeometry(), deckMaterial()), frame = new THREE.Mesh(walls.mesh.geometry, raceMaterial(.8)); deck.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(12), 3)); deck.geometry.setAttribute('wall', new THREE.BufferAttribute(new Uint8Array(4), 1));
  deck.receiveShadow = frame.receiveShadow = true; g.add(deck, frame); return g;
}

export const raceThings = { warm, walls: raceWalls, ...gates, ramp, piece, picture, other, otherLeft, fullBodies, ghost, ghostSoon, beacon, chevrons, stand };
