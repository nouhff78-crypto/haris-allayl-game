class HorrorSoundEngine3D {
  private ctx: AudioContext | null = null;
  private compressor: DynamicsCompressorNode | null = null;
  private masterGain: GainNode | null = null;
  private windGain: GainNode | null = null;
  private ambientNodes: AudioNode[] = [];
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === 'undefined') return null;
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return null;

    if (!this.ctx) {
      this.ctx = new AudioCtx();
      this.compressor = this.ctx.createDynamicsCompressor();
      this.compressor.threshold.setValueAtTime(-12, this.ctx.currentTime);
      this.compressor.knee.setValueAtTime(16, this.ctx.currentTime);
      this.compressor.ratio.setValueAtTime(8, this.ctx.currentTime);
      this.compressor.attack.setValueAtTime(0.004, this.ctx.currentTime);
      this.compressor.release.setValueAtTime(0.2, this.ctx.currentTime);

      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.setValueAtTime(this.muted ? 0 : 0.85, this.ctx.currentTime);

      this.compressor.connect(this.masterGain);
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.buildNoiseBuffer(this.ctx, 2.5);
    }

    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
    return this.ctx;
  }

  private buildNoiseBuffer(ctx: AudioContext, seconds: number): AudioBuffer {
    const length = Math.floor(ctx.sampleRate * seconds);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    let lastOut = 0;
    for (let i = 0; i < length; i++) {
      const white = Math.random() * 2 - 1;
      data[i] = (lastOut + 0.035 * white) / 1.035;
      lastOut = data[i];
      data[i] *= 2.4;
    }
    return buffer;
  }

  public init(): void {
    this.ensureContext();
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.ctx && this.masterGain) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : 0.85, this.ctx.currentTime, 0.04);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  public startNightWind(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor || this.ambientNodes.length > 0) return;
    const now = ctx.currentTime;

    const ambGain = ctx.createGain();
    ambGain.gain.setValueAtTime(0.001, now);
    ambGain.gain.exponentialRampToValueAtTime(0.24, now + 1.4);
    ambGain.connect(this.compressor);
    this.windGain = ambGain;

    // Deep neighborhood electrical transformer hum
    const hum1 = ctx.createOscillator();
    hum1.type = 'sine';
    hum1.frequency.setValueAtTime(50, now);
    const hum2 = ctx.createOscillator();
    hum2.type = 'triangle';
    hum2.frequency.setValueAtTime(51.8, now);
    const humGain = ctx.createGain();
    humGain.gain.setValueAtTime(0.16, now);
    hum1.connect(humGain);
    hum2.connect(humGain);
    humGain.connect(ambGain);
    hum1.start(now);
    hum2.start(now);
    this.ambientNodes.push(hum1, hum2, humGain);

    // Eerie night wind with gust modulation
    if (this.noiseBuffer) {
      const wind = ctx.createBufferSource();
      wind.buffer = this.noiseBuffer;
      wind.loop = true;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(310, now);
      filter.Q.setValueAtTime(2.2, now);

      const lfo = ctx.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.setValueAtTime(0.18, now);
      const lfoGain = ctx.createGain();
      lfoGain.gain.setValueAtTime(140, now);
      lfo.connect(lfoGain);
      lfoGain.connect(filter.frequency);

      const nGain = ctx.createGain();
      nGain.gain.setValueAtTime(0.32, now);

      wind.connect(filter);
      filter.connect(nGain);
      nGain.connect(ambGain);

      wind.start(now);
      lfo.start(now);
      this.ambientNodes.push(wind, filter, lfo, lfoGain, nGain);
    }
  }

  public stopNightWind(): void {
    if (!this.ctx || !this.windGain) return;
    const now = this.ctx.currentTime;
    try {
      this.windGain.gain.setTargetAtTime(0.0001, now, 0.15);
    } catch {
      // ignore teardown errors
    }
    const list = [...this.ambientNodes];
    this.ambientNodes = [];
    this.windGain = null;
    window.setTimeout(() => {
      for (const n of list) {
        try {
          if ('stop' in n && typeof (n as OscillatorNode).stop === 'function') {
            (n as OscillatorNode).stop();
          }
          n.disconnect();
        } catch {
          // ignore
        }
      }
    }, 300);
  }

  public playFootstep(sprinting: boolean, indoor: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    const now = ctx.currentTime;

    // Low heel thud
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    const baseFreq = indoor ? 115 : 88;
    osc.frequency.setValueAtTime(baseFreq + Math.random() * 18, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.07);

    const g = ctx.createGain();
    g.gain.setValueAtTime(sprinting ? 0.22 : 0.13, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.08);

    osc.connect(g);
    g.connect(this.compressor);
    osc.start(now);
    osc.stop(now + 0.09);

    // Subtle grit scuff for asphalt/tiles
    if (this.noiseBuffer) {
      const grit = ctx.createBufferSource();
      grit.buffer = this.noiseBuffer;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(indoor ? 1100 : 750, now);
      filter.Q.setValueAtTime(1.6, now);

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(sprinting ? 0.11 : 0.06, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.055);

      grit.connect(filter);
      filter.connect(ng);
      ng.connect(this.compressor);
      grit.start(now, Math.random() * 1.2, 0.06);
    }
  }

  public playFlashlightClick(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    const now = ctx.currentTime;

    [0, 0.025].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'square';
      osc.frequency.setValueAtTime(i === 0 ? 1150 : 1480, now + offset);
      osc.frequency.exponentialRampToValueAtTime(340, now + offset + 0.02);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.09, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.022);

      osc.connect(g);
      g.connect(this.compressor!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.025);
    });
  }

  public playDoorClank(locked: boolean): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    const now = ctx.currentTime;

    // Heavy iron door thud
    const sub = ctx.createOscillator();
    sub.type = 'sine';
    sub.frequency.setValueAtTime(locked ? 140 : 110, now);
    sub.frequency.exponentialRampToValueAtTime(32, now + 0.18);

    const subGain = ctx.createGain();
    subGain.gain.setValueAtTime(0.42, now);
    subGain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    sub.connect(subGain);
    subGain.connect(this.compressor);
    sub.start(now);
    sub.stop(now + 0.22);

    // Metallic bolt clank
    [0.03, 0.11].forEach((offset, i) => {
      const clank = ctx.createOscillator();
      clank.type = 'sawtooth';
      clank.frequency.setValueAtTime(locked ? (i === 0 ? 520 : 680) : 360, now + offset);
      clank.frequency.exponentialRampToValueAtTime(175, now + offset + 0.08);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(980, now + offset);
      bp.Q.setValueAtTime(4.5, now + offset);

      const cg = ctx.createGain();
      cg.gain.setValueAtTime(0.24, now + offset);
      cg.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.1);

      clank.connect(bp);
      bp.connect(cg);
      cg.connect(this.compressor!);
      clank.start(now + offset);
      clank.stop(now + offset + 0.11);
    });
  }

  public playDoorKnock(proximityVolume: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    const now = ctx.currentTime;
    const vol = Math.max(0.06, Math.min(0.55, proximityVolume));

    // Three eerie hollow wooden knocks
    [0, 0.17, 0.34].forEach((offset) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(195 + Math.random() * 20, now + offset);
      osc.frequency.exponentialRampToValueAtTime(72, now + offset + 0.085);

      const g = ctx.createGain();
      g.gain.setValueAtTime(vol, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.1);

      osc.connect(g);
      g.connect(this.compressor!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.11);
    });
  }

  public playPowerOutage(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(260, now);
    osc.frequency.exponentialRampToValueAtTime(32, now + 0.72);

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(900, now);
    lp.frequency.exponentialRampToValueAtTime(95, now + 0.72);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.32, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.75);

    osc.connect(lp);
    lp.connect(g);
    g.connect(this.compressor);
    osc.start(now);
    osc.stop(now + 0.78);
  }

  public playPowerRestore(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    const now = ctx.currentTime;

    const osc = ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(90, now);
    osc.frequency.exponentialRampToValueAtTime(320, now + 0.25);

    const g = ctx.createGain();
    g.gain.setValueAtTime(0.26, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

    osc.connect(g);
    g.connect(this.compressor);
    osc.start(now);
    osc.stop(now + 0.36);
  }

  public playBouchkaraAlert(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    const now = ctx.currentTime;

    [380, 405, 590].forEach((f) => {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, now);
      osc.frequency.linearRampToValueAtTime(f * 1.15, now + 0.35);

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1250, now);
      bp.Q.setValueAtTime(2.5, now);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.45);

      osc.connect(bp);
      bp.connect(g);
      g.connect(this.compressor!);
      osc.start(now);
      osc.stop(now + 0.48);
    });
  }

  public playHeartbeat(intensity: number): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    const now = ctx.currentTime;
    const vol = 0.16 + Math.min(0.32, intensity * 0.28);

    [0, 0.15].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(i === 0 ? 68 : 52, now + offset);
      osc.frequency.exponentialRampToValueAtTime(28, now + offset + 0.12);

      const g = ctx.createGain();
      g.gain.setValueAtTime(i === 0 ? vol : vol * 0.72, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.14);

      osc.connect(g);
      g.connect(this.compressor!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.15);
    });
  }

  public playDoorBang(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    const now = ctx.currentTime;

    [0, 0.24].forEach((offset, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(i === 0 ? 110 : 88, now + offset);
      osc.frequency.exponentialRampToValueAtTime(26, now + offset + 0.22);

      const g = ctx.createGain();
      g.gain.setValueAtTime(i === 0 ? 0.55 : 0.36, now + offset);
      g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.24);

      osc.connect(g);
      g.connect(this.compressor!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.25);
    });
  }

  public playJumpscare(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    const now = ctx.currentTime;

    [280, 410, 615, 890, 1280].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = i % 2 === 0 ? 'sawtooth' : 'square';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.linearRampToValueAtTime(freq * 1.2, now + 0.14);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.6, now + 0.88);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.24, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.92);

      osc.connect(g);
      g.connect(this.compressor!);
      osc.start(now);
      osc.stop(now + 0.95);
    });

    if (this.noiseBuffer) {
      const n = ctx.createBufferSource();
      n.buffer = this.noiseBuffer;

      const bp = ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(1150, now);
      bp.Q.setValueAtTime(0.7, now);

      const ng = ctx.createGain();
      ng.gain.setValueAtTime(0.68, now);
      ng.gain.exponentialRampToValueAtTime(0.001, now + 0.9);

      n.connect(bp);
      bp.connect(ng);
      ng.connect(this.compressor);
      n.start(now);
      n.stop(now + 0.92);
    }
  }

  public playVictoryChime(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.compressor) return;
    const now = ctx.currentTime;

    [261.63, 329.63, 392.0, 523.25].forEach((freq, i) => {
      const osc = ctx.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.11);

      const g = ctx.createGain();
      g.gain.setValueAtTime(0.001, now + i * 0.11);
      g.gain.linearRampToValueAtTime(0.16, now + i * 0.11 + 0.05);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.11 + 1.4);

      osc.connect(g);
      g.connect(this.compressor!);
      osc.start(now + i * 0.11);
      osc.stop(now + i * 0.11 + 1.45);
    });
  }
}

export const soundEngine = new HorrorSoundEngine3D();
