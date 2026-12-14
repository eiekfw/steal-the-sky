import type { WhaleVisualTier } from '../core/match';

export const UKIYO_PALETTE = {
  skyTop: '#1B6FA8',
  skyBottom: '#8FD0EE',
  washi: '#F2E8D0',
  ink: '#14213D',
  whaleIndigo: '#1F3A68',
  whaleIndigoDeep: '#162A4D',
  whaleBelly: '#EFE6CF',
  p1Vermilion: '#D94F30',
  p2Gamboge: '#E9A820',
  frenzyCrimson: '#9C2D22',
  frenzyDeep: '#4B1F2E',
  stormSlate: '#243554',
} as const;

export type AlertVariant = 'A' | 'B' | 'C';

export interface CloudWhaleDrawOptions {
  /** Center X in logical canvas space */
  x: number;
  /** Center Y in logical canvas space */
  y: number;
  /** Scale factor (1.0 = ~1150px wide, 60% of 1920px stage) */
  scale?: number;
  /** Visual HP tier: CALM (>600), ALERT (300-600), FRENZIED (<=300) */
  tier: WhaleVisualTier;
  /** Optional ALERT transition variant for Stage 4A style comparison */
  alertVariant?: AlertVariant;
  /** Animation timestamp in ms */
  timeMs: number;
  /** Optional 0..1 hit-recoil flash from recent lightning strike */
  hitFlash?: number;
}

/**
 * Draws the original Sky Ukiyo-e Cloud Whale (雲鯨) in layered Bezier paths:
 * Back Storm Clouds -> Blowhole Mist -> Far Whisker -> Far Fin -> Tail Fluke ->
 * Body & Dorsal Cloud-Crest -> Belly & Parallel Ventral Pleats -> Eye ->
 * Near Pectoral Fin -> Near Flowing Whisker -> Foreground Storm Coils.
 *
 * Strictly flat mineral woodblock fills + bold sumi-ink strokes (#14213D). Zero neon, zero glow.
 */
export function drawCloudWhale(
  ctx: CanvasRenderingContext2D,
  opts: CloudWhaleDrawOptions
): void {
  const {
    x,
    y,
    scale = 1,
    tier,
    alertVariant = 'C',
    timeMs,
    hitFlash = 0,
  } = opts;

  const tSec = timeMs * 0.001;
  let bobY = 0;
  let pitchRad = 0;
  let tailAngle = 0;
  let finAngle = 0;
  let jitterX = 0;
  let jitterY = 0;
  let whiskerPhase = 0;

  if (tier === 'CALM') {
    bobY = Math.sin(tSec * 1.45) * 12;
    pitchRad = Math.sin(tSec * 1.45 - 0.5) * 0.02;
    tailAngle = Math.sin(tSec * 1.8) * 0.11;
    finAngle = Math.sin(tSec * 1.45 + 0.7) * 0.09;
    whiskerPhase = tSec * 1.9;
  } else if (tier === 'ALERT') {
    bobY = Math.sin(tSec * 3.8) * 14;
    pitchRad = Math.sin(tSec * 3.8 - 0.3) * 0.04 - 0.025;
    tailAngle = Math.sin(tSec * 5.2) * 0.22;
    finAngle = Math.sin(tSec * 5.6 + 0.4) * 0.22;
    whiskerPhase = tSec * 4.8;
  } else {
    // FRENZIED (<= 300 HP): violent struggle & shudder
    bobY = Math.sin(tSec * 7.8) * 16;
    pitchRad = Math.sin(tSec * 8.4) * 0.065 - 0.04;
    tailAngle = Math.sin(tSec * 11.2) * 0.34;
    finAngle = Math.sin(tSec * 12.0 + 0.5) * 0.34;
    jitterX = Math.sin(tSec * 37.0) * 6;
    jitterY = Math.cos(tSec * 43.0) * 4;
    whiskerPhase = tSec * 10.2;
  }

  ctx.save();
  ctx.translate(x + jitterX, y + bobY + jitterY);
  ctx.scale(scale, scale);
  ctx.rotate(pitchRad);

  // Layer 1: Rear Storm Clouds (FRENZIED full storm; ALERT B gathering squall; ALERT C light mist)
  if (tier === 'FRENZIED') {
    drawStormCloudRing(ctx, tSec, 'BACK');
  } else if (tier === 'ALERT' && alertVariant === 'B') {
    drawAlertGatheringClouds(ctx, tSec, 'BACK');
  } else if (tier === 'ALERT' && alertVariant === 'C') {
    drawAlertSurgeBackdrop(ctx, tSec);
  }

  // Layer 2: Blowhole Mist Plume
  drawBlowholePlume(ctx, tier, tSec, alertVariant);

  // Layer 3: Far Whisker (sweeping dramatically above & behind snout)
  drawCalligraphyWhisker(ctx, {
    rootX: -432,
    rootY: -8,
    phase: whiskerPhase + 1.2,
    tier,
    alertVariant,
    variant: 'UPPER_FAR',
  });

  // Layer 4: Far Pectoral Fin (tucked under belly)
  drawFarPectoralFin(ctx, finAngle, tier);

  // Layer 5: Sculpted Whale Tail Fluke (pivoting at tail stock)
  drawTailFluke(ctx, tailAngle, tier, hitFlash, alertVariant);

  // Layer 6: Main Body, Stepped Woodblock Back Bands, Dorsal Cloud-Crest & Belly Pleats
  drawWhaleBodyAndBelly(ctx, tier, hitFlash, alertVariant);

  // Layer 7: Expressive Woodblock Eye (half-closed / wide alert / blazing frenzied)
  drawWhaleEye(ctx, tier, tSec, alertVariant);

  // Layer 8: Near Sweeping Pectoral Fin
  drawNearPectoralFin(ctx, finAngle, tier, hitFlash, alertVariant);

  // Layer 9: Near Signature Long Flowing Calligraphy Whisker
  drawCalligraphyWhisker(ctx, {
    rootX: -412,
    rootY: 22,
    phase: whiskerPhase,
    tier,
    alertVariant,
    variant: 'LOWER_NEAR',
  });

  // Layer 10: Alert Foreground Accents OR Foreground Japanese Ink Clouds
  if (tier === 'ALERT') {
    drawAlertWindLines(ctx, tSec, alertVariant);
    if (alertVariant === 'B') {
      drawAlertGatheringClouds(ctx, tSec, 'FRONT');
    }
  } else if (tier === 'FRENZIED') {
    drawStormCloudRing(ctx, tSec, 'FRONT');
  }

  ctx.restore();
}

// ---------------------------------------------------------------------------
// LAYER HELPERS (Pure Bezier Ukiyo-e Primitives)
// ---------------------------------------------------------------------------

