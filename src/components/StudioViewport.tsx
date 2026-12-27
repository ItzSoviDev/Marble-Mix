import React, { useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Download,
  ListMusic,
  Monitor,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Shuffle,
  Smartphone,
  Square,
  Upload,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import type { LoadedTrackEntry } from '../audio/demoAudio';
import { STAGE_ENVIRONMENT_OPTIONS } from '../three/environments';
import type { StageEnvironmentId, SyncMode } from '../types/music';

const SYNC_MODE_OPTIONS: { id: SyncMode; label: string; hint: string }[] = [
  { id: 'mix', label: 'Mix (Ritmo + Voz)', hint: 'Combina beat de batería y sílabas de la voz' },
  { id: 'rhythm', label: 'Solo ritmo', hint: 'Sigue el pulso exacto de batería y bajos' },
  { id: 'vocal', label: 'Vocal', hint: 'Sigue la melodía y sílabas de la voz' },
  { id: 'normal', label: 'Normal', hint: 'Sigue acentos generales de toda la mezcla' },
];

interface StudioViewportProps {
  canvasMountRef: React.RefObject<HTMLDivElement | null>;
  tracks: LoadedTrackEntry[];
  isPlaying: boolean;
  isRecording: boolean;
  exportNotice: string | null;
  currentTime: number;
  totalDuration: number;
  activeTrackIndex: number;
  activeTrackTitle: string;
  muted: boolean;
  aspectMode: 'full' | 'vertical';
  controlsCollapsed: boolean;
  syncMode: SyncMode;
  environment: StageEnvironmentId;
  isDecoding: boolean;
  decodingLabel: string;
  errorMessage: string | null;
  onTogglePlay: () => void;
  onRestart: () => void;
  onSeek: (time: number) => void;
  onToggleMute: () => void;
  onToggleAspectMode: () => void;
  onToggleControlsCollapsed: () => void;
  onOpenDrawer: () => void;
  onShuffleMap: () => void;
  onChangeSyncMode: (mode: SyncMode) => void;
  onChangeEnvironment: (envId: StageEnvironmentId) => void;
  onUploadFiles: (files: FileList | File[]) => void;
  onRestoreDemo: () => void;
  onStartExport: () => void;
  onStopAndSaveExport: () => void;
  onCancelExport: () => void;
}

function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
}

