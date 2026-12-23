import type {
  ActiveInputDevice,
  AdsBehavior,
  InputDeviceMode,
  PadButtonLayout,
} from '../types/settings';

import type { HealType } from '../types/duel';
import {
  DEFAULT_BUILD_KEYBINDS,
  type BuildKeybinds,
  type BuildPieceType,
} from '../types/build';

export interface InputCallbacks {
  onPointerLockChange: (locked: boolean) => void;
  onRetryPressed: () => void;
  onPausePressed: () => void;
  onConfirmPressed: () => void;
  onActiveDeviceChange: (device: ActiveInputDevice) => void;
  onPadConnectionChange: (connected: boolean, id: string) => void;
  onFirstUserGesture: () => void;
  onReloadPressed?: () => void;
  onWeaponSwapPressed?: (slot?: 0 | 1) => void;
  onHealPressed?: (type: HealType) => void;
  onBuildPiecePressed?: (piece: BuildPieceType) => void;
  onBuildEditPressed?: () => void;
  onBuildCameraTogglePressed?: () => void;
  onBuildWeaponPressed?: (slot: 0 | 1 | 2) => void;
  onBuildClearPressed?: () => void;
}

export interface PadFrameSnapshot {
  connected: boolean;
  id: string;
  rightX: number; // raw un-deadzoned axes[2]
  rightY: number; // raw un-deadzoned axes[3]
  leftX: number; // raw un-deadzoned axes[0]
  leftY: number; // raw un-deadzoned axes[1]
  leftMag: number; // raw hypot(leftX, leftY)
  rightRawMag: number; // raw hypot(rightX, rightY)
  shootValue: number; // analog trigger value 0..1
  adsValue: number; // analog trigger value 0..1
  shootHeld: boolean;
  shootJustPressed: boolean;
  adsActive: boolean;
  hasMotionInput: boolean;
}

export interface MoveInputSnapshot {
  forward: number; // -1..1 (analog preserved on PAD)
  right: number; // -1..1 (analog preserved on PAD)
  jumpJustPressed: boolean;
  crouchHeld: boolean;
  sprintHeld: boolean;
}

const ANALOG_TRIGGER_THRESHOLD = 0.1;
const PAD_AUTO_SWITCH_STICK_THRESHOLD = 0.25;
const MOUSE_AUTO_SWITCH_DELTA_PX = 2.0;

export class InputManager {
  private canvas: HTMLCanvasElement;
  private callbacks: InputCallbacks;

  private pendingDeltaX = 0;
  private pendingDeltaY = 0;

  private isLocked = false;
  private lockCooldownUntil = 0;

  private leftMouseDown = false;
  private rightMouseDown = false;
  private adsToggleActive = false;
  private justFiredLeft = false;
  private justReleasedLeft = false;
  private justPressedRight = false;

  private spikeProtectionEnabled = true;
  private spikeThreshold = 400;
  private adsBehavior: AdsBehavior = 'hold';
  private inputDeviceMode: InputDeviceMode = 'auto';
  private activeDevice: ActiveInputDevice = 'mouse';
  private swapTriggersBumpers = false;
  private buttonLayout: PadButtonLayout = 'default';

  private acceptGameInput = false;
  private allowQuickRetry = false;
  private duelMode = false;
  private buildMode = false;
  private buildKeybinds: BuildKeybinds = { ...DEFAULT_BUILD_KEYBINDS };
  private modalOpen = false;
  private lastWheelSwapMs = -999;

  private discardedSpikes = 0;

  // Gamepad polling state (zero-GC)
  private padConnected = false;
  private padId = '';
  private padShootHeld = false;
  private padShootJustPressed = false;
  private padAdsHeld = false;
  private padAdsToggleActive = false;
  private prevPadShoot = false;
  private prevPadAds = false;
  private prevPadRetry = false;
  private prevPadPause = false;
  private prevPadConfirm = false;
  private prevPadReload = false;
  private prevPadSwap = false;
  private prevPadHealBat = false;
  private prevPadHealSyr = false;

  // Keyboard & PAD player movement state
  private moveKeys = new Set<string>();
  private jumpQueued = false;
  private padLeftRawX = 0;
  private padLeftRawY = 0;
  private padJumpJustPressed = false;
  private padCrouchHeld = false;
  private padSprintHeld = false;
  private prevPadJump = false;

