import type {
  BuiltCourse,
  CourseArcSegment,
  CoursePadNode,
  CourseSegmentInfo,
  DioramaKind,
  DioramaPlacement,
  FrequencyBand,
  InstrumentTheme,
  MarbleSample,
  MusicTrackClip,
  PadVisualKind,
  Vec3,
} from '../types/music';

const GRAVITY = 28.0; // tuned for crisp, weighty 3D marble arcs
const MARBLE_RADIUS = 0.38;

const CRYSTAL_COLORS = [0xffc83d, 0xff5e7e, 0xff8c42, 0x2de2e6, 0x3b82f6];
const SPEAKER_COLORS = [0xe83cff, 0x3bf4fb, 0xd8ff3f, 0xff6a3d];
const RUBBER_COLORS = [0x1ea8ff, 0x38bdf8, 0x0ea5e9, 0x22d3ee];
const PRISM_COLORS = [0xff47b5, 0xc056ff, 0xf43f9c, 0x818cf8];

const WALL_STUDIO_TINTS = [
  0x434f64, // classic matte studio slate-blue
  0x394d5c, // deep petrol teal-slate
  0x45445e, // dusk indigo-slate
  0x3a4a4e, // cool sage charcoal
  0x4c4857, // warm plum-graphite
  0x374661, // midnight cobalt
];

const DIORAMA_ORDER: DioramaKind[] = [
  'computer',
  'corkboard',
  'train',
  'island',
  'badges',
];

type ChoreographyMode =
  | 'zigzag'
  | 'cascade'
  | 'wide-pendulum'
  | 'tight-groove'
  | 'wall-sweep';

