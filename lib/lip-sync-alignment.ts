// Short log-energy bins keep pauses on the clock and tolerate gain and AAC noise.
const hz = 200;
export function envelope(buffer: AudioBuffer) {
  const stride = buffer.sampleRate / hz;
  const bins = new Float32Array(Math.floor(buffer.length / stride));
  for (let ch = 0; ch < Math.min(2, buffer.numberOfChannels); ch++) {
    const pcm = buffer.getChannelData(ch);
    for (let i = 0; i < bins.length; i++) {
      let energy = 0;
      const end = Math.floor((i + 1) * stride);
      for (let j = Math.floor(i * stride); j < end; j++) energy += pcm[j] ** 2;
      bins[i] += energy / stride;
    }
  }
  return bins.map(value => Math.log(1e-7 + value));
}

// Positive lag means a later recording. Only independent, distinctive matches vote.
export function matchOffset(reference: Float32Array, recording: Float32Array): number | null {
  const span = Math.min(2 * hz, Math.floor(reference.length / 3));
  if (span < hz / 2) return null;
  const votes: number[] = [];
  for (const fraction of [0, .5, 1]) {
    const start = Math.floor((reference.length - span) * fraction);
    const x = reference.subarray(start, start + span);
    const mean = x.reduce((s, v) => s + v, 0) / span;
    const centered = x.map(v => v - mean);
    const variance = centered.reduce((s, v) => s + v * v, 0);
    if (variance < .12 * span || Math.max(...x) < -12) continue;
    const scores = new Map<number, number>();
    let peak = 0, lag = 0;
    for (let d = Math.max(-start, -4 * hz); d <= Math.min(recording.length - start - span, 4 * hz); d++) {
      let sum = 0, squares = 0, cross = 0;
      for (let j = 0; j < span; j++) {
        const v = recording[start + d + j];
        sum += v;
        squares += v * v;
        cross += centered[j] * v;
      }
      const power = squares - sum * sum / span;
      if (power < .12 * span) continue;
      const score = cross / Math.sqrt(variance * power);
      scores.set(d, score);
      if (score > peak) { peak = score; lag = d; }
    }
    if (peak < .88) continue;
    if ([...scores].some(([d, score]) => Math.abs(d - lag) > 8 && score > peak - .06)) continue;
    votes.push(lag);
  }
  if (votes.length < 2 || Math.max(...votes) - Math.min(...votes) > 3) return null;
  const lag = Math.round(votes.reduce((s, v) => s + v, 0) / votes.length);
  // Ignore sub-frame priming differences rather than cutting the opening syllable.
  return Math.abs(lag) <= 5 ? 0 : -lag / hz;
}
