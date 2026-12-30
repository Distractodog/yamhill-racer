// The car's own settings (Settings → Driving starts from these); vehicletypes.js lays the types over them.
export const TUNING_DEFAULTS = {
  accel: 30,              // m/s² from standstill (was 17 before 2026-11-11)
  topSpeed: 1000,         // km/h, real flat-out top on asphalt (was ~232, then 600, on 2026-11-11 – for fun)
  brakeDecel: 60,         // m/s² (was 32 before 2026-11-11)
  steerLock: 0.6,         // rad, low-speed wheel angle
  steerRate: 7,           // how fast steering winds on (1/s)
  cornerGrip: 30,         // m/s² of sideways grip (≈3 g) – sets how tight you turn at speed
  turnResponse: 18,       // how quickly the car's rotation follows the steering (1/s)
  gripAlign: 16,          // how quickly the car stops sliding when not drifting (1/s)
  driftAlign: 2.4,        // the same while drifting – lower = wider drifts
  driftTurn: 1.0,         // how fast the car rotates while drifting (rad/s at full steer)
  driftMaxAngle: 50,      // degrees – the slide never gets wider than this
  driftSpeedLoss: 0.22,   // speed scrubbed per second at full sideways
  driftBoost: 3,          // m/s² extra push while drifting on throttle
  springK: 60000,
  damping: 5600,
  restLength: 0.42,
  snap: 70,               // m/s² pull back to the ground when a crest would lift you off
  downforce: 0.004,       // extra load per (m/s)²
  gravity: 24,
  airControl: 2.6,
  airStabilize: 2.5,
  skimSpeed: 85,          // km/h – faster than this you skip across water, slower you sink in
};
