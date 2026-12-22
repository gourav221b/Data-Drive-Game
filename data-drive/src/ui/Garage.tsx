import { useEffect, useRef } from 'react';
import * as THREE from 'three';
import {
  CAR_PRESETS,
  createCar,
  type CarAppearance,
  type CarBodyStyle,
  type CarWingStyle,
} from '../game/render/carModel';

interface GarageProps {
  value: CarAppearance;
  onChange: (next: CarAppearance) => void;
  onClose: () => void;
}

const PAINT_SWATCHES = [
  { name: 'Ember', hex: '#f04a12' },
  { name: 'Pearl', hex: '#e9e7ee' },
  { name: 'Midnight', hex: '#1d4ed8' },
  { name: 'Acid', hex: '#84cc16' },
  { name: 'Mint', hex: '#2dd4bf' },
  { name: 'Crimson', hex: '#be123c' },
  { name: 'Obsidian', hex: '#18181b' },
  { name: 'Gold', hex: '#eab308' },
];

const STRIPE_SWATCHES = [
  { name: 'None', hex: 'none' },
  { name: 'White', hex: '#f6f0e8' },
  { name: 'Black', hex: '#141418' },
  { name: 'Ember', hex: '#ff5a1f' },
  { name: 'Gold', hex: '#f59e0b' },
  { name: 'Cyan', hex: '#38bdf8' },
];

const RIM_SWATCHES = [
  { name: 'Chrome', hex: '#d7d4dd' },
  { name: 'Gunmetal', hex: '#52525b' },
  { name: 'Gold', hex: '#eab308' },
  { name: 'Bronze', hex: '#b45309' },
  { name: 'Black', hex: '#1c1917' },
];

const BODY_STYLES: { id: CarBodyStyle; label: string }[] = [
  { id: 'coupe', label: 'Coupe' },
  { id: 'gt', label: 'GT' },
  { id: 'muscle', label: 'Muscle' },
  { id: 'hatch', label: 'Hatch' },
  { id: 'vespa', label: 'Vespa' },
];

const WING_STYLES: { id: CarWingStyle; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'lip', label: 'Lip' },
  { id: 'gt', label: 'GT Wing' },
];

function VehiclePreview({ appearance }: { appearance: CarAppearance }) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const angleRef = useRef(0.6);
  const dragRef = useRef<{ active: boolean; lastX: number }>({ active: false, lastX: 0 });
  const holderRef = useRef<THREE.Group | null>(null);
  const envRef = useRef<THREE.Texture | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(canvas.clientWidth || 380, canvas.clientHeight || 190, false);
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(36, (canvas.clientWidth || 380) / (canvas.clientHeight || 190), 0.1, 40);
    camera.position.set(0, 1.45, 5.2);
    camera.lookAt(0, 0.15, 0);

    // Simple studio environment map
    const envScene = new THREE.Scene();
    envScene.background = new THREE.Color('#2a2d3d');
    const pmrem = new THREE.PMREMGenerator(renderer);
    const env = pmrem.fromScene(envScene, 0.04).texture;
    pmrem.dispose();
    envRef.current = env;

    scene.add(new THREE.HemisphereLight('#dce6ff', '#3a2b25', 1.6));
    const key = new THREE.DirectionalLight('#ffd7b5', 2.6);
    key.position.set(4, 6, 5);
    scene.add(key);
    const rim = new THREE.DirectionalLight('#7dd3fc', 1.1);
    rim.position.set(-4, 3, -5);
    scene.add(rim);

    // Pedestal disc
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(2.35, 2.5, 0.12, 48),
      new THREE.MeshStandardMaterial({ color: '#171923', roughness: 0.45, metalness: 0.5 }),
    );
    disc.position.y = -0.62;
    scene.add(disc);

    const holder = new THREE.Group();
    scene.add(holder);
    holderRef.current = holder;

    let raf = 0;
    const tick = () => {
      if (!dragRef.current.active) angleRef.current += 0.008;
      holder.rotation.y = angleRef.current;
      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(raf);
      holder.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((mat) => mat.dispose());
      });
      env.dispose();
      renderer.dispose();
      holderRef.current = null;
      envRef.current = null;
    };
  }, []);

  useEffect(() => {
    const holder = holderRef.current;
    const env = envRef.current;
    if (!holder || !env) return;
    while (holder.children.length > 0) {
      const child = holder.children[0];
      child.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        if (m.material) (Array.isArray(m.material) ? m.material : [m.material]).forEach((mat) => mat.dispose());
      });
      holder.remove(child);
    }
    const model = createCar(env, appearance);
    if (appearance.body === 'vespa') {
      model.root.scale.setScalar(1.35);
      model.root.position.y = -0.02;
    } else {
      model.root.scale.setScalar(0.95);
      model.root.position.y = -0.06;
    }
    holder.add(model.root);
  }, [appearance]);

  return (
    <div className="relative overflow-hidden rounded-xl border border-white/15 bg-gradient-to-b from-[#1a1f2e] to-[#0e1018]">
      <canvas
        ref={canvasRef}
        onPointerDown={(e) => {
          e.currentTarget.setPointerCapture(e.pointerId);
          dragRef.current = { active: true, lastX: e.clientX };
        }}
        onPointerMove={(e) => {
          if (!dragRef.current.active) return;
          angleRef.current += (e.clientX - dragRef.current.lastX) * 0.015;
          dragRef.current.lastX = e.clientX;
        }}
        onPointerUp={() => {
          dragRef.current.active = false;
        }}
        onPointerCancel={() => {
          dragRef.current.active = false;
        }}
        className="block h-[180px] w-full cursor-grab touch-none active:cursor-grabbing"
      />
      <span className="pointer-events-none absolute right-2.5 bottom-2 text-[10px] tracking-wider text-white/40 uppercase">
        Drag to spin
      </span>
    </div>
  );
}

