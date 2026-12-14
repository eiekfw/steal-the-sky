import { createRng } from '../core/rng';
import { UKIYO_PALETTE } from './whale';

const LOGICAL_W = 1920;
const LOGICAL_H = 1080;

export type SpectatorMood = 'CALM' | 'TENSE' | 'GASP' | 'CHEER';

/**
 * Draws the Sky Ukiyo-e stepped mineral sky backdrop + Far & Mid parallax Japanese scroll clouds.
 * Strictly flat mineral woodblock bands + crisp sumi-ink outlines. Zero neon, zero dark SaaS.
 */
export function drawSkyAndParallaxClouds(
  ctx: CanvasRenderingContext2D,
  nowMs: number,
  isStormFog: boolean,
  isAlert: boolean
): void {
  const tSec = nowMs * 0.001;

  // 1. Stepped Woodblock Sky Bands (traditional bokashi flat steps)
  const skyBands = isStormFog
    ? ['#14213D', '#1D3358', '#2E4C75', '#5C7B9E', '#D9D0BA']
    : isAlert
      ? ['#165D8F', '#297BB2', '#68B4DC', '#B4DFF0', UKIYO_PALETTE.washi]
      : [UKIYO_PALETTE.skyTop, '#368BC2', UKIYO_PALETTE.skyBottom, '#C7E7F5', UKIYO_PALETTE.washi];

  const bandHeights = [190, 170, 210, 175, LOGICAL_H - 745];
  let curY = 0;
  for (let i = 0; i < skyBands.length; i++) {
    ctx.fillStyle = skyBands[i];
    ctx.fillRect(0, curY, LOGICAL_W, bandHeights[i] + 1);
    curY += bandHeights[i];
  }

  // Subtle decorative woodblock sun / storm-moon disc behind far clouds
  ctx.save();
  ctx.beginPath();
  ctx.arc(LOGICAL_W * 0.5, 290, 148, 0, Math.PI * 2);
  ctx.fillStyle = isStormFog ? '#D8C7A4' : '#F6EBD2';
  ctx.fill();
  ctx.strokeStyle = isStormFog ? UKIYO_PALETTE.p1Vermilion : UKIYO_PALETTE.ink;
  ctx.lineWidth = 4;
  ctx.stroke();
  ctx.restore();

  // 2. LAYER 1 (FAR PARALLAX — slow drifting Japanese kasumi mist bars)
  const farDrift = (tSec * 14) % (LOGICAL_W + 640);
  const farFill = isStormFog ? '#3A5378' : '#E9F4FA';
  const farStroke = UKIYO_PALETTE.ink;

  const farClouds: Array<[number, number, number, number]> = [
    [160, 165, 360, 56],
    [820, 128, 420, 62],
    [1520, 185, 380, 54],
    [520, 295, 320, 48],
    [1280, 275, 350, 52],
  ];
  for (const [bx, by, w, h] of farClouds) {
    const x = ((bx + farDrift) % (LOGICAL_W + 640)) - 320;
    drawKasumiCloudBar(ctx, x, by, w, h, farFill, farStroke, 3.5);
  }

  // 3. LAYER 2 (MID PARALLAX — billowing Ukiyo-e scroll clouds behind the Cloud Whale)
  const midDrift = (tSec * 36) % (LOGICAL_W + 760);
  const midFill = isStormFog ? '#2A3F63' : UKIYO_PALETTE.whaleBelly;
  const midCurl = isStormFog ? UKIYO_PALETTE.p2Gamboge : UKIYO_PALETTE.skyTop;

  const midClouds: Array<[number, number, number, number]> = [
    [80, 415, 340, 118],
    [660, 368, 390, 130],
    [1290, 405, 360, 122],
    [1860, 375, 330, 114],
    [350, 660, 420, 128],
    [1040, 685, 450, 132],
    [1680, 650, 400, 122],
  ];
  for (const [bx, by, w, h] of midClouds) {
    const x = ((bx - midDrift + (LOGICAL_W + 760) * 10) % (LOGICAL_W + 760)) - 380;
    drawScrollCloud(ctx, x, by, w, h, midFill, UKIYO_PALETTE.ink, midCurl, 5);
  }
}

/**
 * Draws LAYER 3 (NEAR PARALLAX — fast foreground cloud banks + Spectator Paper-Dolls gallery).
 */
