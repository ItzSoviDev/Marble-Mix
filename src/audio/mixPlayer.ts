import type { LoadedTrackEntry } from './demoAudio';

export class MixAudioPlayer {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserData: Uint8Array<ArrayBuffer> | null = null;
  private mediaDest: MediaStreamAudioDestinationNode | null = null;
  private activeSources: AudioBufferSourceNode[] = [];
  private isPlayingState = false;
  private playStartedAtCtxTime = 0;
  private playStartOffset = 0;
  private pausedAt = 0;
  private totalDuration = 0;
  private volume = 0.85;
  private muted = false;

  ensureContext(): AudioContext {
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0 : this.volume;
      this.masterGain.connect(this.ctx.destination);

      if (typeof this.ctx.createAnalyser === 'function') {
        this.analyser = this.ctx.createAnalyser();
        this.analyser.fftSize = 128;
        this.analyser.smoothingTimeConstant = 0.62;
        this.analyserData = new Uint8Array(
          new ArrayBuffer(this.analyser.frequencyBinCount)
        );
        this.masterGain.connect(this.analyser);
      }

      // Dedicated MediaStream node so video export captures synchronized audio
      if (typeof this.ctx.createMediaStreamDestination === 'function') {
        this.mediaDest = this.ctx.createMediaStreamDestination();
        this.masterGain.connect(this.mediaDest);
      }
    }
    return this.ctx;
  }

  getRealtimeEnergy(): number {
    if (!this.isPlayingState || !this.analyser || !this.analyserData) return 0;
    this.analyser.getByteFrequencyData(this.analyserData);
    // Focus on rhythmic bass + low-mid punch bins
    let sum = 0;
    const bins = Math.min(20, this.analyserData.length);
    for (let i = 0; i < bins; i++) {
      sum += this.analyserData[i];
    }
    return Math.min(1, sum / (bins * 210));
  }

  getAudioStream(): MediaStream | null {
    this.ensureContext();
    return this.mediaDest ? this.mediaDest.stream : null;
  }

  setVolume(val: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1, val));
    this.muted = muted;
    if (this.masterGain && this.ctx) {
      this.masterGain.gain.setTargetAtTime(
        this.muted ? 0 : this.volume,
        this.ctx.currentTime,
        0.02
      );
    }
  }

  getIsPlaying(): boolean {
    return this.isPlayingState;
  }

  /**
   * Returns audio playback time compensated for hardware outputLatency so visual marble impacts
   * match the exact moment sound reaches the speakers.
   */
  getCurrentTime(): number {
    if (!this.isPlayingState || !this.ctx) {
      return this.pausedAt;
    }
    const latency = Math.max(
      0,
      Math.min(0.12, (this.ctx as AudioContext & { outputLatency?: number }).outputLatency ?? 0)
    );
    const elapsed = this.ctx.currentTime - latency - this.playStartedAtCtxTime;
    const t = this.playStartOffset + Math.max(0, elapsed);
    if (this.totalDuration > 0 && t >= this.totalDuration) {
      return this.totalDuration;
    }
    return t;
  }

  setTotalDuration(totalDuration: number): void {
    this.totalDuration = Math.max(0, totalDuration);
    if (this.pausedAt > this.totalDuration) {
      this.pausedAt = 0;
    }
  }

  private stopScheduledSources(): void {
    for (const src of this.activeSources) {
      try {
        src.stop();
        src.disconnect();
      } catch {
        // Ignore already-stopped nodes
      }
    }
    this.activeSources = [];
  }

  async playFrom(
    entries: LoadedTrackEntry[],
    offsetSeconds: number
  ): Promise<void> {
    if (entries.length === 0) return;
    const ctx = this.ensureContext();
    if (ctx.state === 'suspended') {
      await ctx.resume();
    }

    this.stopScheduledSources();

    const total = entries.reduce((acc, e) => acc + e.clip.clipDuration, 0);
    this.totalDuration = total;
    const safeOffset = Math.max(0, Math.min(total - 0.01, offsetSeconds));

    const startCtxTime = ctx.currentTime + 0.03;
    let cursorGlobal = 0;

    for (const entry of entries) {
      const segStart = cursorGlobal;
      const segEnd = segStart + entry.clip.clipDuration;
      cursorGlobal = segEnd;

      if (segEnd <= safeOffset) continue;

      const localSkip = Math.max(0, safeOffset - segStart);
      const when = startCtxTime + Math.max(0, segStart - safeOffset);
      const bufferOffset = entry.clip.trimStart + localSkip;
      const playDuration = Math.max(0.05, entry.clip.clipDuration - localSkip);

      const src = ctx.createBufferSource();
      src.buffer = entry.buffer;

      const segGain = ctx.createGain();
      const fadeIn = Math.min(0.03, playDuration * 0.2);
      const fadeOut = Math.min(0.04, playDuration * 0.25);

      segGain.gain.setValueAtTime(0.0001, when);
      segGain.gain.linearRampToValueAtTime(1.0, when + fadeIn);
      if (playDuration > fadeIn + fadeOut) {
        segGain.gain.setValueAtTime(1.0, when + playDuration - fadeOut);
      }
      segGain.gain.linearRampToValueAtTime(0.0001, when + playDuration);

      src.connect(segGain);
      if (this.masterGain) {
        segGain.connect(this.masterGain);
      } else {
        segGain.connect(ctx.destination);
      }

      src.start(when, bufferOffset, playDuration);
      this.activeSources.push(src);
    }

    this.playStartedAtCtxTime = startCtxTime;
    this.playStartOffset = safeOffset;
    this.pausedAt = safeOffset;
    this.isPlayingState = true;
  }

  pause(): number {
    const current = this.getCurrentTime();
    this.stopScheduledSources();
    this.isPlayingState = false;
    this.pausedAt = current;
    return current;
  }

  seek(time: number, entries: LoadedTrackEntry[]): void {
    const clamped = Math.max(0, Math.min(this.totalDuration, time));
    this.pausedAt = clamped;
    if (this.isPlayingState) {
      void this.playFrom(entries, clamped);
    }
  }

  dispose(): void {
    this.stopScheduledSources();
    this.isPlayingState = false;
    if (this.ctx) {
      void this.ctx.close();
      this.ctx = null;
      this.mediaDest = null;
    }
  }
}
