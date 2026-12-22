/**
 * The car. A dynamic Rapier rigid body plus Rapier's raycast vehicle
 * controller. Nothing here sets position or rotation except `reset()`; all
 * motion comes from suspension, tyre and engine forces.
 */
import RAPIER from '@dimforge/rapier3d-compat';
import { Quaternion, Vector3 } from 'three';
import { clamp, damp, lerp, moveToward } from '../util';
import type { HandlingPreset } from './presets';

export const CAR = {
  wheelRadius: 0.36,
  restLength: 0.35,
  travel: 0.2,
  frontZ: 1.36,
  rearZ: -1.3,
  halfTrack: 0.83,
  connectionY: 0.05,
};
const WHEELBASE = CAR.frontZ - CAR.rearZ;

const GEARS = [3.2, 2.2, 1.65, 1.3, 1.06, 0.9];
const REVERSE_RATIO = 3.0;
const FINAL_DRIVE = 3.9;
export const IDLE_RPM = 950;
export const REDLINE_RPM = 7800;
const TORQUE: [number, number][] = [
  [0, 260],
  [1500, 310],
  [3000, 390],
  [4500, 430],
  [6000, 420],
  [7200, 370],
  [7800, 320],
  [8600, 0],
];

function torqueAt(rpm: number) {
  for (let i = 1; i < TORQUE.length; i++) {
    if (rpm <= TORQUE[i][0]) {
      const [r0, t0] = TORQUE[i - 1];
      const [r1, t1] = TORQUE[i];
      return lerp(t0, t1, (rpm - r0) / (r1 - r0));
    }
  }
  return 0;
}

export type Surface = 'asphalt' | 'gravel' | 'grass';
const SURFACE_GRIP: Record<Surface, number> = { asphalt: 1, gravel: 0.82, grass: 0.62 };

export interface VehicleInput {
  throttle: number;
  brake: number;
  /** -1 (right) .. +1 (left) */
  steer: number;
  handbrake: boolean;
}

export interface WheelState {
  contact: boolean;
  suspension: number;
  rotation: number;
  steering: number;
  point: Vector3;
  /** Sideways speed of the contact patch, m/s. */
  slip: number;
  surface: Surface;
}

export type SurfaceLookup = (collider: RAPIER.Collider, x: number, z: number) => Surface;

export class Vehicle {
  readonly body: RAPIER.RigidBody;
  readonly controller: RAPIER.DynamicRayCastVehicleController;
  preset: HandlingPreset;
  readonly input: VehicleInput = { throttle: 0, brake: 0, steer: 0, handbrake: false };
  readonly wheels: WheelState[];

  gear = 1;
  rpm = IDLE_RPM;
  /** Signed forward speed, m/s. */
  speed = 0;
  steerAngle = 0;
  drift = 0;
  slipAngle = 0;
  grounded = 0;
  /** Velocity change from the last collision, m/s (0 when none). */
  impact = 0;
  braking = false;
  shiftedThisStep = false;

  private steerValue = 0;
  private shiftTimer = 0;
  private sinceShift = 1;
  private reverseHold = 0;
  private handbrakeHeld = 0;

  private readonly q = new Quaternion();
  private readonly fwd = new Vector3();
  private readonly left = new Vector3();
  private readonly up = new Vector3();
  private readonly vel = new Vector3();
  private readonly preVel = new Vector3();
  private readonly tmp = new Vector3();
  /** Average surface normal under the wheels (world up when airborne). */
  private readonly groundNormal = new Vector3(0, 1, 0);

