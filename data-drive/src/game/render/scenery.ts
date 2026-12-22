import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { gantryPostOffset } from '../physics/world';
import type { Track } from '../track/track';
import { mulberry32, Noise2D } from '../util';
import type { Layout, Placed } from '../world/layout';
import type { Terrain } from '../world/terrain';
import { HAZE } from './sky';
import { bannerTexture, chevronTexture, distanceTexture } from './textures';

/** Flat colour baked into vertices so parts can be merged into one mesh. */
function paint(geometry: THREE.BufferGeometry, bottom: string, top = bottom) {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  g.deleteAttribute('uv');
  const pos = g.getAttribute('position');
  g.computeBoundingBox();
  const { min, max } = g.boundingBox!;
  const a = new THREE.Color(bottom);
  const b = new THREE.Color(top);
  const c = new THREE.Color();
  const colors = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) {
    c.copy(a).lerp(b, (pos.getY(i) - min.y) / (max.y - min.y || 1));
    colors.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

function pineGeometry() {
  const parts = [paint(new THREE.CylinderGeometry(0.18, 0.3, 2, 6).translate(0, 1, 0), '#4a3022')];
  const tiers: [number, number, number][] = [
    [2.1, 2.7, 2.5],
    [1.7, 2.5, 3.9],
    [1.25, 2.3, 5.2],
    [0.8, 2.0, 6.4],
  ];
  tiers.forEach(([r, h, y], i) =>
    parts.push(paint(new THREE.ConeGeometry(r, h, 8).rotateY(i * 0.7).translate(0, y, 0), '#6f8f6a', '#dfe8b8')),
  );
  return mergeGeometries(parts)!;
}

function broadleafGeometry() {
  const parts = [paint(new THREE.CylinderGeometry(0.2, 0.34, 2.8, 6).translate(0, 1.4, 0), '#6b4a36')];
  const blobs: [number, number, number, number][] = [
    [1.9, 0, 3.9, 0],
    [1.35, 1.2, 3.3, 0.4],
    [1.3, -1.1, 3.5, -0.5],
    [1.25, 0.1, 5.1, 0.2],
  ];
  blobs.forEach(([r, x, y, z]) =>
    parts.push(paint(new THREE.IcosahedronGeometry(r, 0).translate(x, y, z), '#a99a86', '#ffffff')),
  );
  return mergeGeometries(parts)!;
}

function rockGeometry() {
  const g = new THREE.DodecahedronGeometry(1, 0);
  const rand = mulberry32(3);
  const pos = g.getAttribute('position');
  const seen = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    const key = `${pos.getX(i).toFixed(3)},${pos.getY(i).toFixed(3)},${pos.getZ(i).toFixed(3)}`;
    let k = seen.get(key);
    if (k === undefined) seen.set(key, (k = 0.7 + rand() * 0.55));
    pos.setXYZ(i, pos.getX(i) * k, pos.getY(i) * k * 0.72, pos.getZ(i) * k);
  }
  return paint(g, '#6a5750', '#b59c8b');
}

