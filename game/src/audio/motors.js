// Pressure pulses beneath the recordings. Each stroke excites the same two pipe
// resonances, so those stay put as the harmonics sweep past. The order in each
// row is the strength of successive firings at the near exhaust (two banks).
// Hz at idle and redline, exhaust and intake resonances, level, firing pattern.
const even = [1, .83, .94, .78];
const motors = {
  formula: [232, 635, 318, 1360, .46, [1, .65, .85, .62, .92, .6]],
  race: [66, 625, 310, 1110, .31, [1, .48, .86, .43, .98, .59, .84, .53]],
  sports: [66, 413, 205, 845, .41, [1, .59, .88, .67, .94, .57]],
  muscle: [46, 370, 151, 610, .37, [1, .42, .82, .9, .38, .87, .4, .44]],
  classic: [46, 315, 106, 480, .41, [1, .22, .72, .91, .3, .87, .26, .19]],
  rally: [46, 270, 183, 770, .33, [1, .74, .89, .6]],
  truck: [38, 98, 105, 412, .48, [1, .55, .98, .61, .92, .65]],
  tank: [62, 130, 96, 360, .39, [1, .44, .89, .76, .48, .69]],
  dirt: [20, 145, 209, 680, .41, [1]],
  sport: [129, 480, 315, 1200, .42, even],
  prop: [38, 79, 105, 315, .28, [1, .86]],
  stunt: [95, 156, 146, 410, .4, [1, .84, .74]],
  heli: [18.9, 26.3, 78, 202, .91, [1, .28, .91, .23]],
};

// Damped bandpass. A stroke has a short attack followed by a longer tail.
class Pipe {
  constructor(hz, q, rate) {
    const w = 2 * Math.PI * hz / rate, a = Math.sin(w) / (2 * q);
    this.b = a / (1 + a); this.c = 2 * Math.cos(w) / (1 + a); this.d = (a - 1) / (a + 1);
    this.i = this.j = this.u = this.v = 0;
  }
  ring(x) {
    const y = this.b * (x - this.j) + this.c * this.u + this.d * this.v;
    this.j = this.i; this.i = x; this.v = this.u; this.u = y;
    return y;
  }
}

export class Motor {
  constructor(id, rate, random) {
    this.id = id; this.rate = rate; this.random = random;
    const m = motors[id];
    if (m) {
      this.hz = m[0]; this.range = m[1] - m[0]; this.level = m[4]; this.order = m[5];
      this.body = new Pipe(m[2], 1, rate); this.edge = new Pipe(m[3], 1.45, rate);
      this.decay = Math.exp(-m[2] * 5 / rate);
    } else {
      this.body = new Pipe(id === 'blackbird' ? 56 : id === 'airliner' ? 110 : 80, .77, rate);
      this.edge = new Pipe(id === 'ship' ? 316 : 260, 1.2, rate);
    }
    this.wash = id === 'airliner' ? .84 : id === 'blackbird' ? .45 : id === 'ship' ? .6 : id === 'stealth' ? .68 : 1.12;
    this.bark = id === 'truck' || id === 'classic' || id === 'muscle' || id === 'tank';
    this.fan = id === 'heli'; this.turbo = id === 'rally';
    if (this.turbo) this.compressor = new Pipe(2160, 4, rate);
    this.fuel = 0;
    this.overrun = id === 'sports' || id === 'race' || id === 'formula' || id === 'muscle' || id === 'classic';
    // Twin electric drives share a soft, rising whine with a small speed offset.
    this.electric = id === 'ship';
    this.spool = 0;
    this.fast = 1 - Math.exp(-90 / rate); this.slow = 1 - Math.exp(-6 / rate);
    this.popFall = Math.exp(-58 / rate);
    this.phase = this.index = this.pressure = this.gas = this.load = this.boost = this.vent = this.pop = this.left = this.delay = 0;
    this.next = 1;
  }
  step(n, th, burner, cut) {
    const r = this.random, w = 2 * r() - 1;
    this.load += (th - this.load) * this.fast;
    if (!this.order) {
      // The turbine recordings carry the compressor whine. Mix in the lower
      // broadband jet wash, opening the nozzle as the burner lights.
      const roar = this.body.ring(w) * 1.4 + this.edge.ring(w) * .44;
      if (this.electric) {
        this.spool += (122 + n * 308) / this.rate;
        if (this.spool >= 100) this.spool -= 100;
        const p = this.spool * 2 * Math.PI;
        return roar * this.wash + (.017 + .04 * n) * (Math.sin(p) + .57 * Math.sin(p * 1.02) + .32 * Math.sin(p * 3));
      }
      return roar * this.wash * (1 + .1 * burner);
    }
    const hz = this.hz + this.range * n;
    this.phase += hz / this.rate;
    if (this.phase >= this.next) {
      this.phase -= this.next;
      const rough = (this.id === 'classic' ? .12 : .045) / (1 + 15 * n);
      this.next = 1 + w * rough;
      this.pressure = this.order[this.index] * (.84 + .32 * r());
      this.index = (this.index + 1) % this.order.length;
    }
    this.pressure *= this.decay;
    this.gas += (this.pressure - this.gas) * (1 - this.decay) * 4;
    const gas = this.gas * (1 + w * (this.fan ? 2.1 : this.bark ? .81 : .58));
    let extra = 0;
    // Unburnt fuel on a fast lift. Spend the small charge only once,
    // with a much shorter report when ignition is cut between gears.
    if (this.overrun) {
      if (th > .65) this.fuel += (n - this.fuel) * this.slow;
      else if (th < .22 && this.fuel > .48) {
        this.left = cut < .96 ? 1 : 3;
        this.delay = .009 * this.rate;
        this.boost = this.fuel * (this.left === 1 ? .16 : .28);
        this.fuel = 0;
      }
      if (this.left && --this.delay <= 0) {
        this.left--; this.pop = this.boost; this.boost *= .65;
        this.delay = (.035 + r() * .075) * this.rate;
      }
      this.pop *= this.popFall;
      extra = this.pop * (.54 * w + .4 * this.gas);
    }
    if (this.turbo) {
      // Release the stored pressure once per lift. A shift vents less than
      // closing the throttle completely. Spaced impulses ring in the pipe.
      if (th < .24 && this.boost > .36 && this.load > .16) {
        this.vent = this.boost * (cut < .9 ? .3 : 1);
        this.left = cut < .9 ? 1 : 3; this.delay = .018 * this.rate;
        this.fuel = this.vent; this.boost = 0;
      }
      this.boost += (n * th - this.boost) * this.slow;
      this.vent *= 1 - this.slow;
      if (this.left && --this.delay <= 0) {
        this.pop = (.65 + .35 * r()) * this.fuel; this.fuel *= .76; this.left--; this.delay = (.045 + .075 * r()) * this.rate;
      }
      this.pop *= this.popFall;
      extra = this.pop * (w * 1.55 + this.gas) + this.compressor.ring(w) * (this.vent * 1.25 + this.boost * .085);
    }
    const drive = this.fan ? .94 + .14 * burner : .64 + .36 * this.load;
    return this.level * drive * (this.body.ring(gas + 4 * extra) + (.35 + .48 * this.load) * this.edge.ring((this.bark ? 1.9 * gas : gas) + 2 * extra)) + extra;
  }
}
