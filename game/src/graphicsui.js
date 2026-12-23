// Settings → Graphics: Auto / Low / Medium / High / Ultra buttons, a status line, what each level does, "Measure again"
// and the automatic resolution switch (graphicsapply.js).
import { LEVEL_NAMES, MODES } from './graphics.js';

const ABOUT = {
  auto: 'Measures how smooth your first 5 seconds of driving are, then picks Low, Medium or High.',
  low: 'Shorter view, no shadows, fewer far trees and street objects, still water. For slow computers.',
  medium: 'A little shorter view, softer shadows and a slightly less sharp picture than High.',
  high: 'Full view distance, shadows and detail.',
  ultra: 'Sharper picture and shadows, and trees, buildings and street objects stay detailed further away. For strong computers. Auto never picks it.',
};

export function bindGraphicsSettings(graphics, doc = globalThis.document) {
  const host = doc?.getElementById('graphics-modes'), status = doc?.getElementById('graphics-status'), again = doc?.getElementById('graphics-measure');
  const about = doc?.getElementById('graphics-about'), automatic = doc?.getElementById('graphics-resolution');
  if (!host) return null;
  host.replaceChildren();
  const buttons = MODES.map(mode => {
    const button = doc.createElement('button');
    button.type = 'button'; button.className = 'atmo-option'; button.dataset.graphics = mode; button.textContent = LEVEL_NAMES[mode];
    button.addEventListener('click', () => graphics.set(mode));
    host.append(button); return button;
  });
  about?.replaceChildren(...MODES.flatMap(mode => {
    const name = doc.createElement('dt'), text = doc.createElement('dd');
    name.textContent = LEVEL_NAMES[mode]; text.textContent = ABOUT[mode]; return [name, text];
  }));
  automatic?.addEventListener('change', () => graphics.setAutoResolution(automatic.checked));
  again?.addEventListener('click', () => graphics.remeasure());
  const refresh = () => {
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.graphics === graphics.mode)));
    const name = LEVEL_NAMES[graphics.level];
    let text = `${name} is on.`;
    if (graphics.mode === 'auto') text = graphics.measuring
      ? `Auto: ${name} for now. Measuring while you drive (${Math.min(5, graphics.measured).toFixed(0)} of 5 s)…`
      : `Auto picked ${name}${graphics.auto?.fps ? ` (${graphics.auto.fps} fps measured)` : ''}.`;
    if (graphics.resolutionScale < 1) text += ` The 3D view is at ${Math.round(graphics.resolutionScale * 100)}% resolution to keep it smooth.`;
    if (status) status.textContent = text;
    if (automatic) automatic.checked = graphics.autoResolution;
    if (again) again.hidden = graphics.mode === 'auto' && graphics.measuring;
  };
  graphics.onChange(refresh);
  // the measurement moves on by itself: keep the line current while it runs
  setInterval(() => { if (graphics.measuring) refresh(); }, 1000).unref?.();
  refresh();
  return { refresh };
}
