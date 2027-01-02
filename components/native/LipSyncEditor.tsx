'use client';

import { useEffect, useRef, useState } from 'react';
import { Dropzone, Field, Fields, PrimaryAction, ToolFrame } from '@/components/Layout';
import { type UiStrings, formatMessage } from '@/lib/ui-strings';
import { createEditSession, regionFromCorners, setOpeningGuide } from '@/lib/lip-sync-session';
import type { ExportKind, Source, Speech, Timeline, Window as ClipWindow } from '@/lib/lip-sync-media';
import { approvedRelease } from '@/lib/edtalk-assets';
import type { AlignmentReport } from '@/lib/lip-sync-alignment';
import type { MouthRegion } from '@/lib/lip-sync-geometry';

// Next exposes only the release cleared for this build's stage. An empty value is a hold.
const automaticRelease = approvedRelease();
const load = () => import('@/lib/lip-sync-media');
type Input = 'video' | 'speech';
type Mode = 'original' | 'replacement' | 'edited';
type Result = { edited: string; replacement: string; original: string; range: ClipWindow; kind: ExportKind; method: Method; inference?: { completedFrames: number; gpuSessionFrames: number; wasmSessionFrames: number } };
type Method = 'edtalk' | 'manual' | 'audio';
const timeLabel = (seconds: number) => `${seconds.toFixed(2)} s`;
const release = (result: Result) => Object.values({ edited: result.edited, replacement: result.replacement, original: result.original }).forEach(url => URL.revokeObjectURL(url));

