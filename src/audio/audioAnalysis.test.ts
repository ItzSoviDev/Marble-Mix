import test from 'node:test';
import assert from 'node:assert/strict';
import {
  clampTrimWindow,
  computeWaveformPeaks,
  detectBeatsInSlice,
  resolveInstrumentTheme,
} from './audioAnalysis';

test('clampTrimWindow preserves full song duration by default and supports optional start offset', () => {
  const fullSong = clampTrimWindow(0, 185);
  assert.equal(fullSong.trimStart, 0);
  assert.equal(fullSong.clipDuration, 185);

  const offsetTrim = clampTrimWindow(45, 210);
  assert.equal(offsetTrim.trimStart, 45);
  assert.equal(offsetTrim.clipDuration, 165);

  const nearEnd = clampTrimWindow(209.8, 210);
  assert.equal(nearEnd.trimStart, 209.5);
  assert.equal(nearEnd.clipDuration, 0.5);
});

test('detectBeatsInSlice synchronizes beats accurately across quiet verses and loud drops', () => {
  const sr = 8000;
  const duration = 26;
  const samples = new Float32Array(sr * duration);

  // Quiet verse 1.0s..11.0s (amp 0.14) and loud chorus drop 13.0s..24.0s (amp 0.90)
  const expectedBeats: number[] = [];
  for (let beatT = 1.0; beatT <= 10.5; beatT += 0.5) {
    expectedBeats.push(beatT);
    const center = Math.floor(beatT * sr);
    for (let k = 0; k < 320 && center + k < samples.length; k++) {
      samples[center + k] =
        0.14 * Math.sin(2 * Math.PI * 120 * (k / sr)) * Math.exp(-k / 75);
    }
  }
  for (let beatT = 13.0; beatT <= 24.0; beatT += 0.5) {
    expectedBeats.push(beatT);
    const center = Math.floor(beatT * sr);
    for (let k = 0; k < 360 && center + k < samples.length; k++) {
      samples[center + k] =
        0.9 * Math.sin(2 * Math.PI * 95 * (k / sr)) * Math.exp(-k / 90);
    }
  }

  const hits = detectBeatsInSlice(samples, sr, 0, duration);
  const quietHits = hits.filter((h) => h.time >= 0.9 && h.time <= 11.0);
  const loudHits = hits.filter((h) => h.time >= 12.9 && h.time <= 24.1);

  assert.ok(quietHits.length >= 14, `Expected >= 14 quiet verse hits, got ${quietHits.length}`);
  assert.ok(loudHits.length >= 16, `Expected >= 16 loud chorus hits, got ${loudHits.length}`);

  // Verify tight temporal alignment (within ±25ms of actual transient onsets)
  let alignedCount = 0;
  for (const bt of expectedBeats) {
    const nearest = hits.reduce(
      (best, h) => Math.min(best, Math.abs(h.time - bt)),
      Infinity
    );
    if (nearest <= 0.025) alignedCount++;
  }
  assert.ok(
    alignedCount >= expectedBeats.length * 0.85,
    `Expected >=85% beats within ±25ms, got ${alignedCount}/${expectedBeats.length}`
  );

  for (let i = 1; i < hits.length; i++) {
    assert.ok(hits[i].time > hits[i - 1].time, 'Hits must be strictly increasing');
    assert.ok(hits[i].intensity >= 0.25 && hits[i].intensity <= 1.0);
  }
});

test('computeWaveformPeaks returns requested bucket count in [0, 1]', () => {
  const samples = new Float32Array(4000).map((_, i) => Math.sin(i * 0.05) * 0.6);
  const peaks = computeWaveformPeaks(samples, 64);
  assert.equal(peaks.length, 64);
  for (const p of peaks) {
    assert.ok(p > 0 && p <= 1);
  }
});

test('resolveInstrumentTheme rotates across all 4 styles when auto', () => {
  const themes = [0, 1, 2, 3, 4].map((i) => resolveInstrumentTheme('auto', i));
  assert.equal(new Set(themes.slice(0, 4)).size, 4);
  assert.equal(themes[4], themes[0]);
});

test('analyzeTrackRhythm estimates BPM and does not inject fake beats into silent breaks', async () => {
  const { analyzeTrackRhythm } = await import('./audioAnalysis');
  const sr = 8000;
  const duration = 12;
  const samples = new Float32Array(sr * duration);

  // Beat at 120 BPM (0.5s) from 0.5s..4.0s, then 3.5s silence, then 8.0s..11.0s
  const injectKick = (beatT: number) => {
    const center = Math.floor(beatT * sr);
    for (let k = 0; k < 340 && center + k < samples.length; k++) {
      samples[center + k] =
        0.75 * Math.sin(2 * Math.PI * 105 * (k / sr)) * Math.exp(-k / 80);
    }
  };
  for (let t = 0.5; t <= 4.0; t += 0.5) injectKick(t);
  for (let t = 8.0; t <= 11.0; t += 0.5) injectKick(t);

  const { hits, bpmEstimate } = analyzeTrackRhythm(samples, sr, 0, duration);
  assert.ok(bpmEstimate >= 114 && bpmEstimate <= 126, `Expected ~120 BPM, got ${bpmEstimate}`);

  const breakHits = hits.filter((h) => h.time > 4.4 && h.time < 7.7);
  assert.equal(
    breakHits.length,
    0,
    `Expected zero fake metronome beats in silent breakdown, got ${breakHits.length}`
  );
});

