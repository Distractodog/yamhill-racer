import { realism } from './realism.js';
import { getSwitchPlacement, setSwitchPlacement } from './switchplacement.js';
import { createGameMenu } from './gamemenu.js';
import { releaseFocus } from './gamefocus.js';
import { createSettingsGroups } from './settingsgroups.js';
import { lazy, ignoreLoadError } from './lazy.js';
import { createHelp } from './help.js';
import { isKey, shortcut, fillKeys, onKeys } from './keys.js';
import { getUnits, setUnits, onUnits } from './units.js';

// Small, keyboard-accessible panels. Register before game input so UI keys never drive the vehicle.
export function createSettings() {
  const panel = document.getElementById('settings-panel');
  const settingsButton = document.getElementById('settings-button');
  const helpButton = document.getElementById('help-button');
  const title = document.getElementById('settings-title');
  const tuning = document.getElementById('tuning-content');
  const help = document.getElementById('help-content');
  const more = document.getElementById('more-content');
  const realismToggle = document.getElementById('realism-enabled');
  realismToggle.checked = realism.on;
  realismToggle.addEventListener('change', () => realism.set(realismToggle.checked));
  createHelp(help);
  // Change the controls (controlspage.js), from Settings → Driving or Help: loaded when it is first opened. controlsFrom: that button
  const controls = document.getElementById('controls-content');
  let controlsFrom = null;
  let look = null, capture = null, controlsPage = null, pad = null;             // capture: the page is waiting for a key, and gets every one
  const loadControls = lazy(async () => { controlsPage = (await import('./controlspage.js')).createControlsPage(controls, { capture: fn => { capture = fn; }, pad, look }); });
  const closeButton = document.getElementById('settings-close'), backButton = document.getElementById('settings-back');
  const groups = createSettingsGroups(document.getElementById('settings-groups'));
  const unitsSelect = document.getElementById('units-select');
  let current = null, ready = false, changed = () => {}, beforeOpen = () => {};
  let external = null, refreshAtmosphere = () => {}, closeTuning = () => {}, refreshHelp = () => {};
  if (unitsSelect) {
    unitsSelect.value = getUnits();
    unitsSelect.addEventListener('change', () => setUnits(unitsSelect.value));
    onUnits(units => { unitsSelect.value = units; });
  }
  const placement = document.getElementById('switch-placement');
  if (placement) {
    placement.value = getSwitchPlacement();
    placement.addEventListener('change', () => setSwitchPlacement(placement.value));
  }
  // Vehicle tuning: folded away until asked for
  const fold = document.getElementById('tuning-fold'), foldButton = document.getElementById('tuning-toggle');
  const unfold = open => { fold.hidden = !open; foldButton.setAttribute('aria-expanded', String(open)); };
  foldButton.addEventListener('click', () => unfold(fold.hidden));
  function heading() {
    const up = current === 'controls' ? (controlsFrom?.id === 'help-controls' ? 'Help' : 'Settings') : '';
    title.textContent = { tuning: 'Settings', controls: 'Controls', help: 'Help' }[current] || '';
    backButton.hidden = !up; backButton.setAttribute('aria-label', `Back to ${up}`);
  }
  // one level up: Controls → where it was opened. False at the top
  function back() {
    if (current !== 'controls') return false;
    const from = controlsFrom; show(from?.id === 'help-controls' ? 'help' : 'tuning'); from?.focus({ preventScroll: true });
    return true;
  }
  const menu = createGameMenu({
    onOpen: () => { close(); closeExternal(); beforeOpen(); },
    onChange: () => changed(),
  });
  function closeExternal() { if (external) { const previous = external; external = null; previous.close(); releaseFocus(); changed(); } }
  function close() {
    if (!current) return;
    if (current === 'controls') controlsPage?.leave();
    current = null; panel.hidden = true;
    settingsButton.setAttribute('aria-expanded', 'false'); helpButton.setAttribute('aria-expanded', 'false');
    releaseFocus(); changed();
  }
  function show(view) {
    if (!ready) return;
    closeExternal();
    if (current === view) { close(); return; }
    if (view === 'controls' && !controlsPage) { loadControls().then(() => show(view)).catch(ignoreLoadError); return; }
    if (current === 'controls') controlsPage.leave();
    if (view === 'tuning') {
      closeTuning();
      import('./sharing.js').then(m => m.preferences(more)).catch(ignoreLoadError);
    }
    menu.close(); beforeOpen(); current = view;
    if (view === 'tuning') groups.open();
    heading();
    tuning.hidden = view !== 'tuning'; help.hidden = view !== 'help'; controls.hidden = view !== 'controls'; panel.hidden = false; panel.scrollTop = 0;
    settingsButton.setAttribute('aria-expanded', String(view === 'tuning'));
    helpButton.setAttribute('aria-expanded', String(view === 'help'));
    realismToggle.checked = realism.on;
    refreshAtmosphere(); refreshHelp();
    changed(); (view === 'tuning' ? groups : closeButton).focus({ preventScroll: true });
  }
  settingsButton.addEventListener('click', () => show('tuning'));
  helpButton.addEventListener('click', () => show('help'));
  for (const id of ['settings-controls', 'help-controls']) {
    const button = document.getElementById(id);
    button.addEventListener('click', () => { controlsFrom = button; show('controls'); });
  }
  closeButton.addEventListener('click', close); backButton.addEventListener('click', back);
  addEventListener('keydown', e => {
    if (e.gameUI || !ready) return;
    if (capture) { e.gameUI = true; e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) capture(e); return; }
    if (external) {
      e.gameUI = true;
      if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); closeExternal(); return; }
      if (e.code === 'Tab') {
        const items = [...external.panel.querySelectorAll('button, input, select, [tabindex="0"]')].filter(el => !el.disabled && el.getClientRects().length);
        const first = items[0], last = items.at(-1);
        if (e.shiftKey && (document.activeElement === first || !external.panel.contains(document.activeElement))) { e.preventDefault(); last?.focus(); }
        else if (!e.shiftKey && (document.activeElement === last || !external.panel.contains(document.activeElement))) { e.preventDefault(); first?.focus(); }
      }
      return;
    }
    const editing = e.target instanceof Element && e.target.matches('input, textarea, select, [contenteditable="true"]');
    if (isKey(e, 'settings') && !editing && !(current && !shortcut(e, 'settings'))) {
      e.preventDefault(); e.stopImmediatePropagation(); if (!e.repeat) show('tuning'); return;
    }
    if (!current) return;
    if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); if (!back()) close(); return; }
    // Existing game shortcuts still work: dismiss the panel and hand the key to the game.
    if (!editing && shortcut(e, 'vehicles races map removePin reset upright home camera glider photo replay')) { close(); return; }
    e.gameUI = true; // Let controls receive the event; game listeners ignore it.
    if (e.code === 'Tab') {
      const items = [...panel.querySelectorAll('button, input, select, textarea, a[href], [tabindex="0"]')].filter(el => el.getClientRects().length && !el.disabled);
      const first = items[0], last = items.at(-1);
      if (e.shiftKey && (document.activeElement === first || !panel.contains(document.activeElement))) { e.preventDefault(); last?.focus(); }
      else if (!e.shiftKey && (document.activeElement === last || !panel.contains(document.activeElement))) { e.preventDefault(); first?.focus(); }
    }
  }, true);
  return {
    bindPad(value) { pad = value; }, bindLook(value) { look = value; },
    // what the controller moves in: this panel, the ☰ Menu or the multiplayer panel
    get panel() { return external?.panel || (menu.open ? document.getElementById('menu-panel') : panel); },
    get open() { return current !== null || external !== null || menu.open; }, close() { menu.close(); close(); closeExternal(); },
    openExternal(panel, onClose) { menu.close(); closeExternal(); close(); beforeOpen(); external = { panel, close: onClose }; changed(); },
    // Help → Play the first drive again; canStart(): free roam only
    bindFirstDrive(canStart, start) {
      const button = document.getElementById('help-first-drive');
      refreshHelp = () => { button.disabled = !canStart(); };
      button.addEventListener('click', () => { close(); start(); });
    },
    bindBuilder(builder) {
      const section = document.createElement('section');
      section.innerHTML = '<label class="set-switch"><span>Builder mode<small>Place ramps, roads and scenery.<span class="no-touch"> <kbd data-key="build"></kbd> to build or drive.</span></small></span><input type="checkbox" id="builder-enabled"></label><button type="button" class="atmo-option builder-open">Open builder</button><p class="builder-host-note" hidden>The host controls the shared layout.</p>';
      more.append(section); fillKeys(section); onKeys(() => fillKeys(section));
      const toggle = section.querySelector('input'), open = section.querySelector('button'), note = section.querySelector('p.builder-host-note');
      toggle.addEventListener('change', () => builder.setEnabled(toggle.checked));
      open.addEventListener('click', () => { close(); builder.show(); });
      builder.subscribe(() => { toggle.checked = builder.enabled; toggle.disabled = builder.readOnly; open.hidden = !builder.enabled || builder.readOnly; note.hidden = !builder.readOnly; });
    },
    // Settings → Backup; load(): the part that does it (backuppanel.js), fetched when it is first used
    bindBackup(load) {
      const section = document.createElement('section'); section.id = 'backup-content';
      section.innerHTML = `<div class="set-row"><span>Backup<small>Garage, times, settings.</small></span><div class="set-buttons"><button type="button" class="atmo-option" id="backup-save">Save a backup</button><button type="button" class="atmo-option" id="backup-load">Load a backup</button></div></div>
        <input type="file" id="backup-file" accept=".json,application/json" aria-label="Backup file" hidden><p role="status"></p>`;
      more.append(section);
      const file = section.querySelector('input'), status = section.querySelector('[role=status]');
      const use = async work => { status.textContent = ''; try { status.textContent = await work(await load()); } catch (e) { status.textContent = 'That did not load. Check your connection and try again.'; ignoreLoadError(e); } if (status.textContent) status.scrollIntoView({ block: 'nearest' }); };
      section.querySelector('#backup-save').addEventListener('click', () => use(backup => backup.save()));
      section.querySelector('#backup-load').addEventListener('click', () => { file.value = ''; file.click(); });
      file.addEventListener('change', () => { if (file.files[0]) use(backup => backup.load(file.files[0])); });
    },
    bindTuning(gui) {
      closeTuning = () => { unfold(false); gui.foldersRecursive().forEach(folder => folder.close()); };
      closeTuning();
    },
    // Settings → World (atmosphere.js): cycle on/off, jump the clock, weather, or one fixed look
    bindAtmosphere(atmosphere, presets = atmosphere.presets) {
      const cycle = document.getElementById('atmo-cycle'), options = document.getElementById('atmo-cycle-options');
      const timeRow = document.getElementById('atmo-time').parentElement, fixed = document.getElementById('atmo-fixed'), now = document.getElementById('atmo-now');
      const host = document.getElementById('atmosphere-presets');
      const weatherIcons = {
        random: 'M3 5h3c6 0 6 14 12 14h3m-3-3 3 3-3 3M3 19h3c2 0 3-2 4-4m4-6c1-2 2-4 4-4h3m-3-3 3 3-3 3',
        clear: 'M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5',
        cloudy: 'M7 18a5 5 0 0 1-.6-10 6 6 0 0 1 11.4 1A4.5 4.5 0 0 1 18 18Z',
        rain: 'M6 14a4 4 0 0 1 0-8 6 6 0 0 1 11 1 3.5 3.5 0 0 1 1 7M9 13l-3 7m8-8-4 10m8-6-2 5',
        snow: 'M12 2v20M3.3 7l17.4 10M3.3 17 20.7 7M9 4l3 3 3-3M9 20l3-3 3 3M4 10l3-1-1-3M18 18l-1-3 3-1M4 14l3 1-1 3M18 6l-1 3 3 1',
        storm: 'M6 14a4 4 0 0 1 0-8 6 6 0 0 1 11 1 3.5 3.5 0 0 1 1 7M13 10l-5 6h6l-4 6',
      };
      const option = (parent, data, value, text) => {
        const button = document.createElement('button');
        button.type = 'button'; button.className = 'atmo-option'; button.dataset[data] = value; button.textContent = text;
        if (data === 'weather') button.insertAdjacentHTML('afterbegin', `<svg class="ico" viewBox="0 0 24 24" aria-hidden="true"><path d="${weatherIcons[value]}"/></svg>`);
        parent.append(button); return button;
      };
      const times = atmosphere.phases.map(p => option(document.getElementById('atmo-time'), 'time', p.id, p.name));
      const weathers = [['random', 'Random'], ['clear', 'Clear'], ['cloudy', 'Cloudy'], ['rain', 'Rain'], ['snow', 'Snow'], ['storm', 'Storm']].map(([id, name]) => option(document.getElementById('atmo-weather'), 'weather', id, name));
      const seasons = (atmosphere.seasons || []).map(s => option(document.getElementById('atmo-season'), 'season', s.id, s.name));
      seasons.forEach(b => b.addEventListener('click', () => atmosphere.set({ season: b.dataset.season })));
      host.replaceChildren();
      const looks = [];
      for (const preset of presets) {
        const button = document.createElement('button');
        button.type = 'button'; button.className = 'atmosphere-option'; button.dataset.preset = preset.id;
        const swatch = document.createElement('span'); swatch.className = 'atmosphere-swatch'; swatch.setAttribute('aria-hidden', 'true');
        const label = document.createElement('span'); label.textContent = preset.name || preset.label || preset.id;
        button.append(swatch, label); button.addEventListener('click', () => atmosphere.setPreset(preset.id));
        looks.push(button); host.append(button);
      }
      cycle.addEventListener('change', () => atmosphere.set({ cycle: cycle.checked }));
      times.forEach(b => b.addEventListener('click', () => atmosphere.jump(b.dataset.time)));
      weathers.forEach(b => b.addEventListener('click', () => atmosphere.set({ weather: b.dataset.weather })));
      const phaseName = id => atmosphere.phases.find(p => p.id === id)?.name || '';
      refreshAtmosphere = () => {
        const s = atmosphere.settings;
        cycle.checked = s.cycle; options.hidden = !s.cycle && s.season !== 'winter'; timeRow.hidden = !s.cycle; fixed.hidden = s.cycle;   // winter has weather over a fixed look too
        now.textContent = s.cycle ? `· ${phaseName(atmosphere.phase)}${atmosphere.rain > .5 ? { snow: ', snowing', storm: ', thunderstorm' }[atmosphere.falls] || ', raining' : atmosphere.cloudy > .5 ? ', cloudy' : ''}` : '';
        times.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.time === atmosphere.phase)));
        weathers.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.weather === s.weather)));
        seasons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.season === s.season)));
        looks.forEach(b => b.setAttribute('aria-pressed', String(!s.cycle && b.dataset.preset === s.look)));
      };
      atmosphere.onChange?.(refreshAtmosphere);
      // the phase and rain move on by themselves: keep the open panel current
      setInterval(() => { if (current === 'tuning') refreshAtmosphere(); }, 1000);
      refreshAtmosphere();
    },
    refreshAtmosphere: () => refreshAtmosphere(),
    // Settings → Sound: master / engines / effects sliders (audio.js setVolumes saves them); moving one starts the sound
    bindSound(audio) {
      for (const input of document.querySelectorAll('#sound-content input[data-channel]')) {
        const channel = input.dataset.channel, out = input.nextElementSibling;
        const show = () => { out.textContent = `${input.value}%`; };
        input.value = String(Math.round((audio.volumes[channel] ?? .65) * 100)); show();
        input.addEventListener('input', () => { show(); audio.start(); audio.setVolumes({ [channel]: input.value / 100 }); });
      }
    },
    ready(onChange, onOpen) { changed = onChange; beforeOpen = onOpen; ready = true; menu.ready(); settingsButton.disabled = false; helpButton.disabled = false; },
  };
}
