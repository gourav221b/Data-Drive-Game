/**
 * Placement of everything that stands on the world. Pure data, shared by the
 * renderer and the physics world so that what you see is what you hit.
 */
import type { Track } from '../track/track';
import { mulberry32, Noise2D } from '../util';
import type { Terrain } from './terrain';

export interface Placed {
  x: number;
  y: number;
  z: number;
  scale: number;
  rot: number;
  tint: number;
}

export interface RailSegment {
  ax: number;
  ay: number;
  az: number;
  bx: number;
  by: number;
  bz: number;
  /** Which side of the road: +1 right, -1 left. */
  side: number;
}

export interface Corner {
  from: number;
  to: number;
  /** +1 left turn, -1 right turn. */
  dir: number;
  minRadius: number;
}

export interface Layout {
  pines: Placed[];
  broadleaf: Placed[];
  rocks: Placed[];
  grass: Placed[];
  rails: RailSegment[];
  corners: Corner[];
}

export function findCorners(track: Track, radius = 62): Corner[] {
  const corners: Corner[] = [];
  const limit = 1 / radius;
  let start = -1;
  let dir = 0;
  let peak = 0;
  for (let i = 0; i < track.samples.length; i++) {
    const k = track.samples[i].curvature;
    const inside = Math.abs(k) > limit && (start < 0 || Math.sign(k) === dir);
    if (inside) {
      if (start < 0) {
        start = i;
        dir = Math.sign(k);
        peak = 0;
      }
      peak = Math.max(peak, Math.abs(k));
    } else if (start >= 0) {
      if (i - start > 6) corners.push({ from: start, to: i, dir, minRadius: 1 / peak });
      start = -1;
    }
  }
  return corners;
}

function buildRails(track: Track): RailSegment[] {
  const rails: RailSegment[] = [];
  const side = track.outerSign;
  const offset = track.halfWidth + track.shoulder + 0.45;
  const step = 2;
  const n = track.samples.length;
  for (let i = 0; i < n; i += step) {
    const q = track.samples[i];
    // Leave the start area open so there is a way into the meadow.
    if (q.s < 90 || q.s > track.length - 40) continue;
    const a = track.pointAt(q.s, side * offset);
    const bi = track.wrapIndex(i + step);
    const b = track.pointAt(track.samples[bi].s, side * offset);
    rails.push({ ax: a.x, ay: a.y, az: a.z, bx: b.x, by: b.y, bz: b.z, side });
  }
  return rails;
}

export function buildLayout(track: Track, terrain: Terrain, seed = 21): Layout {
  const rand = mulberry32(seed);
  const forest = new Noise2D(seed + 1);
  const pines: Placed[] = [];
  const broadleaf: Placed[] = [];
  const rocks: Placed[] = [];
  const grass: Placed[] = [];
  const clear = track.halfWidth + track.shoulder + 3.5;

  const spacing = 10;
  for (let z = terrain.z0 + 40; z < terrain.maxZ - 40; z += spacing) {
    for (let x = terrain.x0 + 40; x < terrain.maxX - 40; x += spacing) {
      const px = x + (rand() - 0.5) * spacing * 0.95;
      const pz = z + (rand() - 0.5) * spacing * 0.95;
      const roll = rand();
      const d = terrain.roadDistAt(px, pz);
      if (d < clear + 1.5 || d > 330) continue;
      const density = forest.fbm(px / 110, pz / 110, 3);
      // Thin out distant forest to save triangles.
      const keep = (density > 0.12 ? 0.75 : density > -0.08 ? 0.22 : 0.02) * (d > 170 ? 0.45 : 1);
      if (roll > keep) continue;
      const y = terrain.heightAt(px, pz);
      if (y > terrain.maxRoadY + 52 || terrain.flatnessAt(px, pz) < 0.68) continue;
      const item: Placed = {
        x: px,
        y: y - 0.3,
        z: pz,
        scale: 0.7 + rand() * 0.75,
        rot: rand() * Math.PI * 2,
        tint: rand(),
      };
      // Warm autumn trees cluster in their own patches.
      if (forest.noise(px / 70 + 30, pz / 70 - 12) > 0.22) broadleaf.push(item);
      else pines.push(item);
    }
  }

  // Boulders, mostly on the uphill side of the road.
  for (let i = 0; i < track.samples.length; i += 5) {
    const q = track.samples[i];
    if (rand() > 0.55) continue;
    const side = rand() < 0.75 ? -track.outerSign : track.outerSign;
    const off = clear + 1 + rand() * rand() * 34;
    const x = q.x + q.rx * off * side + (rand() - 0.5) * 5;
    const z = q.z + q.rz * off * side + (rand() - 0.5) * 5;
    if (terrain.roadDistAt(x, z) < clear) continue;
    rocks.push({ x, y: terrain.heightAt(x, z), z, scale: 0.45 + rand() * rand() * 2.1, rot: rand() * 7, tint: rand() });
  }

  // Grass tufts hugging the verge.
  for (let i = 0; i < track.samples.length; i++) {
    const q = track.samples[i];
    for (let k = 0; k < 7; k++) {
      const side = rand() < 0.5 ? -1 : 1;
      const off = track.halfWidth + track.shoulder + 1.4 + rand() * rand() * 19;
      const along = (rand() - 0.5) * 3;
      const x = q.x + q.rx * off * side + q.tx * along;
      const z = q.z + q.rz * off * side + q.tz * along;
      if (terrain.roadDistAt(x, z) < track.halfWidth + track.shoulder + 0.8) continue;
      grass.push({ x, y: terrain.heightAt(x, z) - 0.04, z, scale: 0.55 + rand() * 0.9, rot: rand() * 7, tint: rand() });
    }
  }

  return { pines, broadleaf, rocks, grass, rails: buildRails(track), corners: findCorners(track) };
}
