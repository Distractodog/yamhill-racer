// Settings → Graphics: Auto / Low / Medium / High / Ultra buttons, one line about the chosen level, "Measure again"
// and the automatic resolution switch (graphicsapply.js).
import { LEVEL_NAMES, MODES } from './graphics.js';

const ABOUT = {
  low: 'Shorter view, no shadows.',
  medium: 'Softer shadows, a slightly shorter view.',
  high: 'Full view, shadows and detail.',
  ultra: 'The sharpest. For strong computers.',
};

export function bindGraphicsSettings(graphics, doc = globalThis.document) {
  const host = doc?.getElementById('graphics-modes'), status = doc?.getElementById('graphics-status'), again = doc?.getElementById('graphics-measure');
  const scale = doc?.getElementById('graphics-scale'), automatic = doc?.getElementById('graphics-resolution');
  if (!host) return null;
  host.replaceChildren();
  const buttons = MODES.map(mode => {
    const button = doc.createElement('button');
    button.type = 'button'; button.className = 'atmo-option'; button.dataset.graphics = mode; button.textContent = LEVEL_NAMES[mode];
    button.addEventListener('click', () => graphics.set(mode));
    host.append(button); return button;
  });
  automatic?.addEventListener('change', () => graphics.setAutoResolution(automatic.checked));
  again?.addEventListener('click', () => graphics.remeasure());
  const refresh = () => {
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.graphics === graphics.mode)));
    const name = LEVEL_NAMES[graphics.level];
    let text = `${name} is on. ${ABOUT[graphics.level]}`;
    if (graphics.mode === 'auto') text = graphics.measuring
      ? `Auto: ${name} for now. Measuring while you drive (${Math.min(5, graphics.measured).toFixed(0)} of 5 s)…`
      : graphics.auto?.lowered ? `Auto went down to ${name}, because the game stayed slow.`
      : `Auto picked ${name}${graphics.auto?.fps ? ` (${graphics.auto.fps} fps measured)` : ''}.`;
    if (scale) scale.textContent = graphics.resolutionScale < 1 ? `The 3D view is at ${Math.round(graphics.resolutionScale * 100)}% to keep it smooth.` : 'Less sharp when the game runs slowly.';
    if (status) status.textContent = text;
    if (automatic) automatic.checked = graphics.autoResolution;
    if (again) again.hidden = graphics.mode !== 'auto' || graphics.measuring;
  };
  graphics.onChange(refresh);
  // the measurement moves on by itself: keep the line current while it runs
  setInterval(() => { if (graphics.measuring) refresh(); }, 1000).unref?.();
  refresh();
  return { refresh };
}