  constructor(
    private readonly world: RAPIER.World,
    preset: HandlingPreset,
    private readonly surfaceAt: SurfaceLookup,
  ) {
    this.preset = preset;
    this.body = world.createRigidBody(
      RAPIER.RigidBodyDesc.dynamic().setCanSleep(false).setCcdEnabled(true),
    );
    // Colliders carry no mass; mass, centre of gravity and inertia are explicit.
    world.createCollider(
      RAPIER.ColliderDesc.roundCuboid(0.84, 0.18, 2.04, 0.1)
        .setTranslation(0, 0.02, 0)
        .setDensity(0)
        .setFriction(0.3)
        .setRestitution(0.15),
      this.body,
    );
    world.createCollider(
      RAPIER.ColliderDesc.roundCuboid(0.6, 0.14, 0.75, 0.1)
        .setTranslation(0, 0.44, -0.3)
        .setDensity(0)
        .setFriction(0.3),
      this.body,
    );

    this.controller = world.createVehicleController(this.body);
    this.controller.indexUpAxis = 1;
    this.controller.setIndexForwardAxis = 2;
    const layout: [number, number][] = [
      [CAR.halfTrack, CAR.frontZ], // front left
      [-CAR.halfTrack, CAR.frontZ], // front right
      [CAR.halfTrack, CAR.rearZ], // rear left
      [-CAR.halfTrack, CAR.rearZ], // rear right
    ];
    for (const [x, z] of layout) {
      this.controller.addWheel(
        { x, y: CAR.connectionY, z },
        { x: 0, y: -1, z: 0 },
        { x: -1, y: 0, z: 0 },
        CAR.restLength,
        CAR.wheelRadius,
      );
    }
    this.wheels = layout.map(() => ({
      contact: false,
      suspension: CAR.restLength,
      rotation: 0,
      steering: 0,
      point: new Vector3(),
      slip: 0,
      surface: 'asphalt' as Surface,
    }));
    this.setPreset(preset);
  }

  setPreset(preset: HandlingPreset) {
    this.preset = preset;
    const m = preset.mass;
    this.body.setAdditionalMassProperties(
      m,
      { x: 0, y: -0.22, z: 0.04 },
      { x: m * 1.75, y: m * 1.95, z: m * 0.62 },
      { x: 0, y: 0, z: 0, w: 1 },
      true,
    );
    this.body.recomputeMassPropertiesFromColliders();
    for (let i = 0; i < 4; i++) {
      this.controller.setWheelSuspensionStiffness(i, preset.suspensionStiffness);
      this.controller.setWheelSuspensionCompression(i, preset.dampCompression);
      this.controller.setWheelSuspensionRelaxation(i, preset.dampRelaxation);
      this.controller.setWheelMaxSuspensionTravel(i, CAR.travel);
      this.controller.setWheelMaxSuspensionForce(i, m * 9.81 * 1.3);
    }
  }

  private shift(dir: 1 | -1) {
    this.gear += dir;
    this.shiftTimer = dir > 0 ? 0.14 : 0.08;
    this.sinceShift = 0;
    this.shiftedThisStep = true;
  }