function buildBodyPath(ctx: CanvasRenderingContext2D): void {
  ctx.beginPath();
  // Broad sky-leviathan snout
  ctx.moveTo(-472, 16);
  // Vaulted forehead & domed crown
  ctx.bezierCurveTo(-476, -68, -408, -138, -280, -148);
  // Graceful whale back sloping smoothly toward peduncle
  ctx.bezierCurveTo(-138, -160, 42, -138, 198, -70);
  // Narrowing strongly into tail stock
  ctx.bezierCurveTo(282, -32, 344, -14, 396, -12);
  ctx.lineTo(392, 26);
  // Lower tail peduncle sweeping down into broad chest
  ctx.bezierCurveTo(318, 38, 232, 70, 132, 102);
  // Deep pleated belly
  ctx.bezierCurveTo(-22, 146, -242, 146, -374, 108);
  // Lower jaw curving up to snout
  ctx.bezierCurveTo(-442, 88, -468, 56, -472, 16);
  ctx.closePath();
}

function drawWhaleBodyAndBelly(
  ctx: CanvasRenderingContext2D,
  tier: WhaleVisualTier,
  hitFlash: number,
  alertVariant: AlertVariant
): void {
  const isFrenzied = tier === 'FRENZIED';
  const isAlert = tier === 'ALERT';

  // Keep unmistakable Whale Indigo identity even in FRENZIED, flushing fiercely crimson along flanks & cheeks!
  const baseBack =
    hitFlash > 0.35
      ? UKIYO_PALETTE.washi
      : isFrenzied
        ? UKIYO_PALETTE.frenzyCrimson
        : isAlert && alertVariant === 'A'
          ? '#2C3863' // Warm dusk indigo
          : isAlert && alertVariant === 'B'
            ? '#182F58' // Deeper storm-shadowed indigo
            : UKIYO_PALETTE.whaleIndigo;

  const upperCrownBand =
    hitFlash > 0.35
      ? UKIYO_PALETTE.skyBottom
      : isFrenzied
        ? UKIYO_PALETTE.whaleIndigo
        : isAlert && alertVariant === 'A'
          ? '#325E8E'
          : isAlert && alertVariant === 'B'
            ? '#1E4C7D'
            : UKIYO_PALETTE.skyTop;

  const topRimHighlight =
    hitFlash > 0.35
      ? UKIYO_PALETTE.washi
      : isFrenzied
        ? UKIYO_PALETTE.p1Vermilion
        : isAlert && alertVariant === 'A'
          ? UKIYO_PALETTE.p2Gamboge // Sunset gamboge rim
          : isAlert && alertVariant === 'C'
            ? UKIYO_PALETTE.p2Gamboge
            : UKIYO_PALETTE.skyBottom;

  // Base fill
  buildBodyPath(ctx);
  ctx.fillStyle = baseBack;
  ctx.fill();

  ctx.save();
  buildBodyPath(ctx);
  ctx.clip();

  // 1. Stepped woodblock upper-back color block
  ctx.fillStyle = upperCrownBand;
  ctx.beginPath();
  ctx.moveTo(-475, -18);
  ctx.bezierCurveTo(-395, -96, -210, -112, -45, -104);
  ctx.bezierCurveTo(115, -96, 255, -52, 404, -8);
  ctx.lineTo(404, -172);
  ctx.lineTo(-490, -172);
  ctx.closePath();
  ctx.fill();

  // 2. Crisp crown rim highlight band
  ctx.fillStyle = topRimHighlight;
  ctx.beginPath();
  ctx.moveTo(-442, -80);
  ctx.bezierCurveTo(-352, -142, -172, -156, 16, -130);
  ctx.bezierCurveTo(142, -112, 248, -62, 378, -14);
  ctx.bezierCurveTo(238, -76, 108, -120, -38, -134);
  ctx.bezierCurveTo(-198, -148, -352, -122, -442, -80);
  ctx.closePath();
  ctx.fill();

  // 2.5 ALERT TRANSITION BANDS (bridging State 1 -> State 3!)
  if (isAlert && alertVariant === 'A') {
    // Variant A (Sunset Flush): soft warm vermilion-amber cheek & lower-flank sunset wash
    ctx.fillStyle = '#B8543B';
    ctx.beginPath();
    ctx.moveTo(-472, 24);
    ctx.bezierCurveTo(-405, -24, -270, -18, -150, 14);
    ctx.bezierCurveTo(-60, 34, 40, 44, 160, 32);
    ctx.lineTo(160, 62);
    ctx.lineTo(-478, 62);
    ctx.closePath();
    ctx.fill();
  } else if (isAlert && alertVariant === 'B') {
    // Variant B (Gathering Squall): subtle early static lightning veins on dark indigo shoulder
    ctx.strokeStyle = UKIYO_PALETTE.p2Gamboge;
    ctx.lineWidth = 3.2;
    ctx.lineJoin = 'miter';
    ctx.beginPath();
    ctx.moveTo(-175, -96);
    ctx.lineTo(-154, -76);
    ctx.lineTo(-166, -64);
    ctx.lineTo(-144, -44);
    ctx.stroke();
  } else if (isAlert && alertVariant === 'C') {
    // Variant C (Bristling Surge): rising crimson-vermilion wave-band halfway up the flank + gamboge ridge
    ctx.fillStyle = '#B9432C';
    ctx.beginPath();
    ctx.moveTo(-472, 28);
    ctx.bezierCurveTo(-375, -18, -195, -24, -20, -4);
    ctx.bezierCurveTo(125, 10, 255, 14, 396, 12);
    ctx.lineTo(396, 58);
    ctx.lineTo(-478, 58);
    ctx.closePath();
    ctx.fill();

    // Thin crisp gamboge-gold tension vein along the rising flush seam
    ctx.strokeStyle = UKIYO_PALETTE.p2Gamboge;
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.moveTo(-462, 18);
    ctx.bezierCurveTo(-368, -22, -192, -26, -20, -6);
    ctx.bezierCurveTo(122, 8, 252, 12, 386, 10);
    ctx.stroke();
  }

  // 3. FRENZIED crimson heat flush & vermilion cheek/flank surge (clean woodblock bands)
  if (isFrenzied) {
    ctx.fillStyle = UKIYO_PALETTE.p1Vermilion;
    ctx.beginPath();
    ctx.moveTo(-472, 24);
    ctx.bezierCurveTo(-375, -42, -195, -54, -20, -34);
    ctx.bezierCurveTo(125, -18, 255, -4, 396, 8);
    ctx.lineTo(396, 56);
    ctx.lineTo(-478, 56);
    ctx.closePath();
    ctx.fill();

    // Sharp gold-ochre storm energy crackle lines across shoulder
    ctx.strokeStyle = UKIYO_PALETTE.p2Gamboge;
    ctx.lineWidth = 4;
    ctx.lineJoin = 'miter';
    const scars = [
      [[-205, -108], [-178, -78], [-192, -62], [-164, -36]],
      [[78, -82], [104, -56], [90, -40], [118, -16]],
    ];
    for (const pts of scars) {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i][0], pts[i][1]);
      }
      ctx.stroke();
    }
  }

  // 4. Original Cloud-Whale flank scroll motifs
  const scrollColor = isFrenzied
    ? UKIYO_PALETTE.washi
    : isAlert && (alertVariant === 'A' || alertVariant === 'C')
      ? UKIYO_PALETTE.p2Gamboge
      : UKIYO_PALETTE.skyBottom;
  drawFlankCloudScroll(ctx, -58, -54, scrollColor, 1);
  drawFlankCloudScroll(
    ctx,
    126,
    -32,
    isFrenzied || (isAlert && alertVariant !== 'B')
      ? UKIYO_PALETTE.p2Gamboge
      : UKIYO_PALETTE.skyBottom,
    0.72
  );

  // 5. Cream Belly Plate (separated by an undulating woodblock wave seam!)
  ctx.fillStyle = isFrenzied ? '#F4E3C9' : UKIYO_PALETTE.whaleBelly;
  ctx.beginPath();
  ctx.moveTo(-476, 36);
  ctx.bezierCurveTo(-395, 58, -335, 62, -262, 54);
  ctx.bezierCurveTo(-188, 46, -125, 34, -42, 46);
  ctx.bezierCurveTo(38, 56, 124, 52, 210, 36);
  ctx.bezierCurveTo(286, 22, 345, 16, 404, 16);
  ctx.lineTo(404, 175);
  ctx.lineTo(-490, 175);
  ctx.closePath();
  ctx.fill();

  // Bold sumi-ink border along the back-to-belly wave seam
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.moveTo(-474, 36);
  ctx.bezierCurveTo(-395, 58, -335, 62, -262, 54);
  ctx.bezierCurveTo(-188, 46, -125, 34, -42, 46);
  ctx.bezierCurveTo(38, 56, 124, 52, 210, 36);
  ctx.bezierCurveTo(286, 22, 345, 16, 398, 16);
  ctx.stroke();

  // 6. Parallel Ventral Pleats (腹部平行條紋 — 7 crisp rhythmic whale grooves)
  ctx.strokeStyle = isFrenzied ? '#5B1A1C' : UKIYO_PALETTE.ink;
  ctx.lineCap = 'round';
  for (let i = 0; i < 7; i++) {
    const offsetY = 13 + i * 14;
    const startX = -456 + i * 14;
    const endX = 248 - i * 32;
    ctx.lineWidth = i === 0 ? 4.2 : 3.1;
    ctx.beginPath();
    ctx.moveTo(startX, 46 + offsetY * 0.7);
    ctx.bezierCurveTo(
      startX + 145,
      62 + offsetY * 0.94,
      (startX + endX) * 0.5 + 35,
      64 + offsetY * 0.9,
      endX,
      32 + offsetY * 0.62
    );
    ctx.stroke();
  }

  // Mouth line (serene in CALM, set determined in ALERT, fierce in FRENZIED)
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 7;
  ctx.lineCap = 'round';
  ctx.beginPath();
  if (isFrenzied) {
    ctx.moveTo(-470, 34);
    ctx.bezierCurveTo(-405, 40, -335, 66, -268, 46);
  } else if (isAlert) {
    ctx.moveTo(-470, 32);
    ctx.bezierCurveTo(-405, 44, -330, 56, -262, 46);
  } else {
    ctx.moveTo(-470, 30);
    ctx.bezierCurveTo(-400, 58, -325, 62, -258, 42);
  }
  ctx.stroke();

  ctx.restore();

  // 7. Dorsal Cloud-Crest Fin
  drawDorsalCloudCrest(ctx, tier, alertVariant);

  // 8. Master Bold Sumi-Ink Outer Outline
  buildBodyPath(ctx);
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 9.5;
  ctx.lineJoin = 'round';
  ctx.stroke();
}

