import * as THREE from 'three';
import { CAR_PRESETS, createCar, type CarModel } from './render/carModel';
import type { Track } from './track/track';

interface AiRacer {
  name: string;
  model: CarModel;
  s: number;
  speed: number;
  baseSpeed: number; // m/s on straights
  lane: number; // metres offset from centreline
  lap: number;
  wheelAngle: number;
}

const OPPONENTS = [
  { name: 'Apex GT', preset: CAR_PRESETS[1], baseSpeed: 40, lane: -2.4, startOffset: -8 },
  { name: 'Night Muscle', preset: CAR_PRESETS[2], baseSpeed: 37, lane: 2.4, startOffset: -18 },
  { name: 'Drift Hatch', preset: CAR_PRESETS[3], baseSpeed: 34, lane: -2.0, startOffset: -28 },
];

const UP = new THREE.Vector3(0, 1, 0);
const _fwd = new THREE.Vector3();
const _right = new THREE.Vector3();
const _zero = new THREE.Vector3();
const _mat = new THREE.Matrix4();

export class AiPack {
  readonly group = new THREE.Group();
  private racers: AiRacer[] = [];

  build(env: THREE.Texture, track: Track) {
    this.dispose();
    this.racers = OPPONENTS.map((o) => {
      const model = createCar(env, o.preset.appearance);
      this.group.add(model.root);
      const s = track.wrapS(track.length + o.startOffset);
      return {
        name: o.name,
        model,
        s,
        speed: 0,
        baseSpeed: o.baseSpeed,
        lane: o.lane,
        lap: 0,
        wheelAngle: 0,
      };
    });
    this.poseAll(track, 0);
  }

  reset(track: Track) {
    this.racers.forEach((r, i) => {
      const o = OPPONENTS[i];
      r.s = track.wrapS(track.length + o.startOffset);
      r.speed = 0;
      r.lap = 0;
      r.wheelAngle = 0;
    });
    this.poseAll(track, 0);
  }

  update(track: Track, dt: number, active: boolean) {
    if (!active || this.racers.length === 0) return;
    for (const r of this.racers) {
      const ahead = this.sampleAt(track, r.s + 24);
      const curv = Math.abs(ahead.curvature);
      // Slow down naturally for sharper bends
      const targetSpeed = Math.max(16, r.baseSpeed / (1 + curv * 22));
      const accel = targetSpeed > r.speed ? 14 : 20;
      r.speed += Math.sign(targetSpeed - r.speed) * Math.min(Math.abs(targetSpeed - r.speed), accel * dt);

      const prevS = r.s;
      r.s = track.wrapS(r.s + r.speed * dt);
      if (prevS > track.length * 0.7 && r.s < track.length * 0.3) {
        r.lap++;
      }
      r.wheelAngle += (r.speed / 0.36) * dt;
    }
    this.poseAll(track, dt);
  }

  private sampleAt(track: Track, s: number) {
    const n = track.samples.length;
    const f = (track.wrapS(s) / track.length) * n;
    const i0 = Math.floor(f) % n;
    const i1 = (i0 + 1) % n;
    const t = f - Math.floor(f);
    const a = track.samples[i0];
    const b = track.samples[i1];
    return {
      x: a.x + (b.x - a.x) * t,
      y: a.y + (b.y - a.y) * t,
      z: a.z + (b.z - a.z) * t,
      tx: a.tx + (b.tx - a.tx) * t,
      ty: a.ty + (b.ty - a.ty) * t,
      tz: a.tz + (b.tz - a.tz) * t,
      curvature: a.curvature + (b.curvature - a.curvature) * t,
    };
  }

