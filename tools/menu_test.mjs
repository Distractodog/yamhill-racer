// Fast disclosure/input checks without a renderer, browser, or world assets.
import assert from 'node:assert/strict';
import { createGameMenu } from '../game/src/gamemenu.js';
import { createSettings } from '../game/src/settings.js';
import { getUnits, toggleUnits } from '../game/src/units.js';

class Element {
  listeners = new Map(); attributes = new Map(); hidden = false; disabled = false; children = [];
  constructor(id) { this.id = id; }
  addEventListener(type, fn) { this.listeners.set(type, fn); }
  emit(type, event = {}) { this.listeners.get(type)?.(event); }
  setAttribute(key, value) { this.attributes.set(key, value); }
  focus() { document.activeElement = this; }
  contains(el) { return el === this || this.children.some(child => child.contains(el)); }
  closest() { return this.disabled ? null : this; }
  querySelectorAll() { return this.children.filter(el => !el.disabled); }
  querySelector() { return this.querySelectorAll()[0]; }
  removeAttribute(key) { this.attributes.delete(key); }
  getAttribute(key) { return this.attributes.get(key); }
  getClientRects() { return [1]; }
}
const bar = new Element('menu-bar'), button = new Element('menu-button'), panel = new Element('menu-panel');
const main = new Element('menu-main'), photos = new Element('menu-photos'), mp = new Element('mp-button'), races = new Element('races-button');
const photosButton = new Element('photos-button'), help = new Element('help-button'), photosBack = new Element('photos-back'), photo = new Element('photo-button');
const outside = new Element('world');
bar.children = [button, panel]; panel.children = [main, photos]; main.children = [mp, races, photosButton, help]; photos.children = [photosBack, photo]; panel.hidden = true; button.disabled = true; mp.disabled = true;
const nodes = new Map([bar, button, panel, main, photos, photosButton, photosBack].map(el => [el.id, el]));
const documentListeners = new Map(), windowListeners = new Map();
globalThis.document = {
  activeElement: null, getElementById: id => nodes.get(id),
  addEventListener: (type, fn) => documentListeners.set(type, fn),
};
globalThis.addEventListener = (type, fn) => windowListeners.set(type, fn);
let opens = 0, changes = 0;
const menu = createGameMenu({ onOpen: () => opens++, onChange: () => changes++ });
const key = (code, shiftKey = false) => {
  const event = { code, shiftKey, target: document.activeElement, preventDefault() { this.prevented = true; }, stopImmediatePropagation() { this.stopped = true; } };
  windowListeners.get('keydown')(event); return event;
};
menu.ready(); assert.equal(button.disabled, false);
button.emit('click'); assert.equal(menu.open, true); assert.equal(opens, 1);
assert.equal(button.attributes.get('aria-expanded'), 'true'); assert.equal(document.activeElement, races);
assert.equal(key('KeyW').gameUI, true); assert.equal(menu.open, true);
help.focus(); assert.equal(key('Tab').prevented, true); assert.equal(document.activeElement, button);
assert.equal(key('Tab', true).prevented, true); assert.equal(document.activeElement, help);
assert.equal(key('ArrowDown').prevented, true); assert.equal(document.activeElement, races); key('ArrowUp'); assert.equal(document.activeElement, help);
// Photos and sharing: a second page of the same menu, Esc goes back one level
photosButton.emit('click'); panel.emit('click', { target: photosButton });
assert.equal(menu.open, true); assert.equal(main.hidden, true); assert.equal(photos.hidden, false); assert.equal(document.activeElement, photo);
assert.equal(key('Escape').stopped, true); assert.equal(menu.open, true); assert.equal(photos.hidden, true); assert.equal(document.activeElement, photosButton);
photosButton.emit('click'); photosBack.emit('click'); assert.equal(main.hidden, false); assert.equal(document.activeElement, photosButton);
const escape = key('Escape'); assert.equal(escape.stopped, true); assert.equal(menu.open, false);
assert.equal(button.attributes.get('aria-expanded'), 'false'); assert.equal(document.activeElement, button);
assert.equal(key('Space').gameUI, true); // native button activation never brakes the car
assert.equal(key('KeyM').gameUI, undefined); // map shortcut remains available when closed
for (const code of ['KeyV', 'KeyJ', 'KeyM', 'KeyT', 'KeyP', 'KeyR', 'KeyF', 'KeyH', 'KeyC', 'KeyG', 'KeyL', 'KeyU', 'F8', 'Backspace']) {
  button.emit('click');
  const event = key(code);
  assert.equal(menu.open, false, `${code} closes the menu`);
  assert.equal(event.gameUI, undefined, `${code} reaches the game`);
  assert.equal(event.prevented, undefined); assert.equal(event.stopped, undefined);
}
button.emit('click'); documentListeners.get('pointerdown')({ target: races }); assert.equal(menu.open, true);
documentListeners.get('pointerdown')({ target: outside }); assert.equal(menu.open, false);
button.emit('click'); documentListeners.get('focusin')({ target: outside }); assert.equal(menu.open, false);
button.emit('click'); panel.emit('click', { target: help }); assert.equal(menu.open, false);
assert.equal(document.activeElement, button); // subsequent item handlers can focus their own dialog
button.emit('click'); button.emit('click'); assert.equal(menu.open, false);
assert.equal(changes, opens * 2);
console.log('PASS: disclosure state/ARIA, disabled items, focus return, Tab wrap, input isolation, game shortcut passthrough, outside pointer/focus, item activation, toggle, second page');

