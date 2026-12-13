// Keyboard, mouse and touch, unified into intents the main loop consumes:
// fly a direction, jump, hint, pause, restart, begin. Holding a direction
// repeats with a gentle ramp; clicking a corridor walks the bee there along
// the shortest path; swiping flies that way; long-press keeps flying.

const KEY_DIRS = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowRight: 'right', KeyD: 'right',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
};

export function createInput(canvas, handlers) {
  const held = new Set();
  let repeatAt = 0;
  let press = null; // {x, y, at, longFired}

  const onKeyDown = (e) => {
    if (e.repeat) { if (KEY_DIRS[e.code]) e.preventDefault(); return; }
    const dir = KEY_DIRS[e.code];
    if (dir) {
      e.preventDefault();
      held.add(dir);
      handlers.fly(dir);
      repeatAt = performance.now() + 260;
    } else if (e.code === 'Space') { e.preventDefault(); handlers.jumpOrBegin(); }
    else if (e.code === 'Enter') handlers.begin();
    else if (e.code === 'KeyH') handlers.hint();
    else if (e.code === 'KeyP' || e.code === 'Escape') handlers.pause();
    else if (e.code === 'KeyR') handlers.restart();
    else if (e.code === 'KeyM') handlers.mute();
    else if (e.code === 'KeyG') handlers.gardens();
    else if (e.code === 'KeyV') handlers.zoom();
    else if (e.code === 'KeyT') handlers.iso();
    else if (e.code === 'Tab') { e.preventDefault(); handlers.cycleMode(); }
    else if (e.code.startsWith('Digit')) handlers.modeKey(Number(e.code.slice(5)));
  };
  const onKeyUp = (e) => {
    const dir = KEY_DIRS[e.code];
    if (dir) held.delete(dir);
  };

  const toCanvas = (e) => {
    const rect = canvas.getBoundingClientRect();
    return {
      x: (e.clientX - rect.left) * (canvas.width / rect.width),
      y: (e.clientY - rect.top) * (canvas.height / rect.height),
    };
  };
  const onPointerDown = (e) => {
    const p = toCanvas(e);
    press = { ...p, at: performance.now(), longFired: false };
    handlers.unlockAudio();
  };
  const onPointerUp = (e) => {
    if (!press) return;
    const p = toCanvas(e);
    const dx = p.x - press.x, dy = p.y - press.y;
    const dist = Math.hypot(dx, dy);
    const heldMs = performance.now() - press.at;
    if (dist > 36) {
      handlers.fly(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : (dy > 0 ? 'down' : 'up'));
    } else if (!press.longFired && heldMs < 450) {
      handlers.tap(p.x, p.y);
    }
    press = null;
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  canvas.addEventListener('pointerdown', onPointerDown);
  canvas.addEventListener('pointerup', onPointerUp);

  return {
    /** Called each frame: held-key repeats and long-press flight. */
    poll(now) {
      if (held.size && now >= repeatAt) {
        handlers.fly([...held].at(-1));
        repeatAt = now + 130;
      }
      if (press && !press.longFired && now - press.at > 450) {
        press.longFired = true;
        handlers.longPress(press.x, press.y);
      }
    },
  };
}
