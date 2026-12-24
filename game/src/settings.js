import { realism } from './realism.js';
import { getSwitchPlacement, setSwitchPlacement } from './switchplacement.js';
import { createGameMenu } from './gamemenu.js';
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
  const physics = document.createElement('section');
  physics.innerHTML = '<h3>Physics</h3><label><input type="checkbox" id="realism-enabled"> Realistic physics</label><p>Rollovers and crashes for cars and bikes, momentum for planes. Off: the original arcade handling.</p>';
  tuning.append(physics);
  const realismToggle = physics.querySelector('input');
  realismToggle.checked = realism.on;
  realismToggle.addEventListener('change', () => realism.set(realismToggle.checked));
  createHelp(help);
  // Menu → Controls (controlspage.js), loaded when it is first opened
  const controls = document.getElementById('controls-content'), controlsButton = document.getElementById('controls-button');
  let look = null, capture = null, controlsPage = null, pad = null;             // capture: the page is waiting for a key, and gets every one
  const loadControls = lazy(async () => { controlsPage = (await import('./controlspage.js')).createControlsPage(controls, { capture: fn => { capture = fn; }, pad, look }); });
  const closeButton = document.getElementById('settings-close');
  const unitsSelect = document.getElementById('units-select');
  let current = null, ready = false, changed = () => {}, beforeOpen = () => {}, returnFocus = null;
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
  const menu = createGameMenu({
    onOpen: () => { close(); closeExternal(); beforeOpen(); },
    onChange: () => changed(),
  });
  function closeExternal() { if (external) { const previous = external; external = null; previous.close(); changed(); } }
  function close() {
    if (!current) return;
    if (current === 'controls') controlsPage?.leave();
    current = null; panel.hidden = true;
    controlsButton.setAttribute('aria-expanded', 'false'); settingsButton.setAttribute('aria-expanded', 'false'); helpButton.setAttribute('aria-expanded', 'false');
    changed(); returnFocus?.focus({ preventScroll: true });
  }
  function show(view, trigger = { tuning: settingsButton, controls: controlsButton, help: helpButton }[view]) {
    if (!ready) return;
    closeExternal();
    if (current === view) { close(); return; }
    if (view === 'controls' && !controlsPage) { loadControls().then(() => show(view, trigger)).catch(ignoreLoadError); return; }
    if (current === 'controls') controlsPage.leave();
    if (view === 'tuning') {
      closeTuning();
      import('./sharing.js').then(m => m.preferences(tuning)).catch(ignoreLoadError);
    }
    menu.close(); beforeOpen(); returnFocus = trigger?.closest('#menu-panel') ? document.getElementById('menu-button') : trigger; current = view;
    title.textContent = { tuning: 'Settings', controls: 'Controls', help: 'How to play' }[view];
    tuning.hidden = view !== 'tuning'; help.hidden = view !== 'help'; controls.hidden = view !== 'controls'; panel.classList.toggle('help', view !== 'tuning'); panel.hidden = false;
    settingsButton.setAttribute('aria-expanded', String(view === 'tuning'));
    helpButton.setAttribute('aria-expanded', String(view === 'help'));
    controlsButton.setAttribute('aria-expanded', String(view === 'controls'));
    realismToggle.checked = realism.on;
    refreshAtmosphere(); refreshHelp();
    changed(); closeButton.focus({ preventScroll: true });
  }
  settingsButton.addEventListener('click', () => show('tuning'));
  helpButton.addEventListener('click', () => show('help'));
  document.getElementById('settings-help').addEventListener('click', () => show('help'));
  controlsButton.addEventListener('click', () => show('controls'));
  for (const id of ['settings-controls', 'help-controls']) document.getElementById(id).addEventListener('click', () => show('controls'));
  closeButton.addEventListener('click', close);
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
    if (e.code === 'Escape') { e.preventDefault(); e.stopImmediatePropagation(); close(); return; }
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
    // How to play → Play the first drive again; canStart(): free roam only
    bindFirstDrive(canStart, start) {
      const button = document.getElementById('help-first-drive');
      refreshHelp = () => { button.disabled = !canStart(); };
      button.addEventListener('click', () => { close(); document.activeElement?.blur?.(); start(); });
    },
    bindBuilder(builder) {
      const section = document.createElement('section');
      section.innerHTML = '<h3>Builder</h3><label><input type="checkbox" id="builder-enabled"> Builder mode</label><p>Place your own ramps, roads and scenery. Press <kbd data-key="build"></kbd> to build or drive.</p><button type="button">Open builder</button><p class="builder-host-note" hidden>The host controls the shared layout.</p>';
      tuning.append(section); fillKeys(section); onKeys(() => fillKeys(section));
      const toggle = section.querySelector('input'), open = section.querySelector('button'), note = section.querySelector('p.builder-host-note');
      toggle.addEventListener('change', () => builder.setEnabled(toggle.checked));
      open.addEventListener('click', () => { close(); builder.show(); });
      builder.subscribe(() => { toggle.checked = builder.enabled; toggle.disabled = builder.readOnly; open.disabled = !builder.enabled || builder.readOnly; note.hidden = !builder.readOnly; });
    },
    // Settings → Backup; load(): the part that does it (backuppanel.js), fetched when it is first used
    bindBackup(load) {
      const section = document.createElement('section'); section.id = 'backup-content';
      section.innerHTML = `<h3>Backup</h3><p>Your garage, best times, medals, layouts and settings are saved in this browser. Keep a copy in a file, or move them to another computer.</p>
        <div class="atmo-seg"><button type="button" class="atmo-option" id="backup-save">Save a backup</button><button type="button" class="atmo-option" id="backup-load">Load a backup</button></div>
        <input type="file" id="backup-file" accept=".json,application/json" aria-label="Backup file" hidden><p role="status"></p>`;
      tuning.append(section);
      const file = section.querySelector('input'), status = section.querySelector('[role=status]');
      const use = async work => { status.textContent = ''; try { status.textContent = await work(await load()); } catch (e) { status.textContent = 'That did not load. Check your connection and try again.'; ignoreLoadError(e); } if (status.textContent) status.scrollIntoView({ block: 'nearest' }); };
      section.querySelector('#backup-save').addEventListener('click', () => use(backup => backup.save()));
      section.querySelector('#backup-load').addEventListener('click', () => { file.value = ''; file.click(); });
      file.addEventListener('change', () => { if (file.files[0]) use(backup => backup.load(file.files[0])); });
    },
    bindTuning(gui) {
      closeTuning = () => gui.foldersRecursive().forEach(folder => folder.close());
      closeTuning();
    },
    // Settings → Time of day & weather (atmosphere.js): cycle on/off, jump the clock, weather, or one fixed look
    bindAtmosphere(atmosphere, presets = atmosphere.presets) {
      const cycle = document.getElementById('atmo-cycle'), options = document.getElementById('atmo-cycle-options');
      const timeRow = document.getElementById('atmo-time').parentElement, fixed = document.getElementById('atmo-fixed'), now = document.getElementById('atmo-now');
      const host = document.getElementById('atmosphere-presets');
      const option = (parent, data, value, text) => {
        const button = document.createElement('button');
        button.type = 'button'; button.className = 'atmo-option'; button.dataset[data] = value; button.textContent = text;
        parent.append(button); return button;
      };
      const times = atmosphere.phases.map(p => option(document.getElementById('atmo-time'), 'time', p.id, p.name));
      const weathers = [['random', 'Random'], ['clear', 'Always clear'], ['rain', 'Always rain'], ['snow', 'Snow'], ['storm', 'Thunderstorm']].map(([id, name]) => option(document.getElementById('atmo-weather'), 'weather', id, name));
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
        now.textContent = s.cycle ? `· ${phaseName(atmosphere.phase)}${atmosphere.rain > .5 ? { snow: ', snowing', storm: ', thunderstorm' }[atmosphere.falls] || ', raining' : ''}` : '';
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
    ready(onChange, onOpen) { changed = onChange; beforeOpen = onOpen; ready = true; menu.ready(); settingsButton.disabled = false; helpButton.disabled = false; controlsButton.disabled = false; },
  };
}