// Settings: saved unit selection stays in sync with U, and every open resets tuning disclosures.
const saved = new Map();
globalThis.localStorage = { getItem: k => saved.get(k), setItem: (k, v) => saved.set(k, v), removeItem: k => saved.delete(k) };
globalThis.Element = Element;
Element.prototype.matches = function () { return this.id === 'units-select'; };
for (const id of ['settings-panel', 'settings-button', 'help-button', 'settings-title', 'tuning-content', 'help-content',
  'settings-close', 'settings-back', 'units-select', 'controls-content', 'settings-controls', 'help-controls', 'realism-enabled', 'more-content', 'settings-groups', 'tuning-fold', 'tuning-toggle',
  'atmosphere-content', 'sound-content']) nodes.set(id, new Element(id));
Element.prototype.append = function (...el) { this.children.push(...el); };
Element.prototype.classList = { toggle() {} };
const groups = [['group-world', 'atmosphere-content'], ['group-sound', 'sound-content']].map(([id, controls]) => {
  const b = new Element(id); b.setAttribute('aria-controls', controls); b.textContent = id; return b;
});
nodes.get('settings-groups').children = groups;
const settings = createSettings();
const folders = Array.from({ length: 4 }, () => ({ closed: false, close() { this.closed = true; } }));
settings.bindTuning({ foldersRecursive: () => folders });
assert(folders.every(folder => folder.closed), 'all tuning folders start collapsed');
settings.ready(() => {}, () => {});
const units = nodes.get('units-select');
assert.equal(units.value, getUnits());
units.value = 'imperial'; units.emit('change');
assert.equal(getUnits(), 'imperial'); assert.equal(saved.get('yr-units-1'), 'imperial');
toggleUnits(); assert.equal(units.value, 'metric'); assert.equal(saved.get('yr-units-1'), 'metric');
nodes.get('settings-button').emit('click');
const world = nodes.get('atmosphere-content'), sound = nodes.get('sound-content'), fold = nodes.get('tuning-fold');
assert(!world.hidden && sound.hidden, 'the first group'); groups[1].emit('click'); assert(world.hidden && !sound.hidden, 'one group at a time');
assert.equal(saved.get('yr-settings-group-1'), 'group-sound'); nodes.get('tuning-toggle').emit('click'); assert.equal(fold.hidden, false);
folders.forEach(folder => { folder.closed = false; });
settings.close(); nodes.get('settings-button').emit('click');
assert(folders.every(folder => folder.closed), 'reopening Settings collapses previously opened folders');
assert(world.hidden && !sound.hidden, 'opens on the group used last'); assert.equal(fold.hidden, true);
// layout b: a list, a group in its place, one level back
const { createSettingsGroups } = await import('../game/src/settingsgroups.js');
const list = createSettingsGroups(nodes.get('settings-groups'), { list: true });
list.open(); assert.equal(list.title, 'group-sound'); assert.equal(nodes.get('settings-groups').hidden, true);
assert.equal(list.back(), true); assert.equal(list.title, ''); assert(world.hidden && sound.hidden && !nodes.get('settings-groups').hidden); assert.equal(document.activeElement, groups[1]);
assert.equal(list.back(), false); groups[0].emit('click'); assert(!world.hidden); assert.equal(document.activeElement, nodes.get('settings-back')); assert.equal(list.title, 'group-world');
console.log('PASS: Settings unit selection/storage/U synchronization, tuning folders collapsed initially and on reopen, groups in both layouts');
