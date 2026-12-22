/**
 * The in-race overlay. Values change every frame, so they are written straight
 * to the DOM through refs instead of re-rendering React.
 */
import { forwardRef, useEffect, useImperativeHandle, useRef } from 'react';
import { formatTime, type Game, type Settings, type Telemetry } from '../game/Game';
import { PRESETS } from '../game/physics/presets';
import { REDLINE_RPM } from '../game/physics/vehicle';

export interface HudHandle {
  update(t: Telemetry): void;
}

const MAX_RPM = 8500;
const SWEEP = 270;
const MAP_W = 184;
const MAP_H = 150;

function Tachometer({ speed, gear, arc }: Record<'speed' | 'gear' | 'arc', React.RefObject<any>>) {
  const redStart = (7200 / MAX_RPM) * SWEEP;
  return (
    <svg viewBox="0 0 220 220" className="h-40 w-40 sm:h-56 sm:w-56" aria-label="Speed, engine RPM and gear">
      <circle cx="110" cy="110" r="103" fill="rgb(16 13 24 / 0.68)" stroke="rgb(255 255 255 / 0.12)" />
      <g transform="rotate(135 110 110)" fill="none" strokeWidth="11">
        <circle cx="110" cy="110" r="90" pathLength="360" stroke="rgb(255 255 255 / 0.1)" strokeDasharray={`${SWEEP} 360`} />
        <circle
          cx="110"
          cy="110"
          r="90"
          pathLength="360"
          stroke="rgb(255 59 48 / 0.45)"
          strokeDasharray={`0 ${redStart} ${SWEEP - redStart} 360`}
        />
        <circle ref={arc} cx="110" cy="110" r="90" pathLength="360" stroke="#ff6a2b" strokeDasharray="0 360" />
      </g>
      {Array.from({ length: 9 }, (_, i) => {
        const a = ((135 + ((i * 1000) / MAX_RPM) * SWEEP) * Math.PI) / 180;
        return (
          <text
            key={i}
            x={110 + Math.cos(a) * 76}
            y={110 + Math.sin(a) * 76}
            fill={i >= 7 ? '#ff6b60' : 'rgb(255 255 255 / 0.55)'}
            fontSize="12"
            textAnchor="middle"
            dominantBaseline="middle"
            className="display"
          >
            {i}
          </text>
        );
      })}
      <text ref={speed} x="106" y="108" fill="#fff" fontSize="50" textAnchor="middle" className="display">
        0
      </text>
      <text x="110" y="128" fill="rgb(255 255 255 / 0.55)" fontSize="11" textAnchor="middle" letterSpacing="3">
        KM/H
      </text>
      <rect x="90" y="142" width="40" height="40" rx="8" fill="rgb(255 255 255 / 0.08)" />
      <text ref={gear} x="108" y="174" fill="#3ef0ff" fontSize="32" textAnchor="middle" className="display">
        1
      </text>
      <text x="110" y="200" fill="rgb(255 255 255 / 0.4)" fontSize="9" textAnchor="middle" letterSpacing="2">
        RPM ×1000
      </text>
    </svg>
  );
}

