import type { GameConfig } from '../core/config';
import type { FisherSlot, PlayerId } from '../core/match';
import { UKIYO_PALETTE } from './whale';

export interface FisherDrawOptions {
  readonly slot: FisherSlot;
  readonly player: PlayerId;
  readonly x: number;
  readonly y: number;
  readonly nowMs: number;
  readonly config: GameConfig;
  readonly isAi: boolean;
  readonly aiLabel?: string;
  readonly sweatFlash01?: number; // >0 when BOTH_FAKE triggers comic sweat drops!
  readonly dragOffsetX?: number;
  /** Optional Verlet rope tip pose when the whale whisker yanks the fisherman across the sky */
  readonly dragPose?: { readonly x: number; readonly y: number; readonly angleRad: number } | null;
}

/**
 * Draws an original Sky Ukiyo-e Sky-Fisher (斗笠 kasa hat, 短褂 happi short coat, 長魚叉 long harpoon)
 * standing on a cloud-skiff prow.
 *
 * Silhouette readability guarantee (Section 5 & 9):
 * - IDLE: compact stance, harpoon held low across knees.
 * - RAISING (0..350ms, identical for real & fake): full body coils back, arms hoist 340px harpoon HIGH OVERHEAD.
 * - READY (350..1500ms): harpoon locked high with bold woodblock 4-point starburst TIP GLINT readable from 5m away.
 * - EXHAUSTED: slumped posture, dropped harpoon, ink dizzy spiral.
 */