export function drawForegroundCloudsAndSpectators(
  ctx: CanvasRenderingContext2D,
  nowMs: number,
  mood: SpectatorMood,
  isStormFog: boolean
): void {
  const tSec = nowMs * 0.001;

  // Lower cloud sea shelf framing the stage floor
  const shelfFill = isStormFog ? '#3B4F70' : '#EFE6CF';
  const shelfCurl = isStormFog ? UKIYO_PALETTE.washi : UKIYO_PALETTE.skyTop;

  // Spectator paper-dolls perched along the center cloud gallery (between P1 and P2!)
  drawSpectatorPaperDolls(ctx, nowMs, mood);

  // Foreground scrolling clouds across the very bottom rim
  const nearDrift = (tSec * 68) % (LOGICAL_W + 700);
  const frontClouds: Array<[number, number, number, number]> = [
    [100, 1025, 430, 135],
    [620, 1042, 460, 130],
    [1180, 1034, 440, 132],
    [1720, 1022, 450, 138],
  ];
  for (const [bx, by, w, h] of frontClouds) {
    const x = ((bx + nearDrift) % (LOGICAL_W + 700)) - 350;
    drawScrollCloud(ctx, x, by, w, h, shelfFill, UKIYO_PALETTE.ink, shelfCurl, 6);
  }
}

function drawKasumiCloudBar(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  stroke: string,
  lineW: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(-w * 0.45, h * 0.25);
  ctx.bezierCurveTo(-w * 0.52, -h * 0.12, -w * 0.3, -h * 0.36, -w * 0.12, -h * 0.22);
  ctx.bezierCurveTo(0, -h * 0.56, w * 0.26, -h * 0.52, w * 0.34, -h * 0.16);
  ctx.bezierCurveTo(w * 0.52, -h * 0.16, w * 0.54, h * 0.24, w * 0.38, h * 0.26);
  ctx.lineTo(-w * 0.45, h * 0.25);
  ctx.closePath();

  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineW;
  ctx.lineJoin = 'round';
  ctx.stroke();
  ctx.restore();
}

export function drawScrollCloud(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  stroke: string,
  curlColor: string,
  lineW: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.beginPath();
  ctx.moveTo(-w * 0.48, h * 0.26);
  ctx.bezierCurveTo(-w * 0.58, -h * 0.1, -w * 0.34, -h * 0.44, -w * 0.14, -h * 0.26);
  ctx.bezierCurveTo(-w * 0.02, -h * 0.62, w * 0.28, -h * 0.58, w * 0.32, -h * 0.2);
  ctx.bezierCurveTo(w * 0.52, -h * 0.26, w * 0.58, h * 0.08, w * 0.44, h * 0.26);
  ctx.bezierCurveTo(w * 0.18, h * 0.34, -w * 0.22, h * 0.34, -w * 0.48, h * 0.26);
  ctx.closePath();

  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineW;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Traditional Japanese cloud spiral curl inside body
  ctx.strokeStyle = curlColor;
  ctx.lineWidth = Math.max(2.5, lineW * 0.6);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-w * 0.16, h * 0.06);
  ctx.bezierCurveTo(0, -h * 0.18, w * 0.18, -h * 0.1, w * 0.15, h * 0.06);
  ctx.bezierCurveTo(w * 0.12, h * 0.15, 0, h * 0.14, 0, h * 0.05);
  ctx.stroke();

  ctx.restore();
}

/**
 * Stylized Ukiyo-e origami paper-doll spectators along the center cloud gallery!
 * Gasp dramatically on BOTH_FAKE, lean in during Storm Fog, and cheer on KILL!
 */