test('analyzeTrackRhythm separates rhythm, vocal, mix, and normal modes accurately', async () => {
  const { analyzeTrackRhythm } = await import('./audioAnalysis');
  const sr = 16000;
  const duration = 10;
  const samples = new Float32Array(sr * duration);

  // Drum kicks every 0.6s (100 BPM)
  for (let t = 0.6; t <= 9.0; t += 0.6) {
    const c = Math.floor(t * sr);
    for (let k = 0; k < 1200 && c + k < samples.length; k++) {
      samples[c + k] +=
        0.7 * Math.sin(2 * Math.PI * 85 * (k / sr)) * Math.exp(-k / 240);
    }
  }

  // Syncopated vocal-band formant syllables (1400 Hz + 2100 Hz) at 0.3s offsets & rapid phrases
  const vocalTimes = [0.9, 1.45, 2.15, 2.7, 3.35, 3.9, 4.55, 5.1, 5.75, 6.3, 6.95, 7.5];
  for (const vt of vocalTimes) {
    const c = Math.floor(vt * sr);
    for (let k = 0; k < 1600 && c + k < samples.length; k++) {
      const dt = k / sr;
      const env = Math.exp(-k / 420);
      samples[c + k] +=
        0.48 * (Math.sin(2 * Math.PI * 1350 * dt) + 0.6 * Math.sin(2 * Math.PI * 2250 * dt)) * env;
    }
  }

  const rhythmRes = analyzeTrackRhythm(samples, sr, 0, duration, 'rhythm');
  const vocalRes = analyzeTrackRhythm(samples, sr, 0, duration, 'vocal');
  const mixRes = analyzeTrackRhythm(samples, sr, 0, duration, 'mix');
  const normalRes = analyzeTrackRhythm(samples, sr, 0, duration, 'normal');

  assert.ok(rhythmRes.hits.length >= 10, `Expected >=10 rhythm hits, got ${rhythmRes.hits.length}`);
  assert.ok(vocalRes.hits.length >= 8, `Expected >=8 vocal hits, got ${vocalRes.hits.length}`);
  assert.ok(
    mixRes.hits.length > rhythmRes.hits.length,
    `Expected mix (${mixRes.hits.length}) to include vocal syllables beyond pure rhythm (${rhythmRes.hits.length})`
  );
  assert.ok(normalRes.hits.length >= 10, `Expected >=10 normal hits, got ${normalRes.hits.length}`);
});

