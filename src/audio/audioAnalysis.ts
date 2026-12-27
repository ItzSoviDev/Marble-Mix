import type {
  BeatHit,
  FrequencyBand,
  InstrumentTheme,
  SyncMode,
  ThemePreference,
} from '../types/music';

const THEME_ROTATION: InstrumentTheme[] = [
  'rubber-pads',
  'crystal-gems',
  'speaker-cubes',
  'piano-prisms',
];

/** Hard acoustic floor (~-46 dBFS). Anything below this is digital silence, room tone, or faint hiss. */
const ABS_SILENCE_RMS = 0.005;
/** Minimum peak RMS (~-42 dBFS) required anywhere in the slice before analyzing rhythm or vocals. */
const MIN_AUDIBLE_PEAK_RMS = 0.008;

export interface RhythmAnalysisResult {
  hits: BeatHit[];
  bpmEstimate: number;
}

/**
 * Downsamples mono PCM samples into normalized [0..1] amplitude buckets for UI waveform rendering.
 * Uses a real acoustic floor so silent or near-silent recordings render flat instead of amplifying hiss.
 */
export function computeWaveformPeaks(
  samples: Float32Array,
  bucketCount = 96
): number[] {
  if (samples.length === 0 || bucketCount <= 0) {
    return Array.from({ length: Math.max(1, bucketCount) }, () => 0.02);
  }
  const peaks: number[] = new Array(bucketCount);
  const step = samples.length / bucketCount;
  let globalMax = 0;

  for (let i = 0; i < bucketCount; i++) {
    const start = Math.floor(i * step);
    const end = Math.min(samples.length, Math.max(start + 1, Math.floor((i + 1) * step)));
    let maxVal = 0;
    const stride = Math.max(1, Math.floor((end - start) / 64));
    for (let j = start; j < end; j += stride) {
      const abs = Math.abs(samples[j]);
      if (abs > maxVal) maxVal = abs;
    }
    peaks[i] = maxVal;
    if (maxVal > globalMax) globalMax = maxVal;
  }

  // Keep true silence and tiny background hiss flat instead of scaling noise to 100%
  const scaleRef = Math.max(0.02, globalMax);
  for (let i = 0; i < bucketCount; i++) {
    const norm = peaks[i] / scaleRef;
    peaks[i] = Math.max(0.02, Math.min(1, norm));
  }
  return peaks;
}

/**
 * Computes a valid trim window [trimStart, trimStart + clipDuration].
 * By default songs use their full duration (maxClipSeconds = Infinity).
 */
export function clampTrimWindow(
  trimStart: number,
  totalDuration: number,
  maxClipSeconds = Number.POSITIVE_INFINITY
): { trimStart: number; clipDuration: number } {
  if (totalDuration <= 0) {
    return { trimStart: 0, clipDuration: 1 };
  }
  if (!Number.isFinite(maxClipSeconds) || totalDuration <= maxClipSeconds) {
    const clampedStart = Math.max(0, Math.min(totalDuration - 0.5, trimStart));
    return {
      trimStart: Number(clampedStart.toFixed(2)),
      clipDuration: Number(Math.max(0.5, totalDuration - clampedStart).toFixed(3)),
    };
  }
  const clampedStart = Math.max(
    0,
    Math.min(totalDuration - maxClipSeconds, trimStart)
  );
  return {
    trimStart: Number(clampedStart.toFixed(2)),
    clipDuration: maxClipSeconds,
  };
}

/**
 * In-place Radix-2 Cooley-Tukey FFT for fast real-time browser spectral analysis.
 * Uses decibel-like log compression calibrated for both quiet acoustic tracks and mastered MP3s.
 */
