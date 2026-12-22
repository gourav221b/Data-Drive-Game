/** Keyboard, gamepad and on-screen buttons, merged into one driving input. */
import type { VehicleInput } from './physics/vehicle';
import { clamp } from './util';

export type Action = 'reset' | 'camera' | 'pause' | 'mute';

export interface TouchState {
  left: boolean;
  right: boolean;
  gas: boolean;
  brake: boolean;
  handbrake: boolean;
}

const ACTIONS: Record<string, Action> = {
  KeyR: 'reset',
  KeyC: 'camera',
  Escape: 'pause',
  KeyP: 'pause',
  KeyM: 'mute',
};
const DRIVING = new Set(['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space']);

export class Input {
  private keys = new Set<string>();
  private padButtons: boolean[] = [];
  readonly touch: TouchState = { left: false, right: false, gas: false, brake: false, handbrake: false };
  gamepad = false;

  constructor(private readonly onAction: (a: Action) => void) {
    window.addEventListener('keydown', this.down);
    window.addEventListener('keyup', this.up);
    window.addEventListener('blur', this.clear);
  }

  private down = (e: KeyboardEvent) => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    if (DRIVING.has(e.code)) {
      // Keep arrows and space from scrolling the page or pressing a focused button.
      e.preventDefault();
      this.keys.add(e.code);
    }
    const action = ACTIONS[e.code];
    if (action && !e.repeat) {
      e.preventDefault();
      this.onAction(action);
    }
  };

  private up = (e: KeyboardEvent) => {
    this.keys.delete(e.code);
  };

  clear = () => {
    this.keys.clear();
    Object.assign(this.touch, { left: false, right: false, gas: false, brake: false, handbrake: false });
  };

  private pad(): Gamepad | null {
    try {
      return navigator.getGamepads?.().find((p): p is Gamepad => !!p && p.connected) ?? null;
    } catch {
      return null; // Blocked inside some sandboxed frames.
    }
  }

  read(out: VehicleInput) {
    const k = this.keys;
    const t = this.touch;
    const has = (...codes: string[]) => codes.some((c) => k.has(c));
    let throttle = has('KeyW', 'ArrowUp') || t.gas ? 1 : 0;
    let brake = has('KeyS', 'ArrowDown') || t.brake ? 1 : 0;
    let steer = (has('KeyA', 'ArrowLeft') || t.left ? 1 : 0) - (has('KeyD', 'ArrowRight') || t.right ? 1 : 0);
    let handbrake = k.has('Space') || t.handbrake;

    const pad = this.pad();
    this.gamepad = !!pad;
    if (pad) {
      const x = pad.axes[0] ?? 0;
      const dead = 0.12;
      if (Math.abs(x) > dead) {
        const v = (Math.abs(x) - dead) / (1 - dead);
        steer = clamp(-Math.sign(x) * v ** 1.5, -1, 1);
      }
      throttle = Math.max(throttle, pad.buttons[7]?.value ?? 0);
      brake = Math.max(brake, pad.buttons[6]?.value ?? 0);
      handbrake ||= !!pad.buttons[0]?.pressed;
      const edges: [number, Action][] = [
        [3, 'reset'],
        [5, 'camera'],
        [9, 'pause'],
      ];
      for (const [index, action] of edges) {
        const pressed = !!pad.buttons[index]?.pressed;
        if (pressed && !this.padButtons[index]) this.onAction(action);
        this.padButtons[index] = pressed;
      }
    }
    out.throttle = throttle;
    out.brake = brake;
    out.steer = steer;
    out.handbrake = handbrake;
  }

  dispose() {
    window.removeEventListener('keydown', this.down);
    window.removeEventListener('keyup', this.up);
    window.removeEventListener('blur', this.clear);
  }
}
