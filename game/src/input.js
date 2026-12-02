// Keyboard and mouse input. The game reads the keyboard every frame;
// clicks are delivered to the race module as {x, y} canvas coordinates
// so menus are mouse-driven too.

import { KEYS } from './config.js';

export function makeInput(canvas) {
  const keys = new Set();
  const input = {
    keys,
    // Edge-triggered presses, queued on keydown: a quick tap must survive
    // even if its keyup lands before the next animation frame.
    pressed: [],
    // Latest click in canvas CSS pixels, consumed by the game loop.
    clicks: [],
    // Mouse position in canvas CSS pixels (for hover highlights).
    mouse: { x: -1, y: -1 },
  };

  function code(e) {
    return e.code;
  }

  window.addEventListener('keydown', (e) => {
    // Don't scroll the page with arrows / space while playing.
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) {
      e.preventDefault();
    }
    if (!e.repeat) {
      keys.add(code(e));
      input.pressed.push(code(e));
    }
  });
  window.addEventListener('keyup', (e) => keys.delete(code(e)));
  window.addEventListener('blur', () => keys.clear());

  function toCanvas(e) {
    const rect = canvas.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }
  canvas.addEventListener('click', (e) => input.clicks.push(toCanvas(e)));
  canvas.addEventListener('mousemove', (e) => {
    const p = toCanvas(e);
    input.mouse.x = p.x;
    input.mouse.y = p.y;
  });

  return input;
}

// Driving input for one frame from the current key set.
export function driveInput(input) {
  const has = (list) => list.some((c) => input.keys.has(c));
  return {
    throttle: has(KEYS.up) ? 1 : 0,
    brake: has(KEYS.down) ? 1 : 0,
    steer: (has(KEYS.left) ? -1 : 0) + (has(KEYS.right) ? 1 : 0),
    handbrake: input.keys.has('Space'),
  };
}

// Edge-triggered key presses, consumed by the game loop each frame.
export function consumePress(input, codeName) {
  const i = input.pressed.indexOf(codeName);
  if (i === -1) return false;
  input.pressed.splice(i, 1);
  return true;
}
