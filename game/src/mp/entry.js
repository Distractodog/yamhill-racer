export { shareEarth } from './earth.js';
export { createParty } from './party.js';
export { mp } from './net.js';
export { createMPMenu } from './menu.js';
export { createChat } from './chat.js';
export { createCollisions } from './collide.js';
export { createRemotes } from './remotes.js';
export { createRaces } from './races.js';

const style = document.createElement('link');
style.rel = 'stylesheet';
style.href = new URL('./mp.css', import.meta.url).href;
document.head.append(style);