  private readonly handleMouseMoveBound: (e: MouseEvent) => void;
  private readonly handleMouseDownBound: (e: MouseEvent) => void;
  private readonly handleMouseUpBound: (e: MouseEvent) => void;
  private readonly handleWheelBound: (e: WheelEvent) => void;
  private readonly handleKeyDownBound: (e: KeyboardEvent) => void;
  private readonly handleKeyUpBound: (e: KeyboardEvent) => void;
  private readonly handleContextMenuBound: (e: MouseEvent) => void;
  private readonly handlePointerLockChangeBound: () => void;
  private readonly handlePointerLockErrorBound: () => void;
  private readonly handleBlurBound: () => void;
  private readonly handleVisibilityChangeBound: () => void;
  private readonly handleGamepadConnectedBound: (e: GamepadEvent) => void;
  private readonly handleGamepadDisconnectedBound: () => void;

  constructor(canvas: HTMLCanvasElement, callbacks: InputCallbacks) {
    this.canvas = canvas;
    this.callbacks = callbacks;

    this.handleMouseMoveBound = this.onMouseMove.bind(this);
    this.handleMouseDownBound = this.onMouseDown.bind(this);
    this.handleMouseUpBound = this.onMouseUp.bind(this);
    this.handleWheelBound = this.onWheel.bind(this);
    this.handleKeyDownBound = this.onKeyDown.bind(this);
    this.handleKeyUpBound = this.onKeyUp.bind(this);
    this.handleContextMenuBound = this.onContextMenu.bind(this);
    this.handlePointerLockChangeBound = this.onPointerLockChange.bind(this);
    this.handlePointerLockErrorBound = this.onPointerLockError.bind(this);
    this.handleBlurBound = this.clearHeldInputs.bind(this);
    this.handleVisibilityChangeBound = () => {
      if (document.hidden) {
        this.clearHeldInputs();
      }
    };
    // Do NOT switch active device on mere connect; wait for intentional button or stick > 0.25
    this.handleGamepadConnectedBound = (e: GamepadEvent) => {
      this.setPadConnection(true, e.gamepad.id);
    };
    this.handleGamepadDisconnectedBound = () => {
      this.syncGamepadConnectionFlag();
    };

    window.addEventListener('mousemove', this.handleMouseMoveBound, { passive: true });
    window.addEventListener('mousedown', this.handleMouseDownBound);
    window.addEventListener('mouseup', this.handleMouseUpBound);
    window.addEventListener('wheel', this.handleWheelBound, { passive: true });
    window.addEventListener('keydown', this.handleKeyDownBound);
    window.addEventListener('keyup', this.handleKeyUpBound);
    this.canvas.addEventListener('contextmenu', this.handleContextMenuBound);
    document.addEventListener('pointerlockchange', this.handlePointerLockChangeBound);
    document.addEventListener('pointerlockerror', this.handlePointerLockErrorBound);
    window.addEventListener('blur', this.handleBlurBound);
    document.addEventListener('visibilitychange', this.handleVisibilityChangeBound);
    window.addEventListener('gamepadconnected', this.handleGamepadConnectedBound);
    window.addEventListener('gamepaddisconnected', this.handleGamepadDisconnectedBound);
  }

  private setPadConnection(connected: boolean, id: string): void {
    if (this.padConnected !== connected || this.padId !== id) {
      this.padConnected = connected;
      this.padId = id;
      this.callbacks.onPadConnectionChange(connected, id);
    }
  }

  public configure(opts: {
    spikeProtectionEnabled: boolean;
    spikeThreshold: number;
    adsBehavior: AdsBehavior;
    inputDeviceMode: InputDeviceMode;
    swapTriggersBumpers: boolean;
    buttonLayout: PadButtonLayout;
  }): void {
    this.spikeProtectionEnabled = opts.spikeProtectionEnabled;
    this.spikeThreshold = Math.max(50, Number.isFinite(opts.spikeThreshold) ? opts.spikeThreshold : 400);
    if (this.adsBehavior !== opts.adsBehavior) {
      this.adsBehavior = opts.adsBehavior;
      this.adsToggleActive = false;
      this.padAdsToggleActive = false;
    }
    this.swapTriggersBumpers = opts.swapTriggersBumpers;
    this.buttonLayout = opts.buttonLayout;
    this.inputDeviceMode = opts.inputDeviceMode;

    if (opts.inputDeviceMode === 'mouse') {
      this.setActiveDevice('mouse');
    } else if (opts.inputDeviceMode === 'pad') {
      this.setActiveDevice('pad');
    }
  }

