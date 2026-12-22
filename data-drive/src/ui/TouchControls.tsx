import type { PointerEvent } from 'react';
import type { Game } from '../game/Game';
import type { TouchState } from '../game/input';

export function TouchControls({ game }: { game: Game }) {
  const hold = (key: keyof TouchState) => {
    const set = (on: boolean) => (e: PointerEvent) => {
      e.preventDefault();
      if (on) (e.target as Element).setPointerCapture?.(e.pointerId);
      if (game.touch) game.touch[key] = on;
    };
    return { onPointerDown: set(true), onPointerUp: set(false), onPointerCancel: set(false), onLostPointerCapture: set(false) };
  };
  const pad = 'panel flex h-18 w-18 items-center justify-center rounded-2xl text-xl font-bold active:bg-ember/60';
  const small = 'panel rounded-lg px-3 py-2 text-xs font-bold';
  return (
    <div className="absolute inset-0 pointer-events-none [&_button]:pointer-events-auto [&_button]:touch-none">
      <div className="absolute bottom-6 left-4 flex gap-3">
        <button type="button" className={pad} aria-label="Steer left" {...hold('left')}>
          ◀
        </button>
        <button type="button" className={pad} aria-label="Steer right" {...hold('right')}>
          ▶
        </button>
      </div>
      <div className="absolute right-4 bottom-6 grid grid-cols-2 gap-3">
        <button type="button" className={`${pad} col-start-2 !text-sm`} {...hold('handbrake')}>
          DRIFT
        </button>
        <button type="button" className={`${pad} col-start-1 row-start-2 !text-sm`} {...hold('brake')}>
          BRAKE
        </button>
        <button type="button" className={`${pad} col-start-2 row-start-2 !text-sm`} {...hold('gas')}>
          GAS
        </button>
      </div>
      <div className="absolute top-1/2 right-3 flex -translate-y-1/2 flex-col gap-2">
        <button type="button" className={small} onClick={() => game.resetCar()}>
          RESET
        </button>
        <button type="button" className={small} onClick={() => game.pause()}>
          PAUSE
        </button>
      </div>
    </div>
  );
}
