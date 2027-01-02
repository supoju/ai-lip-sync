// next.config.ts verifies stage-specific clearance before exposing a release.
// Publisher pins identify artifacts only; they are never a download fallback.
export type Asset = { url: string; bytes: number; sha256: string };
export type EDTalkRelease = { version: string; model: Asset; landmarks: Asset };
export const EDTALK_BYTES = 270_681_365;
// FaceFusion models-3.3.0 LFS object ID (see repair notes). Identity is not authorization.
export const EDTALK_SHA256 = 'c4dd933458814f280b9b4b94a6d6bd73a103ce8db9a531542831327c0a14d43e';
export const publisherRelease: EDTalkRelease = {
  version: 'facefusion-3.3.0-mp1',
  model: {
    url: 'https://huggingface.co/facefusion/models-3.3.0/resolve/6271ab1c4619ceb2e534d65e0ec973f22a9aec38/edtalk_256.onnx',
    bytes: EDTALK_BYTES, sha256: EDTALK_SHA256,
  },
  landmarks: {
    url: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task',
    bytes: 3758596, sha256: '64184e229b263107bc2b804c6625db1341ff2bb731874b0bcc2fe6544e0bc9ff',
  },
};
const namespace = 'ai-lip-sync/edtalk/';

export function approvedRelease(raw = process.env.NEXT_PUBLIC_EDTALK_RELEASE): EDTalkRelease | undefined {
  if (!raw) return;
  try {
    const config = JSON.parse(raw);
    if (config.model?.sha256 !== EDTALK_SHA256 || config.landmarks?.sha256 !== publisherRelease.landmarks.sha256 || config.releaseApproved !== true || typeof config.version !== 'string' || !/^[a-z0-9][a-z0-9.-]{0,63}$/i.test(config.version)) return;
    const asset = (value: Asset, filename: string, expectedBytes?: number): Asset => {
      const url = new URL(value.url);
      if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash || !url.pathname.endsWith(`/${config.version}/${filename}`) || !Number.isSafeInteger(value.bytes) || value.bytes <= 0 || value.bytes > EDTALK_BYTES || (expectedBytes !== undefined && value.bytes !== expectedBytes) || typeof value.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(value.sha256)) throw new Error('Invalid asset manifest');
      return { url: url.href, bytes: value.bytes, sha256: value.sha256 };
    };
    return { version: config.version, model: asset(config.model, 'edtalk_256.onnx', EDTALK_BYTES), landmarks: asset(config.landmarks, 'face_landmarker.task', publisherRelease.landmarks.bytes) };
  } catch { return undefined; }
}

export class AssetIntegrityError extends Error {}

function sameAsset(a: Asset, b: Asset) {
  return a.url === b.url && a.bytes === b.bytes && a.sha256 === b.sha256;
}

/** Only the sanitized build release can authorize a browser session. */
export function configuredRelease(candidate: EDTalkRelease): EDTalkRelease | undefined {
  const release = approvedRelease();
  if (!release || candidate.version !== release.version || !sameAsset(candidate.model, release.model) || !sameAsset(candidate.landmarks, release.landmarks)) return;
  return release;
}

export async function clearModelCache(): Promise<void> {
  const keys = (await caches.keys()).filter(key => key.startsWith(namespace));
  await Promise.all(keys.map(key => caches.delete(key)));
}

async function readBytes(response: Response, asset: Asset, signal: AbortSignal, progress: (bytes: number) => void) {
  signal.throwIfAborted();
  if (!response.ok || !response.body) throw new Error('Model response unavailable');
  const reader = response.body.getReader();
  const bytes = new Uint8Array(asset.bytes);
  const abort = () => { void reader.cancel().catch(() => {}); };
  signal.addEventListener('abort', abort, { once: true });
  let length = 0;
  try {
    for (;;) {
      const { value, done } = await reader.read();
      signal.throwIfAborted();
      if (done) break;
      if (length + value.byteLength > bytes.length) throw new AssetIntegrityError('Unexpected model size');
      bytes.set(value, length);
      length += value.byteLength;
      progress(length);
    }
    if (length !== bytes.length) throw new AssetIntegrityError('Incomplete model response');
    const hash = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
    signal.throwIfAborted();
    if (Array.from(hash, byte => byte.toString(16).padStart(2, '0')).join('') !== asset.sha256) throw new AssetIntegrityError('Model integrity check failed');
    return bytes;
  } finally {
    signal.removeEventListener('abort', abort);
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
}

type AssetProgress = (phase: 'cache' | 'download' | 'store', bytes: number, total: number) => void;
export async function loadModelAsset(version: string, asset: Asset, signal: AbortSignal, progress: AssetProgress) {
  signal.throwIfAborted();
  const release = approvedRelease();
  if (!release || release.version !== version) throw new Error('Unapproved EDTalk release');
  const approved = [release.model, release.landmarks].find(item => sameAsset(item, asset));
  if (!approved) throw new Error('Unapproved EDTalk asset');
  // Use a fresh snapshot, not a caller-owned object that can change during awaits.
  asset = approved;
  let cache: Cache | undefined;
  const key = `${namespace}${version}/${asset.sha256}`;
  try { cache = await globalThis.caches?.open(key); } catch { /* storage is optional */ }
  if (cache) {
    try {
      const cached = await cache.match(asset.url);
      if (cached) return { bytes: await readBytes(cached, asset, signal, length => progress('cache', length, asset.bytes)), cached: true };
    } catch (cause) {
      signal.throwIfAborted();
      await cache.delete(asset.url).catch(() => {});
      // A corrupt cache entry fails this attempt. An explicit retry can fetch it again.
      if (cause instanceof AssetIntegrityError) throw cause;
    }
  }
  signal.throwIfAborted();
  progress('download', 0, asset.bytes);
  const response = await fetch(asset.url, { signal, credentials: 'omit', redirect: 'error', cache: 'no-store', referrerPolicy: 'no-referrer' });
  const bytes = await readBytes(response, asset, signal, length => progress('download', length, asset.bytes));
  let cached = false;
  if (cache) {
    try {
      const storage = await navigator.storage?.estimate?.();
      signal.throwIfAborted();
      if (!storage || storage.quota === undefined || storage.usage === undefined || storage.quota - storage.usage >= asset.bytes) {
        progress('store', asset.bytes, asset.bytes);
        await cache.put(asset.url, new Response(bytes, { headers: { 'Content-Type': 'application/octet-stream' } }));
        cached = true;
      }
    } catch { /* quota/private mode may reject, but verified bytes can still be used */ }
  }
  signal.throwIfAborted();
  return { bytes, cached };
}
