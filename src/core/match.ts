import type { GameConfig } from './config';
import { generateHpCurve, type HpCurve, type HpCurveEvent } from './hpCurve';
import { deriveSeed } from './rng';

export type PlayerId = 0 | 1; // 0 = Player 1 (Vermilion / F), 1 = Player 2 (Gamboge / J)

export type FisherState =
  | 'IDLE'
  | 'RAISING'
  | 'READY'
  | 'FAKE_COOLDOWN'
  | 'EXHAUSTED'
  | 'SPENT';

export type WhaleVisualTier = 'CALM' | 'ALERT' | 'FRENZIED';

export interface PlayerInputEvent {
  readonly player: PlayerId;
  readonly type: 'PRESS' | 'RELEASE';
  readonly timestampMs: number;
}

export interface FisherSlot {
  readonly player: PlayerId;
  readonly state: FisherState;
  readonly hasStrike: boolean;
  readonly pressStartedAtMs: number | null;
  readonly readyAtMs: number | null;
  readonly exhaustionAtMs: number | null;
  readonly recoveryEndsAtMs: number | null;
  readonly lastStrikeTimeMs: number | null;
  readonly lastStrikeWhaleHpBefore: number | null;
  readonly fakeCount: number;
  readonly lastFakeAtMs: number | null;
  readonly wasDragged: boolean;
}

export type RoundOutcomeKind = 'KILL' | 'ESCAPED_BOTH_MISSED' | 'ESCAPED_LIGHTNING';

export interface RoundOutcome {
  readonly kind: RoundOutcomeKind;
  readonly winner: PlayerId | null;
  readonly resolvedAtMs: number;
  readonly whaleHpAtResolution: number;
  readonly headline: string;
  readonly shortByHp: number | null;
  readonly draggedPlayers: readonly PlayerId[];
}

export type RoundLogEvent =
  | { readonly type: 'LIGHTNING'; readonly timeMs: number; readonly event: HpCurveEvent; readonly whaleHpAfter: number }
  | { readonly type: 'RAISE_START'; readonly timeMs: number; readonly player: PlayerId }
  | { readonly type: 'TIP_GLINT'; readonly timeMs: number; readonly player: PlayerId }
  | { readonly type: 'FAKE'; readonly timeMs: number; readonly player: PlayerId; readonly holdMs: number }
  | { readonly type: 'BOTH_FAKE'; readonly timeMs: number }
  | { readonly type: 'EXHAUSTED'; readonly timeMs: number; readonly player: PlayerId }
  | { readonly type: 'CLASH'; readonly timeMs: number; readonly whaleHp: number }
  | { readonly type: 'STRIKE_KILL'; readonly timeMs: number; readonly player: PlayerId; readonly hpBefore: number }
  | { readonly type: 'STRIKE_MISS'; readonly timeMs: number; readonly player: PlayerId; readonly hpBefore: number; readonly hpAfter: number; readonly shortByHp: number }
  | { readonly type: 'BAITED'; readonly timeMs: number; readonly baiter: PlayerId; readonly victim: PlayerId }
  | { readonly type: 'ROUND_END'; readonly timeMs: number; readonly outcome: RoundOutcome };

export interface RoundState {
  readonly roundNumber: number; // 1..maxRounds, or > maxRounds for sudden death
  readonly isSuddenDeath: boolean;
  readonly seed: number;
  readonly startTimeMs: number;
  readonly currentTimeMs: number;
  readonly curve: HpCurve;
  readonly nextCurveIdx: number;
  readonly whaleHp: number;
  readonly fogEnteredAtMs: number | null;
  readonly players: readonly [FisherSlot, FisherSlot];
  readonly status: 'ACTIVE' | 'ENDED';
  readonly outcome: RoundOutcome | null;
  readonly log: readonly RoundLogEvent[];
}

export interface MatchStats {
  /** Smallest early-strike miss margin across the entire match (null if no player ever missed early) */
  readonly closestShortByHp: number | null;
  /** Number of fakes per player that baited the opponent into raising or missing within 700 ms */
  readonly successfulFakes: readonly [number, number];
  /** Total rounds completed in this match */
  readonly totalRounds: number;
}

