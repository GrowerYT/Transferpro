import type { AudioSettings, RoomZone, WorkspaceMode } from './types';

class RetailAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private ambienceGain: GainNode | null = null;
  private effectsGain: GainNode | null = null;
  private ambienceStarted = false;
  private duckFactor = 1.0;

  private settings: AudioSettings = {
    muted: false,
    master: 80,
    ambience: 55,
    effects: 85,
  };

  private visibilityBound = false;

  public getSettings(): AudioSettings {
    return { ...this.settings };
  }

  public applySettings(next: AudioSettings): void {
    this.settings = {
      muted: Boolean(next.muted),
      master: Math.max(0, Math.min(100, Math.round(next.master))),
      ambience: Math.max(0, Math.min(100, Math.round(next.ambience))),
      effects: Math.max(0, Math.min(100, Math.round(next.effects))),
    };
    this.syncGains(0.08);
  }

  public isMuted(): boolean {
    return this.settings.muted;
  }

  public toggleMute(): boolean {
    this.settings.muted = !this.settings.muted;
    this.syncGains(0.06);
    return this.settings.muted;
  }

  /**
   * Smoothly ducks store ambience by -9 dB (0.35 linear gain) over 250ms in Build/Store modes.
   */
  public setWorkspaceMode(mode: WorkspaceMode): void {
    this.duckFactor = mode === 'floor' ? 1.0 : 0.35;
    this.syncGains(0.25);
  }

  public unlockFromGesture(): void {
    this.ensureContext();
  }

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();

      this.masterGain = this.ctx.createGain();
      this.ambienceGain = this.ctx.createGain();
      this.effectsGain = this.ctx.createGain();

      this.ambienceGain.connect(this.masterGain);
      this.effectsGain.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);

      this.syncGains(0.02);
      this.startStoreAmbience();
      this.bindVisibilityHandler();
    }

    if (this.ctx.state === 'suspended' && !document.hidden) {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  private bindVisibilityHandler(): void {
    if (this.visibilityBound || typeof document === 'undefined') return;
    this.visibilityBound = true;
    document.addEventListener('visibilitychange', () => {
      if (!this.ctx) return;
      if (document.hidden) {
        this.ctx.suspend().catch(() => {});
      } else if (!this.settings.muted) {
        this.ctx.resume().catch(() => {});
      }
    });
  }

  private syncGains(rampSec: number): void {
    if (!this.ctx || !this.masterGain || !this.ambienceGain || !this.effectsGain) return;
    const now = this.ctx.currentTime;
    const targetMaster = this.settings.muted ? 0.0001 : Math.max(0.0001, this.settings.master / 100);
    const targetAmb = Math.max(0.0001, (this.settings.ambience / 100) * 0.14 * this.duckFactor);
    const targetFx = Math.max(0.0001, this.settings.effects / 100);

    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(targetMaster, now, Math.max(0.015, rampSec / 3));
    this.ambienceGain.gain.cancelScheduledValues(now);
    this.ambienceGain.gain.setTargetAtTime(targetAmb, now, Math.max(0.015, rampSec / 3));
    this.effectsGain.gain.cancelScheduledValues(now);
    this.effectsGain.gain.setTargetAtTime(targetFx, now, Math.max(0.015, rampSec / 3));
  }

  private startStoreAmbience(): void {
    if (this.ambienceStarted || !this.ctx || !this.ambienceGain) return;
    this.ambienceStarted = true;

    // Gentle filtered pink-noise room tone (~260Hz warm HVAC/store murmur)
    const sampleRate = this.ctx.sampleRate;
    const bufferSize = sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, bufferSize, sampleRate);
    const data = buffer.getChannelData(0);
    let b0 = 0;
    let b1 = 0;
    let b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      data[i] = (b0 + b1 + b2 + white * 0.01) * 0.25;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;

    noise.connect(filter);
    filter.connect(this.ambienceGain);
    noise.start();
  }

  private getFxOut(): { ctx: AudioContext; out: GainNode } | null {
    if (this.settings.muted || this.settings.effects <= 0 || this.settings.master <= 0) return null;
    const ctx = this.ensureContext();
    if (!ctx || !this.effectsGain) return null;
    return { ctx, out: this.effectsGain };
  }

  public playFootstep(zone: RoomZone): void {
    const fx = this.getFxOut();
    if (!fx) return;
    const { ctx, out } = fx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    const baseFreq = zone === 'storage' ? 420 : 180;
    osc.frequency.setValueAtTime(baseFreq, now);
    osc.frequency.exponentialRampToValueAtTime(baseFreq * 0.45, now + 0.045);
    gain.gain.setValueAtTime(0.032, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.06);
  }

  public playSaleChime(): void {
    const fx = this.getFxOut();
    if (!fx) return;
    const { ctx, out } = fx;
    const now = ctx.currentTime;

    // Crisp 2400Hz scanner beep followed by warm brass chime
    const beep = ctx.createOscillator();
    const beepGain = ctx.createGain();
    beep.type = 'sine';
    beep.frequency.setValueAtTime(2400, now);
    beepGain.gain.setValueAtTime(0.045, now);
    beepGain.gain.exponentialRampToValueAtTime(0.001, now + 0.055);
    beep.connect(beepGain);
    beepGain.connect(out);
    beep.start(now);
    beep.stop(now + 0.06);

    const notes = [880, 1174.66];
    notes.forEach((freq, i) => {
      const t = now + 0.065 + i * 0.065;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.085, t + 0.015);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.24);
    });
  }

  public playRestockPop(): void {
    const fx = this.getFxOut();
    if (!fx) return;
    const { ctx, out } = fx;
    const now = ctx.currentTime;
    const notes = [330, 440, 554.37];
    notes.forEach((freq, i) => {
      const t = now + i * 0.04;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.05, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.11);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.12);
    });
  }

  public playDoorCue(isEntrance = false): void {
    const fx = this.getFxOut();
    if (!fx) return;
    const { ctx, out } = fx;
    const now = ctx.currentTime;
    if (isEntrance) {
      [659.25, 523.25].forEach((freq, i) => {
        const t = now + i * 0.09;
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, t);
        gain.gain.setValueAtTime(0.035, t);
        gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
        osc.connect(gain);
        gain.connect(out);
        osc.start(t);
        osc.stop(t + 0.2);
      });
    } else {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(240, now);
      osc.frequency.exponentialRampToValueAtTime(140, now + 0.07);
      gain.gain.setValueAtTime(0.04, now);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
      osc.connect(gain);
      gain.connect(out);
      osc.start(now);
      osc.stop(now + 0.09);
    }
  }

  public playDeliveryChime(): void {
    const fx = this.getFxOut();
    if (!fx) return;
    const { ctx, out } = fx;
    const now = ctx.currentTime;
    [440, 554.37, 659.25].forEach((freq, i) => {
      const t = now + i * 0.075;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.06, t);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.27);
    });
  }

  public playPlaceThump(): void {
    const fx = this.getFxOut();
    if (!fx) return;
    const { ctx, out } = fx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(175, now);
    osc.frequency.exponentialRampToValueAtTime(75, now + 0.09);
    gain.gain.setValueAtTime(0.11, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.13);
  }

  public playBuildInvalid(): void {
    const fx = this.getFxOut();
    if (!fx) return;
    const { ctx, out } = fx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(145, now);
    osc.frequency.linearRampToValueAtTime(110, now + 0.09);
    gain.gain.setValueAtTime(0.04, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.11);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.12);
  }

  public playDayComplete(): void {
    const fx = this.getFxOut();
    if (!fx) return;
    const { ctx, out } = fx;
    const now = ctx.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((freq, i) => {
      const t = now + i * 0.08;
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, t);
      gain.gain.setValueAtTime(0.001, t);
      gain.gain.exponentialRampToValueAtTime(0.065, t + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, t + 0.38);
      osc.connect(gain);
      gain.connect(out);
      osc.start(t);
      osc.stop(t + 0.42);
    });
  }

  public playTap(): void {
    const fx = this.getFxOut();
    if (!fx) return;
    const { ctx, out } = fx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(620, now);
    gain.gain.setValueAtTime(0.032, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.045);
    osc.connect(gain);
    gain.connect(out);
    osc.start(now);
    osc.stop(now + 0.05);
  }
}

export const retailAudio = new RetailAudioEngine();
