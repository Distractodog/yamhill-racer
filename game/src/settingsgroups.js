// Settings: five groups, one shown at a time; opens on the one used last. Two layouts to choose from:
// ?menu=a (or nothing) = tabs across the top, ?menu=b = a list of groups with a way back.
import { createTabs } from './help.js';
import { stepFocus } from './gamemenu.js';

const KEY = 'yr-settings-group-1';
const last = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

// root: the row of group buttons, each naming its section in aria-controls
export function createSettingsGroups(root, { list = new URLSearchParams(globalThis.location?.search).get('menu') === 'b', onChange = () => {} } = {}) {
  const buttons = [...root.querySelectorAll('button')], section = b => document.getElementById(b.getAttribute('aria-controls'));
  let at = null;                                    // layout b: the open group, null = the list
  const used = b => { try { localStorage.setItem(KEY, b.id); } catch {} };
  if (!list) {
    root.className = 'help-tabs settings-tabs';
    const tabs = createTabs(root, used);
    return { open: () => tabs.select((buttons.find(b => b.id === last()) || buttons[0]).id), back: () => false, title: '',
      focus: () => buttons.find(b => b.tabIndex === 0)?.focus({ preventScroll: true }) };
  }
  root.className = 'settings-list'; root.setAttribute('role', 'group');
  for (const b of buttons) { b.removeAttribute('role'); b.removeAttribute('aria-selected'); b.tabIndex = 0; section(b).setAttribute('role', 'group'); }
  const show = b => { at = b || null; root.hidden = !!at; for (const other of buttons) section(other).hidden = other !== at; onChange(); };
  for (const b of buttons) b.addEventListener('click', () => { used(b); show(b); document.getElementById('settings-back').focus({ preventScroll: true }); });
  root.addEventListener('keydown', e => { if (stepFocus(buttons, e.code)) e.preventDefault(); });
  return {
    open: () => show(buttons.find(b => b.id === last())),
    back() { if (!at) return false; const from = at; show(null); from.focus({ preventScroll: true }); return true; },
    get title() { return at ? at.textContent.trim() : ''; },
    focus: () => (at ? document.getElementById('settings-back') : buttons[0]).focus({ preventScroll: true }),
  };
}
