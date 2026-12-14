import type { GameConfig } from './config';
import {
  getPublicRoundView,
  type PlayerId,
  type PlayerInputEvent,
  type PublicRoundView,
  type RoundState,
} from './match';
import { createRng, deriveSeed, type SeededRng } from './rng';

export type BotDifficulty = 'DRIZZLE' | 'GALE' | 'TYPHOON';

export type BotArchetype =
  | 'DRIZZLE'
  | 'GALE'
  | 'TYPHOON'
  | 'EARLY_RUSH'
  | 'PATIENT_WAIT'
  | 'SHARP_145'
  | 'FAKER_BAITER'
  | 'REACTIVE_COUNTER';

export interface BotProfile {
  readonly id: BotArchetype;
  readonly label: string;
  /** Minimum human-like reaction delay in ms (spec: 220..450 ms) */
  readonly reactionMinMs: number;
  /** Maximum human-like reaction delay in ms (spec: 220..450 ms) */
  readonly reactionMaxMs: number;
  /** Target estimated HP at which the bot wants to release its strike */
  readonly targetStrikeHp: number;
  /** Per-round target variance (+/- HP) */
  readonly targetVarianceHp: number;
  /** How far above targetStrikeHp the bot begins pre-raising */
  readonly preRaiseLeadHp: number;
  /** Max fog estimation error (+/- HP) */
  readonly fogErrorHp: number;
  /** Probability of attempting a fake when in the mindgame zone */
  readonly fakeChance: number;
  /** Max fakes per round */
  readonly maxFakes: number;
  /** Probability of getting baited into panic-raising/releasing by opponent's raise/fake */
  readonly baitVulnerability: number;
  /** Whether bot aggressively races when opponent is READY near kill range */
  readonly counterRace: boolean;
  /** Whether bot deliberately lets exhaustion happen (keeps harpoon) if whale HP is way too high */
  readonly smartExhaustionBailout: boolean;
}

export const BOT_PROFILES: Readonly<Record<BotArchetype, BotProfile>> = Object.freeze({
  // --- Solo Mode 3 Difficulties (Section 2) ---
  DRIZZLE: {
    id: 'DRIZZLE',
    label: 'Drizzle',
    reactionMinMs: 340,
    reactionMaxMs: 450,
    targetStrikeHp: 145,
    targetVarianceHp: 35,
    preRaiseLeadHp: 85,
    fogErrorHp: 55,
    fakeChance: 0.16,
    maxFakes: 1,
    baitVulnerability: 0.55,
    counterRace: false,
    smartExhaustionBailout: false,
  },
  GALE: {
    id: 'GALE',
    label: 'Gale',
    reactionMinMs: 270,
    reactionMaxMs: 380,
    targetStrikeHp: 138,
    targetVarianceHp: 20,
    preRaiseLeadHp: 95,
    fogErrorHp: 32,
    fakeChance: 0.38,
    maxFakes: 2,
    baitVulnerability: 0.3,
    counterRace: true,
    smartExhaustionBailout: true,
  },
  TYPHOON: {
    id: 'TYPHOON',
    label: 'Typhoon',
    reactionMinMs: 220,
    reactionMaxMs: 310,
    targetStrikeHp: 140,
    targetVarianceHp: 12,
    preRaiseLeadHp: 105,
    fogErrorHp: 18,
    fakeChance: 0.56,
    maxFakes: 3,
    baitVulnerability: 0.14,
    counterRace: true,
    smartExhaustionBailout: true,
  },

  // --- 5 Pure Benchmark Archetypes for 10,000-Match Balance Simulation (Stage 3) ---
  // All 5 share identical human fog uncertainty (fogErrorHp = 45) so differences come purely from strategy!
  EARLY_RUSH: {
    id: 'EARLY_RUSH',
    label: 'Early Rush (Greedy)',
    reactionMinMs: 220,
    reactionMaxMs: 320,
    targetStrikeHp: 178,
    targetVarianceHp: 16,
    preRaiseLeadHp: 115,
    fogErrorHp: 45,
    fakeChance: 0.0,
    maxFakes: 0,
    baitVulnerability: 0.35,
    counterRace: true,
    smartExhaustionBailout: false,
  },
  PATIENT_WAIT: {
    id: 'PATIENT_WAIT',
    label: 'Patient Wait (Safe Late)',
    reactionMinMs: 230,
    reactionMaxMs: 340,
    targetStrikeHp: 104,
    targetVarianceHp: 12,
    preRaiseLeadHp: 85,
    fogErrorHp: 45,
    fakeChance: 0.0,
    maxFakes: 0,
    baitVulnerability: 0.08,
    counterRace: false,
    smartExhaustionBailout: true,
  },
  SHARP_145: {
    id: 'SHARP_145',
    label: 'Sharp 145 (Razor Edge)',
    reactionMinMs: 230,
    reactionMaxMs: 330,
    targetStrikeHp: 144,
    targetVarianceHp: 10,
    preRaiseLeadHp: 95,
    fogErrorHp: 45,
    fakeChance: 0.04,
    maxFakes: 1,
    baitVulnerability: 0.48,
    counterRace: true,
    smartExhaustionBailout: true,
  },
  FAKER_BAITER: {
    id: 'FAKER_BAITER',
    label: 'Faker Baiter (Feint Heavy)',
    reactionMinMs: 230,
    reactionMaxMs: 340,
    targetStrikeHp: 132,
    targetVarianceHp: 12,
    preRaiseLeadHp: 90,
    fogErrorHp: 45,
    fakeChance: 0.78,
    maxFakes: 4,
    baitVulnerability: 0.12,
    counterRace: true,
    smartExhaustionBailout: true,
  },
  REACTIVE_COUNTER: {
    id: 'REACTIVE_COUNTER',
    label: 'Reactive Counter',
    reactionMinMs: 220,
    reactionMaxMs: 320,
    targetStrikeHp: 120,
    targetVarianceHp: 12,
    preRaiseLeadHp: 90,
    fogErrorHp: 45,
    fakeChance: 0.15,
    maxFakes: 1,
    baitVulnerability: 0.68,
    counterRace: true,
    smartExhaustionBailout: true,
  },
});

