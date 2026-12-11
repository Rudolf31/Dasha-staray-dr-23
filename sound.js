const preferenceKey = 'dasha-quest-sound';
const volume = 0.22;
const musicUrl = new URL('./assets/party-loop.mp3', import.meta.url);

// Each note sets its starting pitch, ending pitch, duration and delay in seconds, plus optional waveform and gain.
const effects = {
  tap: [[495, 390, .045, 0]],
  upgrade: [[523, 523, .10, 0], [659, 659, .12, .08], [784, 784, .16, .16]],
  wrong: [[360, 270, .12, 0], [270, 220, .13, .1]],
  lever: [[125, 65, .10, 0, 'triangle', .4], [490, 205, .035, .018, 'square', .09]],
  reelSpin: [[290, 145, .026, 0, 'square', .065], [115, 95, .045, .009, 'triangle', .17]],
  reelStop: [[154, 72, .086, 0, 'triangle', .40], [820, 440, .035, .005, 'square', .075]],
  reel: [[410, 300, .045, 0]],
  jump: [[280, 575, .12, 0]],
  friend: [[660, 660, .09, 0], [880, 880, .12, .07]],
  stomp: [[185, 85, .1, 0]],
  hit: [[270, 115, .18, 0]],
  level: [[440, 440, .12, 0], [587, 587, .12, .1], [740, 740, .2, .2]],
  jackpot: [[784, 784, .14, .085, 'sine'], [1047, 1047, .16, .18, 'sine'], [1319, 1319, .18, .27, 'sine'], [1568, 1568, .26, .36, 'sine'], [2093, 2093, .19, .39, 'sine', .12]],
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

let musicOutput;
let musicBuffer;
let musicLoad;
let musicSource;
let musicOffset = 0;
let musicStarted = 0;

function syncMusic() {
  if (!context) return;
  if (!enabled || document.hidden) {
    if (musicSource) {
      musicOffset = (musicOffset + context.currentTime - musicStarted) % musicBuffer.duration;
      musicSource.stop();
      musicSource.disconnect();
      musicSource = undefined;
    }
    return;
  }
  if (context.state !== 'running' || musicSource) return;
  if (!musicBuffer) {
    musicLoad ??= fetch(musicUrl)
      .then(response => {
        if (!response.ok) throw new Error('Music unavailable');
        return response.arrayBuffer();
      })
      .then(bytes => context.decodeAudioData(bytes))
      .then(buffer => {
        musicBuffer = buffer;
        syncMusic();
      })
      .catch(() => {});
    return;
  }

  musicSource = context.createBufferSource();
  musicSource.buffer = musicBuffer;
  musicSource.loop = true;
  musicSource.connect(musicOutput);
  musicStarted = context.currentTime;
  musicSource.start(musicStarted, musicOffset);
}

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
      musicOutput = context.createGain();
      musicOutput.gain.value = 0.19;
      musicOutput.connect(output);
      context.addEventListener('statechange', syncMusic);
    }
    if (context.state !== 'running' && !resuming) {
      resuming = context.resume().then(syncMusic).catch(() => {}).finally(() => { resuming = undefined; });
    }
    syncMusic();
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
      } else {
        syncMusic();
      }
    });
  }
  render();
  if (!supported) return;
  document.addEventListener('visibilitychange', syncMusic);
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
  for (const [from, to, duration, delay, waveform = 'triangle', gain = .34] of effects[name]) {
    const oscillator = context.createOscillator();
    const envelope = context.createGain();
    const start = now + delay;
    const end = start + duration;
    oscillator.type = waveform;
    oscillator.frequency.setValueAtTime(from, start);
    oscillator.frequency.exponentialRampToValueAtTime(to, end);
    envelope.gain.setValueAtTime(.001, start);
    envelope.gain.linearRampToValueAtTime(gain, start + .008);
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
