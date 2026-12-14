export interface GameConfig {
  // Core whale & harpoon combat values
  whaleMaxHp: number;
  harpoonDamage: number;
  fogThresholdHp: number;
  fogEnabled: boolean;

  // One-button timing windows (ms)
  raiseDurationMs: number;
  exhaustionDurationMs: number;
  fakeCooldownMs: number;
  exhaustionStunMs: number;
  clashWindowMs: number; // 0 = exact event.timeStamp equality required for clash

  // Match structure
  winsToWinMatch: number;
  maxRounds: number;

  // HP curve lightning generation
  lightningIntervalMinMs: number;
  lightningIntervalMaxMs: number;
  normalDamageMin: number;
  normalDamageMax: number;
  bigLightningChance: number;
  bigLightningDamage: number;
  bigLightningTelegraphMs: number;
  fakeCalmChance: number;
  fakeCalmDurationMs: number;
  targetRoundMinMs: number;
  targetRoundMaxMs: number;

  // Visual / Flow timings (ms)
  resultDisplayMs: number;
  readySoloTimeoutMs: number;
  matchEndIdleTimeoutMs: number;
}

export const DEFAULT_CONFIG: Readonly<GameConfig> = Object.freeze({
  whaleMaxHp: 1000,
  harpoonDamage: 150,
  fogThresholdHp: 300,
  fogEnabled: true,

  raiseDurationMs: 350,
  exhaustionDurationMs: 1500,
  fakeCooldownMs: 400,
  exhaustionStunMs: 1000,
  clashWindowMs: 0,

  winsToWinMatch: 3,
  maxRounds: 7,

  lightningIntervalMinMs: 250,
  lightningIntervalMaxMs: 900,
  normalDamageMin: 20,
  normalDamageMax: 90,
  bigLightningChance: 0.1,
  bigLightningDamage: 120,
  bigLightningTelegraphMs: 400,
  fakeCalmChance: 0.1,
  fakeCalmDurationMs: 1200,
  targetRoundMinMs: 8000,
  targetRoundMaxMs: 12000,

  resultDisplayMs: 2500,
  readySoloTimeoutMs: 3000,
  matchEndIdleTimeoutMs: 15000,
});

export function createConfig(overrides: Partial<GameConfig> = {}): GameConfig {
  return {
    ...DEFAULT_CONFIG,
    ...overrides,
  };
}
