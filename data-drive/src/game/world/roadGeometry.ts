import type { Track } from '../track/track';

export interface Ribbon {
  positions: Float32Array;
  uvs: Float32Array;
  indices: Uint32Array;
}

/**
 * Builds a strip that follows the road. `columns` are [lateral offset, height
 * offset] pairs ordered from the driver's left to right.
 */
export function buildRibbon(
  track: Track,
  columns: [number, number][],
  vLength = 24,
  from = 0,
  to = track.samples.length,
): Ribbon {
  const rows = to - from + 1;
  const cols = columns.length;
  const positions = new Float32Array(rows * cols * 3);
  const uvs = new Float32Array(rows * cols * 2);
  const indices = new Uint32Array((rows - 1) * (cols - 1) * 6);
  const first = columns[0][0];
  const span = columns[cols - 1][0] - first || 1;
  // Stretch the texture so it repeats a whole number of times around the loop.
  const repeat = track.length / Math.max(1, Math.round(track.length / vLength));

  for (let r = 0; r < rows; r++) {
    const i = track.wrapIndex(from + r);
    const q = track.samples[i];
    const s = q.s + Math.floor((from + r) / track.samples.length) * track.length;
    for (let c = 0; c < cols; c++) {
      const [lat, dy] = columns[c];
      const k = r * cols + c;
      positions[k * 3] = q.x + q.rx * lat;
      positions[k * 3 + 1] = q.y + lat * Math.tan(q.bank) + dy;
      positions[k * 3 + 2] = q.z + q.rz * lat;
      uvs[k * 2] = (lat - first) / span;
      uvs[k * 2 + 1] = s / repeat;
    }
  }

  let n = 0;
  for (let r = 0; r < rows - 1; r++) {
    for (let c = 0; c < cols - 1; c++) {
      const a = r * cols + c;
      const b = a + 1;
      const d = a + cols;
      const e = d + 1;
      indices[n++] = a;
      indices[n++] = b;
      indices[n++] = d;
      indices[n++] = b;
      indices[n++] = e;
      indices[n++] = d;
    }
  }
  return { positions, uvs, indices };
}

/** The drivable surface (asphalt plus gravel shoulders) used for collision. */
export function roadCollisionRibbon(track: Track) {
  const h = track.halfWidth;
  const o = h + track.shoulder;
  return buildRibbon(track, [
    [-o, -0.01],
    [-h, 0],
    [0, 0],
    [h, 0],
    [o, -0.01],
  ]);
}
