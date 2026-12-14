import { createRng } from '../core/rng';
import { UKIYO_PALETTE } from './whale';

export interface NinePieceMeta {
  readonly id: 0 | 1 | 2;
  readonly name: string;
  readonly path: Path2D;
  /** Calligraphic brush origin where the 400ms ink-bloom animation radiates from */
  readonly bloomX: number;
  readonly bloomY: number;
  readonly bloomMaxRadius: number;
}

let cachedPieces: readonly [NinePieceMeta, NinePieceMeta, NinePieceMeta] | null = null;

/**
 * Builds and caches the 3 original woodblock-calligraphy Path2D pieces of numeral "9":
 *  - Piece 0: Upper Loop (上圈)
 *  - Piece 1: Mid Stem / Descending Spine (中段)
 *  - Piece 2: Sweeping Tail Hook (尾勾)
 *
 * Authored in a centered [-65..65, -95..95] vector space (100% original brush glyph,
 * no external images, never traces any third-party logo).
 */
export function getNineGlyphPieces(): readonly [NinePieceMeta, NinePieceMeta, NinePieceMeta] {
  if (cachedPieces) return cachedPieces;

  // PIECE 0: 上圈 (Upper Loop — thick-to-thin brushed bowl with woodblock counter-cut)
  const upperLoop = new Path2D();
  upperLoop.moveTo(22, -62);
  // Broad vaulted brush arch across top & plump left cheek
  upperLoop.bezierCurveTo(6, -90, -48, -86, -56, -40);
  // Heavy sweeping lower bowl curve
  upperLoop.bezierCurveTo(-62, 6, -12, 22, 18, 2);
  // Crisp woodblock carved joint facing Piece 1
  upperLoop.lineTo(14, -18);
  // Inner counter-cut curve (creates dramatic brush stroke weight contrast!)
  upperLoop.bezierCurveTo(-4, -4, -30, -12, -28, -38);
  upperLoop.bezierCurveTo(-26, -62, 0, -68, 16, -46);
  upperLoop.closePath();

  // PIECE 1: 中段 (Mid Descending Spine — bold calligraphic stroke with angled uchikomi top)
  const midSpine = new Path2D();
  midSpine.moveTo(24, -74);
  // Crisp chisel-angled woodblock brush entry at top-right shoulder
  midSpine.lineTo(48, -56);
  // Muscular slightly curved descending outer spine
  midSpine.bezierCurveTo(56, -24, 52, 8, 40, 34);
  // Clean carved woodblock diagonal cut above the tail hook
  midSpine.lineTo(18, 26);
  // Inner ascending edge hugging the upper loop gap
  midSpine.bezierCurveTo(26, 2, 28, -28, 20, -56);
  midSpine.closePath();

  // PIECE 2: 尾勾 (Tail Hook — dynamic harai brush sweep flicking upward-left)
  const tailHook = new Path2D();
  tailHook.moveTo(38, 40);
  // Outer sweeping lower belly arc
  tailHook.bezierCurveTo(24, 86, -16, 98, -54, 72);
  // Sharp tapered brush flick tip (hane)
  tailHook.bezierCurveTo(-58, 68, -56, 60, -48, 60);
  // Inner sweeping return arc back up to mid-spine joint
  tailHook.bezierCurveTo(-16, 68, 8, 56, 16, 32);
  tailHook.closePath();

  cachedPieces = [
    {
      id: 0,
      name: 'UPPER LOOP',
      path: upperLoop,
      bloomX: -22,
      bloomY: -44,
      bloomMaxRadius: 82,
    },
    {
      id: 1,
      name: 'MID SPINE',
      path: midSpine,
      bloomX: 36,
      bloomY: -22,
      bloomMaxRadius: 72,
    },
    {
      id: 2,
      name: 'TAIL HOOK',
      path: tailHook,
      bloomX: 2,
      bloomY: 66,
      bloomMaxRadius: 74,
    },
  ];
  return cachedPieces;
}

export interface NineScoreDrawOptions {
  /** Center X in logical canvas space */
  x: number;
  /** Center Y in logical canvas space */
  y: number;
  /** Scale factor (1.0 ≈ 120x190 px) */
  scale: number;
  /** Current filled piece count from core score (0..3) */
  filledCount: number;
  /** Player pigment: P1 Vermilion (#D94F30) or P2 Gamboge (#E9A820) */
  fillColor: string;
  /** Current animation timestamp in ms */
  nowMs: number;
  /** Per-piece timestamp when each piece was newly lit (drives 400ms ink-bloom animation) */
  pieceLitAtMs?: readonly [number | null, number | null, number | null];
  /** Optional override to hide faint outlines (e.g., for pure solid emblem) */
  hideUnfilled?: boolean;
}

