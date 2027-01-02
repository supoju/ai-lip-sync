// Browser alignment and compositing, independently implemented for the EDTalk adapter.
import type { NormalizedLandmark } from '@mediapipe/tasks-vision';

export const faceSize = 256;
const canonical = [[.37691676,.46864664],[.62285697,.46912813],[.50123859,.61331904],[.39308822,.72541100],[.61150205,.72490465]];

export function faceFrames() {
  const crop = document.createElement('canvas');
  crop.width = crop.height = faceSize;
  const ctx = crop.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('canvas-unavailable');
  const n = faceSize * faceSize;
  const pixels = ctx.createImageData(faceSize, faceSize);

  return {
    align(frame: CanvasRenderingContext2D, points: NormalizedLandmark[]) {
      const { width, height } = frame.canvas;
      const xy = (a: number, b = a) => [(points[a].x + points[b].x) * width / 2, (points[a].y + points[b].y) * height / 2];
      const eyes = [xy(33,133),xy(263,362)].sort((a,b) => a[0]-b[0]);
      const corners = [xy(61),xy(291)].sort((a,b) => a[0]-b[0]);
      const actual = [...eyes, xy(1), ...corners];
      // An off-canvas or collapsed mouth must not count as a generated frame.
      const mouthX = (corners[0][0] + corners[1][0]) / 2;
      const mouthY = (corners[0][1] + corners[1][1]) / 2;
      if (!actual.every(point => point.every(Number.isFinite)) || mouthX < 0 || mouthX >= width || mouthY < 0 || mouthY >= height || Math.hypot(corners[1][0] - corners[0][0], corners[1][1] - corners[0][1]) < 1) throw new Error('face-alignment');
      const mean = (rows: number[][], i: number) => rows.reduce((s, p) => s + p[i], 0) / rows.length;
      const x = mean(actual,0), y = mean(actual,1);
      const u = faceSize * mean(canonical,0), v = faceSize * mean(canonical,1);
      let dot = 0, cross = 0, norm = 0;
      actual.forEach(([px,py], i) => {
        const dx = px-x, dy = py-y, du = canonical[i][0]*faceSize-u, dv = canonical[i][1]*faceSize-v;
        dot += dx*du+dy*dv;
        cross += dx*dv-dy*du;
        norm += dx*dx+dy*dy;
      });
      const a = dot/norm, b = cross/norm;
      if (!Number.isFinite(a+b) || a*a+b*b < 1e-8) throw new Error('face-alignment');
      const mapping = new DOMMatrix([a,b,-b,a,u-a*x+b*y,v-b*x-a*y]);
      const mouth = mapping.transformPoint({ x: mouthX, y: mouthY });
      if (Math.hypot((mouth.x / faceSize - .5) / .31, (mouth.y / faceSize - .75) / .22) >= 1) throw new Error('face-alignment');
      ctx.resetTransform();
      ctx.clearRect(0,0,faceSize,faceSize);
      ctx.setTransform(mapping);
      ctx.drawImage(frame.canvas,0,0);
      ctx.resetTransform();
      const rgba = ctx.getImageData(0,0,faceSize,faceSize).data;
      const rgb = new Float32Array(n*3);
      for (let i=0;i<n;i++) for (let c=0;c<3;c++) rgb[c*n+i] = rgba[i*4+c]/255;
      return { rgb, mapping };
    },
    blend(frame: CanvasRenderingContext2D, output: Float32Array, mapping: DOMMatrix) {
      for (let i=0;i<n;i++) {
        const x = (i%faceSize+.5)/faceSize, y = (Math.floor(i/faceSize)+.5)/faceSize;
        // Feather only around the lower face; the original frame supplies eyes and background.
        const radius = Math.hypot((x-.5)/.31,(y-.75)/.22);
        for (let c=0;c<3;c++) {
          const value = output[c*n+i];
          if (!Number.isFinite(value)) throw new Error('invalid-model-output');
          pixels.data[i*4+c] = value*255;
        }
        pixels.data[i*4+3] = 255*Math.min(1,Math.max(0,(1-radius)*4));
      }
      ctx.putImageData(pixels,0,0);
      frame.save();
      try { frame.setTransform(mapping.inverse()); frame.drawImage(crop,0,0); }
      finally { frame.restore(); }
    },
  };
}
