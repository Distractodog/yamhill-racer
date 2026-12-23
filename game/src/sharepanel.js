// ☰ Menu → Photos and sharing → Share my spot: the link to where you are, to copy. The link itself: sharelink.js.
import { spotHash } from './sharelink.js';
const CSS = `
#share-panel { position: fixed; z-index: 30; top: 50%; left: 50%; transform: translate(-50%, -50%); zoom: var(--text, 1); width: min(440px, calc(100vw / var(--text, 1) - 32px)); box-sizing: border-box; padding: 22px;
  background: #132e27fa; color: #f8efdc; border: 1px solid #eac17c55; border-radius: 13px; box-shadow: 0 10px 40px #0007; font-size: 14px; line-height: 1.5; }
#share-panel h2 { margin: 0; font-size: 22px; } #share-panel p { margin: 0 0 14px; color: #d6e0d7; }
#share-panel header button { border: 0; border-radius: 8px; width: 32px; height: 32px; background: #ffffff12; color: #fff; font-size: 22px; cursor: pointer; }
#share-panel input { width: 100%; box-sizing: border-box; padding: 11px; border: 1px solid #f8efdc60; border-radius: 8px; background: #0b1d19; color: #fff; font: 14px system-ui, sans-serif; margin-bottom: 12px; }`;

// spot(): { place, note } to share now, or { problem } · settings: opens and closes it like the other panels
export function createSharePanel({ settings, spot, address = () => location.origin + location.pathname }) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const panel = document.createElement('section'); panel.id = 'share-panel'; panel.hidden = true;
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-labelledby', 'share-title');
  panel.innerHTML = `<header class="panel-heading"><h2 id="share-title">Share my spot</h2><button type="button" aria-label="Close share my spot">×</button></header>
    <p></p><input readonly aria-label="Link to this spot"><button type="button" class="start-main">Copy the link</button><p role="status" style="margin:12px 0 0"></p>`;
  document.body.append(panel);
  const text = panel.querySelector('p'), field = panel.querySelector('input'), copy = panel.querySelector('.start-main'), status = panel.querySelector('[role=status]');
  function close() { panel.hidden = true; document.getElementById('menu-button').focus({ preventScroll: true }); }
  panel.querySelector('header button').addEventListener('click', () => settings.close());
  field.addEventListener('focus', () => field.select());
  copy.addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(field.value); }
    catch { field.select(); if (!document.execCommand?.('copy')) { status.textContent = 'Select the link and copy it.'; return; } copy.focus(); }
    status.textContent = 'Copied. Paste it to a friend.';
  });
  return {
    open() {
      const { place, note, problem } = spot();
      settings.openExternal(panel, close); panel.hidden = false; status.textContent = '';
      text.textContent = problem || `Whoever opens this link can start here, facing the same way, ${note}`;
      field.hidden = copy.hidden = !!problem;
      if (!problem) field.value = address() + spotHash(place);
      (problem ? panel.querySelector('header button') : copy).focus({ preventScroll: true });
    },
  };
}
