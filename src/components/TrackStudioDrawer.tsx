import React, { useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Play,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { LoadedTrackEntry } from '../audio/demoAudio';
import type { ThemePreference } from '../types/music';

interface TrackStudioDrawerProps {
  open: boolean;
  tracks: LoadedTrackEntry[];
  activeTrackIndex: number;
  isDecoding: boolean;
  decodingLabel: string;
  errorMessage: string | null;
  onClose: () => void;
  onUploadFiles: (files: FileList | File[], replaceDemo: boolean) => void;
  onSelectTrackTrim: (index: number, trimStart: number) => void;
  onSelectTrackTheme: (index: number, theme: ThemePreference) => void;
  onMoveTrack: (index: number, delta: -1 | 1) => void;
  onRemoveTrack: (index: number) => void;
  onJumpToTrack: (index: number) => void;
  onRestoreDemo: () => void;
  onClearTracks: () => void;
}

function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${rem.toString().padStart(2, '0')}`;
}

export const TrackStudioDrawer: React.FC<TrackStudioDrawerProps> = ({
  open,
  tracks,
  activeTrackIndex,
  isDecoding,
  decodingLabel,
  errorMessage,
  onClose,
  onUploadFiles,
  onSelectTrackTrim,
  onSelectTrackTheme,
  onMoveTrack,
  onRemoveTrack,
  onJumpToTrack,
  onRestoreDemo,
  onClearTracks,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [expandedTrackId, setExpandedTrackId] = useState<string | null>(null);
  const [replaceDemoOnUpload, setReplaceDemoOnUpload] = useState(true);

  if (!open) return null;

  const totalSec = tracks.reduce((acc, t) => acc + t.clip.clipDuration, 0);
  const hasOnlyDemo = tracks.length > 0 && tracks.every((t) => t.clip.isDemo);

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files, hasOnlyDemo && replaceDemoOnUpload);
    }
  };

  return (
    <aside
      role="dialog"
      aria-label="Estudio de pistas musicales"
      className="fixed inset-y-0 right-0 z-30 flex w-full max-w-md flex-col border-l border-slate-700/70 bg-[#141a24] text-slate-100 shadow-2xl"
    >
      <div className="flex items-center justify-between border-b border-slate-800 px-5 py-4">
        <div>
          <h2 className="text-base font-semibold tracking-tight text-slate-100">
            Pistas de la máquina
          </h2>
          <p className="mt-0.5 text-xs text-slate-400 font-mono-tabular">
            {tracks.length} {tracks.length === 1 ? 'canción' : 'canciones'} ·{' '}
            {formatClock(totalSec)} total · duración completa
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar panel de pistas"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-800/70 text-slate-300 transition-colors hover:bg-slate-700 hover:text-white"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      {/* Upload Dropzone */}
      <div className="border-b border-slate-800 px-5 py-4">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={handleDrop}
          className={`rounded-xl border border-dashed p-4 text-center transition-colors ${
            isDragOver
              ? 'border-sky-400 bg-sky-500/10'
              : 'border-slate-700 bg-slate-900/60'
          }`}
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="audio/*,.mp3,.wav,.ogg,.m4a,.aac,.flac,.webm"
            multiple
            className="hidden"
            data-testid="audio-file-input"
            onChange={(e) => {
              if (e.target.files && e.target.files.length > 0) {
                onUploadFiles(
                  e.target.files,
                  hasOnlyDemo && replaceDemoOnUpload
                );
                e.target.value = '';
              }
            }}
          />
          <div className="mx-auto mb-2 flex h-9 w-9 items-center justify-center rounded-lg bg-sky-500/15 text-sky-400">
            <Upload className="h-4 w-4" />
          </div>
          <p className="text-sm font-medium text-slate-100">
            Sube todas tus canciones
          </p>
          <p className="mt-1 text-xs text-slate-400">
            MP3, WAV, M4A, OGG o FLAC. Cada pista dura lo que dura la canción y
            sincroniza sus golpes reales al mapa 3D.
          </p>

          <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              disabled={isDecoding}
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-sky-500 px-4 py-2 text-xs font-semibold text-slate-950 transition-colors hover:bg-sky-400 disabled:opacity-50 whitespace-nowrap shrink-0"
            >
              <Plus className="h-3.5 w-3.5" />
              {isDecoding ? decodingLabel : 'Elegir archivos de audio'}
            </button>
          </div>

          {hasOnlyDemo && (
            <label className="mt-3 flex cursor-pointer items-center justify-center gap-2 text-xs text-slate-400">
              <input
                type="checkbox"
                checked={replaceDemoOnUpload}
                onChange={(e) => setReplaceDemoOnUpload(e.target.checked)}
                className="h-3.5 w-3.5 rounded border-slate-600 bg-slate-800 accent-sky-500"
              />
              Reemplazar la mezcla demo al subir mis canciones
            </label>
          )}
        </div>

        {errorMessage && (
          <p
            role="alert"
            className="mt-2 rounded-lg border border-rose-500/40 bg-rose-950/50 px-3 py-2 text-xs text-rose-200"
          >
            {errorMessage}
          </p>
        )}

        <div className="mt-3 flex items-center justify-between gap-2 text-xs">
          <button
            type="button"
            onClick={onRestoreDemo}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-slate-300 transition-colors hover:bg-slate-800 hover:text-white whitespace-nowrap shrink-0"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Cargar mezcla demo
          </button>
          {tracks.length > 0 && (
            <button
              type="button"
              onClick={onClearTracks}
              className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-slate-400 transition-colors hover:bg-rose-950/60 hover:text-rose-300 whitespace-nowrap shrink-0"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Vaciar lista
            </button>
          )}
        </div>
      </div>

      {/* Scrollable Track List (handles >10 full-length tracks cleanly) */}
      <div
        className="studio-scroll flex-1 overflow-y-auto px-4 py-3"
        data-testid="track-list"
      >
        {tracks.length === 0 ? (
          <div className="rounded-xl border border-slate-800 bg-slate-900/40 p-6 text-center">
            <p className="text-sm font-medium text-slate-200">
              No hay canciones cargadas
            </p>
            <p className="mt-1 text-xs text-slate-400">
              Sube tus archivos arriba o carga la mezcla demo para construir la
              pista 3D.
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {tracks.map((entry, idx) => {
              const { clip } = entry;
              const isActive = idx === activeTrackIndex;
              const isExpanded = expandedTrackId === clip.id;
              const maxTrimStart = Math.max(
                0,
                Number((clip.totalDuration - 2).toFixed(1))
              );

              return (
                <li
                  key={clip.id}
                  data-testid={`track-item-${idx}`}
                  className={`rounded-xl border transition-colors ${
                    isActive
                      ? 'border-sky-500/60 bg-slate-800/80'
                      : 'border-slate-800 bg-slate-900/60 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 p-3">
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedTrackId(isExpanded ? null : clip.id)
                      }
                      className="min-w-0 flex-1 text-left"
                    >
                      <div className="flex items-center gap-2">
                        <span className="font-mono-tabular text-xs font-semibold text-sky-400">
                          {String(idx + 1).padStart(2, '0')}
                        </span>
                        <span className="truncate text-sm font-medium text-slate-100">
                          {clip.title}
                        </span>
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5 text-xs text-slate-400 font-mono-tabular">
                        <span>{formatClock(clip.clipDuration)}</span>
                        {clip.bpmEstimate && clip.bpmEstimate > 0 ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-sky-300/90">{clip.bpmEstimate} BPM</span>
                          </>
                        ) : null}
                        <span aria-hidden="true">·</span>
                        {clip.hits.length === 0 ? (
                          <span className="text-amber-300">
                            Sin sonido detectado (0 golpes)
                          </span>
                        ) : (
                          <span>{clip.hits.length} golpes reales</span>
                        )}
                      </div>
                    </button>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => onJumpToTrack(idx)}
                        aria-label={`Reproducir desde ${clip.title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-md text-slate-300 transition-colors hover:bg-sky-500/20 hover:text-sky-300"
                      >
                        <Play className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === 0}
                        onClick={() => onMoveTrack(idx, -1)}
                        aria-label={`Subir ${clip.title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-700 hover:text-white disabled:opacity-30"
                      >
                        <ArrowUp className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        disabled={idx === tracks.length - 1}
                        onClick={() => onMoveTrack(idx, 1)}
                        aria-label={`Bajar ${clip.title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-slate-700 hover:text-white disabled:opacity-30"
                      >
                        <ArrowDown className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => onRemoveTrack(idx)}
                        aria-label={`Eliminar ${clip.title}`}
                        className="flex h-8 w-8 items-center justify-center rounded-md text-slate-400 transition-colors hover:bg-rose-950/70 hover:text-rose-300"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>

                  {/* Theme + Optional Start Offset */}
                  <div className="border-t border-slate-800/80 px-3 py-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <label
                        htmlFor={`theme-${clip.id}`}
                        className="text-xs text-slate-400"
                      >
                        Instrumento 3D
                      </label>
                      <select
                        id={`theme-${clip.id}`}
                        value={clip.themePreference}
                        onChange={(e) =>
                          onSelectTrackTheme(
                            idx,
                            e.target.value as ThemePreference
                          )
                        }
                        className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-200 focus:border-sky-500 focus:outline-none"
                      >
                        <option value="auto">Automático (Alternado)</option>
                        <option value="rubber-pads">Pads Azules</option>
                        <option value="crystal-gems">Cristales Neón</option>
                        <option value="speaker-cubes">Cubos Altavoz</option>
                        <option value="piano-prisms">Piano + Prismas</option>
                      </select>
                    </div>

                    {isExpanded && maxTrimStart > 1 && (
                      <div className="mt-2.5">
                        <div className="mb-1 flex items-center justify-between text-xs text-slate-400 font-mono-tabular">
                          <span>Punto de inicio</span>
                          <span>
                            {formatClock(clip.trimStart)} –{' '}
                            {formatClock(clip.totalDuration)}
                          </span>
                        </div>

                        <div className="relative mb-1.5 flex h-7 items-end gap-px overflow-hidden rounded bg-slate-950/80 px-1 py-1">
                          {clip.waveformPeaks.map((peak, pIdx) => {
                            const barTime =
                              (pIdx / clip.waveformPeaks.length) *
                              clip.totalDuration;
                            const inSlice = barTime >= clip.trimStart;
                            return (
                              <div
                                key={pIdx}
                                style={{ height: `${Math.round(peak * 100)}%` }}
                                className={`flex-1 rounded-t-sm ${
                                  inSlice ? 'bg-sky-400/75' : 'bg-slate-700/70'
                                }`}
                              />
                            );
                          })}
                          {clip.hits.length > 0 &&
                            clip.hits
                              .filter(
                                (_, hi) =>
                                  hi % Math.max(1, Math.ceil(clip.hits.length / 80)) === 0
                              )
                              .map((h, hi) => (
                                <span
                                  key={`m-${hi}`}
                                  style={{
                                    left: `${Math.min(
                                      100,
                                      ((clip.trimStart + h.time) /
                                        Math.max(0.1, clip.totalDuration)) *
                                        100
                                    )}%`,
                                  }}
                                  className="pointer-events-none absolute inset-y-0 w-px bg-amber-300/85"
                                />
                              ))}
                        </div>

                        <input
                          type="range"
                          min={0}
                          max={maxTrimStart}
                          step={0.5}
                          value={clip.trimStart}
                          aria-label={`Inicio de reproducción para ${clip.title}`}
                          onChange={(e) =>
                            onSelectTrackTrim(idx, Number(e.target.value))
                          }
                          className="h-1.5 w-full cursor-pointer accent-sky-400"
                        />
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </aside>
  );
};
