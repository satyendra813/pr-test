/**
 * Pure procedural Web Audio API soundscape for Surya Arghya (Chhath Puja).
 * Zero external audio assets required:
 *  - Warm resonant Tanpura drone (Sa - Pa - Sa) with gentle harmonic drift
 *  - Filtered pink-noise Ganga river breeze ambience
 *  - Occasional bansuri-inspired pentatonic notes (Raga Bhupali / Yaman color)
 *  - Resonant bronze temple bell chimes for scene transitions & floating diyas
 */

const SCENE_CHIME_FREQS = [
  261.63, // Scene 0: C4 (Sa)
  293.66, // Scene 1: D4 (Re)
  329.63, // Scene 2: E4 (Ga)
  392.0,  // Scene 3: G4 (Pa)
  440.0,  // Scene 4: A4 (Dha)
  493.88, // Scene 5: B4 (Ni - starlit night)
  523.25, // Scene 6: C5 (Upper Sa - radiant dawn)
];

const BANSURI_SCALE = [
  261.63, // C4
  293.66, // D4
  329.63, // E4
  392.0,  // G4
  440.0,  // A4
  523.25, // C5
  587.33, // D5
  659.25, // E5
];

export class SacredAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private reverbNode: AudioNode | null = null;
  private droneNodes: AudioNode[] = [];
  private oscillators: OscillatorNode[] = [];
  private noiseSource: AudioBufferSourceNode | null = null;
  private bansuriTimer: number | null = null;
  private enabled = false;
  private initialized = false;
  private lastSceneChimeTime = 0;

  public isEnabled(): boolean {
    return this.enabled;
  }

  public toggle(): boolean {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  public setEnabled(next: boolean): void {
    if (next === this.enabled) return;
    this.enabled = next;

    if (next) {
      this.ensureInitialized();
      if (this.ctx && this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(Math.max(0.0001, this.masterGain.gain.value), now);
        this.masterGain.gain.linearRampToValueAtTime(0.32, now + 1.5);
      }
      this.scheduleNextBansuriNote();
      this.playChime(392.0, 0.16);
    } else {
      this.clearBansuriTimer();
      if (this.ctx && this.masterGain) {
        const now = this.ctx.currentTime;
        this.masterGain.gain.cancelScheduledValues(now);
        this.masterGain.gain.setValueAtTime(this.masterGain.gain.value, now);
        this.masterGain.gain.linearRampToValueAtTime(0.0001, now + 0.9);
      }
    }
  }

  public playDiyaChime(): void {
    if (!this.enabled) return;
    this.ensureInitialized();
    if (!this.ctx || !this.masterGain) return;
    // Luminous golden bell with fifth harmonic sparkle
    this.playChime(587.33, 0.22);
    window.setTimeout(() => {
      if (this.enabled) {
        this.playChime(880.0, 0.11);
      }
    }, 110);
  }

  public playTransitionChime(sceneIndex: number): void {
    if (!this.enabled) return;
    const nowMs = performance.now();
    if (nowMs - this.lastSceneChimeTime < 900) return;
    this.lastSceneChimeTime = nowMs;

    const clamped = Math.max(0, Math.min(SCENE_CHIME_FREQS.length - 1, sceneIndex));
    this.playChime(SCENE_CHIME_FREQS[clamped], 0.15);
  }

  public playChime(baseFreq = 392.0, gainScale = 0.18): void {
    if (!this.enabled) return;
    this.ensureInitialized();
    if (!this.ctx || !this.masterGain) return;

    const ctx = this.ctx;
    const now = ctx.currentTime;
    const partials = [
      { ratio: 1.0, amp: 1.0, decay: 3.4 },
      { ratio: 2.01, amp: 0.42, decay: 2.3 },
      { ratio: 2.756, amp: 0.22, decay: 1.7 },
      { ratio: 4.16, amp: 0.1, decay: 1.1 },
    ];

    const bellBus = ctx.createGain();
    bellBus.gain.setValueAtTime(gainScale, now);
    bellBus.connect(this.masterGain);
    if (this.reverbNode) {
      bellBus.connect(this.reverbNode);
    }

    for (const p of partials) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(baseFreq * p.ratio, now);

      env.gain.setValueAtTime(0.0001, now);
      env.gain.linearRampToValueAtTime(p.amp * 0.28, now + 0.014);
      env.gain.exponentialRampToValueAtTime(0.0001, now + p.decay);

      osc.connect(env);
      env.connect(bellBus);
      osc.start(now);
      osc.stop(now + p.decay + 0.08);
    }
  }

  private ensureInitialized(): void {
    if (this.initialized) return;
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    const master = ctx.createGain();
    master.gain.setValueAtTime(0.0001, ctx.currentTime);
    master.connect(ctx.destination);
    this.masterGain = master;

    // Gentle ethereal feedback delay acting as sacred ghat reverb
    const delay = ctx.createDelay(1.2);
    delay.delayTime.setValueAtTime(0.42, ctx.currentTime);
    const delayFilter = ctx.createBiquadFilter();
    delayFilter.type = 'lowpass';
    delayFilter.frequency.setValueAtTime(1400, ctx.currentTime);
    const feedback = ctx.createGain();
    feedback.gain.setValueAtTime(0.32, ctx.currentTime);
    const wetGain = ctx.createGain();
    wetGain.gain.setValueAtTime(0.28, ctx.currentTime);

    delay.connect(delayFilter);
    delayFilter.connect(feedback);
    feedback.connect(delay);
    delayFilter.connect(wetGain);
    wetGain.connect(master);
    this.reverbNode = delay;
    this.droneNodes.push(delay, delayFilter, feedback, wetGain);

    this.buildTanpuraDrone(ctx, master);
    this.buildRiverBreeze(ctx, master);

    this.initialized = true;
  }

  private buildTanpuraDrone(ctx: AudioContext, master: GainNode): void {
    const droneBus = ctx.createGain();
    droneBus.gain.setValueAtTime(0.22, ctx.currentTime);

    const lowpass = ctx.createBiquadFilter();
    lowpass.type = 'lowpass';
    lowpass.frequency.setValueAtTime(520, ctx.currentTime);
    lowpass.Q.setValueAtTime(1.2, ctx.currentTime);

    // Subtle slow breathing filter sweep (like plucked resonant tanpura strings)
    const lfo = ctx.createOscillator();
    const lfoGain = ctx.createGain();
    lfo.type = 'sine';
    lfo.frequency.setValueAtTime(0.11, ctx.currentTime);
    lfoGain.gain.setValueAtTime(145, ctx.currentTime);
    lfo.connect(lfoGain);
    lfoGain.connect(lowpass.frequency);
    lfo.start();
    this.oscillators.push(lfo);

    droneBus.connect(lowpass);
    lowpass.connect(master);

    // Sa (C2), Sa (C3), Pa (G3), Sa (C4) with tiny warm detuning
    const voices: Array<{ freq: number; type: OscillatorType; gain: number; detune: number }> = [
      { freq: 65.41, type: 'sine', gain: 0.32, detune: 0 },
      { freq: 130.81, type: 'triangle', gain: 0.24, detune: -3 },
      { freq: 130.81, type: 'sine', gain: 0.22, detune: 3.5 },
      { freq: 196.0, type: 'triangle', gain: 0.16, detune: -2 },
      { freq: 196.0, type: 'sine', gain: 0.14, detune: 2.5 },
      { freq: 261.63, type: 'sine', gain: 0.12, detune: -1.5 },
    ];

    for (const v of voices) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = v.type;
      osc.frequency.setValueAtTime(v.freq, ctx.currentTime);
      osc.detune.setValueAtTime(v.detune, ctx.currentTime);
      g.gain.setValueAtTime(v.gain, ctx.currentTime);
      osc.connect(g);
      g.connect(droneBus);
      osc.start();
      this.oscillators.push(osc);
      this.droneNodes.push(g);
    }

    this.droneNodes.push(droneBus, lowpass, lfoGain);
  }

  private buildRiverBreeze(ctx: AudioContext, master: GainNode): void {
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 4;
    const buffer = ctx.createBuffer(2, length, sampleRate);

    // Paul Kellet's pink noise approximation for smooth natural river wash
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.032;
        b6 = white * 0.115926;
      }
      // Crossfade edges smoothly for seamless loop
      const fadeSamples = Math.floor(sampleRate * 0.25);
      for (let i = 0; i < fadeSamples; i++) {
        const t = i / fadeSamples;
        data[i] = data[i] * t + data[length - fadeSamples + i] * (1 - t);
      }
    }

    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;

    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(340, ctx.currentTime);
    filter.Q.setValueAtTime(0.65, ctx.currentTime);

    const breezeLfo = ctx.createOscillator();
    const breezeLfoGain = ctx.createGain();
    breezeLfo.type = 'sine';
    breezeLfo.frequency.setValueAtTime(0.085, ctx.currentTime);
    breezeLfoGain.gain.setValueAtTime(110, ctx.currentTime);
    breezeLfo.connect(breezeLfoGain);
    breezeLfoGain.connect(filter.frequency);
    breezeLfo.start();
    this.oscillators.push(breezeLfo);

    const noiseGain = ctx.createGain();
    noiseGain.gain.setValueAtTime(0.24, ctx.currentTime);

    source.connect(filter);
    filter.connect(noiseGain);
    noiseGain.connect(master);
    source.start();

    this.noiseSource = source;
    this.droneNodes.push(filter, breezeLfoGain, noiseGain);
  }

  private scheduleNextBansuriNote(): void {
    this.clearBansuriTimer();
    if (!this.enabled) return;

    const delayMs = 4200 + Math.random() * 5800;
    this.bansuriTimer = window.setTimeout(() => {
      if (!this.enabled) return;
      this.playBansuriPhrase();
      this.scheduleNextBansuriNote();
    }, delayMs);
  }

  private playBansuriPhrase(): void {
    if (!this.ctx || !this.masterGain || !this.enabled) return;
    const ctx = this.ctx;
    const now = ctx.currentTime;

    // Play 1 or 2 gentle connected flute notes (meend-like glide)
    const idx1 = Math.floor(Math.random() * BANSURI_SCALE.length);
    const freq1 = BANSURI_SCALE[idx1];
    const step = Math.random() > 0.5 ? 1 : -1;
    const idx2 = Math.max(0, Math.min(BANSURI_SCALE.length - 1, idx1 + step));
    const freq2 = BANSURI_SCALE[idx2];

    const osc = ctx.createOscillator();
    const overtone = ctx.createOscillator();
    const env = ctx.createGain();
    const filter = ctx.createBiquadFilter();

    osc.type = 'sine';
    overtone.type = 'triangle';
    osc.frequency.setValueAtTime(freq1, now);
    overtone.frequency.setValueAtTime(freq1 * 2, now);

    // Subtle lyrical pitch glide halfway through the phrase
    const dur = 2.6 + Math.random() * 1.4;
    if (Math.random() > 0.35 && idx2 !== idx1) {
      osc.frequency.setValueAtTime(freq1, now + dur * 0.42);
      osc.frequency.exponentialRampToValueAtTime(freq2, now + dur * 0.58);
      overtone.frequency.setValueAtTime(freq1 * 2, now + dur * 0.42);
      overtone.frequency.exponentialRampToValueAtTime(freq2 * 2, now + dur * 0.58);
    }

    // Subtle flute vibrato
    const vib = ctx.createOscillator();
    const vibGain = ctx.createGain();
    vib.frequency.setValueAtTime(4.6, now);
    vibGain.gain.setValueAtTime(2.6, now);
    vib.connect(vibGain);
    vibGain.connect(osc.frequency);

    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(1250, now);

    const overtoneGain = ctx.createGain();
    overtoneGain.gain.setValueAtTime(0.14, now);

    env.gain.setValueAtTime(0.0001, now);
    env.gain.linearRampToValueAtTime(0.085, now + 0.55);
    env.gain.linearRampToValueAtTime(0.06, now + dur * 0.72);
    env.gain.exponentialRampToValueAtTime(0.0001, now + dur);

    osc.connect(filter);
    overtone.connect(overtoneGain);
    overtoneGain.connect(filter);
    filter.connect(env);
    env.connect(this.masterGain);
    if (this.reverbNode) {
      env.connect(this.reverbNode);
    }

    osc.start(now);
    overtone.start(now);
    vib.start(now);

    osc.stop(now + dur + 0.1);
    overtone.stop(now + dur + 0.1);
    vib.stop(now + dur + 0.1);
  }

  private clearBansuriTimer(): void {
    if (this.bansuriTimer !== null) {
      window.clearTimeout(this.bansuriTimer);
      this.bansuriTimer = null;
    }
  }

  public dispose(): void {
    this.clearBansuriTimer();
    this.enabled = false;
    for (const osc of this.oscillators) {
      try {
        osc.stop();
        osc.disconnect();
      } catch {
        // already stopped
      }
    }
    this.oscillators = [];
    if (this.noiseSource) {
      try {
        this.noiseSource.stop();
        this.noiseSource.disconnect();
      } catch {
        // already stopped
      }
      this.noiseSource = null;
    }
    for (const node of this.droneNodes) {
      try {
        node.disconnect();
      } catch {
        // ignore
      }
    }
    this.droneNodes = [];
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
    }
    this.initialized = false;
  }
}
