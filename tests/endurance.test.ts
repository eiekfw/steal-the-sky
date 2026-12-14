import { describe, expect, it } from 'vitest';
import type { BotArchetype } from '../src/core/bot';
import { DEFAULT_CONFIG } from '../src/core/config';
import { simulateBotMatch } from '../src/core/simulation';
import {
  createWhiskerDragRope,
  getDraggedFisherPose,
  stepWhiskerDragRope,
} from '../src/render/verlet';

describe('Stage 5 Endurance & Physics Stability', () => {
  it('completes 25 consecutive full matches across all matchups with zero errors or stalls', () => {
    const roster: BotArchetype[] = [
      'DRIZZLE',
      'GALE',
      'TYPHOON',
      'EARLY_RUSH',
      'PATIENT_WAIT',
      'SHARP_145',
      'FAKER_BAITER',
      'REACTIVE_COUNTER',
    ];

    let totalRounds = 0;

    for (let i = 0; i < 25; i++) {
      const p0 = roster[i % roster.length];
      const p1 = roster[(i * 3 + 1) % roster.length];
      const summary = simulateBotMatch({
        p0Archetype: p0,
        p1Archetype: p1,
        matchSeed: 2026000 + i * 104729,
        config: DEFAULT_CONFIG,
      });

      expect(summary.winner === 0 || summary.winner === 1).toBe(true);
      expect(summary.roundsPlayed).toBeGreaterThanOrEqual(3);
      expect(summary.roundsPlayed).toBeLessThanOrEqual(15);
      totalRounds += summary.roundsPlayed;
    }

    expect(totalRounds).toBeGreaterThan(80);
  });

  it('steps Verlet whisker-drag rope stably across 2,000 frames with zero NaN/Infinity', () => {
    for (const player of [0, 1] as const) {
      const rope = createWhiskerDragRope({
        player,
        anchorX: 565,
        anchorY: 545,
        fisherX: player === 0 ? 265 : 1655,
        fisherY: 740,
        startedAtMs: 0,
      });

      const startPose = getDraggedFisherPose(rope);

      for (let frame = 1; frame <= 2000; frame++) {
        stepWhiskerDragRope(rope, 565, 545, 16, frame * 16);
        for (const node of rope.nodes) {
          expect(Number.isFinite(node.x)).toBe(true);
          expect(Number.isFinite(node.y)).toBe(true);
        }
      }

      const endPose = getDraggedFisherPose(rope);
      expect(Number.isFinite(endPose.x)).toBe(true);
      expect(Number.isFinite(endPose.y)).toBe(true);
      expect(Number.isFinite(endPose.angleRad)).toBe(true);
      // Confirm fisher actually got swept across the sky in pullDir!
      if (player === 0) {
        expect(endPose.x).toBeGreaterThan(startPose.x + 300);
      } else {
        expect(endPose.x).toBeLessThan(startPose.x - 300);
      }
    }
  });
});