export interface MatchState {
  readonly matchSeed: number;
  readonly scores: readonly [number, number];
  readonly currentRound: RoundState;
  readonly completedRounds: readonly RoundOutcome[];
  readonly stats: MatchStats;
  readonly status: 'IN_PROGRESS' | 'FINISHED';
  readonly winner: PlayerId | null;
}

export interface PublicRoundView {
  readonly roundNumber: number;
  readonly isSuddenDeath: boolean;
  readonly elapsedMs: number;
  readonly fogActive: boolean;
  /** Exact HP when visible or round ended; null while hidden under thundercloud fog */
  readonly visibleHp: number | null;
  readonly whaleVisualTier: WhaleVisualTier;
  readonly bigLightningTelegraphActive: boolean;
  readonly players: readonly [FisherSlot, FisherSlot];
  readonly status: 'ACTIVE' | 'ENDED';
  readonly outcome: RoundOutcome | null;
}

function createFisherSlot(player: PlayerId): FisherSlot {
  return {
    player,
    state: 'IDLE',
    hasStrike: true,
    pressStartedAtMs: null,
    readyAtMs: null,
    exhaustionAtMs: null,
    recoveryEndsAtMs: null,
    lastStrikeTimeMs: null,
    lastStrikeWhaleHpBefore: null,
    fakeCount: 0,
    lastFakeAtMs: null,
    wasDragged: false,
  };
}

export function createRound(params: {
  roundNumber: number;
  seed: number;
  startTimeMs: number;
  isSuddenDeath?: boolean;
  config: GameConfig;
  customCurve?: HpCurve;
}): RoundState {
  const {
    roundNumber,
    seed,
    startTimeMs,
    isSuddenDeath = false,
    config,
    customCurve,
  } = params;
  const curve = customCurve ?? generateHpCurve(seed, config);

  return {
    roundNumber,
    isSuddenDeath,
    seed: seed >>> 0,
    startTimeMs,
    currentTimeMs: startTimeMs,
    curve,
    nextCurveIdx: 0,
    whaleHp: config.whaleMaxHp,
    fogEnteredAtMs: null,
    players: [createFisherSlot(0), createFisherSlot(1)],
    status: 'ACTIVE',
    outcome: null,
    log: [],
  };
}

export function createMatch(params: {
  matchSeed: number;
  startTimeMs: number;
  config: GameConfig;
}): MatchState {
  const roundSeed = deriveSeed(params.matchSeed, 1);
  return {
    matchSeed: params.matchSeed >>> 0,
    scores: [0, 0],
    currentRound: createRound({
      roundNumber: 1,
      seed: roundSeed,
      startTimeMs: params.startTimeMs,
      isSuddenDeath: false,
      config: params.config,
    }),
    completedRounds: [],
    stats: {
      closestShortByHp: null,
      successfulFakes: [0, 0],
      totalRounds: 0,
    },
    status: 'IN_PROGRESS',
    winner: null,
  };
}

const SUCCESSFUL_FAKE_WINDOW_MS = 700;

/**
 * Pure read-only statistics accumulator derived strictly from a completed round's event log.
 * Never mutates or alters any combat rule or outcome.
 */
function accumulateRoundStats(
  prev: MatchStats,
  log: readonly RoundLogEvent[]
): MatchStats {
  let closestShortByHp = prev.closestShortByHp;
  const successfulFakes: [number, number] = [
    prev.successfulFakes[0],
    prev.successfulFakes[1],
  ];

  // Track each player's latest uncredited FAKE timestamp
  const pendingFakeAtMs: [number | null, number | null] = [null, null];

  for (const ev of log) {
    if (ev.type === 'STRIKE_MISS') {
      if (closestShortByHp === null || ev.shortByHp < closestShortByHp) {
        closestShortByHp = ev.shortByHp;
      }
      // If opponent had faked within 700ms before this player's panic miss, credit the fake!
      const faker: PlayerId = ev.player === 0 ? 1 : 0;
      const fakeTime = pendingFakeAtMs[faker];
      if (fakeTime !== null && ev.timeMs - fakeTime <= SUCCESSFUL_FAKE_WINDOW_MS) {
        successfulFakes[faker] += 1;
        pendingFakeAtMs[faker] = null;
      }
    } else if (ev.type === 'FAKE') {
      pendingFakeAtMs[ev.player] = ev.timeMs;
    } else if (ev.type === 'RAISE_START') {
      // If opponent faked within 700ms before this player reacted by raising, credit the fake!
      const faker: PlayerId = ev.player === 0 ? 1 : 0;
      const fakeTime = pendingFakeAtMs[faker];
      if (fakeTime !== null && ev.timeMs - fakeTime <= SUCCESSFUL_FAKE_WINDOW_MS) {
        successfulFakes[faker] += 1;
        pendingFakeAtMs[faker] = null;
      }
    }
  }

  return {
    closestShortByHp,
    successfulFakes,
    totalRounds: prev.totalRounds + 1,
  };
}