/**
 * Strictly public lightning observation (time & big-telegraph status only).
 * Damage values are NEVER exposed so the bot has zero access to hidden fog HP.
 */
export interface PublicLightningPulse {
  readonly timeMs: number;
  readonly isBig: boolean;
}

/**
 * The ONLY input the bot is permitted to read.
 * Guaranteed by TypeScript type to exclude real whale HP during fog and future curve events.
 */
export interface BotObservation {
  readonly publicView: PublicRoundView;
  readonly nowMs: number;
  readonly lightnings: readonly PublicLightningPulse[];
}

/**
 * Extracts a strictly public BotObservation from a RoundState.
 * Never copies `round.whaleHp` (uses `getPublicRoundView`), never copies `round.curve`,
 * and strips all damage numbers from lightning logs.
 */
export function buildBotObservation(
  round: RoundState,
  nowMs: number,
  config: GameConfig
): BotObservation {
  const publicView = getPublicRoundView(round, config);
  const lightnings: PublicLightningPulse[] = [];
  for (const ev of round.log) {
    if (ev.type === 'LIGHTNING') {
      lightnings.push({
        timeMs: ev.timeMs,
        isBig: ev.event.kind === 'BIG',
      });
    }
  }
  return {
    publicView,
    nowMs,
    lightnings,
  };
}

type PendingIntent =
  | { readonly kind: 'PRESS_REAL'; readonly executeAtMs: number; readonly baitedPanic: boolean }
  | { readonly kind: 'PRESS_FAKE'; readonly executeAtMs: number; readonly fakeHoldMs: number }
  | { readonly kind: 'RELEASE_STRIKE'; readonly executeAtMs: number };

export interface BotBrainState {
  readonly player: PlayerId;
  readonly profile: BotProfile;
  readonly roundNumber: number;
  readonly rngState: number;
  readonly roundTargetHp: number;
  readonly fogBiasHp: number;
  readonly lastKnownVisibleHp: number;
  readonly inFog: boolean;
  readonly estimatedHp: number;
  readonly processedLightningCount: number;
  readonly accountedOpponentMiss: boolean;
  readonly lastFakeDecisionAtMs: number;
  readonly prevOpponentState: string;
  readonly activeHoldIntent: 'NONE' | 'REAL' | 'FAKE';
  readonly activeFakeHoldMs: number;
  readonly activeBaitedPanic: boolean;
  readonly pending: PendingIntent | null;
}

/**
 * Creates a deterministic seeded BotBrainState for a new round.
 */