export default function LipSyncEditor({ t }: { t: UiStrings }) {
  const [video, setVideo] = useState<Source>();
  const [speech, setSpeech] = useState<Speech & { name: string }>();
  const [sourceUrl, setSourceUrl] = useState('');
  const [session, setSession] = useState(() => createEditSession());
  const [busy, setBusy] = useState<Partial<Record<Input, boolean>>>({});
  const [errors, setErrors] = useState<Partial<Record<Input, string>>>({});
  const [retryFiles, setRetryFiles] = useState<Partial<Record<Input, File>>>({});
  const [over, setOver] = useState<Input>();
  const [support, setSupport] = useState<ExportKind[]>();
  const [kind, setKind] = useState<ExportKind>();
  const [checking, setChecking] = useState(false);
  const [working, setWorking] = useState(false);
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState(t.preparing);
  const [error, setError] = useState('');
  const [approvalAttempt, setApprovalAttempt] = useState(0);
  const [reason, setReason] = useState('');
  const [notice, setNotice] = useState('');
  const [guideError, setGuideError] = useState('');
  const [previewError, setPreviewError] = useState('');
  const [result, setResult] = useState<Result>();
  const [stale, setStale] = useState(false);
  const [mode, setMode] = useState<Mode>('edited');
  const [playhead, setPlayhead] = useState(0);
  const [opening, setOpening] = useState(20);
  const [playing, setPlaying] = useState(false);
  const [trim, setTrim] = useState<Input>();
  const inputs = useRef<Partial<Record<Input, HTMLInputElement>>>({});
  const serial = useRef({ video: 0, speech: 0 });
  const job = useRef<AbortController | null>(null);
  const guideVideo = useRef<HTMLVideoElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const output = useRef<HTMLDivElement>(null);
  const trimContext = useRef<AudioContext | null>(null);
  const point = useRef<{x:number;y:number} | null>(null);
  const pendingSeek = useRef<number | null>(null);
  const { timeline, region, guides } = session;

  useEffect(() => {
    if (!video) return;
    const url = URL.createObjectURL(video.file);
    setSourceUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [video]);
  useEffect(() => {
    if (!result) return;
    return () => release(result);
  }, [result]);
  useEffect(() => () => { job.current?.abort(); void trimContext.current?.close().catch(() => {}); }, []);
  const [alignment, setAlignment] = useState<AlignmentReport>();
  const match = alignment?.offset ?? null;
  const [formatFailure, setFormatFailure] = useState<'load' | 'check'>();
  const [formatAttempt, retryFormats] = useState(0);
  useEffect(() => {
    if (!video || !speech) return;
    let cancelled = false;
    setChecking(true);
    setSupport(undefined);
    setKind(undefined);
    setFormatFailure(undefined);
    void (async () => {
      let engine: Awaited<ReturnType<typeof load>>;
      try { engine = await load(); }
      catch { if (!cancelled) setFormatFailure('load'); return; }
      try {
        if (cancelled) return;
        const report = engine.alignmentDetails(video, speech);
        const { offset } = report;
        setAlignment(report);
        if (offset !== null && !formatAttempt) setSession(old => ({ ...old, timeline: { ...old.timeline, offset } }));
        const formats = await engine.supportedFormats(video, speech);
        if (cancelled) return;
        setSupport(formats);
        if (formats.includes('mp4')) setKind('mp4');
      } catch { if (!cancelled) setFormatFailure('check'); }
    })().finally(() => { if (!cancelled) setChecking(false); });
    return () => { cancelled = true; };
  }, [video, speech, formatAttempt]);

  function stopTrim() {
    guideVideo.current?.pause();
    const context = trimContext.current;
    trimContext.current = null;
    if (context) void context.close().catch(() => {});
    setTrim(undefined);
  }

  async function pick(slot: Input, file?: File) {
    if (!file || job.current) return;
    const token = ++serial.current[slot];
    const current = () => serial.current[slot] === token;
    setBusy(old => ({ ...old, [slot]: true }));
    setErrors(old => ({ ...old, [slot]: undefined }));
    setRetryFiles(old => ({ ...old, [slot]: undefined }));
    let loadFailure = false;
    try {
      const engine = await load().catch(err => { loadFailure = true; throw err; });
      if (slot === 'video') {
        const next = await engine.inspectVideo(file);
        if (!current()) return;
        stopTrim();
        setVideo(next);
        setPlayhead(0);
        setSession(old => ({ ...old, region: undefined, guides: [], timeline: { ...old.timeline, start: 0, end: next.duration, offset: 0 } }));
      } else {
        const next = await engine.inspectSpeech(file);
        if (!current()) return;
        stopTrim();
        setSpeech({ ...next, name: file.name });
        setSession(old => ({ ...old, timeline: { ...old.timeline, speechStart: 0, speechEnd: next.buffer.duration, offset: 0 } }));
      }
      retryFormats(0);
      setAlignment(undefined);
      setStale(true);
      setError('');
      setNotice('');
    } catch {
      if (current()) {
        setRetryFiles(old => ({ ...old, [slot]: file }));
        setErrors(old => ({ ...old, [slot]: loadFailure ? t.loadError : slot === 'video' ? t.videoError : t.speechError }));
      }
    } finally {
      if (current()) setBusy(old => ({ ...old, [slot]: false }));
    }
  }

  const isReading = Boolean(busy.video || busy.speech);
  const unavailable = !video || !speech || isReading || checking;
  const action = working ? t.preparing : isReading ? t.reading : !video ? t.addVideo : !speech ? t.addSpeech : checking ? t.openingFiles : formatFailure ? t.retryExportCheck : t.automaticGenerate;

  async function prepare(method: Method) {
    const automatic = method === 'edtalk';
    if (job.current) return;
    if (!video || !speech) { inputs.current[!video ? 'video' : 'speech']?.focus(); return; }
    if (isReading || checking) return;
    if (automatic && !automaticRelease) {
      setReason('approval');
      setError(t.automaticNotStarted);
      setApprovalAttempt(count => count + 1);
      return;
    }
    if (formatFailure) { retryFormats(attempt => attempt + 1); return; }
    if (automatic && !support?.includes('mp4')) { setReason('mp4'); setError(t.automaticMp4Error); return; }
    const exportKind = automatic ? 'mp4' : kind;
    if (!exportKind) {
      if (support?.length) document.getElementById('lip-format')?.focus();
      return;
    }
    stopTrim();
    player.current?.pause();
    setNotice('');
    setError('');
    setPreviewError('');
    const controller = new AbortController();
    job.current = controller;
    setWorking(true);
    setProgress(0);
    setStage(t.preparing);
    let model: Awaited<ReturnType<typeof import('@/lib/edtalk-runner').createEDTalk>> | undefined;
    let inferenceErrors: typeof import('@/lib/edtalk-runner').EDTalkError | undefined;
    try {
      let engine: Awaited<ReturnType<typeof load>>;
      try { engine = await load(); } catch {
        if (controller.signal.aborted) setNotice(t.renderCancelled);
        else { setReason('load'); setError(t.loadError); }
        return;
      }
      controller.signal.throwIfAborted();
      const range = engine.overlap(timeline, match === timeline.offset && timeline.speechStart === 0 && timeline.speechEnd === speech.buffer.duration);
      if (!range) { setReason('overlap'); setError(t.noOverlap); return; }
      if (automatic && automaticRelease) {
        if (!isSecureContext || typeof WebAssembly !== 'object' || !globalThis.crypto?.subtle) {
          setReason('compatibility'); setError(t.automaticCompatibility); return;
        }
        let gpu = false;
        try {
          gpu = Boolean(await (navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } }).gpu?.requestAdapter());
        } catch { /* A denied or unavailable adapter can still use the approved WASM path. */ }
        controller.signal.throwIfAborted();
        const adapter = await import('@/lib/edtalk-runner').catch(() => undefined);
        controller.signal.throwIfAborted();
        if (!adapter) { setReason('load'); setError(t.automaticLoadError); return; }
        inferenceErrors = adapter.EDTalkError;
        model = await adapter.createEDTalk({ release: automaticRelease, speech, window: range, signal: controller.signal, gpu,
          progress: (step, bytes, total) => {
            setStage(step === 'download' ? t.modelDownload : step === 'cache' ? t.modelCache : step === 'store' ? t.modelStore : step === 'runtime' ? t.modelRuntime : step === 'model' ? t.modelOpen : t.modelSpeech);
            if (bytes !== undefined && total) setProgress(Math.round(45 * bytes / total));
          },
        });
      }
      if (automatic && typeof model?.transformFrame !== 'function') {
        setReason('load'); setError(t.automaticLoadError); return;
      }
      const hasMouthEdits = automatic || (method === 'manual' && Boolean(region && guides.length));
      if (method === 'manual' && !hasMouthEdits) { setReason('guide'); setError(t.manualGuideRequired); return; }
      const run = (edited: boolean, base: number, share: number) => engine.renderClip({
        source: video, speech, window: range, guide: edited && !automatic ? region : undefined, keyframes: edited && !automatic ? guides : [], kind: exportKind, signal: controller.signal,
        transformFrame: edited ? model?.transformFrame : undefined,
        onProgress: (value, step) => {
          setProgress(Math.round((automatic ? 45 : 0) + (automatic ? .55 : 1) * (100 * base + share * value)));
          setStage(step === 'frames' ? t.rendering : step === 'audio' ? t.encodingSpeech : t.finalizing);
        },
      });
      const edited = await run(hasMouthEdits, 0, hasMouthEdits ? .55 : 1);
      controller.signal.throwIfAborted();
      const inference = model?.frameStats();
      // Mirror renderClip's 30 Hz output clock, including its final partial frame.
      const expectedFrames = Math.max(1, Math.ceil(range.duration * 30 - 1e-9));
      if (automatic && (!inference || inference.completedFrames !== expectedFrames || inference.gpuSessionFrames + inference.wasmSessionFrames !== expectedFrames || !edited.blob.size || edited.kind !== 'mp4')) {
        setReason('model'); setError(t.automaticModelError); return;
      }
      // Release the session before allocating another encoder for comparison.
      if (model) {
        await model.close().catch(() => {});
        model = undefined;
      }
      controller.signal.throwIfAborted();
      const replacement = hasMouthEdits ? await run(false, .55, .45) : edited;
      controller.signal.throwIfAborted();
      const editedUrl = URL.createObjectURL(edited.blob);
      const replacementUrl = replacement === edited ? editedUrl : URL.createObjectURL(replacement.blob);
      pendingSeek.current = Math.min(range.duration, Math.max(0, playhead - range.start));
      setMode(method === 'audio' ? 'replacement' : 'edited');
      setStale(false);
      setResult({ edited: editedUrl, replacement: replacementUrl, original: URL.createObjectURL(video.file), range, kind: exportKind, method, inference });
      requestAnimationFrame(() => {
        const node = output.current;
        if (node) {
          const { top, bottom } = node.getBoundingClientRect();
          if (top < 0 || bottom > window.innerHeight) node.scrollIntoView({ block: 'start' });
        }
      });
    } catch (cause) {
      if (controller.signal.aborted) setNotice(t.renderCancelled);
      else if (inferenceErrors && cause instanceof inferenceErrors) {
        setReason(cause.stage);
        const messages = {
          approval: t.automaticUnavailable, integrity: t.automaticIntegrityError,
          compatibility: t.automaticCompatibility, runtime: t.automaticLoadError,
          assets: t.automaticAssetError, face: t.automaticFaceError, model: t.automaticModelError,
        };
        setError(messages[cause.stage]);
      }
      else { setReason('render'); setError(t.renderError); }
    } finally {
      await model?.close().catch(() => {});
      job.current = null;
      setWorking(false);
    }
  }

  function start(method: Method) {
    void prepare(method).catch(() => { setReason('render'); setError(t.renderError); });
  }

  function seek(value: number) {
    if (!Number.isFinite(value)) return;
    const next = Math.min(video?.duration ?? 0, Math.max(value, 0));
    setPlayhead(next);
    if (guideVideo.current?.readyState) guideVideo.current.currentTime = next;
    if (result && player.current?.readyState) {
      const relative = Math.min(result.range.duration, Math.max(0, next - result.range.start));
      player.current.currentTime = mode === 'original' ? result.range.start + relative : relative;
    }
  }

  function switchMode(next: Mode) {
    if (next === mode || !result) return;
    const actual = player.current?.currentTime ?? 0;
    const relative = mode === 'original' ? actual - result.range.start : actual;
    pendingSeek.current = Math.max(0, Math.min(relative, result.range.duration)) + (next === 'original' ? result.range.start : 0);
    player.current?.pause();
    setMode(next);
  }

  async function playTrim(slot: Input) {
    if (trim === slot) { stopTrim(); return; }
    stopTrim();
    player.current?.pause();
    setPreviewError('');
    try {
      if (slot === 'video' && guideVideo.current) {
        if (timeline.end <= timeline.start) { setPreviewError(t.noOverlap); return; }
        guideVideo.current.currentTime = timeline.start;
        await guideVideo.current.play();
        setTrim(slot);
      }
      if (slot === 'speech' && speech) {
        if (timeline.speechEnd <= timeline.speechStart) { setPreviewError(t.noOverlap); return; }
        const context = new AudioContext();
        trimContext.current = context;
        const node = context.createBufferSource();
        node.buffer = speech.buffer;
        node.connect(context.destination);
        node.onended = () => { if (trimContext.current === context) stopTrim(); };
        await context.resume();
        if (trimContext.current !== context) return;
        node.start(0, timeline.speechStart, timeline.speechEnd - timeline.speechStart);
        setTrim(slot);
      }
    } catch { stopTrim(); setPreviewError(t.previewError); }
  }

  function setRegion(next: MouthRegion) {
    setSession(old => ({ ...old, region: next }));
    setGuideError('');
    setStale(true);
  }

  function addGuide() {
    if (!region) { setGuideError(t.regionError); return; }
    setSession(old => ({ ...old, guides: setOpeningGuide(old.guides, playhead, opening / 100) }));
    setGuideError('');
    setStale(true);
  }

  function files(slot: Input) {
    const source = slot === 'video' ? video : speech;
    const seconds = slot === 'video' ? video?.duration : speech?.buffer.duration;
    const name = slot === 'video' ? video?.file.name : speech?.name;
    return <div className="lip-input" onDragOver={event => { event.preventDefault(); if (!working) setOver(slot); }} onDragLeave={event => { if (!event.currentTarget.contains(event.relatedTarget as Node)) setOver(undefined); }} onDrop={event => { event.preventDefault(); setOver(undefined); void pick(slot, event.dataTransfer.files[0]); }}>
      <Dropzone over={over === slot} choose={slot === 'video' ? source ? t.replaceVideo : t.chooseVideo : source ? t.replaceSpeech : t.chooseSpeech} file={<input id={slot} ref={node => { if (node) inputs.current[slot] = node; }} type="file" accept={slot === 'video' ? '.mp4,video/mp4' : '.wav,.m4a,.mp3,audio/wav,audio/mp4,audio/x-m4a,audio/mpeg'} disabled={working} aria-describedby={errors[slot] ? `lip-${slot}-error` : undefined} data-tool-input={slot} data-primary-upload={slot === 'video' ? '' : undefined} onChange={event => { void pick(slot, event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />}>
        <svg className="lip-upload-icon" width="32" height="32" viewBox="0 0 32 32" fill="none" aria-hidden="true"><path d="M16 22V6m-6 6 6-6 6 6M6 21v5h20v-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/></svg>
        <p className="lip-input-title">{t[slot]}</p>
        <p className="lip-filename" role="status">{busy[slot] ? t.reading : name && seconds ? `${name} · ${seconds.toFixed(2)} s` : name || (slot === 'video' ? t.videoFormats : t.speechFormats)}</p>
      </Dropzone>
      {errors[slot] && <p className="lip-error" id={`lip-${slot}-error`} role="alert">{errors[slot]}</p>}
      {retryFiles[slot] && <button type="button" className="ss-secondary" disabled={working} onClick={() => { void pick(slot, retryFiles[slot]); }}>{slot === 'video' ? t.retryVideoRead : t.retrySpeechRead}</button>}
    </div>;
  }

  function number(id: string, label: string, value: number, update: (value: number) => void, min: number, max: number, step: number) {
    return <Field label={label} htmlFor={id}><input id={id} type="number" min={min} max={max} step={step} value={Number(value.toFixed(3))} disabled={working} data-tool-input={id} onChange={event => { if (Number.isFinite(event.currentTarget.valueAsNumber)) update(event.currentTarget.valueAsNumber); }} /></Field>;
  }
  function trimField(id: string, label: string, key: keyof Timeline, min: number, max: number) {
    return number(id, label, timeline[key], value => {
      setSession(old => ({ ...old, timeline: { ...old.timeline, [key]: Math.min(max, Math.max(min, value)) } }));
      setStale(true);
    }, min, max, .01);
  }
  function regionField(id: string, label: string, key: keyof MouthRegion) {
    const base = region ?? { x: .35, y: .55, width: .3, height: .2 };
    const upper = key === 'x' ? 1 - base.width : key === 'y' ? 1 - base.height : key === 'width' ? 1 - base.x : 1 - base.y;
    const lower = key === 'width' || key === 'height' ? 1 : 0;
    return number(id, label, base[key] * 100, value => setRegion({ ...base, [key]: Math.min(upper, Math.max(lower / 100, value / 100)) }), lower, upper * 100, 1);
  }

  const settings = video && speech ? <div className="lip-options">
    <Fields columns={2}>
      {trimField('trim-start', t.videoTrimStart, 'start', 0, video.duration)}
      {trimField('video-trim-end', t.videoTrimEnd, 'end', 0, video.duration)}
      {trimField('speech-trim-start', t.speechTrimStart, 'speechStart', 0, speech.buffer.duration)}
      {trimField('speech-trim-end', t.speechTrimEnd, 'speechEnd', 0, speech.buffer.duration)}
      {trimField('speech-offset', t.offset, 'offset', -speech.buffer.duration, video.duration)}
    </Fields>
    <div className="lip-secondary-row">
      <button type="button" className="ss-secondary" disabled={working} onClick={() => void playTrim('video')}>{trim === 'video' ? t.stop : t.trimVideoPreview}</button>
      <button type="button" className="ss-secondary" disabled={working} onClick={() => void playTrim('speech')}>{trim === 'speech' ? t.stop : t.trimSpeechPreview}</button>
    </div>
    <div className="lip-guide">
      <p><strong>{t.editRegion}</strong></p><p>{t.regionHint}</p>
      <div className="lip-guide-frame" style={{ aspectRatio: `${video.width} / ${video.height}` }}>
        <video ref={guideVideo} src={sourceUrl || undefined} playsInline preload="metadata" poster={video.poster} onLoadedMetadata={() => { if (guideVideo.current) guideVideo.current.currentTime = playhead; }} onTimeUpdate={() => {
          const node = guideVideo.current;
          if (!node || node.paused) return;
          setPlayhead(node.currentTime);
          if (node.currentTime >= timeline.end) stopTrim();
        }} onEnded={stopTrim} />
        <div className="lip-region-overlay" onPointerDown={event => {
          if (working || trim) return;
          const rect = event.currentTarget.getBoundingClientRect();
          point.current = { x: (event.clientX - rect.x) / rect.width, y: (event.clientY - rect.y) / rect.height };
          event.currentTarget.setPointerCapture(event.pointerId);
        }} onPointerCancel={() => { point.current = null; }} onPointerUp={event => {
          const start = point.current;
          if (!start) return;
          point.current = null;
          const rect = event.currentTarget.getBoundingClientRect();
          const next = regionFromCorners(start, { x: (event.clientX - rect.x) / rect.width, y: (event.clientY - rect.y) / rect.height });
          if (next) setRegion(next);
        }}>
          {region && <span className="lip-region" style={{ left: `${region.x * 100}%`, top: `${region.y * 100}%`, width: `${region.width * 100}%`, height: `${region.height * 100}%` }} />}
        </div>
      </div>
      <Field label={t.playhead} htmlFor="lip-scrub" value={timeLabel(playhead)}><input type="range" id="lip-scrub" min={0} max={video.duration} step={.01} value={playhead} disabled={working} onChange={event => { stopTrim(); seek(event.currentTarget.valueAsNumber); }} /></Field>
      <Fields columns={2}>
        {number('playhead', t.playhead, playhead, seek, 0, video.duration, .01)}
        {regionField('mouth-width', t.mouthWidth, 'width')}
        {regionField('mouth-x', t.mouthX, 'x')}
        {regionField('mouth-y', t.mouthY, 'y')}
        {regionField('mouth-height', t.mouthHeight, 'height')}
        {number('mouth-opening', t.mouthOpening, opening, value => setOpening(Math.min(100, Math.max(-100, value))), -100, 100, 1)}
      </Fields>
      <p>{t.openingHint}</p>
      <div className="lip-secondary-row"><button type="button" className="ss-secondary" disabled={working} onClick={addGuide}>{t.setGuide}</button>{guides.map(guide => <button key={guide.time} className="ss-secondary" type="button" disabled={working} onClick={() => { setSession(old => ({ ...old, guides: old.guides.filter(item => item.time !== guide.time) })); setStale(true); }}>{formatMessage(t.removeGuide, { time: timeLabel(guide.time) })}</button>)}</div>
      {guideError && <p className="lip-error" role="alert">{guideError}</p>}
    </div>
    {previewError && <p className="lip-error" role="alert">{previewError}</p>}
  </div> : undefined;

  return <div data-capability="lip-sync" data-operation="lip-sync" data-state={working ? 'working' : error ? 'error' : result ? 'result' : video && speech ? 'ready' : 'idle'} data-task-reason={error ? reason : undefined}>
    <ToolFrame id="lip-sync-editor" className="lip-editor" label={t.toolLabel} options={settings} optionsLabel={t.options}>
      {video && speech && !checking && !formatFailure && <p role="status">{match === null ? 'No confident audio match. Check the speech offset manually.' : match === timeline.offset ? `Matched original audio · offset ${Math.round(match * 1000)} ms` : 'Using your manual speech offset.'}</p>}
      {alignment && match !== null && match === timeline.offset && timeline.speechStart === 0 && timeline.speechEnd === speech?.buffer.duration && alignment.beforeMs !== null && alignment.afterMs !== null && <p data-alignment-before-ms={alignment.beforeMs} data-alignment-after-ms={alignment.afterMs}>{formatMessage(t.alignmentResidual, { before: alignment.beforeMs, after: alignment.afterMs })}</p>}
      {automaticRelease && <p>{t.automaticDownload}</p>}
      {!automaticRelease && (!video || !speech) && <p>{t.automaticUnavailable}</p>}
      <div className="lip-inputs">{files('video')}{files('speech')}</div>
      {speech && <svg className="lip-wave" width="100%" height="24" viewBox="0 0 120 24" preserveAspectRatio="none" role="img" aria-label={t.speechTrack}>{speech.peaks.map((peak, index, all) => <path key={index} d={`M${(index + .5) * 120 / all.length} ${12 - peak * 11}v${Math.max(1, peak * 22)}`} stroke="currentColor" strokeWidth={.6} />)}</svg>}
      {formatFailure && <p className="lip-error" role="alert">{formatFailure === 'load' ? t.loadError : t.exportCheckError}</p>}
      {support && !support.length && <p className="lip-error" role="alert">{t.codecError}</p>}
      {support?.includes('webm') && !support.includes('mp4') && <div className="lip-format"><p>{t.webmHint}</p><Field label={t.exportFormat} htmlFor="lip-format"><select id="lip-format" value={kind ?? ''} disabled={working} onChange={event => setKind(event.currentTarget.value === 'webm' ? 'webm' : undefined)}><option value="">{t.selectFormat}</option><option value="webm">WebM</option></select></Field></div>}
      {!automaticRelease && video && speech && error !== t.automaticNotStarted && <p>{t.automaticMissing}</p>}
      <PrimaryAction data-tool-action="run" aria-disabled={unavailable || working} aria-busy={working} onClick={() => start('edtalk')}>{action}</PrimaryAction>
      {error === t.automaticNotStarted && <p key={approvalAttempt} ref={node => { node?.focus(); }} tabIndex={-1} className="lip-error" role="alert">{error}</p>}
      {video && speech && <details className="lip-options"><summary>{t.comparisonOptions}</summary>
        <button type="button" className="ss-secondary" disabled={unavailable || working || (!kind && !formatFailure)} onClick={() => start('audio')}>{t.replacement}</button>
        {region && guides.length > 0 && <button type="button" className="ss-secondary" disabled={unavailable || working || (!kind && !formatFailure)} onClick={() => start('manual')}>{t.manualPreview}</button>}
      </details>}
      {working ? <div className="lip-progress"><p role="status">{stage} {progress}%</p><progress max={100} value={progress} aria-label={stage} /><button type="button" className="ss-secondary" onClick={() => job.current?.abort()}>{t.cancel}</button></div> : <p className="lip-hint">{t.localHint}</p>}
      {notice && <p role="status">{notice}</p>}
      {error && error !== t.automaticNotStarted && <p className="lip-error" role="alert">{error}</p>}
      {result && <div ref={output} className="lip-result" data-tool-output="edited-video" data-state="result" data-method={result.method} data-generated-frames={result.inference?.completedFrames} data-webgpu-session-frames={result.inference?.gpuSessionFrames} data-wasm-session-frames={result.inference?.wasmSessionFrames}>
        <h2>{result.method === 'edtalk' ? t.automaticResult : result.method === 'manual' ? t.manualResult : t.replacement}</h2>
        <div className="lip-result-body">
          <video ref={player} src={result[mode]} playsInline preload="metadata" aria-label={t[mode]} onLoadedMetadata={() => { if (player.current && pendingSeek.current !== null) { player.current.currentTime = pendingSeek.current; pendingSeek.current = null; } }} onPlay={() => setPlaying(true)} onPause={() => setPlaying(false)} onEnded={() => setPlaying(false)} onTimeUpdate={() => {
            const node = player.current;
            if (!node || node.seeking) return;
            const absolute = mode === 'original' ? node.currentTime : node.currentTime + result.range.start;
            setPlayhead(Math.max(result.range.start, Math.min(absolute, result.range.start + result.range.duration)));
            if (mode === 'original' && absolute >= result.range.start + result.range.duration) node.pause();
          }} />
          <div className="lip-result-controls">
            <p>{t.comparison}</p>
            <div className="lip-secondary-row">{(['original', 'replacement', 'edited'] as const).filter(item => item !== 'edited' || result.method !== 'audio').map(item => <button className="ss-secondary" key={item} type="button" aria-pressed={mode === item} onClick={() => switchMode(item)}>{t[item]}</button>)}</div>
            <Field label={t.playhead} htmlFor="result-scrub" value={timeLabel(Math.min(result.range.duration, Math.max(0, playhead - result.range.start)))}><input id="result-scrub" type="range" min={0} max={result.range.duration} step={.01} value={Math.min(result.range.duration, Math.max(0, playhead - result.range.start))} onChange={event => seek(result.range.start + event.currentTarget.valueAsNumber)} /></Field>
            <div className="lip-secondary-row"><button className="ss-secondary" type="button" onClick={() => {
              const node = player.current;
              if (!node) return;
              if (!node.paused) { node.pause(); return; }
              stopTrim();
              setPreviewError('');
              const start = mode === 'original' ? result.range.start : 0;
              if (node.currentTime < start || node.currentTime >= start + result.range.duration - .04) node.currentTime = start;
              void node.play().catch(() => setPreviewError(t.previewError));
            }}>{playing ? t.pause : t.play}</button><a className="ss-secondary" data-tool-action="export" href={result.edited} download={`lip-sync.${result.kind}`}>{t.exportVideo}</a></div>
            {stale && <p role="status">{t.updatePreview}</p>}
            {previewError && <p className="lip-error" role="alert">{previewError}</p>}
          </div>
        </div>
      </div>}
    </ToolFrame>
  </div>;
}