export const StudioViewport: React.FC<StudioViewportProps> = ({
  canvasMountRef,
  tracks,
  isPlaying,
  isRecording,
  exportNotice,
  currentTime,
  totalDuration,
  activeTrackIndex,
  activeTrackTitle,
  muted,
  aspectMode,
  controlsCollapsed,
  syncMode,
  environment,
  isDecoding,
  decodingLabel,
  errorMessage,
  onTogglePlay,
  onRestart,
  onSeek,
  onToggleMute,
  onToggleAspectMode,
  onToggleControlsCollapsed,
  onOpenDrawer,
  onShuffleMap,
  onChangeSyncMode,
  onChangeEnvironment,
  onUploadFiles,
  onRestoreDemo,
  onStartExport,
  onStopAndSaveExport,
  onCancelExport,
}) => {
  const heroFileInputRef = useRef<HTMLInputElement | null>(null);
  const [viewportDragOver, setViewportDragOver] = useState(false);

  const progressPct =
    totalDuration > 0 ? Math.min(100, (currentTime / totalDuration) * 100) : 0;
  const activeTrack = tracks[activeTrackIndex] ?? tracks[0];

  return (
    <div
      className="relative h-screen w-screen overflow-hidden bg-[#151b26]"
      data-state={isPlaying ? 'playing' : 'paused'}
      data-recording={isRecording ? 'true' : 'false'}
      data-tracks={tracks.length}
      data-sync-mode={syncMode}
      data-environment={environment}
      onDragOver={(e) => {
        e.preventDefault();
        if (!viewportDragOver) setViewportDragOver(true);
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) setViewportDragOver(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        setViewportDragOver(false);
        if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
          onUploadFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Top Bar Contract: Brand — Quiet Track Context — Primary Action */}
      <header className="pointer-events-none fixed inset-x-0 top-0 z-20 flex items-center justify-between gap-4 px-4 py-3 sm:px-6">
        <div className="pointer-events-auto flex items-center gap-3 rounded-xl border border-slate-700/70 bg-[#141a24]/92 px-3.5 py-2 shadow-lg">
          <span className="text-sm font-bold tracking-tight text-white whitespace-nowrap shrink-0">
            MarbleMix 3D
          </span>
          <span className="hidden text-xs text-slate-400 sm:inline font-mono-tabular">
            {tracks.length > 0
              ? activeTrack && activeTrack.clip.hits.length === 0
                ? `${activeTrackIndex + 1}/${tracks.length} · ${activeTrackTitle || 'Listo'} · Sin sonido (0 golpes)`
                : `${activeTrackIndex + 1}/${tracks.length} · ${activeTrackTitle || 'Listo'}${activeTrack?.clip.bpmEstimate ? ` · ${activeTrack.clip.bpmEstimate} BPM` : ''}${activeTrack ? ` · ${activeTrack.clip.hits.length} golpes` : ''}`
              : 'Sube tu música'}
          </span>
        </div>

        <div className="pointer-events-auto flex items-center gap-2">
          {isRecording && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-500/60 bg-[#25131b]/95 px-3 py-2 text-xs font-semibold text-rose-200 shadow-lg font-mono-tabular">
              <span className="h-2.5 w-2.5 rounded-sm bg-rose-500" aria-hidden="true" />
              <span>GRABANDO {formatTime(currentTime)}</span>
            </div>
          )}

          <button
            type="button"
            onClick={onOpenDrawer}
            className="inline-flex items-center gap-2 rounded-xl border border-sky-400/35 bg-[#141a24]/92 px-4 py-2 text-xs font-semibold text-sky-300 shadow-lg transition-colors hover:border-sky-400 hover:bg-sky-500/15 hover:text-white whitespace-nowrap shrink-0"
          >
            <ListMusic className="h-4 w-4" />
            Subir música ({tracks.length})
          </button>
        </div>
      </header>

      {exportNotice && (
        <div
          role="status"
          className="pointer-events-none fixed top-16 left-1/2 z-20 -translate-x-1/2 rounded-xl border border-emerald-500/45 bg-[#12221d]/95 px-4 py-2 text-xs font-medium text-emerald-200 shadow-xl"
        >
          {exportNotice}
        </div>
      )}

      {/* Isolated WebGL Viewport Container */}
      <main
        className={
          aspectMode === 'vertical'
            ? 'flex h-full w-full items-center justify-center pt-14 pb-28'
            : 'flex h-full w-full items-center justify-center'
        }
      >
        <div
          className={
            aspectMode === 'vertical'
              ? 'relative aspect-[9/16] h-full max-w-[92vw] overflow-hidden rounded-2xl border border-slate-700/80 shadow-2xl'
              : 'relative h-full w-full'
          }
        >
          <div
            ref={canvasMountRef}
            data-testid="marble-canvas-mount"
            className="h-full w-full cursor-grab active:cursor-grabbing"
          />

          {tracks.length === 0 && (
            <div className="pointer-events-auto absolute inset-0 flex items-center justify-center bg-[#151b26]/65 p-5">
              <div
                className={`w-full max-w-md rounded-2xl border p-6 text-center shadow-2xl transition-colors ${
                  viewportDragOver
                    ? 'border-sky-400 bg-[#182436]/95'
                    : 'border-slate-700/90 bg-[#141a24]/95'
                }`}
              >
                <input
                  ref={heroFileInputRef}
                  type="file"
                  accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.webm"
                  multiple
                  className="hidden"
                  data-testid="hero-audio-input"
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      onUploadFiles(e.target.files);
                      e.target.value = '';
                    }
                  }}
                />
                <div className="mx-auto mb-3 flex h-11 w-11 items-center justify-center rounded-xl bg-sky-500/15 text-sky-400">
                  <Upload className="h-5 w-5" />
                </div>
                <h1 className="text-lg font-semibold tracking-tight text-white">
                  Crea el mapa 3D de tu música
                </h1>
                <p className="mt-1.5 text-sm text-slate-400">
                  Sube o arrastra una o más canciones (MP3, WAV, M4A, OGG). Cada
                  canción genera su propio mapa sincronizado a su BPM y golpes reales.
                </p>

                {errorMessage && (
                  <p
                    role="alert"
                    className="mt-3 rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200"
                  >
                    {errorMessage}
                  </p>
                )}

                <div className="mt-5 flex flex-col items-center gap-2.5 sm:flex-row sm:justify-center">
                  <button
                    type="button"
                    disabled={isDecoding}
                    onClick={() => heroFileInputRef.current?.click()}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl bg-sky-500 px-5 py-2.5 text-sm font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:opacity-50 sm:w-auto whitespace-nowrap shrink-0"
                  >
                    <Plus className="h-4 w-4" />
                    {isDecoding ? decodingLabel : 'Elegir mis canciones'}
                  </button>
                  <button
                    type="button"
                    disabled={isDecoding}
                    onClick={onRestoreDemo}
                    className="inline-flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800/80 px-4 py-2.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-50 sm:w-auto whitespace-nowrap shrink-0"
                  >
                    Probar demo
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </main>

      {/* Collapsible Bottom Control Dock (Zero Viewport Occlusion) */}
      <div
        className={`fixed bottom-3 left-1/2 z-20 w-[min(920px,95vw)] -translate-x-1/2 transition-transform duration-200 ${
          controlsCollapsed ? 'translate-y-[calc(100%-24px)]' : 'translate-y-0'
        }`}
      >
        <div className="flex justify-center">
          <button
            type="button"
            onClick={onToggleControlsCollapsed}
            aria-expanded={!controlsCollapsed}
            className="inline-flex items-center gap-1 rounded-t-lg border border-b-0 border-slate-700/80 bg-[#141a24]/95 px-2.5 py-0.5 text-[11px] font-medium text-slate-300 transition-colors hover:text-white whitespace-nowrap shrink-0"
          >
            {controlsCollapsed ? (
              <>
                <ChevronUp className="h-3 w-3" />
                Mostrar controles
              </>
            ) : (
              <>
                <ChevronDown className="h-3 w-3" />
                Ocultar controles
              </>
            )}
          </button>
        </div>

        <div className="rounded-2xl border border-slate-700/80 bg-[#141a24]/95 px-3 py-2 shadow-2xl sm:px-4 sm:py-2.5">
          {/* Top dock row: 4-Mode Audio Sync + 4 Hyperrealistic Stage Environments */}
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <div className="flex w-full items-center gap-1.5 sm:w-auto">
              <span className="hidden text-[11px] font-medium text-slate-400 whitespace-nowrap shrink-0 lg:inline">
                Sincronía:
              </span>
              <div
                role="radiogroup"
                aria-label="Modo de sincronización musical"
                className="flex w-full items-center justify-between gap-1 rounded-lg border border-slate-800 bg-slate-900/80 p-0.5 sm:w-auto"
              >
                {SYNC_MODE_OPTIONS.map((opt) => {
                  const active = syncMode === opt.id;
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      disabled={isRecording}
                      data-testid={`sync-mode-${opt.id}`}
                      title={opt.hint}
                      onClick={() => onChangeSyncMode(opt.id)}
                      className={`flex-1 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 sm:flex-initial sm:px-2.5 ${
                        active
                          ? 'bg-sky-500 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      {opt.id === 'mix' ? (
                        <>
                          <span className="sm:hidden">Mix</span>
                          <span className="hidden sm:inline">{opt.label}</span>
                        </>
                      ) : (
                        opt.label
                      )}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex w-full items-center gap-1.5 sm:w-auto">
              <span className="hidden text-[11px] font-medium text-slate-400 whitespace-nowrap shrink-0 lg:inline">
                Escenario:
              </span>
              <div
                role="radiogroup"
                aria-label="Escenario 3D"
                className="flex w-full items-center justify-between gap-1 rounded-lg border border-slate-800 bg-slate-900/80 p-0.5 sm:w-auto"
              >
                {STAGE_ENVIRONMENT_OPTIONS.map((env) => {
                  const active = environment === env.id;
                  return (
                    <button
                      key={env.id}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      data-testid={`env-${env.id}`}
                      title={env.hint}
                      onClick={() => onChangeEnvironment(env.id)}
                      className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-md px-2 py-1 text-[11px] font-medium transition-colors whitespace-nowrap shrink-0 sm:flex-initial sm:px-2.5 ${
                        active
                          ? 'bg-slate-100 text-slate-950 font-semibold'
                          : 'text-slate-300 hover:bg-slate-800 hover:text-white'
                      }`}
                    >
                      <span
                        className="h-2.5 w-2.5 rounded-full border border-white/30 shrink-0"
                        style={{ backgroundColor: env.swatch }}
                        aria-hidden="true"
                      />
                      <span>{env.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Timeline scrubber with segment ticks */}
          <div className="mb-1.5 flex items-center gap-2.5 sm:mb-2">
            <span className="font-mono-tabular text-[11px] text-slate-300 whitespace-nowrap shrink-0 sm:text-xs">
              {formatTime(currentTime)}
            </span>
            <div className="relative flex flex-1 items-center">
              <input
                type="range"
                min={0}
                max={Math.max(0.1, totalDuration)}
                step={0.05}
                value={Math.min(currentTime, totalDuration)}
                disabled={totalDuration <= 0 || isRecording}
                aria-label="Línea de tiempo de la mezcla"
                onChange={(e) => onSeek(Number(e.target.value))}
                className="relative z-10 h-1.5 w-full cursor-pointer accent-sky-400 disabled:opacity-60"
              />
              {totalDuration > 0 && (
                <div className="pointer-events-none absolute inset-x-0 top-1/2 flex h-3 -translate-y-1/2 items-center">
                  {/* Real detected hit ticks overlaid directly on the timeline for transparent sync verification */}
                  {(() => {
                    const globalHits: { t: number; band: string }[] = [];
                    let acc = 0;
                    for (const t of tracks) {
                      for (const h of t.clip.hits) {
                        globalHits.push({ t: acc + h.time, band: h.band });
                      }
                      acc += t.clip.clipDuration;
                    }
                    const stride = Math.max(1, Math.ceil(globalHits.length / 110));
                    return globalHits
                      .filter((_, i) => i % stride === 0)
                      .map((h, i) => (
                        <span
                          key={`h-${i}`}
                          style={{ left: `${Math.min(100, (h.t / totalDuration) * 100)}%` }}
                          className={`absolute h-2.5 w-px ${
                            h.band === 'low'
                              ? 'bg-sky-400/75'
                              : h.band === 'high'
                                ? 'bg-amber-300/75'
                                : 'bg-emerald-300/70'
                          }`}
                        />
                      ));
                  })()}
                  {tracks.length > 1 &&
                    (() => {
                      let acc = 0;
                      return tracks.slice(0, -1).map((t, idx) => {
                        acc += t.clip.clipDuration;
                        const leftPct = (acc / totalDuration) * 100;
                        return (
                          <span
                            key={`s-${idx}`}
                            style={{ left: `${leftPct}%` }}
                            className="absolute h-3 w-0.5 bg-slate-400/90"
                          />
                        );
                      });
                    })()}
                  <div
                    style={{ width: `${progressPct}%` }}
                    className="h-1 rounded-full bg-sky-500/35"
                  />
                </div>
              )}
            </div>
            <span className="font-mono-tabular text-[11px] text-slate-400 whitespace-nowrap shrink-0 sm:text-xs">
              {formatTime(totalDuration)}
            </span>
          </div>

          {/* Primary Transport, Video Download & Studio Toggles */}
          <div className="flex items-center justify-between gap-1.5">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={tracks.length === 0 || isRecording}
                onClick={onTogglePlay}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-sky-500 px-3 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:opacity-40 whitespace-nowrap shrink-0 sm:h-9 sm:px-4"
              >
                {isPlaying ? (
                  <>
                    <Pause className="h-3.5 w-3.5" />
                    Pausar
                  </>
                ) : (
                  <>
                    <Play className="h-3.5 w-3.5" />
                    Reproducir
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={tracks.length === 0 || isRecording}
                onClick={onRestart}
                aria-label="Reiniciar desde el principio"
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-800/80 text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-40 sm:h-9 sm:w-9"
              >
                <RotateCcw className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
              </button>

              <button
                type="button"
                onClick={onToggleMute}
                aria-label={muted ? 'Activar sonido' : 'Silenciar'}
                className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-800/80 text-slate-200 transition-colors hover:bg-slate-700 sm:h-9 sm:w-9"
              >
                {muted ? (
                  <VolumeX className="h-3.5 w-3.5 text-rose-400 sm:h-4 sm:w-4" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5 sm:h-4 sm:w-4" />
                )}
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              {!isRecording ? (
                <button
                  type="button"
                  disabled={tracks.length === 0}
                  onClick={onStartExport}
                  aria-label="Descargar video"
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-emerald-500/45 bg-emerald-500/15 px-2.5 text-xs font-semibold text-emerald-300 transition-colors hover:bg-emerald-500/25 hover:text-white disabled:opacity-40 whitespace-nowrap shrink-0 sm:h-9 sm:px-3"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Descargar video</span>
                  <span className="sm:hidden">Video</span>
                </button>
              ) : (
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={onStopAndSaveExport}
                    className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-rose-500 px-2.5 text-xs font-semibold text-white transition-colors hover:bg-rose-400 whitespace-nowrap shrink-0 sm:h-9 sm:px-3"
                  >
                    <Square className="h-3 w-3 fill-current" />
                    <span>Guardar video</span>
                  </button>
                  <button
                    type="button"
                    onClick={onCancelExport}
                    aria-label="Cancelar grabación"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-slate-700 bg-slate-800 text-slate-300 hover:bg-slate-700 sm:h-9 sm:w-9"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}

              <button
                type="button"
                disabled={tracks.length === 0 || isRecording}
                onClick={onShuffleMap}
                aria-label="Nuevo mapa"
                title="Generar otra variación de mapa 3D"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/80 px-2.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap shrink-0 sm:h-9 sm:px-3"
              >
                <Shuffle className="h-3.5 w-3.5 text-amber-300" />
                <span className="hidden md:inline">Nuevo mapa</span>
              </button>

              <button
                type="button"
                disabled={isRecording}
                onClick={onToggleAspectMode}
                aria-label={
                  aspectMode === 'vertical'
                    ? 'Cambiar a vista amplia'
                    : 'Cambiar a formato 9:16'
                }
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/80 px-2.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 disabled:opacity-40 whitespace-nowrap shrink-0 sm:h-9 sm:px-3"
              >
                {aspectMode === 'vertical' ? (
                  <>
                    <Monitor className="h-3.5 w-3.5 text-sky-400" />
                    <span className="hidden sm:inline">Vista amplia</span>
                    <span className="sm:hidden">16:9</span>
                  </>
                ) : (
                  <>
                    <Smartphone className="h-3.5 w-3.5 text-sky-400" />
                    <span className="hidden sm:inline">Formato 9:16</span>
                    <span className="sm:hidden">9:16</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={onOpenDrawer}
                className="hidden items-center gap-1.5 rounded-lg border border-slate-700/80 bg-slate-800/80 px-2.5 text-xs font-medium text-slate-200 transition-colors hover:bg-slate-700 whitespace-nowrap shrink-0 sm:inline-flex sm:h-9 sm:px-3"
              >
                <ListMusic className="h-3.5 w-3.5 text-sky-400" />
                <span>Pistas ({tracks.length})</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
