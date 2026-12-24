// Settings: five groups as tabs across the top, one shown at a time; opens on the one used last.
import { createTabs } from './help.js';

const KEY = 'yr-settings-group-1';
const last = () => { try { return localStorage.getItem(KEY); } catch { return null; } };

// root: the row of group buttons, each naming its section in aria-controls
export function createSettingsGroups(root) {
  const buttons = [...root.querySelectorAll('button')];
  const tabs = createTabs(root, b => { try { localStorage.setItem(KEY, b.id); } catch {} });
  return {
    open: () => tabs.select((buttons.find(b => b.id === last()) || buttons[0]).id),
    focus: () => buttons.find(b => b.tabIndex === 0)?.focus({ preventScroll: true }),
  };
}