function drawFlankCloudScroll(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  color: string,
  s = 1
): void {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(s, s);
  ctx.strokeStyle = color;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-58, 8);
  ctx.bezierCurveTo(-30, -14, 18, -16, 48, 0);
  ctx.bezierCurveTo(64, 8, 62, 24, 46, 24);
  ctx.bezierCurveTo(32, 24, 28, 12, 38, 8);
  ctx.stroke();
  ctx.restore();
}

function drawDorsalCloudCrest(
  ctx: CanvasRenderingContext2D,
  tier: WhaleVisualTier,
  alertVariant: AlertVariant
): void {
  const isFrenzied = tier === 'FRENZIED';
  const isAlert = tier === 'ALERT';
  const crestFill = isFrenzied
    ? UKIYO_PALETTE.p1Vermilion
    : isAlert && alertVariant === 'A'
      ? UKIYO_PALETTE.p2Gamboge
      : isAlert && alertVariant === 'B'
        ? '#8BA8C7' // Storm-tinted overcast crest
        : isAlert && alertVariant === 'C'
          ? '#E9A820' // Bristling golden-amber crest
          : UKIYO_PALETTE.whaleBelly;

  // Variant C swells the crest taller to foreshadow the enraged eruption!
  const crestLift = isAlert && alertVariant === 'C' ? -14 : 0;

  ctx.save();
  ctx.fillStyle = crestFill;
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 7.5;
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo(15, -134);
  ctx.bezierCurveTo(36, -186 + crestLift, 108, -196 + crestLift, 128, -152 + crestLift * 0.6);
  ctx.bezierCurveTo(156, -166 + crestLift * 0.8, 192, -146 + crestLift * 0.5, 184, -110);
  ctx.bezierCurveTo(208, -112 + crestLift * 0.4, 222, -92, 202, -64);
  ctx.bezierCurveTo(146, -96, 82, -120, 15, -134);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Inner cloud-scroll curl (vermilion inner tip on Variant A & C!)
  ctx.strokeStyle =
    isAlert && (alertVariant === 'A' || alertVariant === 'C')
      ? UKIYO_PALETTE.p1Vermilion
      : UKIYO_PALETTE.ink;
  ctx.lineWidth = 4.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(62, -144 + crestLift * 0.5);
  ctx.bezierCurveTo(82, -162 + crestLift * 0.6, 110, -156 + crestLift * 0.6, 110, -136 + crestLift * 0.4);
  ctx.bezierCurveTo(110, -122 + crestLift * 0.4, 94, -120 + crestLift * 0.4, 90, -130 + crestLift * 0.4);
  ctx.stroke();
  ctx.restore();
}

/**
 * Sculpted sweeping whale tail fluke with rounded curled lobes (not a stiff fish triangle).
 */
