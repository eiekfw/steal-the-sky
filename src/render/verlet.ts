export interface VerletNode {
  x: number;
  y: number;
  oldX: number;
  oldY: number;
}

export interface WhiskerDragRope {
  readonly player: 0 | 1;
  readonly nodes: VerletNode[];
  readonly segmentLength: number;
  readonly startedAtMs: number;
  /** Current velocity impulse sweeping the trapped fisher across the sky */
  pullDir: 1 | -1;
}

/**
 * Creates a 12-node Verlet rope anchored at the Cloud Whale's snout whisker root
 * and extending out to the unlucky fisherman who struck too early.
 */
export function createWhiskerDragRope(params: {
  player: 0 | 1;
  anchorX: number;
  anchorY: number;
  fisherX: number;
  fisherY: number;
  startedAtMs: number;
  nodeCount?: number;
}): WhiskerDragRope {
  const {
    player,
    anchorX,
    anchorY,
    fisherX,
    fisherY,
    startedAtMs,
    nodeCount = 12,
  } = params;

  const nodes: VerletNode[] = [];
  const totalDist = Math.max(120, Math.hypot(fisherX - anchorX, fisherY - anchorY));
  const segmentLength = totalDist / (nodeCount - 1);

  for (let i = 0; i < nodeCount; i++) {
    const t = i / (nodeCount - 1);
    const x = anchorX + (fisherX - anchorX) * t;
    const y = anchorY + (fisherY - anchorY) * t;
    nodes.push({ x, y, oldX: x, oldY: y });
  }

  return {
    player,
    nodes,
    segmentLength,
    startedAtMs,
    // P1 (left) gets whipped dramatically across to the right (+1); P2 (right) whipped across to the left (-1)
    pullDir: player === 0 ? 1 : -1,
  };
}

/**
 * Advances the Verlet whisker rope by `dtMs` with gravity, sky-wind whip,
 * and 6 iterations of distance-constraint relaxation.
 * Guaranteed NaN-free and bounded for arbitrary frame rates.
 */
export function stepWhiskerDragRope(
  rope: WhiskerDragRope,
  anchorX: number,
  anchorY: number,
  dtMs: number,
  elapsedMs: number
): void {
  const dtSec = Math.min(0.05, Math.max(0.001, dtMs * 0.001));
  const dtSq = dtSec * dtSec;
  const damping = 0.965;

  const nodes = rope.nodes;
  const lastIdx = nodes.length - 1;

  // Dynamic whale-whip wave sweeping the anchored whisker across the whole screen
  const whipSweepX = rope.pullDir * Math.min(1380, elapsedMs * 1.15);
  const whipLiftY = -Math.sin(Math.min(Math.PI, elapsedMs * 0.0032)) * 220;

  // 1. Pin root node to whale's whisker anchor (moving powerfully with the whip!)
  nodes[0].x = anchorX + whipSweepX * 0.32;
  nodes[0].y = anchorY + whipLiftY * 0.35;
  nodes[0].oldX = nodes[0].x;
  nodes[0].oldY = nodes[0].y;

  // 2. Verlet integration for interior & fisher-tip nodes
  for (let i = 1; i < nodes.length; i++) {
    const n = nodes[i];
    const vx = (n.x - n.oldX) * damping;
    const vy = (n.y - n.oldY) * damping;

    n.oldX = n.x;
    n.oldY = n.y;

    // Tip (trapped fisherman) experiences strong horizontal yank + dramatic sky-arc bounce
    const isTip = i === lastIdx;
    const windAx = rope.pullDir * (isTip ? 3200 : 1250);
    const waveAy =
      (isTip ? -720 : 480) + Math.sin(elapsedMs * 0.016 + i * 0.55) * 950;

    n.x += vx + windAx * dtSq;
    n.y += vy + waveAy * dtSq;
  }

  // 3. Relax segment length constraints (6 iterations = crisp taut whisker rope)
  const targetLen = Math.max(22, rope.segmentLength * Math.max(0.55, 1 - elapsedMs * 0.00025));
  for (let iter = 0; iter < 6; iter++) {
    nodes[0].x = anchorX + whipSweepX * 0.32;
    nodes[0].y = anchorY + whipLiftY * 0.35;

    for (let i = 0; i < lastIdx; i++) {
      const a = nodes[i];
      const b = nodes[i + 1];
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const dist = Math.hypot(dx, dy) || 0.0001;
      const diff = (dist - targetLen) / dist;

      if (i === 0) {
        b.x -= dx * diff;
        b.y -= dy * diff;
      } else {
        const half = diff * 0.5;
        a.x += dx * half;
        a.y += dy * half;
        b.x -= dx * half;
        b.y -= dy * half;
      }
    }
  }
}

/**
 * Returns the tip position and swing angle where the trapped fisherman is dragged!
 */
export function getDraggedFisherPose(rope: WhiskerDragRope): {
  x: number;
  y: number;
  angleRad: number;
} {
  const n = rope.nodes.length;
  const tip = rope.nodes[n - 1];
  const prev = rope.nodes[Math.max(0, n - 2)];
  return {
    x: tip.x,
    y: tip.y,
    angleRad: Math.atan2(tip.y - prev.y, tip.x - prev.x),
  };
}

/**
 * Renders the taut calligraphy Verlet whale whisker coiling around and dragging the fisherman!
 */
export function drawVerletWhiskerRope(
  ctx: CanvasRenderingContext2D,
  rope: WhiskerDragRope,
  inkColor: string,
  coreColor: string
): void {
  const nodes = rope.nodes;
  if (nodes.length < 2) return;

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const traceCurve = () => {
    ctx.beginPath();
    ctx.moveTo(nodes[0].x, nodes[0].y);
    for (let i = 1; i < nodes.length - 1; i++) {
      const midX = (nodes[i].x + nodes[i + 1].x) * 0.5;
      const midY = (nodes[i].y + nodes[i + 1].y) * 0.5;
      ctx.quadraticCurveTo(nodes[i].x, nodes[i].y, midX, midY);
    }
    const last = nodes[nodes.length - 1];
    ctx.lineTo(last.x, last.y);
  };

  // Outer bold sumi-ink whisker contour
  traceCurve();
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = 18;
  ctx.stroke();

  // Inner luminous cream/gold calligraphy ribbon core
  traceCurve();
  ctx.strokeStyle = coreColor;
  ctx.lineWidth = 8;
  ctx.stroke();

  // Coiled wrap knot around the fisherman's waist at the tip
  const tip = nodes[nodes.length - 1];
  ctx.strokeStyle = inkColor;
  ctx.lineWidth = 6;
  ctx.beginPath();
  ctx.ellipse(tip.x, tip.y, 26, 16, 0.3, 0, Math.PI * 2);
  ctx.stroke();
  ctx.strokeStyle = coreColor;
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.restore();
}
