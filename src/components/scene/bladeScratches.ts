import { CanvasTexture } from 'three';
import { LOW_TIER } from '../../lib/tier';

// Hairline scuffs left by the scabbard and the stone.
let fine: CanvasTexture | undefined, broad: CanvasTexture | undefined, long: CanvasTexture | undefined;
export function bladeScratches(viking = false, longsword = false) {
  const cached = longsword ? long : viking ? fine : broad;
  if (cached) return cached;
  const canvas = document.createElement('canvas');
  canvas.width = LOW_TIER ? 1024 : 2048;
  canvas.height = canvas.width / (longsword ? 4 : 8);
  const ctx = canvas.getContext('2d')!;
  ctx.scale(canvas.width / 800, canvas.height / 100);
  ctx.fillRect(0, 0, 800, 100);
  ctx.lineCap = 'round';
  ctx.strokeStyle = '#fff';
  if (longsword) {
    // One half of the chart per face. Each nick tapers out at both ends.
    ctx.fillStyle = '#fff';
    ctx.fill(new Path2D('M26 16Q39 17 51 24Q39 16.5 26 16 M87 35Q95 29 99 23Q95.5 29 87 35 M244 19Q257 20 267 26Q256 20.7 244 19 M537 33Q542 26 540 22Q542.6 26 537 33 M35 83Q42 80 46 72Q41.4 80 35 83 M134 64Q148 66 158 70Q148 66.6 134 64 M203 77Q225 70 237 70Q223 71 203 77 M672 81Q683 75 687 68Q682 75 672 81'));
  } else if (viking) {
    // Two shallow curves meeting at both ends leave a tapered sliver.
    ctx.fillStyle = '#fff';
    ctx.fill(new Path2D('M26 29Q52 29 69 32Q53 28.6 26 29 M76 70Q92 66 105 65Q91 65.6 76 70 M169 54Q165 43 159 32Q165.4 43 169 54 M305 39Q325 40 352 39Q325 39.5 305 39 M608 69Q628 68 647 65Q628 68.5 608 69 M39 21Q46 30 55 42Q46.6 30 39 21 M85 57Q83 68 79 82Q83.8 68 85 57 M89 64Q88 70 86 74Q88.5 70 89 64 M372 30Q379 42 391 51Q379.9 42 372 30 M531 61Q526 68 518 79Q526.7 68 531 61'));
  } else for (const [path, width] of [
    ['M23 27Q44 28 81 31', .31], ['M16 24L49 26', .19],
    ['M68 73Q76 72 89 65', .32], ['M71 73L77 71', .22],
    ['M127 35Q138 40 158 57', .21], ['M136 39L148 49', .35],
    ['M191 76Q193 73 195 61', .22], ['M255 35L296 33', .28],
    ['M311 73L338 77', .27], ['M435 63L441 69', .39],
    ['M602 53Q630 55 655 54', .23], ['M732 61L754 57', .31],
  ] as const) {
    ctx.lineWidth = width;
    ctx.stroke(new Path2D(path));
  }
  const mask = new CanvasTexture(canvas);
  mask.flipY = false;
  mask.anisotropy = 8;
  if (longsword) long = mask; else if (viking) fine = mask; else broad = mask;
  return mask;
}
