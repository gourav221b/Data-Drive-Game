/** Tyre smoke, dust and skid marks. */
import * as THREE from 'three';
import type { WheelState } from '../physics/vehicle';

const SMOKE = 420;
const MARKS = 3000;

export function createEffects() {
  const group = new THREE.Group();

  // --- Particles ---
  const positions = new Float32Array(SMOKE * 3);
  const colors = new Float32Array(SMOKE * 3);
  const sizes = new Float32Array(SMOKE);
  const alphas = new Float32Array(SMOKE);
  const particles = Array.from({ length: SMOKE }, () => ({ v: new THREE.Vector3(), age: 1, life: 1, size: 1, alpha: 0 }));
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('tint', new THREE.BufferAttribute(colors, 3));
  geometry.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('alpha', new THREE.BufferAttribute(alphas, 1));
  const material = new THREE.ShaderMaterial({
    uniforms: { scale: { value: 600 } },
    vertexShader: /* glsl */ `
      attribute float size; attribute float alpha; attribute vec3 tint;
      uniform float scale;
      varying float vAlpha; varying vec3 vTint;
      void main() {
        vAlpha = alpha; vTint = tint;
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = min(size * scale / -mv.z, 420.0);
        // Fade puffs that are about to hit the lens.
        vAlpha *= smoothstep(1.5, 5.0, -mv.z);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying float vAlpha; varying vec3 vTint;
      void main() {
        float d = length(gl_PointCoord - 0.5);
        float a = smoothstep(0.5, 0.08, d) * vAlpha;
        if (a < 0.004) discard;
        gl_FragColor = vec4(vTint, a);
        #include <colorspace_fragment>
      }`,
    transparent: true,
    depthWrite: false,
  });
  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;
  group.add(points);
  let cursor = 0;

  const emit = (at: THREE.Vector3, carVelocity: THREE.Vector3, color: THREE.Color, alpha: number, size: number) => {
    const i = cursor;
    cursor = (cursor + 1) % SMOKE;
    const p = particles[i];
    p.age = 0;
    p.life = 0.7 + Math.random() * 0.8;
    p.size = size * (0.7 + Math.random() * 0.6);
    p.alpha = alpha;
    p.v.set(
      carVelocity.x * 0.22 + (Math.random() - 0.5) * 1.6,
      0.6 + Math.random() * 1.1,
      carVelocity.z * 0.22 + (Math.random() - 0.5) * 1.6,
    );
    positions.set([at.x + (Math.random() - 0.5) * 0.3, at.y + 0.15, at.z + (Math.random() - 0.5) * 0.3], i * 3);
    colors.set([color.r, color.g, color.b], i * 3);
  };

  // --- Skid marks ---
  const markPositions = new Float32Array(MARKS * 4 * 3);
  const markColors = new Float32Array(MARKS * 4 * 4);
  const markIndices = new Uint32Array(MARKS * 6);
  for (let i = 0; i < MARKS; i++) {
    const v = i * 4;
    markIndices.set([v, v + 1, v + 2, v + 1, v + 3, v + 2], i * 6);
  }
  const marks = new THREE.BufferGeometry();
  const markPos = new THREE.BufferAttribute(markPositions, 3).setUsage(THREE.DynamicDrawUsage);
  const markCol = new THREE.BufferAttribute(markColors, 4).setUsage(THREE.DynamicDrawUsage);
  marks.setAttribute('position', markPos);
  marks.setAttribute('color', markCol);
  marks.setIndex(new THREE.BufferAttribute(markIndices, 1));
  const markMesh = new THREE.Mesh(
    marks,
    new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
    }),
  );
  markMesh.frustumCulled = false;
  group.add(markMesh);
  let mark = 0;
  let marksDirty = false;
  const last: ({ a: THREE.Vector3; b: THREE.Vector3; c: THREE.Vector3 } | null)[] = [null, null, null, null];

  const dir = new THREE.Vector3();
  const side = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  const dark = new THREE.Color('#141114');
  const mud = new THREE.Color('#46331f');

  const skid = (i: number, point: THREE.Vector3, strength: number, color: THREE.Color) => {
    const prev = last[i];
    const centre = point.clone();
    centre.y += 0.025;
    if (!prev) {
      last[i] = { a: centre.clone(), b: centre.clone(), c: centre };
      return;
    }
    const length = centre.distanceTo(prev.c);
    if (length < 0.3) return;
    if (length > 5) {
      last[i] = null;
      return;
    }
    dir.subVectors(centre, prev.c).normalize();
    side.crossVectors(up, dir).normalize().multiplyScalar(0.13);
    const a = centre.clone().add(side);
    const b = centre.clone().sub(side);
    const fresh = prev.a.equals(prev.b);
    const pa = fresh ? prev.c.clone().add(side) : prev.a;
    const pb = fresh ? prev.c.clone().sub(side) : prev.b;
    const k = mark * 12;
    markPositions.set([pa.x, pa.y, pa.z, pb.x, pb.y, pb.z, a.x, a.y, a.z, b.x, b.y, b.z], k);
    for (let v = 0; v < 4; v++) markColors.set([color.r, color.g, color.b, strength], mark * 16 + v * 4);
    mark = (mark + 1) % MARKS;
    marksDirty = true;
    last[i] = { a, b, c: centre };
  };

  const smokeWhite = new THREE.Color('#cfc4c6');
  const dust = new THREE.Color('#a37d55');
  let emitClock = 0;

  return {
    group,
    setViewport(heightPx: number, fov: number) {
      material.uniforms.scale.value = heightPx / (2 * Math.tan((fov * Math.PI) / 360));
    },
    clear() {
      markColors.fill(0);
      marksDirty = true;
      last.fill(null);
      alphas.fill(0);
      particles.forEach((p) => (p.age = p.life));
    },
    /** Called once per rendered frame with the current wheel states. */
    update(dt: number, wheels: WheelState[], velocity: THREE.Vector3, drift: number, handbrake: boolean, wheelspin: boolean) {
      const speed = velocity.length();
      emitClock += dt;
      const tick = emitClock > 1 / 45;
      if (tick) emitClock = 0;
      wheels.forEach((w, i) => {
        const rear = i >= 2;
        const sliding =
          w.contact && ((w.slip > 3.2 && speed > 5) || (rear && handbrake && speed > 4) || (rear && wheelspin));
        const amount = Math.min(1, w.slip / 9 + (rear ? drift * 0.5 : 0) + (wheelspin && rear ? 0.5 : 0));
        if (sliding) skid(i, w.point, 0.25 + amount * 0.45, w.surface === 'grass' ? mud : dark);
        else last[i] = null;
        if (!tick || !w.contact) return;
        if (w.surface !== 'asphalt' && speed > 8) {
          if (rear || Math.random() < 0.4) emit(w.point, velocity, dust, 0.34, 1.3);
        } else if (sliding && (amount > 0.35 || wheelspin)) {
          emit(w.point, velocity, smokeWhite, 0.14 + amount * 0.2, 1.1);
        }
      });
      for (let i = 0; i < SMOKE; i++) {
        const p = particles[i];
        if (p.age >= p.life) {
          alphas[i] = 0;
          continue;
        }
        p.age += dt;
        const t = p.age / p.life;
        p.v.multiplyScalar(1 - 1.6 * dt);
        positions[i * 3] += p.v.x * dt;
        positions[i * 3 + 1] += p.v.y * dt;
        positions[i * 3 + 2] += p.v.z * dt;
        sizes[i] = p.size * (0.6 + t * 2.4);
        alphas[i] = p.alpha * Math.max(0, 1 - t) * Math.min(1, t * 7);
      }
      geometry.attributes.position.needsUpdate = true;
      geometry.attributes.tint.needsUpdate = true;
      geometry.attributes.size.needsUpdate = true;
      geometry.attributes.alpha.needsUpdate = true;
      if (marksDirty) {
        markPos.needsUpdate = true;
        markCol.needsUpdate = true;
        marksDirty = false;
      }
    },
  };
}
