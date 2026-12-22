import { useEffect, useRef, useState } from 'react';
import { CAMERA_MODES } from '../game/camera';
import { Game, type Phase, type RaceResults, type Settings, type Tone } from '../game/Game';
import { DEFAULT_CAR, type CarAppearance } from '../game/render/carModel';
import { store } from '../game/store';
import { BUILTIN_ROUTES, type Route } from '../game/track/route';
import { Garage } from './Garage';
import { Hud, type HudHandle } from './Hud';
import { Button, Controls, PresetPicker } from './shared';
import { TouchControls } from './TouchControls';
import { TrackDrawer } from './TrackDrawer';
import { VictoryModal } from './VictoryModal';

const CUSTOM_ROUTES_KEY = 'dd.customRoutes';

interface Toast {
  id: number;
  title: string;
  detail?: string;
  tone: Tone;
}

export function App() {
  const stage = useRef<HTMLDivElement>(null);
  const hud = useRef<HudHandle>(null);
  const gameRef = useRef<Game | null>(null);
  const [phase, setPhase] = useState<Phase>('loading');
  const [loading, setLoading] = useState({ message: 'Loading', progress: 0.02 });
  const [settings, setSettings] = useState<Settings>({ preset: 'arcade', camera: 'chase', muted: false });
  const [toast, setToast] = useState<Toast | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [touch, setTouch] = useState(() => window.matchMedia?.('(pointer: coarse)').matches ?? false);
  const [customRoutes, setCustomRoutes] = useState<Route[]>(() => store.get<Route[]>(CUSTOM_ROUTES_KEY) ?? []);
  const [activeRouteId, setActiveRouteId] = useState<string>(BUILTIN_ROUTES[0].id);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [garageOpen, setGarageOpen] = useState(false);
  const [results, setResults] = useState<RaceResults | null>(null);
  const [carAppearance, setCarAppearance] = useState<CarAppearance>(() => ({
    ...DEFAULT_CAR,
    ...store.get<Partial<CarAppearance>>('dd.car'),
  }));

  const updateCar = (next: CarAppearance) => {
    setCarAppearance(next);
    gameRef.current?.setCarAppearance(next);
  };

  const allRoutes = [...BUILTIN_ROUTES, ...customRoutes];
  const activeRoute = allRoutes.find((r) => r.id === activeRouteId) ?? BUILTIN_ROUTES[0];

  const selectRoute = (route: Route) => {
    setActiveRouteId(route.id);
    gameRef.current?.loadRoute(route);
  };

  const saveCustomRoute = (route: Route) => {
    const next = [...customRoutes, route];
    setCustomRoutes(next);
    store.set(CUSTOM_ROUTES_KEY, next);
    setDrawerOpen(false);
    setActiveRouteId(route.id);
    gameRef.current?.loadRoute(route);
  };

  const deleteCustomRoute = (id: string) => {
    const next = customRoutes.filter((r) => r.id !== id);
    setCustomRoutes(next);
    store.set(CUSTOM_ROUTES_KEY, next);
    if (activeRouteId === id) {
      selectRoute(BUILTIN_ROUTES[0]);
    }
  };

  useEffect(() => {
    let counter = 0;
    const game = new Game(stage.current!, {
      onLoading: (message, progress) => setLoading({ message, progress }),
      onPhase: setPhase,
      onSettings: setSettings,
      onTelemetry: (t) => hud.current?.update(t),
      onToast: (title, detail, tone = 'info') => setToast({ id: ++counter, title, detail, tone }),
      onFinish: (r) => setResults(r),
    });
    gameRef.current = game;
    game.init().catch((e: unknown) => {
      console.error(e);
      setError(e instanceof Error ? e.message : String(e));
    });
    // `?debug` or `#debug` exposes the game for automated testing.
    if (/debug/.test(location.search + location.hash)) (window as unknown as { __dd: Game }).__dd = game;
    const onTouch = () => setTouch(true);
    window.addEventListener('touchstart', onTouch, { once: true });
    return () => {
      window.removeEventListener('touchstart', onTouch);
      game.dispose();
    };
  }, []);

  const game = gameRef.current;

  useEffect(() => {
    if (phase !== 'menu' || drawerOpen || garageOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Enter' && !(e.target instanceof HTMLButtonElement)) gameRef.current?.startDrive();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phase, drawerOpen, garageOpen]);

  // Buttons must not keep focus, or Space (handbrake) would press them again.
  const blur = () => (document.activeElement as HTMLElement | null)?.blur();

  return (
    <main className="relative h-full w-full" onClick={blur}>
      <div ref={stage} className="stage absolute inset-0" />

      {phase === 'loading' && (
        <div className="bg-ink absolute inset-0 flex flex-col items-center justify-center gap-4 px-6 text-center">
          <h1 className="display text-5xl">
            DATA <span className="text-ember">DRIVE</span>
          </h1>
          {error ? (
            <p className="max-w-md text-sm text-[#ff8b80]">
              The game could not start: {error}. It needs a browser with WebGL 2 and WebAssembly.
            </p>
          ) : (
            <>
              <div className="h-1.5 w-72 overflow-hidden rounded bg-white/10">
                <div className="bg-ember h-full transition-all duration-300" style={{ width: `${loading.progress * 100}%` }} />
              </div>
              <p className="text-xs tracking-[0.2em] text-white/55 uppercase">{loading.message}</p>
            </>
          )}
        </div>
      )}

      {phase === 'menu' && game && (
        <div className="from-ink/85 via-ink/45 absolute inset-0 overflow-y-auto bg-gradient-to-r to-transparent">
          <div className="flex min-h-full max-w-xl flex-col justify-center gap-5 px-5 py-6 sm:px-12">
            <div>
              <p className="text-peach text-xs font-semibold tracking-[0.3em] uppercase">{activeRoute.name}</p>
              <h1 className="display mt-1 text-6xl leading-none sm:text-8xl">
                DATA
                <br />
                <span className="text-ember">DRIVE</span>
              </h1>
              <p className="display mt-3 text-base tracking-[0.12em] text-white/85 sm:text-lg">
                YOUR WORLD. YOUR ROADS. YOUR RACE.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-3">
              <Button primary onClick={() => game.startDrive()}>
                Play ▸
              </Button>
              <Button onClick={() => setGarageOpen(true)}>
                Garage
              </Button>
              <Button onClick={() => setDrawerOpen(true)}>
                + Draw Track
              </Button>
            </div>
            <div>
              <p className="mb-2 text-[11px] tracking-[0.25em] text-white/55">TRACK</p>
              <div className="flex flex-wrap gap-2">
                {allRoutes.map((r) => {
                  const isCustom = r.id.startsWith('custom-');
                  const active = r.id === activeRouteId;
                  return (
                    <div
                      key={r.id}
                      className={`flex items-center overflow-hidden rounded border text-xs transition ${
                        active ? 'border-ember bg-ember/20 text-white' : 'border-white/15 bg-white/5 text-white/75 hover:bg-white/10'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => selectRoute(r)}
                        className="cursor-pointer px-3 py-1.5 font-medium"
                      >
                        {r.name}
                      </button>
                      {isCustom && (
                        <button
                          type="button"
                          title="Delete custom track"
                          onClick={() => deleteCustomRoute(r.id)}
                          className="cursor-pointer border-l border-white/10 px-2 py-1.5 text-white/50 hover:bg-white/10 hover:text-[#ff8b80]"
                        >
                          ×
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
            <div>
              <p className="mb-2 text-[11px] tracking-[0.25em] text-white/55">HANDLING</p>
              <PresetPicker value={settings.preset} onPick={(id) => game.setPreset(id)} />
            </div>
            <div className="hidden sm:block">
              <Controls />
              <p className="mt-2 text-[11px] text-white/45">
                Gamepads work too. Press Enter or Play to start. The car behind is driving itself on the same physics.
              </p>
            </div>
          </div>
        </div>
      )}

      {(phase === 'driving' || phase === 'paused') && game && (
        <>
          <Hud key={activeRouteId} ref={hud} game={game} settings={settings} touch={touch} />
          {touch && phase === 'driving' && <TouchControls game={game} />}
        </>
      )}

      {drawerOpen && <TrackDrawer onClose={() => setDrawerOpen(false)} onSave={saveCustomRoute} />}
      {garageOpen && <Garage value={carAppearance} onChange={updateCar} onClose={() => setGarageOpen(false)} />}
      {phase === 'finished' && results && game && (
        <VictoryModal
          results={results}
          onReplay={() => game.restart()}
          onNextTrack={() => {
            const idx = allRoutes.findIndex((r) => r.id === activeRouteId);
            const next = allRoutes[(idx + 1) % allRoutes.length];
            selectRoute(next);
            game.restart();
          }}
          onGarage={() => setGarageOpen(true)}
          onMenu={() => game.quitToMenu()}
        />
      )}

      {toast && phase === 'driving' && (
        <div key={toast.id} className="toast pointer-events-none absolute top-[12%] left-1/2 w-max -translate-x-1/2 text-center">
          <div
            className={`display text-2xl drop-shadow-[0_2px_8px_#000] sm:text-3xl ${
              toast.tone === 'good' ? 'text-[#7dffa0]' : toast.tone === 'bad' ? 'text-peach' : 'text-white'
            }`}
          >
            {toast.title}
          </div>
          {toast.detail && <div className="text-sm font-semibold text-white/90 drop-shadow-[0_1px_4px_#000]">{toast.detail}</div>}
        </div>
      )}

      {phase === 'paused' && game && (
        <div className="bg-ink/70 absolute inset-0 flex items-center justify-center overflow-y-auto p-4 backdrop-blur-sm">
          <div className="panel my-auto flex w-full max-w-lg flex-col gap-5 rounded-2xl p-6" role="dialog" aria-label="Paused">
            <h2 className="display text-4xl">PAUSED</h2>
            <div className="flex flex-wrap gap-3">
              <Button primary onClick={() => game.resume()}>
                Resume
              </Button>
              <Button onClick={() => setGarageOpen(true)}>Garage</Button>
              <Button onClick={() => game.restart()}>Restart</Button>
              <Button onClick={() => game.quitToMenu()}>Title</Button>
            </div>
            <div>
              <p className="mb-2 text-[11px] tracking-[0.25em] text-white/55">HANDLING (changing it voids the current lap)</p>
              <PresetPicker value={settings.preset} onPick={(id) => game.setPreset(id)} />
            </div>
            <div className="flex flex-wrap items-center gap-2 text-sm">
              <span className="mr-1 text-[11px] tracking-[0.25em] text-white/55">CAMERA</span>
              {CAMERA_MODES.map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => game.setCamera(mode)}
                  className={`cursor-pointer rounded border px-3 py-1 capitalize ${
                    settings.camera === mode ? 'border-ember bg-ember/20' : 'border-white/15'
                  }`}
                >
                  {mode}
                </button>
              ))}
              <button
                type="button"
                onClick={() => game.toggleMute()}
                className="ml-auto cursor-pointer rounded border border-white/15 px-3 py-1"
              >
                Sound: {settings.muted ? 'off' : 'on'}
              </button>
            </div>
            <Controls />
          </div>
        </div>
      )}
    </main>
  );
}