  private setActiveDevice(next: ActiveInputDevice): void {
    if (this.activeDevice !== next) {
      this.activeDevice = next;
      this.callbacks.onActiveDeviceChange(next);
    }
  }

  public getActiveDevice(): ActiveInputDevice {
    return this.activeDevice;
  }

  public getInputDeviceMode(): InputDeviceMode {
    return this.inputDeviceMode;
  }

  public getPadInfo(): { connected: boolean; id: string } {
    return { connected: this.padConnected, id: this.padId };
  }

  public setBuildKeybinds(keybinds: BuildKeybinds): void {
    this.buildKeybinds = { ...keybinds };
  }

  public setModeFlags(
    acceptGameInput: boolean,
    allowQuickRetry: boolean,
    duelMode = this.duelMode,
    buildMode = this.buildMode,
  ): void {
    this.acceptGameInput = acceptGameInput;
    this.allowQuickRetry = allowQuickRetry;
    this.duelMode = duelMode;
    this.buildMode = buildMode;
    if (!acceptGameInput) {
      this.clearHeldInputs();
    }
  }

  public setModalOpen(open: boolean): void {
    this.modalOpen = open;
    if (open) {
      this.clearHeldInputs();
    }
  }

  public getIsPointerLocked(): boolean {
    return this.isLocked;
  }

  public getDiscardedSpikes(): number {
    return this.discardedSpikes;
  }

  public resetSessionInput(): void {
    this.clearHeldInputs();
    this.discardedSpikes = 0;
  }

  public clearHeldInputs(): void {
    this.pendingDeltaX = 0;
    this.pendingDeltaY = 0;
    this.leftMouseDown = false;
    this.rightMouseDown = false;
    this.adsToggleActive = false;
    this.justFiredLeft = false;
    this.justReleasedLeft = false;
    this.justPressedRight = false;
    this.padShootHeld = false;
    this.padShootJustPressed = false;
    this.padAdsHeld = false;
    this.padAdsToggleActive = false;
    this.moveKeys.clear();
    this.jumpQueued = false;
    this.padLeftRawX = 0;
    this.padLeftRawY = 0;
    this.padJumpJustPressed = false;
    this.padCrouchHeld = false;
    this.padSprintHeld = false;
  }

  private syncGamepadConnectionFlag(): void {
    const gp = this.readFirstGamepad();
    this.setPadConnection(gp !== null, gp ? gp.id : '');
  }

  private readFirstGamepad(): Gamepad | null {
    if (typeof navigator === 'undefined' || typeof navigator.getGamepads !== 'function') {
      return null;
    }
    try {
      const pads = navigator.getGamepads();
      if (!pads) return null;
      for (let i = 0; i < pads.length; i++) {
        const p = pads[i];
        if (p && p.connected) return p;
      }
      return null;
    } catch {
      return null;
    }
  }

  private readAxis(gp: Gamepad, idx: number): number {
    const v = gp.axes[idx];
    return typeof v === 'number' && Number.isFinite(v) ? v : 0;
  }

  private readAnalogValue(gp: Gamepad, idx: number): number {
    const b = gp.buttons[idx];
    if (!b) return 0;
    if (typeof b.value === 'number' && Number.isFinite(b.value)) return b.value;
    return b.pressed ? 1 : 0;
  }

  private readButtonPressed(gp: Gamepad, idx: number, threshold = 0.5): boolean {
    const b = gp.buttons[idx];
    if (!b) return false;
    return b.pressed || (Number.isFinite(b.value) && b.value >= threshold);
  }

