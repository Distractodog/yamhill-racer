// ☰ Menu → Photos and sharing → Share my spot: the link to where you are, to copy. The link itself: sharelink.js.
import { spotHash } from './sharelink.js';
// spot(): { place, note } to share now, or { problem } · settings: opens and closes it like the other panels
export function createSharePanel({ settings, spot, address = () => location.origin + location.pathname }) {
  const panel = document.createElement('section'); panel.id = 'share-panel'; panel.className = 'sheet'; panel.hidden = true;
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-labelledby', 'share-title');
  panel.innerHTML = `<header class="panel-heading"><h2 id="share-title">Share my spot</h2><button type="button" class="room-close" aria-label="Close share my spot"><svg class="ico" viewBox="0 0 20 20" aria-hidden="true"><path d="m4 4 12 12M16 4 4 16"/></svg></button></header>
    <p></p><input readonly aria-label="Link to this spot"><button type="button" class="start-main go">Copy the link</button><p role="status"></p>`;
  document.body.append(panel);
  const text = panel.querySelector('p'), field = panel.querySelector('input'), copy = panel.querySelector('.start-main'), status = panel.querySelector('[role=status]');
  function close() { panel.hidden = true; }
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
