import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { resolveInstrumentTheme } from './audio/audioAnalysis';
import {
  createDemoMixTracks,
  decodeAudioFileToTrack,
  updateTrackTrimOrTheme,
  type LoadedTrackEntry,
} from './audio/demoAudio';
import { MixAudioPlayer } from './audio/mixPlayer';
import { CanvasVideoExporter, triggerBlobDownload } from './audio/videoExporter';
import { StudioViewport } from './components/StudioViewport';
import { TrackStudioDrawer } from './components/TrackStudioDrawer';
import { buildMarbleCourse } from './course/courseBuilder';
import { MarbleStage, type StageHudSnapshot } from './three/MarbleStage';
import type { BuiltCourse, StageEnvironmentId, SyncMode, ThemePreference } from './types/music';

export default function App() {
  const canvasMountRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<MixAudioPlayer | null>(null);
  const stageRef = useRef<MarbleStage | null>(null);
  const exporterRef = useRef<CanvasVideoExporter | null>(null);

  const [tracks, setTracks] = useState<LoadedTrackEntry[]>([]);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [aspectMode, setAspectMode] = useState<'full' | 'vertical'>('full');
  const [controlsCollapsed, setControlsCollapsed] = useState(false);
  const [isDecoding, setIsDecoding] = useState(false);
  const [decodingLabel, setDecodingLabel] = useState('Procesando...');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [mapSeed, setMapSeed] = useState(0);
  const [syncMode, setSyncMode] = useState<SyncMode>('mix');
  const [environment, setEnvironment] = useState<StageEnvironmentId>('atelier');
  const syncModeRef = useRef<SyncMode>(syncMode);
  syncModeRef.current = syncMode;
  const [hud, setHud] = useState<StageHudSnapshot>({
    currentTime: 0,
    totalDuration: 0,
    trackIndex: 0,
    trackTitle: '',
  });

  // Build deterministic song-adapted 3D course whenever tracks or mapSeed change
  const course: BuiltCourse = useMemo(
    () => buildMarbleCourse(tracks.map((t) => t.clip), mapSeed),
    [tracks, mapSeed]
  );

  // Mutable refs for Three.js tick loop so canvas never tears down on React state updates
  const tracksRef = useRef<LoadedTrackEntry[]>(tracks);
  tracksRef.current = tracks;
  const courseRef = useRef<BuiltCourse>(course);
  courseRef.current = course;
  const isPlayingRef = useRef<boolean>(isPlaying);
  isPlayingRef.current = isPlaying;
  const isRecordingRef = useRef<boolean>(isRecording);
  isRecordingRef.current = isRecording;

  // Initialize AudioContext once (start clean so users test their own music immediately!)
  useEffect(() => {
    const player = new MixAudioPlayer();
    playerRef.current = player;
    exporterRef.current = new CanvasVideoExporter();

    return () => {
      exporterRef.current?.cancel();
      player.dispose();
      playerRef.current = null;
    };
  }, []);

  // Initialize Three.js MarbleStage once in isolated ref container
  useEffect(() => {
    const mountEl = canvasMountRef.current;
    if (!mountEl) return;

    const stage = new MarbleStage({
      container: mountEl,
      getPlaybackState: () => {
        const player = playerRef.current;
        const time = player ? player.getCurrentTime() : 0;
        const audioLevel = player ? player.getRealtimeEnergy() : 0;
        return {
          isPlaying: isPlayingRef.current,
          time,
          audioLevel,
          course: courseRef.current,
          onLoopOrEnd: () => {
            if (!player || !isPlayingRef.current) return;
            // If currently exporting video, stop recording cleanly at the end of the mix and download!
            if (isRecordingRef.current) {
              player.pause();
              setIsPlaying(false);
              setIsRecording(false);
              exporterRef.current?.stop();
              return;
            }
            // Otherwise loop back seamlessly from the top of the 3D marble wall
            void player.playFrom(tracksRef.current, 0);
          },
          onHudSync: (snapshot) => {
            setHud(snapshot);
          },
        };
      },
    });
    stageRef.current = stage;

    return () => {
      stage.dispose();
      stageRef.current = null;
    };
  }, []);

  // Rebuild 3D geometry whenever course changes
  useEffect(() => {
    stageRef.current?.rebuildCourse(course);
    playerRef.current?.setTotalDuration(course.totalDuration);
    setHud((prev) => ({
      ...prev,
      totalDuration: course.totalDuration,
      trackTitle:
        course.segments[prev.trackIndex]?.title ??
        course.segments[0]?.title ??
        '',
    }));
  }, [course]);

  // Adjust Three.js camera aspect when toggling 16:9 / 9:16 frame
  useEffect(() => {
    const id = requestAnimationFrame(() => {
      stageRef.current?.handleResize();
    });
    return () => cancelAnimationFrame(id);
  }, [aspectMode]);

  // Live-switch hyperrealistic studio environment without restarting audio or WebGL
  useEffect(() => {
    stageRef.current?.setEnvironment(environment);
  }, [environment]);

  // Keyboard shortcuts: Space = Play/Pause, H = Hide/Show controls
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'SELECT' ||
          target.tagName === 'TEXTAREA')
      ) {
        return;
      }
      if (e.code === 'Space' && !isRecordingRef.current) {
        e.preventDefault();
        void handleTogglePlay();
      } else if (e.key === 'h' || e.key === 'H') {
        setControlsCollapsed((v) => !v);
      } else if (e.key === 'Escape' && drawerOpen) {
        setDrawerOpen(false);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  });

  const handleTogglePlay = useCallback(async () => {
    const player = playerRef.current;
    if (!player || tracksRef.current.length === 0 || isRecordingRef.current) return;
    if (isPlayingRef.current) {
      const pausedAt = player.pause();
      setIsPlaying(false);
      setHud((prev) => ({ ...prev, currentTime: pausedAt }));
    } else {
      const cur = player.getCurrentTime();
      const startAt = cur >= courseRef.current.totalDuration - 0.05 ? 0 : cur;
      await player.playFrom(tracksRef.current, startAt);
      setIsPlaying(true);
    }
  }, []);

  const handleRestart = useCallback(async () => {
    const player = playerRef.current;
    if (!player || tracksRef.current.length === 0 || isRecordingRef.current) return;
    if (isPlayingRef.current) {
      await player.playFrom(tracksRef.current, 0);
    } else {
      player.seek(0, tracksRef.current);
      setHud((prev) => ({
        ...prev,
        currentTime: 0,
        trackIndex: 0,
        trackTitle: courseRef.current.segments[0]?.title ?? '',
      }));
    }
  }, []);

  const handleSeek = useCallback((time: number) => {
    const player = playerRef.current;
    if (!player || isRecordingRef.current) return;
    player.seek(time, tracksRef.current);
    setHud((prev) => ({ ...prev, currentTime: time }));
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      playerRef.current?.setVolume(0.85, next);
      return next;
    });
  }, []);

  const handleStartExport = useCallback(async () => {
    const player = playerRef.current;
    const stage = stageRef.current;
    const exporter = exporterRef.current;
    if (!player || !stage || !exporter || tracksRef.current.length === 0) return;

    setExportNotice(null);
    setErrorMessage(null);
    setDrawerOpen(false);

    const canvas = stage.getCanvas();
    const audioStream = player.getAudioStream();

    // Start playback cleanly from 0:00 and begin recording video + audio together
    await player.playFrom(tracksRef.current, 0);
    setIsPlaying(true);
    setIsRecording(true);

    exporter.start(
      canvas,
      audioStream,
      (result) => {
        triggerBlobDownload(result.blob, result.filename);
        setIsRecording(false);
        setExportNotice(`Video descargado: ${result.filename}`);
        window.setTimeout(() => setExportNotice(null), 5000);
      },
      (err) => {
        setIsRecording(false);
        setErrorMessage(err);
      }
    );
  }, []);

  const handleStopAndSaveExport = useCallback(() => {
    const player = playerRef.current;
    if (player && isPlayingRef.current) {
      player.pause();
      setIsPlaying(false);
    }
    setIsRecording(false);
    exporterRef.current?.stop();
  }, []);

  const handleCancelExport = useCallback(() => {
    exporterRef.current?.cancel();
    setIsRecording(false);
    const player = playerRef.current;
    if (player && isPlayingRef.current) {
      player.pause();
      setIsPlaying(false);
    }
  }, []);

  const handleUploadFiles = useCallback(
    async (fileList: FileList | File[], replaceDemo: boolean) => {
      const player = playerRef.current;
      if (!player) return;
      const files = Array.from(fileList);
      if (files.length === 0) return;

      setErrorMessage(null);
      setIsDecoding(true);
      const ctx = player.ensureContext();
      // Unlock AudioContext synchronously during the user file/drop gesture for instant playback
      if (ctx.state === 'suspended') {
        void ctx.resume();
      }

      if (isPlayingRef.current) {
        player.pause();
        setIsPlaying(false);
      }

      const baseTracks = replaceDemo ? [] : [...tracksRef.current];
      const decoded: LoadedTrackEntry[] = [];
      let failedCount = 0;

      for (let i = 0; i < files.length; i++) {
        setDecodingLabel(`Analizando ritmo ${i + 1}/${files.length}...`);
        try {
          const entry = await decodeAudioFileToTrack(
            ctx,
            files[i],
            baseTracks.length + decoded.length,
            'auto',
            syncModeRef.current
          );
          decoded.push(entry);
        } catch {
          failedCount++;
        }
      }

      if (decoded.length > 0) {
        const merged = [...baseTracks, ...decoded].map((t, idx) => ({
          ...t,
          clip: {
            ...t.clip,
            resolvedTheme: resolveInstrumentTheme(t.clip.themePreference, idx),
          },
        }));
        setTracks(merged);
        setDrawerOpen(false);
        // Auto-start playback right away so user hears & sees their own custom map immediately
        await player.playFrom(merged, 0);
        setIsPlaying(true);
      }

      if (failedCount > 0) {
        setErrorMessage(
          `No se pudieron decodificar ${failedCount} archivo(s). Usa formatos MP3, WAV, OGG o M4A válidos.`
        );
      }
      setIsDecoding(false);
      setDecodingLabel('Procesando...');
    },
    []
  );

  const handleSelectTrackTrim = useCallback(
    (index: number, trimStart: number) => {
      setTracks((prev) =>
        prev.map((entry, idx) =>
          idx === index ? updateTrackTrimOrTheme(entry, idx, trimStart) : entry
        )
      );
      if (isPlayingRef.current && playerRef.current) {
        playerRef.current.pause();
        setIsPlaying(false);
      }
    },
    []
  );

  const handleSelectTrackTheme = useCallback(
    (index: number, theme: ThemePreference) => {
      setTracks((prev) =>
        prev.map((entry, idx) =>
          idx === index
            ? updateTrackTrimOrTheme(entry, idx, undefined, theme)
            : entry
        )
      );
    },
    []
  );

  const handleMoveTrack = useCallback((index: number, delta: -1 | 1) => {
    setTracks((prev) => {
      const target = index + delta;
      if (target < 0 || target >= prev.length) return prev;
      const copy = [...prev];
      const [moved] = copy.splice(index, 1);
      copy.splice(target, 0, moved);
      return copy.map((t, idx) => ({
        ...t,
        clip: {
          ...t.clip,
          resolvedTheme: resolveInstrumentTheme(t.clip.themePreference, idx),
        },
      }));
    });
  }, []);

  const handleRemoveTrack = useCallback((index: number) => {
    if (isPlayingRef.current && playerRef.current) {
      playerRef.current.pause();
      setIsPlaying(false);
    }
    setTracks((prev) =>
      prev
        .filter((_, idx) => idx !== index)
        .map((t, idx) => ({
          ...t,
          clip: {
            ...t.clip,
            resolvedTheme: resolveInstrumentTheme(t.clip.themePreference, idx),
          },
        }))
    );
  }, []);

  const handleJumpToTrack = useCallback(async (index: number) => {
    const seg = courseRef.current.segments[index];
    const player = playerRef.current;
    if (!seg || !player || isRecordingRef.current) return;
    await player.playFrom(tracksRef.current, seg.startTime);
    setIsPlaying(true);
    setHud((prev) => ({
      ...prev,
      currentTime: seg.startTime,
      trackIndex: index,
      trackTitle: seg.title,
    }));
  }, []);

  const handleChangeSyncMode = useCallback((nextMode: SyncMode) => {
    setSyncMode(nextMode);
    setTracks((prev) =>
      prev.map((entry, idx) =>
        updateTrackTrimOrTheme(entry, idx, undefined, undefined, nextMode)
      )
    );
  }, []);

  const handleRestoreDemo = useCallback(() => {
    const player = playerRef.current;
    if (!player) return;
    if (isPlayingRef.current) {
      player.pause();
      setIsPlaying(false);
    }
    const ctx = player.ensureContext();
    const demo = createDemoMixTracks(ctx, syncModeRef.current);
    setTracks(demo);
    player.seek(0, demo);
    setErrorMessage(null);
  }, []);

  const handleClearTracks = useCallback(() => {
    if (isPlayingRef.current && playerRef.current) {
      playerRef.current.pause();
      setIsPlaying(false);
    }
    setTracks([]);
    setHud({ currentTime: 0, totalDuration: 0, trackIndex: 0, trackTitle: '' });
  }, []);

  return (
    <>
      <StudioViewport
        canvasMountRef={canvasMountRef}
        tracks={tracks}
        isPlaying={isPlaying}
        isRecording={isRecording}
        exportNotice={exportNotice}
        currentTime={hud.currentTime}
        totalDuration={hud.totalDuration}
        activeTrackIndex={hud.trackIndex}
        activeTrackTitle={hud.trackTitle}
        muted={muted}
        aspectMode={aspectMode}
        controlsCollapsed={controlsCollapsed}
        syncMode={syncMode}
        environment={environment}
        isDecoding={isDecoding}
        decodingLabel={decodingLabel}
        errorMessage={errorMessage}
        onTogglePlay={() => void handleTogglePlay()}
        onRestart={() => void handleRestart()}
        onSeek={handleSeek}
        onToggleMute={handleToggleMute}
        onToggleAspectMode={() =>
          setAspectMode((m) => (m === 'full' ? 'vertical' : 'full'))
        }
        onToggleControlsCollapsed={() => setControlsCollapsed((v) => !v)}
        onOpenDrawer={() => setDrawerOpen(true)}
        onShuffleMap={() => setMapSeed((s) => s + 1)}
        onChangeSyncMode={handleChangeSyncMode}
        onChangeEnvironment={setEnvironment}
        onUploadFiles={(files) =>
          void handleUploadFiles(
            files,
            tracksRef.current.length > 0 && tracksRef.current.every((t) => t.clip.isDemo)
          )
        }
        onRestoreDemo={handleRestoreDemo}
        onStartExport={() => void handleStartExport()}
        onStopAndSaveExport={handleStopAndSaveExport}
        onCancelExport={handleCancelExport}
      />

      <TrackStudioDrawer
        open={drawerOpen}
        tracks={tracks}
        activeTrackIndex={hud.trackIndex}
        isDecoding={isDecoding}
        decodingLabel={decodingLabel}
        errorMessage={errorMessage}
        onClose={() => setDrawerOpen(false)}
        onUploadFiles={(files, replace) =>
          void handleUploadFiles(files, replace)
        }
        onSelectTrackTrim={handleSelectTrackTrim}
        onSelectTrackTheme={handleSelectTrackTheme}
        onMoveTrack={handleMoveTrack}
        onRemoveTrack={handleRemoveTrack}
        onJumpToTrack={(idx) => void handleJumpToTrack(idx)}
        onRestoreDemo={handleRestoreDemo}
        onClearTracks={handleClearTracks}
      />
    </>
  );
}