  /**
   * Polls connected gamepad once per frame with ZERO heap allocations.
   * CRITICAL: Raw axes[0..3] are passed through UNMODIFIED with NO hardcoded deadzone
   * so setting Deadzone = 0% preserves real analog stick drift for ALC and AA testing.
   */
  public pollGamepad(out: PadFrameSnapshot): PadFrameSnapshot {
    const gp = this.readFirstGamepad();
    if (!gp) {
      this.setPadConnection(false, '');
      out.connected = false;
      out.id = '';
      out.rightX = 0;
      out.rightY = 0;
      out.leftX = 0;
      out.leftY = 0;
      out.leftMag = 0;
      out.rightRawMag = 0;
      out.shootValue = 0;
      out.adsValue = 0;
      out.shootHeld = false;
      out.shootJustPressed = false;
      out.adsActive = false;
      out.hasMotionInput = false;
      this.padShootHeld = false;
      this.padShootJustPressed = false;
      this.padAdsHeld = false;
      this.padLeftRawX = 0;
      this.padLeftRawY = 0;
      this.padJumpJustPressed = false;
      this.padCrouchHeld = false;
      this.padSprintHeld = false;
      this.prevPadShoot = false;
      this.prevPadAds = false;
      this.prevPadRetry = false;
      this.prevPadPause = false;
      this.prevPadConfirm = false;
      this.prevPadJump = false;
      this.prevPadReload = false;
      this.prevPadSwap = false;
      this.prevPadHealBat = false;
      this.prevPadHealSyr = false;
      return out;
    }

    this.setPadConnection(true, gp.id);

    // Raw un-deadzoned stick axes (DualSense / Xbox standard mapping)
    const leftX = this.readAxis(gp, 0);
    const leftY = this.readAxis(gp, 1);
    const rightX = this.readAxis(gp, 2);
    const rightY = this.readAxis(gp, 3);

    const leftMag = Math.hypot(leftX, leftY);
    const rightRawMag = Math.hypot(rightX, rightY);

    // Triggers (R2/L2 analog > 0.1) or swapped bumpers (R1/L1)
    const shootIdx = this.swapTriggersBumpers ? 5 : 7;
    const adsIdx = this.swapTriggersBumpers ? 4 : 6;
    const shootValue = this.readAnalogValue(gp, shootIdx);
    const adsValue = this.readAnalogValue(gp, adsIdx);
    const shootNow = shootValue > ANALOG_TRIGGER_THRESHOLD || Boolean(gp.buttons[shootIdx]?.pressed);
    const adsNow = adsValue > ANALOG_TRIGGER_THRESHOLD || Boolean(gp.buttons[adsIdx]?.pressed);

    // Layout-specific Jump / Crouch
    const jumpA = this.readButtonPressed(gp, 0, 0.5); // Cross / A
    const jumpL1 =
      this.buttonLayout === 'bumper_jumper' &&
      !this.swapTriggersBumpers &&
      this.readButtonPressed(gp, 4, 0.5); // L1 / LB
    const jumpNow = jumpA || jumpL1;

    const crouchB = this.readButtonPressed(gp, 1, 0.5); // Circle / B
    const crouchR3 =
      this.buttonLayout === 'button_puncher' && this.readButtonPressed(gp, 11, 0.5); // R3
    const crouchNow = crouchB || crouchR3;

    // Duel-aware PAD buttons:
    // Trainer mode: Triangle/Y (3) OR View (8) -> Instant Retry
    // Duel mode: Square/X (2) -> Reload, Triangle/Y (3) -> Weapon Swap, D-Pad Up (12) -> Battery,
    //            D-Pad Down (13) -> Syringe, L3 (10) -> Sprint, View/Share (8) -> Instant Retry
    const btnSquareX = this.readButtonPressed(gp, 2, 0.5);
    const btnTriangleY = this.readButtonPressed(gp, 3, 0.5);
    const btnView = this.readButtonPressed(gp, 8, 0.5);
    const btnL3 = this.readButtonPressed(gp, 10, 0.5);
    const btnDpadUp = this.readButtonPressed(gp, 12, 0.5);
    const btnDpadDown = this.readButtonPressed(gp, 13, 0.5);

    const retryNow = this.duelMode ? btnView : btnTriangleY || btnView;
    const pauseNow = this.readButtonPressed(gp, 9, 0.5); // Options / Menu
    const confirmNow = jumpA || (shootNow && !this.prevPadShoot);

    // Detect intentional controller use (> 0.25 stick deflection prevents drift stealing focus from Mouse)
    const anyIntentionalPadInput =
      leftMag > PAD_AUTO_SWITCH_STICK_THRESHOLD ||
      rightRawMag > PAD_AUTO_SWITCH_STICK_THRESHOLD ||
      shootNow ||
      adsNow ||
      retryNow ||
      pauseNow ||
      jumpNow ||
      crouchNow ||
      btnSquareX ||
      btnTriangleY;

    if (anyIntentionalPadInput) {
      this.callbacks.onFirstUserGesture();
      if (this.inputDeviceMode === 'auto') {
        this.setActiveDevice('pad');
      }
    }

    const usePad = this.activeDevice === 'pad' || this.inputDeviceMode === 'pad';

    // Edge-triggered global PAD menu buttons (suppressed while Settings/Playlist/History modal is open)
    if (usePad && !this.modalOpen && retryNow && !this.prevPadRetry && this.allowQuickRetry) {
      this.callbacks.onRetryPressed();
    }
    if (usePad && !this.modalOpen && pauseNow && !this.prevPadPause && this.acceptGameInput) {
      this.callbacks.onPausePressed();
    }
    // Duel tactical PAD actions
    if (usePad && !this.modalOpen && this.duelMode && this.acceptGameInput) {
      if (btnSquareX && !this.prevPadReload) {
        this.callbacks.onReloadPressed?.();
      }
      if (btnTriangleY && !this.prevPadSwap) {
        this.callbacks.onWeaponSwapPressed?.();
      }
      if (btnDpadUp && !this.prevPadHealBat) {
        this.callbacks.onHealPressed?.('battery');
      }
      if (btnDpadDown && !this.prevPadHealSyr) {
        this.callbacks.onHealPressed?.('syringe');
      }
    }

    // Start/Confirm from title or result using Cross/A OR R2/RT without Pointer Lock
    if (
      usePad &&
      !this.modalOpen &&
      !this.acceptGameInput &&
      ((jumpA && !this.prevPadConfirm) || (shootNow && !this.prevPadShoot))
    ) {
      this.callbacks.onConfirmPressed();
    }

    this.padShootJustPressed = shootNow && !this.prevPadShoot;
    this.padShootHeld = shootNow;

    if (adsNow && !this.prevPadAds && this.adsBehavior === 'toggle' && this.acceptGameInput) {
      this.padAdsToggleActive = !this.padAdsToggleActive;
    }
    this.padAdsHeld = adsNow;

    this.padLeftRawX = leftX;
    this.padLeftRawY = leftY;
    this.padJumpJustPressed = usePad && this.acceptGameInput && jumpNow && !this.prevPadJump;
    this.padCrouchHeld = usePad && this.acceptGameInput && crouchNow;
    this.padSprintHeld = usePad && this.acceptGameInput && btnL3;

    this.prevPadShoot = shootNow;
    this.prevPadAds = adsNow;
    this.prevPadRetry = retryNow;
    this.prevPadPause = pauseNow;
    this.prevPadConfirm = jumpA;
    this.prevPadJump = jumpNow;
    this.prevPadReload = btnSquareX;
    this.prevPadSwap = btnTriangleY;
    this.prevPadHealBat = btnDpadUp;
    this.prevPadHealSyr = btnDpadDown;

    out.connected = true;
    out.id = gp.id;
    out.leftX = leftX;
    out.leftY = leftY;
    out.rightX = rightX;
    out.rightY = rightY;
    out.leftMag = leftMag;
    out.rightRawMag = rightRawMag;
    out.shootValue = shootValue;
    out.adsValue = adsValue;
    out.shootHeld = usePad && this.acceptGameInput && this.padShootHeld;
    out.shootJustPressed = usePad && this.acceptGameInput && this.padShootJustPressed;
    out.adsActive =
      usePad &&
      this.acceptGameInput &&
      (this.adsBehavior === 'toggle' ? this.padAdsToggleActive : this.padAdsHeld);
    out.hasMotionInput = leftMag > 0.01 || rightRawMag > 0.01 || confirmNow;
    return out;
  }

