/**
 * 和尚棋 — 零依赖 Web Audio API 合成音效引擎
 */

class SoundEngine {
  constructor() {
    this.ctx = null;
    this.muted = false;
  }

  unlock() {
    if (this.muted) return;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) {
        this.ctx = new AudioCtx();
      }
    }
    if (this.ctx && this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  setMuted(muted) {
    this.muted = Boolean(muted);
  }

  isMuted() {
    return this.muted;
  }

  _ready() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return false;
    return true;
  }

  _tone(freq, duration, { type = 'sine', gain = 0.14, delay = 0, slideTo = null } = {}) {
    if (!this._ready()) return;
    const now = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (slideTo !== null) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(40, slideTo), now + duration);
    }
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.exponentialRampToValueAtTime(gain, now + 0.015);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(amp);
    amp.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playSelect() {
    this._tone(520, 0.08, { type: 'triangle', gain: 0.09, slideTo: 660 });
  }

  playSlide() {
    this._tone(240, 0.14, { type: 'sine', gain: 0.05, slideTo: 360 });
  }

  playPlace() {
    // 温润木质落子敲击声
    this._tone(190, 0.09, { type: 'triangle', gain: 0.2, slideTo: 95 });
    this._tone(680, 0.045, { type: 'sine', gain: 0.08, slideTo: 420 });
  }

  playLock(waveIndex = 1) {
    const base = 360 + (waveIndex - 1) * 55;
    this._tone(base, 0.16, { type: 'sine', gain: 0.09, slideTo: base * 1.18 });
    this._tone(base * 1.5, 0.14, { type: 'triangle', gain: 0.05, delay: 0.05 });
  }

  playFlip(stepIndex = 0, waveIndex = 1) {
    // 逐枚升调清脆音阶（五声音阶）
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];
    const idx = Math.min(pentatonic.length - 1, stepIndex + (waveIndex - 1));
    const freq = pentatonic[idx];
    this._tone(freq, 0.2, { type: 'triangle', gain: 0.14 });
    this._tone(freq * 2, 0.12, { type: 'sine', gain: 0.05, delay: 0.015 });
  }

  playChain(waveIndex = 2) {
    const root = 440 * Math.pow(1.12, Math.min(waveIndex - 1, 5));
    const ratios = waveIndex >= 3 ? [1, 1.25, 1.5, 2] : [1, 1.25, 1.5];
    ratios.forEach((r, i) => {
      this._tone(root * r, 0.36, { type: 'triangle', gain: 0.09, delay: i * 0.045 });
    });
  }

  playWin() {
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this._tone(f, 0.32, { type: 'triangle', gain: 0.14, delay: i * 0.1 });
    });
    this._tone(1046.5, 0.55, { type: 'sine', gain: 0.11, delay: 0.42 });
  }

  playDraw() {
    this._tone(440, 0.22, { type: 'sine', gain: 0.1 });
    this._tone(392, 0.3, { type: 'sine', gain: 0.1, delay: 0.18 });
  }

  playBadge() {
    const notes = [659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => {
      this._tone(f, 0.24, { type: 'sine', gain: 0.09, delay: i * 0.065 });
    });
  }
}

export const sound = new SoundEngine();