export const Hud = forwardRef<HudHandle, { game: Game; settings: Settings; touch: boolean }>(function Hud(
  { game, settings, touch },
  ref,
) {
  const speed = useRef<SVGTextElement>(null);
  const gear = useRef<SVGTextElement>(null);
  const arc = useRef<SVGCircleElement>(null);
  const time = useRef<HTMLDivElement>(null);
  const best = useRef<HTMLSpanElement>(null);
  const last = useRef<HTMLSpanElement>(null);
  const lap = useRef<HTMLSpanElement>(null);
  const dots = useRef<HTMLDivElement>(null);
  const drift = useRef<HTMLDivElement>(null);
  const wrong = useRef<HTMLDivElement>(null);
  const surface = useRef<HTMLDivElement>(null);
  const map = useRef<HTMLCanvasElement>(null);
  const mapLayer = useRef<{ canvas: HTMLCanvasElement; project: (x: number, z: number) => [number, number] } | null>(null);
  const outline = useRef(game.mapOutline());

  useEffect(() => {
    const { points, start } = outline.current;
    const xs = points.map((p) => p[0]);
    const zs = points.map((p) => p[1]);
    const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
    const scale = Math.min((MAP_W - 20) / (x1 - x0), (MAP_H - 20) / (z1 - z0));
    const project = (x: number, z: number): [number, number] => [
      (x - (x0 + x1) / 2) * scale + MAP_W / 2,
      (z - (z0 + z1) / 2) * scale + MAP_H / 2,
    ];
    const canvas = document.createElement('canvas');
    canvas.width = MAP_W * 2;
    canvas.height = MAP_H * 2;
    const g = canvas.getContext('2d')!;
    g.scale(2, 2);
    g.beginPath();
    points.forEach(([x, z], i) => (i ? g.lineTo(...project(x, z)) : g.moveTo(...project(x, z))));
    g.closePath();
    g.lineJoin = 'round';
    g.strokeStyle = 'rgba(0,0,0,0.55)';
    g.lineWidth = 7;
    g.stroke();
    g.strokeStyle = '#f3e9e4';
    g.lineWidth = 3;
    g.stroke();
    const [sx, sy] = project(...start);
    g.fillStyle = '#ff6a2b';
    g.fillRect(sx - 2, sy - 6, 4, 12);
    mapLayer.current = { canvas, project };
  }, []);

  useImperativeHandle(ref, () => ({
    update(t) {
      if (speed.current) speed.current.textContent = String(Math.round(t.speed));
      if (gear.current) gear.current.textContent = t.gear < 0 ? 'R' : String(t.gear);
      if (arc.current) {
        arc.current.setAttribute('stroke-dasharray', `${(Math.min(t.rpm, MAX_RPM) / MAX_RPM) * SWEEP} 360`);
        arc.current.setAttribute('stroke', t.rpm > REDLINE_RPM - 500 ? '#ff3b30' : '#ff6a2b');
      }
      if (time.current) time.current.textContent = t.lapTime === null ? '-:--.--' : formatTime(t.lapTime);
      if (best.current) best.current.textContent = t.best === null ? '—' : formatTime(t.best);
      if (last.current) last.current.textContent = t.last === null ? '—' : formatTime(t.last);
      if (lap.current) lap.current.textContent = String(t.lap);
      if (dots.current) {
        Array.from(dots.current.children).forEach((el, i) => {
          (el as HTMLElement).style.background = i < t.checkpoint ? '#3ef0ff' : 'rgb(255 255 255 / 0.18)';
        });
      }
      if (drift.current) {
        const show = t.driftAngle > 17 && t.speed > 25;
        drift.current.style.opacity = show ? '1' : '0';
        if (show) drift.current.textContent = `DRIFT ${Math.round(t.driftAngle)}°`;
      }
      if (wrong.current) wrong.current.style.display = t.wrongWay ? 'block' : 'none';
      if (surface.current) {
        surface.current.style.opacity = t.surface === 'asphalt' ? '0' : '1';
        surface.current.textContent = t.surface === 'grass' ? 'OFF ROAD' : 'GRAVEL';
      }
      const layer = mapLayer.current;
      const g = map.current?.getContext('2d');
      if (layer && g) {
        g.setTransform(1, 0, 0, 1, 0, 0);
        g.clearRect(0, 0, MAP_W * 2, MAP_H * 2);
        g.drawImage(layer.canvas, 0, 0);
        const [px, py] = layer.project(t.x, t.z);
        g.setTransform(2, 0, 0, 2, px * 2, py * 2);
        g.rotate(-t.heading);
        g.beginPath();
        g.moveTo(0, 7);
        g.lineTo(-4.5, -5);
        g.lineTo(4.5, -5);
        g.closePath();
        g.fillStyle = '#3ef0ff';
        g.strokeStyle = '#100d18';
        g.lineWidth = 1.5;
        g.stroke();
        g.fill();
      }
    },
  }));

  return (
    <div className="pointer-events-none absolute inset-0">
      <div className="panel absolute top-3 left-3 rounded-xl px-4 py-3 sm:top-5 sm:left-5">
        <div className="text-[10px] tracking-[0.25em] text-white/55">
          TIME TRIAL · LAP <span ref={lap}>1</span>
        </div>
        <div ref={time} className="display text-3xl tabular-nums sm:text-4xl">
          -:--.--
        </div>
        <div className="flex gap-4 text-xs text-white/60">
          <span>
            BEST{' '}
            <span ref={best} className="text-peach tabular-nums">
              —
            </span>
          </span>
          <span>
            LAST{' '}
            <span ref={last} className="text-white tabular-nums">
              —
            </span>
          </span>
        </div>
        <div ref={dots} className="mt-2 flex gap-1" aria-label="Checkpoint progress">
          {Array.from({ length: 8 }, (_, i) => (
            <i key={i} className="h-1.5 w-5 skew-x-[-20deg] bg-white/20" />
          ))}
        </div>
      </div>

      <div className="panel absolute top-3 right-3 rounded-xl p-2 sm:top-5 sm:right-5">
        <canvas ref={map} width={MAP_W * 2} height={MAP_H * 2} className="h-[92px] w-[113px] sm:h-[150px] sm:w-[184px]" />
        <div className="hidden justify-between px-1 text-[10px] tracking-widest text-white/55 sm:flex">
          <span className="uppercase">{outline.current.name}</span>
          <span>{(outline.current.length / 1000).toFixed(1)} KM</span>
        </div>
      </div>

      <div
        ref={drift}
        className="display text-ice absolute top-[24%] left-1/2 -translate-x-1/2 text-3xl opacity-0 drop-shadow-[0_2px_6px_#000] transition-opacity"
      />
      <div
        ref={wrong}
        className="display bg-ink/80 absolute top-[36%] left-1/2 hidden -translate-x-1/2 rounded px-6 py-2 text-2xl text-[#ff5a4d]"
      >
        WRONG WAY
      </div>

      <div className={`absolute flex flex-col items-end ${touch ? 'right-1/2 bottom-1 translate-x-1/2 scale-75' : 'right-3 bottom-3 sm:right-5 sm:bottom-5'}`}>
        <div ref={surface} className="display text-peach mr-2 mb-1 text-sm tracking-widest opacity-0 transition-opacity" />
        <Tachometer speed={speed} gear={gear} arc={arc} />
      </div>

      {!touch && (
        <div className="panel absolute bottom-3 left-3 rounded-lg px-3 py-2 text-[11px] text-white/65 sm:bottom-5 sm:left-5">
          <span className="display mr-2 text-sm text-white uppercase">{PRESETS[settings.preset].label}</span>
          <span className="uppercase">{settings.camera} cam</span>
          <span className="hidden md:inline"> · Space drift · R reset · C camera · Esc pause{settings.muted ? ' · muted' : ''}</span>
        </div>
      )}
    </div>
  );
});