function createFftWorkspace(size: number) {
  const real = new Float32Array(size);
  const imag = new Float32Array(size);
  const hann = new Float32Array(size);
  const bitRev = new Uint32Array(size);
  const half = size >> 1;
  const bits = Math.round(Math.log2(size));

  for (let i = 0; i < size; i++) {
    hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (size - 1)));
    let r = 0;
    let x = i;
    for (let b = 0; b < bits; b++) {
      r = (r << 1) | (x & 1);
      x >>= 1;
    }
    bitRev[i] = r;
  }

  const cosTable = new Float32Array(half);
  const sinTable = new Float32Array(half);
  for (let i = 0; i < half; i++) {
    const angle = (-2 * Math.PI * i) / size;
    cosTable[i] = Math.cos(angle);
    sinTable[i] = Math.sin(angle);
  }

  const computeMagnitudeSpectrum = (
    signal: Float32Array,
    centerSample: number,
    outLogMag: Float32Array,
    outLinMag?: Float32Array
  ): void => {
    const start = centerSample - half;
    for (let i = 0; i < size; i++) {
      const idx = start + i;
      const sample = idx >= 0 && idx < signal.length ? signal[idx] : 0;
      const j = bitRev[i];
      real[j] = sample * hann[i];
      imag[j] = 0;
    }

    for (let step = 1; step < size; step <<= 1) {
      const jump = step << 1;
      const tableStep = half / step;
      for (let group = 0; group < step; group++) {
        const twIdx = group * tableStep;
        const wr = cosTable[twIdx];
        const wi = sinTable[twIdx];
        for (let pair = group; pair < size; pair += jump) {
          const match = pair + step;
          const tr = wr * real[match] - wi * imag[match];
          const ti = wr * imag[match] + wi * real[match];
          real[match] = real[pair] - tr;
          imag[match] = imag[pair] - ti;
          real[pair] += tr;
          imag[pair] += ti;
        }
      }
    }

    const scale = 2 / size;
    for (let b = 0; b < half; b++) {
      const mag = Math.hypot(real[b], imag[b]) * scale;
      if (outLinMag) outLinMag[b] = mag;
      outLogMag[b] = Math.log1p(52 * mag);
    }
  };

  return { half, computeMagnitudeSpectrum };
}

/**
 * Kick-anchored multi-harmonic comb autocorrelation BPM estimator.
 * Avoids 2:3 triplet sub-harmonic errors (e.g. reporting 84 BPM on a 126 BPM groove)
 * and prefers natural musical tempo octaves around 80-170 BPM.
 */
function estimateBpmFromOnset(
  onset: Float32Array,
  exactFrameSec: number
): number {
  const maxFrames = Math.min(onset.length, 7000);
  if (maxFrames < 180) return 0;

  let energySum = 0;
  for (let f = 0; f < maxFrames; f++) energySum += onset[f] * onset[f];
  if (energySum < 1.1) return 0;

  const minLag = Math.max(4, Math.round(0.34 / exactFrameSec)); // ~176 BPM
  const maxLag = Math.min(
    Math.floor(maxFrames / 2),
    Math.round(0.88 / exactFrameSec)
  ); // ~68 BPM
  if (maxLag <= minLag) return 0;

  // Precompute normalized autocorrelation across lag window up to 2.05 * maxLag
  const acLen = Math.min(Math.floor(maxFrames * 0.72), Math.ceil(maxLag * 2.05));
  const ac = new Float32Array(acLen + 1);
  for (let lag = Math.max(2, Math.floor(minLag * 0.48)); lag <= acLen; lag++) {
    let sum = 0;
    const limit = maxFrames - lag;
    for (let f = 0; f < limit; f += 2) {
      sum += onset[f] * onset[f + lag];
    }
    ac[lag] = sum / Math.max(1, limit * 0.5);
  }

  let bestLag = 0;
  let bestScore = 0;

  for (let lag = minLag; lag <= maxLag; lag++) {
    const c1 = ac[lag];
    const lagHalf = Math.round(lag * 0.5);
    const lag2 = lag * 2;
    const lag32 = Math.round(lag * 1.5);
    const cHalf = lagHalf >= 2 && lagHalf < acLen ? ac[lagHalf] : 0;
    const c2 = lag2 < acLen ? ac[lag2] : 0;
    const c32 = lag32 < acLen ? ac[lag32] : 0;

    // Penalize false 2:3 triplet subharmonics (when ac[1.5*lag] strongly dominates or half-lag matches stronger)
    const period = lag * exactFrameSec;
    const bpm = 60 / period;
    const tempoPrior = 1 - 0.12 * Math.pow((bpm - 122) / 56, 2);
    const tripletPenalty = c32 > c1 * 1.18 ? 0.72 : 1.0;
    const halfCheck = cHalf > c1 * 1.08 ? 0.85 : 1.0;

    const score =
      (c1 + c2 * 0.55 + cHalf * 0.18) * tempoPrior * tripletPenalty * halfCheck;
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }

  if (bestLag <= 0 || bestScore <= 1e-4) return 0;

  // Parabolic interpolation around bestLag for crisp BPM accuracy
  const y0 = bestLag > 1 ? ac[bestLag - 1] : ac[bestLag];
  const y1 = ac[bestLag];
  const y2 = bestLag + 1 < acLen ? ac[bestLag + 1] : ac[bestLag];
  const denom = y0 - 2 * y1 + y2;
  const shift =
    Math.abs(denom) > 1e-8 ? Math.max(-0.5, Math.min(0.5, (0.5 * (y0 - y2)) / denom)) : 0;
  let bpm = 60 / ((bestLag + shift) * exactFrameSec);

  // Gently fold extreme slow estimates back up if double-time sits right in sweet spot (110-145 BPM)
  if (bpm < 92 && bpm * 1.5 >= 110 && bpm * 1.5 <= 145) {
    const lagThird = Math.round((bestLag * 2) / 3);
    if (lagThird >= minLag && ac[lagThird] >= ac[bestLag] * 0.84) {
      bpm = 60 / (lagThird * exactFrameSec);
    }
  }
  return Math.round(bpm);
}

