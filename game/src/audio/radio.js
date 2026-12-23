// Original instrumental stations. Schedule only the next few beats, using the audio clock.
// Each pattern is in sixteenths. Chords are root MIDI note plus intervals.
const stations = [
  { name: '99.1 · Coast Range', style: 'Synthwave', bpm: 114,
    chords: [[45, 3, 7, 10], [41, 4, 7, 11], [48, 4, 7, 9], [43, 4, 7, 9]],
    kick: 'x---x---x---x---', bass: 'x-x---x-x-x---x-', lead: [2, 1, 0, 1, 3, 2, 1, 2] },
  { name: '88.7 · Mill Creek', style: 'Electric piano', bpm: 82,
    chords: [[38, 3, 7, 10], [43, 4, 7, 10], [36, 4, 7, 11], [41, 4, 7, 11]],
    kick: 'x------x--x-----', bass: 'x------x----x---', lead: [3, -1, 2, 1, -1, 0, 1, -1] },
  { name: '104.5 · Highway 18', style: 'Breakbeat', bpm: 158,
    chords: [[40, 3, 7, 10], [40, 3, 7, 10], [43, 4, 7, 9], [38, 4, 7, 10]],
    kick: 'x-----x---x----x', bass: 'x--x--x---xx---x', lead: [0, 0, -1, 2, 3, -1, 2, 1] },
];

export function createRadio(ctx, master) {
  const volume = ctx.createGain();
  volume.connect(master);
  const panel = document.createElement('div');
  panel.setAttribute('role', 'status');
  panel.style.cssText = 'position:fixed;left:50%;top:14%;transform:translateX(-50%);background:#101b2eee;color:white;padding:10px 18px;border-radius:12px;text-align:center;pointer-events:none;z-index:12;font:600 15px/1.5 system-ui;white-space:pre';
  panel.hidden = true;
  document.body.append(panel);
  let index = -1, step = 0, next = 0, bus, timer, hide;
  const drums = ['kick', 'snare', 'hat'].map((name, j) => {
    const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * [.32, .2, .08][j]), ctx.sampleRate);
    const d = b.getChannelData(0);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / ctx.sampleRate, n = Math.random() * 2 - 1;
      const hit = j === 0 ? Math.sin(310*t + 8*(1-Math.exp(-70*t))) :
        j === 1 ? .45*n + .35*Math.sin(1130*t) : .25*(n-last);
      d[i] = hit * Math.min(1, t*1200) * Math.exp(-7*i/d.length);
      last = n;
    }
    return b;
  });
  function note(midi, wave, level, duration) {
    const osc = ctx.createOscillator(), env = ctx.createGain();
    osc.type = wave;
    osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
    env.gain.setValueAtTime(0, next);
    env.gain.linearRampToValueAtTime(level, next + .009);
    env.gain.exponentialRampToValueAtTime(.0001, next + duration);
    osc.connect(env).connect(bus);
    osc.start(next); osc.stop(next + duration);
  }
  function drum(i) {
    const s = ctx.createBufferSource(); s.buffer = drums[i]; s.connect(bus); s.start(next);
  }
  function schedule() {
    const station = stations[index], tick = 15 / station.bpm;
    next = Math.max(next, ctx.currentTime);
    while (next < ctx.currentTime + .25) {
      const beat = step % 16, bar = Math.floor(step / 16);
      const chord = station.chords[bar % 4], root = chord[0];
      if (station.kick[beat] === 'x') drum(0);
      if (beat === 4 || beat === 12) drum(1);
      if (beat % 4 === 2 || (bar % 4 === 3 && beat > 12)) drum(2);
      if (station.bass[beat] === 'x') note(root + (beat === 10 ? 7 : 0), 'triangle', .64, tick*5);
      if (beat === 0 || beat === 7) {
        for (let i = 1; i < 4; i++) note(root + 12 + chord[i], 'sine', .18, tick*14);
      }
      if (!(beat % 2) && bar % 8 >= 2) {
        const degree = station.lead[(beat / 2 + (bar >= 8 ? 3 : 0)) % 8];
        if (degree >= 0) note(root + 24 + (degree ? chord[degree] : 0), index === 1 ? 'sine' : 'triangle', .25, tick*5);
      }
      step = (step + 1) % 256;
      next += tick;
    }
  }
  function pause() {
    if (!bus) return;
    clearInterval(timer);
    // The scheduler runs ahead. Resume at the first unsounded sixteenth.
    const pending = Math.max(0, Math.floor((next - ctx.currentTime) * stations[index].bpm / 15));
    step = (step - pending + 256) % 256;
    bus.gain.setTargetAtTime(0, ctx.currentTime, .007);
    const old = bus;
    setTimeout(() => old.disconnect(), 70);
    bus = null;
  }
  function play(active) {
    if (!active) panel.hidden = true;
    if (!active || index < 0) return pause();
    if (bus) return;
    bus = ctx.createGain(); bus.gain.value = .19; bus.connect(volume);
    next = ctx.currentTime + .02;
    schedule(); timer = setInterval(schedule, 90);
  }
  return {
    play,
    setVolume(v) { volume.gain.setTargetAtTime(v * v, ctx.currentTime, .025); },
    cycle(active) {
      pause();
      index = index === stations.length - 1 ? -1 : index + 1;
      step = 0;
      panel.textContent = index < 0 ? 'Radio off' : stations[index].name + '\n' + stations[index].style;
      panel.hidden = false;
      clearTimeout(hide); hide = setTimeout(() => { panel.hidden = true; }, 2400);
      play(active);
    },
  };
}
