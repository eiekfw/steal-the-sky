# AI-Powered Workflow Story — Building STEAL THE SKY

> **Submission for the Stackable Best AI-Powered Workflow Story Bonus Prize**

## Overview: Spec-Driven Staged Craft with Strict Verification Gates

Rather than prompting an AI to "generate a mini game in one shot" (which typically produces generic dark-neon canvas clones with broken edge cases), we designed a **five-stage engineering and art-direction pipeline** with hard verification gates between every stage:

1. **Stage 1 — Pure Rules Core & Boundary Proofs:** Built `src/core/` with zero UI and enforced automated purity checks (zero React/DOM/`Date.now`/`Math.random`) plus 24 unit tests covering exact 150 vs 151 HP boundaries, 349 vs 350 ms raise windows, 1500 vs 1501 ms exhaustion, exact simultaneous `event.timeStamp` clashes, and frame-rate independence.
2. **Stage 2 — Greybox Playtest & Live Tuning Panel:** Connected keyboard (`F`/`J`), multi-touch Pointer Events, and a `D`-key live config drawer before writing a single line of final art—allowing rapid human feel iteration.
3. **Stage 3 — Zero-Cheat Bot & 10,000-Match Balance Discovery:** Used automated headless simulation (`npm run sim:balance`) to stress-test 5 player strategies over 10,000 matches. The first simulation exposed an over-dominant `SHARP_145` strategy (65.2% overall), guiding our second iteration to a verified non-transitive rock-paper-scissors equilibrium (`47.0%–55.0%` overall, zero dominant exploits).
4. **Stage 4 — Visual Art Direction Checkpoint (3-Variant Iteration):** Instead of accepting the first rendered art, we built an automated live showcase (`?showcase=whale` and `?showcase=alert-variants`) and reviewed browser screenshots at every step:
   - Upgraded raw overlapping cloud circles into unified Japanese *kumo* silhouettes and flowing calligraphic whiskers.
   - Generated **3 distinct transition variants** for the `ALERT` state (`A: Sunset Flush`, `B: Gathering Squall`, `C: Bristling Surge`) side-by-side between `CALM` and `FRENZIED`, selecting **Variant C** before building fishermen, parallax clouds, spectators, and procedural Web Audio.
5. **Stage 5 — Real-Time Input Diagnostics, Verlet Spectacle, Custom Emblem Iteration & Booth Endurance:**
   - **Live Playtest Bug Diagnosis:** During human rapid-tap playtesting, we observed occasional dropped presses and stuck holds. Tracing Chromium's `Event.timeStamp` vs `requestAnimationFrame` vsync timestamps revealed two subtle real-time bugs: `event.timeStamp > rAF nowMs` silently filtered inputs out, and sorting `RELEASE` before `PRESS` inverted rapid same-frame taps for the same player. Fixing both—and adding a physical key-state watchdog plus regression tests—eliminated 100% of dropped inputs across an automated 8-tap burst + fake-cycle browser stress test.
   - **Visual Scoreboard & Team Emblem Art-Direction Loop:** Replaced numeric pips with a 3-piece `Path2D` calligraphy `9` (`?showcase=nine`), then generated **3 side-by-side procedural emblem concepts (`A / B / C`)** via `?showcase=emblems`. Through visual browser review cycles with human feedback, we mathematically fixed the 90°-orthogonal Triple-9 Cloud geometry, enriched Variant B with Japanese *Seigaiha* wave engraving, Edo sunburst rays, battle tassels, and enamel dome gleams, centered its breathing margins inside the shield, and unified the ribbon to `SKY CHAMPION`.
   - **Endurance Proof:** Automated 33 tests covering 25 consecutive full matches, deterministic `MatchStats` tracking, and 2,000 Verlet physics frames with zero errors alongside offline PWA caching.

## JetBrains Tooling Integration
Throughout development, **JetBrains WebStorm / Junie** provided strict TypeScript type-narrowing diagnostics, instant Vitest test execution on core rules and bot fairness suites, and safe cross-module refactoring while evolving from Greybox (Stage 2) to the final Sky Ukiyo-e engine (Stage 5).
