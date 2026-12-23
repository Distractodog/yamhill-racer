// Every key the player can use, in one place: action id → default physical key (e.code), label, group.
// Help and the on-screen prompts read their key names from here (actionKeys, fillKeys), never from typed-in text.
// The input handlers still compare codes themselves; tools/keys_test.mjs checks that they listen for these ones.
// Pure: no DOM at load time.
//   alt: a second key that does the same · mod: held together with it ('Shift', 'Ctrl/⌘')
const K = (group, label, key, extra) => ({ group, label, key, ...extra });
export const ACTIONS = {
  // car and bike
  throttle: K('driving', 'Accelerate', 'KeyW', { alt: 'ArrowUp' }),
  brake: K('driving', 'Brake / reverse', 'KeyS', { alt: 'ArrowDown' }),
  steerLeft: K('driving', 'Steer left', 'KeyA', { alt: 'ArrowLeft' }),
  steerRight: K('driving', 'Steer right', 'KeyD', { alt: 'ArrowRight' }),
  handbrake: K('driving', 'Handbrake', 'Space'),
  lean: K('driving', 'Bike wheelie / lean back', 'ShiftLeft', { alt: 'ShiftRight' }),
  glider: K('driving', 'Open / fold glider', 'KeyG'),
  turretLeft: K('driving', 'Tank turret left', 'ArrowLeft'),
  turretRight: K('driving', 'Tank turret right', 'ArrowRight'),
  gunUp: K('driving', 'Tank gun up', 'ArrowUp'),
  gunDown: K('driving', 'Tank gun down', 'ArrowDown'),
  // any vehicle
  vehicles: K('driving', 'Vehicles', 'KeyV'),
  reset: K('driving', 'Back to a safe spot', 'KeyR'),
  upright: K('driving', 'Flip upright', 'KeyF'),
  home: K('driving', 'Return to your starting point', 'KeyH'),
  camera: K('driving', 'Change camera', 'KeyC'),
  lights: K('driving', 'Lights on / off', 'KeyL'),
  units: K('driving', 'km/h or mph', 'KeyU'),
  settings: K('driving', 'Settings', 'KeyT'),
  close: K('driving', 'Close a menu or the map', 'Escape'),
  map: K('driving', 'Open / close the map', 'KeyM'),
  zoomIn: K('driving', 'Zoom the map in', 'Equal', { alt: 'NumpadAdd' }),
  zoomOut: K('driving', 'Zoom the map out', 'Minus', { alt: 'NumpadSubtract' }),
  zoomFit: K('driving', 'Whole map', 'Digit0', { alt: 'Numpad0' }),
  removePin: K('driving', 'Remove the map pin', 'KeyP'),
  // planes and the helicopter
  powerUp: K('flying', 'More throttle / climb', 'KeyW'),
  powerDown: K('flying', 'Less throttle / descend', 'KeyS'),
  noseDown: K('flying', 'Nose down', 'ArrowUp'),
  noseUp: K('flying', 'Nose up', 'ArrowDown'),
  rollLeft: K('flying', 'Roll left', 'ArrowLeft'),
  rollRight: K('flying', 'Roll right', 'ArrowRight'),
  rudderLeft: K('flying', 'Rudder left', 'KeyA'),
  rudderRight: K('flying', 'Rudder right', 'KeyD'),
  airBrake: K('flying', 'Wheel and air brakes', 'Space'),
  flapsDown: K('flying', 'Flaps down a notch', 'KeyZ'),
  flapsUp: K('flying', 'Flaps up a notch', 'KeyZ', { mod: 'Shift' }),
  autoland: K('flying', 'Autoland', 'KeyK'),
  cannon: K('flying', 'Cannon', 'KeyE'),
  missile: K('flying', 'Missile / rocket', 'KeyQ'),
  flares: K('flying', 'Flares', 'KeyX'),
  // races
  races: K('races', 'Open / close the race list', 'KeyJ'),
  raceStart: K('races', 'Start the chosen race', 'Enter', { alt: 'NumpadEnter' }),
  raceRestart: K('races', 'Restart the race', 'Backspace'),
  raceCheckpoint: K('races', 'Back to the last checkpoint', 'KeyR'),
  raceLeave: K('races', 'Leave the race', 'Escape'),
  raceRetry: K('races', 'Race again after finishing', 'Enter'),
  raceNext: K('races', 'Next race after finishing', 'KeyN'),
  // multiplayer
  chat: K('multiplayer', 'Write a message / send it', 'Enter', { alt: 'NumpadEnter' }),
  chatClose: K('multiplayer', 'Close the message box', 'Escape'),
  // building
  build: K('building', 'Build / drive', 'KeyB'),
  flyForward: K('building', 'Fly forward', 'KeyW'),
  flyLeft: K('building', 'Fly left', 'KeyA'),
  flyBack: K('building', 'Fly back', 'KeyS'),
  flyRight: K('building', 'Fly right', 'KeyD'),
  flyFast: K('building', 'Fly faster', 'ShiftLeft', { alt: 'ShiftRight' }),
  turnLeft: K('building', 'Turn the piece left', 'KeyQ'),
  turnRight: K('building', 'Turn the piece right', 'KeyE'),
  turnLeftFine: K('building', 'Turn left in small steps', 'KeyQ', { mod: 'Shift' }),
  turnRightFine: K('building', 'Turn right in small steps', 'KeyE', { mod: 'Shift' }),
  raise: K('building', 'Raise the piece', 'KeyR'),
  lower: K('building', 'Lower the piece', 'KeyF'),
  smaller: K('building', 'Smaller', 'BracketLeft'),
  bigger: K('building', 'Bigger', 'BracketRight'),
  snap: K('building', 'Snap on / off', 'KeyG'),
  remove: K('building', 'Delete the piece', 'Delete', { alt: 'Backspace' }),
  duplicate: K('building', 'Duplicate', 'KeyD', { mod: 'Ctrl/⌘' }),
  undo: K('building', 'Undo', 'KeyZ', { mod: 'Ctrl/⌘' }),
  redo: K('building', 'Redo', 'KeyY', { mod: 'Ctrl/⌘' }),
  cancelPiece: K('building', 'Stop placing', 'Escape'),
};

const NAMES = { ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→', Escape: 'Esc', Equal: '+', Minus: '−',
  BracketLeft: '[', BracketRight: ']', ShiftLeft: 'Shift', ShiftRight: 'Shift' };
export const keyName = code => NAMES[code] || code.replace(/^(Key|Digit)/, '');

// The keys of one or more actions as text: 'throttle' → "W / ↑" · 'steerLeft steerRight' → "A D / ← →".
// A second key with the same name (right Shift, numpad Enter) isn't repeated.
export function actionKeys(ids) {
  const list = ids.trim().split(/\s+/).map(id => { if (!ACTIONS[id]) throw new Error(`Unknown action: ${id}`); return ACTIONS[id]; });
  const main = [...new Set(list.map(a => (a.mod ? a.mod + ' ' : '') + keyName(a.key)))].join(' ');
  const alt = list.every(a => a.alt) ? [...new Set(list.map(a => keyName(a.alt)))].filter(n => !/^Numpad/.test(n)).join(' ') : '';
  return alt && alt !== main ? `${main} / ${alt}` : main;
}

// <kbd data-key="throttle"></kbd> → its key names
export function fillKeys(root) {
  for (const el of root.querySelectorAll('[data-key]')) el.textContent = actionKeys(el.dataset.key);
}