  /** Call before `world.step()`. */
  step(dt: number) {
    const p = this.preset;
    const body = this.body;
    const ctl = this.controller;
    const { throttle, brake, steer, handbrake } = this.input;

    const r = body.rotation();
    this.q.set(r.x, r.y, r.z, r.w);
    const fwd = this.fwd.set(0, 0, 1).applyQuaternion(this.q);
    const left = this.left.set(1, 0, 0).applyQuaternion(this.q);
    const up = this.up.set(0, 1, 0).applyQuaternion(this.q);
    const lv = body.linvel();
    const vel = this.vel.set(lv.x, lv.y, lv.z);
    const vf = vel.dot(fwd);
    const vl = vel.dot(left);
    const speed = vel.length();
    const av = body.angvel();
    const yawRate = av.x * up.x + av.y * up.y + av.z * up.z;
    const mass = p.mass;
    this.speed = vf;
    this.shiftedThisStep = false;

    // Forward / reverse selection: hold brake at a standstill to back up.
    if (this.gear > 0 && brake > 0.1 && throttle < 0.1 && vf < 0.6) {
      this.reverseHold += dt;
      if (this.reverseHold > 0.2) this.gear = -1;
    } else {
      this.reverseHold = 0;
      if (this.gear < 0 && throttle > 0.1 && vf > -0.6) this.gear = 1;
    }
    const drive = this.gear > 0 ? throttle : brake;
    const stop = this.gear > 0 ? brake : throttle;
    this.braking = stop > 0.05 && speed > 0.5;

    // Automatic gearbox.
    const wheelRpm = (Math.abs(vf) / (2 * Math.PI * CAR.wheelRadius)) * 60;
    this.shiftTimer = Math.max(0, this.shiftTimer - dt);
    this.sinceShift += dt;
    if (this.gear > 0 && this.grounded > 1 && this.sinceShift > 0.45) {
      const rpmNow = wheelRpm * GEARS[this.gear - 1] * FINAL_DRIVE;
      if (rpmNow > 7200 && this.gear < GEARS.length && drive > 0.2 && this.drift < 0.5) this.shift(1);
      else if (this.gear > 1 && rpmNow < 3600 && wheelRpm * GEARS[this.gear - 2] * FINAL_DRIVE < 6400) this.shift(-1);
    }
    const ratio = this.gear > 0 ? GEARS[this.gear - 1] : REVERSE_RATIO;
    const coupledRpm = wheelRpm * ratio * FINAL_DRIVE;

    let targetRpm = Math.max(IDLE_RPM, coupledRpm);
    if (this.grounded === 0) targetRpm = Math.max(targetRpm, lerp(IDLE_RPM, REDLINE_RPM, drive));
    else if (Math.abs(vf) < 9) targetRpm = Math.max(targetRpm, IDLE_RPM + drive * 3300);
    if (handbrake && drive > 0.3) targetRpm += 1400 * drive;
    this.rpm = damp(this.rpm, Math.min(targetRpm, REDLINE_RPM), 16, dt);

    let force = 0;
    if (drive > 0 && this.shiftTimer <= 0 && coupledRpm < REDLINE_RPM + 100) {
      const torque = torqueAt(clamp(coupledRpm, 3000, 8500));
      force = (torque * drive * ratio * FINAL_DRIVE * 0.9 * p.torqueScale) / CAR.wheelRadius;
      if (this.gear < 0) force = vf < -11 ? 0 : -force * 0.5;
    }

    // Handbrake and drift state.
    this.handbrakeHeld = handbrake ? this.handbrakeHeld + dt : 0;
    this.slipAngle = speed > 3 ? Math.atan2(vl, Math.abs(vf)) : 0;
    let driftTarget = 0;
    if (handbrake && speed > 4) driftTarget = 1;
    else if (p.driftSustain > 0 && this.drift > 0.2 && Math.abs(this.slipAngle) > 0.17 && drive > 0.4 && speed > 7) {
      driftTarget = p.driftSustain;
    }
    this.drift = moveToward(this.drift, driftTarget, dt * (driftTarget > this.drift ? 8 : 1.6));

    // Steering: rate limited, softer at speed, with optional counter-steer help.
    const turningIn = Math.abs(steer) > Math.abs(this.steerValue) && steer * this.steerValue >= 0;
    this.steerValue = moveToward(this.steerValue, steer, (turningIn ? p.steerRate : p.steerReturn) * dt);
    let lock = Math.min(p.maxSteer, (WHEELBASE * p.steerLatAccel) / Math.max(speed * speed, 1) + 0.035);
    // Steering into a slide unlocks the full range so it can be caught.
    if (this.steerValue * this.slipAngle > 0) {
      lock = lerp(lock, p.maxSteer, clamp((Math.abs(this.slipAngle) - 0.08) / 0.3, 0, 1));
    }
    let angle = this.steerValue * lock * (1 + 0.6 * this.drift);
    if (vf > 6) angle += p.counterSteer * clamp(this.slipAngle, -0.6, 0.6) * (0.15 + 0.85 * this.drift);
    angle = clamp(angle, -0.66, 0.66);
    this.steerAngle = angle;

    // Brake values are impulses per step, split 60/40 front to rear.
    const brakeTotal = mass * p.brakeDecel * dt * stop;
    let frontBrake = brakeTotal * 0.3;
    let rearBrake = brakeTotal * 0.2;
    if (drive < 0.01 && stop < 0.01 && speed < 0.9) frontBrake = rearBrake = mass * 1.6 * dt;

    for (let i = 0; i < 4; i++) {
      const rear = i >= 2;
      const wheel = this.wheels[i];
      const grip = SURFACE_GRIP[wheel.surface];
      ctl.setWheelFrictionSlip(i, grip * (rear ? lerp(p.frictionRear, p.driftFriction, this.drift) : p.frictionFront));
      ctl.setWheelSideFrictionStiffness(
        i,
        rear ? lerp(p.sideStiffness, p.driftStiffness, this.drift) : p.sideStiffness,
      );
      let engine = (force * (rear ? 1 - p.frontTorque : p.frontTorque)) / 2;
      let brk = rear ? rearBrake : frontBrake;
      if (rear && handbrake) {
        engine = 0;
        brk = Math.max(brk, mass * 1.5 * dt);
      }
      // Rapier ignores the brake while engine force is non-zero.
      if (stop > 0.01) engine = 0;
      ctl.setWheelEngineForce(i, engine);
      ctl.setWheelBrake(i, brk);
      ctl.setWheelSteering(i, rear ? 0 : angle);
    }

    ctl.updateVehicle(dt, RAPIER.QueryFilterFlags.EXCLUDE_SENSORS);
    this.applyBodyForces(dt, up, fwd, left, vel, vf, yawRate, angle, drive);

    const after = body.linvel();
    this.preVel.set(after.x, after.y, after.z);
  }

