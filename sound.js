const preferenceKey = 'dasha-quest-sound';
const volume = 0.22;

// Each note sets its starting pitch, ending pitch, duration and delay in seconds.
const effects = {
  tap: [[495, 390, .045, 0]],
  upgrade: [[523, 523, .10, 0], [659, 659, .12, .08], [784, 784, .16, .16]],
  wrong: [[360, 270, .12, 0], [270, 220, .13, .1]],
  lever: [[240, 110, .12, 0]],
  reel: [[410, 300, .045, 0]],
  jump: [[280, 575, .12, 0]],
  friend: [[660, 660, .09, 0], [880, 880, .12, .07]],
  stomp: [[185, 85, .1, 0]],
  hit: [[270, 115, .18, 0]],
  level: [[440, 440, .12, 0], [587, 587, .12, .1], [740, 740, .2, .2]],
  jackpot: [[523, 523, .12, 0], [659, 659, .12, .1], [784, 784, .12, .2], [1047, 1047, .3, .3]],
  ticket: [[659, 659, .14, 0], [784, 784, .14, .11], [880, 880, .14, .22], [1047, 1047, .3, .34], [523, 523, .3, .34]],
};

let enabled = true;
try {
  enabled = localStorage.getItem(preferenceKey) !== 'off';
} catch {
  // Keep the default if browser storage is unavailable.
}

let context;
let output;
let resuming;
let lastTap = -Infinity;

function unlock() {
  if (!enabled) return;
  const Audio = globalThis.AudioContext ?? globalThis.webkitAudioContext;
  if (!Audio) return;
  try {
    if (!context) {
      context = new Audio();
      output = context.createGain();
      output.gain.value = volume;
      output.connect(context.destination);
    }
    if (context.state !== 'running' && !resuming) {
      resuming = context.resume().catch(() => {}).finally(() => { resuming = undefined; });
    }
  } catch {
    // Audio is optional. The quest remains playable.
  }
}

export function mountSound() {
  const buttons = document.querySelectorAll('[data-sound-toggle]');
  const supported = Boolean(globalThis.AudioContext ?? globalThis.webkitAudioContext);
  const render = () => {
    for (const button of buttons) {
      button.hidden = !supported;
      button.setAttribute('aria-pressed', String(enabled));
      button.textContent = enabled ? 'Звук вкл.' : 'Звук выкл.';
    }
  };

  for (const button of buttons) {
    button.addEventListener('click', () => {
      enabled = !enabled;
      try {
        localStorage.setItem(preferenceKey, enabled ? 'on' : 'off');
      } catch {
        // The switch still works for this session.
      }
      if (output) output.gain.value = enabled ? volume : 0;
      render();
      if (enabled) {
        unlock();
        playSound('reel');
      }
    });
  }
  render();
  if (!supported) return;
  for (const gesture of ['pointerup', 'keydown', 'click']) {
    document.addEventListener(gesture, unlock, { capture: true });
  }
}

export function playSound(name) {
  if (!enabled || document.hidden || !output) return;
  if (context.state !== 'running') {
    resuming?.then(() => {
      if (context.state === 'running') playSound(name);
    });
    return;
  }
  const now = context.currentTime;
  if (name === 'tap') {
    if (now - lastTap < .05) return;
    lastTap = now;
  }
  for (const [from, to, duration, delay] of effects[name]) {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    const start = now + delay;
    const end = start + duration;
    oscillator.type = 'triangle';
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, end);
    envelope.gain.setValueAtTime(.001, start);
    envelope.gain.linearRampToValueAtTime(.34, start + .008);
    envelope.gain.exponentialRampToValueAtTime(.001, end);
    oscillator.connect(envelope);
    envelope.connect(output);
    oscillator.start(start);
    oscillator.stop(end);
    oscillator.onended = () => {
      oscillator.disconnect();
      envelope.disconnect();
    };
  }
}
