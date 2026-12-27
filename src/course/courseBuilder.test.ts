import test from 'node:test';
import assert from 'node:assert/strict';
import { buildMarbleCourse, sampleCourseAtTime } from './courseBuilder';
import { resolveInstrumentTheme } from '../audio/audioAnalysis';
import type { MusicTrackClip } from '../types/music';

function makeMockClips(count: number): MusicTrackClip[] {
  return Array.from({ length: count }, (_, idx) => ({
    id: `clip-${idx}`,
    title: `Song ${idx + 1}`,
    totalDuration: 185,
    trimStart: 30,
    clipDuration: 10.0,
    sampleRate: 44100,
    waveformPeaks: Array(32).fill(0.5),
    hits: Array.from({ length: 14 }, (__, h) => ({
      time: Number((0.65 + h * 0.6).toFixed(2)),
      intensity: 0.75,
      band: h % 2 === 0 ? 'low' : 'high',
    })),
    themePreference: 'auto',
    resolvedTheme: resolveInstrumentTheme('auto', idx),
    isDemo: false,
  }));
}

test('buildMarbleCourse handles 15 tracks (>10 songs, 150s total) with continuous rail connections', () => {
  const clips = makeMockClips(15);
  const course = buildMarbleCourse(clips);

  assert.equal(course.segments.length, 15);
  assert.equal(course.totalDuration, 150);

  for (let i = 0; i < course.segments.length - 1; i++) {
    const exit = course.segments[i].exitPos;
    const nextEntry = course.segments[i + 1].entryPos;
    const dist = Math.hypot(
      exit.x - nextEntry.x,
      exit.y - nextEntry.y,
      exit.z - nextEntry.z
    );
    assert.ok(dist < 0.001, `Gap between segment ${i} and ${i + 1}: ${dist}`);
  }
});

test('sampleCourseAtTime places marble right above each pad at its exact hitTimeGlobal', () => {
  const clips = makeMockClips(4);
  const course = buildMarbleCourse(clips);

  const nonTilePads = course.pads.filter((p) => p.kind !== 'piano-tile');
  assert.ok(nonTilePads.length > 20);

  for (const pad of nonTilePads) {
    const sample = sampleCourseAtTime(course, pad.hitTimeGlobal);
    const expectedDist = course.marbleRadius + 0.14;
    const actualDist = Math.hypot(
      sample.position.x - pad.position.x,
      sample.position.y - pad.position.y,
      sample.position.z - pad.position.z
    );
    assert.ok(
      Math.abs(actualDist - expectedDist) < 0.03,
      `Marble missed pad ${pad.id} at t=${pad.hitTimeGlobal}: dist=${actualDist}, expected=${expectedDist}`
    );
  }
});

test('buildMarbleCourse generates periodic studio dioramas along long full-length songs', () => {
  const longDuration = 48;
  const hits = Array.from({ length: 75 }, (_, h) => ({
    time: Number((0.65 + h * 0.62).toFixed(2)),
    intensity: 0.78,
    band: (h % 3 === 0 ? 'low' : h % 3 === 1 ? 'mid' : 'high') as 'low' | 'mid' | 'high',
  }));
  const longTrack: MusicTrackClip = {
    id: 'long-1',
    title: 'Full Song 48s',
    totalDuration: longDuration,
    trimStart: 0,
    clipDuration: longDuration,
    sampleRate: 44100,
    waveformPeaks: Array(64).fill(0.5),
    hits,
    themePreference: 'auto',
    resolvedTheme: 'crystal-gems',
    isDemo: false,
  };

  const course = buildMarbleCourse([longTrack]);
  assert.equal(course.totalDuration, longDuration);
  assert.ok(course.dioramas.length >= 4, `Expected >= 4 dioramas on 48s track, got ${course.dioramas.length}`);

  const nonTilePads = course.pads.filter((p) => p.kind !== 'piano-tile');
  for (const pad of nonTilePads) {
    const sample = sampleCourseAtTime(course, pad.hitTimeGlobal);
    const expectedDist = course.marbleRadius + 0.14;
    const actualDist = Math.hypot(
      sample.position.x - pad.position.x,
      sample.position.y - pad.position.y,
      sample.position.z - pad.position.z
    );
    assert.ok(
      Math.abs(actualDist - expectedDist) < 0.03,
      `Marble missed pad ${pad.id} at t=${pad.hitTimeGlobal}`
    );
  }
});

