// Short damped tones with a quiet mechanical attack. No oscillator left
// running between presses. The same cue is shared across panels and races.
const cues = {
  select: [690, .074, .056], back: [435, .085, .052], toggle: [840, .053, .044],
  count: [517, .19, .14], go: [1034, .38, .15], gate: [775, .125, .097],
  finish: [930, .2, .124], result: [1395, .42, .12],
};
const sounds = new WeakMap();

export function playCue(ctx, out, name) {
  if (!ctx || !out || !Object.hasOwn(cues, name)) return;
  let bank = sounds.get(ctx);
  if (!bank) { bank = new Map(); sounds.set(ctx, bank); }
  let buffer = bank.get(name);
  if (!buffer) {
    const [hz, length, gain] = cues[name], rate = ctx.sampleRate;
    buffer = ctx.createBuffer(1, Math.ceil(rate * length), rate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      const t = i / rate, u = t / length, phase = 2 * Math.PI * hz * t + .43 * (1 - Math.exp(-170 * t));
      const env = Math.min(1, t * 500, (length - t) * 250);
      data[i] = gain * env * (Math.sin(phase) * Math.exp(-4.9 * u)
        + .28 * Math.sin(phase * 2.004) * Math.exp(-9 * u)
        + .22 * Math.sin(phase * .5) * Math.exp(-12 * u)
        + .32 * (Math.random() * 2 - 1) * Math.exp(-240 * t));
    }
    bank.set(name, buffer);
  }
  const src = ctx.createBufferSource();
  src.buffer = buffer; src.connect(out); src.onended = () => src.disconnect(); src.start();
}

// Delegation covers controls created after boot, including keyboard clicks.
// Driving controls have their own feedback. Never tick on drag or pointer hover.
export function bindMenuSounds(doc, audio) {
  const play = e => {
    if (doc.hidden || doc.body.classList.contains('stage-open')) return;
    const button = e.target.closest?.('button, [role="button"], [role="tab"], select, input');
    if (!button || button.disabled || button.closest('#touch-controls, [aria-disabled="true"]')) return;
    if (e.type === 'change') {
      if (button.matches('select, input[type="checkbox"], input[type="radio"]')) audio.menu('toggle');
    } else if (!button.matches('select, input')) {
      const id = button.id + ' ' + (button.getAttribute('aria-label') || '');
      audio.menu(/back|cancel|close/i.test(id) || button.getAttribute('aria-expanded') === 'true' ? 'back' : 'select');
    }
  };
  doc.addEventListener('click', play, true);
  doc.addEventListener('change', play, true);
  return () => { doc.removeEventListener('click', play, true); doc.removeEventListener('change', play, true); };
}
