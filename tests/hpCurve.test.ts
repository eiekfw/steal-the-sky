import { describe, expect, it } from 'vitest';
import { createConfig, DEFAULT_CONFIG } from '../src/core/config';
import { generateHpCurve } from '../src/core/hpCurve';

describe('generateHpCurve', () => {
  it('is strictly deterministic for identical (seed, config)', () => {
    const a = generateHpCurve(20260113, DEFAULT_CONFIG);
    const b = generateHpCurve(20260113, DEFAULT_CONFIG);
    expect(a).toEqual(b);
  });

  it('produces distinct curves for different seeds', () => {
    const a = generateHpCurve(101, DEFAULT_CONFIG);
    const b = generateHpCurve(102, DEFAULT_CONFIG);
    expect(a.events).not.toEqual(b.events);
  });

  it('always drains at least whaleMaxHp within [8000, 12000] ms across 100 seeds', () => {
    for (let seed = 1; seed <= 100; seed++) {
      const curve = generateHpCurve(seed * 997, DEFAULT_CONFIG);

      expect(curve.events.length).toBeGreaterThan(0);
      expect(curve.naturalDeathMs).toBeGreaterThanOrEqual(DEFAULT_CONFIG.targetRoundMinMs);
      expect(curve.naturalDeathMs).toBeLessThanOrEqual(DEFAULT_CONFIG.targetRoundMaxMs);
      expect(curve.naturalDeathMs).toBe(curve.events[curve.events.length - 1].timeMs);

      let totalDamage = 0;
      let prevTime = 0;

      for (const ev of curve.events) {
        expect(ev.timeMs).toBeGreaterThan(prevTime);
        prevTime = ev.timeMs;
        totalDamage += ev.damage;

        if (ev.kind === 'BIG') {
          expect(ev.damage).toBe(DEFAULT_CONFIG.bigLightningDamage);
          expect(ev.telegraphAtMs).toBe(
            Math.max(0, ev.timeMs - DEFAULT_CONFIG.bigLightningTelegraphMs)
          );
        } else if (ev.kind === 'FAKE_CALM') {
          expect(ev.damage).toBe(0);
          expect(ev.telegraphAtMs).toBeNull();
        } else {
          expect(ev.damage).toBeGreaterThanOrEqual(DEFAULT_CONFIG.normalDamageMin);
          expect(ev.damage).toBeLessThanOrEqual(DEFAULT_CONFIG.normalDamageMax);
          expect(ev.telegraphAtMs).toBeNull();
        }
      }

      expect(totalDamage).toBeGreaterThanOrEqual(DEFAULT_CONFIG.whaleMaxHp);
    }
  });

  it('includes BIG lightning and FAKE_CALM events across a large sample of seeds', () => {
    let bigCount = 0;
    let fakeCalmCount = 0;
    let totalEvents = 0;

    for (let seed = 1; seed <= 200; seed++) {
      const curve = generateHpCurve(seed * 7919, DEFAULT_CONFIG);
      for (const ev of curve.events) {
        totalEvents += 1;
        if (ev.kind === 'BIG') bigCount += 1;
        if (ev.kind === 'FAKE_CALM') fakeCalmCount += 1;
      }
    }

    expect(totalEvents).toBeGreaterThan(2000);
    expect(bigCount).toBeGreaterThan(0);
    expect(fakeCalmCount).toBeGreaterThan(0);
  });

  it('respects custom config target pacing and max HP', () => {
    const custom = createConfig({
      whaleMaxHp: 600,
      targetRoundMinMs: 5000,
      targetRoundMaxMs: 6500,
      bigLightningDamage: 200,
      bigLightningTelegraphMs: 500,
    });

    const curve = generateHpCurve(42, custom);
    const totalDamage = curve.events.reduce((sum, ev) => sum + ev.damage, 0);
    expect(totalDamage).toBeGreaterThanOrEqual(600);
    expect(curve.naturalDeathMs).toBeGreaterThanOrEqual(5000);
    expect(curve.naturalDeathMs).toBeLessThanOrEqual(6500);
  });
});
