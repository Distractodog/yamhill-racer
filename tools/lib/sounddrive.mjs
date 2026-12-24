// The 15 s drive of the listening page (branch t3/sounds-2) that Ethan's picks were played through; revs 0 idle .. 1 redline.
// n = revs between idle (0) and redline (1), th = throttle 0..1, cut = shift cut, all at 1 kHz.
export const SECONDS = 15, RATE = 1000;
export const SHIFTS = [3.9, 5.5, 7.4], LIFT = 9.3, BRAKE = 10.3, DOWN = [10.7, 11.45, 12.15], CRUISE = 12.75;
const KEYS = [[0, 0], [2, 0], [2.25, .16], [2.7, .42], [3.3, .77], [3.9, 1], [3.99, .66], [4.7, .86], [5.5, 1], [5.59, .70], [6.5, .88], [7.4, 1],
  [7.49, .74], [8.4, .88], [9.3, .98], [9.8, .86], [10.3, .76], [10.7, .66], [10.84, .82], [11.45, .60], [11.59, .75], [12.15, .53], [12.29, .66], [12.75, .55], [15, .56]];
function curve(t) { let i = 1; while (i < KEYS.length - 1 && KEYS[i][0] < t) i++; const [a, x] = KEYS[i - 1], [b, y] = KEYS[i]; return x + (y - x) * Math.min(1, Math.max(0, (t - a) / (b - a))); }
export function sharedDrive() {
  const N = SECONDS * RATE, n = new Float32Array(N), th = new Float32Array(N), cut = new Float32Array(N); let v = 0, h = .04;
  for (let i = 0; i < N; i++) {
    const t = i / RATE; v += (curve(t + .012) - v) * .08; n[i] = Math.max(0, v);
    cut[i] = SHIFTS.some(s => t >= s && t < s + .075) ? 1 : 0;
    let want = t < 2 ? .04 : t < LIFT ? 1 : t < CRUISE ? 0 : .32;
    if (cut[i]) want = 0; if (DOWN.some(s => t >= s - .02 && t < s + .13)) want = .55;    // blips on the way down
    h += (want - h) * (want < h ? .05 : .03); th[i] = h;
  }
  return { n, th, cut };
}
// The jet clip was laid from pieces of the recording: [starts at, second in the recording, length]. Its whine there gives the revs
const PIECES = [[0, 244.8, 2.8], [2.3, 257.4, 4.8], [6.2, 274, 2.4], [7.9, 285.2, 4.7], [11.9, 317.2, 5.7]];
const WHINE = [[257.4, 1800], [262, 2350], [266, 2900], [271, 3150], [276, 3580], [283.1, 3950], [318.3, 3950], [321, 3400], [323.3, 2350]];
export function jetClip(t) {
  let p = PIECES[0]; for (const q of PIECES) if (t >= q[0] + (q[0] ? .4 : 0)) p = q;
  const s = p[1] + t - p[0]; let i = 1; while (i < WHINE.length - 1 && WHINE[i][0] < s) i++;
  const [a, x] = WHINE[i - 1], [b, y] = WHINE[i], f = x + (y - x) * Math.min(1, Math.max(0, (s - a) / (b - a)));
  return { revs: (f - 1800) / 2150, burner: s >= 284 && s < 318.3 ? 1 : 0 };
}
// The motorbike clip is the untouched recording from 14.6 s: idle, four quick revs, the slow climb. [second, rpm, throttle]
const REVS = [[14.6, 1290, 0], [15.25, 1290, 0], [15.28, 1700, 1], [15.36, 3000, 1], [15.5, 6400, 1], [15.6, 6000, 0], [15.9, 3700, 0], [16.15, 2400, 0], [16.5, 1350, 0], [17.27, 1290, 0], [17.3, 1800, 1], [17.38, 3000, 1], [17.5, 5500, 1],
  [17.56, 5900, 0], [17.8, 3900, 0], [18, 3000, 0], [18.4, 1400, 0], [18.92, 1350, 0], [18.95, 1885, 1], [19.05, 3000, 1], [19.22, 6700, 1], [19.3, 6600, 0], [19.6, 4200, 0], [19.9, 2600, 0], [20.3, 1440, 0], [20.45, 1440, .35], [20.8, 1919, .35],
  [21, 2199, .35], [21.4, 2325, .35], [22, 2817, .35], [22.4, 2773, .35], [22.8, 2932, .35], [23, 3360, .35], [23.4, 3788, .35], [23.8, 4071, .35], [24.6, 4305, .35], [26, 4271, .35], [27.25, 4481, .35], [27.3, 4450, 0], [27.6, 3004, 0],
  [27.95, 1700, 0], [28.3, 1290, 0], [28.7, 1290, 0], [28.72, 1550, 1], [28.82, 3000, 1], [28.96, 5900, 1], [29.04, 5800, 0], [29.4, 3300, 0]];