  private poseAll(track: Track, dt: number) {
    const _targetQ = new THREE.Quaternion();
    for (const r of this.racers) {
      const q = this.sampleAt(track, r.s);
      _fwd.set(q.tx, q.ty, q.tz).normalize();
      _right.crossVectors(_fwd, UP).normalize();

      const x = q.x + _right.x * r.lane;
      const z = q.z + _right.z * r.lane;
      const y = q.y + 0.56;
      r.model.root.position.set(x, y, z);

      // Orient chassis +z forward along track tangent with smooth slerp
      const left = _right.clone().negate();
      _mat.makeBasis(left, UP, _fwd);
      _targetQ.setFromRotationMatrix(_mat);
      if (dt > 0) r.model.root.quaternion.slerp(_targetQ, Math.min(1, dt * 10));
      else r.model.root.quaternion.copy(_targetQ);

      const w = {
        suspension: 0,
        steering: 0,
        rotation: r.wheelAngle,
        contact: true,
        point: _zero,
        slip: 0,
        surface: 'asphalt' as const,
      };
      r.model.update([w, w, w, w], false, false, false, dt);
    }
  }

  /** Lightweight solid collision response between the player chassis and AI cars. Returns impact strength (0 if no hit). */
  collideWithPlayer(
    playerBody: {
      translation(): { x: number; y: number; z: number };
      linvel(): { x: number; y: number; z: number };
      setLinvel(v: { x: number; y: number; z: number }, wake: boolean): void;
      setTranslation(v: { x: number; y: number; z: number }, wake: boolean): void;
    },
    dt: number,
  ): number {
    const p = playerBody.translation();
    const pv = playerBody.linvel();
    const minDist = 2.3;
    let maxImpact = 0;

    for (const r of this.racers) {
      const rp = r.model.root.position;
      const dy = Math.abs(p.y - rp.y);
      if (dy > 1.8) continue;

      const dx = p.x - rp.x;
      const dz = p.z - rp.z;
      const distSq = dx * dx + dz * dz;
      if (distSq >= minDist * minDist || distSq < 0.0001) continue;

      const dist = Math.sqrt(distSq);
      const nx = dx / dist;
      const nz = dz / dist;
      const overlap = minDist - dist;

      // Separate player car out of the AI car
      playerBody.setTranslation({ x: p.x + nx * overlap * 0.85, y: p.y, z: p.z + nz * overlap * 0.85 }, true);

      // Approximate AI velocity along its current heading (+z)
      const fwd = new THREE.Vector3(0, 0, 1).applyQuaternion(r.model.root.quaternion);
      const rvx = fwd.x * r.speed;
      const rvz = fwd.z * r.speed;

      const relVx = pv.x - rvx;
      const relVz = pv.z - rvz;
      const relNormal = relVx * nx + relVz * nz;

      if (relNormal < 0) {
        const bounce = -relNormal * 1.15;
        playerBody.setLinvel(
          {
            x: pv.x + nx * bounce,
            y: pv.y,
            z: pv.z + nz * bounce,
          },
          true,
        );
        // Nudge the AI car sideways and slow it slightly
        const right = new THREE.Vector3(1, 0, 0).applyQuaternion(r.model.root.quaternion);
        const sideDot = -(nx * right.x + nz * right.z);
        r.lane = Math.max(-4.5, Math.min(4.5, r.lane + sideDot * Math.min(1.4, -relNormal * dt * 6 + 0.35)));
        r.speed = Math.max(8, r.speed - Math.min(6, -relNormal * 0.35));

        const strength = Math.min(12, -relNormal);
        if (strength > maxImpact) maxImpact = strength;
      }
    }
    return maxImpact;
  }

  /** Player's race rank (1 = first place) out of total cars (player + AI). */
  getStanding(playerLap: number, playerS: number, trackLength: number): { place: number; total: number } {
    const playerProgress = playerLap + (playerS > trackLength * 0.9 ? (playerS - trackLength) / trackLength : playerS / trackLength);
    let place = 1;
    for (const r of this.racers) {
      const p = r.lap + (r.s > trackLength * 0.9 ? (r.s - trackLength) / trackLength : r.s / trackLength);
      if (p > playerProgress) place++;
    }
    return { place, total: this.racers.length + 1 };
  }

  dispose() {
    this.group.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((mat) => mat.dispose());
    });
    this.group.clear();
    this.racers = [];
  }
}