  private applyBodyForces(
    dt: number,
    up: Vector3,
    fwd: Vector3,
    left: Vector3,
    vel: Vector3,
    vf: number,
    yawRate: number,
    angle: number,
    drive: number,
  ) {
    const p = this.preset;
    const body = this.body;
    const mass = p.mass;
    const speed = vel.length();
    const yawInertia = mass * 1.95;
    const push = (v: Vector3, k: number) => body.applyImpulse(this.tmp.copy(v).multiplyScalar(k), true);
    const twist = (v: Vector3, k: number) => body.applyTorqueImpulse(this.tmp.copy(v).multiplyScalar(k), true);

    // Aerodynamics.
    push(vel, -0.78 * speed * dt);
    if (this.grounded > 0) push(up, -p.downforce * speed * speed * dt);

    if (this.grounded > 0 && Math.abs(vf) > 0.3) {
      // Rolling resistance, engine braking and the drag of soft ground.
      let resist = mass * 0.14;
      if (drive < 0.05) resist += mass * 0.9 * clamp(this.rpm / 7000, 0, 1);
      const soft = this.wheels.filter((w) => w.contact && w.surface === 'grass').length;
      resist += soft * mass * 0.32 * Math.min(speed / 12, 1);
      push(fwd, -Math.sign(vf) * Math.min(resist * dt, mass * Math.abs(vf)));
    }

    // Body roll: Rapier discards most of the tyre roll moment, so add it back,
    // capped well below the moment that would lift the car off two wheels.
    if (this.grounded > 1) {
      let side = 0;
      for (let i = 0; i < 4; i++) side += this.controller.wheelSideImpulse(i) ?? 0;
      const limit = mass * 9.81 * 0.42 * dt;
      twist(fwd, clamp(-side * p.bodyRoll, -limit, limit));
    }

    // Anti-rollover: past a believable lean (relative to the ground), push back.
    const lean = left.dot(this.groundNormal);
    if (Math.abs(lean) > 0.11) {
      const av = body.angvel();
      const rollRate = av.x * fwd.x + av.y * fwd.y + av.z * fwd.z;
      const excess = lean - Math.sign(lean) * 0.11;
      twist(fwd, (-excess * 48 - rollRate * 2.5) * mass * dt);
    }

    // Stability control: keep the rotation close to what the steering asks for.
    if (p.yawAssist > 0 && this.grounded >= 3 && vf > 5) {
      const limit = p.steerLatAccel / Math.max(speed, 6);
      const wanted = clamp((vf * Math.tan(angle)) / WHEELBASE, -limit, limit);
      const error = yawRate - wanted;
      const strength = p.yawAssist * (1 - 0.9 * this.drift);
      twist(up, -error * strength * yawInertia * dt);
    }

    if (this.drift > 0.3 && this.grounded >= 2) {
      // A short flick to start the slide, then a limit on how far it can rotate.
      if (this.input.handbrake && this.handbrakeHeld < 0.35 && speed > 9 && Math.abs(this.slipAngle) < 0.35) {
        twist(up, this.input.steer * p.yawAssist * 0.22 * yawInertia * dt);
      }
      const over = Math.abs(this.slipAngle) - 0.45;
      // slipAngle and yaw rate have opposite signs while the tail is stepping out.
      if (p.counterSteer > 0 && over > 0 && yawRate * this.slipAngle < 0) {
        twist(up, -yawRate * clamp(over * 4, 0, 1) * p.counterSteer * 11 * yawInertia * dt);
      }
    }

    // Keep jumps landable.
    if (this.grounded === 0 && p.airAssist > 0) {
      const av = body.angvel();
      const k = mass * 1.2 * p.airAssist * dt;
      body.applyTorqueImpulse({ x: -av.x * k, y: -av.y * k * 0.4, z: -av.z * k }, true);
      // Axis that rotates the car's up vector back towards world up.
      this.tmp.set(-up.z, 0, up.x).multiplyScalar(mass * 4 * p.airAssist * dt);
      body.applyTorqueImpulse(this.tmp, true);
    }
  }