  /**
   * Consumes player movement input. Raw PAD left stick values are passed out
   * so caller applies the exact user-configured `leftStickDeadzone`.
   */
  public getMoveInput(out: MoveInputSnapshot): MoveInputSnapshot {
    if (!this.acceptGameInput) {
      out.forward = 0;
      out.right = 0;
      out.jumpJustPressed = false;
      out.crouchHeld = false;
      out.sprintHeld = false;
      this.jumpQueued = false;
      this.padJumpJustPressed = false;
      return out;
    }

    let kbForward = 0;
    let kbRight = 0;
    if (this.moveKeys.has('KeyW')) kbForward += 1;
    if (this.moveKeys.has('KeyS')) kbForward -= 1;
    if (this.moveKeys.has('KeyD')) kbRight += 1;
    if (this.moveKeys.has('KeyA')) kbRight -= 1;

    const kbCrouch =
      this.moveKeys.has('ControlLeft') ||
      this.moveKeys.has('ControlRight') ||
      (!this.buildMode && this.moveKeys.has('KeyC'));
    const kbSprint =
      this.moveKeys.has('ShiftLeft') || this.moveKeys.has('ShiftRight');

    if (this.activeDevice === 'pad' || this.inputDeviceMode === 'pad') {
      const f = -this.padLeftRawY;
      const r = this.padLeftRawX;
      out.forward = Math.abs(kbForward) > 0 ? kbForward : f;
      out.right = Math.abs(kbRight) > 0 ? kbRight : r;
      out.jumpJustPressed = this.padJumpJustPressed || this.jumpQueued;
      out.crouchHeld = this.padCrouchHeld || kbCrouch;
      out.sprintHeld = this.padSprintHeld || kbSprint;
    } else {
      out.forward = kbForward;
      out.right = kbRight;
      out.jumpJustPressed = this.jumpQueued;
      out.crouchHeld = kbCrouch;
      out.sprintHeld = kbSprint;
    }

    this.jumpQueued = false;
    this.padJumpJustPressed = false;
    return out;
  }