export function Garage({ value, onChange, onClose }: GarageProps) {
  const update = (patch: Partial<CarAppearance>) => onChange({ ...value, ...patch });

  return (
    <div className="bg-ink/60 fixed inset-0 z-50 flex items-center justify-center p-4 sm:justify-start sm:pl-12">
      <div
        className="panel flex max-h-[92vh] w-full max-w-md flex-col gap-3.5 overflow-y-auto rounded-2xl p-5 backdrop-blur-md"
        role="dialog"
        aria-label="Garage"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="display text-3xl leading-none">
              THE <span className="text-ember">GARAGE</span>
            </h2>
            <p className="mt-1 text-xs text-white/55">Pick a vehicle or customize it live.</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded border border-white/15 px-3 py-1 text-xs text-white/70 hover:bg-white/10"
          >
            ✕ Done
          </button>
        </div>

        <VehiclePreview appearance={value} />

        <div>
          <p className="mb-1.5 text-[10px] tracking-[0.25em] text-white/50 uppercase">Vehicles</p>
          <div className="grid grid-cols-2 gap-1.5">
            {CAR_PRESETS.map((preset) => {
              const active =
                value.body === preset.appearance.body &&
                value.paint === preset.appearance.paint &&
                value.wing === preset.appearance.wing;
              return (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => onChange({ ...preset.appearance })}
                  className={`flex cursor-pointer items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left transition ${
                    active ? 'border-ember bg-ember/20' : 'border-white/15 bg-white/5 hover:bg-white/10'
                  }`}
                >
                  <span
                    className="h-3.5 w-3.5 shrink-0 rounded-full border border-white/30"
                    style={{ background: preset.appearance.paint }}
                  />
                  <span className="min-w-0">
                    <span className="block truncate text-xs font-semibold text-white">{preset.name}</span>
                    <span className="block text-[10px] text-white/50">{preset.tag}</span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <p className="mb-1.5 text-[10px] tracking-[0.25em] text-white/50 uppercase">Body Style</p>
          <div className="grid grid-cols-5 gap-1">
            {BODY_STYLES.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => update({ body: b.id })}
                className={`cursor-pointer rounded border py-1.5 text-[11px] font-medium ${
                  value.body === b.id ? 'border-ember bg-ember/20 text-white' : 'border-white/15 text-white/70 hover:bg-white/10'
                }`}
              >
                {b.label}
              </button>
            ))}
          </div>
        </div>

        <div>
          <p className="mb-1.5 text-[10px] tracking-[0.25em] text-white/50 uppercase">Paint</p>
          <div className="flex flex-wrap items-center gap-2">
            {PAINT_SWATCHES.map((s) => (
              <button
                key={s.hex}
                type="button"
                title={s.name}
                onClick={() => update({ paint: s.hex })}
                className={`h-6 w-6 cursor-pointer rounded-full border-2 transition ${
                  value.paint.toLowerCase() === s.hex.toLowerCase() ? 'scale-110 border-white' : 'border-white/20 hover:scale-105'
                }`}
                style={{ background: s.hex }}
              />
            ))}
            <label
              title="Custom color"
              className="flex h-6 w-6 cursor-pointer items-center justify-center overflow-hidden rounded-full border border-white/30 bg-white/10 text-[11px] font-bold text-white"
            >
              +
              <input
                type="color"
                value={value.paint}
                onChange={(e) => update({ paint: e.target.value })}
                className="sr-only"
              />
            </label>
          </div>
        </div>

        <div>
          <p className="mb-1.5 text-[10px] tracking-[0.25em] text-white/50 uppercase">Racing Stripes</p>
          <div className="flex flex-wrap gap-1.5">
            {STRIPE_SWATCHES.map((s) => (
              <button
                key={s.name}
                type="button"
                onClick={() => update({ stripe: s.hex })}
                className={`flex cursor-pointer items-center gap-1.5 rounded border px-2 py-1 text-[11px] ${
                  value.stripe === s.hex ? 'border-ember bg-ember/20 text-white' : 'border-white/15 text-white/70 hover:bg-white/10'
                }`}
              >
                {s.hex !== 'none' && (
                  <span className="h-2.5 w-2.5 rounded-full border border-white/30" style={{ background: s.hex }} />
                )}
                {s.name}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <div>
            <p className="mb-1.5 text-[10px] tracking-[0.25em] text-white/50 uppercase">
              {value.body === 'vespa' ? 'Luggage Rack' : 'Rear Wing'}
            </p>
            <div className="flex gap-1">
              {WING_STYLES.map((w) => (
                <button
                  key={w.id}
                  type="button"
                  onClick={() => update({ wing: w.id })}
                  className={`flex-1 cursor-pointer rounded border py-1.5 text-[10px] font-medium ${
                    value.wing === w.id ? 'border-ember bg-ember/20 text-white' : 'border-white/15 text-white/70 hover:bg-white/10'
                  }`}
                >
                  {w.label}
                </button>
              ))}
            </div>
          </div>

          <div>
            <p className="mb-1.5 text-[10px] tracking-[0.25em] text-white/50 uppercase">Rims</p>
            <div className="flex items-center gap-1.5">
              {RIM_SWATCHES.map((r) => (
                <button
                  key={r.hex}
                  type="button"
                  title={r.name}
                  onClick={() => update({ rim: r.hex })}
                  className={`h-6 w-6 cursor-pointer rounded-full border-2 ${
                    value.rim.toLowerCase() === r.hex.toLowerCase() ? 'scale-110 border-white' : 'border-white/20'
                  }`}
                  style={{ background: r.hex }}
                />
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
