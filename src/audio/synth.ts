/**
 * 100% Procedural Web Audio API Sound Synthesizer for STEAL THE SKY.
 * Zero external audio files; safe offline; lazy-unlocked on first user interaction.
 *
 * Sounds (Section 6):
 * - Harpoon raise: tense bowstring rising pitch slide (+ crisp iron glint ping at 350 ms)
 * - Lightning: heavy Taiko drum impact (deeper + crackle on BIG lightning; shimmer on telegraph)
 * - Fog heartbeat: lub-dub pulse accelerating dynamically as whale HP drops toward 0
 * - Kill: traditional kabuki hyoshigi clappers + majestic resonant whale song
 * - Fake / Both Fake / Clash / Miss / Exhausted: distinct percussive & wind cues
 */
export class SkyAudioSynth {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private recordDest: MediaStreamAudioDestinationNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private muted = false;

  // Per-player active bowstring raise oscillators so releasing early cuts the glide cleanly
  private activeRaise: [
    { osc: OscillatorNode; gain: GainNode } | null,
    { osc: OscillatorNode; gain: GainNode } | null,
  ] = [null, null];

  // Fog heartbeat scheduler state
  private nextHeartbeatMs = 0;

  public isMuted(): boolean {
    return this.muted;
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(muted ? 0 : 0.72, this.ctx.currentTime, 0.02);
    }
    if (muted) {
      this.stopRaiseTone(0);
      this.stopRaiseTone(1);
    }
  }

  public toggleMute(): boolean {
    this.setMuted(!this.muted);
    return this.muted;
  }

  /**
   * Must be called inside a user interaction handler (keydown / pointerdown / click).
   */
  public unlock(): void {
    if (typeof window === 'undefined') return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      try {
        this.ctx = new AudioCtx();
        this.masterGain = this.ctx.createGain();
        this.masterGain.gain.value = this.muted ? 0 : 0.72;
        this.masterGain.connect(this.ctx.destination);
        if (typeof this.ctx.createMediaStreamDestination === 'function') {
          this.recordDest = this.ctx.createMediaStreamDestination();
          this.masterGain.connect(this.recordDest);
        }
        this.noiseBuffer = this.createNoiseBuffer(this.ctx);
      } catch {
        this.ctx = null;
        return;
      }
    }
    if (this.ctx.state === 'suspended') {
      void this.ctx.resume().catch(() => {
        // Ignore browser autoplay rejection outside direct gesture
      });
    }
  }

  public getAudioStream(): MediaStream | null {
    this.unlock();
    return this.recordDest ? this.recordDest.stream : null;
  }

  public destroy(): void {
    this.stopRaiseTone(0);
    this.stopRaiseTone(1);
    if (this.ctx) {
      void this.ctx.close().catch(() => {});
      this.ctx = null;
      this.masterGain = null;
      this.recordDest = null;
    }
  }

  private createNoiseBuffer(ctx: AudioContext): AudioBuffer {
    const sampleRate = ctx.sampleRate;
    const length = sampleRate * 1.5;
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    // Deterministic LCG white noise for crisp percussive thunder & clappers
    let s = 133791;
    for (let i = 0; i < length; i++) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      data[i] = (s / 0xffffffff) * 2 - 1;
    }
    return buffer;
  }

  private ready(): { ctx: AudioContext; out: GainNode } | null {
    if (this.muted || !this.ctx || !this.masterGain || this.ctx.state !== 'running') {
      return null;
    }
    return { ctx: this.ctx, out: this.masterGain };
  }

  // -------------------------------------------------------------------------
  // 1. HARPOON RAISE (Bowstring rising pitch slide over raiseDurationMs)
  // -------------------------------------------------------------------------
  public startRaiseTone(player: 0 | 1, raiseDurationMs: number): void {
    this.stopRaiseTone(player);
    const r = this.ready();
    if (!r) return;

    const now = r.ctx.currentTime;
    const dur = Math.max(0.15, raiseDurationMs / 1000);

    const osc = r.ctx.createOscillator();
    const filter = r.ctx.createBiquadFilter();
    const gain = r.ctx.createGain();

    // Slightly different pitch register for P1 vs P2 so players hear whose bow is drawing!
    const baseHz = player === 0 ? 165 : 196;
    const topHz = player === 0 ? 440 : 523;

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(baseHz, now);
    osc.frequency.exponentialRampToValueAtTime(topHz, now + dur);

    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(baseHz * 2.2, now);
    filter.frequency.exponentialRampToValueAtTime(topHz * 2.8, now + dur);
    filter.Q.value = 3.2;

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.16, now + 0.04);
    gain.gain.linearRampToValueAtTime(0.13, now + dur);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur + 0.14);

    osc.connect(filter);
    filter.connect(gain);
    gain.connect(r.out);

    osc.start(now);
    osc.stop(now + dur + 0.16);

    this.activeRaise[player] = { osc, gain };
    osc.onended = () => {
      if (this.activeRaise[player]?.osc === osc) {
        this.activeRaise[player] = null;
      }
    };
  }

  public stopRaiseTone(player: 0 | 1): void {
    const active = this.activeRaise[player];
    if (!active || !this.ctx) return;
    const now = this.ctx.currentTime;
    try {
      active.gain.gain.cancelScheduledValues(now);
      active.gain.gain.setTargetAtTime(0.0001, now, 0.015);
      active.osc.stop(now + 0.05);
    } catch {
      // Oscillator may already have stopped
    }
    this.activeRaise[player] = null;
  }

  /** Crisp iron harpoon tip glint at exact 350ms armed threshold */
  public playTipGlint(player: 0 | 1): void {
    this.stopRaiseTone(player);
    const r = this.ready();
    if (!r) return;

    const now = r.ctx.currentTime;
    const freq = player === 0 ? 1175 : 1318; // D6 vs E6 steel glint

    const osc = r.ctx.createOscillator();
    const gain = r.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(freq, now);
    osc.frequency.exponentialRampToValueAtTime(freq * 1.48, now + 0.09);

    gain.gain.setValueAtTime(0.22, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.18);

    osc.connect(gain);
    gain.connect(r.out);
    osc.start(now);
    osc.stop(now + 0.2);
  }

  // -------------------------------------------------------------------------
  // 2. LIGHTNING TAIKO DRUM IMPACT (+ BIG Lightning Telegraph)
  // -------------------------------------------------------------------------
  public playBigTelegraph(): void {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;

    const osc = r.ctx.createOscillator();
    const gain = r.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(520, now);
    osc.frequency.exponentialRampToValueAtTime(1040, now + 0.34);

    gain.gain.setValueAtTime(0.001, now);
    gain.gain.linearRampToValueAtTime(0.11, now + 0.12);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.36);

    osc.connect(gain);
    gain.connect(r.out);
    osc.start(now);
    osc.stop(now + 0.38);
  }

  public playLightningTaiko(isBig: boolean): void {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;

    // Deep Taiko skin resonant thump
    const osc = r.ctx.createOscillator();
    const drumGain = r.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(isBig ? 145 : 122, now);
    osc.frequency.exponentialRampToValueAtTime(isBig ? 36 : 48, now + (isBig ? 0.42 : 0.24));

    drumGain.gain.setValueAtTime(isBig ? 0.55 : 0.34, now);
    drumGain.gain.exponentialRampToValueAtTime(0.001, now + (isBig ? 0.48 : 0.28));

    osc.connect(drumGain);
    drumGain.connect(r.out);
    osc.start(now);
    osc.stop(now + (isBig ? 0.5 : 0.3));

    // Rim slap + thunder crackle from noise buffer
    if (this.noiseBuffer) {
      const noise = r.ctx.createBufferSource();
      noise.buffer = this.noiseBuffer;

      const filter = r.ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.frequency.setValueAtTime(isBig ? 780 : 1200, now);
      filter.Q.value = isBig ? 0.9 : 1.6;

      const nGain = r.ctx.createGain();
      nGain.gain.setValueAtTime(isBig ? 0.38 : 0.18, now);
      nGain.gain.exponentialRampToValueAtTime(0.001, now + (isBig ? 0.38 : 0.14));

      noise.connect(filter);
      filter.connect(nGain);
      nGain.connect(r.out);
      noise.start(now);
      noise.stop(now + (isBig ? 0.4 : 0.16));
    }
  }

  // -------------------------------------------------------------------------
  // 3. FOG HEARTBEAT (Faster as whale HP drops closer to 0!)
  // -------------------------------------------------------------------------
  public tickFogHeartbeat(
    nowMs: number,
    fogActive: boolean,
    realWhaleHp: number,
    fogThresholdHp: number
  ): void {
    if (!fogActive || realWhaleHp <= 0) {
      this.nextHeartbeatMs = 0;
      return;
    }

    if (this.nextHeartbeatMs === 0) {
      this.nextHeartbeatMs = nowMs + 120;
    }
    if (nowMs < this.nextHeartbeatMs) return;

    // Interval accelerates from ~760ms near 300 HP down to ~340ms inside deep kill zone (<100 HP)
    const ratio = Math.max(0, Math.min(1, realWhaleHp / Math.max(1, fogThresholdHp)));
    const intervalMs = 340 + ratio * 420;
    this.nextHeartbeatMs = nowMs + intervalMs;

    this.playHeartbeatLubDub(1 - ratio);
  }

  private playHeartbeatLubDub(intensity01: number): void {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;
    const vol = 0.24 + intensity01 * 0.22;

    const triggerBeat = (offsetSec: number, startHz: number, endHz: number, gainPeak: number) => {
      const osc = r.ctx.createOscillator();
      const gain = r.ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(startHz, now + offsetSec);
      osc.frequency.exponentialRampToValueAtTime(endHz, now + offsetSec + 0.11);

      gain.gain.setValueAtTime(0.001, now + offsetSec);
      gain.gain.linearRampToValueAtTime(gainPeak, now + offsetSec + 0.018);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offsetSec + 0.14);

      osc.connect(gain);
      gain.connect(r.out);
      osc.start(now + offsetSec);
      osc.stop(now + offsetSec + 0.16);
    };

    // Lub - Dub
    triggerBeat(0, 74, 42, vol);
    triggerBeat(0.14, 62, 36, vol * 0.72);
  }

  // -------------------------------------------------------------------------
  // 4. KILL: KABUKI HYŌSHIGI CLAPPERS + MAJESTIC WHALE SONG
  // -------------------------------------------------------------------------
  public playKillSteal(): void {
    this.stopRaiseTone(0);
    this.stopRaiseTone(1);
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;

    // Twin sharp Kabuki wooden clappers (hyoshigi: KA-KAK!)
    const playClapper = (offsetSec: number, pitchHz: number, vol: number) => {
      if (this.noiseBuffer) {
        const src = r.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = r.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(pitchHz, now + offsetSec);
        bp.Q.value = 6.5;

        const g = r.ctx.createGain();
        g.gain.setValueAtTime(vol, now + offsetSec);
        g.gain.exponentialRampToValueAtTime(0.001, now + offsetSec + 0.065);

        src.connect(bp);
        bp.connect(g);
        g.connect(r.out);
        src.start(now + offsetSec);
        src.stop(now + offsetSec + 0.075);
      }

      const woodOsc = r.ctx.createOscillator();
      const wg = r.ctx.createGain();
      woodOsc.type = 'triangle';
      woodOsc.frequency.setValueAtTime(pitchHz, now + offsetSec);
      woodOsc.frequency.exponentialRampToValueAtTime(pitchHz * 0.75, now + offsetSec + 0.05);
      wg.gain.setValueAtTime(vol * 0.55, now + offsetSec);
      wg.gain.exponentialRampToValueAtTime(0.001, now + offsetSec + 0.06);
      woodOsc.connect(wg);
      wg.connect(r.out);
      woodOsc.start(now + offsetSec);
      woodOsc.stop(now + offsetSec + 0.07);
    };

    playClapper(0, 1980, 0.55);
    playClapper(0.085, 2240, 0.65);

    // Resonant Whale Call (haunting harmonic dual-voice upward/downward glide)
    const whaleStart = now + 0.12;
    const freqs = [220, 330.8];
    for (let i = 0; i < freqs.length; i++) {
      const osc = r.ctx.createOscillator();
      const lfo = r.ctx.createOscillator();
      const lfoGain = r.ctx.createGain();
      const lp = r.ctx.createBiquadFilter();
      const g = r.ctx.createGain();

      osc.type = i === 0 ? 'sine' : 'triangle';
      osc.frequency.setValueAtTime(freqs[i], whaleStart);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 1.42, whaleStart + 0.42);
      osc.frequency.exponentialRampToValueAtTime(freqs[i] * 0.86, whaleStart + 1.25);

      lfo.frequency.value = 5.2;
      lfoGain.gain.value = 4.5;
      lfo.connect(lfoGain);
      lfoGain.connect(osc.frequency);

      lp.type = 'lowpass';
      lp.frequency.value = 950;

      g.gain.setValueAtTime(0.001, whaleStart);
      g.gain.linearRampToValueAtTime(i === 0 ? 0.24 : 0.11, whaleStart + 0.16);
      g.gain.exponentialRampToValueAtTime(0.001, whaleStart + 1.32);

      osc.connect(lp);
      lp.connect(g);
      g.connect(r.out);

      osc.start(whaleStart);
      lfo.start(whaleStart);
      osc.stop(whaleStart + 1.38);
      lfo.stop(whaleStart + 1.38);
    }
  }

  // -------------------------------------------------------------------------
  // 5. PSYCHOLOGICAL CUES (Fake, Both Fake, Miss, Exhausted, Clash)
  // -------------------------------------------------------------------------
  public playFake(player: 0 | 1): void {
    this.stopRaiseTone(player);
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;

    const osc = r.ctx.createOscillator();
    const g = r.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(420, now);
    osc.frequency.exponentialRampToValueAtTime(190, now + 0.08);
    g.gain.setValueAtTime(0.16, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.09);
    osc.connect(g);
    g.connect(r.out);
    osc.start(now);
    osc.stop(now + 0.1);
  }

  public playBothFake(): void {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;

    // Playful kabuki hand-drum (kotsuzumi) "PON!" double pop
    const osc = r.ctx.createOscillator();
    const g = r.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(340, now);
    osc.frequency.exponentialRampToValueAtTime(610, now + 0.12);
    g.gain.setValueAtTime(0.24, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.16);
    osc.connect(g);
    g.connect(r.out);
    osc.start(now);
    osc.stop(now + 0.18);
  }

  public playStrikeMiss(player: 0 | 1): void {
    this.stopRaiseTone(player);
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;

    // Rope-yank whoosh + low wooden thud
    if (this.noiseBuffer) {
      const src = r.ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      const bp = r.ctx.createBiquadFilter();
      bp.type = 'bandpass';
      bp.frequency.setValueAtTime(950, now);
      bp.frequency.exponentialRampToValueAtTime(260, now + 0.35);
      bp.Q.value = 1.8;

      const g = r.ctx.createGain();
      g.gain.setValueAtTime(0.32, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.38);

      src.connect(bp);
      bp.connect(g);
      g.connect(r.out);
      src.start(now);
      src.stop(now + 0.4);
    }
  }

  public playExhausted(player: 0 | 1): void {
    this.stopRaiseTone(player);
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;

    const osc = r.ctx.createOscillator();
    const g = r.ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(280, now);
    osc.frequency.exponentialRampToValueAtTime(95, now + 0.25);

    const lp = r.ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 600;

    g.gain.setValueAtTime(0.18, now);
    g.gain.exponentialRampToValueAtTime(0.001, now + 0.28);

    osc.connect(lp);
    lp.connect(g);
    g.connect(r.out);
    osc.start(now);
    osc.stop(now + 0.3);
  }

  public playClash(): void {
    this.stopRaiseTone(0);
    this.stopRaiseTone(1);
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;

    // Sharp metallic harpoon ring
    for (const freq of [1380, 1910, 2640]) {
      const osc = r.ctx.createOscillator();
      const g = r.ctx.createGain();
      osc.type = 'square';
      osc.frequency.setValueAtTime(freq, now);
      osc.frequency.exponentialRampToValueAtTime(freq * 0.92, now + 0.28);
      g.gain.setValueAtTime(0.09, now);
      g.gain.exponentialRampToValueAtTime(0.001, now + 0.3);
      osc.connect(g);
      g.connect(r.out);
      osc.start(now);
      osc.stop(now + 0.32);
    }
  }

  // -------------------------------------------------------------------------
  // 5b. BAITED!! COMEDIC WOODBLOCK MOKUGYO + KABUKI RIMSHOT STING
  // -------------------------------------------------------------------------
  public playBaitedSting(): void {
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;

    const notes: Array<[number, number, number]> = [
      [0.0, 520, 0.34],
      [0.08, 780, 0.36],
      [0.16, 1040, 0.42],
    ];
    for (const [offset, freq, vol] of notes) {
      const osc = r.ctx.createOscillator();
      const gain = r.ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(freq, now + offset);
      osc.frequency.exponentialRampToValueAtTime(freq * 1.16, now + offset + 0.06);
      gain.gain.setValueAtTime(vol, now + offset);
      gain.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.09);
      osc.connect(gain);
      gain.connect(r.out);
      osc.start(now + offset);
      osc.stop(now + offset + 0.1);
    }
  }

  // -------------------------------------------------------------------------
  // 6. EMBLEM HANKO STAMP: HEAVY WOODBLOCK SEAL SLAM + KABUKI HYŌSHIGI CLAPPERS
  // -------------------------------------------------------------------------
  public playEmblemStamp(): void {
    this.stopRaiseTone(0);
    this.stopRaiseTone(1);
    const r = this.ready();
    if (!r) return;
    const now = r.ctx.currentTime;

    // Heavy low woodblock hanko seal thud (Taiko slam)
    const slamOsc = r.ctx.createOscillator();
    const slamGain = r.ctx.createGain();
    slamOsc.type = 'sine';
    slamOsc.frequency.setValueAtTime(140, now);
    slamOsc.frequency.exponentialRampToValueAtTime(34, now + 0.38);
    slamGain.gain.setValueAtTime(0.58, now);
    slamGain.gain.exponentialRampToValueAtTime(0.001, now + 0.44);
    slamOsc.connect(slamGain);
    slamGain.connect(r.out);
    slamOsc.start(now);
    slamOsc.stop(now + 0.46);

    // Crisp triple Kabuki Hyōshigi wooden clappers (KA - KA - KAK!)
    const clacks: Array<[number, number, number]> = [
      [0.02, 2040, 0.55],
      [0.14, 2240, 0.52],
      [0.26, 2420, 0.65],
    ];
    for (const [offset, hz, vol] of clacks) {
      if (this.noiseBuffer) {
        const src = r.ctx.createBufferSource();
        src.buffer = this.noiseBuffer;
        const bp = r.ctx.createBiquadFilter();
        bp.type = 'bandpass';
        bp.frequency.setValueAtTime(hz, now + offset);
        bp.Q.value = 7.0;
        const g = r.ctx.createGain();
        g.gain.setValueAtTime(vol, now + offset);
        g.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.06);
        src.connect(bp);
        bp.connect(g);
        g.connect(r.out);
        src.start(now + offset);
        src.stop(now + offset + 0.07);
      }

      const wood = r.ctx.createOscillator();
      const wg = r.ctx.createGain();
      wood.type = 'triangle';
      wood.frequency.setValueAtTime(hz, now + offset);
      wood.frequency.exponentialRampToValueAtTime(hz * 0.72, now + offset + 0.045);
      wg.gain.setValueAtTime(vol * 0.5, now + offset);
      wg.gain.exponentialRampToValueAtTime(0.001, now + offset + 0.055);
      wood.connect(wg);
      wg.connect(r.out);
      wood.start(now + offset);
      wood.stop(now + offset + 0.06);
    }
  }
}