export function getWhaleVisualTier(hp: number, config: GameConfig): WhaleVisualTier {
  if (hp > 600) return 'CALM';
  if (hp > config.fogThresholdHp) return 'ALERT';
  return 'FRENZIED';
}

export function isFogActive(round: RoundState, config: GameConfig): boolean {
  if (!config.fogEnabled || round.isSuddenDeath) return false;
  if (round.status === 'ENDED') return false;
  return round.whaleHp <= config.fogThresholdHp;
}

export function getPublicRoundView(
  round: RoundState,
  config: GameConfig
): PublicRoundView {
  const elapsedMs = Math.max(0, round.currentTimeMs - round.startTimeMs);
  const fogActive = isFogActive(round, config);

  const bigLightningTelegraphActive = round.curve.events.some(
    (ev) =>
      ev.kind === 'BIG' &&
      ev.telegraphAtMs !== null &&
      elapsedMs >= ev.telegraphAtMs &&
      elapsedMs < ev.timeMs
  );

  return {
    roundNumber: round.roundNumber,
    isSuddenDeath: round.isSuddenDeath,
    elapsedMs,
    fogActive,
    visibleHp: fogActive ? null : round.whaleHp,
    whaleVisualTier: getWhaleVisualTier(round.whaleHp, config),
    bigLightningTelegraphActive,
    players: round.players,
    status: round.status,
    outcome: round.outcome,
  };
}

/**
 * Clears active button holds safely (e.g., on window blur) without triggering strikes.
 */
export function clearActiveHolds(round: RoundState): RoundState {
  if (round.status !== 'ACTIVE') return round;
  const resetSlot = (slot: FisherSlot): FisherSlot => {
    if (slot.state === 'RAISING' || slot.state === 'READY') {
      return {
        ...slot,
        state: 'IDLE',
        pressStartedAtMs: null,
        readyAtMs: null,
        exhaustionAtMs: null,
      };
    }
    return slot;
  };
  return {
    ...round,
    players: [resetSlot(round.players[0]), resetSlot(round.players[1])],
  };
}

interface MutableRound {
  roundNumber: number;
  isSuddenDeath: boolean;
  seed: number;
  startTimeMs: number;
  currentTimeMs: number;
  curve: HpCurve;
  nextCurveIdx: number;
  whaleHp: number;
  fogEnteredAtMs: number | null;
  players: [FisherSlot, FisherSlot];
  status: 'ACTIVE' | 'ENDED';
  outcome: RoundOutcome | null;
  log: RoundLogEvent[];
}

