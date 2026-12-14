import type { PlayerId, PlayerInputEvent } from '../core/match';

export interface InputCallbacks {
  onPlayerInput: (event: PlayerInputEvent) => void;
  onToggleDebug: () => void;
  onToggleFullscreen: () => void;
  onToggleMute: () => void;
  onBlurPause: () => void;
  onShiftRResetProgress?: (progress01: number) => void;
  onShiftRResetTriggered?: () => void;
}

/**
 * Normalizes a DOM Event.timeStamp into the same monotonic millisecond domain
 * as performance.now() / requestAnimationFrame.
 * Preserves exact equality between simultaneous events (crucial for CLASH).
 */
export function normalizeEventTimestamp(
  eventTimestamp: number,
  fallbackNowMs: number
): number {
  if (!Number.isFinite(eventTimestamp) || eventTimestamp <= 0) {
    return fallbackNowMs;
  }
  // If browser produced epoch ms (> 1e12) instead of high-res ms since timeOrigin
  if (
    eventTimestamp > 1e12 &&
    typeof performance !== 'undefined' &&
    performance.timeOrigin
  ) {
    return eventTimestamp - performance.timeOrigin;
  }
  return eventTimestamp;
}

function resolvePlayerFromKeyEvent(e: KeyboardEvent): PlayerId | null {
  if (e.code === 'KeyF') return 0;
  if (e.code === 'KeyJ') return 1;
  const k = e.key?.toLowerCase();
  if (k === 'f') return 0;
  if (k === 'j') return 1;
  return null;
}

/**
 * Manages Keyboard (F / J, D, Enter, M, Shift+R hold) and Multi-Touch Pointer Events
 * (left half = P1, right half = P2) with strict key-repeat filtering, IME safety,
 * capture-phase listening, and window-blur protection.
 */
export class InputManager {
  private readonly targetEl: HTMLElement;
  private readonly callbacks: InputCallbacks;

  // Track active sources per player so simultaneous keyboard+touch never double-presses
  private readonly keyHeld: [boolean, boolean] = [false, false];
  private readonly activePointers = new Map<number, PlayerId>();
  private readonly pointerCount: [number, number] = [0, 0];

  // Staff Shift+R 3-second hold tracking
  private shiftHeld = false;
  private rHeld = false;
  private shiftRStartedAt: number | null = null;
  private shiftRTriggered = false;

  private attached = false;

  constructor(targetEl: HTMLElement, callbacks: InputCallbacks) {
    this.targetEl = targetEl;
    this.callbacks = callbacks;
  }

  public attach(): void {
    if (this.attached) return;
    this.attached = true;

    // Capture phase ensures game keys work even if a HUD button previously had focus
    window.addEventListener('keydown', this.handleKeyDown, {
      capture: true,
      passive: false,
    });
    window.addEventListener('keyup', this.handleKeyUp, { capture: true });
    window.addEventListener('blur', this.handleBlur);
    document.addEventListener('visibilitychange', this.handleVisibilityChange);

    this.targetEl.addEventListener('pointerdown', this.handlePointerDown);
    this.targetEl.addEventListener('pointerup', this.handlePointerUp);
    this.targetEl.addEventListener('pointercancel', this.handlePointerUp);
    this.targetEl.addEventListener('lostpointercapture', this.handlePointerUp);
    // Backup window-level pointerup in case pointer capture was not granted (e.g. rapid mouse click outside)
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
    this.targetEl.addEventListener('contextmenu', this.handleContextMenu);
  }

  public detach(): void {
    if (!this.attached) return;
    this.attached = false;

    window.removeEventListener('keydown', this.handleKeyDown, { capture: true });
    window.removeEventListener('keyup', this.handleKeyUp, { capture: true });
    window.removeEventListener('blur', this.handleBlur);
    document.removeEventListener('visibilitychange', this.handleVisibilityChange);

    this.targetEl.removeEventListener('pointerdown', this.handlePointerDown);
    this.targetEl.removeEventListener('pointerup', this.handlePointerUp);
    this.targetEl.removeEventListener('pointercancel', this.handlePointerUp);
    this.targetEl.removeEventListener('lostpointercapture', this.handlePointerUp);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
    this.targetEl.removeEventListener('contextmenu', this.handleContextMenu);

    this.clearAllHolds();
  }

  /**
   * Exposes live physical hold state so the game loop can guarantee zero stuck holds.
   */
  public isPlayerHeld(player: PlayerId): boolean {
    return this.keyHeld[player] || this.pointerCount[player] > 0;
  }

  public tickStaffReset(nowMs: number): void {
    if (this.shiftHeld && this.rHeld) {
      if (this.shiftRStartedAt === null) {
        this.shiftRStartedAt = nowMs;
        this.shiftRTriggered = false;
      }
      const elapsed = nowMs - this.shiftRStartedAt;
      const progress = Math.min(1, elapsed / 3000);
      this.callbacks.onShiftRResetProgress?.(progress);
      if (elapsed >= 3000 && !this.shiftRTriggered) {
        this.shiftRTriggered = true;
        this.callbacks.onShiftRResetTriggered?.();
      }
    } else if (this.shiftRStartedAt !== null) {
      this.shiftRStartedAt = null;
      this.shiftRTriggered = false;
      this.callbacks.onShiftRResetProgress?.(0);
    }
  }

