// Shared mono buffers. Irregular raindrops and scattered stones retain their
// own decays when another one strikes. The long beds start at random offsets.
export function fillEffect(data, rate, name) {
  const tau = Math.PI * 2;
  let seed = 17;
  const random = () => { seed = (1664525 * seed + 1013904223) >>> 0; return seed / 4294967296; };
  if (name === 'pebbles' || name === 'drops') {
    const rain = name === 'drops';
    for (let at = 0; at < data.length; at += 1 + Math.floor(-Math.log(1 - random()) * rate / (rain ? 62 : 38))) {
      const size = .3 + .7 * random(), decay = (rain ? .008 : .003) * size;
      const f = (rain ? 580 : 1350) / size, level = size ** 3 * (.18 + .42 * random());
      for (let k = 0; k < rate * decay * 6; k++) {
        const t = k / rate;
        data[(at + k) % data.length] += level * Math.min(1, t * 4000) * Math.exp(-t / decay) *
          (.54 * Math.sin(tau * f * t) + .28 * Math.sin(tau * f * 2.37 * t) + random() - .5);
      }
    }
    return;
  }
  let low = 0, body = 0, gust = 0;
  const air = 1 - Math.exp(-3800 / rate), slow = 1 - Math.exp(-680 / rate);
  for (let i = 0; i < data.length; i++) {
    const t = i / rate, n = 2 * random() - 1;
    low += air * (n - low); body += slow * (n - body);
    const edge = Math.min(1, i / (rate * .001), (data.length - i - 1) / (rate * .01));
    if (name === 'noise') {
      gust += (n - gust) * 36 / rate;
      data[i] = n * Math.min(1, Math.max(.35, .74 + 4 * gust));
    } else if (name === 'splash') {
      const foam = Math.min(1, t * 12) * Math.exp(-3.7 * t);
      data[i] = edge * ((1.8 * body + .58 * low) * Math.min(1, t * 60) * Math.exp(-8 * t) + (.25 * n + 1.22 * low) * foam);
    } else if (name === 'landing') {
      // Compression and the softer rebound, with a little suspension rattle.
      const bounce = Math.max(0, t - .112);
      data[i] = edge * ((1.9 * body + .39 * Math.sin(tau * 62 * t)) * Math.min(1, t * 125) * Math.exp(-19 * t)
        + Math.min(1, bounce * 130) * (.68 * low + .17 * Math.sin(tau * 84 * bounce)) * Math.exp(-23 * bounce));
    } else if (name === 'metal') {
      data[i] = edge * (.42 * n * Math.exp(-42 * t) + .17 * Math.sin(2340 * t) * Math.exp(-17 * t)
        + .14 * Math.sin(3841 * t) * Math.exp(-24 * t) + .1 * Math.sin(7910 * t) * Math.exp(-30 * t));
    } else {
      const shift = name === 'shift', f = shift ? 128 : 78;
      const tail = Math.max(0, t - .088);
      data[i] = edge * ((low * 1.15 + .57 * Math.sin(tau * f * t + 1.8 * (1 - Math.exp(-105 * t))))
        * Math.exp(-t * (shift ? 65 : 22)) + (shift ? 0 : Math.min(1, tail * 300) * Math.exp(-tail * 25)
        * (.19 * Math.sin(540 * tail) + .59 * low)));
    }
  }
  if (name === 'splash') {
    // Rising, short-lived bubble resonances behind the initial sheet of water.
    for (let j = 0; j < 290; j++) {
      const at = Math.floor(rate * (.02 + .74 * random() ** 1.4)), f = 220 + 1650 * random() ** 2;
      for (let i = at; i < Math.min(data.length, at + rate * .062); i++) {
        const t = (i - at) / rate;
        data[i] += .16 * (1 - at / data.length) * Math.min(1, t * 700) * Math.sin(tau * t * f * (1 + t * 6)) * Math.exp(-t * 112);
      }
    }
  }
}