function advanceTimersTo(
  m: MutableRound,
  targetMs: number,
  config: GameConfig,
  deferExhaustionAtTargetFor?: ReadonlySet<PlayerId>
): void {
  if (m.status !== 'ACTIVE') return;

  // Apply all curve events with absolute time <= targetMs
  while (m.nextCurveIdx < m.curve.events.length && m.status === 'ACTIVE') {
    const ev = m.curve.events[m.nextCurveIdx];
    const absTime = m.startTimeMs + ev.timeMs;
    if (absTime > targetMs) break;

    // First process any player timer transitions strictly before or at absTime
    advancePlayerTimers(m, absTime, config, undefined);

    m.nextCurveIdx += 1;
    if (ev.damage > 0) {
      m.whaleHp = Math.max(0, m.whaleHp - ev.damage);
      if (
        m.fogEnteredAtMs === null &&
        config.fogEnabled &&
        !m.isSuddenDeath &&
        m.whaleHp <= config.fogThresholdHp
      ) {
        m.fogEnteredAtMs = absTime;
      }
      m.log.push({
        type: 'LIGHTNING',
        timeMs: absTime,
        event: ev,
        whaleHpAfter: m.whaleHp,
      });

      if (m.whaleHp <= 0) {
        finishRound(m, {
          kind: 'ESCAPED_LIGHTNING',
          winner: null,
          resolvedAtMs: absTime,
          whaleHpAtResolution: 0,
          headline: 'IT GOT AWAY',
          shortByHp: null,
          draggedPlayers: getDraggedPlayers(m.players),
        });
        return;
      }
    }
  }

  if (m.status === 'ACTIVE') {
    advancePlayerTimers(m, targetMs, config, deferExhaustionAtTargetFor);
  }
}

function advancePlayerTimers(
  m: MutableRound,
  targetMs: number,
  config: GameConfig,
  deferExhaustionAtTargetFor?: ReadonlySet<PlayerId>
): void {
  for (const pid of [0, 1] as const) {
    let slot = m.players[pid];

    // Recover from FAKE_COOLDOWN or EXHAUSTED
    if (
      (slot.state === 'FAKE_COOLDOWN' || slot.state === 'EXHAUSTED') &&
      slot.recoveryEndsAtMs !== null &&
      targetMs >= slot.recoveryEndsAtMs
    ) {
      slot = {
        ...slot,
        state: 'IDLE',
        recoveryEndsAtMs: null,
      };
    }

    // RAISING -> READY at exact pressStartedAtMs + raiseDurationMs
    if (
      slot.state === 'RAISING' &&
      slot.readyAtMs !== null &&
      targetMs >= slot.readyAtMs
    ) {
      const readyAt = slot.readyAtMs;
      slot = {
        ...slot,
        state: 'READY',
      };
      m.log.push({ type: 'TIP_GLINT', timeMs: readyAt, player: pid });
    }

    // READY -> EXHAUSTED strictly AFTER pressStartedAtMs + exhaustionDurationMs
    // Spec: "按住 350～1500 ms 後放開：出手；按住超過 1500 ms：力竭"
    if (slot.state === 'READY' && slot.exhaustionAtMs !== null) {
      const shouldDeferExactBoundary =
        deferExhaustionAtTargetFor?.has(pid) && targetMs === slot.exhaustionAtMs;
      if (targetMs > slot.exhaustionAtMs && !shouldDeferExactBoundary) {
        const exhaustTime = slot.exhaustionAtMs;
        slot = {
          ...slot,
          state: 'EXHAUSTED',
          pressStartedAtMs: null,
          readyAtMs: null,
          exhaustionAtMs: null,
          recoveryEndsAtMs: exhaustTime + config.exhaustionStunMs,
        };
        m.log.push({ type: 'EXHAUSTED', timeMs: exhaustTime, player: pid });

        // If targetMs has already passed the entire stun duration too
        if (slot.recoveryEndsAtMs !== null && targetMs >= slot.recoveryEndsAtMs) {
          slot = { ...slot, state: 'IDLE', recoveryEndsAtMs: null };
        }
      }
    }

    m.players[pid] = slot;
  }
}

function getDraggedPlayers(players: readonly [FisherSlot, FisherSlot]): PlayerId[] {
  const dragged: PlayerId[] = [];
  if (players[0].wasDragged) dragged.push(0);
  if (players[1].wasDragged) dragged.push(1);
  return dragged;
}

function finishRound(m: MutableRound, outcome: RoundOutcome): void {
  m.status = 'ENDED';
  m.outcome = outcome;
  m.log.push({
    type: 'ROUND_END',
    timeMs: outcome.resolvedAtMs,
    outcome,
  });
}

