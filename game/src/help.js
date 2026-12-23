// Help: one tab per subject, every key name filled in from keys.js. createTabs is the Controls page's too.
import { fillKeys, onKeys } from './keys.js';

// onPick(tab): chosen by the player
export function createTabs(root, onPick = () => {}) {
  const tabs = [...root.querySelectorAll('[role="tab"]')];
  const select = (tab, focus = false) => {
    for (const t of tabs) {
      const on = t === tab;
      t.setAttribute('aria-selected', String(on)); t.tabIndex = on ? 0 : -1;
      document.getElementById(t.getAttribute('aria-controls')).hidden = !on;
    }
    if (focus) tab.focus({ preventScroll: true });
  };
  tabs.forEach((tab, i) => {
    tab.addEventListener('click', () => { select(tab); onPick(tab); });
    tab.addEventListener('keydown', e => {
      const to = { ArrowRight: i + 1, ArrowLeft: i - 1 + tabs.length, Home: 0, End: tabs.length - 1 }[e.code];
      if (to === undefined) return;
      e.preventDefault(); select(tabs[to % tabs.length], true); onPick(tabs[to % tabs.length]);
    });
  });
  return { select: id => select(tabs.find(t => t.id === id)) };
}

export function createHelp(root) {
  fillKeys(root); onKeys(() => fillKeys(root));
  return createTabs(root);
}