  public clearAllHolds(): void {
    this.keyHeld[0] = false;
    this.keyHeld[1] = false;
    this.activePointers.clear();
    this.pointerCount[0] = 0;
    this.pointerCount[1] = 0;
    this.shiftHeld = false;
    this.rHeld = false;
    this.shiftRStartedAt = null;
    this.shiftRTriggered = false;
    this.callbacks.onShiftRResetProgress?.(0);
  }

  private isFormElement(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;
    const tag = target.tagName;
    return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
  }

  private blurFocusedButton(): void {
    if (
      typeof document !== 'undefined' &&
      document.activeElement instanceof HTMLButtonElement
    ) {
      document.activeElement.blur();
    }
  }

  private readonly handleKeyDown = (e: KeyboardEvent): void => {
    if (this.isFormElement(e.target)) return;

    if (e.key === 'Shift') {
      this.shiftHeld = true;
      return;
    }

    // Ignore OS key repeat strictly
    if (e.repeat) {
      // Still prevent default on F/J/Enter so OS/IME never eats or scrolls
      if (resolvePlayerFromKeyEvent(e) !== null || e.code === 'Enter') {
        e.preventDefault();
      }
      return;
    }

    const code = e.code;

    if (code === 'KeyR') {
      this.rHeld = true;
      if (e.shiftKey) {
        this.shiftHeld = true;
      }
      return;
    }

    if (code === 'KeyD') {
      e.preventDefault();
      this.callbacks.onToggleDebug();
      return;
    }

    if (code === 'Enter') {
      e.preventDefault();
      this.blurFocusedButton();
      this.callbacks.onToggleFullscreen();
      return;
    }

    if (code === 'KeyM') {
      e.preventDefault();
      this.callbacks.onToggleMute();
      return;
    }

    const player = resolvePlayerFromKeyEvent(e);
    if (player === null) return;

    e.preventDefault();
    this.blurFocusedButton();

    if (this.keyHeld[player]) return;

    const wasActive = this.isPlayerHeld(player);
    this.keyHeld[player] = true;

    if (!wasActive) {
      const ts = normalizeEventTimestamp(e.timeStamp, performance.now());
      this.callbacks.onPlayerInput({ player, type: 'PRESS', timestampMs: ts });
    }
  };

  private readonly handleKeyUp = (e: KeyboardEvent): void => {
    if (e.key === 'Shift') {
      this.shiftHeld = false;
      return;
    }

    const code = e.code;
    if (code === 'KeyR') {
      this.rHeld = false;
      return;
    }

    const player = resolvePlayerFromKeyEvent(e);
    if (player === null) return;

    e.preventDefault();
    if (!this.keyHeld[player]) return;

    this.keyHeld[player] = false;
    if (!this.isPlayerHeld(player)) {
      const ts = normalizeEventTimestamp(e.timeStamp, performance.now());
      this.callbacks.onPlayerInput({ player, type: 'RELEASE', timestampMs: ts });
    }
  };

  private readonly handlePointerDown = (e: PointerEvent): void => {
    // Only primary mouse button or touch/pen
    if (e.pointerType === 'mouse' && e.button !== 0) return;
    this.blurFocusedButton();

    const rect = this.targetEl.getBoundingClientRect();
    const relX = e.clientX - rect.left;
    const player: PlayerId = relX < rect.width / 2 ? 0 : 1;

    if (this.activePointers.has(e.pointerId)) return;

    try {
      this.targetEl.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer capture support
    }

    const wasActive = this.isPlayerHeld(player);
    this.activePointers.set(e.pointerId, player);
    this.pointerCount[player] += 1;

    if (!wasActive) {
      const ts = normalizeEventTimestamp(e.timeStamp, performance.now());
      this.callbacks.onPlayerInput({ player, type: 'PRESS', timestampMs: ts });
    }
  };

  private readonly handlePointerUp = (e: PointerEvent): void => {
    const player = this.activePointers.get(e.pointerId);
    if (player === undefined) return;

    this.activePointers.delete(e.pointerId);
    this.pointerCount[player] = Math.max(0, this.pointerCount[player] - 1);

    if (!this.isPlayerHeld(player)) {
      const ts = normalizeEventTimestamp(e.timeStamp, performance.now());
      this.callbacks.onPlayerInput({ player, type: 'RELEASE', timestampMs: ts });
    }
  };

  private readonly handleContextMenu = (e: Event): void => {
    e.preventDefault();
  };

  private readonly handleBlur = (): void => {
    this.clearAllHolds();
    this.callbacks.onBlurPause();
  };

  private readonly handleVisibilityChange = (): void => {
    if (document.hidden) {
      this.clearAllHolds();
      this.callbacks.onBlurPause();
    }
  };
}