/**
 * Local adaptive normalization anchored to a real acoustic floor so quiet hiss or reverb tails
 * are never blown up into full-scale peaks, while quiet verses and loud drops both track accurately.
 */
function normalizeFluxCurve(
  rawFlux: Float32Array,
  avgRadius: number,
  scaleRadius: number,
  acousticFloor: number
): { norm: Float32Array; globalP90: number } {
  const numFrames = rawFlux.length;
  const prefix = new Float64Array(numFrames + 1);
  for (let f = 0; f < numFrames; f++) {
    prefix[f + 1] = prefix[f] + rawFlux[f];
  }

  const onset = new Float32Array(numFrames);
  const nonzero: number[] = [];
  for (let f = 1; f < numFrames; f++) {
    const a = Math.max(0, f - avgRadius);
    const b = Math.min(numFrames, f + avgRadius + 1);
    const localAvg = (prefix[b] - prefix[a]) / (b - a);
    const clean = Math.max(0, rawFlux[f] - localAvg * 0.9);
    onset[f] = clean;
    if (clean > acousticFloor * 0.3 && f % 3 === 0) nonzero.push(clean);
  }

  if (nonzero.length < 2) {
    return { norm: new Float32Array(numFrames), globalP90: 0 };
  }

  nonzero.sort((x, y) => x - y);
  const globalP90 = nonzero[Math.floor(nonzero.length * 0.9)];
  if (globalP90 < acousticFloor * 0.72) {
    return { norm: new Float32Array(numFrames), globalP90: 0 };
  }

  const globalFloor = Math.max(acousticFloor, globalP90 * 0.22);

  const chunkSize = 26; // ~0.26s blocks
  const numChunks = Math.ceil(numFrames / chunkSize);
  const chunkPeak = new Float32Array(numChunks);
  for (let c = 0; c < numChunks; c++) {
    let mx = 0;
    const cs = c * chunkSize;
    const ce = Math.min(numFrames, cs + chunkSize);
    for (let f = cs; f < ce; f++) {
      if (onset[f] > mx) mx = onset[f];
    }
    chunkPeak[c] = mx;
  }

  const norm = new Float32Array(numFrames);
  const chunkRadius = Math.max(1, Math.round(scaleRadius / chunkSize));
  for (let f = 0; f < numFrames; f++) {
    const ci = Math.floor(f / chunkSize);
    const c0 = Math.max(0, ci - chunkRadius);
    const c1 = Math.min(numChunks - 1, ci + chunkRadius);
    let localPeak = 0;
    for (let c = c0; c <= c1; c++) {
      if (chunkPeak[c] > localPeak) localPeak = chunkPeak[c];
    }
    const denom = Math.max(globalFloor, localPeak * 0.88);
    norm[f] = Math.min(1, onset[f] / denom);
  }
  return { norm, globalP90 };
}

/**
 * Picks crisp musical transient peaks with exact drift-free sample timestamps
 * and a strict acoustic silence gate (never emits fake hits in silence or faint hiss).
 */
