// Real recordings for the engines that had only made-in-code sound (sources, licences: assets/audio/CREDITS.md; cuts:
// recordings/field.json). Kept apart from recordedengines.js, which tools/make_recorded_engines.py rewrites.
// Piston sets: rpm = the recorded engine's own speed. Jet sets: 0 idle, 1 power, 2 afterburner.
export const FIELD_ENGINES = {
  sports: [
    { file: 'recordings/sports_854.wav', rpm: 854, bytes: 86944 },
    { file: 'recordings/sports_1594.wav', rpm: 1594, bytes: 53088 },
    { file: 'recordings/sports_2476.wav', rpm: 2476, bytes: 52966 },
    { file: 'recordings/sports_4054.wav', rpm: 4054, bytes: 70534 },
  ],
  dirt: [
    { file: 'recordings/dirt_3430.wav', rpm: 3430, bytes: 89406 },
    { file: 'recordings/dirt_4854.wav', rpm: 4854, bytes: 80724 },
    { file: 'recordings/dirt_7697.wav', rpm: 7697, bytes: 70176 },
    { file: 'recordings/dirt_9131.wav', rpm: 9131, bytes: 81826 },
  ],
  sport: [
    { file: 'recordings/sport_2647.wav', rpm: 2647, bytes: 100124 },
    { file: 'recordings/sport_3964.wav', rpm: 3964, bytes: 109504 },
    { file: 'recordings/sport_5269.wav', rpm: 5269, bytes: 52390 },
  ],
  truck: [
    { file: 'recordings/truck_991.wav', rpm: 991, bytes: 106802 },
    { file: 'recordings/truck_1167.wav', rpm: 1167, bytes: 81634 },
    { file: 'recordings/truck_1504.wav', rpm: 1504, bytes: 112654 },
    { file: 'recordings/truck_1671.wav', rpm: 1671, bytes: 109300 },
  ],
  stunt: [
    { file: 'recordings/stunt_1133.wav', rpm: 1133, bytes: 102952 },
    { file: 'recordings/stunt_1374.wav', rpm: 1374, bytes: 107892 },
    { file: 'recordings/stunt_1763.wav', rpm: 1763, bytes: 114106 },
    { file: 'recordings/stunt_2332.wav', rpm: 2332, bytes: 113512 },
  ],
  jet: [
    { file: 'recordings/jet_idle.wav', rpm: 0, bytes: 202902 },
    { file: 'recordings/jet_power.wav', rpm: 1, bytes: 187820 },
    { file: 'recordings/jet_burner.wav', rpm: 2, bytes: 202902 },
  ],
  airliner: [
    { file: 'recordings/airliner_idle.wav', rpm: 0, bytes: 202902 },
    { file: 'recordings/airliner_power.wav', rpm: 1, bytes: 202902 },
  ],
};
