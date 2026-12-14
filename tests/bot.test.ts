import { describe, expect, it } from 'vitest';
import {
  BOT_PROFILES,
  buildBotObservation,
  createBotBrain,
  stepBot,
  type BotArchetype,
} from '../src/core/bot';
import { DEFAULT_CONFIG } from '../src/core/config';
import type { HpCurve } from '../src/core/hpCurve';
import { createRound, stepRound } from '../src/core/match';
import { simulateBotMatch } from '../src/core/simulation';

function makeCurve(
  events: Array<{ timeMs: number; damage: number; kind?: 'NORMAL' | 'BIG' | 'FAKE_CALM' }>
): HpCurve {
  const mapped = events.map((ev, idx) => {
    const kind = ev.kind ?? 'NORMAL';
    return {
      id: idx,
      kind,
      timeMs: ev.timeMs,
      damage: ev.damage,
      telegraphAtMs: kind === 'BIG' ? Math.max(0, ev.timeMs - 400) : null,
    };
  });
  return {
    seed: 1,
    events: mapped,
    naturalDeathMs: mapped.length > 0 ? mapped[mapped.length - 1].timeMs : 10000,
  };
}

describe('Storm Keeper Bot (fairness, determinism, difficulties)', () => {
  it('enforces human reaction delay bounds [220, 450] ms across all profiles', () => {
    for (const profile of Object.values(BOT_PROFILES)) {
      expect(profile.reactionMinMs).toBeGreaterThanOrEqual(220);
      expect(profile.reactionMaxMs).toBeLessThanOrEqual(450);
      expect(profile.reactionMinMs).toBeLessThanOrEqual(profile.reactionMaxMs);
    }
  });

  it('NEVER peeks hidden whale HP during fog (identical public observations -> identical bot outputs)', () => {
    // Two rounds with DIFFERENT hidden HP inside fog (220 HP vs 60 HP),
    // but identical public lightning pulse timestamps and types!
    const curveA = makeCurve([
      { timeMs: 1000, damage: 700 }, // 300 HP -> enters fog!
      { timeMs: 2000, damage: 80 },  // hidden real HP = 220
      { timeMs: 9000, damage: 400 },
    ]);
    const curveB = makeCurve([
      { timeMs: 1000, damage: 700 }, // 300 HP -> enters fog!
      { timeMs: 2000, damage: 240 }, // hidden real HP = 60 (deep in kill zone!)
      { timeMs: 9000, damage: 400 },
    ]);

    let roundA = createRound({
      roundNumber: 1,
      seed: 10,
      startTimeMs: 0,
      config: DEFAULT_CONFIG,
      customCurve: curveA,
    });
    let roundB = createRound({
      roundNumber: 1,
      seed: 10,
      startTimeMs: 0,
      config: DEFAULT_CONFIG,
      customCurve: curveB,
    });

    let brainA = createBotBrain({
      player: 1,
      archetype: 'TYPHOON',
      seed: 555,
      roundNumber: 1,
      config: DEFAULT_CONFIG,
    });
    let brainB = createBotBrain({
      player: 1,
      archetype: 'TYPHOON',
      seed: 555,
      roundNumber: 1,
      config: DEFAULT_CONFIG,
    });

    // Step both rounds identically up to 3200 ms (both inside fog, different real HP!)
    const inputsA: unknown[] = [];
    const inputsB: unknown[] = [];

    for (let t = 20; t <= 3200; t += 20) {
      const obsA = buildBotObservation(roundA, t, DEFAULT_CONFIG);
      const obsB = buildBotObservation(roundB, t, DEFAULT_CONFIG);

      // Confirm real HP actually diverged after 2000 ms while visibleHp is null in both
      if (t >= 2020 && roundA.status === 'ACTIVE' && roundB.status === 'ACTIVE') {
        expect(roundA.whaleHp).not.toBe(roundB.whaleHp);
        expect(obsA.publicView.visibleHp).toBeNull();
        expect(obsB.publicView.visibleHp).toBeNull();
      }

      const stepA = stepBot(brainA, obsA, DEFAULT_CONFIG);
      const stepB = stepBot(brainB, obsB, DEFAULT_CONFIG);
      brainA = stepA.brain;
      brainB = stepB.brain;

      // Until an actual strike ends roundB (revealing outcome publicly), bot inputs must be 100% identical!
      if (roundA.status === 'ACTIVE' && roundB.status === 'ACTIVE') {
        expect(stepA.inputs).toEqual(stepB.inputs);
      }

      inputsA.push(...stepA.inputs);
      inputsB.push(...stepB.inputs);

      roundA = stepRound(roundA, stepA.inputs, t, DEFAULT_CONFIG);
      roundB = stepRound(roundB, stepB.inputs, t, DEFAULT_CONFIG);
      if (roundA.status !== 'ACTIVE' || roundB.status !== 'ACTIVE') break;
    }

    // Both bots must have attempted the exact same initial press/release decisions
    expect(inputsA[0]).toEqual(inputsB[0]);
  });

  it('is strictly deterministic for identical seeds and archetypes', () => {
    const m1 = simulateBotMatch({
      p0Archetype: 'GALE',
      p1Archetype: 'TYPHOON',
      matchSeed: 202601,
      config: DEFAULT_CONFIG,
    });
    const m2 = simulateBotMatch({
      p0Archetype: 'GALE',
      p1Archetype: 'TYPHOON',
      matchSeed: 202601,
      config: DEFAULT_CONFIG,
    });

    expect(m1).toEqual(m2);
  });

  it('scales difficulty cleanly: Typhoon fakes more and beats Drizzle over a 100-match sample', () => {
    let typhoonWins = 0;
    let typhoonFakes = 0;
    let drizzleFakes = 0;

    for (let i = 0; i < 100; i++) {
      const swap = i % 2 === 1;
      const res = simulateBotMatch({
        p0Archetype: swap ? 'DRIZZLE' : 'TYPHOON',
        p1Archetype: swap ? 'TYPHOON' : 'DRIZZLE',
        matchSeed: 10000 + i * 7919,
        config: DEFAULT_CONFIG,
      });

      const tWon = swap ? res.winner === 1 : res.winner === 0;
      if (tWon) typhoonWins += 1;
      typhoonFakes += swap ? res.p1Fakes : res.p0Fakes;
      drizzleFakes += swap ? res.p0Fakes : res.p1Fakes;
    }

    expect(typhoonWins).toBeGreaterThan(55);
    expect(typhoonFakes).toBeGreaterThan(drizzleFakes);
  });

  it('supports all 5 strategy archetypes without throwing or stalling', () => {
    const archetypes: BotArchetype[] = [
      'EARLY_RUSH',
      'PATIENT_WAIT',
      'SHARP_145',
      'FAKER_BAITER',
      'REACTIVE_COUNTER',
    ];
    for (let i = 0; i < archetypes.length; i++) {
      const res = simulateBotMatch({
        p0Archetype: archetypes[i],
        p1Archetype: archetypes[(i + 1) % archetypes.length],
        matchSeed: 700 + i,
        config: DEFAULT_CONFIG,
      });
      expect(res.winner).not.toBeNull();
      expect(res.roundsPlayed).toBeGreaterThanOrEqual(3);
    }
  });
});
