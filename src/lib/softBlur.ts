/** The blur works at this many small pixels per standard deviation: fine enough to hide the scaling, cheap at 4K. */
const SMALL_SIGMA = 4;

/**
 * Paints on `ctx` through a Gaussian blur of `sigma` pixels, as `ctx.filter = 'blur()'` would. WebKit (Safari, and every
 * browser on an iPhone) has no canvas filter, so the painting is made small, blurred by hand and drawn back up.
 * `paint` draws in the coordinates of the W x H picture and may run past its edges.
 */
export function paintBlurred(ctx: CanvasRenderingContext2D, W: number, H: number, sigma: number, paint: (g: CanvasRenderingContext2D) => void) {
  if (sigma <= 0) { ctx.save(); paint(ctx); ctx.restore(); return; }
  const k = Math.min(1, SMALL_SIGMA / sigma), s = sigma * k, reach = Math.ceil(s * 3);
  const w = Math.ceil(W * k) + 2 * reach, h = Math.ceil(H * k) + 2 * reach;
  const small = document.createElement('canvas');
  small.width = w; small.height = h;
  const g = small.getContext('2d', { willReadFrequently: true })!;
  g.imageSmoothingQuality = 'high';
  g.setTransform(k, 0, 0, k, reach, reach);
  paint(g);
  const img = g.getImageData(0, 0, w, h);
  img.data.set(gaussian(img.data, w, h, s));
  g.putImageData(img, 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.drawImage(small, -reach / k, -reach / k, w / k, h / k);
  ctx.restore();
  small.width = small.height = 0;
}

/** RGBA in and out, blurred with the colours weighted by their alpha. Nothing lies beyond the edges. */
export function gaussian(data: Uint8ClampedArray, w: number, h: number, sigma: number): Uint8ClampedArray {
  const r = Math.ceil(sigma * 3), kernel = Float32Array.from({ length: 2 * r + 1 }, (_, i) => Math.exp(-((i - r) ** 2) / (2 * sigma * sigma)));
  const total = kernel.reduce((a, b) => a + b, 0);
  let from = new Float32Array(data.length), to = new Float32Array(data.length);
  for (let i = 0; i < data.length; i += 4) {
    const a = data[i + 3];
    from[i] = data[i] * a; from[i + 1] = data[i + 1] * a; from[i + 2] = data[i + 2] * a; from[i + 3] = a;
  }
  for (const [step, along, lines, next] of [[4, w, h, w * 4], [w * 4, h, w, 4]]) {
    for (let line = 0; line < lines; line++) for (let p = 0; p < along; p++) {
      let R = 0, G = 0, B = 0, A = 0;
      for (let q = Math.max(0, p - r), end = Math.min(along - 1, p + r); q <= end; q++) {
        const j = line * next + q * step, m = kernel[q - p + r] / total;
        R += from[j] * m; G += from[j + 1] * m; B += from[j + 2] * m; A += from[j + 3] * m;
      }
      const o = line * next + p * step;
      to[o] = R; to[o + 1] = G; to[o + 2] = B; to[o + 3] = A;
    }
    [from, to] = [to, from];
  }
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0; i < out.length; i += 4) {
    const a = from[i + 3];
    if (a > 0) { out[i] = from[i] / a; out[i + 1] = from[i + 1] / a; out[i + 2] = from[i + 2] / a; out[i + 3] = a; }
  }
  return out;
}

/** In development: an even field stays even, a lone point spreads to the bell curve, and clear pixels lend no colour. */
if (import.meta.env.DEV) {
  const n = 41, mid = (20 * n + 20) * 4, even = gaussian(new Uint8ClampedArray(n * n * 4).fill(200), n, n, 2);
  const point = new Uint8ClampedArray(n * n * 4); point.set([255, 0, 0, 255], mid);
  const spread = gaussian(point, n, n, 1), peak = 255 / (2 * Math.PI);
  if (even[mid] !== 200 || even[mid + 3] !== 200 || Math.abs(spread[mid + 3] - peak) > 1.5 || spread[mid + 4] !== 255 || spread[mid + 5] !== 0)
    console.error('softBlur: the blur is off', even[mid], even[mid + 3], spread[mid + 3], spread[mid + 4]);
}