export function drawUkiyoFisher(
  ctx: CanvasRenderingContext2D,
  opts: FisherDrawOptions
): void {
  const {
    slot,
    player,
    x,
    y,
    nowMs,
    config,
    isAi,
    aiLabel,
    sweatFlash01 = 0,
    dragOffsetX = 0,
    dragPose = null,
  } = opts;

  const isLeft = player === 0;
  const facing = isLeft ? 1 : -1;
  const primaryColor = isLeft ? UKIYO_PALETTE.p1Vermilion : UKIYO_PALETTE.p2Gamboge;
  const lapelColor = isLeft ? UKIYO_PALETTE.whaleBelly : UKIYO_PALETTE.whaleIndigo;

  // Compute exact raise ratio (0 = low rest, 1 = full overhead thrust)
  let raiseRatio = 0;
  let holdMs = 0;
  let isArmed = false;
  let fatigue01 = 0;

  if (
    (slot.state === 'RAISING' || slot.state === 'READY') &&
    slot.pressStartedAtMs !== null
  ) {
    holdMs = Math.max(0, nowMs - slot.pressStartedAtMs);
    // Ease-out cubic over exact raiseDurationMs (identical for real and fake!)
    const lin = Math.min(1, holdMs / Math.max(1, config.raiseDurationMs));
    raiseRatio = 1 - Math.pow(1 - lin, 3);
    isArmed = slot.state === 'READY';
    if (isArmed) {
      fatigue01 = Math.min(
        1,
        Math.max(
          0,
          (holdMs - config.raiseDurationMs) /
            Math.max(1, config.exhaustionDurationMs - config.raiseDurationMs)
        )
      );
    }
  }

  const idleBreath = Math.sin(nowMs * 0.0032 + player * 2.1) * 4;
  const strainShakeX = isArmed ? Math.sin(nowMs * 0.068) * 5.5 * fatigue01 : 0;
  const strainShakeY = isArmed ? Math.cos(nowMs * 0.082) * 3.5 * fatigue01 : 0;

  const isExhausted = slot.state === 'EXHAUSTED';
  const isDragged = slot.wasDragged;
  const isSpent = slot.state === 'SPENT';

  // 1. Draw stationary wooden sky-skiff prow beneath base position (doesn't fly away when fisher is dragged!)
  drawCloudSkiffDeck(ctx, x, y + 112, facing, primaryColor);

  ctx.save();
  if (isDragged && dragPose) {
    // Follow exact Verlet rope tip coordinates & tumble angle across the entire sky!
    ctx.translate(dragPose.x, dragPose.y);
    ctx.rotate(dragPose.angleRad * 0.45 + facing * 0.55);
  } else {
    ctx.translate(x + dragOffsetX + strainShakeX, y + idleBreath + strainShakeY);
    if (isDragged) {
      ctx.rotate(facing * 0.48);
      ctx.translate(0, -42);
    } else if (isExhausted) {
      ctx.translate(0, 18);
    }
  }

  // Flip horizontally for Player 2 so all body/harpoon geometry is authored once facing +X!
  ctx.scale(facing, 1);

  if (isSpent && !isDragged) {
    ctx.globalAlpha = 0.72;
  }

  const torsoLean = isExhausted ? 0.24 : -raiseRatio * 0.26;
  const hipY = 44;

  // 2. Wide Hakama Legs & Split-Toe Straw Sandals (grounded stance)
  drawLegsAndStance(ctx, hipY, isExhausted, isDragged);

  // 3. Upper Body Group (leans back powerfully when raising harpoon!)
  ctx.save();
  ctx.translate(0, hipY);
  ctx.rotate(torsoLean);

  // Back arm (supporting rear shaft of harpoon)
  const backShoulderX = -22;
  const backShoulderY = -74;

  // Harpoon kinematics in local upper-body coordinates:
  // IDLE: low horizontal-down across waist (angle +0.28 rad, pivot lower)
  // RAISED (1.0): hoisted HIGH OVERHEAD aimed forward-up toward whale (angle -0.44 rad, pivot high above kasa!)
  const harpoonPivotX = -18 + raiseRatio * 24;
  const harpoonPivotY = -36 - raiseRatio * 108 + (isExhausted ? 76 : 0);
  const harpoonAngle = isExhausted
    ? 0.56
    : 0.26 - raiseRatio * 0.72;

  const shaftBackLen = 110;
  const shaftFrontLen = 235;
  const backGripX = harpoonPivotX - Math.cos(harpoonAngle) * 52;
  const backGripY = harpoonPivotY - Math.sin(harpoonAngle) * 52;
  const frontGripX = harpoonPivotX + Math.cos(harpoonAngle) * 44;
  const frontGripY = harpoonPivotY + Math.sin(harpoonAngle) * 44;
  const tailX = harpoonPivotX - Math.cos(harpoonAngle) * shaftBackLen;
  const tailY = harpoonPivotY - Math.sin(harpoonAngle) * shaftBackLen;
  const tipX = harpoonPivotX + Math.cos(harpoonAngle) * shaftFrontLen;
  const tipY = harpoonPivotY + Math.sin(harpoonAngle) * shaftFrontLen;

  // Draw rear sleeve & arm gripping harpoon back
  drawSleeveArm(ctx, backShoulderX, backShoulderY, backGripX, backGripY, primaryColor, true);

  // Draw Torso (Happi Short Coat / 短褂 + Cream Collar + Obi Sash)
  drawHappiTorso(ctx, primaryColor, lapelColor, isExhausted);

  // Draw Head & Wide Woven Kasa Hat (斗笠)
  drawHeadAndKasa(ctx, raiseRatio, isExhausted, primaryColor, isAi);

  // Draw Long Woodblock Harpoon (長魚叉) — hidden only if already fired cleanly on kill (still shown if dragged!)
  if (slot.hasStrike || isDragged) {
    drawWoodblockHarpoon(ctx, {
      tailX,
      tailY,
      tipX,
      tipY,
      angle: harpoonAngle,
      isArmed,
      primaryColor,
      nowMs,
      fatigue01,
    });
  }

  // Draw Front Sleeve & Hand gripping harpoon shaft
  drawSleeveArm(ctx, 18, -72, frontGripX, frontGripY, primaryColor, false);

  // Comic Exhaustion Dizzy Spiral above Kasa hat
  if (isExhausted) {
    drawDizzySpiral(ctx, 14, -158, nowMs);
  }

  // Sweat drops on BOTH_FAKE or high arm fatigue (> 70% hold)
  if (sweatFlash01 > 0 || (isArmed && fatigue01 > 0.65)) {
    drawWoodblockSweatDrops(ctx, -46, -130, nowMs, Math.max(sweatFlash01, fatigue01));
  }

  ctx.restore(); // end upper body
  ctx.restore(); // end fisher root

  // 4. Crisp Grounded Status & Timing Bar directly under the cloud skiff (readable in gameplay)
  drawFisherStatusPlaque(ctx, {
    x,
    y: y + 146,
    slot,
    player,
    nowMs,
    config,
    primaryColor,
    isAi,
    aiLabel,
  });
}