export function createBotBrain(params: {
  player: PlayerId;
  archetype: BotArchetype;
  seed: number;
  roundNumber: number;
  config: GameConfig;
}): BotBrainState {
  const profile = BOT_PROFILES[params.archetype];
  const initSeed = deriveSeed(params.seed, params.roundNumber * 31 + params.player * 17 + 7);
  const rng = createRng(initSeed);

  const variance = rng.nextInt(-profile.targetVarianceHp, profile.targetVarianceHp);
  const roundTargetHp = Math.max(40, profile.targetStrikeHp + variance);
  const fogBiasHp = rng.nextInt(-profile.fogErrorHp, profile.fogErrorHp);

  return {
    player: params.player,
    profile,
    roundNumber: params.roundNumber,
    rngState: nextRngSeed(rng),
    roundTargetHp,
    fogBiasHp,
    lastKnownVisibleHp: params.config.whaleMaxHp,
    inFog: false,
    estimatedHp: params.config.whaleMaxHp,
    processedLightningCount: 0,
    accountedOpponentMiss: false,
    lastFakeDecisionAtMs: -9999,
    prevOpponentState: 'IDLE',
    activeHoldIntent: 'NONE',
    activeFakeHoldMs: 0,
    activeBaitedPanic: false,
    pending: null,
  };
}

function nextRngSeed(rng: SeededRng): number {
  return Math.floor(rng.next() * 0xffffffff) >>> 0;
}

export interface BotStepResult {
  readonly brain: BotBrainState;
  readonly inputs: readonly PlayerInputEvent[];
}

/**
 * Pure deterministic bot tick. Reads ONLY `BotObservation` (never real whale HP in fog).
 */