test('analyzeTrackRhythm locks onto syncopated dembow drums and vibrato vocal syllables over continuous bass', async () => {
  const { analyzeTrackRhythm } = await import('./audioAnalysis');
  const sr = 22050;
  const dur = 8;
  const s = new Float32Array(sr * dur);

  // Continuous warm bass pad
  for (let i = 0; i < s.length; i++) {
    const t = i / sr;
    s[i] = 0.28 * Math.sin(2 * Math.PI * 65 * t) + 0.14 * Math.sin(2 * Math.PI * 195 * t);
  }
  // Dembow kicks every 0.5s + offbeat broadband snares at +0.375s
  for (let b = 0.5; b < 7.5; b += 0.5) {
    const ck = Math.floor(b * sr);
    for (let k = 0; k < 2400 && ck + k < s.length; k++) {
      const dt = k / sr;
      s[ck + k] +=
        0.65 * Math.sin(2 * Math.PI * (55 + 90 * Math.exp(-dt * 28)) * dt) * Math.exp(-dt * 14);
    }
    const cs = Math.floor((b + 0.375) * sr);
    for (let k = 0; k < 1800 && cs + k < s.length; k++) {
      const dt = k / sr;
      const noise = (Math.sin(k * 12.9898) * 43758.5453) % 1;
      s[cs + k] +=
        (0.28 * Math.sin(2 * Math.PI * 200 * dt) + 0.35 * noise) * Math.exp(-dt * 24);
    }
  }
  // Vibrato singing syllables
  const vTimes = [0.72, 1.22, 1.72, 2.22, 2.72, 3.22, 4.18, 4.68, 5.18, 5.68];
  for (const vt of vTimes) {
    const cv = Math.floor(vt * sr);
    for (let k = 0; k < 4400 && cv + k < s.length; k++) {
      const dt = k / sr;
      const attack = Math.min(1, dt / 0.025);
      const vib = 1 + 0.012 * Math.sin(2 * Math.PI * 5.5 * dt);
      const f0 = 330 * vib;
      const v =
        0.25 *
        (Math.sin(2 * Math.PI * f0 * dt) +
          0.7 * Math.sin(2 * Math.PI * f0 * 2 * dt) +
          0.5 * Math.sin(2 * Math.PI * f0 * 4 * dt));
      s[cv + k] += v * attack * Math.exp(-dt * 5.5);
    }
  }

  const rhythmHits = analyzeTrackRhythm(s, sr, 0, dur, 'rhythm').hits;
  const vocalHits = analyzeTrackRhythm(s, sr, 0, dur, 'vocal').hits;
  const mixHits = analyzeTrackRhythm(s, sr, 0, dur, 'mix').hits;

  // Verify offbeat snare + following kick are both caught
  const hasOffbeatSnare = rhythmHits.some((h) => Math.abs(h.time - 0.875) <= 0.03);
  const hasKickAfterSnare = rhythmHits.some((h) => Math.abs(h.time - 1.0) <= 0.03);
  assert.ok(hasOffbeatSnare, 'Rhythm must catch syncopated offbeat snare');
  assert.ok(hasKickAfterSnare, 'Rhythm must catch kick 125ms after snare');

  // Verify vocal syllables tracked accurately
  let matchedVocals = 0;
  for (const vt of vTimes) {
    if (vocalHits.some((h) => Math.abs(h.time - vt) <= 0.035)) matchedVocals++;
  }
  assert.ok(matchedVocals >= 9, `Expected >=9/10 vibrato vocal syllables matched, got ${matchedVocals}`);
  assert.ok(mixHits.length > rhythmHits.length, 'Mix should combine both dembow beats and vocals');
});

test('analyzeTrackRhythm returns zero hits and zero BPM on pure silence and -65 dBFS hiss', async () => {
  const { analyzeTrackRhythm, computeWaveformPeaks } = await import('./audioAnalysis');
  const sr = 44100;

  const silent = new Float32Array(sr * 10);
  const silentRes = analyzeTrackRhythm(silent, sr, 0, 10, 'mix');
  assert.equal(silentRes.hits.length, 0, 'Pure silence must emit 0 hits');
  assert.equal(silentRes.bpmEstimate, 0, 'Pure silence must emit 0 BPM');
  assert.ok(
    Math.max(...computeWaveformPeaks(silent, 32)) <= 0.03,
    'Silent waveform must stay flat'
  );

  const hiss = new Float32Array(sr * 10);
  let seed = 42;
  for (let i = 0; i < hiss.length; i++) {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    hiss[i] = ((seed / 4294967296) * 2 - 1) * 0.0006; // ~-64 dBFS hiss
  }
  const hissRes = analyzeTrackRhythm(hiss, sr, 0, 10, 'mix');
  assert.equal(hissRes.hits.length, 0, 'Faint background hiss must emit 0 hits');
  assert.equal(hissRes.bpmEstimate, 0, 'Faint background hiss must emit 0 BPM');
});

test('analyzeTrackRhythm keeps zero cumulative drift across 60s at 44.1kHz', async () => {
  const { analyzeTrackRhythm } = await import('./audioAnalysis');
  const sr = 44100;
  const duration = 60;
  const samples = new Float32Array(sr * duration);

  for (let t = 0.5; t < 59.5; t += 0.5) {
    const c = Math.floor(t * sr);
    for (let k = 0; k < 2000 && c + k < samples.length; k++) {
      const dt = k / sr;
      samples[c + k] += 0.8 * Math.sin(2 * Math.PI * 90 * dt) * Math.exp(-dt * 20);
    }
  }

  const hits = analyzeTrackRhythm(samples, sr, 0, duration, 'rhythm').hits;
  for (const expectedT of [50.0, 51.0, 52.0, 53.0]) {
    const nearest = hits.reduce(
      (best, h) => Math.min(best, Math.abs(h.time - expectedT)),
      Infinity
    );
    assert.ok(
      nearest <= 0.02,
      `Expected beat at ${expectedT}s within ±20ms at 44.1kHz, got delta=${nearest}s`
    );
  }
});