  /**
   * Requests Pointer Lock only when using Mouse (never forced in PAD mode).
   */
  public requestPointerLock(): void {
    if (this.activeDevice === 'pad' && this.inputDeviceMode !== 'mouse') return;
    if (this.inputDeviceMode === 'pad') return;
    if (document.pointerLockElement === this.canvas) return;

    const now = performance.now();
    if (now < this.lockCooldownUntil) return;

    try {
      const fn = this.canvas.requestPointerLock as (
        options?: { unadjustedMovement?: boolean },
      ) => Promise<void> | void;

      if (typeof fn !== 'function') return;

      let result: Promise<void> | void;
      try {
        result = fn.call(this.canvas, { unadjustedMovement: true });
      } catch {
        try {
          result = fn.call(this.canvas);
        } catch {
          return;
        }
      }

      if (result && typeof (result as Promise<void>).catch === 'function') {
        (result as Promise<void>).catch((err: unknown) => {
          const name = err && typeof err === 'object' && 'name' in err ? String(err.name) : '';
          if (name === 'NotSupportedError') {
            try {
              const fallback = fn.call(this.canvas);
              if (fallback && typeof (fallback as Promise<void>).catch === 'function') {
                (fallback as Promise<void>).catch(() => {});
              }
            } catch {
              // Ignore fallback error
            }
          }
          if (name === 'SecurityError') {
            this.lockCooldownUntil = performance.now() + 250;
          }
        });
      }
    } catch {
      this.lockCooldownUntil = performance.now() + 250;
    }
  }

  public exitPointerLock(): void {
    if (document.pointerLockElement) {
      try {
        document.exitPointerLock?.();
      } catch {
        // Ignore exit error
      }
    }
    this.isLocked = false;
  }

  public consumeMouseDelta(out: { dx: number; dy: number }): void {
    if (this.inputDeviceMode === 'pad') {
      out.dx = 0;
      out.dy = 0;
      this.pendingDeltaX = 0;
      this.pendingDeltaY = 0;
      return;
    }
    out.dx = this.pendingDeltaX;
    out.dy = this.pendingDeltaY;
    this.pendingDeltaX = 0;
    this.pendingDeltaY = 0;
  }

  public isFiringHeld(): boolean {
    if (!this.acceptGameInput) return false;
    if (this.inputDeviceMode === 'pad') return false;
    return this.leftMouseDown;
  }

  public consumeJustFired(): boolean {
    if (!this.acceptGameInput || this.inputDeviceMode === 'pad') {
      this.justFiredLeft = false;
      return false;
    }
    const fired = this.justFiredLeft;
    this.justFiredLeft = false;
    return fired;
  }

  public consumeLeftJustReleased(): boolean {
    if (!this.acceptGameInput || this.inputDeviceMode === 'pad') {
      this.justReleasedLeft = false;
      return false;
    }
    const rel = this.justReleasedLeft;
    this.justReleasedLeft = false;
    return rel;
  }

