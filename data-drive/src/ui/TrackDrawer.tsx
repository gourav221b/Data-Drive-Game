import { useEffect, useRef, useState } from 'react';
import { SKY_THEMES, type SkyThemeId } from '../game/render/sky';
import type { Route, RoutePoint } from '../game/track/route';

interface TrackDrawerProps {
  onClose: () => void;
  onSave: (route: Route) => void;
}

type Hills = 'flat' | 'rolling' | 'mountain';

interface Pt {
  x: number; // canvas normalized -1..1
  y: number;
}

const WORLD_RADIUS = 380; // metres from centre to canvas edge

function catmullRom(pts: Pt[], closed = true, segs = 12): Pt[] {
  if (pts.length < 3) return pts;
  const out: Pt[] = [];
  const n = pts.length;
  const get = (i: number) => pts[((i % n) + n) % n];
  const count = closed ? n : n - 1;
  for (let i = 0; i < count; i++) {
    const p0 = get(i - 1);
    const p1 = get(i);
    const p2 = get(i + 1);
    const p3 = get(i + 2);
    for (let s = 0; s < segs; s++) {
      const t = s / segs;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x:
          0.5 *
          (2 * p1.x +
            (-p0.x + p2.x) * t +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y:
          0.5 *
          (2 * p1.y +
            (-p0.y + p2.y) * t +
            (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
            (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  return out;
}

function estimateLength(pts: Pt[]): number {
  if (pts.length < 3) return 0;
  const smooth = catmullRom(pts, true, 10);
  let len = 0;
  for (let i = 0; i < smooth.length; i++) {
    const a = smooth[i];
    const b = smooth[(i + 1) % smooth.length];
    len += Math.hypot((b.x - a.x) * WORLD_RADIUS, (b.y - a.y) * WORLD_RADIUS);
  }
  return len;
}

function buildElevation(i: number, n: number, hills: Hills): number {
  const t = (i / n) * Math.PI * 2;
  if (hills === 'flat') return 0;
  if (hills === 'rolling') return Math.round((Math.sin(t) * 10 + Math.sin(t * 2 + 0.7) * 5 + 10) * 10) / 10;
  return Math.round((Math.sin(t - Math.PI / 2) * 28 + Math.sin(t * 2) * 8 + 28) * 10) / 10;
}

export function TrackDrawer({ onClose, onSave }: TrackDrawerProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const drawingRef = useRef(false);
  const lastPtRef = useRef<Pt | null>(null);

  const [points, setPoints] = useState<Pt[]>([]);
  const [name, setName] = useState('My Track');
  const [halfWidth, setHalfWidth] = useState(6);
  const [hills, setHills] = useState<Hills>('rolling');
  const [theme, setTheme] = useState<SkyThemeId>('sunset');
  const [error, setError] = useState<string | null>(null);

  const lengthM = estimateLength(points);
  const lengthKm = (lengthM / 1000).toFixed(2);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const w = canvas.width;
    const h = canvas.height;
    const cx = w / 2;
    const cy = h / 2;
    const scale = Math.min(w, h) * 0.46;

    ctx.clearRect(0, 0, w, h);

    // Subtle blueprint grid
    ctx.fillStyle = '#0d1017';
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = 'rgba(255,255,255,0.06)';
    ctx.lineWidth = 1;
    const step = 40;
    for (let x = cx % step; x < w; x += step) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, h);
      ctx.stroke();
    }
    for (let y = cy % step; y < h; y += step) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }

    // Hint text when empty
    if (points.length === 0) {
      ctx.fillStyle = 'rgba(255,255,255,0.35)';
      ctx.font = '600 15px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Click to drop corners, or drag to sketch a loop', cx, cy - 8);
      ctx.font = '12px sans-serif';
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillText('At least 4 points · Loop closes automatically', cx, cy + 16);
      return;
    }

    const toPx = (p: Pt) => [cx + p.x * scale, cy + p.y * scale] as const;

    // Smoothed road ribbon
    if (points.length >= 3) {
      const smooth = catmullRom(points, true, 12);
      ctx.beginPath();
      smooth.forEach((p, idx) => {
        const [x, y] = toPx(p);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
      ctx.strokeStyle = 'rgba(255,90,31,0.28)';
      ctx.lineWidth = Math.max(8, halfWidth * 2.2);
      ctx.lineJoin = 'round';
      ctx.stroke();

      ctx.strokeStyle = '#ff6a33';
      ctx.lineWidth = 3;
      ctx.stroke();
    } else {
      ctx.beginPath();
      points.forEach((p, idx) => {
        const [x, y] = toPx(p);
        if (idx === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.strokeStyle = '#ff6a33';
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    // Control points
    points.forEach((p, idx) => {
      const [x, y] = toPx(p);
      ctx.beginPath();
      ctx.arc(x, y, idx === 0 ? 6 : 4, 0, Math.PI * 2);
      ctx.fillStyle = idx === 0 ? '#7dffa0' : '#ffffff';
      ctx.fill();
      ctx.strokeStyle = '#0d1017';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    });
  }, [points, halfWidth]);

  const toNorm = (e: React.PointerEvent<HTMLCanvasElement>): Pt => {
    const rect = e.currentTarget.getBoundingClientRect();
    const scale = Math.min(rect.width, rect.height) * 0.46;
    return {
      x: Math.max(-1, Math.min(1, (e.clientX - rect.left - rect.width / 2) / scale)),
      y: Math.max(-1, Math.min(1, (e.clientY - rect.top - rect.height / 2) / scale)),
    };
  };

  const handleDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    const p = toNorm(e);
    drawingRef.current = true;
    lastPtRef.current = p;
    setError(null);
    setPoints((prev) => [...prev, p]);
  };

  const handleMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawingRef.current) return;
    const p = toNorm(e);
    const prev = lastPtRef.current;
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) > 0.11) {
      lastPtRef.current = p;
      setPoints((cur) => [...cur, p]);
    }
  };

  const handleUp = () => {
    drawingRef.current = false;
    lastPtRef.current = null;
  };

  const handleSave = () => {
    if (points.length < 4) {
      setError('Add at least 4 points to form a closed loop.');
      return;
    }
    if (lengthM < 250) {
      setError('Track is too small — draw a wider loop (at least ~0.25 km).');
      return;
    }
    const routePoints: RoutePoint[] = points.map((p, i) => ({
      x: Math.round(p.x * WORLD_RADIUS),
      y: buildElevation(i, points.length, hills),
      z: Math.round(p.y * WORLD_RADIUS),
    }));
    const trimmed = name.trim() || 'Custom Track';
    const id = `custom-${trimmed.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 24)}-${Date.now().toString(36)}`;
    onSave({
      id,
      name: trimmed,
      closed: true,
      halfWidth,
      shoulder: 1.5,
      theme,
      points: routePoints,
    });
  };

  return (
    <div className="bg-ink/85 fixed inset-0 z-50 flex items-center justify-center p-4 backdrop-blur-sm">
      <div className="panel flex w-full max-w-3xl flex-col gap-4 rounded-2xl p-5" role="dialog" aria-label="Draw Track">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="display text-3xl leading-none">
              DRAW <span className="text-ember">TRACK</span>
            </h2>
            <p className="mt-1 text-xs text-white/55">
              Click corners or drag a freehand loop. Green dot is Start/Finish.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded border border-white/15 px-3 py-1 text-xs text-white/70 hover:bg-white/10"
          >
            ✕ Close
          </button>
        </div>

        <div className="relative overflow-hidden rounded-xl border border-white/15">
          <canvas
            ref={canvasRef}
            width={720}
            height={380}
            onPointerDown={handleDown}
            onPointerMove={handleMove}
            onPointerUp={handleUp}
            onPointerCancel={handleUp}
            className="block h-[260px] w-full cursor-crosshair touch-none sm:h-[340px]"
          />
          <div className="pointer-events-none absolute top-2 right-3 flex gap-3 text-[11px] font-semibold tracking-wider text-white/60 uppercase">
            <span>{points.length} pts</span>
            <span>{lengthKm} km</span>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-4">
          <label className="flex flex-col gap-1 text-xs text-white/65">
            Track Name
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={28}
              className="rounded border border-white/20 bg-white/5 px-2.5 py-1.5 text-sm text-white outline-none focus:border-[#ff5a1f]"
            />
          </label>
          <label className="flex flex-col gap-1 text-xs text-white/65">
            Road Width ({halfWidth * 2} m)
            <select
              value={halfWidth}
              onChange={(e) => setHalfWidth(Number(e.target.value))}
              className="rounded border border-white/20 bg-[#151821] px-2.5 py-1.5 text-sm text-white outline-none focus:border-[#ff5a1f]"
            >
              <option value={4.5}>Narrow (9 m)</option>
              <option value={6}>Standard (12 m)</option>
              <option value={8}>Wide (16 m)</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-white/65">
            Elevation
            <select
              value={hills}
              onChange={(e) => setHills(e.target.value as Hills)}
              className="rounded border border-white/20 bg-[#151821] px-2.5 py-1.5 text-sm text-white outline-none focus:border-[#ff5a1f]"
            >
              <option value="flat">Flat Circuit</option>
              <option value="rolling">Rolling Hills</option>
              <option value="mountain">Mountain Pass</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs text-white/65">
            Atmosphere
            <select
              value={theme}
              onChange={(e) => setTheme(e.target.value as SkyThemeId)}
              className="rounded border border-white/20 bg-[#151821] px-2.5 py-1.5 text-sm text-white outline-none focus:border-[#ff5a1f]"
            >
              {Object.values(SKY_THEMES).map((t) => (
                <option key={t.id} value={t.id}>
                  {t.label}
                </option>
              ))}
            </select>
          </label>
        </div>

        {error && <p className="text-xs font-medium text-[#ff8b80]">{error}</p>}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setPoints((p) => p.slice(0, -1))}
            disabled={points.length === 0}
            className="cursor-pointer rounded border border-white/15 px-3 py-2 text-xs text-white/80 hover:bg-white/10 disabled:opacity-35"
          >
            Undo
          </button>
          <button
            type="button"
            onClick={() => {
              setPoints([]);
              setError(null);
            }}
            disabled={points.length === 0}
            className="cursor-pointer rounded border border-white/15 px-3 py-2 text-xs text-white/80 hover:bg-white/10 disabled:opacity-35"
          >
            Clear
          </button>
          <div className="ml-auto flex gap-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded border border-white/15 px-4 py-2 text-xs text-white/80 hover:bg-white/10"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="display skew bg-ember cursor-pointer px-5 py-2 text-sm text-white uppercase hover:brightness-110"
            >
              Save &amp; Drive ▸
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
