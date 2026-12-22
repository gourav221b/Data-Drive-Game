import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { AiPack } from './aiRacers';
import { CarAudio } from './audio';
import { autopilot } from './autopilot';
import { CameraRig, CAMERA_MODES, type CameraMode } from './camera';
import { Input, type Action } from './input';
import { PRESETS, type PresetId } from './physics/presets';
import { Vehicle, type Surface } from './physics/vehicle';
import { createPhysics, FIXED_DT, type PhysicsScene } from './physics/world';
import { createCar, DEFAULT_CAR, type CarAppearance, type CarModel } from './render/carModel';
import { createEffects } from './render/effects';
import { createRoadMesh } from './render/roadMesh';
import { createCheckpoints, createScenery, type Checkpoints } from './render/scenery';
import { applySkyTheme, createEnvironment, createSky, HAZE, SKY_THEMES, SUN_DIR } from './render/sky';
import { createTerrainMesh } from './render/terrainMesh';
import { spawnPose } from './spawn';
import { store } from './store';
import { DEMO_ROUTE, type Route } from './track/route';
import { Track } from './track/track';
import { clamp } from './util';
import { buildLayout } from './world/layout';
import { Terrain } from './world/terrain';

export type Phase = 'loading' | 'menu' | 'driving' | 'paused' | 'finished';
export type Tone = 'info' | 'good' | 'bad';

export interface RaceResults {
  trackName: string;
  time: number;
  bestTime: number | null;
  isNewBest: boolean;
  topSpeedKmh: number;
  bestDriftDeg: number;
  splits: number[];
  preset: PresetId;
  lap: number;
  place: number;
  totalRacers: number;
}

export interface Settings {
  preset: PresetId;
  camera: CameraMode;
  muted: boolean;
}

export interface Telemetry {
  speed: number;
  rpm: number;
  gear: number;
  lapTime: number | null;
  best: number | null;
  last: number | null;
  lap: number;
  checkpoint: number;
  checkpoints: number;
  driftAngle: number;
  surface: Surface;
  wrongWay: boolean;
  x: number;
  z: number;
  heading: number;
  fps: number;
}

export interface GameListener {
  onLoading(message: string, progress: number): void;
  onPhase(phase: Phase): void;
  onSettings(settings: Settings): void;
  onTelemetry(t: Telemetry): void;
  onToast(title: string, detail?: string, tone?: Tone): void;
  onFinish?(results: RaceResults): void;
}

interface BestLap {
  time: number;
  splits: number[];
}

const CHECKPOINTS = 8;
const GRID_OFFSET = 14;

export const formatTime = (t: number) => {
  const m = Math.floor(t / 60);
  return `${m}:${(t - m * 60).toFixed(2).padStart(5, '0')}`;
};

const nextFrame = () => new Promise<void>((resolve) => setTimeout(resolve, 30));

export class Game {
  private renderer!: THREE.WebGLRenderer;
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(60, 1, 0.15, 4000);
  private readonly rig = new CameraRig();
  private readonly audio = new CarAudio();
  private input: Input | null = null;

  private track!: Track;
  private terrain!: Terrain;
  private physics!: PhysicsScene;
  private car!: Vehicle;
  private model!: CarModel;
  private effects!: ReturnType<typeof createEffects>;
  private scenery!: ReturnType<typeof createScenery>;
  private checkpoints!: Checkpoints;
  private readonly worldGroup = new THREE.Group();
  private readonly aiPack = new AiPack();
  private route: Route = DEMO_ROUTE;
  private sky!: THREE.Mesh;
  private sun!: THREE.DirectionalLight;
  private hemi!: THREE.HemisphereLight;
  private env!: THREE.Texture;
  private carAppearance: CarAppearance = DEFAULT_CAR;

  private phase: Phase = 'loading';
  private raf = 0;
  private lastFrame = 0;
  private accumulator = 0;
  private simTime = 0;
  private disposed = false;
  private observer: ResizeObserver | null = null;
  private pixelRatio = 1;
  private frames = 0;
  private frameClock = 0;
  private fps = 60;

  private readonly prevPos = new THREE.Vector3();
  private readonly curPos = new THREE.Vector3();
  private readonly prevQuat = new THREE.Quaternion();
  private readonly curQuat = new THREE.Quaternion();
  private readonly velocity = new THREE.Vector3();