export function stepBot(
  brain: BotBrainState,
  obs: BotObservation,
  config: GameConfig
): BotStepResult {
  const { publicView, nowMs, lightnings } = obs;

  if (publicView.status !== 'ACTIVE') {
    return { brain, inputs: [] };
  }

  const rng = createRng(brain.rngState);
  const profile = brain.profile;
  const selfSlot = publicView.players[brain.player];
  const oppPlayer: PlayerId = brain.player === 0 ? 1 : 0;
  const oppSlot = publicView.players[oppPlayer];

  let lastKnownVisibleHp = brain.lastKnownVisibleHp;
  let inFog = brain.inFog;
  let estimatedHp = brain.estimatedHp;
  let processedLightningCount = brain.processedLightningCount;
  let accountedOpponentMiss = brain.accountedOpponentMiss;
  let lastFakeDecisionAtMs = brain.lastFakeDecisionAtMs;
  let activeHoldIntent = brain.activeHoldIntent;
  let activeFakeHoldMs = brain.activeFakeHoldMs;
  let activeBaitedPanic = brain.activeBaitedPanic;
  let pending = brain.pending;

  // 1. Update strictly public HP estimate (never peeking real HP during fog!)
  if (publicView.visibleHp !== null) {
    lastKnownVisibleHp = publicView.visibleHp;
    estimatedHp = publicView.visibleHp;
    inFog = false;
    processedLightningCount = lightnings.length;
    if (oppSlot.wasDragged) {
      accountedOpponentMiss = true;
    }
  } else {
    // Fog is active! Use imperfect fog estimation starting from last public visible HP
    if (!inFog) {
      inFog = true;
      // Anchor at/below fogThresholdHp with seeded estimation error
      const anchor = Math.min(config.fogThresholdHp, lastKnownVisibleHp);
      estimatedHp = Math.max(10, anchor + brain.fogBiasHp);
    }

    // Account for each newly observed lightning pulse (imperfect damage estimate!)
    if (lightnings.length > processedLightningCount) {
      for (let i = processedLightningCount; i < lightnings.length; i++) {
        const pulse = lightnings[i];
        const avgNormal = Math.round((config.normalDamageMin + config.normalDamageMax) / 2);
        const estDmg = pulse.isBig
          ? config.bigLightningDamage + rng.nextInt(-12, 12)
          : avgNormal + rng.nextInt(-22, 22);
        estimatedHp = Math.max(0, estimatedHp - Math.max(10, estDmg));
      }
      processedLightningCount = lightnings.length;
    }

    // Public observation: if opponent just got dragged by a missed harpoon, subtract harpoonDamage
    if (oppSlot.wasDragged && !accountedOpponentMiss) {
      accountedOpponentMiss = true;
      estimatedHp = Math.max(0, estimatedHp - config.harpoonDamage);
    }
  }

  const inputs: PlayerInputEvent[] = [];

  // Reset hold intent if external state transitioned (e.g., clash, exhaustion, cooldown)
  if (selfSlot.state !== 'RAISING' && selfSlot.state !== 'READY') {
    activeHoldIntent = 'NONE';
    activeBaitedPanic = false;
    if (pending?.kind === 'RELEASE_STRIKE') {
      pending = null;
    }
  }

  // If bot has already spent its sole strike, do nothing further
  if (!selfSlot.hasStrike) {
    return {
      brain: {
        ...brain,
        rngState: nextRngSeed(rng),
        lastKnownVisibleHp,
        inFog,
        estimatedHp,
        processedLightningCount,
        accountedOpponentMiss,
        prevOpponentState: oppSlot.state,
        activeHoldIntent: 'NONE',
        activeBaitedPanic: false,
        pending: null,
      },
      inputs,
    };
  }

  const reactionDelay = () => rng.nextInt(profile.reactionMinMs, profile.reactionMaxMs);
  const opponentStartedRaising =
    brain.prevOpponentState !== 'RAISING' &&
    brain.prevOpponentState !== 'READY' &&
    (oppSlot.state === 'RAISING' || oppSlot.state === 'READY');
  const opponentJustGlinted =
    brain.prevOpponentState !== 'READY' && oppSlot.state === 'READY';
  const opponentJustFaked =
    brain.prevOpponentState === 'RAISING' && oppSlot.state === 'FAKE_COOLDOWN';
  const opponentJustMissed =
    oppSlot.wasDragged && brain.prevOpponentState !== 'SPENT';

  // 2. Execute pending scheduled action if its reaction delay timer has arrived
  if (pending !== null && nowMs >= pending.executeAtMs) {
    if (
      (pending.kind === 'PRESS_REAL' || pending.kind === 'PRESS_FAKE') &&
      selfSlot.state === 'IDLE'
    ) {
      inputs.push({ player: brain.player, type: 'PRESS', timestampMs: nowMs });
      if (pending.kind === 'PRESS_FAKE') {
        activeHoldIntent = 'FAKE';
        activeFakeHoldMs = pending.fakeHoldMs;
        activeBaitedPanic = false;
      } else {
        activeHoldIntent = 'REAL';
        activeBaitedPanic = pending.baitedPanic;
      }
      pending = null;
    } else if (
      pending.kind === 'RELEASE_STRIKE' &&
      (selfSlot.state === 'RAISING' || selfSlot.state === 'READY')
    ) {
      const holdMs =
        selfSlot.pressStartedAtMs !== null ? nowMs - selfSlot.pressStartedAtMs : 0;
      if (holdMs >= config.raiseDurationMs && holdMs <= config.exhaustionDurationMs) {
        inputs.push({ player: brain.player, type: 'RELEASE', timestampMs: nowMs });
        activeHoldIntent = 'NONE';
        activeBaitedPanic = false;
        pending = null;
      }
    } else if (
      pending.kind === 'PRESS_REAL' ||
      pending.kind === 'PRESS_FAKE'
    ) {
      // Stale press while in cooldown/exhausted: cancel so bot re-evaluates cleanly
      if (nowMs - pending.executeAtMs > 250) {
        pending = null;
      }
    }
  }

  // 3. Decision-making while IDLE (no pending action yet)
  if (selfSlot.state === 'IDLE' && pending === null) {
    const preRaiseThreshold =
      brain.roundTargetHp +
      profile.preRaiseLeadHp +
      (publicView.bigLightningTelegraphActive ? 75 : 0);

    // Priority A: Opponent just missed and handed us a killable (or near-killable) whale!
    if (
      opponentJustMissed &&
      estimatedHp <= config.harpoonDamage + 35
    ) {
      pending = {
        kind: 'PRESS_REAL',
        executeAtMs: nowMs + reactionDelay(),
        baitedPanic: false,
      };
    }
    // Priority C: Proactive psychological FAKE in the 170..420 HP tension zone
    // Checked BEFORE pre-raise so feint specialists actually bait before committing!
    else if (
      profile.fakeChance > 0 &&
      selfSlot.fakeCount < profile.maxFakes &&
      oppSlot.hasStrike &&
      estimatedHp <= 420 &&
      estimatedHp >= 170 &&
      nowMs - lastFakeDecisionAtMs >= 520
    ) {
      lastFakeDecisionAtMs = nowMs;
      if (rng.next() < profile.fakeChance) {
        const minFake = Math.min(120, Math.max(60, config.raiseDurationMs - 160));
        const maxFake = Math.max(minFake + 20, config.raiseDurationMs - 65);
        pending = {
          kind: 'PRESS_FAKE',
          executeAtMs: nowMs + rng.nextInt(60, 180),
          fakeHoldMs: rng.nextInt(minFake, maxFake),
        };
      }
    }
    // Priority B: Whale estimated HP is in our pre-raise approach window
    else if (estimatedHp <= preRaiseThreshold) {
      pending = {
        kind: 'PRESS_REAL',
        executeAtMs: nowMs + reactionDelay(),
        baitedPanic: false,
      };
    }
    // Priority D: Opponent raised or glinted while whale is in tension range (<= 380 HP)
    else if (
      (opponentStartedRaising || opponentJustGlinted) &&
      estimatedHp <= 380 &&
      oppSlot.hasStrike
    ) {
      const isBaited = rng.next() < profile.baitVulnerability;
      if (isBaited) {
        // Fooled! Raises immediately and may panic-release when armed
        pending = {
          kind: 'PRESS_REAL',
          executeAtMs: nowMs + reactionDelay(),
          baitedPanic: estimatedHp <= 330,
        };
      } else if (profile.counterRace && opponentJustGlinted && estimatedHp <= 250) {
        // Disciplined counter-raise after seeing TIP_GLINT
        pending = {
          kind: 'PRESS_REAL',
          executeAtMs: nowMs + reactionDelay(),
          baitedPanic: false,
        };
      }
    }
  }

  // 4. Decision-making while holding harpoon (RAISING or READY)
  if (
    (selfSlot.state === 'RAISING' || selfSlot.state === 'READY') &&
    selfSlot.pressStartedAtMs !== null
  ) {
    const holdMs = nowMs - selfSlot.pressStartedAtMs;

    if (activeHoldIntent === 'FAKE') {
      // Release cleanly before raiseDurationMs to perform a fake!
      if (holdMs >= activeFakeHoldMs && holdMs < config.raiseDurationMs) {
        inputs.push({ player: brain.player, type: 'RELEASE', timestampMs: nowMs });
        activeHoldIntent = 'NONE';
      }
    } else if (activeHoldIntent === 'REAL' && pending === null) {
      // Psychological flinch check: if already holding and opponent flicks a fake/raise in tension range
      if (
        (opponentJustFaked || opponentStartedRaising) &&
        estimatedHp <= 300 &&
        !activeBaitedPanic &&
        rng.next() < profile.baitVulnerability
      ) {
        activeBaitedPanic = true;
      }

      // Ready to strike (>= 350 ms)
      if (holdMs >= config.raiseDurationMs) {
        const nearExhaustion = holdMs >= config.exhaustionDurationMs - 160;
        const shouldCommitKill = estimatedHp <= brain.roundTargetHp;
        const shouldPunishMiss =
          oppSlot.wasDragged && estimatedHp <= config.harpoonDamage + 30;
        const shouldCounterRace =
          profile.counterRace &&
          oppSlot.state === 'READY' &&
          estimatedHp <= config.harpoonDamage + 25;

        if (activeBaitedPanic) {
          // Got baited by opponent's feint — panic-strikes right after arming!
          pending = {
            kind: 'RELEASE_STRIKE',
            executeAtMs: nowMs + rng.nextInt(40, 140),
          };
          activeBaitedPanic = false;
        } else if (shouldCommitKill || shouldPunishMiss || shouldCounterRace) {
          // Commit strike with realistic reaction micro-jitter
          inputs.push({ player: brain.player, type: 'RELEASE', timestampMs: nowMs });
          activeHoldIntent = 'NONE';
        } else if (nearExhaustion) {
          // Running out of arm stamina!
          // Smart bots allow exhaustion (keep harpoon!) if whale HP is still far above kill line.
          const tooHighToRisk = estimatedHp > config.harpoonDamage + 55;
          if (!profile.smartExhaustionBailout || !tooHighToRisk) {
            inputs.push({ player: brain.player, type: 'RELEASE', timestampMs: nowMs });
            activeHoldIntent = 'NONE';
          }
        }
      }
    }
  }

  return {
    brain: {
      ...brain,
      rngState: nextRngSeed(rng),
      lastKnownVisibleHp,
      inFog,
      estimatedHp,
      processedLightningCount,
      accountedOpponentMiss,
      lastFakeDecisionAtMs,
      prevOpponentState: oppSlot.state,
      activeHoldIntent,
      activeFakeHoldMs,
      activeBaitedPanic,
      pending,
    },
    inputs,
  };
}
