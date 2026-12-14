import {
  buildBotObservation,
  createBotBrain,
  stepBot,
  type BotArchetype,
} from './bot';
import type { GameConfig } from './config';
import {
  createMatch,
  startNextRound,
  stepMatch,
  type PlayerId,
  type PlayerInputEvent,
} from './match';

export interface SimulatedMatchSummary {
  readonly winner: PlayerId | null;
  readonly scores: readonly [number, number];
  readonly roundsPlayed: number;
  readonly p0Fakes: number;
  readonly p1Fakes: number;
  readonly escapes: number;
}

/**
 * Pure deterministic bot-vs-bot full match simulation using the exact core engine.
 * Steps at fixed 20ms ticks (50 Hz) to match real-time gameplay fidelity.
 */
export function simulateBotMatch(params: {
  p0Archetype: BotArchetype;
  p1Archetype: BotArchetype;
  matchSeed: number;
  config: GameConfig;
  tickMs?: number;
}): SimulatedMatchSummary {
  const { p0Archetype, p1Archetype, matchSeed, config, tickMs = 20 } = params;
  let nowMs = 0;
  let match = createMatch({ matchSeed, startTimeMs: nowMs, config });

  let p0Fakes = 0;
  let p1Fakes = 0;
  let escapes = 0;

  let safetyRounds = 0;
  while (match.status === 'IN_PROGRESS' && safetyRounds < 15) {
    safetyRounds += 1;
    const roundNum = match.currentRound.roundNumber;

    let bot0 = createBotBrain({
      player: 0,
      archetype: p0Archetype,
      seed: matchSeed,
      roundNumber: roundNum,
      config,
    });
    let bot1 = createBotBrain({
      player: 1,
      archetype: p1Archetype,
      seed: matchSeed,
      roundNumber: roundNum,
      config,
    });

    const roundStartMs = nowMs;
    const maxRoundDurationMs = config.targetRoundMaxMs + 4000;

    while (
      match.currentRound.status === 'ACTIVE' &&
      nowMs - roundStartMs < maxRoundDurationMs
    ) {
      nowMs += tickMs;
      const obs = buildBotObservation(match.currentRound, nowMs, config);

      const res0 = stepBot(bot0, obs, config);
      bot0 = res0.brain;

      const res1 = stepBot(bot1, obs, config);
      bot1 = res1.brain;

      const combined: PlayerInputEvent[] = [...res0.inputs, ...res1.inputs];
      match = stepMatch(match, combined, nowMs, config);
    }

    p0Fakes += match.currentRound.players[0].fakeCount;
    p1Fakes += match.currentRound.players[1].fakeCount;
    if (
      match.currentRound.outcome &&
      match.currentRound.outcome.kind !== 'KILL'
    ) {
      escapes += 1;
    }

    if (match.status === 'IN_PROGRESS') {
      nowMs += config.resultDisplayMs;
      match = startNextRound(match, nowMs, config);
    }
  }

  return {
    winner: match.winner,
    scores: match.scores,
    roundsPlayed: match.completedRounds.length,
    p0Fakes,
    p1Fakes,
    escapes,
  };
}

export interface PairwiseResult {
  readonly a: BotArchetype;
  readonly b: BotArchetype;
  readonly matches: number;
  readonly aWins: number;
  readonly bWins: number;
  readonly aWinRate: number;
  readonly avgRounds: number;
  readonly avgEscapes: number;
}

export interface TournamentReport {
  readonly archetypes: readonly BotArchetype[];
  readonly totalMatches: number;
  readonly pairwise: readonly PairwiseResult[];
  readonly overallWinRate: Readonly<Record<string, number>>;
  readonly bestOpponentBeatRate: Readonly<Record<string, number>>;
  readonly worstMatchupWinRate: Readonly<Record<string, number>>;
  readonly hasDominantStrategy: boolean;
}

/**
 * Runs a balanced round-robin tournament (swapping P0/P1 seats equally to remove seat bias)
 * across the provided archetypes totaling `totalMatches` matches.
 */
export function runBalanceTournament(params: {
  archetypes: readonly BotArchetype[];
  totalMatches: number;
  baseSeed: number;
  config: GameConfig;
}): TournamentReport {
  const { archetypes, totalMatches, baseSeed, config } = params;
  const pairs: Array<[BotArchetype, BotArchetype]> = [];
  for (let i = 0; i < archetypes.length; i++) {
    for (let j = i + 1; j < archetypes.length; j++) {
      pairs.push([archetypes[i], archetypes[j]]);
    }
  }

  const matchesPerPair = Math.max(2, Math.floor(totalMatches / Math.max(1, pairs.length)));
  const pairwise: PairwiseResult[] = [];
  const winTotals: Record<string, number> = {};
  const matchTotals: Record<string, number> = {};
  const bestMatchup: Record<string, number> = {};
  const worstMatchup: Record<string, number> = {};

  for (const arch of archetypes) {
    winTotals[arch] = 0;
    matchTotals[arch] = 0;
    bestMatchup[arch] = 0;
    worstMatchup[arch] = 1;
  }

  let actualTotal = 0;
  let seedCursor = baseSeed >>> 0;

  for (const [a, b] of pairs) {
    let aWins = 0;
    let bWins = 0;
    let roundsSum = 0;
    let escapesSum = 0;

    for (let m = 0; m < matchesPerPair; m++) {
      seedCursor = (seedCursor + 1013904223) >>> 0;
      const swapSeats = m % 2 === 1;
      const res = simulateBotMatch({
        p0Archetype: swapSeats ? b : a,
        p1Archetype: swapSeats ? a : b,
        matchSeed: seedCursor,
        config,
      });

      roundsSum += res.roundsPlayed;
      escapesSum += res.escapes;
      actualTotal += 1;

      const aWon = swapSeats ? res.winner === 1 : res.winner === 0;
      const bWon = swapSeats ? res.winner === 0 : res.winner === 1;
      if (aWon) aWins += 1;
      if (bWon) bWins += 1;
    }

    const aWinRate = aWins / matchesPerPair;
    const bWinRate = bWins / matchesPerPair;

    winTotals[a] += aWins;
    matchTotals[a] += matchesPerPair;
    winTotals[b] += bWins;
    matchTotals[b] += matchesPerPair;

    bestMatchup[a] = Math.max(bestMatchup[a], aWinRate);
    worstMatchup[a] = Math.min(worstMatchup[a], aWinRate);
    bestMatchup[b] = Math.max(bestMatchup[b], bWinRate);
    worstMatchup[b] = Math.min(worstMatchup[b], bWinRate);

    pairwise.push({
      a,
      b,
      matches: matchesPerPair,
      aWins,
      bWins,
      aWinRate,
      avgRounds: roundsSum / matchesPerPair,
      avgEscapes: escapesSum / matchesPerPair,
    });
  }

  const overallWinRate: Record<string, number> = {};
  let hasDominantStrategy = false;

  for (const arch of archetypes) {
    overallWinRate[arch] =
      matchTotals[arch] > 0 ? winTotals[arch] / matchTotals[arch] : 0;
    // A strategy is considered "unbeatably dominant" if it beats EVERY other strategy by > 55%
    if (worstMatchup[arch] > 0.55) {
      hasDominantStrategy = true;
    }
  }

  return {
    archetypes,
    totalMatches: actualTotal,
    pairwise,
    overallWinRate,
    bestOpponentBeatRate: bestMatchup,
    worstMatchupWinRate: worstMatchup,
    hasDominantStrategy,
  };
}
