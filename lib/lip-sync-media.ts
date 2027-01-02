import { alignmentReport, envelope } from './lip-sync-alignment';
import { ALL_FORMATS, AudioSample, AudioSampleSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, Input, Mp4OutputFormat, Output, WebMOutputFormat, canEncodeAudio, canEncodeVideo } from 'mediabunny';
import { openingAt, warpMouth, type MouthRegion, type MouthGuide } from './lip-sync-geometry';

export type ExportKind = 'mp4' | 'webm';
export type Timeline = { start: number; end: number; speechStart: number; speechEnd: number; offset: number };
export type Window = { start: number; duration: number; speechAt: number };
export type Source = { file: File; width: number; height: number; duration: number; reference?: Float32Array; referenceStart?: number; poster: string };
export type Speech = { buffer: AudioBuffer; energy: Float32Array; peaks: number[] };
export type RenderedClip = { blob: Blob; duration: number; width: number; height: number; kind: ExportKind };
export type RenderStage = 'frames' | 'audio' | 'finalize';

export function overlap(t: Timeline, matched = false): Window | null {
  if (!Object.values(t).every(Number.isFinite) || t.start < 0 || t.speechStart < 0 || t.end <= t.start || t.speechEnd <= t.speechStart) return null;
  // The trimmed speech starts at offset on the source video's clock.
  const start = Math.max(t.start, t.offset);
  const end = Math.min(t.end, t.offset + t.speechEnd - t.speechStart);
  // Keep the original picture clock across missing leading/trailing audio.
  if (matched && end > start) return { start: t.start, duration: t.end - t.start, speechAt: t.speechStart + t.start - t.offset };
  return end > start ? { start, duration: end - start, speechAt: t.speechStart + start - t.offset } : null;
}

const open = (file: File) => new Input({ formats: ALL_FORMATS, source: new BlobSource(file) });

export async function inspectVideo(file: File): Promise<Source> {
  const input = open(file);
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) throw new Error('invalid-video');
    const [width, height, first, end] = await Promise.all([track.getDisplayWidth(), track.getDisplayHeight(), track.getFirstTimestamp(), track.computeDuration()]);
    const duration = end - first;
    if (!(duration > 0) || !Number.isFinite(duration) || !width || !height) throw new Error('invalid-video');
    const sink = new CanvasSink(track, { width: Math.min(width, 440) });
    const initial = await sink.getCanvas(first);
    if (!initial) throw new Error('invalid-video');
    const canvas = document.createElement('canvas');
    canvas.width = initial.canvas.width;
    canvas.height = initial.canvas.height;
    canvas.getContext('2d')!.drawImage(initial.canvas, 0, 0);
    // Video-only files and unsupported audio codecs still allow manual editing.
    let reference: Float32Array | undefined;
    let referenceStart: number | undefined;
    try {
      const audio = await input.getPrimaryAudioTrack();
      if (audio) {
        // The editor's video clock starts at the first picture, not container time zero.
        const origin = (await audio.getFirstTimestamp()) - first;
        if (Number.isFinite(origin)) {
          const decoded = await new OfflineAudioContext(1, 1, 48000).decodeAudioData(await file.arrayBuffer());
          reference = envelope(decoded);
          referenceStart = origin;
        }
      }
    } catch { /* No reliable reference. */ }
    return { file, reference, referenceStart, width, height, duration, poster: canvas.toDataURL('image/jpeg', 0.82) };
  } finally { input.dispose(); }
}

export async function inspectSpeech(file: File): Promise<Speech> {
  const context = new OfflineAudioContext(2, 1, 48000);
  const buffer = await context.decodeAudioData(await file.arrayBuffer());
  if (!buffer.length || !Number.isFinite(buffer.duration)) throw new Error('invalid-speech');
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, ch) => buffer.getChannelData(ch));
  const peaks = Array.from({ length: 128 }, (_, col) => {
    let peak = 0;
    const start = Math.floor(col * buffer.length / 128);
    const end = Math.floor((col + 1) * buffer.length / 128);
    for (let i = start; i < end; i++) for (const channel of channels) peak = Math.max(peak, Math.abs(channel[i]));
    return peak;
  });
  return { buffer, peaks, energy: envelope(buffer) };
}

// Local acceptance can read the same decision and residual as the editor without
// retaining media, publishing diagnostics or changing the numeric editor API.
export function alignmentDetails(video: Source, speech: Speech) {
  return alignmentReport(video.reference, speech.energy, video.referenceStart ?? 0);
}

export function alignment(video: Source, speech: Speech) {
  return alignmentDetails(video, speech).offset;
}

function dimensions(s: Source) {
  // Keep source geometry; AVC and VP8 both work with even dimensions.
  return { width: Math.max(2, Math.floor(s.width / 2) * 2), height: Math.max(2, Math.floor(s.height / 2) * 2) };
}
function codec(kind: ExportKind) { return kind === 'mp4' ? { video: 'avc', audio: 'aac' } as const : { video: 'vp8', audio: 'opus' } as const; }
const bitrateFor = (width: number, height: number) => Math.min(12000000, Math.max(900000, width * height * 4));

