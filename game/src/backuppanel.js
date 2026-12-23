// Settings → More → Backup: saving the file, and the summary shown before one replaces anything. The file itself: backup.js.
import { MAX_BYTES, applyBackup, describeBackup, makeBackup, readBackup } from './backup.js';
const CSS = `
#backup-panel { position: fixed; z-index: 30; top: 50%; left: 50%; transform: translate(-50%, -50%); zoom: var(--text, 1); width: min(660px, calc(100vw / var(--text, 1) - 32px)); max-height: calc(100dvh / var(--text, 1) - 32px); overflow: auto; box-sizing: border-box; padding: 22px;
  background: #132e27fa; color: #f8efdc; border: 1px solid #eac17c55; border-radius: 13px; box-shadow: 0 10px 40px #0007; font-size: 14px; line-height: 1.5; }
#backup-panel h2 { margin: 0; font-size: 22px; } #backup-panel p { margin: 0 0 12px; color: #d6e0d7; }
#backup-panel table { width: 100%; border-collapse: collapse; margin-bottom: 14px; table-layout: fixed; }
#backup-panel :is(th, td) { text-align: left; vertical-align: top; padding: 6px 10px 6px 0; border-top: 1px solid #ffffff1f; } #backup-panel thead :is(th, td) { border: 0; } #backup-panel tr > :first-child { width: 20%; }
#backup-panel .backup-actions { display: flex; gap: 10px; position: sticky; bottom: 0; } #backup-panel .backup-actions button { flex: 1; font-size: 17px; padding: 13px; }
#backup-panel .backup-cancel { font-weight: 700; font-family: inherit; color: #f8efdc; background: #ffffff12; border: 1px solid #f8efdc40; border-radius: 9px; cursor: pointer; }`;

// problem(): why nothing can be replaced now, or null · ranges: see readBackup · restart(): after replacing
export function createBackupPanel({ settings, problem = () => null, ranges, restart = () => location.reload() }) {
  const style = document.createElement('style'); style.textContent = CSS; document.head.append(style);
  const panel = document.createElement('section'); panel.id = 'backup-panel'; panel.hidden = true;
  panel.setAttribute('role', 'dialog'); panel.setAttribute('aria-modal', 'true'); panel.setAttribute('aria-labelledby', 'backup-title');
  panel.innerHTML = `<header class="panel-heading"><h2 id="backup-title">Load this backup?</h2></header><p></p>
    <table><thead><tr><td></td><th scope="col">In the file</th><th scope="col">Here now</th></tr></thead><tbody></tbody></table>
    <p>What is here now is replaced, and the game starts again. This can't be undone, so save a backup of it first if you want to keep it.</p>
    <div class="backup-actions"><button type="button" class="backup-cancel">Cancel</button><button type="button" class="start-main">Replace and restart</button></div><p role="status" style="margin:12px 0 0"></p>`;
  document.body.append(panel);
  const about = panel.querySelector('p'), body = panel.querySelector('tbody'), cancel = panel.querySelector('.backup-cancel'), go = panel.querySelector('.start-main'), status = panel.querySelector('[role=status]');
  let chosen = null;
  function close() { panel.hidden = true; chosen = null; document.getElementById('menu-button').focus({ preventScroll: true }); }
  cancel.addEventListener('click', () => settings.close());
  go.addEventListener('click', () => {
    const why = problem(); if (why || !chosen) { status.textContent = why || ''; return; }
    try { applyBackup(localStorage, chosen); } catch (e) { status.textContent = e.message; return; }
    go.disabled = cancel.disabled = true; restart();
  });
  return {
    // → a sentence for the Settings panel
    save() {
      let made; try { made = makeBackup(localStorage); } catch { return 'This browser does not let the game save anything, so there is nothing to back up.'; }
      const link = document.createElement('a'), url = URL.createObjectURL(new Blob([made.text], { type: 'application/json' }));
      link.href = url; link.download = made.name; link.click(); setTimeout(() => URL.revokeObjectURL(url), 60000);
      return `Saved as ${made.name} in your downloads.${made.left ? ' Some saved data could not be read, so it is not in the file.' : ''}`;
    },
    // a chosen file → the summary, or a sentence saying what is wrong with it
    async load(file) {
      let next, now;
      try {
        if (file.size > MAX_BYTES) throw new Error('That file is too large to be a backup.');
        next = readBackup(await file.text(), { ranges }); now = makeBackup(localStorage).data;
      } catch (e) { return `${/^That /.test(e.message) ? e.message : 'That file could not be read.'} Nothing was changed.`; }
      const day = next.saved && new Date(`${next.saved}T12:00`).toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' });
      about.textContent = day ? `Saved on ${day}.` : ''; status.textContent = '';
      const here = describeBackup(now);
      body.replaceChildren(...describeBackup(next.data).map(([what, text], i) => {
        const row = document.createElement('tr'), head = document.createElement('th'); head.scope = 'row'; head.textContent = what;
        row.append(head, ...[text, here[i][1]].map(t => { const cell = document.createElement('td'); cell.textContent = t; return cell; })); return row;
      }));
      settings.openExternal(panel, close); chosen = next; panel.hidden = false; cancel.focus({ preventScroll: true });
      return '';
    },
  };
}
