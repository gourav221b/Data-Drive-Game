import { Euler, Quaternion, Vector3 } from 'three';
import type { Track } from './track/track';

/** A level, road-aligned pose at distance `s` along the track. */
export function spawnPose(track: Track, s: number, lateral = 0) {
  const i = track.indexAtS(s);
  const q = track.samples[i];
  const position = track.pointAt(s, lateral, new Vector3());
  position.y += 0.75;
  const flat = Math.hypot(q.tx, q.tz);
  const rotation = new Quaternion().setFromEuler(
    new Euler(-Math.atan2(q.ty, flat), Math.atan2(q.tx, q.tz), -q.bank, 'YXZ'),
  );
  return { position, rotation };
}
