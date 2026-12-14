import type { PlayerId } from '../core/match';
import { createRng } from '../core/rng';
import { drawCalligraphyNine } from './nineGlyph';
import { UKIYO_PALETTE } from './whale';

export interface EmblemDrawOptions {
  readonly x: number;
  readonly y: number;
  readonly scale: number;
  readonly winner: PlayerId;
  readonly winnerPieces: number;
  readonly nowMs: number;
  readonly label?: string;
}

export const EMBLEM_FORGE_DURATION_MS = 2500;
export const EMBLEM_HITSTOP_MS = 120;
export const EMBLEM_STAMP_IMPACT_MS = 1280;

/**
 * Draws the geometrically exact wide horizontal "Cloud of Three 9s" in layered
 * Sky Ukiyo-e woodblock enamel style (100% pure procedural Canvas 2D — zero image assets):
 *  - Left "9" (-86, +40), Right "9" (+86, +40, counter-clockwise open to left), Top "9" (0, -40, 90° stem)
 *  - Stepped woodblock depth shading (cerulean shadow edge -> luminous sky-blue body -> crisp enamel crest gleams)
 */
export function drawTripleNineCloudKnot(
  ctx: CanvasRenderingContext2D,
  opts: {
    x: number;
    y: number;
    scale: number;
    baseColor: string;
    shadowColor: string;
    gleamColor: string;
    inkWidth?: number;
  }
): void {
  const {
    x,
    y,
    scale,
    baseColor,
    shadowColor,
    gleamColor,
    inkWidth = 5.4,
  } = opts;

  const d = 86;
  const ySide = 40;
  const yTop = -40;
  const rMid = 36;
  const bandW = 30;
  const alpha = Math.asin(rMid / d);

  const leftStartAngle = alpha - 0.12;
  const leftEndAngle = 2 * Math.PI - Math.PI / 2 + alpha;
  const rightStartAngle = Math.PI / 2 + alpha;
  const rightEndAngle = -Math.PI + alpha - 0.12;

  const unifiedBasePath = new Path2D();
  unifiedBasePath.arc(-d, ySide, rMid, leftStartAngle, leftEndAngle, false);
  unifiedBasePath.arc(d, ySide, rMid, rightStartAngle, rightEndAngle, true);

  const topGapAngle = Math.PI / 2 + alpha + 0.16;
  const topExitAngle = 2 * Math.PI + alpha;
  const exitX = rMid * Math.cos(alpha);
  const exitY = yTop + rMid * Math.sin(alpha);
  const tIntersect = (ySide - yTop) * Math.cos(alpha);
  const stemEndX = exitX - Math.sin(alpha) * tIntersect;
  const stemEndY = exitY + Math.cos(alpha) * tIntersect;

  const topPath = new Path2D();
  topPath.arc(0, yTop, rMid, topGapAngle, topExitAngle, false);
  topPath.lineTo(stemEndX, stemEndY);

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale * 0.85, scale * 0.85);
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';

  // PASS 1: Bold sumi-ink woodblock outer contour
  const crispInk = Math.min(inkWidth, 5.4);
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = bandW + crispInk * 2;
  ctx.stroke(topPath);
  ctx.stroke(unifiedBasePath);

  // PASS 2: Deep cerulean woodblock under-bevel (gives carved 3D relief along lower rim!)
  ctx.strokeStyle = shadowColor;
  ctx.lineWidth = bandW;
  ctx.stroke(topPath);
  ctx.stroke(unifiedBasePath);

  // PASS 3: Luminous sky-blue primary mineral body slightly offset up-left for crisp bevel edge
  ctx.save();
  ctx.translate(-1.5, -2.5);
  ctx.strokeStyle = baseColor;
  ctx.lineWidth = bandW - 5;
  ctx.stroke(topPath);
  ctx.stroke(unifiedBasePath);
  ctx.restore();

  // PASS 4: Three crisp hand-carved woodblock enamel gleams along the upper crest of each dome
  ctx.save();
  ctx.strokeStyle = gleamColor;
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';

  // Top dome gleam
  ctx.beginPath();
  ctx.arc(0, yTop, rMid + 6, Math.PI * 1.12, Math.PI * 1.72);
  ctx.stroke();

  // Left dome gleam
  ctx.beginPath();
  ctx.arc(-d, ySide, rMid + 6, Math.PI * 0.96, Math.PI * 1.48);
  ctx.stroke();

  // Right dome gleam
  ctx.beginPath();
  ctx.arc(d, ySide, rMid + 6, Math.PI * 1.56, Math.PI * 2.04);
  ctx.stroke();

  // Crisp subtle diagonal ridge gleam along the central cloud beam
  ctx.lineWidth = 3.2;
  ctx.beginPath();
  ctx.moveTo(-46, 10);
  ctx.lineTo(36, 48);
  ctx.stroke();
  ctx.restore();

  ctx.restore();
}

