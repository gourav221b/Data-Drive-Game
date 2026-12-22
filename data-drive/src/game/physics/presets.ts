export type PresetId = 'arcade' | 'sport' | 'sim';

/** Every field here changes a real physics parameter. */
export interface HandlingPreset {
  id: PresetId;
  label: string;
  blurb: string;
  mass: number;
  /** Friction-circle coefficient per axle. */
  frictionFront: number;
  frictionRear: number;
  /** How hard the tyre cancels sideways motion (0..1). */
  sideStiffness: number;
  /** Rear tyre values while drifting. */
  driftFriction: number;
  driftStiffness: number;
  /** How much of the slide is held for you while you stay on the throttle. */
  driftSustain: number;
  suspensionStiffness: number;
  dampCompression: number;
  dampRelaxation: number;
  torqueScale: number;
  /** Share of engine force sent to the front axle. */
  frontTorque: number;
  /** Target braking deceleration, m/s². */
  brakeDecel: number;
  /** Keyboard steering is limited so full lock asks for about this much grip. */
  steerLatAccel: number;
  maxSteer: number;
  steerRate: number;
  steerReturn: number;
  counterSteer: number;
  /** Stability control strength (1/s). */
  yawAssist: number;
  airAssist: number;
  downforce: number;
  /** Lever arm (m) used to turn cornering force into body roll. */
  bodyRoll: number;
}

export const PRESETS: Record<PresetId, HandlingPreset> = {
  arcade: {
    id: 'arcade',
    label: 'Arcade',
    blurb: 'Big grip, AWD, stability and counter-steer help',
    mass: 1250,
    frictionFront: 1.85,
    frictionRear: 2.0,
    sideStiffness: 0.9,
    driftFriction: 1.1,
    driftStiffness: 0.34,
    driftSustain: 0.8,
    suspensionStiffness: 30,
    dampCompression: 2.5,
    dampRelaxation: 3.6,
    torqueScale: 1.05,
    frontTorque: 0.4,
    brakeDecel: 14,
    steerLatAccel: 17,
    maxSteer: 0.6,
    steerRate: 3.6,
    steerReturn: 6,
    counterSteer: 0.75,
    yawAssist: 3.2,
    airAssist: 1,
    downforce: 1.6,
    bodyRoll: 0.3,
  },
  sport: {
    id: 'sport',
    label: 'Sport',
    blurb: 'Rear-biased, lighter assists, happy to slide',
    mass: 1250,
    frictionFront: 1.55,
    frictionRear: 1.63,
    sideStiffness: 0.75,
    driftFriction: 0.98,
    driftStiffness: 0.28,
    driftSustain: 0.75,
    suspensionStiffness: 28,
    dampCompression: 2.4,
    dampRelaxation: 3.4,
    torqueScale: 1,
    frontTorque: 0.15,
    brakeDecel: 12.5,
    steerLatAccel: 15,
    maxSteer: 0.6,
    steerRate: 3.2,
    steerReturn: 5.5,
    counterSteer: 0.5,
    yawAssist: 1.6,
    airAssist: 0.6,
    downforce: 1.2,
    bodyRoll: 0.34,
  },
  sim: {
    id: 'sim',
    label: 'Simulation',
    blurb: 'RWD, no assists. Brake before the corner',
    mass: 1300,
    frictionFront: 1.22,
    frictionRear: 1.27,
    sideStiffness: 0.55,
    driftFriction: 0.86,
    driftStiffness: 0.32,
    driftSustain: 0,
    suspensionStiffness: 26,
    dampCompression: 2.2,
    dampRelaxation: 3.2,
    torqueScale: 1,
    frontTorque: 0,
    brakeDecel: 11,
    steerLatAccel: 12.5,
    maxSteer: 0.58,
    steerRate: 2.8,
    steerReturn: 4.5,
    counterSteer: 0,
    yawAssist: 0,
    airAssist: 0,
    downforce: 0.8,
    bodyRoll: 0.36,
  },
};