function pickSpectralOnsetPeaks(
  normCurve: Float32Array,
  exactFrameSec: number,
  durationSec: number,
  minSpacingSec: number,
  localMeanMult: number,
  minPeakFloor: number,
  localRmsAt: (f: number) => number,
  peakRmsAt: (f: number) => number,
  silentGateRms: number,
  classifyBandAt: (f: number) => FrequencyBand,
  forcedBand?: FrequencyBand
): BeatHit[] {
  const numFrames = normCurve.length;
  const prefix = new Float64Array(numFrames + 1);
  for (let f = 0; f < numFrames; f++) {
    prefix[f + 1] = prefix[f] + normCurve[f];
  }

  const meanRad = 18; // ±180ms local salience window
  const candidates: { hit: BeatHit; score: number }[] = [];

  for (let f = 2; f < numFrames - 2; f++) {
    const approxT = f * exactFrameSec;
    if (approxT < 0.08 || approxT > durationSec - 0.12) continue;

    const val = normCurve[f];
    if (val < minPeakFloor || val < normCurve[f - 1] || val < normCurve[f + 1]) {
      continue;
    }

    // Strict, unbypassable acoustic silence check: zero fake beats in silent gaps or hiss!
    if (
      localRmsAt(f) < silentGateRms &&
      peakRmsAt(f) < Math.max(ABS_SILENCE_RMS * 1.8, silentGateRms * 1.45)
    ) {
      continue;
    }

    const a = Math.max(0, f - meanRad);
    const b = Math.min(numFrames, f + meanRad + 1);
    const localMean = (prefix[b] - prefix[a]) / Math.max(1, b - a);
    if (val <= localMean * localMeanMult + minPeakFloor * 0.45) continue;

    const y0 = normCurve[f - 1];
    const y1 = normCurve[f];
    const y2 = normCurve[f + 1];
    const denom = y0 - 2 * y1 + y2;
    const offset =
      Math.abs(denom) > 1e-7
        ? Math.max(-0.5, Math.min(0.5, (0.5 * (y0 - y2)) / denom))
        : 0;
    const exactT = Number(((f + offset) * exactFrameSec).toFixed(3));
    if (exactT < 0.08 || exactT > durationSec - 0.12) continue;

    const intensity = Number(Math.max(0.28, Math.min(1, 0.22 + val * 0.78)).toFixed(3));

    const hit: BeatHit = {
      time: exactT,
      intensity,
      band: forcedBand ?? classifyBandAt(f),
    };

    if (candidates.length === 0) {
      candidates.push({ hit, score: val });
      continue;
    }

    const prev = candidates[candidates.length - 1];
    const dt = exactT - prev.hit.time;
    if (dt >= minSpacingSec) {
      candidates.push({ hit, score: val });
    } else if (val > prev.score * 1.1) {
      candidates[candidates.length - 1] = { hit, score: val };
    }
  }

  return candidates.map((c) => c.hit);
}

/**
 * Multi-mode FFT spectral SuperFlux + stereo Mid-Side harmonic vocal onset analyzer:
 * - 'rhythm': Tracks real kicks (38-155Hz), snares (155-320Hz + broadband crack), and hi-hat/clap accents
 *   WITHOUT muting kicks when a loud vocalist sings simultaneously!
 * - 'vocal': Uses stereo center-weighting (when sideSamples provided) + harmonic formant prominence
 *   (280-3400Hz) to track singing syllable attacks EVEN over loud kicks/bass while rejecting pure drum bursts.
 * - 'mix': Combines real rhythm hits AND real vocal syllable/melody hits cleanly without duplicates.
 * - 'normal': Balanced full-mix transient cadence.
 *
 * Strictly returns zero hits (and bpmEstimate: 0) on silence or faint hiss.
 */
