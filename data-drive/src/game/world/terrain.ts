import type { Track } from '../track/track';
import { clamp, lerp, Noise2D, smoothstep } from '../util';

/**
 * Heightfield generated around the road. Near the road it is pulled down to sit
 * just under the asphalt; further out it rises into a central mountain (inside
 * the loop) or drops into a valley ringed by ridges (outside).
 */
export class Terrain {
  readonly cell = 4;
  readonly nx: number;
  readonly nz: number;
  readonly x0: number;
  readonly z0: number;
  readonly heights: Float32Array;
  /** Horizontal distance from each grid vertex to the road (capped). */
  readonly roadDist: Float32Array;
  readonly maxRoadY: number;

  constructor(track: Track, seed = 7) {
    const noise = new Noise2D(seed);
    const margin = 430;
    let minX = Infinity;
    let maxX = -Infinity;
    let minZ = Infinity;
    let maxZ = -Infinity;
    let maxY = -Infinity;
    for (const q of track.samples) {
      minX = Math.min(minX, q.x);
      maxX = Math.max(maxX, q.x);
      minZ = Math.min(minZ, q.z);
      maxZ = Math.max(maxZ, q.z);
      maxY = Math.max(maxY, q.y);
    }
    this.maxRoadY = maxY;
    this.x0 = minX - margin;
    this.z0 = minZ - margin;
    this.nx = Math.ceil((maxX - minX + margin * 2) / this.cell) + 1;
    this.nz = Math.ceil((maxZ - minZ + margin * 2) / this.cell) + 1;
    this.heights = new Float32Array(this.nx * this.nz);
    this.roadDist = new Float32Array(this.nx * this.nz);

    // Smooth "regional" elevation: inverse-distance blend of road heights.
    const coarse = 24;
    const bx = Math.ceil((this.nx * this.cell) / coarse) + 2;
    const bz = Math.ceil((this.nz * this.cell) / coarse) + 2;
    const base = new Float32Array(bx * bz);
    const anchors = track.samples.filter((_, i) => i % 8 === 0);
    for (let j = 0; j < bz; j++) {
      for (let i = 0; i < bx; i++) {
        const x = this.x0 + i * coarse;
        const z = this.z0 + j * coarse;
        let sum = 0;
        let weight = 0;
        for (const a of anchors) {
          const d2 = (a.x - x) ** 2 + (a.z - z) ** 2;
          const w = 1 / (d2 + 500) ** 1.6;
          sum += a.y * w;
          weight += w;
        }
        base[j * bx + i] = sum / weight;
      }
    }
    const baseAt = (x: number, z: number) => {
      const fx = (x - this.x0) / coarse;
      const fz = (z - this.z0) / coarse;
      const i = Math.floor(fx);
      const j = Math.floor(fz);
      const u = fx - i;
      const v = fz - j;
      return lerp(
        lerp(base[j * bx + i], base[j * bx + i + 1], u),
        lerp(base[(j + 1) * bx + i], base[(j + 1) * bx + i + 1], u),
        v,
      );
    };

    const flat = track.halfWidth + track.shoulder + 3.2;
    for (let j = 0; j < this.nz; j++) {
      for (let i = 0; i < this.nx; i++) {
        const x = this.x0 + i * this.cell;
        const z = this.z0 + j * this.cell;
        const hit = track.nearest(x, z);
        const d = hit.dist;
        const reg = baseAt(x, z);
        const big = noise.fbm(x / 240, z / 240, 4);
        const ridge = noise.ridged(x / 170 + 11, z / 170 - 4, 4);
        const detail = noise.fbm(x / 48 - 3, z / 48 + 9, 3);

        let natural: number;
        if (track.isInside(x, z)) {
          const rise = smoothstep(15, 190, d);
          natural = reg + rise * (30 + ridge * 66 + big * 12) + detail * 6 * smoothstep(12, 45, d);
        } else {
          const drop = smoothstep(13, 62, d) * 15;
          const far = smoothstep(120, 390, d);
          natural = reg - drop + far * (14 + ridge * 92 + big * 22) + detail * 6 * smoothstep(12, 60, d);
        }

        const roadH = track.surfaceY(hit.index, hit.lateral) - 0.32;
        const t = smoothstep(flat, flat + 17, d);
        this.heights[j * this.nx + i] = lerp(roadH, natural, t);
        this.roadDist[j * this.nx + i] = Math.min(d, 1000);
      }
    }
  }

  get maxX() {
    return this.x0 + (this.nx - 1) * this.cell;
  }

  get maxZ() {
    return this.z0 + (this.nz - 1) * this.cell;
  }

  private locate(x: number, z: number) {
    const fx = clamp((x - this.x0) / this.cell, 0, this.nx - 1.001);
    const fz = clamp((z - this.z0) / this.cell, 0, this.nz - 1.001);
    const i = Math.floor(fx);
    const j = Math.floor(fz);
    return { i, j, u: fx - i, v: fz - j };
  }

  /** Height on the exact triangles used for rendering and collision. */
  heightAt(x: number, z: number) {
    const { i, j, u, v } = this.locate(x, z);
    const h = this.heights;
    const w = this.nx;
    const h00 = h[j * w + i];
    const h10 = h[j * w + i + 1];
    const h01 = h[(j + 1) * w + i];
    const h11 = h[(j + 1) * w + i + 1];
    if (u + v <= 1) return h00 + (h10 - h00) * u + (h01 - h00) * v;
    return h11 + (h01 - h11) * (1 - u) + (h10 - h11) * (1 - v);
  }

  roadDistAt(x: number, z: number) {
    const { i, j, u, v } = this.locate(x, z);
    return this.roadDist[(v > 0.5 ? j + 1 : j) * this.nx + (u > 0.5 ? i + 1 : i)];
  }

  /** Y component of the surface normal (1 = flat ground). */
  flatnessAt(x: number, z: number) {
    const e = 3;
    const dx = (this.heightAt(x + e, z) - this.heightAt(x - e, z)) / (2 * e);
    const dz = (this.heightAt(x, z + e) - this.heightAt(x, z - e)) / (2 * e);
    return 1 / Math.sqrt(1 + dx * dx + dz * dz);
  }

  /** Indexed triangle data for a rectangular block of cells. */
  block(i0: number, j0: number, cellsX: number, cellsZ: number) {
    const cx = Math.min(cellsX, this.nx - 1 - i0);
    const cz = Math.min(cellsZ, this.nz - 1 - j0);
    const positions = new Float32Array((cx + 1) * (cz + 1) * 3);
    const indices = new Uint32Array(cx * cz * 6);
    let p = 0;
    for (let j = 0; j <= cz; j++) {
      for (let i = 0; i <= cx; i++) {
        positions[p++] = this.x0 + (i0 + i) * this.cell;
        positions[p++] = this.heights[(j0 + j) * this.nx + i0 + i];
        positions[p++] = this.z0 + (j0 + j) * this.cell;
      }
    }
    let k = 0;
    for (let j = 0; j < cz; j++) {
      for (let i = 0; i < cx; i++) {
        const a = j * (cx + 1) + i;
        const b = a + 1;
        const c = a + cx + 1;
        const d = c + 1;
        indices[k++] = a;
        indices[k++] = c;
        indices[k++] = b;
        indices[k++] = b;
        indices[k++] = c;
        indices[k++] = d;
      }
    }
    return { positions, indices };
  }
}