function grassGeometry() {
  const rand = mulberry32(8);
  const positions: number[] = [];
  const colors: number[] = [];
  const low = new THREE.Color('#6d6f2e');
  const tip = new THREE.Color('#e6c46a');
  for (let i = 0; i < 9; i++) {
    const a = rand() * Math.PI * 2;
    const r = rand() * 0.4;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    const h = 0.32 + rand() * 0.42;
    const w = 0.05;
    const lean = (rand() - 0.5) * 0.3;
    positions.push(x - w, 0, z, x + w, 0, z, x + lean, h, z + lean * 0.6);
    for (const col of [low, low, tip]) colors.push(col.r, col.g, col.b);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  // Light blades like the ground they grow from.
  g.setAttribute(
    'normal',
    new THREE.Float32BufferAttribute(new Array(positions.length / 3).fill([0, 1, 0]).flat(), 3),
  );
  return g;
}

/** Splits instances into tiles so off-screen ones are culled. */
function instanced(
  items: Placed[],
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  tile: number,
  tint: (t: number, color: THREE.Color) => void,
  shadows: boolean,
) {
  const group = new THREE.Group();
  const buckets = new Map<string, Placed[]>();
  for (const item of items) {
    const key = `${Math.floor(item.x / tile)},${Math.floor(item.z / tile)}`;
    let list = buckets.get(key);
    if (!list) buckets.set(key, (list = []));
    list.push(item);
  }
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const color = new THREE.Color();
  for (const list of buckets.values()) {
    const mesh = new THREE.InstancedMesh(geometry, material, list.length);
    list.forEach((item, i) => {
      q.setFromAxisAngle(up, item.rot);
      m.compose(new THREE.Vector3(item.x, item.y, item.z), q, new THREE.Vector3().setScalar(item.scale));
      mesh.setMatrixAt(i, m);
      tint(item.tint, color);
      mesh.setColorAt(i, color);
    });
    mesh.castShadow = shadows;
    mesh.receiveShadow = true;
    mesh.computeBoundingSphere();
    group.add(mesh);
  }
  return group;
}

function createVegetation(layout: Layout) {
  const group = new THREE.Group();
  const leaf = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const stone = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
  const blade = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  const pineColors = ['#4d7a57', '#3f6b4e', '#668a54', '#557f62'].map((c) => new THREE.Color(c));
  const autumn = ['#e06a2c', '#f0a22f', '#c4452b', '#d9842b', '#b8a234'].map((c) => new THREE.Color(c));
  group.add(
    instanced(layout.pines, pineGeometry(), leaf, 220, (t, c) => c.copy(pineColors[Math.floor(t * 3.999)]), true),
    instanced(layout.broadleaf, broadleafGeometry(), leaf, 220, (t, c) => c.copy(autumn[Math.floor(t * 4.999)]), true),
    instanced(layout.rocks, rockGeometry(), stone, 260, (t, c) => c.setScalar(0.85 + t * 0.3), true),
    instanced(layout.grass, grassGeometry(), blade, 110, (t, c) => c.setScalar(0.8 + t * 0.35), false),
  );
  return group;
}

function createRails(track: Track, layout: Layout) {
  const group = new THREE.Group();
  const profile: [number, number][] = [
    [0, 0.42],
    [0.09, 0.51],
    [0.01, 0.6],
    [0.09, 0.69],
    [0, 0.78],
  ];
  const positions: number[] = [];
  const posts = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.1, 1.05, 0.14),
    new THREE.MeshStandardMaterial({ color: '#4d4a52', metalness: 0.6, roughness: 0.5 }),
    layout.rails.length,
  );
  const reflectors = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.05, 0.14, 0.06),
    new THREE.MeshBasicMaterial({ color: '#ffb23e', toneMapped: false }),
    Math.ceil(layout.rails.length / 3),
  );
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  let r = 0;
  layout.rails.forEach((seg, i) => {
    const dx = seg.bx - seg.ax;
    const dz = seg.bz - seg.az;
    const len = Math.hypot(dx, dz) || 1;
    // Unit vector from the rail towards the road.
    const ix = (dz / len) * seg.side;
    const iz = (-dx / len) * seg.side;
    for (let k = 0; k < profile.length - 1; k++) {
      const [o0, h0] = profile[k];
      const [o1, h1] = profile[k + 1];
      const a = [seg.ax + ix * o0, seg.ay + h0, seg.az + iz * o0];
      const b = [seg.bx + ix * o0, seg.by + h0, seg.bz + iz * o0];
      const c = [seg.ax + ix * o1, seg.ay + h1, seg.az + iz * o1];
      const d = [seg.bx + ix * o1, seg.by + h1, seg.bz + iz * o1];
      positions.push(...a, ...b, ...c, ...b, ...d, ...c);
    }
    q.setFromAxisAngle(up, Math.atan2(dx, dz));
    m.compose(new THREE.Vector3(seg.ax - ix * 0.07, seg.ay + 0.36, seg.az - iz * 0.07), q, one);
    posts.setMatrixAt(i, m);
    if (i % 3 === 0) {
      m.compose(new THREE.Vector3(seg.ax + ix * 0.12, seg.ay + 0.87, seg.az + iz * 0.12), q, one);
      reflectors.setMatrixAt(r++, m);
    }
  });
  reflectors.count = r;
  const beam = new THREE.BufferGeometry();
  beam.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  beam.computeVertexNormals();
  const rail = new THREE.Mesh(
    beam,
    new THREE.MeshStandardMaterial({ color: '#c9c6cc', metalness: 0.75, roughness: 0.34, side: THREE.DoubleSide }),
  );
  rail.castShadow = rail.receiveShadow = true;
  posts.castShadow = true;
  group.add(rail, posts, reflectors);
  void track;
  return group;
}