function isReleaseAStrike(
  slot: FisherSlot,
  releaseTimeMs: number,
  config: GameConfig
): boolean {
  if (
    (slot.state !== 'RAISING' && slot.state !== 'READY') ||
    slot.pressStartedAtMs === null ||
    !slot.hasStrike
  ) {
    return false;
  }
  const holdMs = releaseTimeMs - slot.pressStartedAtMs;
  return holdMs >= config.raiseDurationMs && holdMs <= config.exhaustionDurationMs;
}

/**
 * Pure deterministic round advancement.
 * Processes all player inputs sorted by `timestampMs`, interleaved with lightning
 * impacts and harpoon raise/exhaustion timers up to `nowMs`.
 */
export function stepRound(
  round: RoundState,
  inputs: readonly PlayerInputEvent[],
  nowMs: number,
  config: GameConfig
): RoundState {
  if (round.status === 'ENDED') {
    return { ...round, currentTimeMs: Math.max(round.currentTimeMs, nowMs) };
  }

  const m: MutableRound = {
    roundNumber: round.roundNumber,
    isSuddenDeath: round.isSuddenDeath,
    seed: round.seed,
    startTimeMs: round.startTimeMs,
    currentTimeMs: round.currentTimeMs,
    curve: round.curve,
    nextCurveIdx: round.nextCurveIdx,
    whaleHp: round.whaleHp,
    fogEnteredAtMs: round.fogEnteredAtMs,
    players: [round.players[0], round.players[1]],
    status: round.status,
    outcome: round.outcome,
    log: [...round.log],
  };

  // Sort inputs strictly by timestampMs while NEVER inverting arrival order for the SAME player!
  // For different players at identical timestamps, keep RELEASEs adjacent so CLASH triggers cleanly.
  const sortedInputs = inputs
    .map((ev, idx) => ({ ev, idx }))
    .filter(({ ev }) => ev.timestampMs >= round.currentTimeMs && ev.timestampMs <= nowMs)
    .sort((a, b) => {
      if (a.ev.timestampMs !== b.ev.timestampMs) {
        return a.ev.timestampMs - b.ev.timestampMs;
      }
      if (a.ev.player === b.ev.player) {
        return a.idx - b.idx;
      }
      if (a.ev.type !== b.ev.type) {
        return a.ev.type === 'RELEASE' ? -1 : 1;
      }
      return a.ev.player - b.ev.player;
    })
    .map(({ ev }) => ev);

  let i = 0;
  while (i < sortedInputs.length && m.status === 'ACTIVE') {
    const ev = sortedInputs[i];

    // Check for simultaneous strike clash with next input event from the other player
    const nextEv = i + 1 < sortedInputs.length ? sortedInputs[i + 1] : null;
    if (
      ev.type === 'RELEASE' &&
      nextEv &&
      nextEv.type === 'RELEASE' &&
      nextEv.player !== ev.player &&
      nextEv.timestampMs - ev.timestampMs <= config.clashWindowMs
    ) {
      const deferSet = new Set<PlayerId>([ev.player, nextEv.player]);
      advanceTimersTo(m, ev.timestampMs, config, deferSet);
      if (m.status !== 'ACTIVE') break;

      const s1 = m.players[ev.player];
      const s2 = m.players[nextEv.player];
      const strike1 = isReleaseAStrike(s1, ev.timestampMs, config);
      const strike2 = isReleaseAStrike(s2, nextEv.timestampMs, config);

      if (strike1 && strike2) {
        // Simultaneous strike clash! Harpoons bounce off, BOTH players retain their strike!
        const clashTime = nextEv.timestampMs;
        for (const pid of [ev.player, nextEv.player] as const) {
          m.players[pid] = {
            ...m.players[pid],
            state: 'IDLE',
            pressStartedAtMs: null,
            readyAtMs: null,
            exhaustionAtMs: null,
          };
        }
        m.log.push({ type: 'CLASH', timeMs: clashTime, whaleHp: m.whaleHp });
        i += 2;
        continue;
      }
    }

    // Normal single input processing
    const deferSet =
      ev.type === 'RELEASE' ? new Set<PlayerId>([ev.player]) : undefined;
    advanceTimersTo(m, ev.timestampMs, config, deferSet);
    if (m.status !== 'ACTIVE') break;

    const slot = m.players[ev.player];

    if (ev.type === 'PRESS') {
      if (slot.state === 'IDLE' && slot.hasStrike) {
        m.players[ev.player] = {
          ...slot,
          state: 'RAISING',
          pressStartedAtMs: ev.timestampMs,
          readyAtMs: ev.timestampMs + config.raiseDurationMs,
          exhaustionAtMs: ev.timestampMs + config.exhaustionDurationMs,
        };
        m.log.push({
          type: 'RAISE_START',
          timeMs: ev.timestampMs,
          player: ev.player,
        });
      }
    } else if (ev.type === 'RELEASE') {
      if (
        (slot.state === 'RAISING' || slot.state === 'READY') &&
        slot.pressStartedAtMs !== null
      ) {
        const holdMs = ev.timestampMs - slot.pressStartedAtMs;

        if (holdMs < config.raiseDurationMs) {
          // FAKE! Does not consume strike opportunity
          m.players[ev.player] = {
            ...slot,
            state: 'FAKE_COOLDOWN',
            pressStartedAtMs: null,
            readyAtMs: null,
            exhaustionAtMs: null,
            recoveryEndsAtMs: ev.timestampMs + config.fakeCooldownMs,
            fakeCount: slot.fakeCount + 1,
            lastFakeAtMs: ev.timestampMs,
          };
          m.log.push({
            type: 'FAKE',
            timeMs: ev.timestampMs,
            player: ev.player,
            holdMs,
          });

          const other: PlayerId = ev.player === 0 ? 1 : 0;
          const otherFake = m.players[other].lastFakeAtMs;
          if (otherFake !== null && ev.timestampMs - otherFake <= 600) {
            m.log.push({ type: 'BOTH_FAKE', timeMs: ev.timestampMs });
          }
        } else if (holdMs <= config.exhaustionDurationMs && slot.hasStrike) {
          // COMMITTED STRIKE! Consumes this player's sole strike for the round
          const hpBefore = m.whaleHp;
          if (hpBefore <= config.harpoonDamage) {
            // KILL!
            m.whaleHp = 0;
            m.players[ev.player] = {
              ...slot,
              state: 'SPENT',
              hasStrike: false,
              pressStartedAtMs: null,
              readyAtMs: null,
              exhaustionAtMs: null,
              lastStrikeTimeMs: ev.timestampMs,
              lastStrikeWhaleHpBefore: hpBefore,
            };
            m.log.push({
              type: 'STRIKE_KILL',
              timeMs: ev.timestampMs,
              player: ev.player,
              hpBefore,
            });
            finishRound(m, {
              kind: 'KILL',
              winner: ev.player,
              resolvedAtMs: ev.timestampMs,
              whaleHpAtResolution: hpBefore,
              headline: 'PERFECT STEAL',
              shortByHp: null,
              draggedPlayers: getDraggedPlayers(m.players),
            });
          } else {
            // MISS! Still deals harpoonDamage (150), pushing whale into opponent's kill range!
            const shortByHp = hpBefore - config.harpoonDamage;
            const hpAfter = hpBefore - config.harpoonDamage;
            m.whaleHp = hpAfter;
            if (
              m.fogEnteredAtMs === null &&
              config.fogEnabled &&
              !m.isSuddenDeath &&
              m.whaleHp <= config.fogThresholdHp
            ) {
              m.fogEnteredAtMs = ev.timestampMs;
            }
            m.players[ev.player] = {
              ...slot,
              state: 'SPENT',
              hasStrike: false,
              pressStartedAtMs: null,
              readyAtMs: null,
              exhaustionAtMs: null,
              lastStrikeTimeMs: ev.timestampMs,
              lastStrikeWhaleHpBefore: hpBefore,
              wasDragged: true,
            };
            m.log.push({
              type: 'STRIKE_MISS',
              timeMs: ev.timestampMs,
              player: ev.player,
              hpBefore,
              hpAfter,
              shortByHp,
            });

            // Check if the rival baited this early strike with a recent FAKE (within 700 ms)!
            const other: PlayerId = ev.player === 0 ? 1 : 0;
            const otherFakeAt = m.players[other].lastFakeAtMs;
            if (otherFakeAt !== null && ev.timestampMs - otherFakeAt <= 700) {
              m.log.push({
                type: 'BAITED',
                timeMs: ev.timestampMs,
                baiter: other,
                victim: ev.player,
              });
            }

            // Check if BOTH players have now missed & spent their strike
            if (!m.players[other].hasStrike) {
              finishRound(m, {
                kind: 'ESCAPED_BOTH_MISSED',
                winner: null,
                resolvedAtMs: ev.timestampMs,
                whaleHpAtResolution: hpAfter,
                headline: `SHORT BY ${shortByHp} HP`,
                shortByHp,
                draggedPlayers: getDraggedPlayers(m.players),
              });
            }
          }
        }
      }
    }

    i += 1;
  }

  // Advance remaining curve & player timers up to `nowMs`
  if (m.status === 'ACTIVE') {
    advanceTimersTo(m, nowMs, config, undefined);
  }

  m.currentTimeMs = Math.max(m.currentTimeMs, nowMs);

  return {
    roundNumber: m.roundNumber,
    isSuddenDeath: m.isSuddenDeath,
    seed: m.seed,
    startTimeMs: m.startTimeMs,
    currentTimeMs: m.currentTimeMs,
    curve: m.curve,
    nextCurveIdx: m.nextCurveIdx,
    whaleHp: m.whaleHp,
    fogEnteredAtMs: m.fogEnteredAtMs,
    players: m.players,
    status: m.status,
    outcome: m.outcome,
    log: m.log,
  };
}

