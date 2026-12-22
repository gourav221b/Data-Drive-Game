import { CatmullRomCurve3, Vector3 } from 'three';
import { clamp, wrapAngle } from '../util';
import type { Route } from './route';

export interface TrackSample {
  x: number;
  y: number;
  z: number;
  /** Unit tangent. */
  tx: number;
  ty: number;
  tz: number;
  /** Horizontal unit vector pointing to the driver's right. */
  rx: number;
  rz: number;
  s: number;
  /** Signed horizontal curvature (1/m). Positive = left turn. */
  curvature: number;
  /** Camber in radians. Positive raises the right-hand side. */
  bank: number;
}

export interface NearestHit {
  index: number;
  /** Horizontal distance to the centreline. */
  dist: number;
  /** Signed offset, positive to the right. */
  lateral: number;
  s: number;
}

const SPACING = 2;

function smoothCyclic(values: number[], radius: number, passes: number) {
  let cur = values;
  const n = values.length;
  for (let p = 0; p < passes; p++) {
    const next = new Array<number>(n);
    for (let i = 0; i < n; i++) {
      let sum = 0;
      for (let k = -radius; k <= radius; k++) sum += cur[(i + k + n) % n];
      next[i] = sum / (radius * 2 + 1);
    }
    cur = next;
  }
  return cur;
}

export class Track {
  readonly samples: TrackSample[];
  readonly length: number;
  readonly spacing: number;
  readonly halfWidth: number;
  readonly shoulder: number;
  readonly name: string;
  /** +1 when the outside of the loop is on the driver's right. */
  readonly outerSign: 1 | -1;
  private polygon: { x: number; z: number }[];

  constructor(route: Route) {
    this.name = route.name;
    this.halfWidth = route.halfWidth;
    this.shoulder = route.shoulder;

    const curve = new CatmullRomCurve3(
      route.points.map((q) => new Vector3(q.x, q.y, q.z)),
      true,
      'centripetal',
    );
    curve.arcLengthDivisions = 6000;
    const rough = curve.getLength();
    const count = Math.round(rough / SPACING);
    const pts = curve.getSpacedPoints(count).slice(0, count);

    // Elevation smoothing. Real GPS altitude is noisy; the same step will matter later.
    const ys = smoothCyclic(pts.map((v) => v.y), 10, 3);
    pts.forEach((v, i) => (v.y = ys[i]));

    const n = pts.length;
    const at = (i: number) => pts[(i + n) % n];

    let total = 0;
    const s: number[] = [];
    for (let i = 0; i < n; i++) {
      s.push(total);
      total += at(i + 1).distanceTo(at(i));
    }
    this.length = total;
    this.spacing = total / n;

    const heading: number[] = [];
    for (let i = 0; i < n; i++) {
      const a = at(i - 1);
      const b = at(i + 1);
      heading.push(Math.atan2(b.x - a.x, b.z - a.z));
    }
    const rawCurv = heading.map((_, i) => {
      const d = wrapAngle(heading[(i + 1) % n] - heading[(i - 1 + n) % n]);
      return d / (2 * this.spacing);
    });
    const curv = smoothCyclic(rawCurv, 4, 2);
    const bank = smoothCyclic(
      curv.map((k) => clamp(k * 2.0, -0.07, 0.07)),
      8,
      2,
    );

    this.samples = pts.map((v, i) => {
      const a = at(i - 1);
      const b = at(i + 1);
      const t = new Vector3().subVectors(b, a).normalize();
      const flat = Math.hypot(t.x, t.z) || 1;
      return {
        x: v.x,
        y: v.y,
        z: v.z,
        tx: t.x,
        ty: t.y,
        tz: t.z,
        // right = tangent x up
        rx: -t.z / flat,
        rz: t.x / flat,
        s: s[i],
        curvature: curv[i],
        bank: bank[i],
      };
    });

    this.polygon = this.samples.filter((_, i) => i % 4 === 0).map((q) => ({ x: q.x, z: q.z }));
    const probe = this.samples[0];
    this.outerSign = this.isInside(probe.x + probe.rx * 20, probe.z + probe.rz * 20) ? -1 : 1;
  }

  wrapIndex(i: number) {
    const n = this.samples.length;
    return ((i % n) + n) % n;
  }

  wrapS(s: number) {
    return ((s % this.length) + this.length) % this.length;
  }

  indexAtS(s: number) {
    return this.wrapIndex(Math.round(this.wrapS(s) / this.spacing));
  }

  /** Road surface height at a sample, at a given lateral offset. */
  surfaceY(index: number, lateral: number) {
    const q = this.samples[index];
    const lim = this.halfWidth + this.shoulder;
    return q.y + clamp(lateral, -lim, lim) * Math.tan(q.bank);
  }

  /** World position at distance s along the road with a lateral offset. */
  pointAt(s: number, lateral = 0, target = new Vector3()) {
    const i = this.indexAtS(s);
    const q = this.samples[i];
    return target.set(q.x + q.rx * lateral, this.surfaceY(i, lateral), q.z + q.rz * lateral);
  }

  /** Nearest point on the centreline: coarse scan, then local refinement. */
  nearest(x: number, z: number): NearestHit {
    const list = this.samples;
    const n = list.length;
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < n; i += 8) {
      const d = (list[i].x - x) ** 2 + (list[i].z - z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    const centre = best;
    for (let k = -8; k <= 8; k++) {
      const i = this.wrapIndex(centre + k);
      const d = (list[i].x - x) ** 2 + (list[i].z - z) ** 2;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    const q = list[best];
    const dx = x - q.x;
    const dz = z - q.z;
    const flat = Math.hypot(q.tx, q.tz) || 1;
    const along = clamp((dx * q.tx + dz * q.tz) / flat, -this.spacing, this.spacing);
    return {
      index: best,
      dist: Math.sqrt(bestD),
      lateral: dx * q.rx + dz * q.rz,
      s: this.wrapS(q.s + along),
    };
  }

  /** Point-in-polygon against the centreline loop. */
  isInside(x: number, z: number) {
    const poly = this.polygon;
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const a = poly[i];
      const b = poly[j];
      if (a.z > z !== b.z > z && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z) + a.x) inside = !inside;
    }
    return inside;
  }
}
