export type InstrumentTheme =
  | 'rubber-pads'
  | 'crystal-gems'
  | 'speaker-cubes'
  | 'piano-prisms';

export type ThemePreference = 'auto' | InstrumentTheme;

export type FrequencyBand = 'low' | 'mid' | 'high';

export type SyncMode = 'mix' | 'rhythm' | 'vocal' | 'normal';

export type StageEnvironmentId = 'atelier' | 'marble' | 'obsidian' | 'terracotta';

export interface BeatHit {
  /** Time in seconds relative to the start of the active clip [0, clipDuration). */
  time: number;
  /** Normalized impact energy [0.25, 1.0]. */
  intensity: number;
  /** Dominant spectral band for color & visual mapping. */
  band: FrequencyBand;
}

export interface MusicTrackClip {
  id: string;
  title: string;
  /** Total duration of the original uploaded audio file in seconds. */
  totalDuration: number;
  /** Optional start offset in seconds. */
  trimStart: number;
  /** Effective playback duration of this clip. */
  clipDuration: number;
  /** Sample rate of the decoded audio buffer. */
  sampleRate: number;
  /** Downsampled normalized peak values across the full track for the trim slider. */
  waveformPeaks: number[];
  /** Detected musical beat/vocal impacts within the active slice. */
  hits: BeatHit[];
  /** Estimated dominant tempo in BPM from onset autocorrelation. */
  bpmEstimate?: number;
  /** Sync analysis mode used to generate hits ('mix' | 'rhythm' | 'vocal' | 'normal'). */
  syncMode?: SyncMode;
  /** Preferred instrument style chosen by user or 'auto'. */
  themePreference: ThemePreference;
  /** Resolved instrument theme used in the 3D wall for this segment. */
  resolvedTheme: InstrumentTheme;
  /** Whether this track is one of the built-in procedural demo tracks. */
  isDemo: boolean;
}

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export type PadVisualKind =
  | 'piano-tile'
  | 'rubber-pad'
  | 'crystal-gem'
  | 'speaker-cube'
  | 'glass-prism';

export interface CoursePadNode {
  id: string;
  trackIndex: number;
  hitTimeGlobal: number;
  hitTimeLocal: number;
  position: Vec3;
  /** Unit normal pointing toward the incoming/outgoing bounce bisector. */
  normal: Vec3;
  kind: PadVisualKind;
  colorHex: number;
  intensity: number;
  /** Optional width/length for piano tiles. */
  tileWidth?: number;
}

export interface CourseArcSegment {
  type: 'ballistic' | 'rail' | 'piano-roll';
  trackIndex: number;
  startTime: number;
  endTime: number;
  startPos: Vec3;
  endPos: Vec3;
  /** Initial velocity for parabolic ballistic arcs. */
  startVel: Vec3;
  /** Control points for smooth Catmull-Rom wire rails or flat roll decks. */
  railPoints?: Vec3[];
}

export type DioramaKind =
  | 'computer'
  | 'corkboard'
  | 'train'
  | 'island'
  | 'badges';

export interface DioramaPlacement {
  position: Vec3;
  kind: DioramaKind;
}

export interface CourseSegmentInfo {
  trackIndex: number;
  title: string;
  theme: InstrumentTheme;
  startTime: number;
  endTime: number;
  entryPos: Vec3;
  exitPos: Vec3;
  dioramaAnchor: Vec3;
  dioramaKind: DioramaKind;
}

export interface BuiltCourse {
  totalDuration: number;
  gravity: number;
  marbleRadius: number;
  wallTintHex: number;
  segments: CourseSegmentInfo[];
  arcs: CourseArcSegment[];
  pads: CoursePadNode[];
  dioramas: DioramaPlacement[];
}

export interface MarbleSample {
  position: Vec3;
  velocity: Vec3;
  trackIndex: number;
  localTime: number;
  isOnRail: boolean;
}
