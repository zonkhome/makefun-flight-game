// input.js — keyboard, mouse and touch, normalised into one stick state the
// flight model understands: pitch and roll in [-1, 1] (positive pitch =
// pull back = climb, the way a real stick works), plus throttle changes.

export function createInput(canvas) {
  const keys = new Set();
  const state = {
    pitch: 0,
    roll: 0,
    throttleDelta: 0,
    anyKey: false,
    pointerActive: false,
  };
  let pointerX = 0.5; // 0..1 across the canvas
  let pointerY = 0.5; // 0..1 down the canvas
  let touchThrottle = 0; // -1..1 from the on-screen throttle zones

  window.addEventListener('keydown', (e) => {
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    keys.add(e.code);
    state.anyKey = true;
  });
  window.addEventListener('keyup', (e) => keys.delete(e.code));
  window.addEventListener('blur', () => keys.clear());

  canvas.addEventListener('pointermove', (e) => {
    const r = canvas.getBoundingClientRect();
    pointerX = (e.clientX - r.left) / r.width;
    pointerY = (e.clientY - r.top) / r.height;
  });
  canvas.addEventListener('pointerdown', (e) => {
    state.pointerActive = true;
    state.anyKey = true;
    canvas.setPointerCapture?.(e.pointerId);
    const r = canvas.getBoundingClientRect();
    pointerX = (e.clientX - r.left) / r.width;
    pointerY = (e.clientY - r.top) / r.height;
    // Touch throttle zones: bottom-left corner raises, bottom-right lowers.
    if (e.pointerType === 'touch') {
      if (pointerX < 0.22 && pointerY > 0.72) touchThrottle = 1;
      else if (pointerX > 0.78 && pointerY > 0.72) touchThrottle = -1;
    }
  });
  const release = () => {
    state.pointerActive = false;
    touchThrottle = 0;
  };
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  canvas.addEventListener('wheel', (e) => {
    e.preventDefault();
    state.throttleDelta += e.deltaY < 0 ? 2.4 : -2.4;
  }, { passive: false });

  /** Sample the controls for this frame. Mouse steering applies while the
   *  pointer is held down; the keyboard always works. */
  function sample() {
    let pitch = 0;
    let roll = 0;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) roll -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) roll += 1;
    if (keys.has('ArrowDown') || keys.has('KeyS')) pitch += 1; // pull
    if (keys.has('ArrowUp') || keys.has('KeyW')) pitch -= 1; // push
    if (state.pointerActive) {
      roll += (pointerX - 0.5) * 2.2;
      pitch += (pointerY - 0.5) * 2.2; // drag down to climb, like a stick
    }
    let throttleDelta = touchThrottle * 1.4;
    if (keys.has('ShiftLeft') || keys.has('ShiftRight') || keys.has('KeyR')) throttleDelta += 1.4;
    if (keys.has('ControlLeft') || keys.has('KeyF')) throttleDelta -= 1.4;
    if (keys.has('PageUp')) throttleDelta += 1.4;
    if (keys.has('PageDown')) throttleDelta -= 1.4;
    throttleDelta += state.throttleDelta;
    state.throttleDelta = 0;
    state.pitch = Math.max(-1, Math.min(1, pitch));
    state.roll = Math.max(-1, Math.min(1, roll));
    state.throttleDeltaOut = throttleDelta;
    return state;
  }

  return { sample, state, keys };
}
