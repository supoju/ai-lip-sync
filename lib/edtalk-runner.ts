import type { InferenceSession as Session } from 'onnxruntime-web';
import type { FaceLandmarker as Detector } from '@mediapipe/tasks-vision';
import { AssetIntegrityError, configuredRelease, loadModelAsset, type EDTalkRelease } from './edtalk-assets';
import { faceFrames, faceSize } from './edtalk-frame';
import { speechFeatures } from './edtalk-speech';
import type { Speech, Window as ClipWindow } from './lip-sync-media';

const runtimeBase = '/edtalk-runtime/v1';
const targetShape = [1, 3, faceSize, faceSize];
const sourceShape = [1, 1, 80, 16];
const sameShape = (actual: readonly (number | string)[], expected: number[], allowDynamic = false) => actual.length === expected.length && actual.every((size, i) => size === expected[i] || (allowDynamic && typeof size === 'string'));

export type EDTalkStage = 'download' | 'cache' | 'store' | 'runtime' | 'model' | 'speech';
export class EDTalkError extends Error {
  constructor(public stage: 'approval' | 'assets' | 'integrity' | 'runtime' | 'compatibility' | 'model' | 'face', cause?: unknown) {
    super(`EDTalk ${stage}`, { cause });
  }
}

function verifyModel(model: Session) {
  const inputs = { source: sourceShape, target: targetShape, weight: [1] };
  const matches = (info: Session.ValueMetadata, shape: number[]) => info.isTensor && info.type === 'float32' && sameShape(info.shape, shape, true);
  if (model.inputMetadata.length !== 3 || Object.entries(inputs).some(([name, shape]) => !model.inputMetadata.some(info => info.name === name && matches(info, shape))) || model.outputMetadata.length !== 1 || !matches(model.outputMetadata[0], targetShape)) throw new EDTalkError('model');
}