  public consumeRightJustPressed(): boolean {
    if (!this.acceptGameInput || this.inputDeviceMode === 'pad') {
      this.justPressedRight = false;
      return false;
    }
    const pressed = this.justPressedRight;
    this.justPressedRight = false;
    return pressed;
  }

  public isAdsActive(): boolean {
    if (!this.acceptGameInput || this.inputDeviceMode === 'pad') return false;
    if (this.adsBehavior === 'toggle') {
      return this.adsToggleActive;
    }
    return this.rightMouseDown;
  }

  private onMouseMove(e: MouseEvent): void {
    if (!this.acceptGameInput) return;
    if (!this.isLocked) return;
    if (this.inputDeviceMode === 'pad') return;

    const dx = e.movementX;
    const dy = e.movementY;

    if (!Number.isFinite(dx) || !Number.isFinite(dy)) return;

    if (
      this.inputDeviceMode === 'auto' &&
      Math.hypot(dx, dy) >= MOUSE_AUTO_SWITCH_DELTA_PX
    ) {
      this.setActiveDevice('mouse');
    }

    if (
      this.spikeProtectionEnabled &&
      (Math.abs(dx) > this.spikeThreshold || Math.abs(dy) > this.spikeThreshold)
    ) {
      this.discardedSpikes += 1;
      return;
    }

    this.pendingDeltaX += dx;
    this.pendingDeltaY += dy;
  }

  private onMouseDown(e: MouseEvent): void {
    this.callbacks.onFirstUserGesture();

    if (!this.acceptGameInput) return;
    if (this.inputDeviceMode === 'pad') return;

    const target = e.target as HTMLElement | null;
    if (
      !this.isLocked &&
      target &&
      target !== this.canvas &&
      target.closest('button, input, select, [role="dialog"]')
    ) {
      return;
    }

    if (this.inputDeviceMode === 'auto') {
      this.setActiveDevice('mouse');
    }

    if (e.button === 0) {
      this.leftMouseDown = true;
      this.justFiredLeft = true;
    } else if (e.button === 2) {
      this.rightMouseDown = true;
      this.justPressedRight = true;
      if (this.adsBehavior === 'toggle') {
        this.adsToggleActive = !this.adsToggleActive;
      }
    }
  }

  private onMouseUp(e: MouseEvent): void {
    if (e.button === 0) {
      if (this.leftMouseDown) {
        this.justReleasedLeft = true;
      }
      this.leftMouseDown = false;
    } else if (e.button === 2) {
      this.rightMouseDown = false;
    }
  }

  private onWheel(e: WheelEvent): void {
    if (!this.acceptGameInput || (!this.duelMode && !this.buildMode) || this.modalOpen) return;
    if (!this.isLocked && this.activeDevice === 'mouse') return;
    if (Math.abs(e.deltaY) >= 4) {
      const now = performance.now();
      if (now - this.lastWheelSwapMs < 160) return;
      this.lastWheelSwapMs = now;
      this.callbacks.onWeaponSwapPressed?.();
    }
  }