export function analyzeTrackRhythm(
  samples: Float32Array,
  sampleRate: number,
  startSec: number,
  durationSec: number,
  syncMode: SyncMode = 'mix',
  sideSamples?: Float32Array
): RhythmAnalysisResult {
  const safeDuration = Math.max(0.5, durationSec);
  const startSample = Math.max(0, Math.floor(startSec * sampleRate));
  const endSample = Math.min(
    samples.length,
    startSample + Math.floor(safeDuration * sampleRate)
  );
  const rawLen = endSample - startSample;

  if (rawLen < sampleRate * 0.2 || sampleRate <= 0) {
    return { hits: [], bpmEstimate: 0 };
  }

  // Fast boxcar decimation for high sample rates (>=32kHz -> ~22-24kHz) for crisp ~21Hz FFT bins
  const decim = sampleRate >= 32000 ? Math.max(1, Math.floor(sampleRate / 22050)) : 1;
  const effSr = sampleRate / decim;
  const signalLen = Math.floor(rawLen / decim);
  const signal = new Float32Array(signalLen);
  const hasStereoSide = Boolean(sideSamples && sideSamples.length >= endSample);
  const sideSig = hasStereoSide ? new Float32Array(signalLen) : undefined;
  let overallPeakAbs = 0;

  if (decim === 1) {
    for (let i = 0; i < signalLen; i++) {
      const v = samples[startSample + i];
      signal[i] = v;
      if (sideSig && sideSamples) sideSig[i] = sideSamples[startSample + i];
      const a = Math.abs(v);
      if (a > overallPeakAbs) overallPeakAbs = a;
    }
  } else {
    const invD = 1 / decim;
    for (let i = 0; i < signalLen; i++) {
      let acc = 0;
      let accSide = 0;
      const base = startSample + i * decim;
      for (let d = 0; d < decim; d++) {
        acc += samples[base + d];
        if (sideSamples && hasStereoSide) accSide += sideSamples[base + d];
      }
      const v = acc * invD;
      signal[i] = v;
      if (sideSig) sideSig[i] = accSide * invD;
      const a = Math.abs(v);
      if (a > overallPeakAbs) overallPeakAbs = a;
    }
  }

  // Fast exit for pure digital silence or faint -42 dBFS recording hiss
  if (overallPeakAbs < MIN_AUDIBLE_PEAK_RMS) {
    return { hits: [], bpmEstimate: 0 };
  }

  // Exact hop size and exact frame duration in seconds -> 0.000ms cumulative drift at any song length
  const hopSamples = Math.max(16, Math.round(effSr * 0.01));
  const exactFrameSec = hopSamples / effSr;
  const numFrames = Math.floor(signalLen / hopSamples);
  if (numFrames < 20) {
    return { hits: [], bpmEstimate: 0 };
  }

  const fftSize = effSr >= 15000 ? 1024 : 512;
  const { half, computeMagnitudeSpectrum } = createFftWorkspace(fftSize);
  const binHz = effSr / fftSize;

  // Spectral band ranges calibrated for real vocals, kicks, snares, and hats
  const bSub0 = Math.max(1, Math.floor(38 / binHz));
  const bSub1 = Math.max(bSub0 + 1, Math.min(half - 1, Math.round(155 / binHz)));
  const bBody1 = Math.max(bSub1 + 1, Math.min(half - 1, Math.round(320 / binHz)));
  const bVoc0 = Math.max(1, Math.floor(280 / binHz));
  const bVocCore0 = Math.max(bVoc0, Math.floor(550 / binHz));
  const bVocSplit = Math.max(bVoc0 + 2, Math.min(half - 2, Math.round(1200 / binHz)));
  const bVocCore1 = Math.max(bVocSplit, Math.min(half - 1, Math.round(2550 / binHz)));
  const bVoc1 = Math.max(bVocCore1, Math.min(half - 1, Math.round(3400 / binHz)));
  const bAir0 = Math.min(half - 2, Math.floor(3450 / binHz));
  const bAir1 = half - 1;

  const frameRms = new Float32Array(numFrames);
  const fLow = new Float32Array(numFrames);
  const fSubBody = new Float32Array(numFrames);
  const fMid = new Float32Array(numFrames);
  const fHigh = new Float32Array(numFrames);
  const rhythmFlux = new Float32Array(numFrames);
  const bpmKickFlux = new Float32Array(numFrames);
  const vocalFlux = new Float32Array(numFrames);
  const normalFlux = new Float32Array(numFrames);
  const vocalLowEnergy = new Float32Array(numFrames);
  const vocalHighEnergy = new Float32Array(numFrames);
  const harmonicEnergy = new Float32Array(numFrames);

  const magCurr = new Float32Array(half);
  const magLin = new Float32Array(half);
  const magSideLog = new Float32Array(half);
  const magSideLin = new Float32Array(half);
  const magPrev1 = new Float32Array(half);
  const magPrev2 = new Float32Array(half);

  let sumLow = 0;
  let sumMid = 0;
  let sumHigh = 0;
  let peakFrameRms = 0;
  let recentNoiseBurst = 0;

  for (let f = 0; f < numFrames; f++) {
    const center = f * hopSamples;
    const rStart = Math.max(0, center - (hopSamples >> 1));
    const rEnd = Math.min(signalLen, rStart + hopSamples);
    let sq = 0;
    for (let s = rStart; s < rEnd; s++) {
      const v = signal[s];
      sq += v * v;
    }
    const rms = Math.sqrt(sq / Math.max(1, rEnd - rStart));
    frameRms[f] = rms;
    if (rms > peakFrameRms) peakFrameRms = rms;

    computeMagnitudeSpectrum(signal, center, magCurr, magLin);
    if (sideSig) {
      computeMagnitudeSpectrum(sideSig, center, magSideLog, magSideLin);
    }

    if (f >= 2) {
      let subFlux = 0;
      let bodyFlux = 0;
      let airFlux = 0;
      let harmVocalFlux = 0;
      let harmPeakEnergySum = 0;
      let flatNoiseMidFlux = 0;
      let vocLowSum = 0;
      let vocHighSum = 0;
      let vocTotalFlux = 0;
      let vocActiveBins = 0;
      let centerRatioSum = 0;

      // 1. Sub-bass & Kick (38-155Hz)
      for (let b = bSub0; b <= bSub1; b++) {
        const ref = Math.max(magPrev1[b], magPrev2[b]);
        const d = magCurr[b] - ref;
        if (d > 0) subFlux += d;
      }
      subFlux /= Math.sqrt(Math.max(1, bSub1 - bSub0 + 1));

      // 2. Snare/Tom Body (155-320Hz)
      for (let b = bSub1 + 1; b <= bBody1; b++) {
        const ref = Math.max(magPrev1[b], magPrev2[b]);
        const d = magCurr[b] - ref;
        if (d > 0) bodyFlux += d;
      }
      bodyFlux /= Math.sqrt(Math.max(1, bBody1 - bSub1));

      // 3. Hi-hat / Snare wires / Air (>3450Hz)
      for (let b = bAir0; b <= bAir1; b++) {
        const ref = Math.max(magPrev1[b], magPrev2[b]);
        const d = magCurr[b] - ref;
        if (d > 0) airFlux += d;
      }
      airFlux /= Math.sqrt(Math.max(1, bAir1 - bAir0 + 1));

      // 4. Stereo Center-Weighted Harmonic Vocal Formants (280-3400Hz)
      for (let b = bVoc0; b <= bVoc1; b++) {
        const val = magCurr[b];
        if (b <= bVocSplit) vocLowSum += val;
        else vocHighSum += val;

        // Stereo Mid-Side center isolation: lead vocals sit dead center (mid >> side),
        // while panned guitars, reverb tails, and wide synths leak heavily into side!
        let centerWeight = 1.0;
        if (sideSig) {
          const m = magLin[b];
          const s = magSideLin[b];
          centerWeight = Math.max(0.18, Math.min(1.0, (m - s * 0.62) / (m + s + 1e-5) + 0.35));
        }
        centerRatioSum += centerWeight;

        const nb0 = Math.max(1, b - 5);
        const nb1 = Math.min(half - 1, b + 5);
        let nbSum = 0;
        for (let nb = nb0; nb <= nb1; nb++) nbSum += magCurr[nb];
        const nbMean = nbSum / (nb1 - nb0 + 1);
        const harmonicPeakness = Math.max(0, val - nbMean * 1.1);

        const bLo = Math.max(1, b - 1);
        const bHi = Math.min(half - 1, b + 1);
        const ref = Math.max(
          magPrev1[bLo],
          magPrev1[b],
          magPrev1[bHi],
          magPrev2[b]
        );
        const d = Math.max(0, val - ref);
        vocTotalFlux += d;

        // Weight core human vocal intelligibility formants (550-2550Hz) higher
        const formantWeight = b >= bVocCore0 && b <= bVocCore1 ? 1.25 : 0.85;

        if (harmonicPeakness > 0.038) {
          harmVocalFlux +=
            d * (0.7 + harmonicPeakness * 4.2) * centerWeight * formantWeight;
          harmPeakEnergySum += harmonicPeakness * centerWeight * formantWeight;
          vocActiveBins++;
        } else {
          harmVocalFlux += d * 0.04;
          flatNoiseMidFlux += d;
        }
      }

      const vocCount = Math.max(1, bVoc1 - bVoc0 + 1);
      const vocSqrt = Math.sqrt(vocCount);
      const avgCenter = centerRatioSum / vocCount;
      vocalLowEnergy[f] = vocLowSum / Math.max(1, bVocSplit - bVoc0 + 1);
      vocalHighEnergy[f] = vocHighSum / Math.max(1, bVoc1 - bVocSplit);
      harmonicEnergy[f] = harmPeakEnergySum / vocSqrt;

      const avgHarmVocalFlux = harmVocalFlux / vocSqrt;
      const avgVocFlux = vocTotalFlux / vocSqrt;
      const avgFlatMidFlux = flatNoiseMidFlux / vocSqrt;

      // Track ONLY broadband percussive noise burst (hi-hats, claps, snares) across ~30ms
      // so real kicks NEVER erase a singer's vocal syllable occurring on the same beat!
      const instNoiseBurst = airFlux * 1.35 + avgFlatMidFlux * 0.95;
      recentNoiseBurst = Math.max(instNoiseBurst, recentNoiseBurst * 0.56);

      fLow[f] = subFlux * 1.9 + bodyFlux * 1.15;
      fSubBody[f] = subFlux + bodyFlux;
      fMid[f] = avgHarmVocalFlux * 1.35 + avgFlatMidFlux * 0.4;
      fHigh[f] = airFlux * 1.25 + avgFlatMidFlux * 0.35;

      // Kick-only BPM anchor curve (locked to true rhythmic pulse even in dense vocal mixes!)
      bpmKickFlux[f] = subFlux * 2.5 + bodyFlux * 1.05 + airFlux * 0.32;

      // Rhythm flux: ALWAYS preserve kick/snare low-end (even during loud vocals!).
      rhythmFlux[f] =
        subFlux * 2.15 + bodyFlux * 1.35 + airFlux * 0.95 + avgFlatMidFlux * 0.52;

      // Vocal flux: tracks pitched syllable attacks EVEN WITH DRUMS/BASS PLAYING simultaneously,
      // while rejecting pure broadband noise (hi-hats/snares) and steady instrumental bass pads.
      const harmSyllRise =
        f >= 5
          ? Math.max(
              0,
              harmonicEnergy[f] -
                0.5 * (harmonicEnergy[f - 3] + harmonicEnergy[f - 5])
            )
          : 0;
      const tonalRatio =
        avgHarmVocalFlux / (avgHarmVocalFlux + avgFlatMidFlux * 1.45 + airFlux * 1.15 + 1e-5);
      const isVocalCandidate = vocActiveBins >= 2 && tonalRatio >= 0.27;
      vocalFlux[f] = isVocalCandidate
        ? Math.max(
            0,
            (avgHarmVocalFlux * 1.45 + harmSyllRise * 2.15) *
              (0.65 + 0.55 * avgCenter) *
              Math.min(1.15, tonalRatio * 1.65) -
              recentNoiseBurst * 0.58
          )
        : 0;

      normalFlux[f] =
        subFlux * 1.3 + bodyFlux * 0.9 + avgVocFlux * 0.85 + airFlux * 0.65;

      sumLow += fLow[f];
      sumMid += fMid[f];
      sumHigh += fHigh[f];
    }

    magPrev2.set(magPrev1);
    magPrev1.set(magCurr);
  }

  // Zero rhythmFlux only on weak-low-end leading edges of solo harmonic vocal syllables (never touches real kicks/snares!)
  for (let f = 2; f < numFrames - 4; f++) {
    if (fSubBody[f] < 0.35) {
      let nearVoc = 0;
      for (let k = f; k <= f + 3; k++) {
        if (vocalFlux[k] > nearVoc) nearVoc = vocalFlux[k];
      }
      if (nearVoc > 0.28) {
        rhythmFlux[f] = 0;
      }
    }
  }

  // Gather active RMS distribution strictly above absolute silence floor
  const activeRmsSamples: number[] = [];
  for (let f = 0; f < numFrames; f += 2) {
    if (frameRms[f] >= ABS_SILENCE_RMS) {
      activeRmsSamples.push(frameRms[f]);
    }
  }

  if (peakFrameRms < MIN_AUDIBLE_PEAK_RMS || activeRmsSamples.length < 3) {
    return { hits: [], bpmEstimate: 0 };
  }

  activeRmsSamples.sort((a, b) => a - b);
  const medianActiveRms =
    activeRmsSamples[Math.floor(activeRmsSamples.length * 0.5)];
  const silentGateRms = Math.max(ABS_SILENCE_RMS * 1.4, medianActiveRms * 0.14);

  const meanLow = sumLow / numFrames + 1e-5;
  const meanMid = sumMid / numFrames + 1e-5;
  const meanHigh = sumHigh / numFrames + 1e-5;

  const prefixRms = new Float64Array(numFrames + 1);
  for (let f = 0; f < numFrames; f++) {
    prefixRms[f + 1] = prefixRms[f] + frameRms[f];
  }

  const localRmsAt = (frameIdx: number): number => {
    const a = Math.max(0, frameIdx - 6);
    const b = Math.min(numFrames, frameIdx + 6);
    return (prefixRms[b] - prefixRms[a]) / Math.max(1, b - a);
  };

  const peakRmsAt = (frameIdx: number): number => {
    const a = Math.max(0, frameIdx - 2);
    const b = Math.min(numFrames - 1, frameIdx + 2);
    let pk = 0;
    for (let k = a; k <= b; k++) {
      if (frameRms[k] > pk) pk = frameRms[k];
    }
    return pk;
  };

  const classifyBandAt = (frameIdx: number): FrequencyBand => {
    const f = Math.max(1, Math.min(numFrames - 2, Math.round(frameIdx)));
    const lScore = (Math.max(fLow[f - 1], fLow[f], fLow[f + 1]) / meanLow) * 1.15;
    const mScore = Math.max(fMid[f - 1], fMid[f], fMid[f + 1]) / meanMid;
    const hScore = Math.max(fHigh[f - 1], fHigh[f], fHigh[f + 1]) / meanHigh;
    if (lScore >= mScore && lScore >= hScore) return 'low';
    if (hScore > mScore && hScore > lScore) return 'high';
    return 'mid';
  };

  const { norm: normKick } = normalizeFluxCurve(bpmKickFlux, 18, 120, 0.03);
  const { norm: normRhythm } = normalizeFluxCurve(rhythmFlux, 18, 120, 0.03);
  const bpmEstimate = estimateBpmFromOnset(normKick, exactFrameSec);

  const computeRhythmHits = (): BeatHit[] => {
    return pickSpectralOnsetPeaks(
      normRhythm,
      exactFrameSec,
      safeDuration,
      0.115, // preserves fast 16th-note syncopation (dembow snare-to-kick 125ms gaps)
      1.26,
      0.19,
      localRmsAt,
      peakRmsAt,
      silentGateRms,
      classifyBandAt
    );
  };

  const computeVocalHits = (): BeatHit[] => {
    const { norm: normVocal } = normalizeFluxCurve(vocalFlux, 14, 105, 0.042);
    return pickSpectralOnsetPeaks(
      normVocal,
      exactFrameSec,
      safeDuration,
      0.145, // natural expressive vocal syllable cadence
      1.28,
      0.21,
      localRmsAt,
      peakRmsAt,
      silentGateRms,
      (f) => {
        const vhRatio =
          vocalHighEnergy[f] / (vocalLowEnergy[f] + vocalHighEnergy[f] + 0.001);
        return vhRatio > 0.51 ? 'high' : 'mid';
      }
    );
  };

  let finalHits: BeatHit[];

  if (syncMode === 'rhythm') {
    finalHits = computeRhythmHits();
  } else if (syncMode === 'vocal') {
    finalHits = computeVocalHits();
  } else if (syncMode === 'normal') {
    const { norm: normAll } = normalizeFluxCurve(normalFlux, 18, 115, 0.032);
    finalHits = pickSpectralOnsetPeaks(
      normAll,
      exactFrameSec,
      safeDuration,
      0.2,
      1.34,
      0.21,
      localRmsAt,
      peakRmsAt,
      silentGateRms,
      classifyBandAt
    );
  } else {
    // 'mix' (Ritmo + Voz): combine real drum hits + real vocal syllables without duplicates
    const rHits = computeRhythmHits();
    const vHits = computeVocalHits();
    const merged: BeatHit[] = rHits.map((h) => ({ ...h }));

    for (const vh of vHits) {
      let tooClose = false;
      for (let i = 0; i < merged.length; i++) {
        if (Math.abs(merged[i].time - vh.time) < 0.115) {
          tooClose = true;
          merged[i].intensity = Number(
            Math.min(1, Math.max(merged[i].intensity, vh.intensity * 0.96)).toFixed(3)
          );
          break;
        }
      }
      if (!tooClose && vh.intensity >= 0.32) {
        merged.push(vh);
      }
    }

    merged.sort((a, b) => a.time - b.time);
    finalHits = [];
    for (const h of merged) {
      if (
        finalHits.length === 0 ||
        h.time - finalHits[finalHits.length - 1].time >= 0.115
      ) {
        finalHits.push(h);
      }
    }
  }

  return {
    hits: finalHits,
    bpmEstimate: finalHits.length >= 3 ? bpmEstimate : 0,
  };
}

/**
 * Convenience wrapper returning detected beat hits for a slice.
 */
export function detectBeatsInSlice(
  samples: Float32Array,
  sampleRate: number,
  startSec: number,
  durationSec: number,
  syncMode: SyncMode = 'mix',
  sideSamples?: Float32Array
): BeatHit[] {
  return analyzeTrackRhythm(
    samples,
    sampleRate,
    startSec,
    durationSec,
    syncMode,
    sideSamples
  ).hits;
}

/**
 * Resolves the 3D instrument theme for a track, rotating cleanly through the 4 signature
 * aesthetics when set to 'auto'.
 */
export function resolveInstrumentTheme(
  preference: ThemePreference,
  trackIndex: number
): InstrumentTheme {
  if (preference !== 'auto') return preference;
  return THEME_ROTATION[trackIndex % THEME_ROTATION.length];
}
