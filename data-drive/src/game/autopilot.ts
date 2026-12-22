/**
 * Drives the car through the same input interface the player uses. It powers
 * the title-screen demo and the automated lap test.
 */
import { Quaternion, Vector3 } from 'three';
import { CAR, type Vehicle } from './physics/vehicle';
import type { Track } from './track/track';
import { clamp } from './util';

const q = new Quaternion();
const local = new Vector3();
const target = new Vector3();

export function autopilot(car: Vehicle, track: Track, pace = 1) {
  const pos = car.body.translation();
  const rot = car.body.rotation();
  const speed = Math.abs(car.speed);
  const hit = track.nearest(pos.x, pos.z);

  const look = 7 + speed * 0.42;
  track.pointAt(hit.s + look, 0, target);
  q.set(rot.x, rot.y, rot.z, rot.w).invert();
  local.set(target.x - pos.x, target.y - pos.y, target.z - pos.z).applyQuaternion(q);
  const alpha = Math.atan2(local.x, local.z);
  const wheelbase = CAR.frontZ - CAR.rearZ;
  const wanted = Math.atan((2 * wheelbase * Math.sin(alpha)) / Math.max(4, Math.hypot(local.x, local.z)));
  const p = car.preset;
  const lock = Math.min(p.maxSteer, (wheelbase * p.steerLatAccel) / Math.max(speed * speed, 1) + 0.035);
  car.input.steer = clamp(wanted / lock, -1, 1);

  // Look ahead for the slowest corner and brake in time for it.
  const cornerGrip = (p.id === 'sim' ? 9 : p.id === 'sport' ? 11.5 : 13.5) * pace;
  const decel = p.brakeDecel * 0.55;
  let allowed = 60 * pace;
  for (let d = 0; d <= 150; d += 6) {
    const k = Math.abs(track.samples[track.indexAtS(hit.s + d)].curvature);
    const corner = Math.sqrt(cornerGrip / Math.max(k, 0.002));
    allowed = Math.min(allowed, Math.sqrt(corner * corner + 2 * decel * d));
  }
  car.input.throttle = car.speed < allowed - 0.5 ? clamp((allowed - car.speed) / 4, 0.25, 1) : 0;
  car.input.brake = car.speed > allowed + 1.5 ? clamp((car.speed - allowed) / 6, 0.2, 1) : 0;
  car.input.handbrake = false;
}