function createSigns(track: Track, layout: Layout) {
  const group = new THREE.Group();
  const postMaterial = new THREE.MeshLambertMaterial({ color: '#3b363d' });
  const chevrons = [chevronTexture(true), chevronTexture(false)].map(
    (map) => new THREE.MeshLambertMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.28 }),
  );
  const offset = track.halfWidth + track.shoulder + 1.3;
  const sign = (s: number, lateral: number, w: number, h: number, y: number, face: THREE.Material) => {
    const i = track.indexAtS(s);
    const q = track.samples[i];
    const g = new THREE.Group();
    g.position.copy(track.pointAt(s, lateral));
    g.rotation.y = Math.atan2(-q.tx, -q.tz);
    const board = new THREE.Mesh(new THREE.PlaneGeometry(w, h), face);
    board.position.y = y;
    const back = new THREE.Mesh(new THREE.PlaneGeometry(w, h), postMaterial);
    back.position.set(0, y, -0.03);
    back.rotation.y = Math.PI;
    g.add(board, back);
    for (const side of [-w * 0.35, w * 0.35]) {
      const post = new THREE.Mesh(new THREE.BoxGeometry(0.1, y + 0.6, 0.1), postMaterial);
      post.position.set(side, y / 2 - 0.3, -0.06);
      g.add(post);
    }
    group.add(g);
  };

  const boards = new Map<string, THREE.Material>();
  const distance = (label: string) => {
    let m = boards.get(label);
    if (!m) boards.set(label, (m = new THREE.MeshLambertMaterial({ map: distanceTexture(label) })));
    return m;
  };

  for (const corner of layout.corners) {
    if (corner.minRadius > 55) continue;
    const from = track.samples[corner.from].s;
    const to = track.samples[corner.to].s;
    const outside = corner.dir * offset;
    const face = chevrons[corner.dir > 0 ? 0 : 1];
    for (const t of [0.3, 0.55, 0.8]) sign(from + (to - from) * t, outside, 2.6, 0.82, 1.55, face);
    if (corner.minRadius < 42) {
      for (const [back, label] of [
        [100, '100'],
        [50, '50'],
      ] as const) {
        sign(from - back, track.halfWidth + track.shoulder - 0.1, 0.8, 1.0, 1.25, distance(label));
      }
    }
  }
  return group;
}

function createGantry(track: Track) {
  const group = new THREE.Group();
  const offset = gantryPostOffset(track);
  const q = track.samples[0];
  group.position.copy(track.pointAt(0, 0));
  group.rotation.y = Math.atan2(-q.tx, -q.tz);
  const steel = new THREE.MeshStandardMaterial({ color: '#2b2733', metalness: 0.7, roughness: 0.45 });
  for (const side of [-1, 1]) {
    const post = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.32, 7.6, 10), steel);
    post.position.set(side * offset, 3.5, 0);
    post.castShadow = true;
    group.add(post);
  }
  const width = offset * 2;
  const map = bannerTexture('DATA DRIVE', 'EMBER PASS  ·  START / FINISH');
  const faceMaterial = new THREE.MeshBasicMaterial({ map, toneMapped: false, color: '#d8d8d8' });
  const beam = new THREE.Mesh(new THREE.BoxGeometry(width, 1.9, 0.34), steel);
  beam.position.y = 6.45;
  beam.castShadow = true;
  group.add(beam);
  for (const side of [-1, 1]) {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(width - 0.8, (width - 0.8) * (144 / 1024)), faceMaterial);
    face.position.set(0, 6.45, side * 0.18);
    if (side < 0) face.rotation.y = Math.PI;
    group.add(face);
  }
  return group;
}

export interface Checkpoints {
  group: THREE.Group;
  positions: number[];
  highlight(index: number): void;
}

export function createCheckpoints(track: Track, count: number): Checkpoints {
  const group = new THREE.Group();
  const positions = Array.from({ length: count }, (_, i) => ((i + 1) * track.length) / count);
  const idle = new THREE.MeshBasicMaterial({ color: '#8d7c96', toneMapped: false });
  const live = new THREE.MeshBasicMaterial({ color: '#3ef0ff', toneMapped: false });
  const beam = new THREE.MeshBasicMaterial({
    color: '#3ef0ff',
    transparent: true,
    opacity: 0.16,
    side: THREE.DoubleSide,
    depthWrite: false,
    toneMapped: false,
  });
  const offset = track.halfWidth + 0.9;
  const markers: { posts: THREE.Mesh[]; curtain: THREE.Mesh }[] = [];
  // The last checkpoint is the start/finish line, which already has its gantry.
  for (let i = 0; i < count - 1; i++) {
    const s = positions[i];
    const q = track.samples[track.indexAtS(s)];
    const g = new THREE.Group();
    g.position.copy(track.pointAt(s, 0));
    g.rotation.y = Math.atan2(q.tx, q.tz);
    const posts = [-1, 1].map((side) => {
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 3.2, 8), idle);
      post.position.set(side * offset, 1.6, 0);
      g.add(post);
      return post;
    });
    const curtain = new THREE.Mesh(new THREE.PlaneGeometry(offset * 2, 0.5), beam);
    curtain.position.y = 3.05;
    g.add(curtain);
    group.add(g);
    markers.push({ posts, curtain });
  }
  return {
    group,
    positions,
    highlight(index) {
      markers.forEach((m, i) => {
        m.posts.forEach((p) => (p.material = i === index ? live : idle));
        m.curtain.visible = i === index;
      });
    },
  };
}