  private s = 0;
  private lapStart: number | null = null;
  private lapCount = 0;
  private nextCheckpoint = 0;
  private splits: number[] = [];
  private last: number | null = null;
  private best: BestLap | null = null;
  private flippedFor = 0;
  private wrongFor = 0;
  private stuckFor = 0;
  private topSpeedKmh = 0;
  private bestDriftDeg = 0;

  settings: Settings = { preset: 'arcade', camera: 'chase', muted: false };

  constructor(
    private readonly container: HTMLElement,
    private readonly listener: GameListener,
  ) {}

  async init() {
    const step = async (message: string, progress: number) => {
      this.listener.onLoading(message, progress);
      await nextFrame();
    };
    this.settings = { ...this.settings, ...store.get<Partial<Settings>>('dd.settings') };
    if (!PRESETS[this.settings.preset]) this.settings.preset = 'arcade';
    if (!CAMERA_MODES.includes(this.settings.camera)) this.settings.camera = 'chase';

    // Fail early, and clearly, if WebGL is unavailable.
    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });

    await step('Starting the physics engine', 0.08);
    await RAPIER.init();
    if (this.disposed) return;
    await step('Surveying the road', 0.2);
    this.track = new Track(DEMO_ROUTE);
    await step('Raising the mountains', 0.32);
    this.terrain = new Terrain(this.track);
    await step('Planting the forest', 0.55);
    const layout = buildLayout(this.track, this.terrain);
    await step('Laying collision geometry', 0.65);
    this.physics = createPhysics(this.track, this.terrain, layout);
    await step('Painting the sunset', 0.8);
    if (this.disposed) return;

    const renderer = this.renderer;
    this.pixelRatio = Math.min(window.devicePixelRatio || 1, 1.6);
    renderer.setPixelRatio(this.pixelRatio);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    this.container.appendChild(renderer.domElement);

    this.scene.fog = new THREE.FogExp2(HAZE.getHex(), 0.0016);
    this.sky = createSky();
    const env = createEnvironment(renderer, this.sky);
    this.env = env;
    this.carAppearance = { ...DEFAULT_CAR, ...store.get<Partial<CarAppearance>>('dd.car') };

    this.sun = new THREE.DirectionalLight('#ffbe86', 3.1);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    const shadow = this.sun.shadow.camera;
    shadow.left = shadow.bottom = -55;
    shadow.right = shadow.top = 55;
    shadow.near = 10;
    shadow.far = 320;
    this.sun.shadow.bias = -0.0005;
    this.sun.shadow.normalBias = 0.06;
    const hemisphere = new THREE.HemisphereLight('#aebcff', '#74503a', 1.35);
    this.hemi = hemisphere;

    this.effects = createEffects();
    this.scenery = createScenery(this.track, this.terrain, layout);
    this.checkpoints = createCheckpoints(this.track, CHECKPOINTS);
    this.worldGroup.add(
      createTerrainMesh(this.terrain),
      createRoadMesh(this.track, layout.corners),
      this.scenery.group,
      this.checkpoints.group,
    );
    this.model = createCar(env, this.carAppearance);
    this.aiPack.build(env, this.track);
    this.scene.add(
      this.sky,
      this.sun,
      this.sun.target,
      hemisphere,
      this.worldGroup,
      this.aiPack.group,
      this.effects.group,
      this.model.root,
    );

    await step('Warming up the engine', 0.94);
    this.car = new Vehicle(this.physics.world, PRESETS[this.settings.preset], this.physics.surfaceAt);
    this.best = store.get<BestLap>(this.bestKey());
    this.placeCar(this.track.length - GRID_OFFSET);
    this.input = new Input(this.action);
    this.audio.setMuted(this.settings.muted);

    this.observer = new ResizeObserver(() => this.resize());
    this.observer.observe(this.container);
    this.resize();
    renderer.compile(this.scene, this.camera);
    document.addEventListener('visibilitychange', this.visibility);

    this.listener.onSettings({ ...this.settings });
    this.setPhase('menu');
    this.lastFrame = performance.now();
    this.raf = requestAnimationFrame(this.tick);
  }

  /** Current car appearance. */
  getCarAppearance(): CarAppearance {
    return { ...this.carAppearance };
  }

  /** Rebuild the car mesh with a new body/paint/stripe/wing/rim configuration. */
  setCarAppearance(appearance: CarAppearance) {
    this.carAppearance = { ...appearance };
    store.set('dd.car', this.carAppearance);
    if (!this.model) return;
    const pos = this.model.root.position.clone();
    const quat = this.model.root.quaternion.clone();
    this.model.root.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => mat.dispose());
      }
    });
    this.scene.remove(this.model.root);
    this.model = createCar(this.env, this.carAppearance);
    this.model.root.position.copy(pos);
    this.model.root.quaternion.copy(quat);
    this.scene.add(this.model.root);
  }

  /** Currently loaded route. */
  getRoute(): Route {
    return this.route;
  }

  /** Swap to another built-in or user-drawn route without reloading the page. */
  loadRoute(route: Route) {
    if (this.disposed) return;
    this.route = route;

    // Dispose previous world meshes.
    this.worldGroup.traverse((obj) => {
      const m = obj as THREE.Mesh;
      if (m.geometry) m.geometry.dispose();
      if (m.material) {
        const mats = Array.isArray(m.material) ? m.material : [m.material];
        mats.forEach((mat) => mat.dispose());
      }
    });
    this.worldGroup.clear();

    // Free old physics world.
    this.physics.world.free();

    // Rebuild track, terrain, layout, physics, and world meshes.
    this.track = new Track(route);
    this.terrain = new Terrain(this.track);
    const layout = buildLayout(this.track, this.terrain);
    this.physics = createPhysics(this.track, this.terrain, layout);
    this.scenery = createScenery(this.track, this.terrain, layout);
    this.checkpoints = createCheckpoints(this.track, CHECKPOINTS);
    this.worldGroup.add(
      createTerrainMesh(this.terrain),
      createRoadMesh(this.track, layout.corners),
      this.scenery.group,
      this.checkpoints.group,
    );

    this.effects.clear();
    this.aiPack.build(this.env, this.track);
    this.car = new Vehicle(this.physics.world, PRESETS[this.settings.preset], this.physics.surfaceAt);
    this.best = store.get<BestLap>(this.bestKey());
    this.last = null;
    this.lapCount = 0;
    this.lapStart = null;
    this.nextCheckpoint = 0;
    this.splits = [];
    this.placeCar(this.track.length - GRID_OFFSET);

    const theme = SKY_THEMES[route.theme ?? 'sunset'];
    applySkyTheme(this.sky, theme);
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.set(theme.haze);
      this.scene.fog.density = theme.fogDensity;
    }
    this.sun.color.set(theme.sunColor);
    this.sun.intensity = theme.sunIntensity;
    this.hemi.color.set(theme.hemiSky);
    this.hemi.groundColor.set(theme.hemiGround);
    this.hemi.intensity = theme.hemiIntensity;

    this.renderer.compile(this.scene, this.camera);
    this.listener.onToast(route.name, `${theme.label} · ${(this.track.length / 1000).toFixed(1)} km`, 'good');
  }

  /** Track outline for the mini-map. */
  mapOutline() {
    return {
      points: this.track.samples.filter((_, i) => i % 6 === 0).map((q) => [q.x, q.z] as [number, number]),
      start: [this.track.samples[0].x, this.track.samples[0].z] as [number, number],
      name: this.track.name,
      length: this.track.length,
    };
  }

  private setPhase(phase: Phase) {
    this.phase = phase;
    this.listener.onPhase(phase);
  }

  private bestKey() {
    return `dd.best.${DEMO_ROUTE.id}.${this.settings.preset}`;
  }

  private saveSettings() {
    store.set('dd.settings', this.settings);
    this.listener.onSettings({ ...this.settings });
  }

  private visibility = () => {
    if (document.hidden && this.phase === 'driving') this.pause();
  };

  private resize() {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.renderer.setSize(w, h);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private readPose(position: THREE.Vector3, quaternion: THREE.Quaternion) {
    const p = this.car.body.translation();
    const r = this.car.body.rotation();
    position.set(p.x, p.y, p.z);
    quaternion.set(r.x, r.y, r.z, r.w);
  }

  private placeCar(s: number) {
    const pose = spawnPose(this.track, s);
    this.car.reset(pose.position, pose.rotation);
    this.readPose(this.curPos, this.curQuat);
    this.prevPos.copy(this.curPos);
    this.prevQuat.copy(this.curQuat);
    this.velocity.set(0, 0, 0);
    this.s = this.track.wrapS(s);
    this.flippedFor = this.wrongFor = this.stuckFor = 0;
    this.rig.snap({ position: this.curPos, quaternion: this.curQuat, velocity: this.velocity });
  }

  // ----- commands from the interface -----

  startDrive() {
    this.audio.start();
    this.input?.clear();
    this.restart();
  }

  restart() {
    this.placeCar(this.track.length - GRID_OFFSET);
    this.aiPack.reset(this.track);
    this.effects.clear();
    this.lapStart = null;
    this.lapCount = 0;
    this.nextCheckpoint = 0;
    this.splits = [];
    this.last = null;
    this.topSpeedKmh = 0;
    this.bestDriftDeg = 0;
    this.checkpoints.highlight(0);
    this.accumulator = 0;
    this.audio.start();
    this.setPhase('driving');
    this.listener.onToast(this.track.name, 'Cross the line to start the clock', 'info');
  }

  pause() {
    if (this.phase !== 'driving') return;
    this.audio.suspend();
    this.input?.clear();
    this.setPhase('paused');
  }

  resume() {
    if (this.phase !== 'paused') return;
    this.audio.start();
    this.input?.clear();
    this.setPhase('driving');
  }

  quitToMenu() {
    this.audio.suspend();
    this.placeCar(this.track.length - GRID_OFFSET);
    this.effects.clear();
    this.setPhase('menu');
  }

  setPreset(preset: PresetId) {
    if (preset === this.settings.preset) return;
    this.settings.preset = preset;
    this.car.setPreset(PRESETS[preset]);
    this.best = store.get<BestLap>(this.bestKey());
    // A lap driven on two setups doesn't count.
    this.lapStart = null;
    this.nextCheckpoint = 0;
    this.checkpoints.highlight(0);
    this.saveSettings();
  }

  setCamera(camera: CameraMode) {
    this.settings.camera = camera;
    this.saveSettings();
  }

  toggleMute() {
    this.settings.muted = !this.settings.muted;
    this.audio.setMuted(this.settings.muted);
    this.saveSettings();
  }

  resetCar() {
    if (this.phase !== 'driving') return;
    this.placeCar(this.s);
  }

  get touch() {
    return this.input?.touch;
  }

  private action = (a: Action) => {
    if (a === 'mute') this.toggleMute();
    if (a === 'pause') {
      if (this.phase === 'driving') this.pause();
      else if (this.phase === 'paused') this.resume();
    }
    if (this.phase !== 'driving') return;
    if (a === 'reset') this.resetCar();
    if (a === 'camera') {
      const next = CAMERA_MODES[(CAMERA_MODES.indexOf(this.settings.camera) + 1) % CAMERA_MODES.length];
      this.setCamera(next);
    }
  };

  // ----- simulation -----

  private simulate(dt: number) {
    this.accumulator += dt;
    let steps = 0;
    while (this.accumulator >= FIXED_DT && steps < 12) {
      this.prevPos.copy(this.curPos);
      this.prevQuat.copy(this.curQuat);
      if (this.phase === 'menu') autopilot(this.car, this.track, 0.82);
      else this.input!.read(this.car.input);
      this.car.step(FIXED_DT);
      this.physics.world.step();
      this.car.afterStep(FIXED_DT);
      this.readPose(this.curPos, this.curQuat);
      this.simTime += FIXED_DT;
      this.rules(FIXED_DT);
      this.accumulator -= FIXED_DT;
      steps++;
    }
    if (steps === 12) this.accumulator = 0;
  }

  /** Lap timing, checkpoints and recovery. */
  private rules(dt: number) {
    const car = this.car;
    const track = this.track;
    const p = this.curPos;
    const driving = this.phase === 'driving';
    this.aiPack.update(track, dt, driving);
    if (driving) {
      const carHit = this.aiPack.collideWithPlayer(car.body, dt);
      if (carHit > 1.2) {
        this.rig.addShake(carHit / 10);
        this.audio.impact(carHit);
      }
    }
    const lv = car.body.linvel();
    this.velocity.set(lv.x, lv.y, lv.z);

    if (car.impact > 1.6 && driving) {
      this.rig.addShake(car.impact / 11);
      this.audio.impact(car.impact);
    }

    const hit = track.nearest(p.x, p.z);
    const previous = this.s;
    this.s = hit.s;
    let delta = hit.s - previous;
    if (delta < -track.length / 2) delta += track.length;
    if (delta > track.length / 2) delta -= track.length;
    const onRoad = hit.dist < track.halfWidth + 6;
    if (driving && onRoad && delta > 0 && delta < 25) {
      const passed = (mark: number) => {
        const d = track.wrapS(mark - previous);
        return d > 0 && d <= delta;
      };
      if (passed(0)) this.crossLine();
      else if (
        this.lapStart !== null &&
        this.nextCheckpoint < CHECKPOINTS - 1 &&
        passed(this.checkpoints.positions[this.nextCheckpoint])
      ) {
        this.passCheckpoint();
      }
    }

    const up = 1 - 2 * (this.curQuat.x ** 2 + this.curQuat.z ** 2);
    this.flippedFor = up < 0.3 ? this.flippedFor + dt : 0;
    const outside =
      p.x < this.terrain.x0 + 15 || p.x > this.terrain.maxX - 15 || p.z < this.terrain.z0 + 15 || p.z > this.terrain.maxZ - 15;
    if (this.flippedFor > 2 || outside || p.y < this.terrain.heightAt(p.x, p.z) - 6) {
      this.placeCar(this.s);
      if (driving) this.listener.onToast('Recovered', 'Back on the road', 'info');
      return;
    }

    if (!driving) return;
    const q = track.samples[hit.index];
    const against = q.tx * lv.x + q.tz * lv.z < -6 && car.gear > 0;
    this.wrongFor = against ? this.wrongFor + dt : 0;

    const pushing = car.input.throttle > 0.5 && Math.abs(car.speed) < 0.6;
    this.stuckFor = pushing ? this.stuckFor + dt : 0;
    if (this.stuckFor > 2.5) {
      this.stuckFor = -6;
      this.listener.onToast('Stuck?', 'Press R to reset onto the road', 'info');
    }

    const kmh = Math.abs(car.speed) * 3.6;
    if (kmh > this.topSpeedKmh) this.topSpeedKmh = kmh;
    const deg = Math.abs(car.slipAngle) * (180 / Math.PI);
    if (deg > this.bestDriftDeg && kmh > 25) this.bestDriftDeg = deg;
  }

  private crossLine() {
    if (this.lapStart !== null) {
      if (this.nextCheckpoint >= CHECKPOINTS - 1) {
        const time = this.simTime - this.lapStart;
        this.last = time;
        this.lapCount++;
        const previous = this.best?.time ?? null;
        const isNewBest = previous === null || time < previous;
        const finishedSplits = [...this.splits];
        if (isNewBest) {
          this.best = { time, splits: finishedSplits };
          store.set(this.bestKey(), this.best);
        }
        this.audio.suspend();
        this.input?.clear();
        const standing = this.aiPack.getStanding(this.lapCount - 1, this.track.length - 1, this.track.length);
        this.listener.onFinish?.({
          trackName: this.track.name,
          time,
          bestTime: isNewBest ? time : previous,
          isNewBest,
          topSpeedKmh: Math.round(this.topSpeedKmh),
          bestDriftDeg: Math.round(this.bestDriftDeg),
          splits: finishedSplits,
          preset: this.settings.preset,
          lap: this.lapCount,
          place: standing.place,
          totalRacers: standing.total,
        });
        this.setPhase('finished');
        return;
      } else {
        this.listener.onToast('Lap not counted', 'A checkpoint was missed', 'bad');
      }
    }
    this.lapStart = this.simTime;
    this.nextCheckpoint = 0;
    this.splits = [];
    this.checkpoints.highlight(0);
  }

  private passCheckpoint() {
    const split = this.simTime - this.lapStart!;
    const reference = this.best?.splits[this.nextCheckpoint];
    this.splits.push(split);
    this.nextCheckpoint++;
    this.checkpoints.highlight(this.nextCheckpoint);
    const diff = reference === undefined ? null : split - reference;
    this.listener.onToast(
      `Checkpoint ${this.nextCheckpoint}/${CHECKPOINTS}`,
      diff === null ? formatTime(split) : `${diff > 0 ? '+' : ''}${diff.toFixed(2)} s`,
      diff === null ? 'info' : diff <= 0 ? 'good' : 'bad',
    );
  }

  // ----- rendering -----

  private tick = (now: number) => {
    this.raf = requestAnimationFrame(this.tick);
    const elapsed = Math.max(0, (now - this.lastFrame) / 1000);
    const dt = Math.min(elapsed, 0.1);
    this.lastFrame = now;
    if (this.phase === 'menu' || this.phase === 'driving') this.simulate(dt);
    // While paused nothing reads the gamepad, so poll it here for its Start button.
    else if (this.phase === 'paused') this.input?.read({ throttle: 0, brake: 0, steer: 0, handbrake: false });
    this.render(this.phase === 'paused' ? 0 : dt);
    this.adapt(elapsed);
  };

  /** Lowers the render resolution if the machine can't keep up. */
  private adapt(elapsed: number) {
    if (elapsed > 1.5) return; // A hidden tab, not a slow machine.
    this.frames++;
    this.frameClock += elapsed;
    if (this.frameClock < 2.5) return;
    this.fps = this.frames / this.frameClock;
    this.frames = 0;
    this.frameClock = 0;
    if (this.fps < 42 && this.pixelRatio > 0.7) {
      this.pixelRatio = Math.max(0.7, this.pixelRatio - 0.25);
      this.renderer.setPixelRatio(this.pixelRatio);
      this.resize();
    }
  }

  /** On wide screens, slides the title-screen picture right so the menu doesn't cover the car. */
  private frameForMenu() {
    const wanted = this.phase === 'menu' && this.camera.aspect > 1.3;
    const { clientWidth: w, clientHeight: h } = this.container;
    if (wanted) this.camera.setViewOffset(w, h, -w * 0.17, 0, w, h);
    else if (this.camera.view?.enabled) this.camera.clearViewOffset();
  }

  private render(dt: number) {
    const alpha = clamp(this.accumulator / FIXED_DT, 0, 1);
    const root = this.model.root;
    root.position.lerpVectors(this.prevPos, this.curPos, alpha);
    root.quaternion.slerpQuaternions(this.prevQuat, this.curQuat, alpha);
    const car = this.car;
    this.model.update(car.wheels, car.braking, car.gear < 0, car.input.handbrake, dt);

    const target = { position: root.position, quaternion: root.quaternion, velocity: this.velocity };
    if (this.phase === 'menu' || this.phase === 'finished') this.rig.cinematic(dt, this.camera, target, this.terrain);
    else if (dt > 0) {
      this.rig.mode = this.settings.camera;
      this.rig.update(dt, this.camera, target, this.terrain);
    }
    this.frameForMenu();

    const slide = Math.max(car.wheels[2].slip, car.wheels[3].slip);
    const speed = Math.abs(car.speed);
    const wheelspin = car.input.throttle > 0.8 && speed < 7 && car.gear === 1 && car.grounded > 2 && speed > 0.3;
    if (dt > 0) {
      this.effects.update(dt, car.wheels, this.velocity, car.drift, car.input.handbrake, wheelspin);
      this.scenery.update(dt);
      (this.sky.material as THREE.ShaderMaterial).uniforms.time.value += dt;
    }
    const soft = car.wheels.filter((w) => w.contact && w.surface !== 'asphalt').length / 4;
    if (this.phase === 'driving') {
      this.audio.update({
        rpm: car.rpm,
        throttle: car.gear < 0 ? car.input.brake : car.input.throttle,
        speed,
        slip: car.grounded ? Math.max((slide - 2.5) / 6, wheelspin ? 0.6 : 0) : 0,
        rough: soft * Math.min(1, speed / 15),
        shifting: car.shiftedThisStep,
      });
    }

    // Shadows follow the car, snapped to whole texels to stop them shimmering.
    const texel = 110 / 2048;
    const cx = Math.round(root.position.x / texel) * texel;
    const cz = Math.round(root.position.z / texel) * texel;
    this.sun.target.position.set(cx, root.position.y, cz);
    this.sun.position.copy(SUN_DIR).multiplyScalar(160).add(this.sun.target.position);

    this.sky.position.copy(this.camera.position);
    this.effects.setViewport(this.renderer.domElement.height, this.camera.fov);
    this.renderer.render(this.scene, this.camera);

    const forward = new THREE.Vector3(0, 0, 1).applyQuaternion(root.quaternion);
    const surface = car.wheels.find((w) => w.contact)?.surface ?? 'asphalt';
    this.listener.onTelemetry({
      speed: speed * 3.6,
      rpm: car.rpm,
      gear: car.gear,
      lapTime: this.lapStart === null ? null : this.simTime - this.lapStart,
      best: this.best?.time ?? null,
      last: this.last,
      lap: this.lapCount + 1,
      checkpoint: this.nextCheckpoint,
      checkpoints: CHECKPOINTS,
      driftAngle: speed > 5 && car.grounded > 1 ? (Math.abs(car.slipAngle) * 180) / Math.PI : 0,
      surface,
      wrongWay: this.wrongFor > 1.2,
      x: root.position.x,
      z: root.position.z,
      heading: Math.atan2(forward.x, forward.z),
      fps: this.fps,
    });
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    this.observer?.disconnect();
    document.removeEventListener('visibilitychange', this.visibility);
    this.input?.dispose();
    this.audio.dispose();
    this.renderer?.dispose();
    this.renderer?.domElement.remove();
    this.physics?.world.free();
  }
}
