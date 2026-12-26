import { describe, expect, it } from 'vitest';
import { createConfig, DEFAULT_CONFIG } from '../src/core/config';
import type { HpCurve } from '../src/core/hpCurve';
import {
  clearActiveHolds,
  createMatch,
  createRound,
  getPublicRoundView,
  getWhaleVisualTier,
  startNextRound,
  stepMatch,
  stepRound,
  type PlayerInputEvent,
} from '../src/core/match';

/**
 * Helper to construct controlled deterministic curves for exact HP boundary testing.
 */
function makeCurve(events: Array<{ timeMs: number; damage: number; kind?: 'NORMAL' | 'BIG' | 'FAKE_CALM' }>): HpCurve {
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

describe('STEAL THE SKY core match & round rules', () => {
  describe('exact HP kill/miss boundaries (150 HP vs 151 HP)', () => {
    it('kills cleanly at exact 150 HP and awards PERFECT STEAL', () => {
      const curve = makeCurve([
        { timeMs: 1000, damage: 850 }, // Whale drops to exact 150 HP
        { timeMs: 9000, damage: 200 },
      ]);
      const round = createRound({
        roundNumber: 1,
        seed: 1,
        startTimeMs: 0,
        config: DEFAULT_CONFIG,
        customCurve: curve,
      });

      const inputs: PlayerInputEvent[] = [
        { player: 0, type: 'PRESS', timestampMs: 1200 },
        { player: 0, type: 'RELEASE', timestampMs: 1600 }, // 400ms hold -> valid strike
      ];
      const next = stepRound(round, inputs, 2000, DEFAULT_CONFIG);

      expect(next.status).toBe('ENDED');
      expect(next.whaleHp).toBe(0);
      expect(next.outcome?.kind).toBe('KILL');
      expect(next.outcome?.winner).toBe(0);
      expect(next.outcome?.whaleHpAtResolution).toBe(150);
      expect(next.outcome?.headline).toBe('PERFECT STEAL');
      expect(next.outcome?.shortByHp).toBeNull();
      expect(next.players[0].hasStrike).toBe(false);
      expect(next.players[0].state).toBe('SPENT');
    });

    it('misses at exact 151 HP (SHORT BY 1 HP), deals 150 dmg leaving 1 HP, and lets opponent steal', () => {
      const curve = makeCurve([
        { timeMs: 1000, damage: 849 }, // Whale drops to exact 151 HP
        { timeMs: 9000, damage: 200 },
      ]);
      const round = createRound({
        roundNumber: 1,
        seed: 1,
        startTimeMs: 0,
        config: DEFAULT_CONFIG,
        customCurve: curve,
      });

      // P0 strikes at 151 HP -> misses by 1 HP, leaves whale at 1 HP, P0 is dragged
      const afterMiss = stepRound(
        round,
        [
          { player: 0, type: 'PRESS', timestampMs: 1200 },
          { player: 0, type: 'RELEASE', timestampMs: 1600 },
        ],
        1700,
        DEFAULT_CONFIG
      );

      expect(afterMiss.status).toBe('ACTIVE');
      expect(afterMiss.whaleHp).toBe(1);
      expect(afterMiss.players[0].state).toBe('SPENT');
      expect(afterMiss.players[0].hasStrike).toBe(false);
      expect(afterMiss.players[0].wasDragged).toBe(true);
      const missLog = afterMiss.log.find((e) => e.type === 'STRIKE_MISS');
      expect(missLog).toMatchObject({
        type: 'STRIKE_MISS',
        player: 0,
        hpBefore: 151,
        hpAfter: 1,
        shortByHp: 1,
      });

      // P1 capitalizes on the 1 HP whale and wins!
      const afterSteal = stepRound(
        afterMiss,
        [
          { player: 1, type: 'PRESS', timestampMs: 1800 },
          { player: 1, type: 'RELEASE', timestampMs: 2200 },
        ],
        2300,
        DEFAULT_CONFIG
      );

      expect(afterSteal.status).toBe('ENDED');
      expect(afterSteal.outcome?.kind).toBe('KILL');
      expect(afterSteal.outcome?.winner).toBe(1);
      expect(afterSteal.outcome?.whaleHpAtResolution).toBe(1);
      expect(afterSteal.outcome?.draggedPlayers).toEqual([0]);
    });
  });

  describe('one-button timing boundaries (350 ms raise, 1500 ms exhaustion)', () => {
    it('treats 349 ms hold as FAKE with 400 ms cooldown while preserving strike', () => {
      const curve = makeCurve([{ timeMs: 9000, damage: 1000 }]);
      const round = createRound({
        roundNumber: 1,
        seed: 1,
        startTimeMs: 0,
        config: DEFAULT_CONFIG,
        customCurve: curve,
      });

      // Hold 349 ms -> FAKE
      const afterFake = stepRound(
        round,
        [
          { player: 0, type: 'PRESS', timestampMs: 1000 },
          { player: 0, type: 'RELEASE', timestampMs: 1349 },
        ],
        1350,
        DEFAULT_CONFIG
      );

      expect(afterFake.players[0].state).toBe('FAKE_COOLDOWN');
      expect(afterFake.players[0].hasStrike).toBe(true);
      expect(afterFake.players[0].fakeCount).toBe(1);
      expect(afterFake.players[0].recoveryEndsAtMs).toBe(1749);
      expect(afterFake.whaleHp).toBe(1000);
      expect(afterFake.log.some((e) => e.type === 'TIP_GLINT')).toBe(false);
      expect(afterFake.log.some((e) => e.type === 'FAKE')).toBe(true);

      // Press during cooldown (at 1748 ms) is ignored
      const duringCd = stepRound(
        afterFake,
        [{ player: 0, type: 'PRESS', timestampMs: 1748 }],
        1748,
        DEFAULT_CONFIG
      );
      expect(duringCd.players[0].state).toBe('FAKE_COOLDOWN');

      // Press at exact cooldown end (1749 ms) succeeds
      const afterCd = stepRound(
        duringCd,
        [{ player: 0, type: 'PRESS', timestampMs: 1749 }],
        1750,
        DEFAULT_CONFIG
      );
      expect(afterCd.players[0].state).toBe('RAISING');
      expect(afterCd.players[0].pressStartedAtMs).toBe(1749);
    });

    it('treats exact 350 ms hold as valid STRIKE and emits TIP_GLINT at press + 350', () => {
      const curve = makeCurve([
        { timeMs: 500, damage: 900 }, // Whale at 100 HP
        { timeMs: 9000, damage: 200 },
      ]);
      const round = createRound({
        roundNumber: 1,
        seed: 1,
        startTimeMs: 0,
        config: DEFAULT_CONFIG,
        customCurve: curve,
      });

      const next = stepRound(
        round,
        [
          { player: 0, type: 'PRESS', timestampMs: 1000 },
          { player: 0, type: 'RELEASE', timestampMs: 1350 }, // exact 350ms
        ],
        1400,
        DEFAULT_CONFIG
      );

      expect(next.log.some((e) => e.type === 'TIP_GLINT' && e.timeMs === 1350)).toBe(true);
      expect(next.status).toBe('ENDED');
      expect(next.outcome?.kind).toBe('KILL');
      expect(next.outcome?.winner).toBe(0);
    });

    it('treats exact 1500 ms hold as valid STRIKE without exhaustion', () => {
      const curve = makeCurve([
        { timeMs: 500, damage: 900 }, // Whale at 100 HP
        { timeMs: 9000, damage: 200 },
      ]);
      const round = createRound({
        roundNumber: 1,
        seed: 1,
        startTimeMs: 0,
        config: DEFAULT_CONFIG,
        customCurve: curve,
      });

      const next = stepRound(
        round,
        [
          { player: 0, type: 'PRESS', timestampMs: 1000 },
          { player: 0, type: 'RELEASE', timestampMs: 2500 }, // exact 1500ms
        ],
        2600,
        DEFAULT_CONFIG
      );

      expect(next.log.some((e) => e.type === 'EXHAUSTED')).toBe(false);
      expect(next.status).toBe('ENDED');
      expect(next.outcome?.kind).toBe('KILL');
      expect(next.outcome?.winner).toBe(0);
    });

    it('triggers EXHAUSTED with 1000 ms stun when held > 1500 ms (1501 ms), preserving strike', () => {
      const curve = makeCurve([
        { timeMs: 500, damage: 900 }, // Whale at 100 HP
        { timeMs: 9000, damage: 200 },
      ]);
      const round = createRound({
        roundNumber: 1,
        seed: 1,
        startTimeMs: 0,
        config: DEFAULT_CONFIG,
        customCurve: curve,
      });

      // Release at 2501 ms (1501 ms hold -> already exhausted!)
      const exhausted = stepRound(
        round,
        [
          { player: 0, type: 'PRESS', timestampMs: 1000 },
          { player: 0, type: 'RELEASE', timestampMs: 2501 },
        ],
        2501,
        DEFAULT_CONFIG
      );

      expect(exhausted.status).toBe('ACTIVE');
      expect(exhausted.whaleHp).toBe(100); // No strike fired
      expect(exhausted.players[0].state).toBe('EXHAUSTED');
      expect(exhausted.players[0].hasStrike).toBe(true);
      expect(exhausted.players[0].recoveryEndsAtMs).toBe(3500); // 2500 + 1000
      expect(exhausted.log.some((e) => e.type === 'EXHAUSTED' && e.timeMs === 2500)).toBe(true);

      // Pressing during stun (3499 ms) is ignored
      const stillStunned = stepRound(
        exhausted,
        [{ player: 0, type: 'PRESS', timestampMs: 3499 }],
        3499,
        DEFAULT_CONFIG
      );
      expect(stillStunned.players[0].state).toBe('EXHAUSTED');

      // Pressing at exact recovery end (3500 ms) works and can kill
      const recoveredKill = stepRound(
        stillStunned,
        [
          { player: 0, type: 'PRESS', timestampMs: 3500 },
          { player: 0, type: 'RELEASE', timestampMs: 3900 },
        ],
        4000,
        DEFAULT_CONFIG
      );
      expect(recoveredKill.status).toBe('ENDED');
      expect(recoveredKill.outcome?.winner).toBe(0);
    });

    it('detects BOTH_FAKE across separate frame steps when both players fake within 600 ms', () => {
      const curve = makeCurve([{ timeMs: 9000, damage: 1000 }]);
      let round = createRound({
        roundNumber: 1,
        seed: 1,
        startTimeMs: 0,
        config: DEFAULT_CONFIG,
        customCurve: curve,
      });

      round = stepRound(
        round,
        [
          { player: 0, type: 'PRESS', timestampMs: 1000 },
          { player: 0, type: 'RELEASE', timestampMs: 1150 },
        ],
        1200,
        DEFAULT_CONFIG
      );
      round = stepRound(
        round,
        [
          { player: 1, type: 'PRESS', timestampMs: 1300 },
          { player: 1, type: 'RELEASE', timestampMs: 1450 },
        ],
        1500,
        DEFAULT_CONFIG
      );

      expect(round.log.some((e) => e.type === 'BOTH_FAKE')).toBe(true);
    });

    it('never turns a same-timestamp rapid tap (PRESS + RELEASE) into a stuck hold', () => {
      const curve = makeCurve([{ timeMs: 9000, damage: 1000 }]);
      let round = createRound({
        roundNumber: 1,
        seed: 1,
        startTimeMs: 0,
        config: DEFAULT_CONFIG,
        customCurve: curve,
      });

      // Exact same timestampMs for PRESS then RELEASE (happens when both clamp to frame boundary on rapid tap)
      round = stepRound(
        round,
        [
          { player: 0, type: 'PRESS', timestampMs: 1000 },
          { player: 0, type: 'RELEASE', timestampMs: 1000 },
        ],
        1016,
        DEFAULT_CONFIG
      );

      // Must resolve cleanly as FAKE_COOLDOWN, NEVER stuck in RAISING!
      expect(round.players[0].state).toBe('FAKE_COOLDOWN');
      expect(round.players[0].fakeCount).toBe(1);
      expect(round.players[0].hasStrike).toBe(true);

      // Rapid follow-up taps during cooldown must also never leave player stuck in RAISING
      round = stepRound(
        round,
        [
          { player: 0, type: 'PRESS', timestampMs: 1200 },
          { player: 0, type: 'RELEASE', timestampMs: 1250 },
          { player: 0, type: 'PRESS', timestampMs: 1400 }, // exact cooldown end -> raises
          { player: 0, type: 'RELEASE', timestampMs: 1400 }, // instant release -> 2nd fake
        ],
        1500,
        DEFAULT_CONFIG
      );
      expect(round.players[0].state).toBe('FAKE_COOLDOWN');
      expect(round.players[0].fakeCount).toBe(2);
    });
  });

  describe('simultaneous strike CLASH vs 1 ms separation', () => {
    it('clashes on identical release timestamp: 0 damage, both keep strike and return to IDLE', () => {
      const curve = makeCurve([
        { timeMs: 500, damage: 880 }, // Whale at 120 HP (killable by either)
        { timeMs: 9000, damage: 200 },
      ]);
      const round = createRound({
        roundNumber: 1,
        seed: 1,
        startTimeMs: 0,
        config: DEFAULT_CONFIG,
        customCurve: curve,
      });

      const clashed = stepRound(
        round,
        [
          { player: 0, type: 'PRESS', timestampMs: 1000 },
          { player: 1, type: 'PRESS', timestampMs: 1050 },
          { player: 0, type: 'RELEASE', timestampMs: 1600 },
          { player: 1, type: 'RELEASE', timestampMs: 1600 },
        ],
        1700,
        DEFAULT_CONFIG
      );

      expect(clashed.status).toBe('ACTIVE');
      expect(clashed.whaleHp).toBe(120); // 0 damage dealt
      expect(clashed.players[0].state).toBe('IDLE');
      expect(clashed.players[1].state).toBe('IDLE');
      expect(clashed.players[0].hasStrike).toBe(true);
      expect(clashed.players[1].hasStrike).toBe(true);
      expect(clashed.log.some((e) => e.type === 'CLASH' && e.timeMs === 1600)).toBe(true);

      // After clash, P1 can raise again and secure the kill
      const finish = stepRound(
        clashed,
        [
          { player: 1, type: 'PRESS', timestampMs: 1800 },
          { player: 1, type: 'RELEASE', timestampMs: 2200 },
        ],
        2300,
        DEFAULT_CONFIG
      );
      expect(finish.status).toBe('ENDED');
      expect(finish.outcome?.winner).toBe(1);
    });

    it('resolves strictly in timestamp order when separated by 1 ms (P0 misses at 200 HP -> P1 kills at 50 HP)', () => {
      const curve = makeCurve([
        { timeMs: 500, damage: 800 }, // Whale at 200 HP
        { timeMs: 9000, damage: 300 },
      ]);
      const round = createRound({
        roundNumber: 1,
        seed: 1,
        startTimeMs: 0,
        config: DEFAULT_CONFIG,
        customCurve: curve,
      });

      const resolved = stepRound(
        round,
        [
          { player: 0, type: 'PRESS', timestampMs: 1000 },
          { player: 1, type: 'PRESS', timestampMs: 1000 },
          { player: 0, type: 'RELEASE', timestampMs: 1500 }, // Misses 200 -> drops to 50
          { player: 1, type: 'RELEASE', timestampMs: 1501 }, // Kills at 50!
        ],
        1600,
        DEFAULT_CONFIG
      );

      expect(resolved.status).toBe('ENDED');
      expect(resolved.outcome?.kind).toBe('KILL');
      expect(resolved.outcome?.winner).toBe(1);
      expect(resolved.outcome?.whaleHpAtResolution).toBe(50);
      expect(resolved.log.some((e) => e.type === 'CLASH')).toBe(false);
    });
  });

  describe('whale escape conditions', () => {
    it('ends as ESCAPED_BOTH_MISSED with 0 pts when both players strike too early', () => {
      const curve = makeCurve([
        { timeMs: 500, damage: 500 }, // Whale at 500 HP
        { timeMs: 9000, damage: 600 },
      ]);
      const round = createRound({
        roundNumber: 1,
        seed: 1,
        startTimeMs: 0,
        config: DEFAULT_CONFIG,
        customCurve: curve,
      });

      const ended = stepRound(
        round,
        [
          { player: 0, type: 'PRESS', timestampMs: 1000 },
          { player: 0, type: 'RELEASE', timestampMs: 1400 }, // 500 -> 350
          { player: 1, type: 'PRESS', timestampMs: 1500 },
          { player: 1, type: 'RELEASE', timestampMs: 1900 }, // 350 -> 200
        ],
        2000,
        DEFAULT_CONFIG
      );

      expect(ended.status).toBe('ENDED');
      expect(ended.whaleHp).toBe(200);
      expect(ended.outcome?.kind).toBe('ESCAPED_BOTH_MISSED');
      expect(ended.outcome?.winner).toBeNull();
      expect(ended.outcome?.shortByHp).toBe(200);
      expect(ended.outcome?.headline).toBe('SHORT BY 200 HP');
      expect(ended.outcome?.draggedPlayers).toEqual([0, 1]);
    });

    it('ends as ESCAPED_LIGHTNING (IT GOT AWAY) when storm drains HP to 0', () => {
      const curve = makeCurve([
        { timeMs: 1000, damage: 600 },
        { timeMs: 2000, damage: 450 },
      ]);
      const round = createRound({
        roundNumber: 1,
        seed: 1,
        startTimeMs: 0,
        config: DEFAULT_CONFIG,
        customCurve: curve,
      });

      const ended = stepRound(round, [], 2500, DEFAULT_CONFIG);
      expect(ended.status).toBe('ENDED');
      expect(ended.whaleHp).toBe(0);
      expect(ended.outcome?.kind).toBe('ESCAPED_LIGHTNING');
      expect(ended.outcome?.winner).toBeNull();
      expect(ended.outcome?.headline).toBe('IT GOT AWAY');
      expect(ended.outcome?.resolvedAtMs).toBe(2000);
    });
  });

  describe('fog of war, visual tiers, and BIG lightning telegraph', () => {
    it('hides visibleHp at/below 300 HP and reveals it again on round end or when fog disabled', () => {
      const curve = makeCurve([
        { timeMs: 1000, damage: 350 }, // 650 HP -> CALM
        { timeMs: 2000, damage: 349 }, // 301 HP -> ALERT, fog still OFF
        { timeMs: 3000, damage: 120, kind: 'BIG' }, // telegraph at 2600..3000, drops to 181 HP -> FRENZIED + FOG ON
        { timeMs: 5000, damage: 200 }, // 0 HP -> ENDED, fog lifts
      ]);
      let round = createRound({
        roundNumber: 1,
        seed: 1,
        startTimeMs: 0,
        config: DEFAULT_CONFIG,
        customCurve: curve,
      });

      // At 1200ms: 650 HP
      round = stepRound(round, [], 1200, DEFAULT_CONFIG);
      let view = getPublicRoundView(round, DEFAULT_CONFIG);
      expect(view.visibleHp).toBe(650);
      expect(view.fogActive).toBe(false);
      expect(view.whaleVisualTier).toBe('CALM');
      expect(view.bigLightningTelegraphActive).toBe(false);

      // At 2700ms: 301 HP, BIG telegraph active (2600..3000)
      round = stepRound(round, [], 2700, DEFAULT_CONFIG);
      view = getPublicRoundView(round, DEFAULT_CONFIG);
      expect(view.visibleHp).toBe(301);
      expect(view.fogActive).toBe(false);
      expect(view.whaleVisualTier).toBe('ALERT');
      expect(view.bigLightningTelegraphActive).toBe(true);

      // At 3100ms: 181 HP -> Fog active! visibleHp must be null
      round = stepRound(round, [], 3100, DEFAULT_CONFIG);
      view = getPublicRoundView(round, DEFAULT_CONFIG);
      expect(round.whaleHp).toBe(181);
      expect(view.fogActive).toBe(true);
      expect(view.visibleHp).toBeNull();
      expect(view.whaleVisualTier).toBe('FRENZIED');
      expect(view.bigLightningTelegraphActive).toBe(false);

      // If fogEnabled is false in config, visibleHp is exposed
      const noFogView = getPublicRoundView(round, createConfig({ fogEnabled: false }));
      expect(noFogView.fogActive).toBe(false);
      expect(noFogView.visibleHp).toBe(181);

      // At 5100ms: round ended -> HP revealed
      round = stepRound(round, [], 5100, DEFAULT_CONFIG);
      view = getPublicRoundView(round, DEFAULT_CONFIG);
      expect(view.status).toBe('ENDED');
      expect(view.fogActive).toBe(false);
      expect(view.visibleHp).toBe(0);
    });

    it('computes whale visual tiers accurately across thresholds', () => {
      expect(getWhaleVisualTier(1000, DEFAULT_CONFIG)).toBe('CALM');
      expect(getWhaleVisualTier(601, DEFAULT_CONFIG)).toBe('CALM');
      expect(getWhaleVisualTier(600, DEFAULT_CONFIG)).toBe('ALERT');
      expect(getWhaleVisualTier(301, DEFAULT_CONFIG)).toBe('ALERT');
      expect(getWhaleVisualTier(300, DEFAULT_CONFIG)).toBe('FRENZIED');
      expect(getWhaleVisualTier(1, DEFAULT_CONFIG)).toBe('FRENZIED');
    });
  });

  describe('match progression (first to 3, 7-round cap, sudden-death tie-breaker)', () => {
    function winCurrentRound(
      match: ReturnType<typeof createMatch>,
      winner: 0 | 1,
      config = DEFAULT_CONFIG
    ) {
      // Find a timestamp in the current round where whale HP is between 1 and 150
      const curve = match.currentRound.curve;
      const start = match.currentRound.startTimeMs;
      let hp = config.whaleMaxHp;
      let killWindowStartMs = start;
      for (const ev of curve.events) {
        hp -= ev.damage;
        if (hp <= config.harpoonDamage && hp > 0) {
          killWindowStartMs = start + ev.timeMs + 1;
          break;
        }
        if (hp <= 0) {
          // Last bolt dropped from >150 straight to <=0; use a 2-hit kill setup? Not needed if we ensure press before last bolt,
          // so instead step right before last bolt? Wait: if hp > 150 before last bolt, first miss drops it by 150 then winner kills!
          const prevHp = hp + ev.damage;
          const tStrike = start + ev.timeMs - 10;
          if (prevHp <= config.harpoonDamage * 2) {
            const other: 0 | 1 = winner === 0 ? 1 : 0;
            return stepMatch(
              match,
              [
                { player: other, type: 'PRESS', timestampMs: tStrike - 400 },
                { player: other, type: 'RELEASE', timestampMs: tStrike - 2 },
                { player: winner, type: 'PRESS', timestampMs: tStrike - 400 },
                { player: winner, type: 'RELEASE', timestampMs: tStrike },
              ],
              tStrike + 50,
              config
            );
          }
        }
      }

      const pressMs = Math.max(start, killWindowStartMs - 400);
      const releaseMs = Math.max(killWindowStartMs, pressMs + 400);
      return stepMatch(
        match,
        [
          { player: winner, type: 'PRESS', timestampMs: pressMs },
          { player: winner, type: 'RELEASE', timestampMs: releaseMs },
        ],
        releaseMs + 50,
        config
      );
    }

    it('finishes match immediately when a player reaches 3 wins', () => {
      let match = createMatch({ matchSeed: 777, startTimeMs: 0, config: DEFAULT_CONFIG });

      for (let r = 1; r <= 3; r++) {
        match = winCurrentRound(match, 0);
        expect(match.scores[0]).toBe(r);
        if (r < 3) {
          expect(match.status).toBe('IN_PROGRESS');
          match = startNextRound(match, match.currentRound.currentTimeMs + 2500, DEFAULT_CONFIG);
        }
      }

      expect(match.status).toBe('FINISHED');
      expect(match.winner).toBe(0);
      expect(match.scores).toEqual([3, 0]);
      expect(match.completedRounds).toHaveLength(3);
    });

    it('awards higher score after Round 7 cap (e.g. 2-1 after escapes)', () => {
      let match = createMatch({ matchSeed: 4242, startTimeMs: 0, config: DEFAULT_CONFIG });

      // Round 1: P0 wins (1-0)
      match = winCurrentRound(match, 0);
      match = startNextRound(match, match.currentRound.currentTimeMs + 2500, DEFAULT_CONFIG);
      // Round 2: P1 wins (1-1)
      match = winCurrentRound(match, 1);
      match = startNextRound(match, match.currentRound.currentTimeMs + 2500, DEFAULT_CONFIG);
      // Round 3: P0 wins (2-1)
      match = winCurrentRound(match, 0);

      // Rounds 4..7: whale escapes via lightning (score stays 2-1)
      for (let r = 4; r <= 7; r++) {
        match = startNextRound(match, match.currentRound.currentTimeMs + 2500, DEFAULT_CONFIG);
        const endMs =
          match.currentRound.startTimeMs + match.currentRound.curve.naturalDeathMs + 100;
        match = stepMatch(match, [], endMs, DEFAULT_CONFIG);
      }

      expect(match.currentRound.roundNumber).toBe(7);
      expect(match.scores).toEqual([2, 1]);
      expect(match.status).toBe('FINISHED');
      expect(match.winner).toBe(0);
    });

    it('opens Round 8 Sudden Death with fog disabled when tied after Round 7', () => {
      let match = createMatch({ matchSeed: 9001, startTimeMs: 0, config: DEFAULT_CONFIG });

      // All 7 rounds end in lightning escape -> 0-0 tie after Round 7
      for (let r = 1; r <= 7; r++) {
        const endMs =
          match.currentRound.startTimeMs + match.currentRound.curve.naturalDeathMs + 100;
        match = stepMatch(match, [], endMs, DEFAULT_CONFIG);
        if (r < 7) {
          match = startNextRound(match, endMs + 2500, DEFAULT_CONFIG);
        }
      }

      expect(match.scores).toEqual([0, 0]);
      expect(match.status).toBe('IN_PROGRESS');

      // Start Round 8 -> Sudden Death!
      match = startNextRound(match, match.currentRound.currentTimeMs + 2500, DEFAULT_CONFIG);
      expect(match.currentRound.roundNumber).toBe(8);
      expect(match.currentRound.isSuddenDeath).toBe(true);

      // Advance into <= 300 HP zone and verify fog is disabled in Sudden Death
      const curve = match.currentRound.curve;
      let hp = DEFAULT_CONFIG.whaleMaxHp;
      let under300Time = match.currentRound.startTimeMs;
      for (const ev of curve.events) {
        hp -= ev.damage;
        if (hp <= DEFAULT_CONFIG.fogThresholdHp && hp > 0) {
          under300Time = match.currentRound.startTimeMs + ev.timeMs + 1;
          break;
        }
      }
      const checked = stepMatch(match, [], under300Time, DEFAULT_CONFIG);
      const pubView = getPublicRoundView(checked.currentRound, DEFAULT_CONFIG);
      expect(pubView.fogActive).toBe(false);
      expect(pubView.visibleHp).toBe(checked.currentRound.whaleHp);

      // Whoever scores in Sudden Death wins the match immediately
      match = winCurrentRound(match, 1);
      expect(match.status).toBe('FINISHED');
      expect(match.winner).toBe(1);
      expect(match.scores).toEqual([0, 1]);
    });
  });

  describe('determinism, frame-rate independence, and blur safety', () => {
    it('produces byte-identical MatchState for identical seed and input sequence', () => {
      const inputs: PlayerInputEvent[] = [
        { player: 0, type: 'PRESS', timestampMs: 1200 },
        { player: 0, type: 'RELEASE', timestampMs: 1400 }, // fake
        { player: 1, type: 'PRESS', timestampMs: 1500 },
        { player: 1, type: 'RELEASE', timestampMs: 1700 }, // fake -> BOTH_FAKE
        { player: 0, type: 'PRESS', timestampMs: 3000 },
        { player: 0, type: 'RELEASE', timestampMs: 4600 }, // exhausted
        { player: 1, type: 'PRESS', timestampMs: 5000 },
        { player: 1, type: 'RELEASE', timestampMs: 5500 }, // strike
      ];

      const m1 = stepMatch(
        createMatch({ matchSeed: 2026, startTimeMs: 0, config: DEFAULT_CONFIG }),
        inputs,
        15000,
        DEFAULT_CONFIG
      );
      const m2 = stepMatch(
        createMatch({ matchSeed: 2026, startTimeMs: 0, config: DEFAULT_CONFIG }),
        inputs,
        15000,
        DEFAULT_CONFIG
      );

      expect(m1).toEqual(m2);
    });

    it('is frame-rate independent: 16ms ticks equal a single batch step', () => {
      const inputs: PlayerInputEvent[] = [
        { player: 0, type: 'PRESS', timestampMs: 1000 },
        { player: 0, type: 'RELEASE', timestampMs: 1200 }, // fake
        { player: 1, type: 'PRESS', timestampMs: 1300 },
        { player: 1, type: 'RELEASE', timestampMs: 1500 }, // fake -> BOTH_FAKE
        { player: 0, type: 'PRESS', timestampMs: 2500 }, // will exhaust at 4000
        { player: 1, type: 'PRESS', timestampMs: 6000 },
        { player: 1, type: 'RELEASE', timestampMs: 6500 },
      ];

      const startRound = createRound({
        roundNumber: 1,
        seed: 1337,
        startTimeMs: 0,
        config: DEFAULT_CONFIG,
      });

      const batchResult = stepRound(startRound, inputs, 13000, DEFAULT_CONFIG);

      let frameResult = startRound;
      for (let t = 16; t <= 13000; t += 16) {
        const frameEnd = Math.min(t, 13000);
        const frameInputs = inputs.filter(
          (ev) => ev.timestampMs > frameResult.currentTimeMs && ev.timestampMs <= frameEnd
        );
        frameResult = stepRound(frameResult, frameInputs, frameEnd, DEFAULT_CONFIG);
      }
      if (frameResult.currentTimeMs < 13000) {
        const rem = inputs.filter(
          (ev) => ev.timestampMs > frameResult.currentTimeMs && ev.timestampMs <= 13000
        );
        frameResult = stepRound(frameResult, rem, 13000, DEFAULT_CONFIG);
      }

      expect(frameResult).toEqual(batchResult);
    });

    it('clearActiveHolds cancels RAISING/READY on blur without firing or clearing cooldowns', () => {
      const curve = makeCurve([{ timeMs: 9000, damage: 1000 }]);
      let round = createRound({
        roundNumber: 1,
        seed: 1,
        startTimeMs: 0,
        config: DEFAULT_CONFIG,
        customCurve: curve,
      });

      // P0 enters READY (held 500ms); P1 enters FAKE_COOLDOWN
      round = stepRound(
        round,
        [
          { player: 0, type: 'PRESS', timestampMs: 1000 },
          { player: 1, type: 'PRESS', timestampMs: 1200 },
          { player: 1, type: 'RELEASE', timestampMs: 1400 },
        ],
        1500,
        DEFAULT_CONFIG
      );

      expect(round.players[0].state).toBe('READY');
      expect(round.players[1].state).toBe('FAKE_COOLDOWN');

      const blurred = clearActiveHolds(round);
      expect(blurred.players[0].state).toBe('IDLE');
      expect(blurred.players[0].hasStrike).toBe(true);
      expect(blurred.players[0].pressStartedAtMs).toBeNull();
      expect(blurred.players[1].state).toBe('FAKE_COOLDOWN');
      expect(blurred.whaleHp).toBe(1000);
    });

    it('accurately and deterministically tracks MatchStats (closestShortByHp, successfulFakes, totalRounds)', () => {
      const curve = makeCurve([
        { timeMs: 1000, damage: 700 }, // 300 HP
        { timeMs: 2500, damage: 147 }, // 153 HP (so early strike misses by exact 3 HP!)
        { timeMs: 9000, damage: 400 },
      ]);

      const runMatchScenario = () => {
        const base = createMatch({ matchSeed: 31415, startTimeMs: 0, config: DEFAULT_CONFIG });
        // Inject controlled curve into Round 1 for exact stat verification
        const matchWithCurve = {
          ...base,
          currentRound: { ...base.currentRound, curve },
        };
        const inputs: PlayerInputEvent[] = [
          // P0 fakes at t=1100..1250 -> baits P1 to raise at t=1450 (200ms after fake -> successful fake for P0!)
          { player: 0, type: 'PRESS', timestampMs: 1100 },
          { player: 0, type: 'RELEASE', timestampMs: 1250 },
          { player: 1, type: 'PRESS', timestampMs: 1450 },
          { player: 1, type: 'RELEASE', timestampMs: 1600 }, // P1 bails into fake too
          // P1 then strikes at t=2600..3000 while whale is at 153 HP -> SHORT BY 3 HP!
          { player: 1, type: 'PRESS', timestampMs: 2600 },
          { player: 1, type: 'RELEASE', timestampMs: 3000 },
          // P0 steals cleanly at 3 HP!
          { player: 0, type: 'PRESS', timestampMs: 3100 },
          { player: 0, type: 'RELEASE', timestampMs: 3500 },
        ];
        return stepMatch(matchWithCurve, inputs, 4000, DEFAULT_CONFIG);
      };

      const mA = runMatchScenario();
      const mB = runMatchScenario();

      expect(mA).toEqual(mB);
      expect(mA.stats.totalRounds).toBe(1);
      expect(mA.stats.closestShortByHp).toBe(3);
      expect(mA.stats.successfulFakes).toEqual([1, 0]);
    });

    it('emits a deterministic BAITED event when a player fake induces an opponent early miss within 700 ms', () => {
      const curve = makeCurve([
        { timeMs: 500, damage: 700 }, // Whale at 300 HP (early strike misses by 150 HP)
        { timeMs: 9000, damage: 500 },
      ]);
      const round = createRound({
        roundNumber: 1,
        seed: 77,
        startTimeMs: 0,
        config: DEFAULT_CONFIG,
        customCurve: curve,
      });

      const res = stepRound(
        round,
        [
          // P1 starts raising at 900; P0 fakes at 1000..1150 -> P1 panic-releases early at 1350 (200ms after P0's fake!)
          { player: 1, type: 'PRESS', timestampMs: 900 },
          { player: 0, type: 'PRESS', timestampMs: 1000 },
          { player: 0, type: 'RELEASE', timestampMs: 1150 },
          { player: 1, type: 'RELEASE', timestampMs: 1350 },
        ],
        1600,
        DEFAULT_CONFIG
      );

      expect(
        res.log.some((e) => e.type === 'BAITED' && e.baiter === 0 && e.victim === 1)
      ).toBe(true);
    });
  });
});