/** Layered ridges far beyond the playable area, fading into the haze. */
function createRanges(cx: number, cz: number, base: number) {
  const group = new THREE.Group();
  const noise = new Noise2D(41);
  const layers = [
    { radius: 1150, height: 170, color: '#4b3b63', haze: 0.18, seed: 0 },
    { radius: 1500, height: 290, color: '#6a4f79', haze: 0.38, seed: 9 },
    { radius: 1900, height: 420, color: '#8a6686', haze: 0.56, seed: 17 },
  ];
  for (const layer of layers) {
    const segments = 220;
    const positions: number[] = [];
    const colors: number[] = [];
    const top = new THREE.Color(layer.color).lerp(HAZE, layer.haze);
    const bottom = HAZE.clone();
    const point = (i: number) => {
      const a = (i / segments) * Math.PI * 2;
      const n = noise.ridged(Math.cos(a) * 3.1 + layer.seed, Math.sin(a) * 3.1, 5);
      return {
        x: cx + Math.cos(a) * layer.radius,
        z: cz + Math.sin(a) * layer.radius,
        y: base + 20 + n * n * layer.height,
      };
    };
    for (let i = 0; i < segments; i++) {
      const a = point(i);
      const b = point(i + 1);
      const low = base - 120;
      positions.push(a.x, low, a.z, b.x, low, b.z, a.x, a.y, a.z, b.x, low, b.z, b.x, b.y, b.z, a.x, a.y, a.z);
      for (const col of [bottom, bottom, top, bottom, top, top]) colors.push(col.r, col.g, col.b);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, fog: false, side: THREE.DoubleSide }));
    mesh.frustumCulled = false;
    group.add(mesh);
  }
  return group;
}

function createTurbines(track: Track, terrain: Terrain) {
  const group = new THREE.Group();
  const rotors: THREE.Object3D[] = [];
  const white = new THREE.MeshLambertMaterial({ color: '#e9e2e6' });
  const rand = mulberry32(64);
  const spots: THREE.Vector3[] = [];
  for (let tries = 0; tries < 4000 && spots.length < 6; tries++) {
    const x = terrain.x0 + 60 + rand() * (terrain.maxX - terrain.x0 - 120);
    const z = terrain.z0 + 60 + rand() * (terrain.maxZ - terrain.z0 - 120);
    const d = terrain.roadDistAt(x, z);
    if (d < 190 || track.isInside(x, z)) continue;
    const y = terrain.heightAt(x, z);
    if (y < terrain.maxRoadY * 0.6 || spots.some((s) => Math.hypot(s.x - x, s.z - z) < 90)) continue;
    spots.push(new THREE.Vector3(x, y, z));
  }
  for (const p of spots) {
    const g = new THREE.Group();
    g.position.copy(p);
    const tower = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.7, 46, 8), white);
    tower.position.y = 22;
    const head = new THREE.Group();
    head.position.y = 45;
    head.rotation.y = 0.9;
    head.add(new THREE.Mesh(new THREE.BoxGeometry(2, 2, 4.6), white));
    const rotor = new THREE.Group();
    rotor.position.z = 2.7;
    for (let i = 0; i < 3; i++) {
      const blade = new THREE.Mesh(new THREE.BoxGeometry(1.1, 21, 0.25).translate(0, 10.5, 0), white);
      blade.rotation.z = (i * Math.PI * 2) / 3;
      rotor.add(blade);
    }
    rotor.rotation.z = rand() * 6;
    head.add(rotor);
    rotors.push(rotor);
    g.add(tower, head);
    group.add(g);
  }
  return { group, rotors };
}

export function createScenery(track: Track, terrain: Terrain, layout: Layout) {
  const group = new THREE.Group();
  let cx = 0;
  let cz = 0;
  for (const s of track.samples) {
    cx += s.x;
    cz += s.z;
  }
  cx /= track.samples.length;
  cz /= track.samples.length;
  const turbines = createTurbines(track, terrain);
  group.add(
    createVegetation(layout),
    createRails(track, layout),
    createSigns(track, layout),
    createGantry(track),
    createRanges(cx, cz, -10),
    turbines.group,
  );
  return {
    group,
    update(dt: number) {
      for (const r of turbines.rotors) r.rotation.z += dt * 0.9;
    },
  };
}
