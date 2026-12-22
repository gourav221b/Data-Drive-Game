import type { ReactNode } from 'react';
import { PRESETS, type PresetId } from '../game/physics/presets';

export function PresetPicker({ value, onPick }: { value: PresetId; onPick: (id: PresetId) => void }) {
  return (
    <div className="grid grid-cols-3 gap-2" role="radiogroup" aria-label="Handling">
      {Object.values(PRESETS).map((p) => {
        const active = p.id === value;
        return (
          <button
            key={p.id}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onPick(p.id)}
            className={`cursor-pointer rounded-lg border px-3 py-2 text-left transition ${
              active ? 'border-ember bg-ember/20' : 'border-white/15 bg-black/30 hover:border-white/40'
            }`}
          >
            <div className="display text-base uppercase">{p.label}</div>
            <div className="hidden text-[11px] leading-snug text-white/65 sm:block">{p.blurb}</div>
          </button>
        );
      })}
    </div>
  );
}

export function Button({
  children,
  onClick,
  primary,
}: {
  children: ReactNode;
  onClick: () => void;
  primary?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`display skew cursor-pointer px-7 py-3 text-lg uppercase transition hover:brightness-125 ${
        primary ? 'bg-ember text-ink' : 'bg-white/14 text-white'
      }`}
    >
      {children}
    </button>
  );
}

const CONTROLS: [string, string][] = [
  ['W  ↑', 'Accelerate'],
  ['S  ↓', 'Brake, hold to reverse'],
  ['A D  ← →', 'Steer'],
  ['Space', 'Handbrake / drift'],
  ['R', 'Reset to road'],
  ['C', 'Change camera'],
  ['Esc  P', 'Pause'],
  ['M', 'Sound on / off'],
];

export function Controls() {
  return (
    <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-xs">
      {CONTROLS.map(([key, label]) => (
        <div key={key} className="flex items-center gap-2">
          <dt className="min-w-18 rounded border border-white/20 bg-black/40 px-1.5 py-0.5 text-center font-mono text-[11px] whitespace-pre">
            {key}
          </dt>
          <dd className="text-white/70">{label}</dd>
        </div>
      ))}
    </dl>
  );
}
