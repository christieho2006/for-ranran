const AudioContextClass = globalThis.AudioContext || globalThis.webkitAudioContext;

const CHORDS = [
  [130.81, 196.0, 261.63, 329.63, 440.0],
  [110.0, 164.81, 261.63, 329.63, 493.88],
  [87.31, 174.61, 220.0, 261.63, 329.63],
  [98.0, 146.83, 246.94, 293.66, 329.63],
];

const CHIME_NOTES = {
  open: 783.99,
  card: 659.25,
  lit: 880.0,
  close: 523.25,
  heart: 987.77,
  secret: 1174.66,
};

const LIT_SCALE = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];

/**
 * A tiny generative soundscape built with Web Audio oscillators. Nothing is
 * fetched or autoplayed; the visitor explicitly switches it on with the sound
 * button, after which quiet waltz-like chords and chimes drift behind the stars.
 */
export class StarAudio {
  constructor({ onChange = () => {} } = {}) {
    this.onChange = onChange;
    this.enabled = false;
    this.context = null;
    this.master = null;
    this.chordTimer = 0;
    this.chordIndex = 0;
    this.suspendTimer = 0;
  }

  async toggle() {
    if (this.enabled) {
      this.disable();
      return false;
    }
    return this.enable();
  }

  async enable() {
    if (!AudioContextClass) {
      this.onChange(false, new Error('当前浏览器不支持 Web Audio'));
      return false;
    }
    try {
      this.context ??= new AudioContextClass();
      if (this.context.state !== 'running') await this.context.resume();
      if (!this.master) {
        this.master = this.context.createGain();
        this.master.gain.value = 0.0001;
        this.master.connect(this.context.destination);
      }
      this.master.gain.cancelScheduledValues(this.context.currentTime);
      this.master.gain.setTargetAtTime(0.62, this.context.currentTime, 0.8);
      this.enabled = true;
      this.chordIndex = 0;
      this.#playChord();
      this.chordTimer = window.setTimeout(() => this.#nextChord(), 6800);
      this.onChange(true);
      return true;
    } catch (error) {
      this.enabled = false;
      this.onChange(false, error);
      return false;
    }
  }

  disable() {
    this.enabled = false;
    window.clearTimeout(this.chordTimer);
    if (this.master && this.context) {
      const now = this.context.currentTime;
      this.master.gain.cancelScheduledValues(now);
      this.master.gain.setTargetAtTime(0.0001, now, 0.35);
    }
    this.onChange(false);
  }

  #nextChord() {
    if (!this.enabled) return;
    this.chordIndex = (this.chordIndex + 1) % CHORDS.length;
    this.#playChord();
    this.chordTimer = window.setTimeout(() => this.#nextChord(), 6800);
  }

  #playChord() {
    if (!this.enabled || !this.context || !this.master) return;
    const ctx = this.context;
    const start = ctx.currentTime + 0.04;
    const notes = CHORDS[this.chordIndex];
    const duration = 7.0;

    notes.forEach((frequency, index) => {
      const oscillator = ctx.createOscillator();
      const gain = ctx.createGain();
      oscillator.type = index === 0 ? 'sine' : 'triangle';
      oscillator.frequency.value = frequency;
      oscillator.detune.value = (index % 2 === 0 ? -1 : 1) * 3.5;
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(index === 0 ? 0.048 : 0.028, start + 1.9);
      gain.gain.setValueAtTime(index === 0 ? 0.048 : 0.028, start + 4.4);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
      gain.connect(this.master);
      oscillator.connect(gain);
      oscillator.start(start);
      oscillator.stop(start + duration + 0.1);
    });

    // One or two far-away bell notes make the pad feel like a night sky.
    for (let i = 0; i < 2; i += 1) {
      const bell = notes[3 + (i % 2)] * 2;
      this.#tone(bell, start + 0.8 + i * 2.4, 0.68, 0.011);
    }
  }

  #tone(frequency, start, duration, volume) {
    if (!this.context || !this.master) return;
    const ctx = this.context;
    const oscillator = ctx.createOscillator();
    const gain = ctx.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.setValueAtTime(frequency, start);
    oscillator.frequency.exponentialRampToValueAtTime(frequency * 1.002, start + duration);
    gain.gain.setValueAtTime(0.0001, start);
    gain.gain.exponentialRampToValueAtTime(volume, start + 0.04);
    gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    gain.connect(this.master);
    oscillator.connect(gain);
    oscillator.start(start);
    oscillator.stop(start + duration + 0.05);
  }

  chime(kind = 'card', step = 0) {
    if (!this.enabled || !this.context) return;
    const frequency = kind === 'lit'
      ? LIT_SCALE[((Math.max(1, step) - 1) % LIT_SCALE.length + LIT_SCALE.length) % LIT_SCALE.length]
      : CHIME_NOTES[kind] ?? CHIME_NOTES.card;
    const now = this.context.currentTime + 0.01;
    this.#tone(frequency, now, 0.95, 0.04);
    this.#tone(frequency * 1.5, now + 0.09, 0.72, 0.023);
    if (kind === 'heart' || kind === 'secret') {
      this.#tone(frequency * 1.25, now + 0.17, 0.82, 0.025);
      this.#tone(frequency * 1.5, now + 0.28, 0.64, 0.019);
    }
  }

  destroy() {
    this.disable();
    window.clearTimeout(this.chordTimer);
    window.clearTimeout(this.suspendTimer);
    this.context?.close?.();
    this.context = null;
    this.master = null;
  }
}
