/** Camera picture checks run before a card is read, so staff are told to fix light or focus instead of getting a bad read. */
export type FrameQuality = { brightness: number; glare: number; sharpness: number };
export type FrameIssue = "dark" | "glare" | "blurry";

/** `rgba` is canvas ImageData for a small (about 320px wide) frame. */
export function frameQuality(rgba: Uint8ClampedArray | number[], width: number, height: number): FrameQuality {
  const n = width * height;
  if (n <= 0) return { brightness: 0, glare: 0, sharpness: 0 };
  const luma = new Float32Array(n);
  let sum = 0, bright = 0;
  for (let i = 0; i < n; i++) {
    const v = 0.299 * (rgba[i * 4] ?? 0) + 0.587 * (rgba[i * 4 + 1] ?? 0) + 0.114 * (rgba[i * 4 + 2] ?? 0);
    luma[i] = v; sum += v; if (v > 245) bright++;
  }
  // Variance of the Laplacian: flat or smeared pictures score near zero, crisp print scores high.
  let s = 0, s2 = 0, c = 0;
  for (let y = 1; y < height - 1; y++) for (let x = 1; x < width - 1; x++) {
    const i = y * width + x;
    const l = 4 * (luma[i] ?? 0) - (luma[i - 1] ?? 0) - (luma[i + 1] ?? 0) - (luma[i - width] ?? 0) - (luma[i + width] ?? 0);
    s += l; s2 += l * l; c++;
  }
  const mean = c ? s / c : 0;
  return { brightness: sum / n, glare: bright / n, sharpness: c ? s2 / c - mean * mean : 0 };
}

export function frameIssue(q: FrameQuality): FrameIssue | null {
  if (q.brightness < 55) return "dark";
  if (q.glare > 0.15) return "glare";
  if (q.sharpness < 45) return "blurry";
  return null;
}
