// Procedural Web Audio API tactical sound synthesizer (zero external audio files).

export class TacticalAudio {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private masterGain: GainNode | null = null;
  private muted = false;
  private volume = 0.72;

  public unlock(): void {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);
      this.noiseBuffer = this.createNoiseBuffer(1.4);
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume();
    }
  }

  public setMuted(mute: boolean): void {
    this.muted = mute;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(mute ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  public setVolume(v: number): void {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(this.muted ? 0 : this.volume, this.ctx.currentTime, 0.02);
    }
  }

  public isMuted(): boolean {
    return this.muted;
  }

  private createNoiseBuffer(duration: number): AudioBuffer {
    const ctx = this.ctx!;
    const length = Math.floor(ctx.sampleRate * duration);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  public playGunshot(isUnderground = false, lowAmmo = false): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // 1. Sharp crack transient (bandpass noise)
    const crack = this.ctx.createBufferSource();
    crack.buffer = this.noiseBuffer;
    const crackFilter = this.ctx.createBiquadFilter();
    crackFilter.type = 'bandpass';
    crackFilter.frequency.setValueAtTime((isUnderground ? 1900 : 1650) + (Math.random() - 0.5) * 180, now);
    crackFilter.Q.value = isUnderground ? 0.95 : 0.75;
    const crackGain = this.ctx.createGain();
    crackGain.gain.setValueAtTime(isUnderground ? 1.0 : 0.95, now);
    crackGain.gain.exponentialRampToValueAtTime(0.001, now + 0.095);
    crack.connect(crackFilter).connect(crackGain).connect(this.masterGain);
    crack.start(now);
    crack.stop(now + 0.12);

    // 2. Low chest punch
    const punch = this.ctx.createOscillator();
    punch.type = 'triangle';
    punch.frequency.setValueAtTime(isUnderground ? 160 : 145, now);
    punch.frequency.exponentialRampToValueAtTime(36, now + 0.12);
    const punchGain = this.ctx.createGain();
    punchGain.gain.setValueAtTime(0.88, now);
    punchGain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    punch.connect(punchGain).connect(this.masterGain);
    punch.start(now);
    punch.stop(now + 0.15);

    // 3. Reverb echo tail (longer metallic tunnel slapback underground!)
    const tail = this.ctx.createBufferSource();
    tail.buffer = this.noiseBuffer;
    const tailFilter = this.ctx.createBiquadFilter();
    tailFilter.type = isUnderground ? 'bandpass' : 'lowpass';
    tailFilter.frequency.setValueAtTime(isUnderground ? 1150 : 920, now);
    tailFilter.frequency.exponentialRampToValueAtTime(isUnderground ? 260 : 220, now + (isUnderground ? 0.68 : 0.42));
    if (isUnderground) tailFilter.Q.value = 0.7;
    const tailGain = this.ctx.createGain();
    tailGain.gain.setValueAtTime(isUnderground ? 0.36 : 0.24, now + 0.03);
    tailGain.gain.exponentialRampToValueAtTime(0.001, now + (isUnderground ? 0.72 : 0.44));
    tail.connect(tailFilter).connect(tailGain).connect(this.masterGain);
    tail.start(now);
    tail.stop(now + (isUnderground ? 0.74 : 0.46));

    // Subtle secondary concrete wall slapback underground
    if (isUnderground) {
      const slap = this.ctx.createBufferSource();
      slap.buffer = this.noiseBuffer;
      const sf = this.ctx.createBiquadFilter();
      sf.type = 'lowpass';
      sf.frequency.setValueAtTime(780, now + 0.16);
      sf.frequency.exponentialRampToValueAtTime(210, now + 0.56);
      const sg = this.ctx.createGain();
      sg.gain.setValueAtTime(0.18, now + 0.16);
      sg.gain.exponentialRampToValueAtTime(0.001, now + 0.58);
      slap.connect(sf).connect(sg).connect(this.masterGain);
      slap.start(now + 0.16);
      slap.stop(now + 0.6);
    }

    // Subtle metallic empty-mag resonance tail when ammo is running low (last 6 rounds)
    if (lowAmmo) {
      const ping = this.ctx.createOscillator();
      ping.type = 'triangle';
      ping.frequency.setValueAtTime(1420 + Math.random() * 180, now + 0.015);
      ping.frequency.exponentialRampToValueAtTime(840, now + 0.11);
      const pg = this.ctx.createGain();
      pg.gain.setValueAtTime(0.085, now + 0.015);
      pg.gain.exponentialRampToValueAtTime(0.001, now + 0.12);
      ping.connect(pg).connect(this.masterGain);
      ping.start(now + 0.015);
      ping.stop(now + 0.13);
    }
  }

  public playSuppressedShot(isUnderground = false): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    // Crisp baffled gas puff
    const puff = this.ctx.createBufferSource();
    puff.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1350 + (Math.random() - 0.5) * 140, now);
    filter.Q.value = 1.6;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.46, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.085);
    puff.connect(filter).connect(gain).connect(this.masterGain);
    puff.start(now);
    puff.stop(now + 0.095);

    // Sub-sonic slide clack
    const thump = this.ctx.createOscillator();
    thump.type = 'triangle';
    thump.frequency.setValueAtTime(290, now);
    thump.frequency.exponentialRampToValueAtTime(85, now + 0.065);
    const tGain = this.ctx.createGain();
    tGain.gain.setValueAtTime(0.32, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.072);
    thump.connect(tGain).connect(this.masterGain);
    thump.start(now);
    thump.stop(now + 0.08);

    // Faint tunnel air slap
    if (isUnderground) {
      const echo = this.ctx.createBufferSource();
      echo.buffer = this.noiseBuffer;
      const ef = this.ctx.createBiquadFilter();
      ef.type = 'lowpass';
      ef.frequency.setValueAtTime(640, now + 0.08);
      const eg = this.ctx.createGain();
      eg.gain.setValueAtTime(0.08, now + 0.08);
      eg.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      echo.connect(ef).connect(eg).connect(this.masterGain);
      echo.start(now + 0.08);
      echo.stop(now + 0.32);
    }
  }

  public playKnifeSwing(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const whoosh = this.ctx.createBufferSource();
    whoosh.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(420, now);
    filter.frequency.exponentialRampToValueAtTime(1750, now + 0.09);
    filter.frequency.exponentialRampToValueAtTime(340, now + 0.19);
    filter.Q.value = 1.4;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.38, now + 0.06);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.21);
    whoosh.connect(filter).connect(gain).connect(this.masterGain);
    whoosh.start(now);
    whoosh.stop(now + 0.22);
  }

  public playArmorBreak(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    // Ceramic shatter crunch
    const shatter = this.ctx.createBufferSource();
    shatter.buffer = this.noiseBuffer;
    const sf = this.ctx.createBiquadFilter();
    sf.type = 'highpass';
    sf.frequency.setValueAtTime(2200, now);
    const sg = this.ctx.createGain();
    sg.gain.setValueAtTime(0.55, now);
    sg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    shatter.connect(sf).connect(sg).connect(this.masterGain);
    shatter.start(now);
    shatter.stop(now + 0.3);

    // Sharp falling plate pings
    [3200, 2640, 1980].forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + i * 0.025);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.62, now + i * 0.025 + 0.14);
      const g = this.ctx!.createGain();
      g.gain.setValueAtTime(0.16, now + i * 0.025);
      g.gain.exponentialRampToValueAtTime(0.001, now + i * 0.025 + 0.15);
      osc.connect(g).connect(this.masterGain!);
      osc.start(now + i * 0.025);
      osc.stop(now + i * 0.025 + 0.16);
    });
  }

  public playImpactSound(material: 'concrete' | 'metal' | 'wood' | 'target'): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    if (material === 'metal') {
      // High-pitched ricochet ping
      const ping = this.ctx.createOscillator();
      ping.type = 'sine';
      ping.frequency.setValueAtTime(3400 + Math.random() * 1100, now);
      ping.frequency.exponentialRampToValueAtTime(1650 + Math.random() * 400, now + 0.16);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.13, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
      ping.connect(g).connect(this.masterGain);
      ping.start(now);
      ping.stop(now + 0.19);
    } else if (material === 'wood') {
      // Hollow wooden knock
      const knock = this.ctx.createOscillator();
      knock.type = 'triangle';
      knock.frequency.setValueAtTime(240 + Math.random() * 60, now);
      knock.frequency.exponentialRampToValueAtTime(95, now + 0.065);
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.14, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.07);
      knock.connect(g).connect(this.masterGain);
      knock.start(now);
      knock.stop(now + 0.08);
    } else if (material === 'concrete') {
      // Subtle gritty chip
      const chip = this.ctx.createBufferSource();
      chip.buffer = this.noiseBuffer;
      const f = this.ctx.createBiquadFilter();
      f.type = 'bandpass';
      f.frequency.value = 1850 + Math.random() * 600;
      const g = this.ctx.createGain();
      g.gain.setValueAtTime(0.07, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.05);
      chip.connect(f).connect(g).connect(this.masterGain);
      chip.start(now);
      chip.stop(now + 0.06);
    }
  }

  public playPickup(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const a = this.ctx.createOscillator();
    a.type = 'triangle';
    a.frequency.setValueAtTime(520, now);
    a.frequency.exponentialRampToValueAtTime(780, now + 0.08);
    const ag = this.ctx.createGain();
    ag.gain.setValueAtTime(0.16, now);
    ag.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    a.connect(ag).connect(this.masterGain);
    a.start(now);
    a.stop(now + 0.15);

    this.metallicClick(now + 0.04, 1480, 0.14);
  }

  public playWeaponSwitch(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.metallicClick(now, 680, 0.11);
    this.metallicClick(now + 0.08, 1280, 0.14);
  }

  public playFireModeSwitch(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.metallicClick(now, 1680, 0.14);
    this.metallicClick(now + 0.035, 1120, 0.09);
  }

  public playGrenadePin(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.metallicClick(now, 2400, 0.16);
    this.metallicClick(now + 0.055, 3100, 0.12);
    this.metallicClick(now + 0.13, 860, 0.11);
  }

  public playGrenadeBounce(intensity = 0.7): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520 + Math.random() * 140, now);
    osc.frequency.exponentialRampToValueAtTime(210, now + 0.055);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.16 * Math.min(1, intensity), now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.065);
    osc.connect(g).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.07);
  }

  public playFlashbang(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    // Concussive pop
    const pop = this.ctx.createBufferSource();
    pop.buffer = this.noiseBuffer;
    const pf = this.ctx.createBiquadFilter();
    pf.type = 'bandpass';
    pf.frequency.setValueAtTime(2200, now);
    pf.frequency.exponentialRampToValueAtTime(420, now + 0.25);
    const pg = this.ctx.createGain();
    pg.gain.setValueAtTime(0.58, now);
    pg.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
    pop.connect(pf).connect(pg).connect(this.masterGain);
    pop.start(now);
    pop.stop(now + 0.3);

    // Classic subtle high-pitched tinnitus ring
    const ring = this.ctx.createOscillator();
    ring.type = 'sine';
    ring.frequency.setValueAtTime(3650, now);
    const rg = this.ctx.createGain();
    rg.gain.setValueAtTime(0.001, now);
    rg.gain.linearRampToValueAtTime(0.095, now + 0.04);
    rg.gain.exponentialRampToValueAtTime(0.0005, now + 2.1);
    ring.connect(rg).connect(this.masterGain);
    ring.start(now);
    ring.stop(now + 2.15);
  }

  public playCasingBounce(isUnderground = false, intensity = 1): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const baseFreq = (isUnderground ? 4900 : 4100) + Math.random() * 850;
    const clink = this.ctx.createOscillator();
    clink.type = 'sine';
    clink.frequency.setValueAtTime(baseFreq, now);
    clink.frequency.exponentialRampToValueAtTime(baseFreq * 0.88, now + 0.048);
    const clinkGain = this.ctx.createGain();
    clinkGain.gain.setValueAtTime(0.055 * intensity, now);
    clinkGain.gain.exponentialRampToValueAtTime(0.0005, now + 0.058);
    clink.connect(clinkGain).connect(this.masterGain);
    clink.start(now);
    clink.stop(now + 0.062);
  }

  public playHitMarker(isHeadshot: boolean): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    const osc = this.ctx.createOscillator();
    osc.type = isHeadshot ? 'triangle' : 'square';
    osc.frequency.setValueAtTime(isHeadshot ? 2450 : 1280, now);
    osc.frequency.exponentialRampToValueAtTime(isHeadshot ? 3850 : 620, now + (isHeadshot ? 0.065 : 0.038));

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(isHeadshot ? 0.28 : 0.15, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + (isHeadshot ? 0.08 : 0.045));
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.085);

    if (isHeadshot) {
      // Crisp high-pitched helmet crunch / critical ping
      const crit = this.ctx.createOscillator();
      crit.type = 'sine';
      crit.frequency.setValueAtTime(4180, now + 0.012);
      crit.frequency.exponentialRampToValueAtTime(2950, now + 0.14);
      const cGain = this.ctx.createGain();
      cGain.gain.setValueAtTime(0.22, now + 0.012);
      cGain.gain.exponentialRampToValueAtTime(0.001, now + 0.15);
      crit.connect(cGain).connect(this.masterGain);
      crit.start(now + 0.012);
      crit.stop(now + 0.16);
    }
  }

  public playKill(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;

    // Crisp dual-harmonic kill confirmation chime + deep bass thump
    const ping = this.ctx.createOscillator();
    ping.type = 'sine';
    ping.frequency.setValueAtTime(1620, now);
    ping.frequency.exponentialRampToValueAtTime(980, now + 0.18);
    const pGain = this.ctx.createGain();
    pGain.gain.setValueAtTime(0.26, now);
    pGain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    ping.connect(pGain).connect(this.masterGain);
    ping.start(now);
    ping.stop(now + 0.23);

    const overtone = this.ctx.createOscillator();
    overtone.type = 'triangle';
    overtone.frequency.setValueAtTime(2430, now + 0.025);
    overtone.frequency.exponentialRampToValueAtTime(1960, now + 0.16);
    const oGain = this.ctx.createGain();
    oGain.gain.setValueAtTime(0.11, now + 0.025);
    oGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    overtone.connect(oGain).connect(this.masterGain);
    overtone.start(now + 0.025);
    overtone.stop(now + 0.19);

    const thud = this.ctx.createOscillator();
    thud.type = 'sine';
    thud.frequency.setValueAtTime(118, now);
    thud.frequency.exponentialRampToValueAtTime(38, now + 0.16);
    const tGain = this.ctx.createGain();
    tGain.gain.setValueAtTime(0.36, now);
    tGain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);
    thud.connect(tGain).connect(this.masterGain);
    thud.start(now);
    thud.stop(now + 0.19);
  }

  public playReloadStart(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.metallicClick(now + 0.05, 920, 0.14);
    this.metallicClick(now + 0.52, 480, 0.2); // mag out slide
  }

  public playReloadComplete(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    this.metallicClick(now, 640, 0.2);
    this.metallicClick(now + 0.14, 1520, 0.22); // charging handle rack
  }

  public playEmptyClick(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    this.metallicClick(this.ctx.currentTime, 2200, 0.18);
  }

  private metallicClick(time: number, freq: number, volume: number): void {
    if (!this.ctx || !this.masterGain) return;
    const osc = this.ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.setValueAtTime(freq, time);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.45, time + 0.032);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(volume, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.038);
    osc.connect(gain).connect(this.masterGain);
    osc.start(time);
    osc.stop(time + 0.042);
  }

  public playDamage(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(110, now);
    osc.frequency.exponentialRampToValueAtTime(34, now + 0.18);
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 260;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.45, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.2);
    osc.connect(filter).connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.21);
  }

  public playFootstep(intensity = 0.65): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(320 + Math.random() * 140, now);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.11 * intensity, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.075);
    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.085);
  }

  public playStageClear(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const notes = [440, 554.37, 659.25, 880];
    notes.forEach((freq, i) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + i * 0.085);
      const gain = this.ctx!.createGain();
      gain.gain.setValueAtTime(0.001, now + i * 0.085);
      gain.gain.linearRampToValueAtTime(0.16, now + i * 0.085 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + i * 0.085 + 0.55);
      osc.connect(gain).connect(this.masterGain!);
      osc.start(now + i * 0.085);
      osc.stop(now + i * 0.085 + 0.58);
    });
  }

  public playNpcGunshot(volumeScale = 0.55): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(720 + Math.random() * 260, now);
    filter.Q.value = 0.85;
    const gain = this.ctx.createGain();
    const vol = Math.min(0.45, 0.28 * volumeScale);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.14);
    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.16);
  }

  public playExplosion(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;

    const rumble = this.ctx.createBufferSource();
    rumble.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(240, now);
    filter.frequency.exponentialRampToValueAtTime(55, now + 1.15);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.48, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 1.25);
    rumble.connect(filter).connect(gain).connect(this.masterGain);
    rumble.start(now);
    rumble.stop(now + 1.3);

    const boom = this.ctx.createOscillator();
    boom.type = 'sine';
    boom.frequency.setValueAtTime(76, now);
    boom.frequency.exponentialRampToValueAtTime(24, now + 0.72);
    const bGain = this.ctx.createGain();
    bGain.gain.setValueAtTime(0.36, now);
    bGain.gain.exponentialRampToValueAtTime(0.001, now + 0.78);
    boom.connect(bGain).connect(this.masterGain);
    boom.start(now);
    boom.stop(now + 0.8);
  }

  public playJump(): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(95, now);
    osc.frequency.exponentialRampToValueAtTime(160, now + 0.08);
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.12, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.1);
    osc.connect(gain).connect(this.masterGain);
    osc.start(now);
    osc.stop(now + 0.11);
  }

  public playLand(intensity = 0.7): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.value = 185 + intensity * 60;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.26 * intensity, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.14);
  }

  public playSlide(): void {
    if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted) return;
    const now = this.ctx.currentTime;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(950, now);
    filter.frequency.exponentialRampToValueAtTime(320, now + 0.42);
    filter.Q.value = 0.65;
    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.22, now + 0.05);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.46);
    src.connect(filter).connect(gain).connect(this.masterGain);
    src.start(now);
    src.stop(now + 0.48);
  }

  public playHeartbeat(intensity = 0.7): void {
    if (!this.ctx || !this.masterGain || this.muted) return;
    const now = this.ctx.currentTime;
    const thump = (offset: number, vol: number, startF: number) => {
      const osc = this.ctx!.createOscillator();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startF, now + offset);
      osc.frequency.exponentialRampToValueAtTime(32, now + offset + 0.16);
      const gain = this.ctx!.createGain();
      gain.gain.setValueAtTime(0.001, now + offset);
      gain.gain.linearRampToValueAtTime(vol * intensity, now + offset + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.19);
      osc.connect(gain).connect(this.masterGain!);
      osc.start(now + offset);
      osc.stop(now + offset + 0.2);
    };
    thump(0, 0.32, 62);
    thump(0.21, 0.24, 54);
  }

  private heliTimer: number | null = null;

  public startHeliAmbience(): void {
    if (this.heliTimer !== null) return;
    this.heliTimer = window.setInterval(() => {
      if (!this.ctx || !this.masterGain || !this.noiseBuffer || this.muted || this.ctx.state !== 'running') return;
      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = 105;
      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.001, now);
      gain.gain.linearRampToValueAtTime(0.075, now + 0.035);
      gain.gain.exponentialRampToValueAtTime(0.001, now + 0.13);
      src.connect(filter).connect(gain).connect(this.masterGain);
      src.start(now);
      src.stop(now + 0.14);
    }, 145);
  }

  public stopHeliAmbience(): void {
    if (this.heliTimer !== null) {
      window.clearInterval(this.heliTimer);
      this.heliTimer = null;
    }
  }

  public dispose(): void {
    this.stopHeliAmbience();
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
  }
}
