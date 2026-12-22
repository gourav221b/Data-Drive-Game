/**
 * A procedural coupe in chassis space (+z forward, +y up, +x left). The wheels
 * are posed every frame from the physics suspension, steering and spin.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { CAR, type WheelState } from '../physics/vehicle';
import { lerp } from '../util';

// z, half width, floor, belt line, top of centreline
const STATIONS: [number, number, number, number, number][] = [
  [2.24, 0.52, -0.22, -0.12, -0.09],
  [2.14, 0.8, -0.32, -0.05, -0.01],
  [1.85, 0.93, -0.34, 0.06, 0.07],
  [1.36, 0.96, -0.34, 0.13, 0.13],
  [0.85, 0.91, -0.34, 0.19, 0.2],
  [0.1, 0.89, -0.34, 0.2, 0.22],
  [-0.7, 0.93, -0.34, 0.24, 0.25],
  [-1.3, 0.99, -0.34, 0.27, 0.27],
  [-1.9, 0.95, -0.32, 0.27, 0.3],
  [-2.14, 0.91, -0.24, 0.26, 0.29],
  [-2.22, 0.82, -0.16, 0.19, 0.22],
];
const ARCH = 0.44;
const WHEEL_Y = -0.22;

function station(z: number) {
  let i = 0;
  while (i < STATIONS.length - 2 && z < STATIONS[i + 1][0]) i++;
  const a = STATIONS[i];
  const b = STATIONS[i + 1];
  const t = (a[0] - z) / (a[0] - b[0]);
  const [w, floor, belt0, top] = [1, 2, 3, 4].map((k) => lerp(a[k], b[k], t));
  let side = floor;
  for (const wz of [CAR.frontZ, CAR.rearZ]) {
    const d = Math.abs(z - wz);
    if (d < ARCH) side = Math.max(side, WHEEL_Y + Math.sqrt(ARCH * ARCH - d * d));
  }
  // Fenders bulge up over the wheels.
  const belt = Math.max(belt0, side + 0.07);
  return { z, w, floor, side, belt, top };
}

/** Half cross-section from the bottom centre round to the top centre. */
function ring(s: ReturnType<typeof station>): [number, number][] {
  const inner = Math.min(s.w * 0.66, 0.62);
  return [
    [0, s.floor],
    [inner, s.floor],
    [inner, s.side],
    [s.w * 0.97, s.side],
    [s.w, lerp(s.side, s.belt, 0.35)],
    [s.w * 0.985, s.belt - 0.05],
    [s.w * 0.86, s.belt],
    [s.w * 0.46, lerp(s.belt, s.top, 0.82)],
    [0, s.top],
  ];
}

