import type { GameConfig } from './config';
import { createRng } from './rng';

export type CurveEventKind = 'NORMAL' | 'BIG' | 'FAKE_CALM';

export interface HpCurveEvent {
  readonly id: number;
  readonly kind: CurveEventKind;
  readonly timeMs: number;
  readonly damage: number;
  /** For BIG lightning, flash warning starts `bigLightningTelegraphMs` earlier */
  readonly telegraphAtMs: number | null;
}

export interface HpCurve {
  readonly seed: number;
  readonly events: readonly HpCurveEvent[];
  readonly naturalDeathMs: number;
}

/**
 * Generates a deterministic chronological sequence of storm events that drains
 * the Cloud Whale's HP from `whaleMaxHp` to 0 within [targetRoundMinMs, targetRoundMaxMs].
 *
 * Pure function: depends solely on (seed, config).
 */
export function generateHpCurve(seed: number, config: GameConfig): HpCurve {
  const rng = createRng(seed);

  interface RawEvent {
    kind: CurveEventKind;
    timeMs: number;
    damage: number;
  }

  const raw: RawEvent[] = [];
  let cursorMs = rng.nextInt(320, 620);
  let remainingHp = config.whaleMaxHp;
  let guard = 0;

  while (remainingHp > 0 && guard < 200) {
    guard += 1;
    const roll = rng.next();

    if (roll < config.fakeCalmChance && raw.length > 0 && remainingHp > config.normalDamageMax) {
      // Fake calm pause: 1200 ms of tense silence before next bolt
      raw.push({
        kind: 'FAKE_CALM',
        timeMs: cursorMs,
        damage: 0,
      });
      cursorMs += config.fakeCalmDurationMs;
      continue;
    }

    const isBig =
      roll >= config.fakeCalmChance &&
      roll < config.fakeCalmChance + config.bigLightningChance;

    const damage = isBig
      ? config.bigLightningDamage
      : rng.nextInt(config.normalDamageMin, config.normalDamageMax);

    raw.push({
      kind: isBig ? 'BIG' : 'NORMAL',
      timeMs: cursorMs,
      damage,
    });

    remainingHp -= damage;
    if (remainingHp > 0) {
      cursorMs += rng.nextInt(
        config.lightningIntervalMinMs,
        config.lightningIntervalMaxMs
      );
    }
  }

  const rawEndMs = raw.length > 0 ? raw[raw.length - 1].timeMs : config.targetRoundMinMs;

  // Keep every round inside the spec's 8-12s target pacing window
  let scale = 1;
  if (rawEndMs < config.targetRoundMinMs || rawEndMs > config.targetRoundMaxMs) {
    const targetDuration = rng.nextInt(
      config.targetRoundMinMs,
      config.targetRoundMaxMs
    );
    scale = rawEndMs > 0 ? targetDuration / rawEndMs : 1;
  }

  let prevTime = 0;
  const events: HpCurveEvent[] = raw.map((ev, idx) => {
    const scaled = Math.max(prevTime + 1, Math.round(ev.timeMs * scale));
    prevTime = scaled;
    return {
      id: idx,
      kind: ev.kind,
      timeMs: scaled,
      damage: ev.damage,
      telegraphAtMs:
        ev.kind === 'BIG'
          ? Math.max(0, scaled - config.bigLightningTelegraphMs)
          : null,
    };
  });

  const naturalDeathMs =
    events.length > 0 ? events[events.length - 1].timeMs : config.targetRoundMinMs;

  return {
    seed: seed >>> 0,
    events,
    naturalDeathMs,
  };
}