export function bikeClip(t) {
  const s = 14.6 + t; let i = 1; while (i < REVS.length - 1 && REVS[i][0] < s) i++;
  const [a, x, th] = REVS[i - 1], [b, y] = REVS[i]; return { revs: Math.max(0, (x + (y - x) * Math.min(1, Math.max(0, (s - a) / (b - a))) - 1290) / 3510), throttle: th };
}
// The recordings picked untouched on 2026-12-24, as the clips on the listening page (branch t3/sounds-3) play them: from = the
// clip's first second in the recording, idle / red = the bank's rpm (tools/make_engine_banks.py), then [second, rpm, throttle].
export const CLIPS = {
  truck: { from: 8.5, seconds: 15, idle: 760, red: 1960, keys: [[8.5, 775, 0], [11.8, 800, 0], [12, 912, 1], [12.5, 1130, 1], [12.96, 1330, 1], [14.04, 1554, 1], [15.12, 1881, 1], [16.2, 1881, 1], [17.3, 2030, 1], [17.6, 1964, 0], [18.1, 1600, 0], [18.3, 1589, 1], [19.44, 1773, 1], [20.5, 1942, 1], [21.25, 1950, 0], [21.6, 1400, 0], [23.5, 1470, 0]] },
  tank: { from: 94.6, seconds: 11.5, idle: 1235, red: 2600, keys: [[94.6, 1240, 0], [94.9, 1300, 1], [95.44, 1846, 1], [96.4, 2333, 1], [98.3, 2537, 1], [101.1, 2680, 1], [101.65, 2670, 0], [102, 2544, 0], [103, 2386, 0], [104.8, 2194, 0], [106.1, 2030, 0]] },
  dirt: { from: 9, seconds: 14.2, idle: 1180, red: 8700, keys: [[9, 5400, 1], [9.36, 7300, 1], [9.45, 7100, 0], [9.6, 6680, 0], [11.7, 2962, 0], [11.98, 3100, 1], [12.17, 5871, 0], [12.4, 5100, 1], [12.72, 7983, 0], [12.85, 7464, 1], [13.6, 8000, 1], [14.7, 8800, 1], [15.05, 9486, 1], [15.13, 9400, 0], [15.2, 8867, 0], [16.94, 4391, 0], [17.1, 5300, 0], [18.69, 3459, 0], [19.4, 1500, 0], [19.5, 1200, 0], [21.33, 1150, 1], [21.53, 4200, 0], [21.6, 3900, 1], [21.76, 5600, 1], [21.95, 5324, 1], [22.14, 5902, 1], [22.94, 3815, 1], [23.2, 3400, 1]] },
  hatch: { from: 48.4, seconds: 15, idle: 845, red: 6150, keys: [[48.4, 1700, 0], [49, 1800, 1], [49.3, 1920, 1], [50.02, 2647, 1], [50.78, 4175, 1], [51.54, 5976, 1], [52.3, 6689, 1], [52.7, 6737, 1], [52.95, 4600, 1], [53.06, 4511, 1], [53.82, 5285, 1], [54.4, 5545, 0], [54.7, 4700, 0], [55.4, 3412, 0], [56.86, 2800, 0], [58.3, 2544, 0], [58.7, 1950, .3], [59.7, 1928, 1], [60, 2514, 1], [60.66, 4008, 1], [61.42, 4919, 1], [62.18, 5591, 1], [62.7, 5938, 1], [63, 4400, 1], [63.4, 4480, 1]] },
  suv: { from: 46.5, seconds: 15, idle: 684, red: 5550, keys: [[46.5, 2050, 1], [46.65, 2111, 1], [47.1, 2516, 1], [47.7, 4052, 1], [48.3, 5598, 1], [48.6, 4400, 1], [48.75, 4354, 1], [49.5, 5208, 1], [50.1, 5964, 1], [50.4, 4350, 1], [51.3, 4725, 1], [52.5, 5371, 1], [53.7, 5941, 1], [54, 4900, 1], [54.9, 5103, 1], [56.4, 5530, 1], [58.2, 5846, 1], [58.5, 4840, 1], [61.5, 5000, 1]] },
  rally: { from: 2, seconds: 15, idle: 1390, red: 8100, keys: [[2, 8300, 0], [4.05, 8540, 0], [4.32, 7358, 0], [4.62, 6052, 0], [5.2, 7313, 0], [5.6, 6130, 0], [6.19, 5043, 0], [6.7, 5900, 0], [6.95, 5837, 0], [7.24, 4814, 0], [7.48, 4011, 0], [7.94, 3075, 0], [8.1, 3500, 1], [8.3, 5000, 1], [8.45, 6350, 1], [8.62, 6982, 1], [9.2, 5450, 1], [9.76, 5162, 1], [10.4, 5625, 1], [11.04, 6263, 1], [11.7, 6440, 1], [12, 6990, 1], [12.3, 8070, 1], [12.95, 7952, 1], [13.2, 5300, 1], [13.92, 5650, 1], [14.44, 6538, 1], [14.88, 7890, 1], [15.4, 8330, 1], [16.16, 8018, 1], [16.9, 8300, 1], [17, 7000, 1]] },
  stunt: { from: 44, seconds: 15, idle: 1430, red: 2340, keys: [[44, 1500, 0], [44.3, 1256, 1], [44.8, 1546, 1], [45.3, 1740, 1], [45.8, 1742, 0], [46.8, 1610, 0], [47.4, 1510, 0], [48.3, 1444, 0], [50.2, 1430, 0], [50.25, 1458, 1], [50.8, 1655, 1], [51.3, 1838, 1], [52.3, 1950, 1], [52.8, 2136, 1], [53.3, 2318, 1], [54.6, 2326, 1], [59, 2320, 1]] },
  heli: { from: 91.5, seconds: 14.8, idle: 72, red: 100, burner: 1, keys: [[0, 100, 1], [200, 100, 1]] },
  blackbird: { from: 61.6, seconds: 7.4, idle: 66, red: 100, burner: 1, keys: [[0, 100, 1], [200, 100, 1]] },
};
export function untouchedClip(id, t) {
  const c = CLIPS[id], K = c.keys, s = c.from + t; let i = 1; while (i < K.length - 1 && K[i][0] < s) i++;
  const [a, x, th] = K[i - 1], [b, y] = K[i]; return { revs: Math.max(0, (x + (y - x) * Math.min(1, Math.max(0, (s - a) / (b - a))) - c.idle) / (c.red - c.idle)), throttle: th, burner: c.burner || 0 };
}
// The clips picked as they follow the throttle: the page's own drive for the jumbo jet, the prop plane and the stealth jet
let levers;
export function leverClip(id, t) {
  levers ||= Object.fromEntries([['airliner', [[0, 0], [2, 0], [4, 1], [10.6, 1], [11.2, .08], [15, .08]], 1.3, 1.1], ['prop', [[0, 0], [2, 0], [2.6, 1], [8.6, 1], [9.4, .12], [11.4, .12], [12, .62], [15, .62]], .55, .5], ['stealth']].map(([id, K, up, down]) => {
    const n = [], th = [], burn = []; let v = 0, w = 0, h = 0, slew = 0, a = 0;
    for (let i = 0; i < 15000; i++) {
      const s = i / 1000;
      if (K) { let j = 1; while (j < K.length - 1 && K[j][0] < s) j++; const [p, x] = K[j - 1], [q, y] = K[j], want = x + (y - x) * Math.min(1, Math.max(0, (s - p) / (q - p))); h += (want - h) * .012; v += (want - v) / ((want > v ? up : down) * 1000); w += (v - w) / 120; n.push(w); th.push(h); burn.push(0); }
      else { const want = s < 2 ? 0 : s < 11.6 ? 1 : .12; slew += ((want - v) * (want > v ? 1.5 : 1.3) - slew) * .004; v += slew / 1000; const b = s > 7.4 && s < 11.4 ? 1 : 0; a += (b - a) * (b ? .009 : .006); n.push(Math.min(1, Math.max(0, v))); th.push(want); burn.push(a); }
    }
    return [id, { n, th, burn }];
  }));
  const d = levers[id], k = Math.min(14999, Math.max(0, Math.round(t * 1000))); return { revs: d.n[k], throttle: d.th[k], burner: d.burn[k] };
}