function buildEsportsShieldPath(w: number, h: number): Path2D {
  const p = new Path2D();
  p.moveTo(0, -h * 0.52);
  p.lineTo(w * 0.45, -h * 0.43);
  p.lineTo(w * 0.5, -h * 0.26);
  p.bezierCurveTo(w * 0.5, h * 0.1, w * 0.34, h * 0.35, 0, h * 0.54);
  p.bezierCurveTo(-w * 0.34, h * 0.35, -w * 0.5, h * 0.1, -w * 0.5, -h * 0.26);
  p.lineTo(-w * 0.45, -h * 0.43);
  p.closePath();
  return p;
}

/**
 * Draws subtle traditional Japanese Seigaiha (concentric wave-scale) woodblock engraving
 * across the lower half of the esports shield.
 */
function drawSeigaihaShieldPattern(ctx: CanvasRenderingContext2D): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(143, 208, 238, 0.22)';
  ctx.lineWidth = 2.2;

  const rOuter = 26;
  const rows = 5;
  for (let row = 0; row < rows; row++) {
    const cy = 28 + row * 22;
    const xOffset = row % 2 === 0 ? 0 : rOuter;
    for (let col = -4; col <= 4; col++) {
      const cx = col * (rOuter * 2) + xOffset;
      // Fill back disc slightly darker indigo so overlapping scales layer cleanly
      ctx.fillStyle = row % 2 === 0 ? '#19325C' : '#1E3966';
      ctx.beginPath();
      ctx.arc(cx, cy, rOuter, Math.PI, 0, false);
      ctx.fill();

      for (const frac of [1, 0.68, 0.36]) {
        ctx.beginPath();
        ctx.arc(cx, cy, rOuter * frac, Math.PI, 0, false);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function drawRibbonBanner(
  ctx: CanvasRenderingContext2D,
  y: number,
  w: number,
  h: number,
  text: string,
  accent: string
): void {
  ctx.save();
  ctx.fillStyle = '#0D182E';
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 5;

  for (const side of [-1, 1] as const) {
    ctx.beginPath();
    ctx.moveTo(side * (w * 0.5 + 34), y - h * 0.28);
    ctx.lineTo(side * (w * 0.44), y - h * 0.28);
    ctx.lineTo(side * (w * 0.44), y + h * 0.54);
    ctx.lineTo(side * (w * 0.5 + 34), y + h * 0.54);
    ctx.lineTo(side * (w * 0.5 + 14), y + h * 0.13);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Accent trim notch on swallowtail fold
    ctx.strokeStyle = accent;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(side * (w * 0.48), y + h * 0.13);
    ctx.lineTo(side * (w * 0.5 + 10), y + h * 0.13);
    ctx.stroke();
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 5;
  }

  // Main front championship ribbon
  ctx.fillStyle = UKIYO_PALETTE.ink;
  ctx.fillRect(-w * 0.5, y - h * 0.5, w, h);
  ctx.strokeStyle = accent;
  ctx.lineWidth = 4;
  ctx.strokeRect(-w * 0.5 + 6, y - h * 0.5 + 6, w - 12, h - 12);

  // Flanking heraldic diamond stars
  for (const sx of [-w * 0.5 + 24, w * 0.5 - 24]) {
    ctx.save();
    ctx.translate(sx, y);
    ctx.rotate(Math.PI / 4);
    ctx.fillStyle = accent;
    ctx.fillRect(-4.5, -4.5, 9, 9);
    ctx.restore();
  }

  ctx.fillStyle = UKIYO_PALETTE.washi;
  ctx.font = text.length > 15 ? '900 16px Georgia, serif' : '900 19px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(text, 0, y + 6, w - 72);
  ctx.restore();
}

/**
 * LOCKED FINAL EMBLEM (Variant B Deluxe — Crossed Harpoons & Seigaiha Cloud-9 Shield):
 *  - Crossed barbed Ukiyo-e harpoons with fluttering winner-colored silk tassels
 *  - Layered esports pointed shield with double bevel, Seigaiha wave engraving,
 *    radiating Edo sun-crest lines, corner rivets & filigree crest crown
 *  - Exact 90° orthogonal wide horizontal Cloud-9 with stepped cerulean/sky woodblock relief & enamel gleams
 *  - Folded championship swallowtail ribbon banner
 */
export function drawUkiyoEmblem(
  ctx: CanvasRenderingContext2D,
  opts: EmblemDrawOptions
): void {
  const { x, y, scale, winner, label } = opts;
  const primary =
    winner === 0 ? UKIYO_PALETTE.p1Vermilion : UKIYO_PALETTE.p2Gamboge;
  const primaryLight =
    winner === 0 ? '#F28B6E' : '#F8D474';

  const shieldOuter = buildEsportsShieldPath(312, 338);
  const shieldMid = buildEsportsShieldPath(286, 310);
  const shieldInner = buildEsportsShieldPath(264, 286);

  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // 1. Crossed Ukiyo-e Barbed Harpoons with silk battle tassels
  for (const angle of [-0.74, 0.74]) {
    ctx.save();
    ctx.rotate(angle);

    // Lacquered shaft with ink binding bands
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 17;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 206);
    ctx.lineTo(0, -206);
    ctx.stroke();
    ctx.strokeStyle = '#C99B58';
    ctx.lineWidth = 7.5;
    ctx.stroke();

    // Fluttering winner-colored silk tassel tied below spearhead
    ctx.fillStyle = primary;
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.moveTo(0, -182);
    ctx.quadraticCurveTo(angle > 0 ? 22 : -22, -166, angle > 0 ? 28 : -28, -142);
    ctx.lineTo(angle > 0 ? 12 : -12, -148);
    ctx.quadraticCurveTo(angle > 0 ? 8 : -8, -164, 0, -172);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Barbed forged spearhead
    ctx.beginPath();
    ctx.moveTo(0, -256);
    ctx.lineTo(25, -196);
    ctx.lineTo(9, -206);
    ctx.lineTo(9, -182);
    ctx.lineTo(-9, -182);
    ctx.lineTo(-9, -206);
    ctx.lineTo(-25, -196);
    ctx.closePath();
    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.fill();
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 5.5;
    ctx.stroke();

    // Center ridge fuller line on iron spearhead
    ctx.strokeStyle = UKIYO_PALETTE.skyTop;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, -242);
    ctx.lineTo(0, -190);
    ctx.stroke();

    ctx.restore();
  }

  // 2. Decorative Top Crest Finial (mini 3-peak sky-cloud crown atop the shield!)
  ctx.save();
  ctx.translate(0, -172);
  ctx.beginPath();
  ctx.moveTo(-58, 16);
  ctx.bezierCurveTo(-62, -6, -38, -20, -24, -6);
  ctx.bezierCurveTo(-14, -32, 14, -32, 24, -6);
  ctx.bezierCurveTo(38, -20, 62, -6, 58, 16);
  ctx.closePath();
  ctx.fillStyle = UKIYO_PALETTE.washi;
  ctx.fill();
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 6.5;
  ctx.lineJoin = 'round';
  ctx.stroke();
  // Accent jewel in crest center
  ctx.fillStyle = primary;
  ctx.beginPath();
  ctx.arc(0, -4, 7, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();

  // 3. Outer Winner-Pigment Bevel Shield + Washi Pinstripe + Deep Indigo Core
  ctx.fillStyle = primary;
  ctx.fill(shieldOuter);
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 10;
  ctx.lineJoin = 'round';
  ctx.stroke(shieldOuter);

  // Crisp inner highlight bevel line along upper shield shoulders
  ctx.strokeStyle = primaryLight;
  ctx.lineWidth = 3;
  ctx.stroke(shieldMid);

  ctx.fillStyle = UKIYO_PALETTE.whaleIndigo;
  ctx.fill(shieldInner);

  // 4. Clipped Rich Woodblock Interior Texture (Sunburst Rays + Seigaiha Waves + Vertical Facet!)
  ctx.save();
  ctx.clip(shieldInner);

  // Upper half: subtle radiating Edo sun-crest beams behind the Cloud-9
  ctx.save();
  ctx.translate(0, -26);
  ctx.fillStyle = 'rgba(143, 208, 238, 0.1)';
  for (let i = 0; i < 14; i++) {
    const a0 = (i * Math.PI * 2) / 14;
    const a1 = a0 + Math.PI / 14;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.arc(0, 0, 260, a0, a1);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();

  // Lower half: traditional Japanese Seigaiha wave-scale woodblock engraving
  drawSeigaihaShieldPattern(ctx);

  // Subtle heraldic right-half glossy facet sheen + diagonal storm line accents
  ctx.fillStyle = 'rgba(242, 232, 208, 0.06)';
  ctx.fillRect(0, -200, 180, 400);

  // Thin crisp gold/sky inner double border inside shield
  ctx.strokeStyle = 'rgba(242, 232, 208, 0.35)';
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(0, -18, 106, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();

  // Inner shield frame stroke + 4 decorative metal rivets on shield corners
  ctx.strokeStyle = UKIYO_PALETTE.washi;
  ctx.lineWidth = 4;
  ctx.stroke(shieldInner);

  for (const [rx, ry] of [
    [-106, -112],
    [106, -112],
    [-116, -64],
    [116, -64],
  ] as const) {
    ctx.beginPath();
    ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.fill();
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 2;
    ctx.stroke();
  }

  // 5. Subtle Crisp Winner-Colored Lightning Spark Flashes flanking the Cloud-9
  ctx.save();
  ctx.strokeStyle = primary;
  ctx.lineWidth = 3.8;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'miter';
  // Left spark
  ctx.beginPath();
  ctx.moveTo(-98, -76);
  ctx.lineTo(-82, -60);
  ctx.lineTo(-90, -50);
  ctx.lineTo(-74, -36);
  ctx.stroke();
  // Right spark
  ctx.beginPath();
  ctx.moveTo(98, -76);
  ctx.lineTo(82, -60);
  ctx.lineTo(90, -50);
  ctx.lineTo(74, -36);
  ctx.stroke();
  ctx.restore();

  // 6. Hero Layered Woodblock Triple-9 Cloud Centerpiece (generous breathing room inside shield!)
  drawTripleNineCloudKnot(ctx, {
    x: 0,
    y: -18,
    scale: 0.76,
    baseColor: UKIYO_PALETTE.skyBottom,
    shadowColor: UKIYO_PALETTE.skyTop,
    gleamColor: UKIYO_PALETTE.washi,
    inkWidth: 5.4,
  });

  // 7. Folded Championship Ribbon Banner
  drawRibbonBanner(ctx, 138, 274, 46, label ?? 'SKY CHAMPION', primary);

  ctx.restore();
}

/**
 * Draws fluttering woodblock origami confetti petals (deterministic seeded, zero external assets).
 */
export function drawOrigamiConfetti(
  ctx: CanvasRenderingContext2D,
  elapsedMs: number,
  seed = 7771,
  count = 115
): void {
  const tSec = Math.max(0, elapsedMs) * 0.001;
  const rng = createRng(seed);
  const colors = [
    UKIYO_PALETTE.p1Vermilion,
    UKIYO_PALETTE.p2Gamboge,
    UKIYO_PALETTE.skyBottom,
    UKIYO_PALETTE.washi,
    UKIYO_PALETTE.skyTop,
  ];

  for (let i = 0; i < count; i++) {
    const startX = rng.next() * 1920;
    const startY = -60 - rng.next() * 480;
    const fallSpeed = 240 + rng.next() * 260;
    const swayAmp = 24 + rng.next() * 48;
    const swayFreq = 2.0 + rng.next() * 2.5;
    const phase = rng.next() * Math.PI * 2;
    const spin = (rng.next() - 0.5) * 8;
    const w = 13 + rng.next() * 14;
    const h = 7 + rng.next() * 9;
    const color = colors[i % colors.length];

    const px = startX + Math.sin(tSec * swayFreq + phase) * swayAmp;
    const py = ((startY + tSec * fallSpeed) % 1240) - 80;

    ctx.save();
    ctx.translate(px, py);
    ctx.rotate(tSec * spin + phase);
    ctx.scale(1, Math.cos(tSec * 4.5 + phase));
    ctx.fillStyle = color;
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 2;
    ctx.fillRect(-w / 2, -h / 2, w, h);
    ctx.strokeRect(-w / 2, -h / 2, w, h);
    ctx.restore();
  }
}

/**
 * Renders the 2.5-second Emblem Synthesis Spectacle:
 *  - 0..120ms: Hitstop freeze on winner's 3rd completed piece
 *  - 120..1280ms: Winner's calligraphy "9" scales & flies to center while the layered Triple-9 Cloud converges
 *  - 1280..1550ms: Complete Deluxe Variant B Shield Emblem slams down ("蓋章" stamp drop) with ink shockwave + confetti rain
 *  - 1550..2500ms: Emblem gleams proudly before transitioning into Match End
 */
export function drawEmblemForgeSpectacle(
  ctx: CanvasRenderingContext2D,
  params: {
    elapsedMs: number;
    winner: PlayerId;
    winnerPieces: number;
    winnerLabel: string;
    nowMs: number;
  }
): void {
  const { elapsedMs, winner, winnerPieces, winnerLabel, nowMs } = params;
  const primary =
    winner === 0 ? UKIYO_PALETTE.p1Vermilion : UKIYO_PALETTE.p2Gamboge;

  const veilAlpha = Math.min(0.76, Math.max(0, (elapsedMs - EMBLEM_HITSTOP_MS) / 680) * 0.76);
  ctx.save();
  ctx.fillStyle = `rgba(242, 232, 208, ${veilAlpha.toFixed(3)})`;
  ctx.fillRect(0, 0, 1920, 1080);
  ctx.restore();

  const startX = winner === 0 ? 393 : 1920 - 393;
  const startY = 100;
  const centerX = 960;
  const centerY = 505;

  if (elapsedMs < EMBLEM_STAMP_IMPACT_MS) {
    const moveT = Math.min(
      1,
      Math.max(0, (elapsedMs - EMBLEM_HITSTOP_MS) / (EMBLEM_STAMP_IMPACT_MS - EMBLEM_HITSTOP_MS - 140))
    );
    const eased = 1 - Math.pow(1 - moveT, 3);

    const spinRad = (1 - eased) * Math.PI * 0.75;
    ctx.save();
    ctx.translate(centerX, centerY);
    ctx.rotate(spinRad);
    ctx.globalAlpha = 0.25 + eased * 0.75;
    drawTripleNineCloudKnot(ctx, {
      x: 0,
      y: 0,
      scale: 0.45 + eased * 0.75,
      baseColor: UKIYO_PALETTE.skyBottom,
      shadowColor: UKIYO_PALETTE.skyTop,
      gleamColor: UKIYO_PALETTE.washi,
      inkWidth: 5.4,
    });
    ctx.restore();

    const nineX = startX + (centerX - startX) * eased;
    const nineY = startY + (centerY - startY) * eased;
    const nineScale = 0.54 + eased * 0.96;

    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - Math.max(0, moveT - 0.72) / 0.28);
    drawCalligraphyNine(ctx, {
      x: nineX,
      y: nineY,
      scale: nineScale,
      filledCount: Math.max(1, Math.min(3, winnerPieces)),
      fillColor: primary,
      nowMs,
    });
    ctx.restore();
    return;
  }

  // Stamp Impact Slam ("蓋章"!)
  const postStampMs = elapsedMs - EMBLEM_STAMP_IMPACT_MS;
  const slamT = Math.min(1, postStampMs / 240);
  const stampScale =
    slamT < 0.7
      ? 1.78 - (slamT / 0.7) * 0.58
      : 1.2 + Math.sin(((slamT - 0.7) / 0.3) * Math.PI) * 0.08 + 0.05;

  if (postStampMs < 750) {
    const ringT = postStampMs / 750;
    const ringR = Math.max(10, 195 + ringT * 260);
    ctx.save();
    ctx.globalAlpha = Math.max(0, 1 - ringT);
    ctx.strokeStyle = primary;
    ctx.lineWidth = Math.max(2, 18 * (1 - ringT));
    ctx.beginPath();
    ctx.arc(centerX, centerY, ringR, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = Math.max(1.5, 8 * (1 - ringT));
    ctx.beginPath();
    ctx.arc(centerX, centerY, ringR * 0.88, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  drawOrigamiConfetti(ctx, postStampMs, 9901 + winner * 37, 120);

  drawUkiyoEmblem(ctx, {
    x: centerX,
    y: centerY,
    scale: stampScale,
    winner,
    winnerPieces,
    nowMs,
    label: winnerLabel,
  });

  if (postStampMs > 180) {
    const fadeIn = Math.min(1, (postStampMs - 180) / 260);
    ctx.save();
    ctx.globalAlpha = fadeIn;
    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.fillRect(620, 795, 680, 66);
    ctx.strokeStyle = primary;
    ctx.lineWidth = 4;
    ctx.strokeRect(626, 801, 668, 54);
    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.font = '900 32px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('EMBLEM FORGED!', centerX, 839);
    ctx.restore();
  }
}

/**
 * Renders a 1920x1080 Dual-Colorway Showcase of the Final Locked Variant B Deluxe Emblem
 * (P1 Vermilion left vs P2 Gamboge right) on Washi paper!
 */
export function drawEmblemOptionsShowcase(
  ctx: CanvasRenderingContext2D,
  nowMs: number,
  washiTexture: HTMLCanvasElement | null
): void {
  ctx.fillStyle = UKIYO_PALETTE.washi;
  ctx.fillRect(0, 0, 1920, 1080);

  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 10;
  ctx.strokeRect(24, 24, 1872, 1032);
  ctx.lineWidth = 3;
  ctx.strokeRect(38, 38, 1844, 1004);

  ctx.fillStyle = UKIYO_PALETTE.ink;
  ctx.fillRect(58, 54, 1804, 86);
  ctx.fillStyle = UKIYO_PALETTE.washi;
  ctx.font = '900 34px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(
    'STEAL THE SKY — FINAL EMBLEM (VARIANT B DELUXE · SEIGAIHA & HARPOON SHIELD)',
    960,
    110
  );

  const panels: Array<{
    winner: PlayerId;
    title: string;
    subtitle: string;
    label: string;
    x: number;
  }> = [
    {
      winner: 0,
      title: 'PLAYER 1 · VERMILION (#D94F30)',
      subtitle: 'Seigaiha Wave Engraving · Sunburst Rays · Battle Tassels · Layered Cloud-9',
      label: 'SKY CHAMPION',
      x: 58,
    },
    {
      winner: 1,
      title: 'PLAYER 2 / STORM KEEPER · GAMBOGE (#E9A820)',
      subtitle: 'Seigaiha Wave Engraving · Sunburst Rays · Battle Tassels · Layered Cloud-9',
      label: 'SKY CHAMPION',
      x: 980,
    },
  ];

  const pw = 882;
  const ph = 858;
  const py = 162;

  for (const p of panels) {
    ctx.fillStyle = '#F8F2E4';
    ctx.fillRect(p.x, py, pw, ph);
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 6;
    ctx.strokeRect(p.x, py, pw, ph);

    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.fillRect(p.x, py, pw, 72);
    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.font = '900 24px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.title, p.x + pw / 2, py + 45);

    drawUkiyoEmblem(ctx, {
      x: p.x + pw / 2,
      y: py + 450,
      scale: 1.38,
      winner: p.winner,
      winnerPieces: 3,
      nowMs,
      label: p.label,
    });

    ctx.fillStyle = '#374151';
    ctx.font = '19px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(p.subtitle, p.x + pw / 2, py + 820);
  }

  if (washiTexture) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(washiTexture, 0, 0, 1920, 1080);
    ctx.restore();
  }
}
