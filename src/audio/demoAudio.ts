import {
  analyzeTrackRhythm,
  clampTrimWindow,
  computeWaveformPeaks,
  resolveInstrumentTheme,
} from './audioAnalysis';
import type {
  InstrumentTheme,
  MusicTrackClip,
  SyncMode,
  ThemePreference,
} from '../types/music';

export interface LoadedTrackEntry {
  clip: MusicTrackClip;
  buffer: AudioBuffer;
  monoSamples: Float32Array;
  sideSamples?: Float32Array;
}

function getMidSideSamples(buffer: AudioBuffer): {
  mid: Float32Array;
  side?: Float32Array;
} {
  const len = buffer.length;
  const ch0 = buffer.getChannelData(0);
  if (buffer.numberOfChannels === 1) {
    return { mid: ch0 };
  }
  const ch1 = buffer.getChannelData(1);
  const mid = new Float32Array(len);
  const side = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    mid[i] = 0.5 * (ch0[i] + ch1[i]);
    side[i] = 0.5 * (ch0[i] - ch1[i]);
  }
  return { mid, side };
}

function stripFileExtension(filename: string): string {
  return filename.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Pista sin título';
}

/**
 * Decodes an uploaded audio File at its full original duration and detects all rhythmic beats.
 */
export async function decodeAudioFileToTrack(
  ctx: AudioContext,
  file: File,
  trackIndex: number,
  preference: ThemePreference = 'auto',
  syncMode: SyncMode = 'mix'
): Promise<LoadedTrackEntry> {
  const arrayBuffer = await file.arrayBuffer();
  const audioBuffer = await ctx.decodeAudioData(arrayBuffer.slice(0));
  const { mid: monoSamples, side: sideSamples } = getMidSideSamples(audioBuffer);
  const totalDuration = audioBuffer.duration;
  const { trimStart, clipDuration } = clampTrimWindow(0, totalDuration);
  const waveformPeaks = computeWaveformPeaks(monoSamples, 96);
  const { hits, bpmEstimate } = analyzeTrackRhythm(
    monoSamples,
    audioBuffer.sampleRate,
    trimStart,
    clipDuration,
    syncMode,
    sideSamples
  );

  const clip: MusicTrackClip = {
    id: `upload-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    title: stripFileExtension(file.name),
    totalDuration: Number(totalDuration.toFixed(2)),
    trimStart,
    clipDuration,
    sampleRate: audioBuffer.sampleRate,
    waveformPeaks,
    hits,
    bpmEstimate,
    syncMode,
    themePreference: preference,
    resolvedTheme: resolveInstrumentTheme(preference, trackIndex),
    isDemo: false,
  };

  return { clip, buffer: audioBuffer, monoSamples, sideSamples };
}

/**
 * Updates a track's start trim offset, 3D instrument theme, or audio sync mode.
 */
export function updateTrackTrimOrTheme(
  entry: LoadedTrackEntry,
  trackIndex: number,
  nextTrimStart?: number,
  nextTheme?: ThemePreference,
  nextSyncMode?: SyncMode
): LoadedTrackEntry {
  const pref = nextTheme ?? entry.clip.themePreference;
  const mode = nextSyncMode ?? entry.clip.syncMode ?? 'mix';
  const { trimStart, clipDuration } = clampTrimWindow(
    nextTrimStart ?? entry.clip.trimStart,
    entry.clip.totalDuration
  );

  const shouldReanalyze =
    nextTrimStart !== undefined ||
    (nextSyncMode !== undefined && nextSyncMode !== entry.clip.syncMode);

  const rhythm = shouldReanalyze
    ? analyzeTrackRhythm(
        entry.monoSamples,
        entry.clip.sampleRate,
        trimStart,
        clipDuration,
        mode,
        entry.sideSamples
      )
    : null;

  return {
    ...entry,
    clip: {
      ...entry.clip,
      trimStart,
      clipDuration,
      hits: rhythm ? rhythm.hits : entry.clip.hits,
      bpmEstimate: rhythm ? rhythm.bpmEstimate : entry.clip.bpmEstimate,
      syncMode: mode,
      themePreference: pref,
      resolvedTheme: resolveInstrumentTheme(pref, trackIndex),
    },
  };
}

/**
 * Generates 4 procedural demo tracks (10s each) matching the 4 signature instrument styles
 * so the 3D marble machine plays immediately on first load.
 */
export function createDemoMixTracks(
  ctx: AudioContext,
  syncMode: SyncMode = 'mix'
): LoadedTrackEntry[] {
  const sampleRate = ctx.sampleRate || 44100;
  const duration = 10.0;
  const length = Math.floor(sampleRate * duration);

  const specs: {
    id: string;
    title: string;
    theme: InstrumentTheme;
    bpm: number;
    synth: (t: number, beatPos: number, stepIdx: number) => number;
  }[] = [
    {
      id: 'demo-1',
      title: '01 · Arcade Rubber Bounce',
      theme: 'rubber-pads',
      bpm: 132,
      synth: (t, beatPos, stepIdx) => {
        const notes = [261.63, 329.63, 392.0, 523.25, 392.0, 329.63, 293.66, 349.23];
        const bass = [130.81, 130.81, 164.81, 196.0, 146.83, 146.83, 174.61, 196.0];
        const fLead = notes[stepIdx % notes.length];
        const fBass = bass[Math.floor(stepIdx / 2) % bass.length];
        const env = Math.exp(-beatPos * 7.5);
        const kick = stepIdx % 2 === 0 ? Math.sin(2 * Math.PI * (120 * Math.exp(-beatPos * 22) + 45) * beatPos) * Math.exp(-beatPos * 12) * 0.45 : 0;
        const sq = (Math.sin(2 * Math.PI * fLead * t) >= 0 ? 1 : -1) * 0.16 * env;
        const sub = Math.sin(2 * Math.PI * fBass * t) * 0.25 * (0.5 + 0.5 * env);
        return Math.tanh(kick + sq + sub);
      },
    },
    {
      id: 'demo-2',
      title: '02 · Crystal Synth Cascade',
      theme: 'crystal-gems',
      bpm: 138,
      synth: (t, beatPos, stepIdx) => {
        const arp = [440, 554.37, 659.25, 880, 659.25, 587.33, 493.88, 659.25];
        const f = arp[stepIdx % arp.length];
        const env = Math.exp(-beatPos * 6.0);
        const bell = (Math.sin(2 * Math.PI * f * t) + 0.35 * Math.sin(2 * Math.PI * f * 2 * t)) * 0.28 * env;
        const pad = Math.sin(2 * Math.PI * (f * 0.5) * t) * 0.14;
        const kick = stepIdx % 2 === 0 ? Math.sin(2 * Math.PI * (105 * Math.exp(-beatPos * 20) + 48) * beatPos) * Math.exp(-beatPos * 10) * 0.42 : 0;
        return Math.tanh(bell + pad + kick);
      },
    },
    {
      id: 'demo-3',
      title: '03 · Neon Woofer Chop',
      theme: 'speaker-cubes',
      bpm: 126,
      synth: (t, beatPos, stepIdx) => {
        const chop = [220, 220, 293.66, 261.63, 329.63, 293.66, 246.94, 196.0];
        const f = chop[stepIdx % chop.length];
        const env = Math.exp(-beatPos * 8.5);
        const saw = ((t * f) % 1) * 2 - 1;
        const bassKick = Math.sin(2 * Math.PI * (140 * Math.exp(-beatPos * 24) + 42) * beatPos) * Math.exp(-beatPos * 11) * 0.52;
        const hat = stepIdx % 2 === 1 ? ((Math.sin(t * 14983) * 43758.54) % 1) * Math.exp(-beatPos * 24) * 0.14 : 0;
        return Math.tanh(bassKick + saw * 0.22 * env + hat);
      },
    },
    {
      id: 'demo-4',
      title: '04 · Glass Prism Nocturne',
      theme: 'piano-prisms',
      bpm: 112,
      synth: (t, beatPos, stepIdx) => {
        const melody = [523.25, 659.25, 783.99, 987.77, 783.99, 659.25, 587.33, 493.88];
        const f = melody[stepIdx % melody.length];
        const env = Math.exp(-beatPos * 4.5);
        const chime = (Math.sin(2 * Math.PI * f * t) + 0.4 * Math.sin(2 * Math.PI * f * 3.0 * t) * Math.exp(-beatPos * 10)) * 0.26 * env;
        const warm = Math.sin(2 * Math.PI * (f * 0.25) * t) * 0.2;
        const pulse = stepIdx % 2 === 0 ? Math.sin(2 * Math.PI * 65 * beatPos) * Math.exp(-beatPos * 9) * 0.3 : 0;
        return Math.tanh(chime + warm + pulse);
      },
    },
  ];

  return specs.map((spec, idx) => {
    const buffer = ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    const stepSec = 60 / spec.bpm / 2;

    for (let i = 0; i < length; i++) {
      const t = i / sampleRate;
      const stepIdx = Math.floor(t / stepSec);
      const beatPos = t - stepIdx * stepSec;
      const edgeFade =
        t < 0.04 ? t / 0.04 : t > duration - 0.04 ? (duration - t) / 0.04 : 1;
      data[i] = spec.synth(t, beatPos, stepIdx) * edgeFade * 0.72;
    }

    const { mid: mono } = getMidSideSamples(buffer);
    const waveformPeaks = computeWaveformPeaks(mono, 96);
    const { hits, bpmEstimate } = analyzeTrackRhythm(
      mono,
      sampleRate,
      0,
      duration,
      syncMode
    );

    const clip: MusicTrackClip = {
      id: spec.id,
      title: spec.title,
      totalDuration: duration,
      trimStart: 0,
      clipDuration: duration,
      sampleRate,
      waveformPeaks,
      hits,
      bpmEstimate,
      syncMode,
      themePreference: spec.theme,
      resolvedTheme: resolveInstrumentTheme(spec.theme, idx),
      isDemo: true,
    };

    return { clip, buffer, monoSamples: mono };
  });
}