export async function createEDTalk({ release, speech, window: range, signal, gpu, progress }: {
  release: EDTalkRelease; speech: Speech; window: ClipWindow; signal: AbortSignal; gpu: boolean;
  progress: (stage: EDTalkStage, bytes?: number, total?: number) => void;
}) {
  signal.throwIfAborted();
  const approved = configuredRelease(release);
  if (!approved) throw new EDTalkError('approval');
  release = approved;
  if (!globalThis.isSecureContext || typeof WebAssembly !== 'object' || !globalThis.crypto?.subtle || typeof OfflineAudioContext !== 'function' || typeof DOMMatrix !== 'function') throw new EDTalkError('compatibility');
  let model: Session | undefined;
  let detector: Detector | undefined;
  const close = async () => {
    try { detector?.close(); } finally { await model?.release(); }
  };
  try {
    progress('runtime');
    const [ort, vision] = await Promise.all([import('onnxruntime-web/webgpu'), import('@mediapipe/tasks-vision')]).catch(cause => { throw new EDTalkError('runtime', cause); });
    signal.throwIfAborted();
    ort.env.wasm.numThreads = 1;
    ort.env.wasm.proxy = false;
    ort.env.wasm.wasmPaths = {
      mjs: `${location.origin}${runtimeBase}/ort-wasm-simd-threaded.jsep.mjs`,
      wasm: `${location.origin}${runtimeBase}/ort-wasm-simd-threaded.jsep.wasm`,
    };
    // Probe script/WASM initialization with a tiny identity graph before fetching any weights.
    // This graph has no weights or media and does not produce a user-visible result.
    const identity = new Uint8Array([8,8,58,55,10,16,10,1,120,18,1,121,34,8,73,100,101,110,116,105,116,121,18,1,112,90,15,10,1,120,18,10,10,8,8,1,18,4,10,2,8,1,98,15,10,1,121,18,10,10,8,8,1,18,4,10,2,8,1,66,2,16,13]);
    try { const probe = await ort.InferenceSession.create(identity, { executionProviders: ['wasm'] }); await probe.release(); }
    catch (cause) { throw new EDTalkError('runtime', cause); }
    signal.throwIfAborted();
    const total = release.model.bytes + release.landmarks.bytes;
    const fetchAsset = (asset: EDTalkRelease['model'], prior: number) => loadModelAsset(release.version, asset, signal, (stage, bytes) => progress(stage, prior + bytes, total)).catch(cause => {
      signal.throwIfAborted();
      throw new EDTalkError(cause instanceof AssetIntegrityError ? 'integrity' : 'assets', cause);
    });
    const landmarks = await fetchAsset(release.landmarks, 0);
    const weights = await fetchAsset(release.model, release.landmarks.bytes);
    signal.throwIfAborted();
    // Neither detector nor EDTalk receives any bytes until both pins have passed.
    progress('runtime');
    try {
      const files = await vision.FilesetResolver.forVisionTasks(`${runtimeBase}/vision`);
      signal.throwIfAborted();
      detector = await vision.FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetBuffer: landmarks.bytes, delegate: 'CPU' }, runningMode: 'VIDEO', numFaces: 2 });
    } catch (cause) { throw new EDTalkError('runtime', cause); }
    signal.throwIfAborted();
    progress('model');
    const start = (provider: 'webgpu' | 'wasm') => ort.InferenceSession.create(weights.bytes, { executionProviders: provider === 'webgpu' ? ['webgpu', 'wasm'] : ['wasm'] });
    let gpuActive = false;
    if (gpu) {
      try { model = await start('webgpu'); gpuActive = true; }
      catch { signal.throwIfAborted(); }
    }
    if (!model) {
      signal.throwIfAborted();
      try { model = await start('wasm'); }
      catch (cause) { throw new EDTalkError('compatibility', cause); }
    }
    signal.throwIfAborted();
    verifyModel(model);
    let session = model;
    const tracker = detector;
    const frames = faceFrames();
    progress('speech');
    const melAt = await speechFeatures(speech.buffer, range.speechAt, range.duration, signal).catch(cause => {
      signal.throwIfAborted();
      throw new EDTalkError('model', cause);
    });
    let completedFrames = 0;
    let lastTime = -1;
    let gpuSessionFrames = 0;
    let wasmSessionFrames = 0;
    const infer = async (source: Float32Array, target: Float32Array) => {
      const feeds = { source: new ort.Tensor('float32', source, sourceShape), target: new ort.Tensor('float32', target, targetShape), weight: new ort.Tensor('float32', new Float32Array([.5]), [1]) };
      let outputs: Awaited<ReturnType<typeof session.run>> | undefined;
      try {
        try {
          outputs = await session.run(feeds);
        } catch (error) {
          // Some devices create a GPU session but fail on the first dispatch.
          signal.throwIfAborted();
          if (!gpuActive) throw error;
          gpuActive = false;
          model = undefined;
          await session.release().catch(() => undefined);
          signal.throwIfAborted();
          model = await start('wasm');
          verifyModel(model);
          session = model;
          signal.throwIfAborted();
          outputs = await session.run(feeds);
        }
        signal.throwIfAborted();
        const face = outputs[session.outputNames[0]];
        if (!face || !(face.data instanceof Float32Array) || face.data.length !== 3 * faceSize * faceSize || !sameShape(face.dims, targetShape)) throw new EDTalkError('model');
        const pixels = face.data.slice();
        if (!pixels.every(Number.isFinite)) throw new EDTalkError('model');
        return pixels;
      } catch (cause) { throw new EDTalkError('model', cause); }
      finally { for (const tensor of [...Object.values(feeds), ...Object.values(outputs ?? {})]) tensor.dispose(); }
    };
    return {
      close,
      // Counts describe the requested session paths, not per-operator GPU placement.
      frameStats: () => ({ completedFrames, gpuSessionFrames, wasmSessionFrames }),
      transformFrame: async (frame: CanvasRenderingContext2D, elapsed: number) => {
        signal.throwIfAborted();
        if (!Number.isFinite(elapsed) || elapsed < 0 || elapsed >= range.duration || elapsed <= lastTime) throw new EDTalkError('model');
        let aligned: ReturnType<typeof frames.align>;
        try {
          const found = tracker.detectForVideo(frame.canvas, elapsed * 1000).faceLandmarks;
          if (found.length !== 1) throw new EDTalkError('face');
          aligned = frames.align(frame, found[0]);
        } catch (cause) { throw new EDTalkError('face', cause); }
        try {
          const output = await infer(melAt(elapsed), aligned.rgb);
          signal.throwIfAborted();
          frames.blend(frame, output, aligned.mapping);
        } catch (cause) {
          signal.throwIfAborted();
          throw new EDTalkError('model', cause);
        }
        lastTime = elapsed;
        completedFrames++;
        if (gpuActive) gpuSessionFrames++;
        else wasmSessionFrames++;
      },
    };
  } catch (cause) {
    await close().catch(() => {});
    signal.throwIfAborted();
    throw cause;
  }
}