export async function supportedFormats(source: Source, speech: Speech): Promise<ExportKind[]> {
  const { width, height } = dimensions(source);
  const { sampleRate } = speech.buffer;
  const numberOfChannels = Math.min(speech.buffer.numberOfChannels, 2);
  const kinds: ExportKind[] = ['mp4', 'webm'];
  const supported = await Promise.all(kinds.map(async kind => {
    const c = codec(kind);
    try {
      return await canEncodeVideo(c.video, { width, height, bitrate: bitrateFor(width, height) }) &&
        await canEncodeAudio(c.audio, { sampleRate, numberOfChannels, bitrate: 128000 });
    } catch { return false; }
  }));
  return kinds.filter((_, i) => supported[i]);
}

export async function renderClip({ source, speech, window, guide, keyframes, kind, signal, onProgress, transformFrame }: {
  source: Source; speech: Speech; window: Window; guide?: MouthRegion; keyframes: MouthGuide[];
  kind: ExportKind; signal?: AbortSignal; onProgress?: (progress: number, stage: RenderStage) => void;
  transformFrame?: (frame: CanvasRenderingContext2D, elapsedSeconds: number) => Promise<void>;
}): Promise<RenderedClip> {
  signal?.throwIfAborted();
  const { width, height } = dimensions(source);
  const { start, duration, speechAt } = window;
  const input = open(source.file);
  const target = new BufferTarget();
  const output = new Output({ target, format: kind === 'mp4' ? new Mp4OutputFormat({ fastStart: 'in-memory' }) : new WebMOutputFormat() });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track) throw new Error('invalid-video');
    const first = await track.getFirstTimestamp();
    const decoded = new CanvasSink(track, { width, height, fit: 'fill', poolSize: 2 });
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('canvas-unavailable');
    const codes = codec(kind);
    const frames = new CanvasSource(canvas, { codec: codes.video, bitrate: bitrateFor(width, height) });
    const voice = new AudioSampleSource({ codec: codes.audio, bitrate: 128000 });
    // Use a monotonic sampled clock so variable-frame-rate footage and cuts between frames
    // both begin with the correct source frame. Clip the final frame exactly at the cut.
    const fps = 30;
    output.addVideoTrack(frames);
    output.addAudioTrack(voice);
    await output.start();
    // Avoid a zero-length extra frame when floating-point trim subtraction lands
    // just above an exact frame boundary. Never advance time by repeated addition.
    const count = Math.max(1, Math.ceil(duration * fps - 1e-9));
    const frameTime = (index: number) => index / fps;
    function* clock() { for (let i = 0; i < count; i++) yield first + start + frameTime(i); }
    const audio = speech.buffer;
    const rate = audio.sampleRate;
    const channels = Math.min(audio.numberOfChannels, 2);
    const audioFirst = Math.round(speechAt * rate);
    const audioFrames = Math.round(duration * rate);
    if (audioFrames < 1) throw new Error('no-overlap');
    let audioCursor = 0;
    async function feedAudio(until: number) {
      const limit = Math.min(audioFrames, Math.ceil(until * rate));
      while (audioCursor < limit) {
        signal?.throwIfAborted();
        const n = Math.min(limit - audioCursor, 4096);
        const samples = new Float32Array(channels * n);
        const from = audioFirst + audioCursor;
        const lo = Math.max(0, from), hi = Math.min(audio.length, from + n);
        if (hi > lo) for (let ch = 0; ch < channels; ch++) {
          samples.set(audio.getChannelData(ch).subarray(lo, hi), ch * n + lo - from);
        }
        const sample = new AudioSample({ data: samples, format: 'f32-planar', sampleRate: rate, numberOfChannels: channels, timestamp: audioCursor / rate });
        try { await voice.add(sample); } finally { sample.close(); }
        audioCursor += n;
      }
    }
    let i = 0;
    onProgress?.(0, 'frames');
    for await (const frame of decoded.canvasesAtTimestamps(clock())) {
      signal?.throwIfAborted();
      if (!frame) throw new Error('missing-frame');
      const t = frameTime(i);
      const dt = (i + 1 === count ? duration : frameTime(i + 1)) - t;
      ctx.drawImage(frame.canvas, 0, 0, width, height);
      if (transformFrame) await transformFrame(ctx, t);
      else if (guide) warpMouth(ctx, guide, openingAt(keyframes, start + t));
      signal?.throwIfAborted();
      await frames.add(t, dt);
      await feedAudio(t + dt);
      i++;
      if (i % 3 === 0 || i === count) onProgress?.(Math.round(94 * i / count), 'frames');
    }
    if (i !== count) throw new Error('missing-frame');
    onProgress?.(95, 'audio');
    await feedAudio(duration);
    frames.close();
    voice.close();
    signal?.throwIfAborted();
    onProgress?.(98, 'finalize');
    await output.finalize();
    signal?.throwIfAborted();
    if (!target.buffer?.byteLength) throw new Error('empty-export');
    return { blob: new Blob([target.buffer], { type: kind === 'mp4' ? 'video/mp4' : 'video/webm' }), duration, width, height, kind };
  } catch (error) {
    if (output.state !== 'finalized') await output.cancel().catch(() => {});
    throw error;
  } finally { input.dispose(); }
}
