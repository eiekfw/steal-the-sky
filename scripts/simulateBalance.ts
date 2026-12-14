import { BOT_PROFILES, type BotArchetype } from '../src/core/bot';
import { DEFAULT_CONFIG } from '../src/core/config';
import { runBalanceTournament } from '../src/core/simulation';

const BENCHMARK_ARCHETYPES: readonly BotArchetype[] = [
  'EARLY_RUSH',
  'PATIENT_WAIT',
  'SHARP_145',
  'FAKER_BAITER',
  'REACTIVE_COUNTER',
];

const DIFFICULTY_LADDER: readonly BotArchetype[] = [
  'DRIZZLE',
  'GALE',
  'TYPHOON',
];

function pct(v: number): string {
  return `${(v * 100).toFixed(1)}%`;
}

export function runAndPrintBalanceReport(totalMatches = 10000): void {
  const start = performance.now();

  console.log('===================================================================');
  console.log(' STEAL THE SKY — 10,000-MATCH STRATEGY BALANCE SIMULATION');
  console.log('===================================================================');
  console.log(
    `Config: whaleMaxHp=${DEFAULT_CONFIG.whaleMaxHp}, harpoonDamage=${DEFAULT_CONFIG.harpoonDamage}, ` +
      `fogThresholdHp=${DEFAULT_CONFIG.fogThresholdHp}, raiseMs=${DEFAULT_CONFIG.raiseDurationMs}, ` +
      `exhaustMs=${DEFAULT_CONFIG.exhaustionDurationMs}, fakeCdMs=${DEFAULT_CONFIG.fakeCooldownMs}`
  );
  console.log('');

  const report = runBalanceTournament({
    archetypes: BENCHMARK_ARCHETYPES,
    totalMatches,
    baseSeed: 20260113,
    config: DEFAULT_CONFIG,
  });

  // Build head-to-head matrix
  const matrix: Record<string, Record<string, string>> = {};
  for (const a of report.archetypes) {
    matrix[a] = {};
    for (const b of report.archetypes) {
      matrix[a][b] = a === b ? '  —  ' : '';
    }
  }

  for (const p of report.pairwise) {
    matrix[p.a][p.b] = pct(p.aWinRate);
    matrix[p.b][p.a] = pct(1 - p.aWinRate);
  }

  console.log(`Total Matches Simulated: ${report.totalMatches} (${report.pairwise[0]?.matches ?? 0} per matchup, swapped seats)`);
  console.log('');
  console.log('Head-to-Head Win-Rate Matrix (Row vs Column):');
  const colW = 18;
  const header =
    'Strategy'.padEnd(colW) +
    report.archetypes.map((a) => a.slice(0, 14).padStart(15)).join('') +
    '   OVERALL'.padStart(11) +
    '  WORST'.padStart(9);
  console.log(header);
  console.log('-'.repeat(header.length));

  for (const a of report.archetypes) {
    const row =
      a.padEnd(colW) +
      report.archetypes.map((b) => matrix[a][b].padStart(15)).join('') +
      pct(report.overallWinRate[a]).padStart(11) +
      pct(report.worstMatchupWinRate[a]).padStart(9);
    console.log(row);
  }

  console.log('');
  console.log('Pairwise Detail (Avg Rounds & Escape Rate):');
  for (const p of report.pairwise) {
    console.log(
      `  ${p.a.padEnd(17)} vs ${p.b.padEnd(17)} -> ${pct(p.aWinRate).padStart(6)} / ${pct(1 - p.aWinRate).padStart(6)} ` +
        `| avgRounds=${p.avgRounds.toFixed(2)} | avgEscapes=${p.avgEscapes.toFixed(2)}`
    );
  }

  console.log('');
  console.log(
    `Dominant Unbeatable Strategy Detected (>55% vs ALL): ${report.hasDominantStrategy ? 'YES (NEEDS TUNING!)' : 'NO (HEALTHY COUNTER-PLAY!)'}`
  );

  // Also run a 1,500-match difficulty ladder verification (Drizzle vs Gale vs Typhoon)
  const ladder = runBalanceTournament({
    archetypes: DIFFICULTY_LADDER,
    totalMatches: 1500,
    baseSeed: 99991,
    config: DEFAULT_CONFIG,
  });

  console.log('');
  console.log('Solo Mode Difficulty Ladder (1,500 matches):');
  for (const d of DIFFICULTY_LADDER) {
    console.log(
      `  ${BOT_PROFILES[d].label.padEnd(10)} overall win rate: ${pct(ladder.overallWinRate[d])}`
    );
  }
  for (const p of ladder.pairwise) {
    console.log(
      `  ${p.a.padEnd(10)} vs ${p.b.padEnd(10)} -> ${pct(p.aWinRate)} / ${pct(1 - p.aWinRate)}`
    );
  }

  const elapsedSec = ((performance.now() - start) / 1000).toFixed(2);
  console.log('');
  console.log(`Completed in ${elapsedSec}s.`);
}

// Execute when run directly via CLI
if (typeof process !== 'undefined' && process.argv[1]?.includes('simulateBalance')) {
  runAndPrintBalanceReport(10000);
}
