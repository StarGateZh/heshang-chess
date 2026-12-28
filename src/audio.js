/**
 * 小苹果魔法棋 — 零依赖 Web Audio API 合成音效引擎（含蓄力、撞击、欢呼与连环和弦）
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
    amp.gain.exponentialRampToValueAtTime(gain, now + 0.012);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(amp);
    amp.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + duration + 0.025);
  }

  playSelect() {
    this._tone(540, 0.075, { type: 'triangle', gain: 0.09, slideTo: 720 });
  }

  playUndo() {
    this._tone(520, 0.09, { type: 'sine', gain: 0.07, slideTo: 390 });
  }

  playStart() {
    this._tone(440, 0.12, { type: 'triangle', gain: 0.08 });
    this._tone(587.33, 0.16, { type: 'triangle', gain: 0.08, delay: 0.07 });
  }

  playSlide() {
    this._tone(240, 0.16, { type: 'sine', gain: 0.055, slideTo: 390 });
  }

  playPlace() {
    // 温润玉石/木质落子敲击声
    this._tone(205, 0.095, { type: 'triangle', gain: 0.21, slideTo: 92 });
    this._tone(720, 0.05, { type: 'sine', gain: 0.08, slideTo: 420 });
  }

  playLock(waveIndex = 1) {
    // 蓄力锁敌上升音（波次越高越明亮激动）
    const base = 320 + (waveIndex - 1) * 75;
    this._tone(base, 0.24, { type: 'sine', gain: 0.095, slideTo: base * 1.48 });
    this._tone(base * 1.5, 0.2, { type: 'triangle', gain: 0.065, delay: 0.05, slideTo: base * 1.95 });
    if (waveIndex >= 2) {
      this._tone(base * 2, 0.18, { type: 'sine', gain: 0.045, delay: 0.09, slideTo: base * 2.4 });
    }
  }

  playImpact(waveIndex = 1) {
    // 吃子命中打击感 + 轻盈闪耀余韵
    const boost = Math.min(1.4, 1 + (waveIndex - 1) * 0.12);
    this._tone(160 * boost, 0.11, { type: 'sawtooth', gain: 0.07, slideTo: 58 });
    this._tone(245 * boost, 0.09, { type: 'triangle', gain: 0.16, slideTo: 78 });
  }

  playFlip(stepIndex = 0, waveIndex = 1) {
    // 逐枚升调清脆音阶（五声音阶 + 泛音闪烁）
    const pentatonic = [523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66, 1318.5, 1567.98];
    const idx = Math.min(pentatonic.length - 1, stepIndex + (waveIndex - 1) * 2);
    const freq = pentatonic[idx];
    this._tone(freq, 0.26, { type: 'triangle', gain: 0.15 });
    this._tone(freq * 1.5, 0.18, { type: 'sine', gain: 0.07, delay: 0.015 });
    this._tone(freq * 2, 0.15, { type: 'sine', gain: 0.05, delay: 0.03 });
  }

  playChain(waveIndex = 2) {
    // 逐波递进爬升琶音和弦，唤醒多巴胺！
    const root = 440 * Math.pow(1.14, Math.min(waveIndex - 1, 5));
    const ratios = waveIndex >= 3 ? [1, 1.25, 1.5, 1.875, 2] : [1, 1.25, 1.5, 2];
    ratios.forEach((r, i) => {
      this._tone(root * r, 0.44, { type: 'triangle', gain: 0.105, delay: i * 0.042 });
      this._tone(root * r * 2, 0.28, { type: 'sine', gain: 0.04, delay: i * 0.042 + 0.02 });
    });
  }

  playPraise(tier = 1) {
    // 欢呼鼓励音（单波多吃 / 连环收官 / 绝地反击）
    const chord = tier >= 2 ? [587.33, 739.99, 880, 1174.66] : [523.25, 659.25, 783.99, 1046.5];
    chord.forEach((f, i) => {
      this._tone(f, 0.3, { type: 'triangle', gain: 0.09, delay: i * 0.048 });
    });
  }

  playWin() {
    // 盛大凯旋号角 + 晶莹泛音和弦
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((f, i) => {
      this._tone(f, 0.38, { type: 'triangle', gain: 0.16, delay: i * 0.095 });
      this._tone(f * 0.5, 0.42, { type: 'sine', gain: 0.1, delay: i * 0.095 });
    });
    this._tone(1046.5, 0.72, { type: 'sine', gain: 0.14, delay: 0.42 });
    this._tone(1318.5, 0.68, { type: 'triangle', gain: 0.1, delay: 0.48 });
    this._tone(1567.98, 0.65, { type: 'sine', gain: 0.08, delay: 0.56 });
  }

  playDraw() {
    this._tone(440, 0.22, { type: 'sine', gain: 0.1 });
    this._tone(392, 0.3, { type: 'sine', gain: 0.1, delay: 0.18 });
  }

  playBadge() {
    const notes = [659.25, 783.99, 1046.5, 1318.5];
    notes.forEach((f, i) => {
      this._tone(f, 0.28, { type: 'sine', gain: 0.105, delay: i * 0.06 });
    });
  }
}

export const sound = new SoundEngine();
