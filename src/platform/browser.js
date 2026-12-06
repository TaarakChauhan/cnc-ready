import { $, TESTING } from './dom.js';
import { decodeSave } from '../core/save.js';

const Save = {
  key: 'cnc-ready-v1',
  read() {
    if (TESTING) return null;
    try {
      return decodeSave(localStorage.getItem(this.key));
    } catch (err) {
      return null;
    }
  },
  write(game) {
    if (TESTING || !game) return;
    try { localStorage.setItem(this.key, JSON.stringify(game.exportState())); } catch (err) { /* private mode */ }
  },
  clear() {
    try { localStorage.removeItem(this.key); } catch (err) { /* private mode */ }
  }
};

// ---------------------------------------------------------------------------
// Input. Joystick up is +forward, which is the camera's flattened look direction.
// ---------------------------------------------------------------------------
const Input = {
  keys: {},
  joyX: 0,
  joyY: 0,
  force: null,
  pointer: null,
  soundWanted: true
};
const TOUCH = matchMedia('(pointer: coarse)').matches;
function bindInput() {
  window.addEventListener('keydown', (e) => {
    Input.keys[e.code] = true;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'].includes(e.code)) e.preventDefault();
    if (!e.repeat && e.code === 'KeyU') $('btn-up').click();
    if (!e.repeat && e.code === 'KeyP') $('btn-line').click();
    if (e.code === 'Escape') {
      if ($('modal').classList.contains('show')) $('modal-no').click();
      else if (!$('line-sheet').hidden) $('btn-line-close').click();
      else $('btn-close').click();
    }
  });
  window.addEventListener('keyup', (e) => { Input.keys[e.code] = false; });
  window.addEventListener('blur', () => { Input.keys = {}; Input.pointer = null; });
  const joy = $('joy');
  const knob = $('knob');
  const joyState = { id: null, cx: 0, cy: 0 };
  function setKnob(dx, dy) {
    const max = 46;
    const len = Math.hypot(dx, dy) || 1;
    const k = Math.min(1, max / len);
    knob.style.transform = 'translate(' + (dx * k) + 'px,' + (dy * k) + 'px)';
    Input.joyX = (dx * k) / max;
    Input.joyY = -(dy * k) / max;
  }
  joy.addEventListener('pointerdown', (e) => {
    joyState.id = e.pointerId;
    joyState.cx = e.clientX;
    joyState.cy = e.clientY;
    joy.setPointerCapture(e.pointerId);
    setKnob(0, 0);
  });
  joy.addEventListener('pointermove', (e) => {
    if (e.pointerId !== joyState.id) return;
    setKnob(e.clientX - joyState.cx, e.clientY - joyState.cy);
  });
  function endJoy(e) {
    if (e.pointerId !== joyState.id) return;
    joyState.id = null;
    Input.joyX = 0;
    Input.joyY = 0;
    knob.style.transform = 'translate(0px,0px)';
  }
  joy.addEventListener('pointerup', endJoy);
  joy.addEventListener('pointercancel', endJoy);
  window.addEventListener('contextmenu', (e) => e.preventDefault());
}
function readMove() {
  if (Input.force) return { x: Input.force.x, y: Input.force.y };
  let x = Input.joyX;
  let y = Input.joyY;
  if (Input.keys.KeyD || Input.keys.ArrowRight) x += 1;
  if (Input.keys.KeyA || Input.keys.ArrowLeft) x -= 1;
  if (Input.keys.KeyW || Input.keys.ArrowUp) y += 1;
  if (Input.keys.KeyS || Input.keys.ArrowDown) y -= 1;
  const len = Math.hypot(x, y);
  if (len > 1) { x /= len; y /= len; }
  return { x, y };
}

// ---------------------------------------------------------------------------
// Tiny synthesized SFX. No external audio files. Starts after a gesture.
// ---------------------------------------------------------------------------
const Sfx = {
  ctx: null,
  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  },
  clamp() {
    this.tone(126, 0.066, 'triangle', 0.07);
  },
  metalTap() {
    this.tone(728, 0.10, 'triangle', 0.052);
    this.tone(1110, 0.045, 'sine', 0.034);
  },
  tone(freq, dur, type, gain) {
    if (TESTING || !Input.soundWanted) return;
    const ctx = this.ensure();
    if (!ctx) return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type || 'sine';
    osc.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(gain || 0.05, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(ctx.destination);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  },
  pickup() { this.tone(720, 0.07, 'triangle', 0.04); },
  drop() { this.tone(420, 0.06, 'sine', 0.04); },
  cash() { this.tone(880, 0.08, 'square', 0.03); this.tone(1320, 0.12, 'square', 0.02); },
  unlock() { [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => this.tone(f, 0.12, 'triangle', 0.05), i * 70)); },
  bad() { this.tone(180, 0.18, 'sawtooth', 0.03); }
};

// ---------------------------------------------------------------------------
// Item meshes. Front of every carried stack is cosmetic; items have no heading.
// ---------------------------------------------------------------------------

export { Save, Input, TOUCH, bindInput, readMove, Sfx };