function drawTailFluke(
  ctx: CanvasRenderingContext2D,
  angleRad: number,
  tier: WhaleVisualTier,
  hitFlash: number,
  alertVariant: AlertVariant
): void {
  const isFrenzied = tier === 'FRENZIED';
  const isAlert = tier === 'ALERT';
  const fillMain =
    hitFlash > 0.35
      ? UKIYO_PALETTE.washi
      : UKIYO_PALETTE.whaleIndigo;
  const fillTip = isFrenzied
    ? UKIYO_PALETTE.p1Vermilion
    : isAlert && alertVariant === 'A'
      ? UKIYO_PALETTE.p2Gamboge
      : isAlert && alertVariant === 'C'
        ? UKIYO_PALETTE.p1Vermilion
        : UKIYO_PALETTE.skyBottom;

  ctx.save();
  ctx.translate(382, 6);
  ctx.rotate(angleRad);

  // Flowing, rounded whale fluke silhouette with curled woodblock tips
  ctx.beginPath();
  ctx.moveTo(-14, -18);
  // Sweeping upper whale fluke lobe
  ctx.bezierCurveTo(32, -32, 74, -96, 148, -138);
  ctx.bezierCurveTo(182, -156, 206, -138, 186, -104);
  ctx.bezierCurveTo(156, -54, 134, -22, 112, -2);
  // Graceful whale fluke central notch
  ctx.quadraticCurveTo(126, 6, 112, 14);
  // Sweeping lower whale fluke lobe
  ctx.bezierCurveTo(136, 36, 156, 72, 182, 110);
  ctx.bezierCurveTo(198, 136, 176, 152, 142, 132);
  ctx.bezierCurveTo(72, 90, 32, 40, -14, 22);
  ctx.closePath();

  ctx.fillStyle = fillMain;
  ctx.fill();

  // Clipped woodblock tip highlight & whale fluke ridge lines
  ctx.save();
  ctx.clip();
  ctx.fillStyle = fillTip;
  ctx.beginPath();
  ctx.moveTo(58, -148);
  ctx.bezierCurveTo(120, -162, 215, -162, 215, -70);
  ctx.bezierCurveTo(160, -88, 112, -98, 58, -148);
  ctx.closePath();
  ctx.fill();

  ctx.beginPath();
  ctx.moveTo(64, 142);
  ctx.bezierCurveTo(126, 158, 212, 158, 212, 76);
  ctx.bezierCurveTo(160, 92, 116, 102, 64, 142);
  ctx.closePath();
  ctx.fill();

  // Curved ink contour ribs inside fluke
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 3.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(18, -2);
  ctx.bezierCurveTo(72, -34, 118, -76, 156, -114);
  ctx.moveTo(22, 10);
  ctx.bezierCurveTo(74, 38, 118, 76, 152, 110);
  ctx.stroke();
  ctx.restore();

  // Bold outer sumi outline
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 8.5;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.restore();
}

function drawFarPectoralFin(
  ctx: CanvasRenderingContext2D,
  angleRad: number,
  tier: WhaleVisualTier
): void {
  ctx.save();
  ctx.translate(-175, 112);
  ctx.rotate(-angleRad * 0.6);

  ctx.beginPath();
  ctx.moveTo(-16, -8);
  ctx.bezierCurveTo(-46, 38, -28, 86, 24, 96);
  ctx.bezierCurveTo(18, 62, 34, 26, 48, -4);
  ctx.closePath();

  ctx.fillStyle =
    tier === 'FRENZIED' ? UKIYO_PALETTE.frenzyDeep : UKIYO_PALETTE.whaleIndigoDeep;
  ctx.fill();
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 7.5;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.restore();
}

function drawNearPectoralFin(
  ctx: CanvasRenderingContext2D,
  angleRad: number,
  tier: WhaleVisualTier,
  hitFlash: number,
  alertVariant: AlertVariant
): void {
  const isFrenzied = tier === 'FRENZIED';
  const isAlert = tier === 'ALERT';
  ctx.save();
  ctx.translate(-112, 68);
  ctx.rotate(angleRad);

  // Sweeping graceful pectoral fin (slightly more compact vertically so it balances proportions cleanly)
  ctx.beginPath();
  ctx.moveTo(-24, -10);
  ctx.bezierCurveTo(-42, 46, -16, 114, 60, 144);
  ctx.bezierCurveTo(92, 156, 128, 148, 146, 126);
  ctx.bezierCurveTo(100, 98, 78, 50, 82, -8);
  ctx.bezierCurveTo(46, -20, 8, -22, -24, -10);
  ctx.closePath();

  ctx.fillStyle =
    hitFlash > 0.35 ? UKIYO_PALETTE.washi : UKIYO_PALETTE.whaleIndigo;
  ctx.fill();

  ctx.save();
  ctx.clip();
  ctx.fillStyle = isFrenzied
    ? UKIYO_PALETTE.p1Vermilion
    : isAlert && alertVariant === 'A'
      ? UKIYO_PALETTE.p2Gamboge
      : isAlert && alertVariant === 'C'
        ? '#D96D30'
        : UKIYO_PALETTE.whaleBelly;
  ctx.beginPath();
  ctx.moveTo(-30, 24);
  ctx.bezierCurveTo(-18, 94, 38, 134, 148, 126);
  ctx.lineTo(154, 162);
  ctx.lineTo(-50, 162);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(14, 16);
  ctx.quadraticCurveTo(30, 70, 80, 114);
  ctx.moveTo(40, 12);
  ctx.quadraticCurveTo(56, 60, 108, 106);
  ctx.stroke();
  ctx.restore();

  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 8.5;
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.restore();
}

