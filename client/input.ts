type PointerCallbacks = {
  onTouchStart?: (event: PointerEvent) => void;
  onTap?: (event: PointerEvent) => void;
  onLongPress?: (event: PointerEvent) => void;
  onDrag?: (event: PointerEvent, delta: { x: number; y: number }) => void;
};

const LONG_PRESS_MS = 450;
const TAP_MOVE_THRESHOLD_PX = 12;

class Input {
  keys: Record<string, boolean>;
  pointerPosition: { x: number; y: number };
  pointerButtons: Record<number, boolean>;
  pointerBlocked: boolean;
  worldBlocked: boolean;
  private menuBlocked = false;

  private pointerCallbacks: PointerCallbacks;
  private activePointer:
    | {
        id: number;
        x: number;
        y: number;
        lastX: number;
        lastY: number;
        longPressTimer: number;
        longPressed: boolean;
        dragging: boolean;
      }
    | undefined;

  constructor() {
    this.keys = {};
    this.pointerPosition = { x: 0, y: 0 };
    this.pointerButtons = {};
    this.pointerBlocked = false;
    this.worldBlocked = true;
    this.pointerCallbacks = {};

    this.onKeyDown = this.onKeyDown.bind(this);
    this.onKeyUp = this.onKeyUp.bind(this);
    this.onPointerMove = this.onPointerMove.bind(this);
    this.onPointerDown = this.onPointerDown.bind(this);
    this.onPointerUp = this.onPointerUp.bind(this);
    this.onPointerCancel = this.onPointerCancel.bind(this);

    window.addEventListener("keydown", this.onKeyDown);
    window.addEventListener("keyup", this.onKeyUp);
    window.addEventListener("pointermove", this.onPointerMove);
    window.addEventListener("pointerdown", this.onPointerDown);
    window.addEventListener("pointerup", this.onPointerUp);
    window.addEventListener("pointercancel", this.onPointerCancel);
  }

  onKeyDown(event: KeyboardEvent) {
    if (
      event.target instanceof HTMLInputElement ||
      event.target instanceof HTMLTextAreaElement ||
      (event.target instanceof HTMLElement && event.target.isContentEditable)
    )
      return;

    if (this.worldBlocked || this.menuBlocked) return;

    const key = event.key;

    this.keys[key.toLowerCase()] = true;
  }

  onKeyUp(event: KeyboardEvent) {
    this.keys[event.key.toLowerCase()] = false;
  }

  onPointerMove(event: PointerEvent) {
    this.pointerPosition.x = event.clientX;
    this.pointerPosition.y = event.clientY;

    const activePointer = this.activePointer;
    if (!activePointer || activePointer.id !== event.pointerId || this.isPointerBlocked()) {
      return;
    }

    const movedDistance = Math.hypot(
      event.clientX - activePointer.x,
      event.clientY - activePointer.y
    );
    if (movedDistance > TAP_MOVE_THRESHOLD_PX) {
      activePointer.dragging = true;
      window.clearTimeout(activePointer.longPressTimer);
    }

    if (activePointer.dragging) {
      const delta = {
        x: event.clientX - activePointer.lastX,
        y: event.clientY - activePointer.lastY,
      };
      activePointer.lastX = event.clientX;
      activePointer.lastY = event.clientY;
      this.pointerCallbacks.onDrag?.(event, delta);
    }
  }

  onPointerDown(event: PointerEvent) {
    this.pointerPosition.x = event.clientX;
    this.pointerPosition.y = event.clientY;
    this.pointerButtons[event.button] = true;
    if (event.pointerType === "mouse" && event.button === 1 && !this.isPointerBlocked()) {
      event.preventDefault(); // Keep browser autoscroll from taking over the drag.
    }

    window.clearTimeout(this.activePointer?.longPressTimer);
    const activePointer = {
      id: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      lastX: event.clientX,
      lastY: event.clientY,
      longPressTimer: 0,
      longPressed: false,
      dragging: false,
    };

    // Long-press is the touch equivalent of a context click.
    if (event.pointerType === "touch" && event.button === 0 && !this.isPointerBlocked()) {
      this.pointerCallbacks.onTouchStart?.(event);
      activePointer.longPressTimer = window.setTimeout(() => {
        if (this.isPointerBlocked() || this.activePointer?.id !== event.pointerId) {
          return;
        }
        this.activePointer.longPressed = true;
        this.pointerCallbacks.onLongPress?.(event);
      }, LONG_PRESS_MS);
    }

    this.activePointer = activePointer;
  }

  onPointerUp(event: PointerEvent) {
    this.pointerPosition.x = event.clientX;
    this.pointerPosition.y = event.clientY;
    this.pointerButtons[event.button] = false;

    const activePointer = this.activePointer;
    if (!activePointer || activePointer.id !== event.pointerId) {
      return;
    }

    window.clearTimeout(activePointer.longPressTimer);
    this.activePointer = undefined;

    if (
      this.isPointerBlocked() ||
      activePointer.longPressed ||
      activePointer.dragging ||
      event.button !== 0
    ) {
      return;
    }

    const movedDistance = Math.hypot(
      event.clientX - activePointer.x,
      event.clientY - activePointer.y
    );
    if (movedDistance <= TAP_MOVE_THRESHOLD_PX) {
      this.pointerCallbacks.onTap?.(event);
    }
  }

  onPointerCancel(event: PointerEvent) {
    this.pointerButtons[event.button] = false;
    window.clearTimeout(this.activePointer?.longPressTimer);
    this.activePointer = undefined;
  }

  getKey(key: string) {
    return !this.worldBlocked && !this.menuBlocked && this.keys[key.toLowerCase()];
  }

  getPointerPosition() {
    return { ...this.pointerPosition };
  }

  getMousePosition() {
    return this.getPointerPosition();
  }

  getMouseButton(button: number) {
    return this.pointerButtons[button] || false;
  }

  setPointerBlocked(blocked: boolean) {
    this.pointerBlocked = blocked;
  }

  isPointerBlocked() {
    return this.pointerBlocked || this.worldBlocked || this.menuBlocked;
  }

  setMenuBlocked(blocked: boolean) {
    this.menuBlocked = blocked;
    if (blocked) {
      this.keys = {};
      this.pointerButtons = {};
      window.clearTimeout(this.activePointer?.longPressTimer);
      this.activePointer = undefined;
    }
  }

  setWorldBlocked(blocked: boolean) {
    this.worldBlocked = blocked;
    if (blocked) {
      this.keys = {};
      this.pointerButtons = {};
    }
  }

  registerPointerCallbacks(callbacks: PointerCallbacks) {
    this.pointerCallbacks = callbacks;
  }

  registerClickCallback(callback: () => void) {
    this.pointerCallbacks.onTap = callback;
  }

  registerRightClickCallback(callback: (event: MouseEvent) => void) {
    window.addEventListener("contextmenu", (event) => {
      event.preventDefault();
      // Touch uses our own long-press timer and the target captured at touch-down.
      if ((event as PointerEvent).pointerType === "touch") return;
      callback(event);
    });
  }
}

export default Input;
