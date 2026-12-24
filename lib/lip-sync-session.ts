import type { MouthGuide, MouthRegion } from './lip-sync-geometry';
import type { Speech, Source, Timeline } from './lip-sync-media';

export type EditSession = {
  timeline: Timeline;
  region?: MouthRegion;
  guides: MouthGuide[];
};

/** Both trims start on their own media clocks; offset is on the video clock. */
export function createEditSession(video?: Source, speech?: Speech): EditSession {
  return {
    timeline: { start: 0, end: video?.duration ?? 0, speechStart: 0, speechEnd: speech?.buffer.duration ?? 0, offset: 0 },
    guides: [],
  };
}

/** A guide at the same frame replaces that guide instead of stacking values. */
export function setOpeningGuide(guides: readonly MouthGuide[], time: number, opening: number): MouthGuide[] {
  const frameTime = Math.round(time * 1000) / 1000;
  return [...guides.filter(guide => guide.time !== frameTime), { time: frameTime, opening }].sort((a,b) => a.time - b.time);
}

export function regionFromCorners(a: { x: number; y: number }, b: { x: number; y: number }): MouthRegion | undefined {
  const clamp = (n: number) => Math.max(0, Math.min(1, n));
  const x = clamp(Math.min(a.x, b.x));
  const y = clamp(Math.min(a.y, b.y));
  const width = clamp(Math.max(a.x, b.x)) - x;
  const height = clamp(Math.max(a.y, b.y)) - y;
  return width >= .01 && height >= .01 ? { x, y, width, height } : undefined;
}