function drawSpectatorPaperDolls(
  ctx: CanvasRenderingContext2D,
  nowMs: number,
  mood: SpectatorMood
): void {
  const tSec = nowMs * 0.001;
  const colors = [
    UKIYO_PALETTE.p1Vermilion,
    UKIYO_PALETTE.skyTop,
    UKIYO_PALETTE.p2Gamboge,
    UKIYO_PALETTE.whaleIndigo,
    UKIYO_PALETTE.p1Vermilion,
    UKIYO_PALETTE.skyTop,
    UKIYO_PALETTE.p2Gamboge,
  ];

  // Center cloud balustrade holding the 7 spectators
  drawScrollCloud(
    ctx,
    LOGICAL_W / 2,
    958,
    780,
    130,
    UKIYO_PALETTE.washi,
    UKIYO_PALETTE.ink,
    UKIYO_PALETTE.skyBottom,
    5
  );

  const startX = LOGICAL_W / 2 - 246;
  const spacing = 82;

  for (let i = 0; i < colors.length; i++) {
    const cx = startX + i * spacing;
    let cy = 918;
    let tilt = 0;
    let armsUp = false;

    if (mood === 'CALM') {
      cy += Math.sin(tSec * 2.4 + i * 0.9) * 3.5;
    } else if (mood === 'TENSE') {
      cy += Math.sin(tSec * 9.0 + i) * 2.5 - 4;
      tilt = (i - 3) * -0.04; // Leaning toward center!
    } else if (mood === 'GASP') {
      // Recoil backward in unison on BOTH_FAKE!
      cy += 6 + Math.sin(tSec * 24 + i) * 3;
      tilt = (i % 2 === 0 ? -1 : 1) * 0.24;
      armsUp = true;
    } else if (mood === 'CHEER') {
      cy -= Math.abs(Math.sin(tSec * 10 + i * 0.7)) * 22;
      armsUp = true;
    }

    ctx.save();
    ctx.translate(cx, cy);
    ctx.rotate(tilt);

    // Origami kimono triangle body
    ctx.beginPath();
    ctx.moveTo(0, -18);
    ctx.lineTo(-22, 34);
    ctx.lineTo(22, 34);
    ctx.closePath();
    ctx.fillStyle = colors[i];
    ctx.fill();
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Raised paper arms when gasping or cheering
    if (armsUp) {
      ctx.strokeStyle = UKIYO_PALETTE.ink;
      ctx.lineWidth = 5;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-12, 2);
      ctx.lineTo(-28, -22);
      ctx.moveTo(12, 2);
      ctx.lineTo(28, -22);
      ctx.stroke();
    }

    // Round washi paper-doll head
    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.beginPath();
    ctx.arc(0, -28, 14, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 4;
    ctx.stroke();

    // Mini kasa hat on alternating spectators
    if (i % 2 === 0) {
      ctx.beginPath();
      ctx.moveTo(-24, -34);
      ctx.lineTo(0, -48);
      ctx.lineTo(24, -34);
      ctx.closePath();
      ctx.fillStyle = UKIYO_PALETTE.whaleBelly;
      ctx.fill();
      ctx.lineWidth = 3.5;
      ctx.stroke();
    }

    // Expressive minimalist ink face
    ctx.fillStyle = UKIYO_PALETTE.ink;
    if (mood === 'GASP') {
      // Huge shocked "O" mouth + flying sweat line!
      ctx.beginPath();
      ctx.arc(0, -24, 5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = UKIYO_PALETTE.skyTop;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(16, -44);
      ctx.lineTo(24, -56);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(-4.5, -29, 2, 0, Math.PI * 2);
      ctx.arc(4.5, -29, 2, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

/**
 * Draws a dramatic Japanese woodblock thunderbolt (kaminari) striking the Cloud Whale.
 */
export function drawWoodblockLightning(
  ctx: CanvasRenderingContext2D,
  params: {
    x: number;
    isBig: boolean;
    alpha01: number;
    damage: number;
    showDamage: boolean;
  }
): void {
  const { x, isBig, alpha01, damage, showDamage } = params;
  const clampedAlpha = Math.max(0, Math.min(1, alpha01));
  if (clampedAlpha <= 0) return;

  const pts: Array<[number, number]> = [
    [x, 120],
    [x - (isBig ? 46 : 26), 240],
    [x + (isBig ? 34 : 18), 315],
    [x - (isBig ? 28 : 16), 410],
    [x + 6, 485],
  ];

  ctx.save();
  ctx.globalAlpha = Math.min(1, clampedAlpha * 1.2);
  ctx.lineJoin = 'miter';
  ctx.lineCap = 'round';

  // Outer sumi-ink contour
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = isBig ? 32 : 16;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
  ctx.stroke();

  // Mid vermilion / gamboge mineral edge
  ctx.strokeStyle = isBig ? UKIYO_PALETTE.p1Vermilion : UKIYO_PALETTE.p2Gamboge;
  ctx.lineWidth = isBig ? 20 : 10;
  ctx.stroke();

  // Bright washi cream core
  ctx.strokeStyle = UKIYO_PALETTE.washi;
  ctx.lineWidth = isBig ? 9 : 4.5;
  ctx.stroke();

  // Impact woodblock burst ring on whale back
  const ringR = Math.max(1, (1 - clampedAlpha) * (isBig ? 130 : 75) + 20);
  ctx.strokeStyle = isBig ? UKIYO_PALETTE.p2Gamboge : UKIYO_PALETTE.ink;
  ctx.lineWidth = isBig ? 7 : 4;
  ctx.beginPath();
  ctx.arc(x + 6, 485, ringR, 0, Math.PI * 2);
  ctx.stroke();

  // Damage callout (strictly hidden in fog so fog isn't leaked!)
  const label = showDamage ? `-${damage}` : '⚡';
  ctx.font = isBig ? '900 50px Georgia, serif' : '900 34px Georgia, serif';
  ctx.textAlign = 'center';
  const yText = 335 - (1 - clampedAlpha) * 42;
  ctx.lineWidth = 7;
  ctx.strokeStyle = UKIYO_PALETTE.washi;
  ctx.strokeText(label, x + 52, yText);
  ctx.fillStyle = isBig ? UKIYO_PALETTE.p1Vermilion : UKIYO_PALETTE.ink;
  ctx.fillText(label, x + 52, yText);

  ctx.restore();
}

/**
 * Kill Spectacle (Section 5): Sumi-ink splatter burst + Vertical Calligraphy Stamp `STOLEN!`
 */
export function drawKillInkSplatterAndStamp(
  ctx: CanvasRenderingContext2D,
  progress01: number,
  winnerColor: string,
  seed: number
): void {
  const rng = createRng(seed ^ 0x51a7e1);
  const expand = Math.min(1, progress01 * 4.5);
  const fade = progress01 > 0.78 ? (1 - progress01) / 0.22 : 1;

  ctx.save();
  ctx.globalAlpha = Math.max(0, fade);

  // 1. Dramatic Sumi-Ink Splatter Burst (radiating from center whale strike!)
  const cx = LOGICAL_W / 2;
  const cy = 515;

  ctx.fillStyle = UKIYO_PALETTE.ink;
  for (let i = 0; i < 34; i++) {
    const angle = rng.next() * Math.PI * 2;
    const dist = (70 + rng.next() * 440) * expand;
    const radius = (6 + rng.next() * 24) * (1 - dist / 640);
    const dx = cx + Math.cos(angle) * dist;
    const dy = cy + Math.sin(angle) * dist * 0.72;
    if (radius > 2) {
      ctx.beginPath();
      ctx.ellipse(dx, dy, radius * 1.4, radius * 0.85, angle, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Bold calligraphic ink slash arc across the whale!
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 22 * (1 - progress01 * 0.35);
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(cx - 380 * expand, cy + 120 * expand);
  ctx.quadraticCurveTo(cx, cy - 60, cx + 380 * expand, cy - 130 * expand);
  ctx.stroke();

  ctx.strokeStyle = winnerColor;
  ctx.lineWidth = 9;
  ctx.stroke();

  // 2. Vertical Woodblock Calligraphy Cartouche: `S T O L E N !` (直書大字)
  const stampScale = progress01 < 0.12 ? 1.35 - (progress01 / 0.12) * 0.35 : 1;
  ctx.save();
  ctx.translate(LOGICAL_W / 2, 515);
  ctx.scale(stampScale, stampScale);

  const boxW = 132;
  const boxH = 540;
  ctx.fillStyle = winnerColor;
  ctx.fillRect(-boxW / 2, -boxH / 2, boxW, boxH);
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 10;
  ctx.strokeRect(-boxW / 2, -boxH / 2, boxW, boxH);
  ctx.strokeStyle = UKIYO_PALETTE.washi;
  ctx.lineWidth = 4;
  ctx.strokeRect(-boxW / 2 + 10, -boxH / 2 + 10, boxW - 20, boxH - 20);

  const letters = ['S', 'T', 'O', 'L', 'E', 'N', '!'];
  ctx.fillStyle = UKIYO_PALETTE.washi;
  ctx.font = '900 58px Georgia, serif';
  ctx.textAlign = 'center';
  for (let i = 0; i < letters.length; i++) {
    ctx.fillText(letters[i], 0, -198 + i * 69);
  }

  ctx.restore();
  ctx.restore();
}

/**
 * Draws woodblock clash cross-sparks in center sky when both players strike at identical timestamp.
 */
export function drawClashSparks(
  ctx: CanvasRenderingContext2D,
  progress01: number
): void {
  const alpha = Math.max(0, 1 - progress01);
  const r = 45 + progress01 * 185;
  const cx = LOGICAL_W / 2;
  const cy = 520;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx, cy);

  // Expanding woodblock shockwave ring
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 10 * alpha;
  ctx.beginPath();
  ctx.arc(0, 0, r, 0, Math.PI * 2);
  ctx.stroke();

  // 8 sharp spark blades
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4 + 0.2;
    ctx.strokeStyle = i % 2 === 0 ? UKIYO_PALETTE.p2Gamboge : UKIYO_PALETTE.washi;
    ctx.lineWidth = 8 * alpha;
    ctx.beginPath();
    ctx.moveTo(Math.cos(a) * (r * 0.4), Math.sin(a) * (r * 0.4));
    ctx.lineTo(Math.cos(a) * (r * 1.25), Math.sin(a) * (r * 1.25));
    ctx.stroke();
  }

  ctx.restore();
}