function loft(rings: { z: number; pts: [number, number][] }[], from: number, to: number) {
  const parts: THREE.BufferGeometry[] = [];
  for (const mirror of [1, -1]) {
    const cols = to - from + 1;
    const positions: number[] = [];
    const indices: number[] = [];
    rings.forEach((r) => {
      for (let c = from; c <= to; c++) positions.push(r.pts[c][0] * mirror, r.pts[c][1], r.z);
    });
    for (let r = 0; r < rings.length - 1; r++) {
      for (let c = 0; c < cols - 1; c++) {
        const a = r * cols + c;
        const b = a + 1;
        const d = a + cols;
        const e = d + 1;
        if (mirror > 0) indices.push(a, b, d, b, e, d);
        else indices.push(a, d, b, b, d, e);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setIndex(indices);
    g.computeVertexNormals();
    parts.push(g);
  }
  return mergeGeometries(parts)!;
}

function cap(z: number, pts: [number, number][], front: boolean) {
  const outline = [...pts.map(([x, y]) => [x, y]), ...pts.slice(1, -1).reverse().map(([x, y]) => [-x, y])];
  const cy = outline.reduce((a, p) => a + p[1], 0) / outline.length;
  const positions: number[] = [];
  for (let i = 0; i < outline.length; i++) {
    const a = outline[i];
    const b = outline[(i + 1) % outline.length];
    if (front) positions.push(0, cy, z, a[0], a[1], z, b[0], b[1], z);
    else positions.push(0, cy, z, b[0], b[1], z, a[0], a[1], z);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}

function quads(list: number[][][]) {
  const positions: number[] = [];
  for (const [a, b, c, d] of list) positions.push(...a, ...b, ...c, ...a, ...c, ...d);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.computeVertexNormals();
  return g;
}

export type CarBodyStyle = 'coupe' | 'muscle' | 'gt' | 'hatch' | 'vespa';
export type CarWingStyle = 'none' | 'lip' | 'gt';

export interface CarAppearance {
  body: CarBodyStyle;
  paint: string;
  stripe: string; // 'none' or hex
  rim: string;
  wing: CarWingStyle;
}

export interface CarPreset {
  id: string;
  name: string;
  tag: string;
  appearance: CarAppearance;
}

export const CAR_PRESETS: CarPreset[] = [
  {
    id: 'ember-coupe',
    name: 'Ember Coupe',
    tag: 'Balanced',
    appearance: { body: 'coupe', paint: '#f04a12', stripe: '#f6f0e8', rim: '#d7d4dd', wing: 'gt' },
  },
  {
    id: 'apex-gt',
    name: 'Apex GT',
    tag: 'Track weapon',
    appearance: { body: 'gt', paint: '#1d4ed8', stripe: '#38bdf8', rim: '#eab308', wing: 'gt' },
  },
  {
    id: 'night-muscle',
    name: 'Night Muscle',
    tag: 'Heavy hitter',
    appearance: { body: 'muscle', paint: '#18181b', stripe: '#f59e0b', rim: '#52525b', wing: 'lip' },
  },
  {
    id: 'drift-hatch',
    name: 'Drift Hatch',
    tag: 'Agile & loud',
    appearance: { body: 'hatch', paint: '#84cc16', stripe: 'none', rim: '#f8fafc', wing: 'lip' },
  },
  {
    id: 'vespa',
    name: 'Classic Vespa',
    tag: 'Scooter vibes',
    appearance: { body: 'vespa', paint: '#2dd4bf', stripe: '#f6f0e8', rim: '#d7d4dd', wing: 'none' },
  },
];

export const DEFAULT_CAR: CarAppearance = CAR_PRESETS[0].appearance;

export interface CarModel {
  root: THREE.Group;
  update(wheels: WheelState[], braking: boolean, reversing: boolean, handbrake: boolean, dt: number): void;
}

export function createCar(env: THREE.Texture, appearance: CarAppearance = DEFAULT_CAR): CarModel {
  const root = new THREE.Group();
  const bodyScale: Record<CarBodyStyle, [number, number, number]> = {
    coupe: [1, 1, 1],
    gt: [1.06, 0.9, 1.03],
    muscle: [1.08, 1.02, 1.05],
    hatch: [0.96, 1.08, 0.9],
    vespa: [1, 1, 1],
  };
  const [sx, sy, sz] = bodyScale[appearance.body];
  const bodyGroup = new THREE.Group();
  bodyGroup.scale.set(sx, sy, sz);
  root.add(bodyGroup);

  const paint = new THREE.MeshPhysicalMaterial({
    color: appearance.paint,
    metalness: 0.45,
    roughness: 0.32,
    clearcoat: 1,
    clearcoatRoughness: 0.07,
    envMap: env,
    envMapIntensity: 1.1,
    side: THREE.DoubleSide,
  });
  const black = new THREE.MeshPhysicalMaterial({
    color: '#15131a',
    metalness: 0.4,
    roughness: 0.3,
    clearcoat: 1,
    envMap: env,
    side: THREE.DoubleSide,
  });
  const plastic = new THREE.MeshStandardMaterial({ color: '#17151b', roughness: 0.65, side: THREE.DoubleSide });
  const glass = new THREE.MeshPhysicalMaterial({
    color: '#111a2a',
    metalness: 0.85,
    roughness: 0.05,
    envMap: env,
    envMapIntensity: 1.5,
    side: THREE.DoubleSide,
  });
  const chrome = new THREE.MeshStandardMaterial({ color: appearance.rim, metalness: 0.95, roughness: 0.25, envMap: env });
  const gunmetal = new THREE.MeshStandardMaterial({ color: '#56525e', metalness: 0.9, roughness: 0.35, envMap: env });
  const rubber = new THREE.MeshStandardMaterial({ color: '#141316', roughness: 0.92 });
  const stripe = new THREE.MeshPhysicalMaterial({
    color: appearance.stripe === 'none' ? appearance.paint : appearance.stripe,
    roughness: 0.35,
    clearcoat: 1,
    envMap: env,
    side: THREE.DoubleSide,
    polygonOffset: true,
    polygonOffsetFactor: -2,
  });
  const headlight = new THREE.MeshBasicMaterial({ color: '#fff4d6', toneMapped: false });
  const tail = new THREE.MeshBasicMaterial({ color: '#8f1010', toneMapped: false });
  const reverse = new THREE.MeshBasicMaterial({ color: '#4a4650', toneMapped: false });

  const add = (geometry: THREE.BufferGeometry, material: THREE.Material, parent: THREE.Object3D = bodyGroup) => {
    const mesh = new THREE.Mesh(geometry, material);
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  };
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, rx = 0) => {
    const mesh = add(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    mesh.rotation.x = rx;
    return mesh;
  };

  if (appearance.body === 'vespa') {
    const leather = new THREE.MeshStandardMaterial({ color: '#7c3f1d', roughness: 0.72 });
    const deck = add(new THREE.BoxGeometry(0.46, 0.08, 1.1), paint);
    deck.position.set(0, -0.22, -0.02);
    const mat = add(new THREE.BoxGeometry(0.38, 0.02, 0.72), rubber);
    mat.position.set(0, -0.17, 0.08);
    // Curved front legshield
    const shield = add(new THREE.BoxGeometry(0.56, 0.82, 0.14), paint);
    shield.position.set(0, 0.16, 0.56);
    shield.rotation.x = -0.24;
    if (appearance.stripe !== 'none') {
      const s = add(new THREE.BoxGeometry(0.14, 0.83, 0.155), stripe);
      s.position.set(0, 0.16, 0.56);
      s.rotation.x = -0.24;
    }
    // Front fender
    const fender = add(new THREE.SphereGeometry(0.28, 16, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), paint);
    fender.scale.set(0.75, 0.85, 1.15);
    fender.position.set(0, -0.16, 0.78);
    // Rear body / side cowls
    const rearBody = add(new THREE.SphereGeometry(0.34, 18, 14), paint);
    rearBody.scale.set(1.02, 0.92, 1.65);
    rearBody.position.set(0, 0.04, -0.62);
    if (appearance.stripe !== 'none') {
      const rs = add(new THREE.BoxGeometry(0.14, 0.16, 0.8), stripe);
      rs.position.set(0, 0.31, -0.78);
    }
    // Leather seat
    const seat = add(new THREE.BoxGeometry(0.34, 0.13, 0.74), leather);
    seat.position.set(0, 0.35, -0.44);
    const seatLip = add(new THREE.BoxGeometry(0.34, 0.06, 0.16), leather);
    seatLip.position.set(0, 0.39, -0.12);
    // Steering column, handlebars, grips, mirrors & round headlight
    const stem = add(new THREE.CylinderGeometry(0.055, 0.075, 0.52, 12), chrome);
    stem.position.set(0, 0.52, 0.49);
    stem.rotation.x = -0.22;
    const bar = add(new THREE.CylinderGeometry(0.025, 0.025, 0.78, 10).rotateZ(Math.PI / 2), chrome);
    bar.position.set(0, 0.76, 0.43);
    for (const m of [1, -1]) {
      const grip = add(new THREE.CylinderGeometry(0.032, 0.032, 0.14, 10).rotateZ(Math.PI / 2), rubber);
      grip.position.set(0.36 * m, 0.76, 0.43);
      const stalk = add(new THREE.CylinderGeometry(0.01, 0.01, 0.24, 8), chrome);
      stalk.position.set(0.3 * m, 0.88, 0.43);
      stalk.rotation.z = -0.2 * m;
      const mirror = add(new THREE.CylinderGeometry(0.055, 0.055, 0.02, 14).rotateX(Math.PI / 2), chrome);
      mirror.position.set(0.34 * m, 0.99, 0.44);
    }
    const cowl = add(new THREE.SphereGeometry(0.11, 14, 12), paint);
    cowl.position.set(0, 0.77, 0.52);
    const lens = add(new THREE.CircleGeometry(0.085, 16), headlight);
    lens.position.set(0, 0.77, 0.625);
    // Taillight & chrome exhaust
    const tl = add(new THREE.BoxGeometry(0.12, 0.08, 0.06), tail);
    tl.position.set(0, 0.12, -1.16);
    const exhaust = add(new THREE.CylinderGeometry(0.04, 0.045, 0.52, 10).rotateX(Math.PI / 2), chrome);
    exhaust.position.set(-0.24, -0.26, -0.88);
    // Optional rear luggage rack when wing is selected
    if (appearance.wing !== 'none') {
      const rack = add(new THREE.BoxGeometry(0.34, 0.025, 0.26), chrome);
      rack.position.set(0, 0.36, -0.96);
    }
    // Two wheels (front & rear) driven by physics wheel states
    const tyreGeo = new THREE.TorusGeometry(0.24, 0.095, 12, 24).rotateY(Math.PI / 2);
    const hubGeo = new THREE.CylinderGeometry(0.16, 0.16, 0.1, 18).rotateZ(Math.PI / 2);
    const vWheels = [0.78, -0.78].map((wz) => {
      const steer = new THREE.Group();
      const spin = new THREE.Group();
      steer.position.set(0, -0.24, wz);
      steer.add(spin);
      root.add(steer);
      add(tyreGeo, rubber, spin);
      add(hubGeo, chrome, spin);
      return { steer, spin, angle: 0 };
    });

    return {
      root,
      update(states, braking, _reversing, handbrake) {
        const front = states[0];
        const rear = states[2];
        vWheels[0].steer.rotation.y = front.steering;
        vWheels[0].spin.rotation.x = front.rotation;
        if (!handbrake) vWheels[1].angle = rear.rotation;
        vWheels[1].spin.rotation.x = vWheels[1].angle;
        tail.color.set(braking ? '#ff2a1a' : '#8f1010');
      },
    };
  }

  // Body shell.
  const zs = new Set<number>(STATIONS.map((s) => s[0]));
  for (let z = 2.24; z > -2.22; z -= 0.14) zs.add(+z.toFixed(3));
  for (const wz of [CAR.frontZ, CAR.rearZ]) {
    for (const d of [-ARCH, -ARCH + 0.04, -ARCH * 0.72, 0, ARCH * 0.72, ARCH - 0.04, ARCH]) zs.add(+(wz + d).toFixed(3));
  }
  const stations = [...zs].sort((a, b) => b - a).map(station);
  const rings = stations.map((s) => ({ z: s.z, pts: ring(s) }));
  add(loft(rings, 0, 1), plastic);
  add(loft(rings, 1, 2), plastic);
  add(loft(rings, 2, 3), plastic);
  add(loft(rings, 3, 6), paint);
  add(loft(rings, 6, 8), paint);
  add(cap(rings[0].z, rings[0].pts, true), paint);
  add(cap(rings[rings.length - 1].z, rings[rings.length - 1].pts, false), paint);

  // Greenhouse.
  const base = (x: number) => [x, 0.19, 0.86];
  const roofF = (x: number) => [x, 0.67, 0.08];
  const roofR = (x: number) => [x, 0.69, -0.72];
  const rear = (x: number) => [x, 0.27, -1.55];
  const [bw, rw, tw] = [0.78, 0.6, 0.76];
  add(quads([[base(bw), base(-bw), roofF(-rw), roofF(rw)]]), glass);
  add(quads([[roofR(rw), roofR(-rw), rear(-tw), rear(tw)]]), glass);
  add(
    quads([
      [roofF(rw), roofF(-rw), roofR(-rw), roofR(rw)],
    ]),
    black,
  );
  for (const m of [1, -1]) {
    add(quads([[base(bw * m), roofF(rw * m), roofR(rw * m), rear(tw * m)]]), glass);
    const beam = (a: number[], b: number[], t: number) => {
      const from = new THREE.Vector3(...(a as [number, number, number]));
      const to = new THREE.Vector3(...(b as [number, number, number]));
      const mesh = add(new THREE.BoxGeometry(t, t, from.distanceTo(to) + t * 0.5), black);
      mesh.position.copy(from).add(to).multiplyScalar(0.5);
      mesh.lookAt(to);
    };
    beam(base(bw * m), roofF(rw * m), 0.07);
    beam(roofF(rw * m), roofR(rw * m), 0.07);
    beam(roofR(rw * m), rear(tw * m), 0.11);
    beam([bw * m * 0.99, 0.2, -0.45], [rw * m * 1.01, 0.68, -0.42], 0.06);
  }

  // Racing stripes following the bodywork.
  const topAt = (s: ReturnType<typeof station>, x: number) => lerp(s.top, lerp(s.belt, s.top, 0.82), x / (s.w * 0.46));
  for (const m of [1, -1]) {
    const [x0, x1] = [0.09 * m, 0.25 * m];
    for (const [front, back] of [
      [2.14, 0.86],
      [-1.55, -2.14],
    ]) {
      const strip: number[][][] = [];
      const run = stations.filter((s) => s.z <= front + 0.001 && s.z >= back - 0.001);
      for (let i = 0; i < run.length - 1; i++) {
        const a = run[i];
        const b = run[i + 1];
        strip.push([
          [x0, topAt(a, 0.09) + 0.008, a.z],
          [x1, topAt(a, 0.25) + 0.008, a.z],
          [x1, topAt(b, 0.25) + 0.008, b.z],
          [x0, topAt(b, 0.09) + 0.008, b.z],
        ]);
      }
      add(quads(strip), stripe);
    }
    add(
      quads([
        [
          [x0, 0.678, 0.08],
          [x1, 0.678, 0.08],
          [x1, 0.698, -0.72],
          [x0, 0.698, -0.72],
        ],
      ]),
      stripe,
    );
  }

  // Lamps.
  for (const m of [1, -1]) {
    box(0.34, 0.055, 0.14, 0.55 * m, -0.028, 2.14, headlight, 0.45).rotation.y = 0.28 * m;
    box(0.36, 0.09, 0.05, 0.6 * m, 0.13, -2.235, tail);
    box(0.14, 0.05, 0.05, 0.22 * m, -0.07, -2.225, reverse);
    // Mirrors, side skirts, exhausts, wing stands.
    box(0.2, 0.11, 0.13, 1.0 * m, 0.33, 0.56, paint);
    box(0.14, 0.035, 0.06, 0.88 * m, 0.28, 0.58, plastic);
    box(0.07, 0.1, 1.72, 0.9 * m, -0.31, 0.03, plastic);
    const exhaust = add(new THREE.CylinderGeometry(0.075, 0.075, 0.16, 12), chrome);
    exhaust.rotation.x = Math.PI / 2;
    exhaust.position.set(0.46 * m, -0.23, -2.2);
    if (appearance.wing === 'gt') {
      box(0.06, 0.2, 0.12, 0.56 * m, 0.38, -1.99, plastic);
      box(0.05, 0.17, 0.34, 0.9 * m, 0.5, -2.03, black);
    }
  }
  box(0.9, 0.028, 0.03, 0, 0.13, -2.235, tail);
  if (appearance.wing === 'gt') {
    box(1.82, 0.05, 0.34, 0, 0.5, -2.03, black, 0.08);
  } else if (appearance.wing === 'lip') {
    box(1.56, 0.06, 0.14, 0, 0.31, -2.14, black, 0.18);
  }
  box(1.62, 0.045, 0.34, 0, -0.335, 2.06, plastic);
  box(1.5, 0.11, 0.2, 0, -0.26, -2.12, plastic);
  for (const x of [-0.5, -0.17, 0.17, 0.5]) box(0.03, 0.13, 0.24, x, -0.28, -2.14, gunmetal);
  box(0.9, 0.11, 0.04, 0, -0.19, 2.245, plastic);

  // Wheels.
  const tyreProfile = [
    [0.255, -0.13],
    [0.33, -0.142],
    [0.355, -0.118],
    [0.36, -0.07],
    [0.36, 0.07],
    [0.355, 0.118],
    [0.33, 0.142],
    [0.255, 0.13],
  ].map(([r, y]) => new THREE.Vector2(r, y));
  const tyreGeometry = new THREE.LatheGeometry(tyreProfile, 28).rotateZ(Math.PI / 2);
  const wheels = [0, 1, 2, 3].map((i) => {
    const left = i % 2 === 0;
    const out = left ? 1 : -1;
    const steer = new THREE.Group();
    const spin = new THREE.Group();
    steer.position.set(out * CAR.halfTrack, WHEEL_Y, i < 2 ? CAR.frontZ : CAR.rearZ);
    steer.add(spin);
    root.add(steer);
    add(tyreGeometry, rubber, spin);
    const barrel = add(new THREE.CylinderGeometry(0.258, 0.258, 0.24, 24, 1, true).rotateZ(Math.PI / 2), gunmetal, spin);
    barrel.castShadow = false;
    add(new THREE.TorusGeometry(0.25, 0.018, 8, 28).rotateY(Math.PI / 2).translate(out * 0.125, 0, 0), chrome, spin);
    for (let k = 0; k < 5; k++) {
      for (const skew of [-0.13, 0.13]) {
        const spoke = add(new THREE.BoxGeometry(0.035, 0.22, 0.038).translate(0, 0.14, 0), chrome, spin);
        spoke.position.x = out * 0.105;
        spoke.rotation.x = (k / 5) * Math.PI * 2 + skew;
      }
    }
    add(new THREE.CylinderGeometry(0.065, 0.075, 0.06, 12).rotateZ(Math.PI / 2).translate(out * 0.12, 0, 0), gunmetal, spin);
    add(new THREE.CylinderGeometry(0.2, 0.2, 0.03, 24).rotateZ(Math.PI / 2), gunmetal, spin);
    const caliper = add(new THREE.BoxGeometry(0.07, 0.13, 0.11), paint, steer);
    caliper.position.set(out * 0.035, 0.07, i < 2 ? -0.16 : 0.16);
    return { steer, spin, angle: 0 };
  });

  return {
    root,
    update(states, braking, reversing, handbrake) {
      states.forEach((state, i) => {
        const w = wheels[i];
        w.steer.position.y = CAR.connectionY - state.suspension;
        w.steer.rotation.y = state.steering;
        // Handbrake locks the rear wheels visually.
        if (!(handbrake && i >= 2)) w.angle = state.rotation;
        w.spin.rotation.x = w.angle;
      });
      tail.color.set(braking ? '#ff2a1a' : '#8f1010');
      reverse.color.set(reversing ? '#ffffff' : '#4a4650');
    },
  };
}
