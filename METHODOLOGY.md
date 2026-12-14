# Engineering & Game Design Methodology — STEAL THE SKY

## 1. Core Purity & Frame-Rate Independence
Every rule in `src/core/` (`config.ts`, `rng.ts`, `hpCurve.ts`, `match.ts`, `bot.ts`, `simulation.ts`) is written as a pure TypeScript function with **zero dependencies** on React, DOM APIs, `Date.now()`, `performance.now()`, or `Math.random()`.

- **Deterministic PRNG:** `Mulberry32` seeded per match and derived per round (`deriveSeed`).
- **Frame-Rate Independence:** Verified by automated test (`tests/match.test.ts`) proving that advancing a full round in 16 ms frames yields byte-identical `RoundState`, logs, and outcomes compared to evaluating the same input sequence in a single batch step.
- **Exact Simultaneous Strike Clash:** Inputs are sorted by `event.timeStamp` while strictly preserving arrival order for identical-timestamp events from the same player (preventing rapid-tap inversion) and keeping cross-player `RELEASE` events adjacent for zero-damage `CLASH` resolution.

## 2. Zero-Cheat Storm Keeper AI
Single-player booth visitors and hackathon judges must experience the same psychological tension as 2P duels.

- **Compile-Time Information Barrier:** `stepBot()` accepts only `BotObservation`, constructed by `buildBotObservation()` from `getPublicRoundView()`. Once whale HP drops to `≤ 300`, `visibleHp` becomes `null`, and lightning logs have their damage fields stripped to `{ timeMs, isBig }`.
- **Mathematical Proof:** `tests/bot.test.ts` feeds the `TYPHOON` bot two rounds whose hidden HP inside Storm Fog diverge (`220 HP` vs `60 HP`) while public lightning pulses remain identical, asserting 100% identical bot decisions until public state diverges.
- **Human Reaction Envelope:** All bot profiles enforce `220–450 ms` randomized reaction delays, imperfect fog damage counting, and difficulty-scaled feint frequency (`Drizzle` / `Gale` / `Typhoon`).

## 3. Empirical 10,000-Match Balance Tuning
During Stage 3, our first 10,000-match simulation revealed a real balance flaw: a razor-edge `SHARP_145` bot beat every other archetype (`56.5%–85.4%`) because early feints did not trigger realistic flinching once opponents began pre-raising.

After modeling realistic equal fog-counting uncertainty and mid-hold flinch vulnerability across all 5 benchmark strategies, the second 10,000-match tournament confirmed a clean **non-transitive rock-paper-scissors balance** with zero unbeatable strategies (`47.0%–55.0%` overall win rates across all 5 archetypes, average match duration ~5 rounds / ~55 seconds).

## 4. Sky Ukiyo-e Procedural Art & Physics
- **Offscreen Washi Cache:** `createWashiTextureCanvas()` synthesizes mulberry paper fibers, cherry-wood grain bands, and mottled baren ink pressure once at startup and composites via `multiply` every frame with zero per-frame generation cost.
- **3-State Visual Progression:** The Cloud Whale transitions seamlessly from `CALM` (>600 HP, serene half-closed eye, cool indigo) through `ALERT` (300–600 HP, Variant C *Bristling Surge* with rising flank flush, golden cloud crest, and wind arcs) to `FRENZIED` (≤300 HP, full crimson flank flush, furious vermilion eye, and unified Japanese ink storm clouds).
- **Verlet Whisker Rope:** Early-strike misses spawn a 12-node Verlet chain (`src/render/verlet.ts`) with 6 constraint iterations per tick, stably yanking the unlucky fisherman across the 1920×1080 stage (stress-tested across 2,000 frames with zero `NaN` or instability).
- **2.5-Second Slow-Motion Instant Replay:** A lightweight ring buffer records the final ~850 ms of every round and plays it back at ~0.3× speed during the Result phase with Storm Fog lifted so both players and spectators immediately see the decisive HP margin.

## 5. Procedural Web Audio & Zero-Network Resilience
- `SkyAudioSynth` (`src/audio/synth.ts`) synthesizes every sound effect via Web Audio nodes (sawtooth/bandpass bowstring glide, Taiko sine pitch-drop + filtered noise crack, accelerating low-pass lub-dub heartbeat tied to real HP in fog, kabuki *hyōshigi* wooden clappers + resonant dual-voice whale song, and woodblock Hanko seal stamp percussion).
- A relative-path Service Worker (`public/sw.js`) and PWA manifest ensure full offline operation on expo floor kiosks.