test('buildMarbleCourse generates distinct 3D layouts per song and mapSeed and bridges long breaks with rails', () => {
  const songA: MusicTrackClip = {
    id: 'song-a',
    title: 'Fast Electronic Drop',
    totalDuration: 22,
    trimStart: 0,
    clipDuration: 22,
    sampleRate: 44100,
    waveformPeaks: Array(32).fill(0.5),
    bpmEstimate: 140,
    hits: [
      { time: 0.8, intensity: 0.8, band: 'low' },
      { time: 1.22, intensity: 0.9, band: 'low' },
      { time: 1.64, intensity: 0.7, band: 'high' },
      // 2.6s breakdown gap -> must insert a rail arc!
      { time: 4.24, intensity: 0.95, band: 'low' },
      { time: 4.66, intensity: 0.85, band: 'mid' },
      { time: 5.08, intensity: 0.8, band: 'low' },
    ],
    themePreference: 'auto',
    resolvedTheme: 'speaker-cubes',
    isDemo: false,
  };

  const songB: MusicTrackClip = {
    ...songA,
    id: 'song-b',
    title: 'Chill Acoustic Ballad',
    totalDuration: 31,
    clipDuration: 31,
    bpmEstimate: 84,
    hits: [
      { time: 1.1, intensity: 0.55, band: 'high' },
      { time: 1.82, intensity: 0.62, band: 'mid' },
      { time: 2.54, intensity: 0.58, band: 'high' },
      { time: 3.26, intensity: 0.65, band: 'mid' },
      { time: 3.98, intensity: 0.7, band: 'high' },
    ],
  };

  const courseA = buildMarbleCourse([songA], 0);
  const courseB = buildMarbleCourse([songB], 0);
  const courseA2 = buildMarbleCourse([songA], 1);

  assert.ok(
    courseA.arcs.some((a) => a.type === 'rail' && a.startTime >= 1.6 && a.endTime <= 4.3),
    'Expected rail bridge inside long 2.6s musical breakdown'
  );

  // Verify songA and songB do NOT produce the same pad layout
  const dx = Math.abs(courseA.pads[0].position.x - courseB.pads[0].position.x);
  const dy = Math.abs(courseA.pads[0].position.y - courseB.pads[0].position.y);
  assert.ok(dx + dy > 0.2, 'Different songs must generate distinct pad coordinates');

  // Verify mapSeed regeneration changes the course layout
  const seedDiff = courseA.pads.reduce(
    (acc, p, idx) =>
      acc +
      Math.abs(p.position.x - (courseA2.pads[idx]?.position.x ?? 0)) +
      Math.abs(p.position.y - (courseA2.pads[idx]?.position.y ?? 0)),
    0
  );
  assert.ok(seedDiff > 0.5, 'Incrementing mapSeed must produce a fresh 3D layout');

  // Ensure exact physical marble hit alignment even across rail-bridged breaks
  for (const pad of courseA.pads) {
    const sample = sampleCourseAtTime(courseA, pad.hitTimeGlobal);
    const expectedDist = courseA.marbleRadius + 0.14;
    const actualDist = Math.hypot(
      sample.position.x - pad.position.x,
      sample.position.y - pad.position.y,
      sample.position.z - pad.position.z
    );
    assert.ok(
      Math.abs(actualDist - expectedDist) < 0.03,
      `Marble missed pad ${pad.id} at t=${pad.hitTimeGlobal}: dist=${actualDist}`
    );
  }
});

test('buildMarbleCourse generates zero bounce pads and only a silent rail for silent audio', () => {
  const silentTrack: MusicTrackClip = {
    id: 'silent-1',
    title: 'Silencio Total',
    totalDuration: 10,
    trimStart: 0,
    clipDuration: 10,
    sampleRate: 44100,
    waveformPeaks: Array(32).fill(0.02),
    hits: [],
    bpmEstimate: 0,
    themePreference: 'auto',
    resolvedTheme: 'rubber-pads',
    isDemo: false,
  };

  const course = buildMarbleCourse([silentTrack]);
  assert.equal(course.pads.length, 0, 'Silent track must produce 0 bounce pads');
  assert.equal(course.arcs.length, 1, 'Silent track should have 1 continuous rail arc');
  assert.equal(course.arcs[0].type, 'rail', 'Silent track arc must be a rolling rail');
  assert.equal(course.totalDuration, 10);
});