  /** Call after `world.step()`. */
  afterStep(dt: number) {
    const body = this.body;
    const ctl = this.controller;
    const lv = body.linvel();
    const dv = this.tmp.set(lv.x, lv.y, lv.z).sub(this.preVel).length();
    this.impact = dv > 1 + 9.81 * dt ? dv : 0;

    const r = body.rotation();
    this.q.set(r.x, r.y, r.z, r.w);
    const fwd = this.fwd.set(0, 0, 1).applyQuaternion(this.q);
    const left = this.left.set(1, 0, 0).applyQuaternion(this.q);

    let grounded = 0;
    this.tmp.set(0, 0, 0);
    for (let i = 0; i < 4; i++) {
      const w = this.wheels[i];
      w.contact = ctl.wheelIsInContact(i);
      w.suspension = ctl.wheelSuspensionLength(i) ?? CAR.restLength;
      w.rotation = ctl.wheelRotation(i) ?? 0;
      w.steering = ctl.wheelSteering(i) ?? 0;
      w.slip = 0;
      if (!w.contact) continue;
      grounded++;
      const n = ctl.wheelContactNormal(i);
      if (n) this.tmp.x += n.x, (this.tmp.y += n.y), (this.tmp.z += n.z);
      const c = ctl.wheelContactPoint(i);
      if (c) w.point.set(c.x, c.y, c.z);
      const ground = ctl.wheelGroundObject(i);
      if (ground) w.surface = this.surfaceAt(ground, w.point.x, w.point.z);
      const pv = body.velocityAtPoint(w.point);
      // Axle direction in the world, including steering.
      const cos = Math.cos(w.steering);
      const sin = Math.sin(w.steering);
      const ax = -cos * left.x + sin * fwd.x;
      const ay = -cos * left.y + sin * fwd.y;
      const az = -cos * left.z + sin * fwd.z;
      w.slip = Math.abs(pv.x * ax + pv.y * ay + pv.z * az);
    }
    this.grounded = grounded;
    if (grounded > 0) this.groundNormal.copy(this.tmp).normalize();
    else this.groundNormal.set(0, 1, 0);
  }

  /** Respawn. The only place the car is positioned directly. */
  reset(position: Vector3, rotation: Quaternion) {
    this.body.setTranslation(position, true);
    this.body.setRotation(rotation, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.gear = 1;
    this.rpm = IDLE_RPM;
    this.drift = 0;
    this.speed = 0;
    this.steerValue = 0;
    this.steerAngle = 0;
    this.shiftTimer = 0;
    this.impact = 0;
    this.preVel.set(0, 0, 0);
    this.groundNormal.set(0, 1, 0);
    this.input.throttle = this.input.brake = this.input.steer = 0;
    this.input.handbrake = false;
  }

  dispose() {
    this.world.removeVehicleController(this.controller);
    this.world.removeRigidBody(this.body);
  }
}
