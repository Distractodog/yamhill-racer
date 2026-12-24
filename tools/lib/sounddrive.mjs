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
