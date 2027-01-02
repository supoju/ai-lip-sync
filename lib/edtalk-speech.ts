// EDTalk's FaceFusion adapter consumes a normalized 80-bin, 16-step mel window.
const rate = 16_000;
const size = 800;
const hop = 200;
const bands = 80;
const steps = 16;
const mel = (hz: number) => 2595 * Math.log10(1 + hz / 700);
const lo = mel(55), hi = mel(7600);
const edges = Array.from({ length: bands + 1 }, (_, i) => Math.floor((size + 1) * 700 * (10 ** ((lo + i * (hi - lo) / (bands + 1)) / 2595) - 1) / rate));
const hann = Float64Array.from({ length: size }, (_, n) => (1 - Math.cos(2 * Math.PI * n / size)) / size);
const coeff = Float64Array.from({ length: size / 2 + 1 }, (_, k) => 2 * Math.cos(2 * Math.PI * k / size));

export async function speechFeatures(buffer: AudioBuffer, start: number, duration: number, signal: AbortSignal) {
  signal.throwIfAborted();
  if (!Number.isFinite(start) || !Number.isFinite(duration) || duration <= 0) throw new Error('empty-speech');
  // Use the same source-sample origin and length as renderClip's audio encoder.
  // A negative origin represents silence, not permission to advance the voice.
  const origin = Math.round(start * buffer.sampleRate);
  const length = Math.round(duration * buffer.sampleRate);
  const first = Math.max(0, origin);
  const end = Math.min(buffer.length, origin + length);
  if (end <= first) throw new Error('empty-speech');
  // Web Audio applies band-limited resampling. Average channels before resampling.
  const context = new OfflineAudioContext(1, Math.max(1, Math.ceil(length * rate / buffer.sampleRate)), rate);
  const mono = context.createBuffer(1, end - first, buffer.sampleRate);
  const data = mono.getChannelData(0);
  for (let channel = 0; channel < buffer.numberOfChannels; channel++) {
    const input = buffer.getChannelData(channel);
    for (let i = first; i < end; i++) data[i - first] += input[i] / buffer.numberOfChannels;
  }
  const source = context.createBufferSource();
  source.buffer = mono;
  source.connect(context.destination);
  source.start((first - origin) / buffer.sampleRate);
  const pcm = (await context.startRendering()).getChannelData(0);
  signal.throwIfAborted();
  let peak = 0;
  for (const x of pcm) peak = Math.max(peak, Math.abs(x));
  if (peak > 0) for (let i = pcm.length - 1; i >= 0; i--) pcm[i] = (pcm[i] - 0.97 * (pcm[i - 1] ?? 0)) / peak;

  // This cache belongs only to this recording and its corrected clip window.
  const columns = new Map<number, Float32Array>();
  const silence = new Float32Array(bands).fill(-4);
  const input = new Float64Array(size);
  const magnitude = new Float64Array(size / 2 + 1);
  function column(index: number) {
    if (index < 0 || index * hop >= pcm.length) return silence;
    const previous = columns.get(index);
    if (previous) return previous;
    const offset = index * hop - size / 2;
    for (let i = 0; i < size; i++) input[i] = (pcm[offset + i] ?? 0) * hann[i];
    for (let k = edges[0]; k < edges[bands]; k++) {
      let a = 0, b = 0;
      const c = coeff[k];
      for (let i = 0; i < size; i++) { const next = input[i] + c * a - b; b = a; a = next; }
      magnitude[k] = Math.sqrt(Math.max(0, a * a + b * b - c * a * b));
    }
    const values = new Float32Array(bands);
    for (let m = 0; m < bands; m++) {
      const begin = edges[m], count = edges[m + 1] - begin;
      let value = 0;
      for (let k = 0; k < count; k++) value += magnitude[begin + k] * (2 * Math.min(k + 1, count - k) - (count % 2)) / count;
      values[m] = Math.max(-4, Math.min(4, Math.log10(Math.max(1e-5, value)) * 1.6 + 3.2));
    }
    columns.set(index, values);
    return values;
  }
  return (elapsed: number) => {
    signal.throwIfAborted();
    if (!Number.isFinite(elapsed)) throw new Error('invalid-frame-time');
    // elapsed is clip-relative: the corrected speech origin was applied once at
    // resampling. Keep a trailing window even at frame zero; pad missing history
    // instead of freezing the first 16 columns across the opening frames.
    const sample = Math.min(pcm.length - 1, Math.max(0, Math.floor(elapsed * rate + 1e-7)));
    const last = Math.floor(sample / hop);
    const begin = last - steps + 1;
    for (const key of columns.keys()) if (key < begin || key > last) columns.delete(key);
    const values = new Float32Array(bands * steps);
    for (let j = 0; j < steps; j++) {
      const col = column(begin + j);
      for (let m = 0; m < bands; m++) values[m * steps + j] = col[m];
    }
    return values;
  };
}
