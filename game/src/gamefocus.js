// Who gets Space and Enter while driving. With nothing open they are the game's (Space = handbrake), whatever button was
// clicked or left focused last. Only a button reached with the Tab key keeps them, until the mouse or a panel is used.
const BUTTON = 'button, a[href], summary';
let tabbing = false, tabbed = null;                 // the Tab key is moving focus now; the element it landed on

// A panel or the menu has closed: nothing on the page holds the keys any more
export function releaseFocus() {
  tabbed = null;
  const at = document.activeElement;
  if (at && at !== document.body) at.blur?.();
}

// Register before the other key listeners. playing(): nothing is open over the game (set once the game is built)
export function createGameFocus() {
  const api = { playing: () => false };
  addEventListener('pointerdown', () => { tabbing = false; tabbed = null; }, true);
  addEventListener('focusin', e => { tabbed = tabbing ? e.target : null; }, true);
  addEventListener('keyup', e => { if (e.code === 'Tab') tabbing = false; }, true);
  addEventListener('keydown', e => {
    tabbing = e.code === 'Tab';
    if (e.gameUI || !/^(Tab|Enter|NumpadEnter|Space)$/.test(e.code) || !api.playing()) return;
    const at = document.activeElement;
    if (tabbing) {
      // the first Tab from the game goes to the Menu, wherever the last click or closed panel was
      const menu = document.getElementById('menu-button');
      if (!e.shiftKey && (!at || !at.matches(`${BUTTON}, input, select, textarea`)) && !menu.disabled) { e.preventDefault(); menu.focus({ preventScroll: true }); }
      return;
    }
    const button = at?.closest?.(BUTTON);
    if (!button) return;
    if (button === tabbed) e.gameUI = true;         // its own click, not the handbrake
    else { e.preventDefault(); releaseFocus(); }
  }, true);
  return api;
}
