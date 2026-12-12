// input.js — keyboard (WASD and arrows, held to keep swimming),
// mouse (click a cell to swim there, click panel buttons), and
// touch (swipe to swim, tap like a click). Everything is reported
// to main.js as plain intents; this file knows no game rules.

const KEY_DIRECTIONS = {
  ArrowUp: { dx: 0, dy: -1 },
  ArrowDown: { dx: 0, dy: 1 },
  ArrowLeft: { dx: -1, dy: 0 },
  ArrowRight: { dx: 1, dy: 0 },
  w: { dx: 0, dy: -1 },
  s: { dx: 0, dy: 1 },
  a: { dx: -1, dy: 0 },
  d: { dx: 1, dy: 0 },
};

const KEY_ACTIONS = {
  1: 'difficulty:shallows',
  2: 'difficulty:reef',
  3: 'difficulty:abyss',
  n: 'new-dive',
  r: 'restart',
  m: 'sound',
};

export function attachInput(canvas, handlers) {
  const heldStack = [];

  function heldDirection() {
    return heldStack.length ? heldStack[heldStack.length - 1].dir : null;
  }

  window.addEventListener('keydown', (event) => {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const dir = KEY_DIRECTIONS[key];
    if (dir) {
      event.preventDefault();
      handlers.onGesture();
      if (!event.repeat) {
        heldStack.push({ key, dir });
        handlers.onDirection(dir.dx, dir.dy);
      }
      return;
    }
    const action = KEY_ACTIONS[key];
    if (action && !event.repeat) {
      handlers.onGesture();
      handlers.onAction(action);
    }
  });

  window.addEventListener('keyup', (event) => {
    const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
    const at = heldStack.findIndex((h) => h.key === key);
    if (at !== -1) heldStack.splice(at, 1);
  });

  window.addEventListener('blur', () => {
    heldStack.length = 0;
  });

  function toCanvasPoint(event) {
    const rect = canvas.getBoundingClientRect();
    return {
      x: ((event.clientX - rect.left) / rect.width) * canvas.width,
      y: ((event.clientY - rect.top) / rect.height) * canvas.height,
    };
  }

  let press = null;
  canvas.addEventListener('pointerdown', (event) => {
    handlers.onGesture();
    press = { ...toCanvasPoint(event), at: performance.now() };
    canvas.setPointerCapture(event.pointerId);
  });

  canvas.addEventListener('pointerup', (event) => {
    if (!press) return;
    const up = toCanvasPoint(event);
    const dx = up.x - press.x;
    const dy = up.y - press.y;
    press = null;
    if (Math.hypot(dx, dy) > 30) {
      // A swipe swims one strong stroke in its dominant direction.
      if (Math.abs(dx) > Math.abs(dy)) handlers.onSwipe(Math.sign(dx), 0);
      else handlers.onSwipe(0, Math.sign(dy));
    } else {
      handlers.onTap(up.x, up.y);
    }
  });

  canvas.addEventListener('pointercancel', () => {
    press = null;
  });

  return { heldDirection };
}
