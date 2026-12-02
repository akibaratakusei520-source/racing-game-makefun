// CINDER LOOP — input.
// input.js: keyboard state (arrows / WASD to drive, Space to drift,
// P to pause, R to restart, Enter to start) plus the on-screen touch
// buttons the page shows on narrow screens. One object, read each frame.

export function createInput() {
  const keys = new Set();
  const state = {
    throttle: 0,
    brake: 0,
    steer: 0,
    drift: false,
    // Edge-triggered actions, consumed by main.js each frame.
    pressed: new Set(),
  };

  const KEYMAP = {
    ArrowUp: 'up', KeyW: 'up',
    ArrowDown: 'down', KeyS: 'down',
    ArrowLeft: 'left', KeyA: 'left',
    ArrowRight: 'right', KeyD: 'right',
    Space: 'drift',
  };

  function down(e) {
    if (KEYMAP[e.code]) {
      e.preventDefault();
      keys.add(KEYMAP[e.code]);
    }
    if (e.code === 'KeyP') state.pressed.add('pause');
    if (e.code === 'KeyR') state.pressed.add('restart');
    if (e.code === 'Enter') state.pressed.add('start');
    if (e.code === 'KeyM') state.pressed.add('mute');
  }

  function up(e) {
    if (KEYMAP[e.code]) keys.delete(KEYMAP[e.code]);
  }

  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  window.addEventListener('blur', () => keys.clear());

  // Touch buttons: hold to drive. They set the same keys.
  for (const el of document.querySelectorAll('[data-key]')) {
    const name = el.dataset.key;
    const on = (e) => { e.preventDefault(); keys.add(name); };
    const off = (e) => { e.preventDefault(); keys.delete(name); };
    el.addEventListener('pointerdown', on);
    el.addEventListener('pointerup', off);
    el.addEventListener('pointerleave', off);
    el.addEventListener('pointercancel', off);
  }

  state.read = () => {
    const steer = (keys.has('right') ? 1 : 0) - (keys.has('left') ? 1 : 0);
    state.throttle = keys.has('up') ? 1 : 0;
    state.brake = keys.has('down') ? 1 : 0;
    state.steer = steer;
    state.drift = keys.has('drift');
    return state;
  };

  state.consume = (action) => {
    if (state.pressed.has(action)) {
      state.pressed.delete(action);
      return true;
    }
    return false;
  };

  return state;
}