function drawCloudSkiffDeck(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  facing: number,
  accentColor: string
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(facing, 1);

  // Timber sky-boat prow (curved Japanese wasen skiff bow riding the clouds!)
  ctx.beginPath();
  ctx.moveTo(-132, 18);
  ctx.lineTo(106, 18);
  ctx.bezierCurveTo(146, 16, 168, -6, 178, -28);
  ctx.lineTo(154, -22);
  ctx.bezierCurveTo(138, -2, 114, 0, 88, 0);
  ctx.lineTo(-132, 0);
  ctx.closePath();

  ctx.fillStyle = '#D6C3A0';
  ctx.fill();
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 6;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Accent lacquer stripe along gunwale
  ctx.fillStyle = accentColor;
  ctx.fillRect(-124, 3, 218, 8);

  // Cloud curl hugging beneath the boat prow
  ctx.fillStyle = UKIYO_PALETTE.washi;
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 5;
  ctx.beginPath();
  ctx.moveTo(-148, 30);
  ctx.bezierCurveTo(-152, 8, -110, 2, -82, 16);
  ctx.bezierCurveTo(-55, -2, 22, -2, 48, 16);
  ctx.bezierCurveTo(88, 2, 148, 10, 152, 30);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawLegsAndStance(
  ctx: CanvasRenderingContext2D,
  hipY: number,
  isExhausted: boolean,
  isDragged: boolean
): void {
  const kneeBend = isExhausted ? 12 : 0;

  ctx.save();
  ctx.fillStyle = UKIYO_PALETTE.whaleIndigo;
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 6.5;
  ctx.lineJoin = 'round';

  // Back leg (planted behind)
  ctx.beginPath();
  ctx.moveTo(-26, hipY - 6);
  ctx.lineTo(-48 - kneeBend, hipY + 34);
  ctx.lineTo(-56, hipY + 66);
  ctx.lineTo(-28, hipY + 66);
  ctx.lineTo(-14, hipY + 30);
  ctx.lineTo(0, hipY - 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Front leg (planted forward)
  ctx.beginPath();
  ctx.moveTo(4, hipY - 6);
  ctx.lineTo(44 + kneeBend, hipY + 30);
  ctx.lineTo(54, hipY + 66);
  ctx.lineTo(24, hipY + 66);
  ctx.lineTo(14, hipY + 34);
  ctx.lineTo(-12, hipY - 6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cream tabi socks + straw waraji sandals
  if (!isDragged) {
    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.fillRect(-62, hipY + 60, 38, 12);
    ctx.strokeRect(-62, hipY + 60, 38, 12);
    ctx.fillRect(22, hipY + 60, 42, 12);
    ctx.strokeRect(22, hipY + 60, 42, 12);
  }
  ctx.restore();
}

function drawHappiTorso(
  ctx: CanvasRenderingContext2D,
  primaryColor: string,
  lapelColor: string,
  isExhausted: boolean
): void {
  ctx.save();

  // Traditional Japanese short work coat (短褂 / happi)
  ctx.beginPath();
  ctx.moveTo(-36, -86);
  ctx.lineTo(34, -86);
  ctx.lineTo(44, 14);
  ctx.lineTo(-44, 14);
  ctx.closePath();
  ctx.fillStyle = isExhausted ? '#8A8478' : primaryColor;
  ctx.fill();
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 7;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Crisp crossed kimono lapel collar (V-neck)
  ctx.beginPath();
  ctx.moveTo(-16, -86);
  ctx.lineTo(10, -24);
  ctx.lineTo(24, -86);
  ctx.lineTo(10, -86);
  ctx.lineTo(4, -52);
  ctx.lineTo(-4, -86);
  ctx.closePath();
  ctx.fillStyle = lapelColor;
  ctx.fill();
  ctx.lineWidth = 4.5;
  ctx.stroke();

  // Bold indigo Obi waist sash + knot tail
  ctx.fillStyle = UKIYO_PALETTE.ink;
  ctx.fillRect(-43, -20, 86, 20);
  ctx.strokeStyle = UKIYO_PALETTE.washi;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.moveTo(-38, -10);
  ctx.lineTo(38, -10);
  ctx.stroke();

  ctx.restore();
}

function drawHeadAndKasa(
  ctx: CanvasRenderingContext2D,
  raiseRatio: number,
  isExhausted: boolean,
  primaryColor: string,
  isAi: boolean
): void {
  ctx.save();
  ctx.translate(2, -106);
  const headTilt = isExhausted ? 0.34 : -raiseRatio * 0.22;
  ctx.rotate(headTilt);

  // Face profile beneath hat shadow
  ctx.fillStyle = '#F2DFC0';
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 5.5;
  ctx.beginPath();
  ctx.arc(0, 4, 24, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Determined woodblock eye & jaw chin-strap
  ctx.fillStyle = UKIYO_PALETTE.ink;
  ctx.beginPath();
  ctx.arc(12, 4, 3.8, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = primaryColor;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-12, -4);
  ctx.quadraticCurveTo(-4, 24, 10, 22);
  ctx.stroke();

  // Wide Conical Woven Kasa Hat (斗笠 — iconic 5m-readable silhouette!)
  ctx.beginPath();
  ctx.moveTo(-78, -2);
  ctx.quadraticCurveTo(-18, -32, 0, -52);
  ctx.quadraticCurveTo(22, -32, 82, -2);
  ctx.quadraticCurveTo(2, 10, -78, -2);
  ctx.closePath();

  ctx.fillStyle = isAi ? '#324B73' : '#EFE3C4';
  ctx.fill();
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 7;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Bamboo weave ribs + crest band on Kasa
  ctx.strokeStyle = isAi ? UKIYO_PALETTE.skyBottom : UKIYO_PALETTE.ink;
  ctx.lineWidth = 2.6;
  for (const bx of [-44, -18, 12, 42]) {
    ctx.beginPath();
    ctx.moveTo(0, -48);
    ctx.lineTo(bx, 0);
    ctx.stroke();
  }

  // Player color crown knot at peak of Kasa
  ctx.fillStyle = primaryColor;
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(0, -48, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawSleeveArm(
  ctx: CanvasRenderingContext2D,
  sx: number,
  sy: number,
  gx: number,
  gy: number,
  primaryColor: string,
  isBack: boolean
): void {
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Wide happi sleeve silhouette
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = isBack ? 28 : 32;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(gx, gy);
  ctx.stroke();

  ctx.strokeStyle = isBack ? '#23385E' : primaryColor;
  ctx.lineWidth = isBack ? 16 : 20;
  ctx.beginPath();
  ctx.moveTo(sx, sy);
  ctx.lineTo(gx, gy);
  ctx.stroke();

  // Hand gripping harpoon shaft
  ctx.fillStyle = '#F2DFC0';
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.arc(gx, gy, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawWoodblockHarpoon(
  ctx: CanvasRenderingContext2D,
  params: {
    tailX: number;
    tailY: number;
    tipX: number;
    tipY: number;
    angle: number;
    isArmed: boolean;
    primaryColor: string;
    nowMs: number;
    fatigue01: number;
  }
): void {
  const { tailX, tailY, tipX, tipY, angle, isArmed, primaryColor, nowMs } = params;

  ctx.save();

  // Coiled trailing hemp rope near harpoon butt
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 5.5;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(tailX, tailY);
  ctx.bezierCurveTo(tailX - 24, tailY + 34, tailX + 12, tailY + 62, tailX - 26, tailY + 86);
  ctx.stroke();
  ctx.strokeStyle = UKIYO_PALETTE.whaleBelly;
  ctx.lineWidth = 2.5;
  ctx.stroke();

  // Long bamboo/lacquered harpoon shaft (high contrast from 5m away!)
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 17;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(tailX, tailY);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  ctx.strokeStyle = '#C99B58';
  ctx.lineWidth = 7.5;
  ctx.beginPath();
  ctx.moveTo(tailX, tailY);
  ctx.lineTo(tipX, tipY);
  ctx.stroke();

  // Barbed woodblock iron harpoon spearhead
  ctx.save();
  ctx.translate(tipX, tipY);
  ctx.rotate(angle);

  ctx.beginPath();
  ctx.moveTo(46, 0);
  ctx.lineTo(-10, -21);
  ctx.lineTo(0, -7);
  ctx.lineTo(-18, -7);
  ctx.lineTo(-18, 7);
  ctx.lineTo(0, 7);
  ctx.lineTo(-10, 21);
  ctx.closePath();

  ctx.fillStyle = isArmed ? UKIYO_PALETTE.washi : '#CBD5E1';
  ctx.fill();
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 5.5;
  ctx.lineJoin = 'miter';
  ctx.stroke();

  // Red/Gamboge silk tassel tied right behind spearhead
  ctx.fillStyle = primaryColor;
  ctx.beginPath();
  ctx.moveTo(-18, 4);
  ctx.lineTo(-42, 22);
  ctx.lineTo(-28, 30);
  ctx.lineTo(-10, 8);
  ctx.closePath();
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.stroke();

  // UNMISTAKABLE 350ms ARMED TIP GLINT! (Bold crisp woodblock 4-point starburst — zero neon glow!)
  if (isArmed) {
    const pulse = 1 + Math.sin(nowMs * 0.036) * 0.22;
    const outerR = 46 * pulse;
    const innerR = 11 * pulse;
    ctx.save();
    ctx.translate(22, 0);
    ctx.rotate(Math.sin(nowMs * 0.01) * 0.25);

    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const r = i % 2 === 0 ? outerR : innerR;
      const px = Math.cos(a) * r;
      const py = Math.sin(a) * r;
      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }
    ctx.closePath();
    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.fill();
    ctx.strokeStyle = primaryColor;
    ctx.lineWidth = 5;
    ctx.stroke();

    // Inner gamboge diamond core
    ctx.fillStyle = UKIYO_PALETTE.p2Gamboge;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  ctx.restore();
  ctx.restore();
}

function drawDizzySpiral(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  nowMs: number
): void {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(nowMs * 0.01);
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 4;
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (let i = 0; i < 24; i++) {
    const t = i * 0.35;
    const r = 3 + i * 0.85;
    const px = Math.cos(t) * r;
    const py = Math.sin(t) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.stroke();
  ctx.restore();
}

function drawWoodblockSweatDrops(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  nowMs: number,
  intensity01: number
): void {
  const dropOffset = ((nowMs * 0.08) % 18) * intensity01;
  ctx.save();
  ctx.fillStyle = UKIYO_PALETTE.skyBottom;
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 3.5;

  const drops: Array<[number, number, number]> = [
    [x, y + dropOffset, 1],
    [x - 24, y + 14 + dropOffset * 0.7, 0.78],
  ];
  for (const [dx, dy, s] of drops) {
    ctx.save();
    ctx.translate(dx, dy);
    ctx.scale(s, s);
    ctx.beginPath();
    ctx.moveTo(0, -14);
    ctx.bezierCurveTo(10, -2, 11, 10, 0, 14);
    ctx.bezierCurveTo(-11, 10, -10, -2, 0, -14);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();
  }
  ctx.restore();
}

function drawFisherStatusPlaque(
  ctx: CanvasRenderingContext2D,
  params: {
    x: number;
    y: number;
    slot: FisherSlot;
    player: PlayerId;
    nowMs: number;
    config: GameConfig;
    primaryColor: string;
    isAi: boolean;
    aiLabel?: string;
  }
): void {
  const { x, y, slot, player, nowMs, config, primaryColor, isAi, aiLabel } = params;
  const w = 232;
  const h = 58;
  const left = x - w / 2;

  ctx.save();
  ctx.fillStyle = UKIYO_PALETTE.washi;
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 4.5;
  ctx.fillRect(left, y, w, h);
  ctx.strokeRect(left, y, w, h);

  // Color side stripe
  ctx.fillStyle = primaryColor;
  ctx.fillRect(left, y, 12, h);

  // Player tag
  ctx.fillStyle = UKIYO_PALETTE.ink;
  ctx.font = '900 18px monospace';
  ctx.textAlign = 'left';
  const tag = isAi
    ? `STORM (${aiLabel ?? 'AI'})`
    : player === 0
      ? 'P1 [F]'
      : 'P2 [J]';
  ctx.fillText(tag, left + 22, y + 23);

  // Harpoon ammo badge (right side of top line)
  ctx.textAlign = 'right';
  ctx.fillStyle = slot.hasStrike ? primaryColor : '#7A746A';
  ctx.font = 'bold 16px monospace';
  ctx.fillText(slot.hasStrike ? '▲ 1 STRIKE' : '✕ SPENT', left + w - 12, y + 23);

  // Bottom dynamic meter (raise progress / fatigue countdown / cooldown / stun)
  const barX = left + 22;
  const barY = y + 32;
  const barW = w - 34;
  const barH = 16;

  ctx.fillStyle = '#E4D8BD';
  ctx.fillRect(barX, barY, barW, barH);
  ctx.strokeStyle = UKIYO_PALETTE.ink;
  ctx.lineWidth = 2.5;
  ctx.strokeRect(barX, barY, barW, barH);

  let frac = 0;
  let barColor: string = primaryColor;
  let stateText = 'READY';

  if (slot.state === 'RAISING' && slot.pressStartedAtMs !== null) {
    frac = Math.min(1, (nowMs - slot.pressStartedAtMs) / config.raiseDurationMs);
    barColor = UKIYO_PALETTE.skyTop;
    stateText = 'RAISING';
  } else if (slot.state === 'READY' && slot.pressStartedAtMs !== null) {
    const afterReady = nowMs - slot.pressStartedAtMs - config.raiseDurationMs;
    const win = Math.max(1, config.exhaustionDurationMs - config.raiseDurationMs);
    frac = Math.max(0, 1 - afterReady / win);
    barColor = frac < 0.28 ? UKIYO_PALETTE.frenzyCrimson : primaryColor;
    stateText = 'ARMED — RELEASE!';
  } else if (slot.state === 'FAKE_COOLDOWN' && slot.recoveryEndsAtMs !== null) {
    frac = Math.max(0, (slot.recoveryEndsAtMs - nowMs) / config.fakeCooldownMs);
    barColor = UKIYO_PALETTE.ink;
    stateText = 'FAKE CD';
  } else if (slot.state === 'EXHAUSTED' && slot.recoveryEndsAtMs !== null) {
    frac = Math.max(0, (slot.recoveryEndsAtMs - nowMs) / config.exhaustionStunMs);
    barColor = UKIYO_PALETTE.frenzyCrimson;
    stateText = 'EXHAUSTED';
  } else if (slot.state === 'SPENT') {
    stateText = slot.wasDragged ? 'DRAGGED!' : 'STRUCK';
  } else {
    stateText = isAi ? 'WATCHING...' : 'HOLD TO RAISE';
  }

  if (frac > 0) {
    ctx.fillStyle = barColor;
    ctx.fillRect(barX + 1.5, barY + 1.5, (barW - 3) * frac, barH - 3);
  }

  ctx.fillStyle = frac > 0.55 ? UKIYO_PALETTE.washi : UKIYO_PALETTE.ink;
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'center';
  ctx.fillText(stateText, barX + barW / 2, barY + 12.5);

  ctx.restore();
}
