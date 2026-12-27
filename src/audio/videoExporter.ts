export interface ExportedVideoResult {
  blob: Blob;
  filename: string;
  mimeType: string;
}

function pickSupportedMimeType(): { mimeType: string; ext: 'mp4' | 'webm' } {
  if (typeof MediaRecorder === 'undefined') {
    return { mimeType: 'video/webm', ext: 'webm' };
  }
  const candidates: { mime: string; ext: 'mp4' | 'webm' }[] = [
    { mime: 'video/mp4;codecs=avc1.42E01E,mp4a.40.2', ext: 'mp4' },
    { mime: 'video/webm;codecs=vp9,opus', ext: 'webm' },
    { mime: 'video/webm;codecs=vp8,opus', ext: 'webm' },
    { mime: 'video/webm', ext: 'webm' },
  ];
  for (const c of candidates) {
    if (MediaRecorder.isTypeSupported(c.mime)) {
      return { mimeType: c.mime, ext: c.ext };
    }
  }
  return { mimeType: '', ext: 'webm' };
}

export function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  anchor.style.display = 'none';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 8000);
}

export class CanvasVideoExporter {
  private recorder: MediaRecorder | null = null;
  private chunks: BlobPart[] = [];
  private canvasStream: MediaStream | null = null;
  private ext: 'mp4' | 'webm' = 'webm';
  private mimeType = 'video/webm';
  private cancelled = false;

  public start(
    canvas: HTMLCanvasElement,
    audioStream: MediaStream | null,
    onComplete: (result: ExportedVideoResult) => void,
    onError: (msg: string) => void
  ): void {
    if (typeof MediaRecorder === 'undefined' || !canvas.captureStream) {
      onError('Tu navegador no soporta grabación de video desde canvas.');
      return;
    }

    this.cancelled = false;
    this.chunks = [];
    this.canvasStream = canvas.captureStream(30);

    const tracks: MediaStreamTrack[] = [...this.canvasStream.getVideoTracks()];
    if (audioStream) {
      for (const aTrack of audioStream.getAudioTracks()) {
        tracks.push(aTrack);
      }
    }

    const combined = new MediaStream(tracks);
    const chosen = pickSupportedMimeType();
    this.ext = chosen.ext;
    this.mimeType = chosen.mimeType || 'video/webm';

    try {
      this.recorder = chosen.mimeType
        ? new MediaRecorder(combined, {
            mimeType: chosen.mimeType,
            videoBitsPerSecond: 6_000_000,
            audioBitsPerSecond: 192_000,
          })
        : new MediaRecorder(combined);
    } catch {
      this.recorder = new MediaRecorder(combined);
    }

    this.recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) {
        this.chunks.push(e.data);
      }
    };

    this.recorder.onerror = () => {
      this.cleanupStream();
      onError('Ocurrió un error al grabar el video.');
    };

    this.recorder.onstop = () => {
      const wasCancelled = this.cancelled;
      const recordedChunks = this.chunks;
      this.chunks = [];
      this.cleanupStream();
      if (wasCancelled || recordedChunks.length === 0) return;

      const blob = new Blob(recordedChunks, { type: this.mimeType });
      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-');
      onComplete({
        blob,
        filename: `MarbleMix-3D-${stamp}.${this.ext}`,
        mimeType: this.mimeType,
      });
    };

    this.recorder.start(250);
  }

  public stop(): void {
    if (this.recorder && this.recorder.state !== 'inactive') {
      this.recorder.stop();
    }
  }

  public cancel(): void {
    this.cancelled = true;
    if (this.recorder && this.recorder.state !== 'inactive') {
      this.recorder.stop();
    } else {
      this.cleanupStream();
    }
  }

  private cleanupStream(): void {
    if (this.canvasStream) {
      for (const t of this.canvasStream.getTracks()) {
        t.stop();
      }
      this.canvasStream = null;
    }
    this.recorder = null;
  }
}
