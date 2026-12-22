import * as THREE from 'three';
import { clamp, damp } from './util';
import type { Terrain } from './world/terrain';

export type CameraMode = 'chase' | 'far' | 'hood';
export const CAMERA_MODES: CameraMode[] = ['chase', 'far', 'hood'];

export interface CameraTarget {
  position: THREE.Vector3;
  quaternion: THREE.Quaternion;
  velocity: THREE.Vector3;
}

export class CameraRig {
  mode: CameraMode = 'chase';
  private heading = new THREE.Vector3(0, 0, 1);
  private trauma = 0;
  private clock = 0;
  private height = 0;
  private shotTime = 0;
  private shot = 0;
  private readonly fwd = new THREE.Vector3();
  private readonly tmp = new THREE.Vector3();
  private readonly look = new THREE.Vector3();

  addShake(amount: number) {
    this.trauma = Math.min(1, this.trauma + amount);
  }

  snap(target: CameraTarget) {
    this.heading.set(0, 0, 1).applyQuaternion(target.quaternion).setY(0).normalize();
    this.height = target.position.y;
    this.trauma = 0;
  }

  private flatForward(target: CameraTarget) {
    this.fwd.set(0, 0, 1).applyQuaternion(target.quaternion);
    this.fwd.y = 0;
    return this.fwd.normalize();
  }

  private keepAboveGround(camera: THREE.Camera, terrain: Terrain) {
    const floor = terrain.heightAt(camera.position.x, camera.position.z) + 0.9;
    if (camera.position.y < floor) camera.position.y = floor;
  }

  update(dt: number, camera: THREE.PerspectiveCamera, target: CameraTarget, terrain: Terrain) {
    this.clock += dt;
    const speed = target.velocity.length();
    this.trauma = Math.max(0, this.trauma - dt * 1.8);
    const shake = this.trauma * this.trauma * 0.35 + 0.006 * clamp((speed - 30) / 35, 0, 1);
    const jx = Math.sin(this.clock * 47.3) * shake;
    const jy = Math.sin(this.clock * 61.7 + 2) * shake;
    let fov: number;

    if (this.mode === 'hood') {
      camera.up.set(0, 1, 0).applyQuaternion(target.quaternion);
      camera.position.set(jx * 0.3, 0.72 + jy * 0.3, 0.45).applyQuaternion(target.quaternion).add(target.position);
      this.look.set(0, 0.5, 14).applyQuaternion(target.quaternion).add(target.position);
      camera.lookAt(this.look);
      fov = 70 + clamp(speed / 70, 0, 1) * 14;
    } else {
      // Follow a blend of where the car points and where it is going, so drifts read well.
      const forward = this.flatForward(target);
      this.tmp.set(target.velocity.x, 0, target.velocity.z);
      const flatSpeed = this.tmp.length();
      if (flatSpeed > 4 && this.tmp.dot(forward) > 0) {
        forward.lerp(this.tmp.normalize(), clamp((flatSpeed - 4) / 18, 0, 0.55)).normalize();
      }
      const k = 1 - Math.exp(-4.6 * dt);
      this.heading.lerp(forward, k).normalize();
      const far = this.mode === 'far';
      const distance = far ? 10.5 : 6.6;
      const lift = far ? 4.1 : 2.35;
      // Height is smoothed separately so suspension movement doesn't jitter the view.
      this.height = Math.abs(this.height - target.position.y) > 6 ? target.position.y : damp(this.height, target.position.y, 9, dt);
      camera.up.set(0, 1, 0);
      camera.position.set(
        target.position.x - this.heading.x * distance + jx,
        this.height + lift + jy,
        target.position.z - this.heading.z * distance,
      );
      this.keepAboveGround(camera, terrain);
      this.look.copy(target.position).addScaledVector(this.heading, 4);
      this.look.y = this.height + (far ? 0.6 : 0.85);
      camera.lookAt(this.look);
      fov = 60 + clamp(speed / 65, 0, 1) * 19;
    }
    camera.fov = damp(camera.fov, fov, 5, dt);
    camera.updateProjectionMatrix();
  }

  /** Slow, changing angles for the title screen. */
  cinematic(dt: number, camera: THREE.PerspectiveCamera, target: CameraTarget, terrain: Terrain) {
    this.shotTime += dt;
    if (this.shotTime > 8) {
      this.shotTime = 0;
      this.shot = (this.shot + 1) % 4;
    }
    const t = this.shotTime / 8;
    const forward = this.flatForward(target);
    this.heading.lerp(forward, 1 - Math.exp(-2.5 * dt)).normalize();
    const f = this.heading;
    const rx = -f.z;
    const rz = f.x;
    // [along, sideways, height]
    const shots: [number, number, number][] = [
      [-7.5 + t * 1.5, 3.4 - t * 2, 1.5 + t * 0.6],
      [7 - t * 1.5, -4.2, 0.85 + t * 0.4],
      [-14, -5 + t * 3, 6.5 + t * 2],
      [1 - t * 4, 5.5, 1.1],
    ];
    const [along, side, height] = shots[this.shot];
    camera.up.set(0, 1, 0);
    camera.position.set(
      target.position.x + f.x * along + rx * side,
      target.position.y + height,
      target.position.z + f.z * along + rz * side,
    );
    this.keepAboveGround(camera, terrain);
    this.look.copy(target.position).addScaledVector(f, this.shot === 2 ? 9 : 1.2);
    this.look.y += 0.45;
    camera.lookAt(this.look);
    camera.fov = 52;
    camera.updateProjectionMatrix();
  }
}