test('vocal mode emits zero false hits on instrumental track with bass pad, kicks, and hi-hats', async () => {
  const { analyzeTrackRhythm } = await import('./audioAnalysis');
  const sr = 44100;
  const dur = 12;
  const dense = new Float32Array(sr * dur);
  for (let i = 0; i < dense.length; i++) {
    const t = i / sr;
    dense[i] =
      0.25 * Math.sin(2 * Math.PI * 55 * t) +
      0.12 * Math.sin(2 * Math.PI * 220 * t) +
      0.1 * Math.sin(2 * Math.PI * 330 * t);
  }
  for (let b = 0.5; b < 11.5; b += 0.5) {
    const ck = Math.floor(b * sr);
    for (let k = 0; k < 2600 && ck + k < dense.length; k++) {
      const dt = k / sr;
      dense[ck + k] +=
        0.7 * Math.sin(2 * Math.PI * (52 + 90 * Math.exp(-dt * 30)) * dt) * Math.exp(-dt * 14);
    }
    const ch = Math.floor((b + 0.25) * sr);
    for (let k = 0; k < 900 && ch + k < dense.length; k++) {
      const dt = k / sr;
      dense[ch + k] +=
        0.14 * ((Math.sin(k * 91.7) * 43758.5) % 1) * Math.exp(-dt * 45);
    }
  }
  const vocalRes = analyzeTrackRhythm(dense, sr, 0, dur, 'vocal');
  assert.equal(
    vocalRes.hits.length,
    0,
    `Expected 0 false vocal hits on pure instrumental track, got ${vocalRes.hits.length}`
  );
});

test('stereo mid-side vocal + simultaneous loud kicks + 126 BPM lock accurately', async () => {
  const { analyzeTrackRhythm } = await import('./audioAnalysis');
  const sr = 22050;
  const dur = 10;
  const stepSec = 60 / 126; // exact 126 BPM (~0.476s per kick)
  const mid = new Float32Array(sr * dur);
  const side = new Float32Array(sr * dur);

  // Heavy kick every beat at 126 BPM + wide stereo hi-hat/synth bed
  for (let b = 0.4; b < dur - 0.5; b += stepSec) {
    const ck = Math.floor(b * sr);
    for (let k = 0; k < 2800 && ck + k < mid.length; k++) {
      const dt = k / sr;
      mid[ck + k] +=
        0.72 * Math.sin(2 * Math.PI * (48 + 100 * Math.exp(-dt * 28)) * dt) * Math.exp(-dt * 13);
    }
    const ch = Math.floor((b + stepSec * 0.5) * sr);
    for (let k = 0; k < 1000 && ch + k < mid.length; k++) {
      const dt = k / sr;
      const hat = 0.16 * ((Math.sin(k * 78.23) * 43758.54) % 1) * Math.exp(-dt * 38);
      mid[ch + k] += hat * 0.5;
      side[ch + k] += hat * 0.85;
    }
  }

  // Center-panned singing syllables (some colliding RIGHT ON the kick drum!)
  const vTimes = [0.876, 1.352, 1.828, 2.54, 3.02, 3.74, 4.21, 4.92, 5.4, 6.1];
  for (const vt of vTimes) {
    const cv = Math.floor(vt * sr);
    for (let k = 0; k < 4200 && cv + k < mid.length; k++) {
      const dt = k / sr;
      const att = Math.min(1, dt / 0.02);
      const env = att * Math.exp(-dt * 5.2);
      const f0 = 380;
      const sig =
        0.34 *
        (Math.sin(2 * Math.PI * f0 * dt) +
          0.75 * Math.sin(2 * Math.PI * f0 * 2 * dt) +
          0.6 * Math.sin(2 * Math.PI * f0 * 3 * dt) +
          0.35 * Math.sin(2 * Math.PI * f0 * 5 * dt)) *
        env;
      mid[cv + k] += sig;
    }
  }

  const rhythmRes = analyzeTrackRhythm(mid, sr, 0, dur, 'rhythm', side);
  const vocalRes = analyzeTrackRhythm(mid, sr, 0, dur, 'vocal', side);

  assert.ok(
    rhythmRes.bpmEstimate >= 121 && rhythmRes.bpmEstimate <= 131,
    `Expected ~126 BPM (not 84 BPM triplet), got ${rhythmRes.bpmEstimate}`
  );
  // Kicks coinciding with loud vocals must NOT be muted!
  let matchedKicks = 0;
  let totalKicks = 0;
  for (let b = 0.4; b < dur - 0.5; b += stepSec) {
    totalKicks++;
    if (rhythmRes.hits.some((h) => Math.abs(h.time - b) <= 0.035)) matchedKicks++;
  }
  assert.ok(
    matchedKicks >= totalKicks * 0.85,
    `Expected >=85% kicks locked even during loud vocals, got ${matchedKicks}/${totalKicks}`
  );

  let matchedVocals = 0;
  for (const vt of vTimes) {
    if (vocalRes.hits.some((h) => Math.abs(h.time - vt) <= 0.045)) matchedVocals++;
  }
  assert.ok(
    matchedVocals >= 8,
    `Expected >=8/10 stereo center vocal syllables detected over loud kicks, got ${matchedVocals}`
  );
});
