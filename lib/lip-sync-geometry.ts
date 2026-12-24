export type MouthRegion = { x: number; y: number; width: number; height: number };
export type MouthGuide = { time: number; opening: number };

export function openingAt(guides: readonly MouthGuide[], time: number): number {
  if (!guides.length) return 0;
  let low = 0;
  let high = guides.length - 1;
  if (time <= guides[low].time) return guides[low].opening;
  if (time >= guides[high].time) return guides[high].opening;
  while (high - low > 1) {
    const mid = (high + low) >>> 1;
    if (guides[mid].time <= time) low = mid;
    else high = mid;
  }
  const left = guides[low];
  const right = guides[high];
  const weight = (time - left.time) / (right.time - left.time);
  return left.opening + (right.opening - left.opening) * weight;
}

// Coordinates are normalized to the displayed frame. No pixels outside the
// region are accessed or written, and the outer mesh edges are pinned.
export function warpMouth(ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D, region: MouthRegion, opening: number) {
  const frameWidth = ctx.canvas.width;
  const frameHeight = ctx.canvas.height;
  const left = Math.max(0, Math.round(region.x * frameWidth));
  const top = Math.max(0, Math.round(region.y * frameHeight));
  const width = Math.min(frameWidth - left, Math.round(region.width * frameWidth));
  const height = Math.min(frameHeight - top, Math.round(region.height * frameHeight));
  if (width < 4 || height < 4 || !Number.isFinite(opening) || Math.abs(opening) < 0.0001) return;
  const original = ctx.getImageData(left, top, width, height);
  const output = ctx.createImageData(width, height);
  const src = original.data;
  const dst = output.data;
  dst.set(src);
  const columns = 8;
  const rows = [0, .34, .5, .66, 1];
  const displacement = Math.max(-1, Math.min(1, opening)) * .125;
  const heights = rows.map((base, index) => Array.from({ length: columns + 1 }, (_, col) =>
    base + (index === 1 ? -1 : index === 3 ? 1 : 0) * displacement * Math.sin(col * Math.PI / columns),
  ));
  for (let x = 1; x < width - 1; x++) {
    const u = x / (width - 1);
    const cell = u * columns;
    const col = Math.floor(cell);
    const fraction = cell - col;
    const yAt = heights.map(row => row[col] + fraction * (row[col + 1] - row[col]));
    for (let y = 1; y < height - 1; y++) {
      const v = y / (height - 1);
      let row = 0;
      while (row < 3 && v >= yAt[row + 1]) row++;
      // Split each quadrilateral into two triangles along its descending
      // diagonal and invert their affine maps at this column.
      const diagonal = heights[row][col] * (1 - fraction) + heights[row + 1][col + 1] * fraction;
      const sourceDiagonal = rows[row] + fraction * (rows[row + 1] - rows[row]);
      const sy = v < diagonal
        ? rows[row] + (sourceDiagonal - rows[row]) * (v - yAt[row]) / (diagonal - yAt[row])
        : sourceDiagonal + (rows[row + 1] - sourceDiagonal) * (v - diagonal) / (yAt[row + 1] - diagonal);
      const sourceY = Math.max(0, Math.min(height - 1, sy * (height - 1)));
      const y0 = Math.floor(sourceY);
      const t = sourceY - y0;
      const a = (y0 * width + x) * 4;
      const b = (Math.min(y0 + 1, height - 1) * width + x) * 4;
      const index = (y * width + x) * 4;
      const edge = Math.min(1, 8 * Math.min(u, 1 - u, v, 1 - v));
      const blend = edge * edge * (3 - 2 * edge);
      for (let c = 0; c < 3; c++) dst[index + c] = src[index + c] * (1 - blend) + (src[a + c] * (1 - t) + src[b + c] * t) * blend;
    }
  }
  ctx.putImageData(output, left, top);
}