function hashTrackSeed(track: MusicTrackClip, mapSeed: number): number {
  let h = (2166136261 ^ (mapSeed * 16777619)) >>> 0;
  const key = `${track.title}|${Math.round(track.totalDuration * 100)}|${track.hits.length}|${track.bpmEstimate ?? 120}`;
  for (let i = 0; i < key.length; i++) {
    h ^= key.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  const sampleCount = Math.min(8, track.hits.length);
  for (let i = 0; i < sampleCount; i++) {
    h ^= Math.round(track.hits[i].time * 1000);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function createRng(seed: number): () => number {
  let s = seed >>> 0 || 1;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

function lerpVec3(a: Vec3, b: Vec3, t: number): Vec3 {
  return {
    x: lerp(a.x, b.x, t),
    y: lerp(a.y, b.y, t),
    z: lerp(a.z, b.z, t),
  };
}

function normalizeVec3(v: Vec3): Vec3 {
  const len = Math.hypot(v.x, v.y, v.z) || 1;
  return { x: v.x / len, y: v.y / len, z: v.z / len };
}

/**
 * Selects each 3D pad's visual instrument directly from the hit's acoustic band & intensity
 * when themePreference is 'auto', or honors the user's manual instrument override.
 */
function padKindForHit(
  preference: InstrumentTheme,
  phraseTheme: InstrumentTheme,
  band: FrequencyBand,
  intensity: number,
  hitIdx: number,
  isManualOverride: boolean
): PadVisualKind {
  const theme = isManualOverride ? preference : phraseTheme;
  if (isManualOverride) {
    switch (theme) {
      case 'rubber-pads':
        return 'rubber-pad';
      case 'crystal-gems':
        return 'crystal-gem';
      case 'speaker-cubes':
        return 'speaker-cube';
      case 'piano-prisms':
        return hitIdx % 4 === 0 ? 'piano-tile' : 'glass-prism';
    }
  }

  // Acoustic sound-to-instrument mapping so each kick, snare, and synth sparkle looks distinct!
  if (band === 'low') {
    return intensity >= 0.62 ? 'speaker-cube' : 'rubber-pad';
  }
  if (band === 'high') {
    return 'crystal-gem';
  }
  // 'mid' snare/chords/vocals adapt to the phrase character
  if (theme === 'piano-prisms') {
    return hitIdx % 3 === 0 ? 'piano-tile' : 'glass-prism';
  }
  if (theme === 'speaker-cubes') {
    return intensity >= 0.68 ? 'speaker-cube' : 'rubber-pad';
  }
  return hitIdx % 4 === 0 ? 'piano-tile' : 'rubber-pad';
}

function padColorForKind(
  kind: PadVisualKind,
  hitIdx: number,
  band: FrequencyBand
): number {
  if (kind === 'piano-tile') return 0x67c8ff;
  if (kind === 'crystal-gem') {
    return CRYSTAL_COLORS[
      (hitIdx + (band === 'low' ? 2 : band === 'high' ? 3 : 0)) %
        CRYSTAL_COLORS.length
    ];
  }
  if (kind === 'speaker-cube') {
    return SPEAKER_COLORS[hitIdx % SPEAKER_COLORS.length];
  }
  if (kind === 'glass-prism') {
    return PRISM_COLORS[hitIdx % PRISM_COLORS.length];
  }
  return RUBBER_COLORS[hitIdx % RUBBER_COLORS.length];
}

function pickPhraseTheme(
  track: MusicTrackClip,
  phraseHits: MusicTrackClip['hits'],
  phraseIdx: number,
  rng: () => number
): InstrumentTheme {
  if (track.themePreference !== 'auto') {
    return track.themePreference;
  }
  let lowCount = 0;
  let highCount = 0;
  let intensitySum = 0;
  for (const h of phraseHits) {
    if (h.band === 'low') lowCount++;
    else if (h.band === 'high') highCount++;
    intensitySum += h.intensity;
  }
  const n = Math.max(1, phraseHits.length);
  const lowFrac = lowCount / n;
  const highFrac = highCount / n;
  const avgInt = intensitySum / n;

  const pool: InstrumentTheme[] = [];
  if (lowFrac > 0.34 || avgInt > 0.68) {
    pool.push('speaker-cubes', 'rubber-pads');
  }
  if (highFrac > 0.24) {
    pool.push('crystal-gems', 'piano-prisms');
  }
  if (pool.length === 0) {
    pool.push('rubber-pads', 'piano-prisms', 'crystal-gems', 'speaker-cubes');
  }
  const offset = Math.floor(rng() * pool.length);
  return pool[(phraseIdx + offset) % pool.length];
}

function pickPhraseMode(
  phraseHits: MusicTrackClip['hits'],
  bpmEstimate: number,
  rng: () => number
): ChoreographyMode {
  let sumDt = 0;
  for (let i = 1; i < phraseHits.length; i++) {
    sumDt += phraseHits[i].time - phraseHits[i - 1].time;
  }
  const avgDt = phraseHits.length > 1 ? sumDt / (phraseHits.length - 1) : 60 / bpmEstimate;
  const r = rng();

  if (avgDt < 0.32 || bpmEstimate >= 134) {
    return r < 0.48 ? 'cascade' : r < 0.8 ? 'tight-groove' : 'zigzag';
  }
  if (avgDt > 0.56 || bpmEstimate <= 96) {
    return r < 0.55 ? 'wide-pendulum' : 'wall-sweep';
  }
  const modes: ChoreographyMode[] = [
    'zigzag',
    'cascade',
    'wide-pendulum',
    'wall-sweep',
    'tight-groove',
  ];
  return modes[Math.floor(r * modes.length) % modes.length];
}

/**
 * Builds a deterministic, song-driven 3D marble course from the user's tracks.
 * Adapts wall palette, entry ramp, phrase choreography, rail bridges, and pad instruments
 * directly to each song's BPM, spectral balance, and beat timestamps.
 */
export function buildMarbleCourse(
  tracks: MusicTrackClip[],
  mapSeed = 0
): BuiltCourse {
  if (tracks.length === 0) {
    return {
      totalDuration: 0,
      gravity: GRAVITY,
      marbleRadius: MARBLE_RADIUS,
      wallTintHex: WALL_STUDIO_TINTS[0],
      segments: [],
      arcs: [],
      pads: [],
      dioramas: [],
    };
  }

  const primary = tracks[0];
  const primarySeed = hashTrackSeed(primary, mapSeed);
  const wallTintHex = WALL_STUDIO_TINTS[primarySeed % WALL_STUDIO_TINTS.length];

  const segments: CourseSegmentInfo[] = [];
  const arcs: CourseArcSegment[] = [];
  const pads: CoursePadNode[] = [];
  const dioramas: DioramaPlacement[] = [];

  let globalTime = 0;
  const firstFlow = primarySeed % 2 === 0 ? 1 : -1;
  let cursorPos: Vec3 = {
    x: firstFlow > 0 ? -4.8 : 4.8,
    y: 2.0,
    z: 1.55,
  };

  for (let tIdx = 0; tIdx < tracks.length; tIdx++) {
    const track = tracks[tIdx];
    const songSeed = hashTrackSeed(track, mapSeed + tIdx * 31);
    const rng = createRng(songSeed);
    const bpm = track.bpmEstimate ?? 120;

    const duration = Math.max(1.0, track.clipDuration);
    const segStartTime = globalTime;
    const segEndTime = segStartTime + duration;
    const entryPos = { ...cursorPos };

    const flowDir = tIdx === 0 ? firstFlow : rng() > 0.45 ? -1 : 1;
    const theme = track.resolvedTheme;
    const isManualOverride = track.themePreference !== 'auto';

    // 1. Entry section: glide smoothly onto the very first actual musical beat.
    //    If the audio is silent (0 real hits detected), NEVER invent fake pads: build a flat silent rail.
    const rawHits = track.hits;
    const usableHits = rawHits.filter(
      (h) => h.time >= 0.08 && h.time <= duration - 0.12
    );

    if (usableHits.length === 0) {
      const silentLen = Math.min(8.0, Math.max(2.6, duration * 0.45));
      const exitEndPos: Vec3 = {
        x: Math.max(-5.5, Math.min(5.5, entryPos.x + flowDir * silentLen)),
        y: entryPos.y - Math.min(1.6, 0.35 + duration * 0.04),
        z: 1.55,
      };
      const midPos: Vec3 = {
        x: lerp(entryPos.x, exitEndPos.x, 0.5),
        y: lerp(entryPos.y, exitEndPos.y, 0.52) - 0.12,
        z: 1.55,
      };
      const outVel: Vec3 = {
        x: (exitEndPos.x - entryPos.x) / duration,
        y: (exitEndPos.y - entryPos.y) / duration,
        z: 0,
      };
      arcs.push({
        type: 'rail',
        trackIndex: tIdx,
        startTime: segStartTime,
        endTime: segEndTime,
        startPos: { ...entryPos },
        endPos: { ...exitEndPos },
        startVel: outVel,
        railPoints: [{ ...entryPos }, midPos, { ...exitEndPos }],
      });

      const dioramaAnchor: Vec3 = {
        x: lerp(entryPos.x, exitEndPos.x, 0.5),
        y: entryPos.y + 1.85,
        z: 0.04,
      };
      dioramas.push({
        position: dioramaAnchor,
        kind: DIORAMA_ORDER[songSeed % DIORAMA_ORDER.length],
      });

      segments.push({
        trackIndex: tIdx,
        title: track.title,
        theme,
        startTime: segStartTime,
        endTime: segEndTime,
        entryPos,
        exitPos: exitEndPos,
        dioramaAnchor,
        dioramaKind: DIORAMA_ORDER[songSeed % DIORAMA_ORDER.length],
      });

      cursorPos = exitEndPos;
      globalTime = segEndTime;
      continue;
    }

    const activeHits = usableHits;

    const firstHitTime = activeHits[0].time;
    const launchGap = Math.max(0.14, Math.min(0.42, firstHitTime * 0.44));
    const introDur = Math.max(0.06, firstHitTime - launchGap);

    // Choose entry ramp style from the song's actual BPM & spectral character
    let lowCountAll = 0;
    for (const h of activeHits) if (h.band === 'low') lowCountAll++;
    const lowRatioAll = lowCountAll / Math.max(1, activeHits.length);

    const usePianoDeck =
      track.themePreference === 'piano-prisms' ||
      (bpm < 126 && lowRatioAll < 0.48 && songSeed % 3 !== 1);

    const deckLength = usePianoDeck
      ? Math.min(5.0, 2.4 + Math.min(2.6, introDur * 2.1))
      : Math.min(4.4, 1.8 + Math.min(2.6, introDur * 1.8));

    const deckEndPos: Vec3 = {
      x: entryPos.x + flowDir * deckLength,
      y: entryPos.y - (usePianoDeck ? 0.16 : 0.48 + Math.min(0.9, introDur * 0.32)),
      z: 1.55,
    };

    if (usePianoDeck) {
      arcs.push({
        type: 'piano-roll',
        trackIndex: tIdx,
        startTime: segStartTime,
        endTime: segStartTime + introDur,
        startPos: { ...entryPos },
        endPos: { ...deckEndPos },
        startVel: {
          x: (deckEndPos.x - entryPos.x) / introDur,
          y: (deckEndPos.y - entryPos.y) / introDur,
          z: 0,
        },
        railPoints: [
          { ...entryPos },
          lerpVec3(entryPos, deckEndPos, 0.5),
          { ...deckEndPos },
        ],
      });
    } else {
      const midRail: Vec3 = {
        x: lerp(entryPos.x, deckEndPos.x, 0.5),
        y: lerp(entryPos.y, deckEndPos.y, 0.64) - 0.3,
        z: 1.55,
      };
      arcs.push({
        type: 'rail',
        trackIndex: tIdx,
        startTime: segStartTime,
        endTime: segStartTime + introDur,
        startPos: { ...entryPos },
        endPos: { ...deckEndPos },
        startVel: {
          x: (deckEndPos.x - entryPos.x) / introDur,
          y: (deckEndPos.y - entryPos.y) / introDur,
          z: 0,
        },
        railPoints: [{ ...entryPos }, midRail, { ...deckEndPos }],
      });
    }

    // 2. Group hits into musical phrases (splitting at long pauses >1.15s or every 6..10 hits)
    const phrases: { startIdx: number; endIdx: number }[] = [];
    let pStart = 0;
    let phraseLimit = 6 + Math.floor(rng() * 5);
    for (let i = 1; i < activeHits.length; i++) {
      const gap = activeHits[i].time - activeHits[i - 1].time;
      if (gap > 1.15 || i - pStart >= phraseLimit) {
        phrases.push({ startIdx: pStart, endIdx: i - 1 });
        pStart = i;
        phraseLimit = 6 + Math.floor(rng() * 5);
      }
    }
    phrases.push({ startIdx: pStart, endIdx: activeHits.length - 1 });

    interface HitNodePlan {
      time: number;
      marblePos: Vec3;
      kind: PadVisualKind;
      color: number;
      intensity: number;
    }

    const trackHitNodes: HitNodePlan[] = [];
    let currentX = deckEndPos.x;
    let currentY = deckEndPos.y;
    let zigSign = flowDir;
    let corridorCenter = flowDir * (0.7 + rng() * 1.5);

    for (let pIdx = 0; pIdx < phrases.length; pIdx++) {
      const { startIdx, endIdx } = phrases[pIdx];
      const phraseSlice = activeHits.slice(startIdx, endIdx + 1);
      const phraseTheme = pickPhraseTheme(track, phraseSlice, pIdx, rng);
      const mode = pickPhraseMode(phraseSlice, bpm, rng);

      if (pIdx > 0) {
        corridorCenter = Math.max(
          -3.4,
          Math.min(3.4, corridorCenter + (rng() - 0.5) * 4.0)
        );
      }
      let cascadeDir = rng() > 0.5 ? 1 : -1;
      const corridorHalfWidth =
        mode === 'wide-pendulum' ? 5.4 : mode === 'tight-groove' ? 2.5 : 4.5;

      for (let hIdx = startIdx; hIdx <= endIdx; hIdx++) {
        const hit = activeHits[hIdx];
        const prevTime = hIdx === 0 ? introDur : activeHits[hIdx - 1].time;
        const rawDt = Math.max(0.115, hit.time - prevTime);
        const effectiveDt = Math.min(0.85, rawDt);
        // Keep vertical drop below 0.5*g*dt^2 * 0.45 on rapid hits so vy0 is always cleanly positive (true rebound arc!)
        const maxPositiveStep = 0.5 * GRAVITY * effectiveDt * effectiveDt * 0.42;
        const baseStep = Math.max(0.1, Math.min(2.35, effectiveDt * (2.6 + hit.intensity * 0.8)));
        const stepDown = Math.min(baseStep, Math.max(0.06, maxPositiveStep + 0.12));

        let horizStep = 0;
        if (mode === 'cascade') {
          if (currentX + cascadeDir * 1.5 > corridorCenter + corridorHalfWidth) {
            cascadeDir = -1;
          } else if (currentX + cascadeDir * 1.5 < corridorCenter - corridorHalfWidth) {
            cascadeDir = 1;
          }
          horizStep = cascadeDir * (1.2 + hit.intensity * 0.9);
          if ((hIdx - startIdx) % 4 === 3) {
            cascadeDir = -cascadeDir;
          }
        } else if (mode === 'wide-pendulum') {
          zigSign = -zigSign;
          horizStep = zigSign * (2.5 + hit.intensity * 1.9);
        } else if (mode === 'tight-groove') {
          if (hIdx % 2 === 1) zigSign = -zigSign;
          horizStep = zigSign * (1.05 + hit.intensity * 0.85);
        } else if (mode === 'wall-sweep') {
          const sweepPhase = Math.sin((hIdx - startIdx) * 0.65 + rng() * 0.4);
          horizStep = (sweepPhase >= 0 ? 1 : -1) * (1.6 + Math.abs(sweepPhase) * 1.7);
        } else {
          zigSign = -zigSign;
          horizStep = zigSign * (1.7 + hit.intensity * 1.35);
        }

        if (stepDown < 0.85 && Math.abs(horizStep) < 1.15) {
          horizStep = (horizStep >= 0 ? 1 : -1) * 1.15;
        }

        let nextX = currentX + horizStep;
        if (nextX > corridorCenter + corridorHalfWidth) {
          nextX = currentX - Math.max(1.15, Math.abs(horizStep));
          zigSign = -1;
        } else if (nextX < corridorCenter - corridorHalfWidth) {
          nextX = currentX + Math.max(1.15, Math.abs(horizStep));
          zigSign = 1;
        }

        currentX = nextX;
        currentY -= stepDown + (rawDt > 1.15 ? 0.85 : 0);

        const kind = padKindForHit(
          theme,
          phraseTheme,
          hit.band,
          hit.intensity,
          hIdx - startIdx,
          isManualOverride
        );
        const color = padColorForKind(kind, hIdx, hit.band);
        trackHitNodes.push({
          time: hit.time,
          marblePos: {
            x: Number(currentX.toFixed(3)),
            y: Number(currentY.toFixed(3)),
            z: 1.55,
          },
          kind,
          color,
          intensity: hit.intensity,
        });
      }
    }

    // 3. Solve exact ballistic parabolas and curved wire-rail bridges across pauses
    const arcVelocitiesIn: Vec3[] = new Array(trackHitNodes.length);
    const arcVelocitiesOut: Vec3[] = new Array(trackHitNodes.length);

    const addBallistic = (
      t0: number,
      p0: Vec3,
      t1: number,
      p1: Vec3
    ): { startVel: Vec3; endVel: Vec3 } => {
      const dt = Math.max(0.08, t1 - t0);
      const vx = (p1.x - p0.x) / dt;
      const vz = (p1.z - p0.z) / dt;
      const vy0 = (p1.y - p0.y + 0.5 * GRAVITY * dt * dt) / dt;
      const vy1 = vy0 - GRAVITY * dt;
      const startVel: Vec3 = { x: vx, y: vy0, z: vz };
      const endVel: Vec3 = { x: vx, y: vy1, z: vz };
      arcs.push({
        type: 'ballistic',
        trackIndex: tIdx,
        startTime: t0,
        endTime: t1,
        startPos: { ...p0 },
        endPos: { ...p1 },
        startVel,
      });
      return { startVel, endVel };
    };

    const firstArc = addBallistic(
      segStartTime + introDur,
      deckEndPos,
      segStartTime + trackHitNodes[0].time,
      trackHitNodes[0].marblePos
    );
    arcVelocitiesIn[0] = firstArc.endVel;

    for (let i = 0; i < trackHitNodes.length - 1; i++) {
      const n0 = trackHitNodes[i];
      const n1 = trackHitNodes[i + 1];
      const t0 = segStartTime + n0.time;
      const t1 = segStartTime + n1.time;
      const gap = t1 - t0;

      if (gap <= 1.15) {
        const res = addBallistic(t0, n0.marblePos, t1, n1.marblePos);
        arcVelocitiesOut[i] = res.startVel;
        arcVelocitiesIn[i + 1] = res.endVel;
      } else {
        const dropDt = Math.min(0.42, gap * 0.35);
        const railEndTime = t1 - dropDt;
        const railEndPos: Vec3 = {
          x: lerp(n0.marblePos.x, n1.marblePos.x, 0.72),
          y: lerp(n0.marblePos.y, n1.marblePos.y, 0.55) + 0.35,
          z: 1.55,
        };
        const railMid: Vec3 = {
          x: lerp(n0.marblePos.x, railEndPos.x, 0.45),
          y: lerp(n0.marblePos.y, railEndPos.y, 0.72) - 0.3,
          z: 1.55,
        };
        const railDur = Math.max(0.15, railEndTime - t0);
        const railStartVel: Vec3 = {
          x: (railMid.x - n0.marblePos.x) / (railDur * 0.5),
          y: (railMid.y - n0.marblePos.y) / (railDur * 0.5),
          z: 0,
        };
        arcs.push({
          type: 'rail',
          trackIndex: tIdx,
          startTime: t0,
          endTime: railEndTime,
          startPos: { ...n0.marblePos },
          endPos: { ...railEndPos },
          startVel: railStartVel,
          railPoints: [{ ...n0.marblePos }, railMid, { ...railEndPos }],
        });
        arcVelocitiesOut[i] = railStartVel;

        const dropArc = addBallistic(railEndTime, railEndPos, t1, n1.marblePos);
        arcVelocitiesIn[i + 1] = dropArc.endVel;
      }
    }

    // 4. Exit catch wire rail
    const lastNode = trackHitNodes[trackHitNodes.length - 1];
    const lastHitGlobal = segStartTime + lastNode.time;
    const exitStartPos = { ...lastNode.marblePos };
    const exitRailDur = Math.max(0.28, segEndTime - lastHitGlobal);

    const exitDir = rng() > 0.5 ? 1 : -1;
    const exitEndPos: Vec3 = {
      x: Math.max(-5.5, Math.min(5.5, exitStartPos.x + exitDir * 2.8)),
      y: exitStartPos.y - 1.35,
      z: 1.55,
    };
    const exitControlMid: Vec3 = {
      x: lerp(exitStartPos.x, exitEndPos.x, 0.48),
      y: lerp(exitStartPos.y, exitEndPos.y, 0.68) - 0.35,
      z: 1.55,
    };

    const exitOutVel: Vec3 = {
      x: (exitEndPos.x - exitStartPos.x) / exitRailDur,
      y: (exitEndPos.y - exitStartPos.y) / exitRailDur,
      z: 0,
    };

    arcs.push({
      type: 'rail',
      trackIndex: tIdx,
      startTime: lastHitGlobal,
      endTime: segEndTime,
      startPos: { ...exitStartPos },
      endPos: { ...exitEndPos },
      startVel: exitOutVel,
      railPoints: [exitStartPos, exitControlMid, exitEndPos],
    });
    arcVelocitiesOut[trackHitNodes.length - 1] = exitOutVel;

    // 5. Place exact beat-synced pads perpendicular to the bounce bisector
    for (let hIdx = 0; hIdx < trackHitNodes.length; hIdx++) {
      const node = trackHitNodes[hIdx];
      const vIn = arcVelocitiesIn[hIdx];
      const vOut = arcVelocitiesOut[hIdx];
      const inDir = normalizeVec3(vIn);
      const outDir = normalizeVec3(vOut);

      let normal = normalizeVec3({
        x: outDir.x - inDir.x,
        y: Math.max(0.35, outDir.y - inDir.y),
        z: 0,
      });
      if (normal.y < 0.25) {
        normal = normalizeVec3({ x: normal.x, y: 0.45, z: 0 });
      }
      const padOffsetDist = MARBLE_RADIUS + 0.14;
      pads.push({
        id: `track-${tIdx}-hit-${hIdx}`,
        trackIndex: tIdx,
        hitTimeGlobal: segStartTime + node.time,
        hitTimeLocal: node.time,
        position: {
          x: node.marblePos.x - normal.x * padOffsetDist,
          y: node.marblePos.y - normal.y * padOffsetDist,
          z: node.marblePos.z,
        },
        normal,
        kind: node.kind,
        colorHex: node.color,
        intensity: node.intensity,
      });
    }

    // 6. Place song-specific wall dioramas
    const dioramaStartIdx = songSeed % DIORAMA_ORDER.length;
    let dCounter = 0;
    const midY = (entryPos.y + exitEndPos.y) * 0.5;
    const dioramaAnchor: Vec3 =
      tIdx === 0
        ? { x: entryPos.x + flowDir * 1.9, y: entryPos.y + 2.25, z: 0.04 }
        : {
            x: (entryPos.x + exitEndPos.x) * 0.5 - flowDir * 2.4,
            y: midY + 0.85,
            z: 0.04,
          };

    if (tIdx === 0) {
      const primaryKind = DIORAMA_ORDER[dioramaStartIdx];
      const secondaryKind =
        DIORAMA_ORDER[(dioramaStartIdx + 2) % DIORAMA_ORDER.length];
      dioramas.push({ position: dioramaAnchor, kind: primaryKind });
      dioramas.push({
        position: {
          x: dioramaAnchor.x + flowDir * 4.4,
          y: dioramaAnchor.y + (rng() - 0.5) * 0.7,
          z: 0.04,
        },
        kind: secondaryKind,
      });
      dCounter = 2;
    } else {
      dioramas.push({
        position: dioramaAnchor,
        kind: DIORAMA_ORDER[(dioramaStartIdx + dCounter) % DIORAMA_ORDER.length],
      });
      dCounter++;
    }

    let nextDioramaTime = 10.5;
    for (let hIdx = 0; hIdx < trackHitNodes.length; hIdx++) {
      const node = trackHitNodes[hIdx];
      if (node.time >= nextDioramaTime && node.time < duration - 5.0) {
        const sideOffset = (hIdx + songSeed) % 2 === 0 ? -3.6 : 3.6;
        dioramas.push({
          position: {
            x: node.marblePos.x + sideOffset,
            y: node.marblePos.y + 0.9 + (rng() - 0.5) * 0.6,
            z: 0.04,
          },
          kind: DIORAMA_ORDER[(dioramaStartIdx + dCounter) % DIORAMA_ORDER.length],
        });
        dCounter++;
        nextDioramaTime = node.time + 10.5;
      }
    }

    segments.push({
      trackIndex: tIdx,
      title: track.title,
      theme,
      startTime: segStartTime,
      endTime: segEndTime,
      entryPos,
      exitPos: exitEndPos,
      dioramaAnchor,
      dioramaKind: DIORAMA_ORDER[dioramaStartIdx],
    });

    cursorPos = exitEndPos;
    globalTime = segEndTime;
  }

  return {
    totalDuration: Number(globalTime.toFixed(3)),
    gravity: GRAVITY,
    marbleRadius: MARBLE_RADIUS,
    wallTintHex,
    segments,
    arcs,
    pads,
    dioramas,
  };
}

/**
 * Evaluates a quadratic Bezier rail curve for smooth wire rails.
 */
function sampleRail3(p0: Vec3, p1: Vec3, p2: Vec3, t: number): { pos: Vec3; vel: Vec3 } {
  const u = 1 - t;
  const pos: Vec3 = {
    x: u * u * p0.x + 2 * u * t * p1.x + t * t * p2.x,
    y: u * u * p0.y + 2 * u * t * p1.y + t * t * p2.y,
    z: u * u * p0.z + 2 * u * t * p1.z + t * t * p2.z,
  };
  const vel: Vec3 = {
    x: 2 * u * (p1.x - p0.x) + 2 * t * (p2.x - p1.x),
    y: 2 * u * (p1.y - p0.y) + 2 * t * (p2.y - p1.y),
    z: 2 * u * (p1.z - p0.z) + 2 * t * (p2.z - p1.z),
  };
  return { pos, vel };
}

/**
 * Evaluates exact marble world position and velocity at any global playback time t.
 */
export function sampleCourseAtTime(
  course: BuiltCourse,
  time: number
): MarbleSample {
  if (course.arcs.length === 0) {
    return {
      position: { x: 0, y: 0, z: 1.55 },
      velocity: { x: 0, y: 0, z: 0 },
      trackIndex: 0,
      localTime: 0,
      isOnRail: false,
    };
  }

  const t = Math.max(0, Math.min(course.totalDuration, time));

  let lo = 0;
  let hi = course.arcs.length - 1;
  let arc = course.arcs[hi];
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const cand = course.arcs[mid];
    if (t < cand.startTime) {
      hi = mid - 1;
    } else if (t > cand.endTime && mid < course.arcs.length - 1) {
      lo = mid + 1;
    } else {
      arc = cand;
      break;
    }
  }

  const seg = course.segments[arc.trackIndex];
  const localTime = seg ? Math.max(0, t - seg.startTime) : 0;
  const dt = Math.max(0, t - arc.startTime);
  const span = Math.max(0.001, arc.endTime - arc.startTime);

  if (arc.type === 'ballistic') {
    const g = course.gravity;
    return {
      position: {
        x: arc.startPos.x + arc.startVel.x * dt,
        y: arc.startPos.y + arc.startVel.y * dt - 0.5 * g * dt * dt,
        z: arc.startPos.z + arc.startVel.z * dt,
      },
      velocity: {
        x: arc.startVel.x,
        y: arc.startVel.y - g * dt,
        z: arc.startVel.z,
      },
      trackIndex: arc.trackIndex,
      localTime,
      isOnRail: false,
    };
  }

  const u = Math.max(0, Math.min(1, dt / span));
  if (arc.railPoints && arc.railPoints.length === 3) {
    const { pos, vel } = sampleRail3(
      arc.railPoints[0],
      arc.railPoints[1],
      arc.railPoints[2],
      u
    );
    return {
      position: pos,
      velocity: {
        x: vel.x / span,
        y: vel.y / span,
        z: vel.z / span,
      },
      trackIndex: arc.trackIndex,
      localTime,
      isOnRail: true,
    };
  }

  return {
    position: lerpVec3(arc.startPos, arc.endPos, u),
    velocity: arc.startVel,
    trackIndex: arc.trackIndex,
    localTime,
    isOnRail: true,
  };
}