export const INK_BLOOM_DURATION_MS = 400;

/**
 * Draws the 3-piece woodblock calligraphy "9" scoreboard glyph using Path2D.
 * - Unfilled pieces: faint sumi-ink outline (#14213D at 0.25 opacity)
 * - Filled pieces: bold player color (#D94F30 / #E9A820) + sumi-ink outline
 * - Newly earned piece: 400 ms radial ink-bleed bloom & micro-splatter settle!
 */
export function drawCalligraphyNine(
  ctx: CanvasRenderingContext2D,
  opts: NineScoreDrawOptions
): void {
  const {
    x,
    y,
    scale,
    filledCount,
    fillColor,
    nowMs,
    pieceLitAtMs,
    hideUnfilled = false,
  } = opts;

  const pieces = getNineGlyphPieces();

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  for (let i = 0; i < 3; i++) {
    const piece = pieces[i];
    const isFilled = i < filledCount;

    if (!isFilled) {
      if (hideUnfilled) continue;
      // Unfilled piece: faint sumi-ink outline (#14213D at 0.25 alpha)
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.strokeStyle = UKIYO_PALETTE.ink;
      ctx.lineWidth = 4.5;
      ctx.lineJoin = 'round';
      ctx.stroke(piece.path);
      ctx.restore();
      continue;
    }

    // Check if this piece is currently in its 400ms ink-bloom animation
    const litAt = pieceLitAtMs ? pieceLitAtMs[i] : null;
    const elapsed = litAt !== null ? Math.max(0, nowMs - litAt) : INK_BLOOM_DURATION_MS;
    const bloomT = Math.min(1, elapsed / INK_BLOOM_DURATION_MS);

    if (bloomT < 1) {
      // Ease-out cubic ink soak expansion
      const eased = 1 - Math.pow(1 - bloomT, 3);

      // Keep faint guide outline underneath while ink spreads across the woodblock carving
      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.strokeStyle = UKIYO_PALETTE.ink;
      ctx.lineWidth = 4.5;
      ctx.stroke(piece.path);
      ctx.restore();

      // Radial ink-bleed expanding mask clipped strictly to the Path2D piece!
      ctx.save();
      ctx.clip(piece.path);

      // Subtle dark ink bleed halo right ahead of the colored mineral ink
      const haloR = Math.max(2, piece.bloomMaxRadius * (eased * 1.18 + 0.08));
      ctx.fillStyle = UKIYO_PALETTE.ink;
      ctx.globalAlpha = 0.35 * (1 - bloomT * 0.6);
      ctx.beginPath();
      ctx.arc(piece.bloomX, piece.bloomY, haloR, 0, Math.PI * 2);
      ctx.fill();

      // Main mineral pigment blooming outward
      const pigmentR = Math.max(2, piece.bloomMaxRadius * (eased * 1.12));
      ctx.globalAlpha = 1;
      ctx.fillStyle = fillColor;
      ctx.beginPath();
      ctx.arc(piece.bloomX, piece.bloomY, pigmentR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Woodblock outline settling in crisply as ink saturates
      ctx.save();
      ctx.globalAlpha = 0.35 + 0.65 * eased;
      ctx.strokeStyle = UKIYO_PALETTE.ink;
      ctx.lineWidth = 5.5;
      ctx.lineJoin = 'round';
      ctx.stroke(piece.path);
      ctx.restore();

      // Delicate radiating woodblock ink-bleed droplets around the newly stamped stroke
      drawInkBloomDroplets(ctx, piece, bloomT, fillColor);
    } else {
      // Fully settled woodblock calligraphy stroke
      ctx.fillStyle = fillColor;
      ctx.fill(piece.path);

      // Subtle inner woodblock highlight carve along the brush ridge
      ctx.save();
      ctx.clip(piece.path);
      ctx.strokeStyle = 'rgba(242, 232, 208, 0.24)';
      ctx.lineWidth = 3;
      ctx.translate(-2.5, -2.5);
      ctx.stroke(piece.path);
      ctx.restore();

      // Bold sumi-ink outer border
      ctx.strokeStyle = UKIYO_PALETTE.ink;
      ctx.lineWidth = 5.5;
      ctx.lineJoin = 'round';
      ctx.stroke(piece.path);
    }
  }

  ctx.restore();
}

function drawInkBloomDroplets(
  ctx: CanvasRenderingContext2D,
  piece: NinePieceMeta,
  t: number,
  color: string
): void {
  const rng = createRng(901 + piece.id * 77);
  const fade = Math.max(0, 1 - t);
  const spread = 12 + t * 38;

  ctx.save();
  ctx.globalAlpha = fade * 0.9;
  for (let i = 0; i < 8; i++) {
    const angle = rng.next() * Math.PI * 2;
    const dist = spread * (0.55 + rng.next() * 0.75);
    const r = Math.max(1.2, (2.5 + rng.next() * 4) * fade);
    ctx.fillStyle = i % 2 === 0 ? color : UKIYO_PALETTE.ink;
    ctx.beginPath();
    ctx.arc(
      piece.bloomX + Math.cos(angle) * dist,
      piece.bloomY + Math.sin(angle) * dist,
      r,
      0,
      Math.PI * 2
    );
    ctx.fill();
  }
  ctx.restore();
}

/**
 * Renders a 1920x1080 Style Confirmation Sheet showcasing the 3-piece calligraphy "9"
 * across all 4 states (0/3, 1/3, 2/3, 3/3) for both P1 Vermilion & P2 Gamboge,
 * plus live repeating 400ms ink-bloom animation preview!
 */
export function drawNineGlyphShowcase(
  ctx: CanvasRenderingContext2D,
  nowMs: number,
  washiTexture: HTMLCanvasElement | null
): void {
  ctx.fillStyle = UKIYO_PALETTE.washi;
  ctx.fillRect(0, 0, 1920, 1080);

  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 10;
  ctx.strokeRect(26, 26, 1868, 1028);
  ctx.lineWidth = 3;
  ctx.strokeRect(40, 40, 1840, 1000);

  // Header cartouche
  ctx.fillStyle = UKIYO_PALETTE.ink;
  ctx.fillRect(62, 58, 1796, 86);
  ctx.fillStyle = UKIYO_PALETTE.washi;
  ctx.font = '900 36px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    'STEAL THE SKY — 3-PIECE WOODBLOCK CALLIGRAPHY "9" SCOREBOARD CHECK',
    960,
    114
  );

  // Repeating bloom cycle every 1.6s so live preview shows the 400ms ink bleed clearly!
  const cycleStart = Math.floor(nowMs / 1600) * 1600;

  const rows: Array<{
    label: string;
    color: string;
    y: number;
  }> = [
    { label: 'PLAYER 1 — VERMILION (#D94F30)', color: UKIYO_PALETTE.p1Vermilion, y: 175 },
    { label: 'PLAYER 2 — GAMBOGE (#E9A820)', color: UKIYO_PALETTE.p2Gamboge, y: 605 },
  ];

  const stages = [
    { count: 0, title: '0 / 3 (OUTLINE)', desc: 'Unfilled #14213D @ 25%' },
    { count: 1, title: '1 / 3 (+UPPER LOOP)', desc: 'Piece 1: 上圈' },
    { count: 2, title: '2 / 3 (+MID SPINE)', desc: 'Piece 2: 中段' },
    { count: 3, title: '3 / 3 (+TAIL HOOK)', desc: 'Piece 3: 尾勾 · WIN!' },
  ];

  for (const row of rows) {
    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.font = '900 26px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(row.label, 84, row.y + 34);

    for (let s = 0; s < stages.length; s++) {
      const cardX = 84 + s * 444;
      const cardY = row.y + 52;
      const cardW = 418;
      const cardH = 342;

      ctx.fillStyle = '#F7F0DF';
      ctx.fillRect(cardX, cardY, cardW, cardH);
      ctx.strokeStyle = UKIYO_PALETTE.ink;
      ctx.lineWidth = 5;
      ctx.strokeRect(cardX, cardY, cardW, cardH);

      // Animate the newly added piece on cards 1, 2, 3
      const litTimes: [number | null, number | null, number | null] = [
        s === 1 ? cycleStart : 0,
        s === 2 ? cycleStart : 0,
        s === 3 ? cycleStart : 0,
      ];

      drawCalligraphyNine(ctx, {
        x: cardX + cardW / 2,
        y: cardY + 148,
        scale: 1.05,
        filledCount: stages[s].count,
        fillColor: row.color,
        nowMs,
        pieceLitAtMs: litTimes,
      });

      ctx.fillStyle = UKIYO_PALETTE.ink;
      ctx.font = '900 22px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(stages[s].title, cardX + cardW / 2, cardY + 286);

      ctx.fillStyle = '#4B5563';
      ctx.font = '18px Georgia, serif';
      ctx.fillText(stages[s].desc, cardX + cardW / 2, cardY + 318);
    }
  }

  if (washiTexture) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(washiTexture, 0, 0, 1920, 1080);
    ctx.restore();
  }
}
