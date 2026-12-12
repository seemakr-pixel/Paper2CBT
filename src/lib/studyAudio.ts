export type StudySoundPreset = 'off' | 'brown' | 'rain' | 'library' | 'lofi';

export const STUDY_SOUND_PRESETS: Array<{
  id: StudySoundPreset;
  label: string;
  tagline: string;
}> = [
  { id: 'off', label: 'Muted', tagline: 'Pure silence' },
  { id: 'brown', label: 'Brown Noise', tagline: 'Deep bass focus veil' },
  { id: 'rain', label: 'Rain Mood', tagline: 'Soft window rain patter' },
  { id: 'library', label: 'Library Hum', tagline: 'Quiet study hall warmth' },
  { id: 'lofi', label: 'Lo-Fi Chords', tagline: 'Gentle midnight synth pad' },
];

export class StudyAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private cleanupFns: Array<() => void> = [];
  private activePreset: StudySoundPreset = 'off';

  private ensureContext(): AudioContext | null {
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return null;
      if (!this.ctx) {
        this.ctx = new AudioCtx();
      }
      if (this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => undefined);
      }
      return this.ctx;
    } catch {
      return null;
    }
  }

  public stop(): void {
    this.activePreset = 'off';
    for (const fn of this.cleanupFns) {
      try {
        fn();
      } catch {
        // ignore cleanup errors
      }
    }
    this.cleanupFns = [];
    if (this.masterGain) {
      try {
        this.masterGain.disconnect();
      } catch {
        // ignore
      }
      this.masterGain = null;
    }
  }

  public setVolume(volume01: number): void {
    if (!this.masterGain || !this.ctx) return;
    const clamped = Math.max(0.02, Math.min(1, volume01));
    this.masterGain.gain.setTargetAtTime(clamped, this.ctx.currentTime, 0.08);
  }

  public start(preset: StudySoundPreset, volume01 = 0.6): void {
    this.stop();
    if (preset === 'off') return;

    const ctx = this.ensureContext();
    if (!ctx) return;

    this.activePreset = preset;
    const master = ctx.createGain();
    master.gain.setValueAtTime(0.001, ctx.currentTime);
    master.gain.setTargetAtTime(Math.max(0.02, Math.min(1, volume01)), ctx.currentTime, 0.25);
    master.connect(ctx.destination);
    this.masterGain = master;

    if (preset === 'brown') {
      this.startNoiseLayer(ctx, master, { mode: 'brown', cutoffHz: 320, level: 0.24 });
    } else if (preset === 'rain') {
      this.startNoiseLayer(ctx, master, { mode: 'pink', cutoffHz: 1850, level: 0.14 });
      this.startNoiseLayer(ctx, master, { mode: 'brown', cutoffHz: 420, level: 0.12 });
    } else if (preset === 'library') {
      this.startNoiseLayer(ctx, master, { mode: 'pink', cutoffHz: 680, level: 0.09 });
      this.startWarmDrone(ctx, master, [110, 164.81], 0.018);
    } else if (preset === 'lofi') {
      this.startNoiseLayer(ctx, master, { mode: 'pink', cutoffHz: 900, level: 0.035 });
      this.startLoFiProgression(ctx, master);
    }
  }

  public getPreset(): StudySoundPreset {
    return this.activePreset;
  }

  private startNoiseLayer(
    ctx: AudioContext,
    dest: AudioNode,
    opts: { mode: 'brown' | 'pink'; cutoffHz: number; level: number }
  ): void {
    const bufferSize = ctx.sampleRate * 3;
    const buffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const output = buffer.getChannelData(0);

    if (opts.mode === 'brown') {
      let lastOut = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        output[i] = (lastOut + 0.02 * white) / 1.02;
        lastOut = output[i];
        output[i] *= opts.level * 1.9;
      }
    } else {
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99765 * b0 + white * 0.099046;
        b1 = 0.963 * b1 + white * 0.2965164;
        b2 = 0.57 * b2 + white * 1.0526913;
        output[i] = (b0 + b1 + b2 + white * 0.1848) * 0.08 * opts.level;
      }
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = opts.cutoffHz;

    source.connect(filter);
    filter.connect(dest);
    source.start();

    this.cleanupFns.push(() => {
      source.stop();
      source.disconnect();
      filter.disconnect();
    });
  }

  private startWarmDrone(
    ctx: AudioContext,
    dest: AudioNode,
    freqs: number[],
    gainPerOsc: number
  ): void {
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 380;
    filter.connect(dest);

    const oscs: OscillatorNode[] = [];
    for (const f of freqs) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = f;
      g.gain.value = gainPerOsc;
      osc.connect(g);
      g.connect(filter);
      osc.start();
      oscs.push(osc);
    }

    this.cleanupFns.push(() => {
      for (const o of oscs) {
        o.stop();
        o.disconnect();
      }
      filter.disconnect();
    });
  }

  private startLoFiProgression(ctx: AudioContext, dest: AudioNode): void {
    // Soft Maj7/Min7 nocturnal study chords (Dm9 -> G13 -> Cmaj9 -> A7sus)
    const chords: number[][] = [
      [293.66, 349.23, 440.0, 523.25],
      [196.0, 293.66, 349.23, 440.0],
      [261.63, 329.63, 392.0, 493.88],
      [220.0, 293.66, 392.0, 493.88],
    ];

    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 780;
    filter.connect(dest);

    let step = 0;
    let disposed = false;

    const triggerChord = () => {
      if (disposed || !this.ctx) return;
      const chord = chords[step % chords.length];
      step++;
      const now = ctx.currentTime;
      const duration = 3.9;

      for (const freq of chord) {
        const osc = ctx.createOscillator();
        const env = ctx.createGain();
        osc.type = 'triangle';
        osc.frequency.setValueAtTime(freq, now);
        osc.detune.setValueAtTime((Math.random() - 0.5) * 8, now);

        env.gain.setValueAtTime(0.0001, now);
        env.gain.linearRampToValueAtTime(0.032, now + 0.45);
        env.gain.exponentialRampToValueAtTime(0.018, now + duration - 0.6);
        env.gain.linearRampToValueAtTime(0.0001, now + duration);

        osc.connect(env);
        env.connect(filter);
        osc.start(now);
        osc.stop(now + duration + 0.05);
      }
    };

    triggerChord();
    const intervalId = window.setInterval(triggerChord, 3800);

    this.cleanupFns.push(() => {
      disposed = true;
      window.clearInterval(intervalId);
      filter.disconnect();
    });
  }
}
