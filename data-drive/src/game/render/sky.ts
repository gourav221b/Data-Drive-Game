import * as THREE from 'three';

export type SkyThemeId = 'sunset' | 'coastal' | 'twilight' | 'alpine';

export interface SkyTheme {
  id: SkyThemeId;
  label: string;
  haze: string;
  horizonA: [number, number, number];
  horizonB: [number, number, number];
  mid: [number, number, number];
  zenith: [number, number, number];
  cloudDark: [number, number, number];
  cloudLit: [number, number, number];
  sunColor: string;
  sunIntensity: number;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  fogDensity: number;
}

export const SKY_THEMES: Record<SkyThemeId, SkyTheme> = {
  sunset: {
    id: 'sunset',
    label: 'Ember Sunset',
    haze: '#d79a86',
    horizonA: [0.62, 0.27, 0.27],
    horizonB: [1.0, 0.46, 0.17],
    mid: [0.3, 0.2, 0.42],
    zenith: [0.028, 0.06, 0.19],
    cloudDark: [0.22, 0.13, 0.27],
    cloudLit: [1.25, 0.52, 0.3],
    sunColor: '#ffbe86',
    sunIntensity: 3.1,
    hemiSky: '#aebcff',
    hemiGround: '#74503a',
    hemiIntensity: 1.35,
    fogDensity: 0.0016,
  },
  coastal: {
    id: 'coastal',
    label: 'Coastal Day',
    haze: '#9ecae6',
    horizonA: [0.58, 0.78, 0.92],
    horizonB: [0.92, 0.96, 1.0],
    mid: [0.22, 0.52, 0.86],
    zenith: [0.05, 0.2, 0.55],
    cloudDark: [0.58, 0.68, 0.78],
    cloudLit: [1.05, 1.05, 1.02],
    sunColor: '#fff5dd',
    sunIntensity: 3.2,
    hemiSky: '#cbe8ff',
    hemiGround: '#4a6650',
    hemiIntensity: 1.5,
    fogDensity: 0.0012,
  },
  twilight: {
    id: 'twilight',
    label: 'Circuit Dusk',
    haze: '#2b2d4d',
    horizonA: [0.16, 0.18, 0.38],
    horizonB: [0.62, 0.24, 0.52],
    mid: [0.08, 0.09, 0.24],
    zenith: [0.015, 0.02, 0.07],
    cloudDark: [0.08, 0.08, 0.16],
    cloudLit: [0.65, 0.32, 0.6],
    sunColor: '#d0d8ff',
    sunIntensity: 1.9,
    hemiSky: '#6b78d6',
    hemiGround: '#242038',
    hemiIntensity: 1.15,
    fogDensity: 0.0019,
  },
  alpine: {
    id: 'alpine',
    label: 'Alpine Mist',
    haze: '#b8c8dc',
    horizonA: [0.68, 0.76, 0.86],
    horizonB: [0.95, 0.9, 0.88],
    mid: [0.36, 0.48, 0.7],
    zenith: [0.12, 0.22, 0.42],
    cloudDark: [0.46, 0.52, 0.62],
    cloudLit: [1.05, 1.02, 1.0],
    sunColor: '#eef4ff',
    sunIntensity: 2.9,
    hemiSky: '#d4e4ff',
    hemiGround: '#545c58',
    hemiIntensity: 1.45,
    fogDensity: 0.0021,
  },
};

export const SUN_DIR = new THREE.Vector3(0.62, 0.3, 0.52).normalize();
export const HAZE = new THREE.Color(SKY_THEMES.sunset.haze);

const vertex = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }
`;

const fragment = /* glsl */ `
  uniform vec3 sunDir;
  uniform vec3 haze;
  uniform vec3 horizonA;
  uniform vec3 horizonB;
  uniform vec3 mid;
  uniform vec3 zenith;
  uniform vec3 cloudDark;
  uniform vec3 cloudLit;
  uniform float time;
  varying vec3 vDir;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
  }
  float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * noise(p); p *= 2.07; a *= 0.5; }
    return s;
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    float s = max(dot(d, sunDir), 0.0);
    float toSun = max(dot(normalize(d.xz), normalize(sunDir.xz)), 0.0);

    vec3 horizon = mix(horizonA, horizonB, pow(toSun, 2.0));
    vec3 col = mix(horizon, mid, smoothstep(0.02, 0.24, h));
    col = mix(col, zenith, smoothstep(0.2, 0.72, h));
    col = mix(haze, col, smoothstep(-0.015, 0.085, h));

    col += horizonB * pow(s, 7.0) * 0.45;
    col += mix(horizonB, vec3(1.0), 0.35) * pow(s, 90.0) * 0.9;
    col += vec3(1.0, 0.94, 0.82) * smoothstep(0.99935, 0.99965, s) * 6.0;

    if (h > 0.0) {
      vec2 uv = d.xz / (h + 0.16);
      float c = fbm(uv * vec2(0.9, 2.2) + vec2(time * 0.006, 0.0));
      float cover = smoothstep(0.5, 0.78, c) * smoothstep(0.035, 0.14, h) * (1.0 - smoothstep(0.38, 0.66, h));
      vec3 cloud = mix(cloudDark, cloudLit, pow(s, 2.0) * 0.85 + 0.12);
      cloud += horizonA * 0.15 * smoothstep(0.6, 0.5, c);
      col = mix(col, cloud, cover * 0.85);
    }

    gl_FragColor = vec4(col, 1.0);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export function createSky(theme: SkyTheme = SKY_THEMES.sunset) {
  const material = new THREE.ShaderMaterial({
    uniforms: {
      sunDir: { value: SUN_DIR },
      haze: { value: new THREE.Color(theme.haze) },
      horizonA: { value: new THREE.Vector3(...theme.horizonA) },
      horizonB: { value: new THREE.Vector3(...theme.horizonB) },
      mid: { value: new THREE.Vector3(...theme.mid) },
      zenith: { value: new THREE.Vector3(...theme.zenith) },
      cloudDark: { value: new THREE.Vector3(...theme.cloudDark) },
      cloudLit: { value: new THREE.Vector3(...theme.cloudLit) },
      time: { value: 0 },
    },
    vertexShader: vertex,
    fragmentShader: fragment,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
  });
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(1000, 32, 24), material);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}

export function applySkyTheme(sky: THREE.Mesh, theme: SkyTheme) {
  const u = (sky.material as THREE.ShaderMaterial).uniforms;
  u.haze.value.set(theme.haze);
  u.horizonA.value.set(...theme.horizonA);
  u.horizonB.value.set(...theme.horizonB);
  u.mid.value.set(...theme.mid);
  u.zenith.value.set(...theme.zenith);
  u.cloudDark.value.set(...theme.cloudDark);
  u.cloudLit.value.set(...theme.cloudLit);
}

/** Pre-filtered sky used for reflections on paint, glass and metal. */
export function createEnvironment(renderer: THREE.WebGLRenderer, sky: THREE.Mesh) {
  const scene = new THREE.Scene();
  const clone = sky.clone();
  clone.scale.setScalar(0.05);
  scene.add(clone);
  const ground = new THREE.Mesh(
    new THREE.CircleGeometry(40, 32),
    new THREE.MeshBasicMaterial({ color: '#3a2d28' }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -3;
  scene.add(ground);
  const pmrem = new THREE.PMREMGenerator(renderer);
  const env = pmrem.fromScene(scene, 0.02).texture;
  pmrem.dispose();
  return env;
}