/**
 * Steps the active match's current round and updates match scores if the round ended.
 */
export function stepMatch(
  match: MatchState,
  inputs: readonly PlayerInputEvent[],
  nowMs: number,
  config: GameConfig
): MatchState {
  if (match.status === 'FINISHED') return match;

  const prevStatus = match.currentRound.status;
  const nextRound = stepRound(match.currentRound, inputs, nowMs, config);

  if (prevStatus === 'ACTIVE' && nextRound.status === 'ENDED' && nextRound.outcome) {
    const scores: [number, number] = [match.scores[0], match.scores[1]];
    if (nextRound.outcome.winner !== null) {
      scores[nextRound.outcome.winner] += 1;
    }

    const completedRounds = [...match.completedRounds, nextRound.outcome];
    const stats = accumulateRoundStats(match.stats, nextRound.log);
    let matchStatus: MatchState['status'] = 'IN_PROGRESS';
    let matchWinner: PlayerId | null = null;

    // First to winsToWinMatch (3)
    if (scores[0] >= config.winsToWinMatch) {
      matchStatus = 'FINISHED';
      matchWinner = 0;
    } else if (scores[1] >= config.winsToWinMatch) {
      matchStatus = 'FINISHED';
      matchWinner = 1;
    } else if (nextRound.roundNumber >= config.maxRounds && scores[0] !== scores[1]) {
      // After round 7 (or sudden-death tie-breaker), higher score wins
      matchStatus = 'FINISHED';
      matchWinner = scores[0] > scores[1] ? 0 : 1;
    }

    return {
      ...match,
      scores,
      currentRound: nextRound,
      completedRounds,
      stats,
      status: matchStatus,
      winner: matchWinner,
    };
  }

  return {
    ...match,
    currentRound: nextRound,
  };
}

/**
 * Starts the next round in an IN_PROGRESS match.
 * If regular rounds (7) finished in a tie, opens a Sudden-Death round with fog disabled!
 */
export function startNextRound(
  match: MatchState,
  startTimeMs: number,
  config: GameConfig
): MatchState {
  if (match.status === 'FINISHED') return match;
  if (match.currentRound.status !== 'ENDED') return match;

  const nextNum = match.currentRound.roundNumber + 1;
  const isSuddenDeath = nextNum > config.maxRounds;
  const roundSeed = deriveSeed(match.matchSeed, nextNum);

  return {
    ...match,
    currentRound: createRound({
      roundNumber: nextNum,
      seed: roundSeed,
      startTimeMs,
      isSuddenDeath,
      config,
    }),
  };
}
