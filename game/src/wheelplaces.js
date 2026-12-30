// The physics' wheel layout (car.js) and the base the car types scale (vehicletypes.js): don't move it for looks.
// Local axes: +z forward, +y up, +x = the car's left. Origin = centre of mass.
export const WHEEL_POS = [   // x, y (hub, at rest), z, front?, radius, width
  [0.98, -0.1, 1.42, true, 0.36, 0.32], [-0.98, -0.1, 1.42, true, 0.36, 0.32],
  [0.98, -0.06, -1.36, false, 0.41, 0.44], [-0.98, -0.06, -1.36, false, 0.41, 0.44],
];
