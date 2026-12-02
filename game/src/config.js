// CINDER LOOP — a top-down desert circuit racer.
// config.js: every number that tunes the game lives here, so the track,
// the cars and the race rules can be read in one place.

export const VIEW = { width: 1280, height: 800 };

// The circuit: control points of a closed Catmull-Rom loop, in world units.
// The lap starts on the long bottom straight, sweeps through a fast right
// hander, a tight hairpin at the top, an S-section down the left side and a
// kink back onto the straight. Roughly 2,600 x 1,500 world units.
export const TRACK_POINTS = [
  [520, 1290],
  [1120, 1360],
  [1720, 1300],
  [2120, 1130],
  [2280, 850],
  [2160, 560],
  [1860, 360],
  [1400, 300],
  [1060, 430],
  [820, 280],
  [470, 360],
  [260, 660],
  [300, 1010],
  [360, 1210],
];

export const TRACK = {
  roadHalfWidth: 58,
  curbWidth: 12,
  laps: 3,
  // Progress fractions where the lap checkpoints sit. A lap only counts
  // after the car has passed every checkpoint, so cutting a corner
  // (or driving backwards) can never bank a lap.
  checkpoints: [0.25, 0.5, 0.75],
};

// Nitro pads: progress fractions along the lap where a boost pad sits,
// and which side of the centreline (-1 left, 0 centre, 1 right).
export const NITRO_PADS = [
  { at: 0.12, side: 0 },
  { at: 0.46, side: -1 },
  { at: 0.68, side: 1 },
  { at: 0.88, side: 0 },
];

export const CAR = {
  length: 36,
  width: 18,
  // Player physics, units per second.
  accel: 300,
  brake: 460,
  reverseTop: 150,
  topSpeed: 540,
  nitroTopSpeed: 690,
  grip: 2.7, // steering authority, radians per second at full lock
  offroadTopSpeed: 210,
  offroadGrip: 1.9,
  drag: 0.35, // rolling drag, 1/s
  nitroSeconds: 1.6,
};

// The field: the player plus five rivals. Each rival has its own colour,
// top speed and aggression, so the cars play differently.
export const RIVALS = [
  { name: 'VEX', color: '#e5484d', topSpeed: 522, aggression: 0.92, lateral: -26 },
  { name: 'JUNO', color: '#3e9bff', topSpeed: 530, aggression: 0.97, lateral: 24 },
  { name: 'MIRA', color: '#f5c542', topSpeed: 516, aggression: 0.88, lateral: 0 },
  { name: 'KOBO', color: '#7ee787', topSpeed: 526, aggression: 1.0, lateral: -14 },
  { name: 'SABLE', color: '#c084fc', topSpeed: 512, aggression: 0.85, lateral: 16 },
];

export const PLAYER = { name: 'YOU', color: '#ff7a1a', topSpeed: CAR.topSpeed };

export const RACE = {
  countdownSeconds: 3,
  // AI rubber-banding: rivals behind the player gain a little pace,
  // rivals ahead lose a little, so the field stays close all race.
  rubberBand: 14,
  // How far ahead of the car the AI looks when choosing its corner speed.
  lookAhead: 260,
};

export const AUDIO = {
  engineBase: 55,
  engineTop: 165,
  skidCutoff: 320,
};
