import type { EmoteType } from '../types';

/**
 * 100% Procedural Web Audio API Retro-Arcane Synthesizer.
 * Every trigger applies subtle pitch/filter jitter so combat stays crisp and organic.
 */
export class SoundEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private musicGain: GainNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  public muted = false;
  public sfxVolume = 0.75;
  public musicEnabled = false;

  private musicInterval: number | null = null;
  private musicStep = 0;

  private ensureContext(): AudioContext | null {
    if (this.muted || typeof window === 'undefined') return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.sfxVolume;
        this.masterGain.connect(this.ctx.destination);

        this.musicGain = this.ctx.createGain();
        this.musicGain.gain.value = 0.16;
        this.musicGain.connect(this.masterGain);

        // Pre-generate 1.5s white noise buffer
        const len = Math.floor(this.ctx.sampleRate * 1.5);
        this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
        const data = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < len; i++) {
          data[i] = Math.random() * 2 - 1;
        }
      } catch {
        return null;
      }
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
    return this.ctx;
  }

  public unlock(): void {
    this.ensureContext();
    if (this.musicEnabled) {
      this.startMusicLoop();
    }
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : this.sfxVolume, this.ctx.currentTime, 0.02);
    }
    if (muted) {
      this.stopMusicLoop();
    } else if (this.musicEnabled) {
      this.startMusicLoop();
    }
  }

  public setVolume(vol: number): void {
    this.sfxVolume = Math.max(0, Math.min(1, vol));
    if (this.masterGain && this.ctx && !this.muted) {
      this.masterGain.gain.setTargetAtTime(this.sfxVolume, this.ctx.currentTime, 0.02);
    }
  }

  public setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    if (enabled && !this.muted) {
      this.ensureContext();
      this.startMusicLoop();
    } else {
      this.stopMusicLoop();
    }
  }

  public pauseMusic(): void {
    this.stopMusicLoop();
  }

  public resumeMusic(): void {
    if (this.musicEnabled && !this.muted) {
      this.startMusicLoop();
    }
  }

  private jitter(base: number, pct = 0.08): number {
    return base * (1 + (Math.random() * 2 - 1) * pct);
  }

  private playTone(
    type: OscillatorType,
    startFreq: number,
    endFreq: number,
    duration: number,
    gainVal: number,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const g = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, startFreq), now);
    if (endFreq !== startFreq) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), now + duration);
    }
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gainVal, now + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    osc.connect(g);
    g.connect(this.masterGain);
    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  private playNoise(
    duration: number,
    filterType: BiquadFilterType,
    startCutoff: number,
    endCutoff: number,
    gainVal: number,
    delay = 0
  ): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain || !this.noiseBuffer) return;
    const now = ctx.currentTime + delay;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(startCutoff, now);
    if (endCutoff !== startCutoff) {
      filter.frequency.exponentialRampToValueAtTime(Math.max(40, endCutoff), now + duration);
    }
    const g = ctx.createGain();
    g.gain.setValueAtTime(gainVal, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + duration);
    src.connect(filter);
    filter.connect(g);
    g.connect(this.masterGain);
    src.start(now);
    src.stop(now + duration + 0.02);
  }

  public playArcaneBolt(): void {
    this.playTone('triangle', this.jitter(760), this.jitter(290), 0.09, 0.14);
    this.playTone('sine', this.jitter(1180), this.jitter(520), 0.06, 0.08);
  }

  public playFireballCast(): void {
    this.playNoise(0.22, 'bandpass', this.jitter(620), 220, 0.2);
    this.playTone('sawtooth', this.jitter(210), 75, 0.19, 0.16);
  }

  public playExplosion(scale = 1.0): void {
    const dur = 0.28 + scale * 0.24;
    this.playNoise(dur, 'lowpass', this.jitter(950), 90, Math.min(0.45, 0.28 * scale));
    this.playTone('sine', this.jitter(135), 28, dur * 0.85, Math.min(0.45, 0.32 * scale));
    this.playTone('square', this.jitter(78), 24, dur * 0.45, Math.min(0.18, 0.12 * scale));
  }

  public playGrappleClink(): void {
    this.playTone('square', this.jitter(1420), this.jitter(1960), 0.05, 0.14);
    this.playTone('triangle', this.jitter(820), 540, 0.09, 0.12, 0.02);
  }

  public playGrappleZip(): void {
    this.playTone('sawtooth', this.jitter(240), this.jitter(560), 0.12, 0.09);
  }

  public playBlackHole(): void {
    this.playTone('sine', this.jitter(92), 44, 0.48, 0.24);
    this.playTone('triangle', this.jitter(184), 68, 0.45, 0.14);
    this.playNoise(0.35, 'bandpass', 300, 120, 0.12);
  }

  public playGaleCannon(): void {
    this.playNoise(0.28, 'bandpass', this.jitter(1400), 340, 0.3);
    this.playTone('sine', this.jitter(320), 110, 0.22, 0.14);
  }

  public playChainLightning(): void {
    this.playNoise(0.18, 'highpass', 1800, 620, 0.22);
    this.playTone('sawtooth', this.jitter(1480), 420, 0.12, 0.18);
    this.playTone('square', this.jitter(920), 2100, 0.08, 0.14, 0.03);
  }

  public playFrostFreeze(): void {
    this.playTone('sine', this.jitter(1320), this.jitter(1980), 0.14, 0.14);
    this.playTone('triangle', this.jitter(1760), this.jitter(2420), 0.18, 0.12, 0.04);
  }

  public playSawblade(bounce = false): void {
    if (bounce) {
      this.playTone('sawtooth', this.jitter(880), this.jitter(1320), 0.07, 0.14);
    } else {
      this.playTone('sawtooth', this.jitter(340), this.jitter(620), 0.15, 0.16);
      this.playNoise(0.12, 'highpass', 1400, 2200, 0.1);
    }
  }

  public playBlinkSwap(): void {
    this.playTone('sine', this.jitter(420), this.jitter(1440), 0.13, 0.18);
    this.playTone('triangle', this.jitter(1120), this.jitter(380), 0.14, 0.14, 0.05);
  }

  public playMeteor(): void {
    this.playTone('sawtooth', this.jitter(480), 90, 0.45, 0.18);
    this.playNoise(0.42, 'lowpass', 1100, 240, 0.22);
  }

  public playParry(): void {
    // Heroic golden bell chime!
    this.playTone('triangle', 880, 1320, 0.16, 0.24);
    this.playTone('sine', 1760, 2640, 0.24, 0.2, 0.02);
    this.playTone('square', 660, 990, 0.09, 0.12);
  }

  public playJump(): void {
    this.playTone('triangle', this.jitter(220), this.jitter(440), 0.09, 0.12);
  }

  public playLand(heavy = false): void {
    this.playNoise(heavy ? 0.09 : 0.05, 'lowpass', 360, 110, heavy ? 0.14 : 0.07);
  }

  public playDash(): void {
    this.playNoise(0.11, 'bandpass', 1200, 420, 0.15);
    this.playTone('triangle', this.jitter(340), this.jitter(680), 0.08, 0.1);
  }

  public playAcidSplash(): void {
    this.playNoise(0.28, 'highpass', 900, 2600, 0.22);
    this.playTone('sine', this.jitter(280), 110, 0.16, 0.14);
  }

  public playPickup(rare = false): void {
    const notes = rare ? [523, 659, 784, 1046] : [440, 587, 784];
    notes.forEach((n, idx) => {
      this.playTone('triangle', n, n * 1.02, 0.12, 0.16, idx * 0.055);
    });
  }

  public playHit(): void {
    this.playTone('square', this.jitter(190), 80, 0.08, 0.18);
    this.playNoise(0.06, 'bandpass', 700, 260, 0.14);
  }

  public playKo(): void {
    this.playTone('sawtooth', 360, 72, 0.34, 0.24);
    this.playNoise(0.24, 'lowpass', 820, 140, 0.2);
  }

  public playEmote(emote: EmoteType): void {
    if (emote === 'coffee') {
      this.playTone('sine', 520, 680, 0.07, 0.13);
      this.playTone('sine', 680, 880, 0.09, 0.13, 0.07);
    } else if (emote === 'skull') {
      this.playTone('square', 280, 180, 0.09, 0.12);
      this.playTone('square', 180, 120, 0.14, 0.12, 0.08);
    } else if (emote === 'confused') {
      this.playTone('triangle', 380, 620, 0.12, 0.14);
      this.playTone('triangle', 460, 740, 0.11, 0.12, 0.09);
    } else {
      // laugh chirp
      this.playTone('square', 640, 760, 0.05, 0.1);
      this.playTone('square', 720, 860, 0.05, 0.1, 0.06);
      this.playTone('square', 820, 960, 0.07, 0.1, 0.12);
    }
  }

  public playSuddenDeath(): void {
    const seq = [220, 207, 196, 165];
    seq.forEach((f, idx) => {
      this.playTone('sawtooth', f, f * 0.96, 0.22, 0.2, idx * 0.14);
    });
  }

  public playRoundWin(): void {
    const seq = [392, 494, 587, 784];
    seq.forEach((f, idx) => {
      this.playTone('triangle', f, f, 0.18, 0.2, idx * 0.09);
    });
  }

  private startMusicLoop(): void {
    if (this.musicInterval !== null || typeof window === 'undefined') return;
    // Dark arcane minor-key chiptune battle ostinato (136 BPM -> ~110ms 16th note)
    const bassLine = [110, 110, 130.8, 110, 146.8, 130.8, 98, 103.8];
    const leadLine = [440, 0, 523.2, 587.3, 659.2, 0, 587.3, 523.2, 440, 0, 392, 440, 493.8, 0, 440, 329.6];

    this.musicInterval = window.setInterval(() => {
      if (this.muted || !this.musicEnabled) return;
      const ctx = this.ensureContext();
      if (!ctx || !this.musicGain || ctx.state !== 'running') return;

      const now = ctx.currentTime;
      const step = this.musicStep++;

      // Pulsing bass on every other step
      if (step % 2 === 0) {
        const freq = bassLine[(step >> 1) % bassLine.length];
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        g.gain.setValueAtTime(0.24, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
        osc.connect(g);
        g.connect(this.musicGain);
        osc.start(now);
        osc.stop(now + 0.19);
      }

      // Arcane arpeggio lead
      const leadFreq = leadLine[step % leadLine.length];
      if (leadFreq > 0) {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'square';
        osc.frequency.setValueAtTime(leadFreq, now);
        g.gain.setValueAtTime(0.08, now);
        g.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
        osc.connect(g);
        g.connect(this.musicGain);
        osc.start(now);
        osc.stop(now + 0.11);
      }
    }, 118);
  }

  private stopMusicLoop(): void {
    if (this.musicInterval !== null && typeof window !== 'undefined') {
      window.clearInterval(this.musicInterval);
      this.musicInterval = null;
    }
  }

  public destroy(): void {
    this.stopMusicLoop();
    if (this.ctx) {
      this.ctx.close().catch(() => {});
      this.ctx = null;
    }
  }
}