  private onKeyDown(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
    if (this.modalOpen) return;

    this.callbacks.onFirstUserGesture();

    if (this.buildMode) {
      const kb = this.buildKeybinds;
      if (this.acceptGameInput && !e.repeat) {
        if (e.code === kb.wall) {
          e.preventDefault();
          this.callbacks.onBuildPiecePressed?.('wall');
          return;
        }
        if (e.code === kb.floor) {
          e.preventDefault();
          this.callbacks.onBuildPiecePressed?.('floor');
          return;
        }
        if (e.code === kb.ramp) {
          e.preventDefault();
          this.callbacks.onBuildPiecePressed?.('ramp');
          return;
        }
        if (e.code === kb.cone) {
          e.preventDefault();
          this.callbacks.onBuildPiecePressed?.('cone');
          return;
        }
        if (e.code === kb.edit) {
          e.preventDefault();
          this.callbacks.onBuildEditPressed?.();
          return;
        }
        if (e.code === kb.toggleCamera) {
          e.preventDefault();
          this.callbacks.onBuildCameraTogglePressed?.();
          return;
        }
        if (e.code === kb.weapon1) {
          e.preventDefault();
          this.callbacks.onBuildWeaponPressed?.(0);
          return;
        }
        if (e.code === kb.weapon2) {
          e.preventDefault();
          this.callbacks.onBuildWeaponPressed?.(1);
          return;
        }
        if (e.code === kb.weapon3) {
          e.preventDefault();
          this.callbacks.onBuildWeaponPressed?.(2);
          return;
        }
        if (e.code === kb.clearBuilds) {
          e.preventDefault();
          this.callbacks.onBuildClearPressed?.();
          return;
        }
        if (e.code === 'KeyR') {
          e.preventDefault();
          this.callbacks.onReloadPressed?.();
          return;
        }
      }
    } else if (this.duelMode) {
      if (e.code === 'Backspace' && this.allowQuickRetry && !e.repeat) {
        e.preventDefault();
        this.callbacks.onRetryPressed();
        return;
      }
      if (e.code === 'KeyR' && this.acceptGameInput && !e.repeat) {
        e.preventDefault();
        this.callbacks.onReloadPressed?.();
        return;
      }
      if (this.acceptGameInput && !e.repeat) {
        if (e.code === 'Digit1') {
          e.preventDefault();
          this.callbacks.onWeaponSwapPressed?.(0);
          return;
        }
        if (e.code === 'Digit2') {
          e.preventDefault();
          this.callbacks.onWeaponSwapPressed?.(1);
          return;
        }
        if (e.code === 'KeyQ') {
          e.preventDefault();
          this.callbacks.onWeaponSwapPressed?.();
          return;
        }
        if (e.code === 'Digit4' || e.code === 'KeyG') {
          e.preventDefault();
          this.callbacks.onHealPressed?.('battery');
          return;
        }
        if (e.code === 'Digit5') {
          e.preventDefault();
          this.callbacks.onHealPressed?.('syringe');
          return;
        }
      }
    } else {
      if (e.code === 'KeyR' && this.allowQuickRetry && !e.repeat) {
        e.preventDefault();
        this.callbacks.onRetryPressed();
        return;
      }
    }

    if ((e.code === 'KeyP' || e.code === 'Escape') && this.acceptGameInput && !e.repeat) {
      e.preventDefault();
      this.callbacks.onPausePressed();
      return;
    }

    if (this.acceptGameInput) {
      if (
        e.code === 'KeyW' ||
        e.code === 'KeyA' ||
        e.code === 'KeyS' ||
        e.code === 'KeyD' ||
        e.code === 'ControlLeft' ||
        e.code === 'ControlRight' ||
        e.code === 'ShiftLeft' ||
        e.code === 'ShiftRight' ||
        (!this.buildMode && e.code === 'KeyC')
      ) {
        // Movement keys intentionally do NOT override active PAD mode (hybrid support)
        this.moveKeys.add(e.code);
        if (e.code === 'ControlLeft' || e.code === 'ControlRight') {
          e.preventDefault();
        }
      } else if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        this.jumpQueued = true;
      }
    }
  }

  private onKeyUp(e: KeyboardEvent): void {
    this.moveKeys.delete(e.code);
  }

  private onContextMenu(e: MouseEvent): void {
    e.preventDefault();
  }

  private onPointerLockChange(): void {
    const locked = document.pointerLockElement === this.canvas;
    const wasLocked = this.isLocked;
    this.isLocked = locked;

    if (!locked && wasLocked) {
      this.lockCooldownUntil = performance.now() + 200;
      this.clearHeldInputs();
    }
    this.callbacks.onPointerLockChange(locked);
  }

  private onPointerLockError(): void {
    this.lockCooldownUntil = performance.now() + 250;
  }

  public dispose(): void {
    window.removeEventListener('mousemove', this.handleMouseMoveBound);
    window.removeEventListener('mousedown', this.handleMouseDownBound);
    window.removeEventListener('mouseup', this.handleMouseUpBound);
    window.removeEventListener('wheel', this.handleWheelBound);
    window.removeEventListener('keydown', this.handleKeyDownBound);
    window.removeEventListener('keyup', this.handleKeyUpBound);
    this.canvas.removeEventListener('contextmenu', this.handleContextMenuBound);
    document.removeEventListener('pointerlockchange', this.handlePointerLockChangeBound);
    document.removeEventListener('pointerlockerror', this.handlePointerLockErrorBound);
    window.removeEventListener('blur', this.handleBlurBound);
    document.removeEventListener('visibilitychange', this.handleVisibilityChangeBound);
    window.removeEventListener('gamepadconnected', this.handleGamepadConnectedBound);
    window.removeEventListener('gamepaddisconnected', this.handleGamepadDisconnectedBound);
  }
}