function drawWhaleEye(
  ctx: CanvasRenderingContext2D,
  tier: WhaleVisualTier,
  tSec: number,
  alertVariant: AlertVariant
): void {
  const ex = -318;
  const ey = 4;

  ctx.save();
  ctx.translate(ex, ey);

  if (tier === 'CALM') {
    ctx.fillStyle = UKIYO_PALETTE.whaleBelly;
    ctx.beginPath();
    ctx.moveTo(-28, 2);
    ctx.quadraticCurveTo(0, 18, 28, 0);
    ctx.quadraticCurveTo(0, 4, -28, 2);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.beginPath();
    ctx.arc(0, 8, 5.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 7.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-34, 1);
    ctx.quadraticCurveTo(-2, 12, 34, -4);
    ctx.stroke();

    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-24, -14);
    ctx.quadraticCurveTo(2, -22, 26, -15);
    ctx.stroke();
  } else if (tier === 'ALERT') {
    ctx.fillStyle = UKIYO_PALETTE.whaleBelly;
    ctx.beginPath();
    ctx.moveTo(-32, 2);
    ctx.bezierCurveTo(-16, -22, 18, -22, 34, -2);
    ctx.bezierCurveTo(18, 18, -16, 18, -32, 2);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 6.5;
    ctx.stroke();

    // Variant A & C warm the iris ring toward gamboge (bridging ink iris -> frenzied vermilion iris!)
    if (alertVariant === 'A' || alertVariant === 'C') {
      ctx.fillStyle = UKIYO_PALETTE.p2Gamboge;
      ctx.beginPath();
      ctx.arc(-2, 0, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = UKIYO_PALETTE.ink;
      ctx.lineWidth = 2.5;
      ctx.stroke();
    }

    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.beginPath();
    ctx.arc(-2, 0, alertVariant === 'B' ? 11.5 : 8, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.beginPath();
    ctx.arc(-6, -4, 3.8, 0, Math.PI * 2);
    ctx.fill();

    // Angled alert brow crease (sharper on B & C)
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = alertVariant === 'A' ? 6 : 7;
    ctx.lineCap = 'round';
    ctx.beginPath();
    if (alertVariant === 'A') {
      ctx.moveTo(-36, -18);
      ctx.quadraticCurveTo(-2, -28, 34, -24);
    } else {
      ctx.moveTo(-36, -16);
      ctx.lineTo(10, -28);
      ctx.lineTo(36, -22);
    }
    ctx.stroke();
  } else {
    const tremble = Math.sin(tSec * 48) * 1.8;

    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.beginPath();
    ctx.moveTo(-36, 4);
    ctx.bezierCurveTo(-20, -28, 22, -28, 38, -4);
    ctx.bezierCurveTo(20, 24, -20, 24, -36, 4);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 7.5;
    ctx.stroke();

    ctx.fillStyle = UKIYO_PALETTE.p1Vermilion;
    ctx.beginPath();
    ctx.arc(-2 + tremble, 0, 15, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 3.5;
    ctx.stroke();

    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.beginPath();
    ctx.arc(-2 + tremble, 0, 6.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.beginPath();
    ctx.arc(-7 + tremble, -5, 3.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 8;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-40, -14);
    ctx.lineTo(14, -30);
    ctx.lineTo(42, -20);
    ctx.stroke();

    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-28, 26);
    ctx.lineTo(-10, 29);
    ctx.moveTo(8, 28);
    ctx.lineTo(26, 23);
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Draws flowing, tapered Japanese calligraphy whiskers (like sky-dragon / cloud-leviathan barbels)
 * with graceful S-curves instead of straight lines.
 */
function drawCalligraphyWhisker(
  ctx: CanvasRenderingContext2D,
  params: {
    rootX: number;
    rootY: number;
    phase: number;
    tier: WhaleVisualTier;
    alertVariant: AlertVariant;
    variant: 'UPPER_FAR' | 'LOWER_NEAR';
  }
): void {
  const { rootX, rootY, phase, tier, alertVariant, variant } = params;
  const amp = tier === 'CALM' ? 16 : tier === 'ALERT' ? 28 : 46;
  const isUpper = variant === 'UPPER_FAR';

  // Sample an expressive S-curve spline so we can draw a tapered calligraphic ribbon!
  const w1 = Math.sin(phase) * amp;
  const w2 = Math.cos(phase * 1.25) * amp;
  const w3 = Math.sin(phase * 1.55 + 0.6) * amp * 1.25;

  // Control points: sweeps slightly forward/out from snout then flows back in a bold S-wave!
  const p0 = [rootX, rootY];
  const p1 = isUpper
    ? [rootX - 95, rootY - 62 + w1 * 0.6]
    : [rootX - 110, rootY + 58 + w1 * 0.6];
  const p2 = isUpper
    ? [rootX - 28, rootY - 128 - w2 * 0.8]
    : [rootX + 40, rootY + 122 - w2 * 0.9];
  const p3 = isUpper
    ? [rootX + 165, rootY - 96 + w3]
    : [rootX + 265, rootY + 42 + w3];

  const sampleCubic = (t: number): [number, number] => {
    const u = 1 - t;
    const x =
      u * u * u * p0[0] +
      3 * u * u * t * p1[0] +
      3 * u * t * t * p2[0] +
      t * t * t * p3[0];
    const y =
      u * u * u * p0[1] +
      3 * u * u * t * p1[1] +
      3 * u * t * t * p2[1] +
      t * t * t * p3[1];
    return [x, y];
  };

  const steps = 20;
  const topPts: Array<[number, number]> = [];
  const botPts: Array<[number, number]> = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const [cx, cy] = sampleCubic(t);
    const [nx, ny] = sampleCubic(Math.min(1, t + 0.02));
    const dx = nx - cx;
    const dy = ny - cy;
    const len = Math.hypot(dx, dy) || 1;
    const px = -dy / len;
    const py = dx / len;

    // Taper smoothly from 10.5px at root down to 2.2px at flowing brush tip
    const halfW = (isUpper ? 7.5 : 10.5) * (1 - t * 0.78);
    topPts.push([cx + px * halfW, cy + py * halfW]);
    botPts.push([cx - px * halfW, cy - py * halfW]);
  }

  ctx.save();
  ctx.beginPath();
  ctx.moveTo(topPts[0][0], topPts[0][1]);
  for (let i = 1; i < topPts.length; i++) {
    ctx.lineTo(topPts[i][0], topPts[i][1]);
  }
  for (let i = botPts.length - 1; i >= 0; i--) {
    ctx.lineTo(botPts[i][0], botPts[i][1]);
  }
  ctx.closePath();

  ctx.fillStyle =
    tier === 'FRENZIED'
      ? isUpper
        ? '#E69A78'
        : UKIYO_PALETTE.p2Gamboge
      : tier === 'ALERT' && (alertVariant === 'A' || alertVariant === 'C')
        ? isUpper
          ? '#E8CB8B'
          : '#F2CA66'
        : isUpper
          ? '#D9D0BA'
          : UKIYO_PALETTE.whaleBelly;
  ctx.fill();

  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = isUpper ? 4.5 : 5.5;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Snout barbel knot on foreground whisker
  if (!isUpper) {
    ctx.fillStyle = UKIYO_PALETTE.whaleBelly;
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.arc(rootX, rootY, 10, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }

  ctx.restore();
}

/**
 * Clean unified Japanese cloud puff (flat filled silhouette + outer ink stroke ONLY — no Venn overlaps!).
 */
function drawUnifiedCloudSilhouette(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  fill: string,
  stroke: string,
  lineWidth: number,
  innerCurlColor?: string
): void {
  ctx.save();
  ctx.translate(x, y);

  // One continuous closed Bezier Japanese kumo silhouette (flat base + 3 billowing lobes)
  ctx.beginPath();
  ctx.moveTo(-w * 0.5, h * 0.25);
  ctx.bezierCurveTo(-w * 0.58, -h * 0.12, -w * 0.34, -h * 0.45, -w * 0.14, -h * 0.28);
  ctx.bezierCurveTo(-w * 0.04, -h * 0.62, w * 0.26, -h * 0.58, w * 0.3, -h * 0.22);
  ctx.bezierCurveTo(w * 0.52, -h * 0.28, w * 0.6, h * 0.06, w * 0.46, h * 0.26);
  // Flat traditional Japanese woodblock cloud underside (kasumi edge)
  ctx.bezierCurveTo(w * 0.2, h * 0.34, -w * 0.22, h * 0.34, -w * 0.5, h * 0.25);
  ctx.closePath();

  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = lineWidth;
  ctx.lineJoin = 'round';
  ctx.stroke();

  if (innerCurlColor) {
    ctx.strokeStyle = innerCurlColor;
    ctx.lineWidth = Math.max(2.5, lineWidth * 0.65);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(-w * 0.18, h * 0.06);
    ctx.bezierCurveTo(-w * 0.02, -h * 0.14, w * 0.16, -h * 0.08, w * 0.14, h * 0.06);
    ctx.bezierCurveTo(w * 0.12, h * 0.14, 0, h * 0.14, 0, h * 0.06);
    ctx.stroke();
  }

  ctx.restore();
}

function drawBlowholePlume(
  ctx: CanvasRenderingContext2D,
  tier: WhaleVisualTier,
  tSec: number,
  alertVariant: AlertVariant
): void {
  const bx = -268;
  const by = -144;
  const drift = Math.sin(tSec * (tier === 'CALM' ? 1.8 : tier === 'ALERT' ? 4.5 : 9.5)) * 8;

  ctx.save();
  ctx.translate(bx, by);

  if (tier === 'CALM') {
    drawUnifiedCloudSilhouette(
      ctx,
      6 + drift * 0.6,
      -42,
      82,
      46,
      UKIYO_PALETTE.washi,
      UKIYO_PALETTE.ink,
      4.5,
      UKIYO_PALETTE.skyTop
    );
  } else if (tier === 'ALERT') {
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 4.5;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.quadraticCurveTo(-8, -22, -16 + drift * 0.4, -36);
    ctx.moveTo(8, 0);
    ctx.quadraticCurveTo(14, -26, 20 + drift * 0.6, -44);
    ctx.stroke();

    const plumeFill =
      alertVariant === 'B'
        ? '#6D86A6'
        : alertVariant === 'A'
          ? '#F5DEC0'
          : '#F3D29A';
    const plumeCurl =
      alertVariant === 'B'
        ? UKIYO_PALETTE.p2Gamboge
        : UKIYO_PALETTE.p1Vermilion;

    drawUnifiedCloudSilhouette(
      ctx,
      4 + drift * 0.7,
      -52,
      106,
      54,
      plumeFill,
      UKIYO_PALETTE.ink,
      5,
      plumeCurl
    );

    if (alertVariant === 'B' || alertVariant === 'C') {
      ctx.strokeStyle = UKIYO_PALETTE.p2Gamboge;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(2, -10);
      ctx.lineTo(-8, -28);
      ctx.lineTo(6, -38);
      ctx.stroke();
    }
  } else {
    drawUnifiedCloudSilhouette(
      ctx,
      4 + drift,
      -56,
      126,
      64,
      UKIYO_PALETTE.stormSlate,
      UKIYO_PALETTE.ink,
      5.5,
      UKIYO_PALETTE.p2Gamboge
    );
    ctx.strokeStyle = UKIYO_PALETTE.p2Gamboge;
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.moveTo(0, -6);
    ctx.lineTo(-10, -28);
    ctx.lineTo(8, -38);
    ctx.lineTo(-4, -64);
    ctx.stroke();
  }

  ctx.restore();
}

function drawAlertWindLines(
  ctx: CanvasRenderingContext2D,
  tSec: number,
  alertVariant: AlertVariant
): void {
  const shift = ((tSec * 130) % 64) - 32;
  ctx.save();
  ctx.strokeStyle =
    alertVariant === 'A' ? UKIYO_PALETTE.p1Vermilion : UKIYO_PALETTE.ink;
  ctx.lineWidth = alertVariant === 'C' ? 5 : 4.2;
  ctx.lineCap = 'round';
  const lines = [
    [-420 + shift, -158, 115],
    [165 + shift, -142, 138],
    [-200 + shift, 162, 145],
    [195 + shift, 116, 105],
  ];
  for (const [lx, ly, len] of lines) {
    ctx.beginPath();
    ctx.moveTo(lx, ly);
    ctx.quadraticCurveTo(lx + len * 0.5, ly - 9, lx + len, ly);
    ctx.stroke();
  }

  // Variant C adds dynamic curled woodblock wind-ribbons around head & tail
  if (alertVariant === 'C') {
    ctx.strokeStyle = UKIYO_PALETTE.p2Gamboge;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(-485, -45);
    ctx.bezierCurveTo(-525, -10, -510, 58, -445, 92);
    ctx.moveTo(290, -76);
    ctx.bezierCurveTo(360, -108, 430, -96, 465, -52);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Variant B (Gathering Squall): Lighter overcast grey-indigo clouds begin forming around the whale
 * as a clear atmospheric stepping stone toward State 3's heavy black storm clouds!
 */
function drawAlertGatheringClouds(
  ctx: CanvasRenderingContext2D,
  tSec: number,
  layer: 'BACK' | 'FRONT'
): void {
  const drift = Math.sin(tSec * 3.2) * 7;
  ctx.save();
  if (layer === 'BACK') {
    const clouds: Array<[number, number, number, number]> = [
      [-375, -96 + drift, 185, 86],
      [185, -112 - drift, 200, 90],
      [340, 82 + drift, 165, 76],
    ];
    for (const [cx, cy, w, h] of clouds) {
      drawUnifiedCloudSilhouette(
        ctx,
        cx,
        cy,
        w,
        h,
        '#4C6E94',
        UKIYO_PALETTE.ink,
        5,
        UKIYO_PALETTE.skyBottom
      );
    }
  } else {
    // One subtle foreground overcast mist band + single early spark
    drawUnifiedCloudSilhouette(
      ctx,
      -315,
      118 - drift * 0.5,
      145,
      64,
      '#355275',
      UKIYO_PALETTE.washi,
      3.5,
      UKIYO_PALETTE.skyBottom
    );
    ctx.strokeStyle = UKIYO_PALETTE.p2Gamboge;
    ctx.lineWidth = 3.8;
    ctx.beginPath();
    ctx.moveTo(222, -102);
    ctx.lineTo(240, -78);
    ctx.lineTo(228, -64);
    ctx.lineTo(248, -42);
    ctx.stroke();
  }
  ctx.restore();
}

/**
 * Variant C (Bristling Surge): Subtle dusk-slate rising mist behind dorsal crest.
 */
function drawAlertSurgeBackdrop(
  ctx: CanvasRenderingContext2D,
  tSec: number
): void {
  const drift = Math.sin(tSec * 4.2) * 6;
  drawUnifiedCloudSilhouette(
    ctx,
    -110,
    -134 + drift,
    210,
    92,
    '#526F94',
    UKIYO_PALETTE.ink,
    4.5,
    UKIYO_PALETTE.p2Gamboge
  );
  drawUnifiedCloudSilhouette(
    ctx,
    245,
    -96 - drift,
    180,
    82,
    '#526F94',
    UKIYO_PALETTE.ink,
    4.5,
    UKIYO_PALETTE.p2Gamboge
  );
}

function drawStormCloudRing(
  ctx: CanvasRenderingContext2D,
  tSec: number,
  layer: 'BACK' | 'FRONT'
): void {
  const pulse = Math.sin(tSec * 6.5) * 7;
  ctx.save();

  if (layer === 'BACK') {
    // Unified dramatic Japanese ink storm clouds framing behind the frenzied whale
    const backClouds: Array<[number, number, number, number]> = [
      [-405, -72 + pulse, 235, 118],
      [-115, -142 - pulse, 270, 124],
      [215, -108 + pulse, 255, 120],
      [395, -56 - pulse, 210, 108],
      [-340, 112 - pulse, 220, 102],
      [255, 102 + pulse, 225, 104],
    ];
    for (const [cx, cy, w, h] of backClouds) {
      drawUnifiedCloudSilhouette(
        ctx,
        cx,
        cy,
        w,
        h,
        UKIYO_PALETTE.stormSlate,
        UKIYO_PALETTE.ink,
        6,
        '#47638A'
      );
    }
  } else {
    // Crisp dark sumi-ink foreground cloud bands coiling tightly around flanks
    const frontClouds: Array<[number, number, number, number]> = [
      [-328, 112 + pulse * 0.6, 185, 84],
      [58, 114 - pulse * 0.6, 200, 88],
      [318, 66 + pulse * 0.5, 165, 76],
    ];
    for (const [cx, cy, w, h] of frontClouds) {
      drawUnifiedCloudSilhouette(
        ctx,
        cx,
        cy,
        w,
        h,
        UKIYO_PALETTE.ink,
        UKIYO_PALETTE.washi,
        4,
        UKIYO_PALETTE.p2Gamboge
      );
    }

    // Crisp gold woodblock lightning cracks snapping around the storm clouds
    ctx.strokeStyle = UKIYO_PALETTE.p2Gamboge;
    ctx.lineWidth = 4.5;
    ctx.lineJoin = 'miter';
    const bolts = [
      [[-395, -110], [-368, -80], [-382, -62], [-354, -34]],
      [[248, -96], [274, -68], [258, -50], [286, -20]],
    ];
    for (const pts of bolts) {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) {
        ctx.lineTo(pts[i][0], pts[i][1]);
      }
      ctx.stroke();
    }
  }

  ctx.restore();
}

/**
 * Renders a 1920x1080 Sky Ukiyo-e 3-State Style Confirmation Sheet showing all three
 * Cloud Whale HP tiers cleanly framed on Washi paper for Stage 4A art review.
 */
export function drawWhaleThreeStateShowcase(
  ctx: CanvasRenderingContext2D,
  timeMs: number,
  washiTexture: HTMLCanvasElement | null
): void {
  ctx.fillStyle = UKIYO_PALETTE.washi;
  ctx.fillRect(0, 0, 1920, 1080);

  // Outer woodblock print border
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 10;
  ctx.strokeRect(28, 28, 1864, 1024);
  ctx.lineWidth = 3;
  ctx.strokeRect(42, 42, 1836, 996);

  // Title cartouche
  ctx.fillStyle = UKIYO_PALETTE.ink;
  ctx.fillRect(62, 58, 1796, 86);
  ctx.fillStyle = UKIYO_PALETTE.washi;
  ctx.font = '900 38px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('STEAL THE SKY — CLOUD WHALE UKIYO-E STYLE CHECK (STAGE 4A)', 96, 113);

  // Hanko vermilion stamp seal (generous padding so letters never touch border)
  ctx.fillStyle = UKIYO_PALETTE.p1Vermilion;
  ctx.fillRect(1724, 68, 114, 66);
  ctx.strokeStyle = UKIYO_PALETTE.washi;
  ctx.lineWidth = 3;
  ctx.strokeRect(1730, 74, 102, 54);
  ctx.fillStyle = UKIYO_PALETTE.washi;
  ctx.font = '900 20px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('C9 SKY', 1781, 108);

  const panels: Array<{
    tier: WhaleVisualTier;
    title: string;
    hpTag: string;
    line1: string;
    line2: string;
    skyTop: string;
    skyBot: string;
    y: number;
  }> = [
    {
      tier: 'CALM',
      title: '1. CALM',
      hpTag: 'HP > 600',
      line1: '• Serene drift & half-closed eye',
      line2: '• Flowing whiskers & gentle tail',
      skyTop: UKIYO_PALETTE.skyTop,
      skyBot: UKIYO_PALETTE.skyBottom,
      y: 164,
    },
    {
      tier: 'ALERT',
      title: '2. ALERT',
      hpTag: '300 – 600 HP',
      line1: '• Wide-open focused ink eye',
      line2: '• Faster fin strokes & wind arcs',
      skyTop: '#165D8F',
      skyBot: '#77C0E3',
      y: 454,
    },
    {
      tier: 'FRENZIED',
      title: '3. FRENZIED',
      hpTag: 'HP ≤ 300  ·  FOG ZONE',
      line1: '• Crimson flush & furious eye',
      line2: '• Ink storm clouds & thrashing',
      skyTop: '#1B2D4F',
      skyBot: '#46648A',
      y: 744,
    },
  ];

  const panelX = 62;
  const panelW = 1796;
  const panelH = 272;

  for (const p of panels) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(panelX, p.y, panelW, panelH);
    ctx.clip();

    // Stepped mineral woodblock sky bands
    ctx.fillStyle = p.skyTop;
    ctx.fillRect(panelX, p.y, panelW, panelH * 0.42);
    ctx.fillStyle = p.skyBot;
    ctx.fillRect(panelX, p.y + panelH * 0.42, panelW, panelH * 0.34);
    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.fillRect(panelX, p.y + panelH * 0.76, panelW, panelH * 0.24);

    // Draw Cloud Whale at crisp 0.50 scale with generous headroom & fin clearance
    drawCloudWhale(ctx, {
      x: 1185,
      y: p.y + panelH * 0.54,
      scale: 0.5,
      tier: p.tier,
      timeMs,
    });

    // Left woodblock label cartouche (generous width, zero overflow)
    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.fillRect(panelX + 24, p.y + 24, 510, 224);
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 5;
    ctx.strokeRect(panelX + 24, p.y + 24, 510, 224);

    ctx.fillStyle =
      p.tier === 'FRENZIED'
        ? UKIYO_PALETTE.p1Vermilion
        : p.tier === 'ALERT'
          ? UKIYO_PALETTE.p2Gamboge
          : UKIYO_PALETTE.skyTop;
    ctx.fillRect(panelX + 24, p.y + 24, 18, 224);

    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.font = '900 34px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(p.title, panelX + 64, p.y + 80);

    ctx.fillStyle =
      p.tier === 'FRENZIED'
        ? UKIYO_PALETTE.p1Vermilion
        : UKIYO_PALETTE.skyTop;
    ctx.font = 'bold 25px monospace';
    ctx.fillText(p.hpTag, panelX + 64, p.y + 126);

    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.font = '21px Georgia, serif';
    ctx.fillText(p.line1, panelX + 64, p.y + 168);
    ctx.fillText(p.line2, panelX + 64, p.y + 204);

    ctx.restore();

    // Crisp outer frame for each panel
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 6;
    ctx.strokeRect(panelX, p.y, panelW, panelH);
  }

  // Offscreen cached Washi paper & woodblock baren grain texture via multiply
  if (washiTexture) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(washiTexture, 0, 0, 1920, 1080);
    ctx.restore();
  }
}

/**
 * Renders a 1920x1080 comparison sheet for the 3 ALERT (300-600 HP) transition variants (A, B, C),
 * with State 1 (CALM) and State 3 (FRENZIED) anchored at the top for immediate visual progression check.
 */
export function drawAlertVariantsShowcase(
  ctx: CanvasRenderingContext2D,
  timeMs: number,
  washiTexture: HTMLCanvasElement | null
): void {
  ctx.fillStyle = UKIYO_PALETTE.washi;
  ctx.fillRect(0, 0, 1920, 1080);

  // Outer woodblock print border
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 10;
  ctx.strokeRect(24, 24, 1872, 1032);
  ctx.lineWidth = 3;
  ctx.strokeRect(38, 38, 1844, 1004);

  // Top Header + Mini State 1 -> State 3 Reference Strip (height 210px)
  const refY = 52;
  const refH = 196;

  // Left Ref: State 1 (CALM)
  ctx.save();
  ctx.beginPath();
  ctx.rect(58, refY, 640, refH);
  ctx.clip();
  ctx.fillStyle = UKIYO_PALETTE.skyTop;
  ctx.fillRect(58, refY, 640, refH * 0.44);
  ctx.fillStyle = UKIYO_PALETTE.skyBottom;
  ctx.fillRect(58, refY + refH * 0.44, 640, refH * 0.34);
  ctx.fillStyle = UKIYO_PALETTE.washi;
  ctx.fillRect(58, refY + refH * 0.78, 640, refH * 0.22);
  drawCloudWhale(ctx, { x: 430, y: refY + refH * 0.56, scale: 0.34, tier: 'CALM', timeMs });
  ctx.fillStyle = UKIYO_PALETTE.ink;
  ctx.fillRect(72, refY + 14, 210, 44);
  ctx.fillStyle = UKIYO_PALETTE.washi;
  ctx.font = 'bold 20px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('1. CALM (>600)', 177, refY + 43);
  ctx.restore();
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 5;
  ctx.strokeRect(58, refY, 640, refH);

  // Center Bridge Title Box
  ctx.fillStyle = UKIYO_PALETTE.ink;
  ctx.fillRect(718, refY, 484, refH);
  ctx.strokeStyle = UKIYO_PALETTE.p2Gamboge;
  ctx.lineWidth = 4;
  ctx.strokeRect(728, refY + 10, 464, refH - 20);
  ctx.fillStyle = UKIYO_PALETTE.washi;
  ctx.font = '900 26px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText('ALERT STATE (300–600 HP)', 960, refY + 68);
  ctx.fillStyle = UKIYO_PALETTE.p2Gamboge;
  ctx.font = 'bold 18px monospace';
  ctx.fillText('1. CALM  ➜  [ A / B / C ]  ➜  3. FRENZIED', 960, refY + 112);
  ctx.fillStyle = UKIYO_PALETTE.skyBottom;
  ctx.font = '19px Georgia, serif';
  ctx.fillText('Choose the best visual bridge below', 960, refY + 156);

  // Right Ref: State 3 (FRENZIED)
  ctx.save();
  ctx.beginPath();
  ctx.rect(1222, refY, 640, refH);
  ctx.clip();
  ctx.fillStyle = '#1B2D4F';
  ctx.fillRect(1222, refY, 640, refH * 0.44);
  ctx.fillStyle = '#46648A';
  ctx.fillRect(1222, refY + refH * 0.44, 640, refH * 0.34);
  ctx.fillStyle = UKIYO_PALETTE.washi;
  ctx.fillRect(1222, refY + refH * 0.78, 640, refH * 0.22);
  drawCloudWhale(ctx, { x: 1595, y: refY + refH * 0.56, scale: 0.34, tier: 'FRENZIED', timeMs });
  ctx.fillStyle = UKIYO_PALETTE.p1Vermilion;
  ctx.fillRect(1236, refY + 14, 245, 44);
  ctx.fillStyle = UKIYO_PALETTE.washi;
  ctx.font = 'bold 20px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('3. FRENZIED (≤300)', 1358, refY + 43);
  ctx.restore();
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 5;
  ctx.strokeRect(1222, refY, 640, refH);

  // Three Large Variant Panels (A, B, C)
  const variants: Array<{
    code: AlertVariant;
    title: string;
    subtitle: string;
    line1: string;
    line2: string;
    accent: string;
    skyTop: string;
    skyBot: string;
    y: number;
  }> = [
    {
      code: 'A',
      title: 'VARIANT A — SUNSET FLUSH',
      subtitle: 'Color-Temperature Bridge',
      line1: '• Gamboge crest, tail tips & cheek blush',
      line2: '• Amber eye ring & dusk-warmed whiskers',
      accent: UKIYO_PALETTE.p2Gamboge,
      skyTop: '#1D6294',
      skyBot: '#87C2DD',
      y: 266,
    },
    {
      code: 'B',
      title: 'VARIANT B — GATHERING SQUALL',
      subtitle: 'Atmospheric Storm Bridge',
      line1: '• Slate storm clouds forming around body',
      line2: '• Overcast crest & first static sparks',
      accent: UKIYO_PALETTE.skyTop,
      skyTop: '#184A78',
      skyBot: '#6BA7CC',
      y: 524,
    },
    {
      code: 'C',
      title: 'VARIANT C — BRISTLING SURGE',
      subtitle: 'Body Heat + Kinetic Bridge',
      line1: '• Rising flank crimson + gold ridge seam',
      line2: '• Swollen crest, wind ribbons & dusk mist',
      accent: UKIYO_PALETTE.p1Vermilion,
      skyTop: '#1B5080',
      skyBot: '#76B2D4',
      y: 782,
    },
  ];

  const panelX = 58;
  const panelW = 1804;
  const panelH = 242;

  for (const v of variants) {
    ctx.save();
    ctx.beginPath();
    ctx.rect(panelX, v.y, panelW, panelH);
    ctx.clip();

    ctx.fillStyle = v.skyTop;
    ctx.fillRect(panelX, v.y, panelW, panelH * 0.42);
    ctx.fillStyle = v.skyBot;
    ctx.fillRect(panelX, v.y + panelH * 0.42, panelW, panelH * 0.34);
    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.fillRect(panelX, v.y + panelH * 0.76, panelW, panelH * 0.24);

    drawCloudWhale(ctx, {
      x: 1215,
      y: v.y + panelH * 0.55,
      scale: 0.46,
      tier: 'ALERT',
      alertVariant: v.code,
      timeMs,
    });

    // Left woodblock label card
    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.fillRect(panelX + 20, v.y + 18, 608, 206);
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 5;
    ctx.strokeRect(panelX + 20, v.y + 18, 608, 206);

    ctx.fillStyle = v.accent;
    ctx.fillRect(panelX + 20, v.y + 18, 20, 206);

    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.font = '900 26px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(v.title, panelX + 58, v.y + 68);

    ctx.fillStyle = v.accent === UKIYO_PALETTE.p2Gamboge ? '#A66F0A' : v.accent;
    ctx.font = 'bold 21px monospace';
    ctx.fillText(v.subtitle, panelX + 58, v.y + 106);

    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.font = '20px Georgia, serif';
    ctx.fillText(v.line1, panelX + 58, v.y + 148);
    ctx.fillText(v.line2, panelX + 58, v.y + 182);

    ctx.restore();

    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 6;
    ctx.strokeRect(panelX, v.y, panelW, panelH);
  }

  if (washiTexture) {
    ctx.save();
    ctx.globalCompositeOperation = 'multiply';
    ctx.drawImage(washiTexture, 0, 0, 1920, 1080);
    ctx.restore();
  }
}
