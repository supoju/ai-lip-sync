// Short log-energy bins keep pauses on the clock and tolerate gain and AAC noise.
const hz = 200;
export function envelope(buffer: AudioBuffer) {
  const bins = new Float32Array(Math.floor(buffer.length * hz / buffer.sampleRate));
  for (let ch = 0; ch < Math.min(2, buffer.numberOfChannels); ch++) {
    const pcm = buffer.getChannelData(ch);
    for (let i = 0; i < bins.length; i++) {
      let energy = 0;
      // Derive both edges from the absolute bin index, including at 44.1 kHz.
      const begin = Math.floor(i * buffer.sampleRate / hz);
      const end = Math.floor((i + 1) * buffer.sampleRate / hz);
      for (let j = begin; j < end; j++) energy += pcm[j] ** 2;
      bins[i] += energy / Math.max(1, end - begin);
    }
  }
  return bins.map(value => Math.log(1e-7 + value));
}

// Positive lag means a later recording. Only independent, distinctive matches vote.
function measureLag(reference: Float32Array, recording: Float32Array): number | null {
  const length = Math.min(reference.length, recording.length);
  const span = Math.min(2 * hz, Math.floor(length / 5));
  if (span < hz / 4) return null;
  const votes: number[] = [];
  // Interior windows can still vote when a shift clips either end of the take.
  for (const fraction of [0, .25, .5, .75, 1]) {
    const start = Math.floor((reference.length - span) * fraction);
    const x = reference.subarray(start, start + span);
    const mean = x.reduce((s, v) => s + v, 0) / span;
    const centered = x.map(v => v - mean);
    const variance = centered.reduce((s, v) => s + v * v, 0);
    if (variance < .12 * span || Math.max(...x) < -12) continue;
    const scores = new Map<number, number>();
    let peak = 0, lag = 0;
    for (let d = Math.max(-start, -4 * hz); d <= Math.min(recording.length - start - span, 4 * hz); d++) {
      let sum = 0, squares = 0, cross = 0, loudest = -Infinity;
      for (let j = 0; j < span; j++) {
        const v = recording[start + d + j];
        sum += v;
        squares += v * v;
        cross += centered[j] * v;
        loudest = Math.max(loudest, v);
      }
      const power = squares - sum * sum / span;
      if (loudest < -12 || power < .12 * span) continue;
      const score = cross / Math.sqrt(variance * power);
      scores.set(d, score);
      if (score > peak) { peak = score; lag = d; }
    }
    if (peak < .88) continue;
    if ([...scores].some(([d, score]) => Math.abs(d - lag) > 8 && score > peak - .06)) continue;
    votes.push(lag);
  }
  if (votes.length < 2 || Math.max(...votes) - Math.min(...votes) > 3) return null;
  return Math.round(votes.reduce((s, v) => s + v, 0) / votes.length);
}

export type AlignmentReport = {
  confidence: 'high' | 'low';
  direction: 'early' | 'late' | 'aligned' | 'unknown';
  // Signed errors in milliseconds: positive means the recording is late.
  beforeMs: number | null;
  afterMs: number | null;
  // Placement of recording time zero on the video's clock, in seconds.
  offset: number | null;
};

export function alignmentReport(reference: Float32Array | undefined, recording: Float32Array, referenceStart = 0): AlignmentReport {
  const uncertain: AlignmentReport = { confidence: 'low', direction: 'unknown', beforeMs: null, afterMs: null, offset: null };
  if (!reference || !Number.isFinite(referenceStart)) return uncertain;
  const lag = measureLag(reference, recording);
  if (lag === null) return uncertain;
  const error = lag / hz - referenceStart;
  const beforeMs = Math.round(error * 1000);
  // Ignore sub-frame priming differences rather than cutting the opening syllable.
  if (Math.abs(error) <= 5 / hz) {
    return { confidence: 'high', direction: 'aligned', beforeMs, afterMs: beforeMs, offset: 0 };
  }
  const offset = -error;
  const direction = error > 0 ? 'late' : 'early';
  // Remeasure the actual common signal on the proposed timeline, not error + offset.
  // The reference begins at referenceStart, while the recording begins at offset.
  const shift = Math.round((referenceStart - offset) * hz);
  const refFirst = Math.max(0, -shift);
  const recFirst = Math.max(0, shift);
  const common = Math.min(reference.length - refFirst, recording.length - recFirst);
  if (common <= 0) return { ...uncertain, direction, beforeMs };
  const residual = measureLag(reference.subarray(refFirst, refFirst + common), recording.subarray(recFirst, recFirst + common));
  if (residual === null || Math.abs(residual) > 5) return { ...uncertain, direction, beforeMs };
  const afterMs = Math.round(residual * 1000 / hz);
  return { confidence: 'high', direction, beforeMs, afterMs, offset };
}

// Preserve the numeric API used by existing callers.
export function matchOffset(reference: Float32Array, recording: Float32Array): number | null {
  return alignmentReport(reference, recording).offset;
}
