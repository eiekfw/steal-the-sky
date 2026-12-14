import { createRng } from '../core/rng';

/**
 * Generates a tileable / full-stage offscreen Washi paper & woodblock baren grain canvas ONCE.
 * Composited onto the main canvas via `globalCompositeOperation = 'multiply'` with zero per-frame cost.
 * Strictly deterministic via seeded PRNG.
 */
export function createWashiTextureCanvas(
  width = 960,
  height = 540,
  seed = 1831
): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  const rng = createRng(seed);

  // Neutral warm paper base (very close to white so multiply preserves true ink & indigo saturation)
  ctx.fillStyle = '#FAF6EB';
  ctx.fillRect(0, 0, width, height);

  // 1. Subtle horizontal woodblock grain bands (kyōkō / cherry-wood block grain)
  for (let y = 0; y < height; y += 3) {
    const alpha = 0.012 + rng.next() * 0.022;
    ctx.fillStyle = rng.next() > 0.45
      ? `rgba(120, 102, 76, ${alpha.toFixed(3)})`
      : `rgba(255, 250, 240, ${(alpha * 0.7).toFixed(3)})`;
    ctx.fillRect(0, y, width, 1 + (rng.next() > 0.7 ? 1 : 0));
  }

  // 2. Soft mottled baren ink-pressure patches (large gentle blotches)
  for (let i = 0; i < 65; i++) {
    const cx = rng.next() * width;
    const cy = rng.next() * height;
    const rx = 55 + rng.next() * 140;
    const ry = 24 + rng.next() * 70;
    const alpha = 0.016 + rng.next() * 0.024;
    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate((rng.next() - 0.5) * 0.6);
    ctx.fillStyle = `rgba(110, 92, 68, ${alpha.toFixed(3)})`;
    ctx.beginPath();
    ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  // 3. Delicate organic kozo (mulberry) washi paper fibers
  ctx.lineCap = 'round';
  for (let i = 0; i < 480; i++) {
    const x0 = rng.next() * width;
    const y0 = rng.next() * height;
    const len = 10 + rng.next() * 34;
    const angle = rng.next() * Math.PI * 2;
    const bend = (rng.next() - 0.5) * 14;
    const x1 = x0 + Math.cos(angle) * len;
    const y1 = y0 + Math.sin(angle) * len;
    const cx = (x0 + x1) / 2 - Math.sin(angle) * bend;
    const cy = (y0 + y1) / 2 + Math.cos(angle) * bend;

    const isDarkFiber = rng.next() < 0.72;
    ctx.strokeStyle = isDarkFiber
      ? `rgba(92, 78, 58, ${(0.04 + rng.next() * 0.065).toFixed(3)})`
      : `rgba(20, 33, 61, ${(0.025 + rng.next() * 0.04).toFixed(3)})`;
    ctx.lineWidth = 0.6 + rng.next() * 1.1;

    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.quadraticCurveTo(cx, cy, x1, y1);
    ctx.stroke();
  }

  // 4. Fine mineral pigment speckles
  for (let i = 0; i < 1600; i++) {
    const px = rng.next() * width;
    const py = rng.next() * height;
    const size = 0.7 + rng.next() * 1.4;
    const alpha = 0.025 + rng.next() * 0.05;
    ctx.fillStyle = `rgba(45, 42, 38, ${alpha.toFixed(3)})`;
    ctx.fillRect(px, py, size, size);
  }

  return canvas;
}
