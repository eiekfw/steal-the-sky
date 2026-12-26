# STEAL THE SKY

> **A two-player psychological harpoon mindgame built for expo booths — one Cloud Whale, two arcade buttons, one strike per round, and a 300 HP Storm Fog.**
>
> Built for **Cloud9 x JetBrains: Sky's The Limit Hackathon 2026 — Category 3: Event Mini Game**.

- **Play Live:** https://eiekfw.github.io/steal-the-sky/
- **Video Demo:** https://youtu.be/OVxol6g8ZBk
- **License:** MIT (`LICENSE`)
- **Zero External Assets · 100% Procedural Canvas 2D + Web Audio API · Full Offline PWA Support**

---

## Why STEAL THE SKY?

Expo booths have a classic problem: crowds walk past complex games because they cannot tell what is happening in 2 seconds, and waiting in line feels dull.

**STEAL THE SKY** turns the iconic esports *"objective steal / smite fight"* tension into a 100% original, instant-read **Sky Ukiyo-e** woodblock spectacle:
- **Zero explanation needed from 5 meters away:** Two sky-fishers stand on cloud-skiffs flanking a giant Cloud Whale. When a player holds their button, their entire silhouette coils back and hoists a massive harpoon overhead.
- **One button, deep psychological mindgames:**
  - **TAP (< 350 ms):** **Fake** — lowers the harpoon without spending your sole strike (400 ms cooldown). The first 350 ms of animation is *identical* to a real charge! If your fake induces an opponent's early strike within 700 ms, a bold Ukiyo-e **`BAITED!!`** stamp & kabuki rimshot sting erupt as spectators cheer!
  - **HOLD (350–1500 ms) & RELEASE:** **Strike** — deals **150 damage** and spends your only harpoon for the round. At exact 350 ms, a crisp starburst **TIP GLINT** warns both players that the harpoon is armed.
  - **HOLD (> 1500 ms):** **Exhausted** — drops the harpoon with a 1-second stun (prevents holding forever from round start).
- **Kill vs. Handoff:**
  - Strike at **≤ 150 HP** → **PERFECT STEAL** (+1 point, 120 ms hitstop, sumi-ink splatter, vertical `STOLEN!` stamp).
  - Strike at **> 150 HP** → **SHORT BY X HP** — still deals 150 damage (handing the weakened whale directly into your opponent's kill range!) while the whale's **Verlet physics whisker** yanks you across the entire sky!
  - Exact simultaneous `event.timeStamp` strikes → **CLASH** (0 damage, both players keep their strike!).
- **Storm Fog (≤ 300 HP):** Thunderclouds swallow the HP bar and exact digits. Players must read the Cloud Whale's crimson flush, thrashing animation, lightning flashes, and an accelerating synthesized **heartbeat**—then watch the **2.5-second 0.3× Slow-Motion Instant Replay** reveal the exact HP!
- **3-Piece Woodblock Calligraphy "9" Scoreboard, Forged Emblem & Booth Live Ticker:** Each player builds a 3-piece vector calligraphy `9` (Upper Loop, Mid Spine, Tail Hook) with a 400 ms ink-bloom animation per round won. Completing the 3rd piece triggers a 120 ms hitstop, flies the `9` to center stage to converge into a procedural wide-horizontal Triple-9 Cloud, and slams down a **Crossed-Harpoon & Seigaiha Wave Esports Shield Emblem (`SKY CHAMPION`)** with kabuki *hyōshigi* clappers, origami confetti, deterministic match statistics (`Closest Steal Miss`, `Successful Fakes`, `Total Rounds`), and a pure in-memory **Booth Session Live Ticker** on the Attract screen.

---

## Controls & Booth Features

| Input | Action |
|---|---|
| `F` or **Left Half Touch/Click** | Player 1 (Vermilion) — Hold to raise, Release to strike, Tap (<350 ms) to fake |
| `J` or **Right Half Touch/Click** | Player 2 (Gamboge) — Supports simultaneous multi-touch Pointer Events (`touch-action: none`) |
| **Solo Mode (Auto)** | Join with one button; if no second player joins within 3 seconds, **Storm Keeper AI** (`Drizzle` / `Gale` / `Typhoon`) automatically enters |
| `M` | Toggle Web Audio sound mute |
| `Enter` | Toggle booth fullscreen |
| `D` | Open live Config & Debug Tuning Panel (live sliders for combat, fog & timing rules) |
| `Shift + R` (hold 3s) | Staff quick reset back to the Attract screen |

- **Window blur / tab switch safety:** Automatically pauses and clears active holds so stray inputs never fire strikes.
- **Offline booth mode:** Registers a zero-dependency Service Worker (`public/sw.js`) and PWA manifest (`public/manifest.webmanifest`). Disconnect Wi-Fi after first load and play indefinitely.

---

## 10,000-Match Balance Verification

To guarantee there is no dominant "always wait" or "always rush" exploit, we built a deterministic headless simulator (`npm run sim:balance`) pitting **5 pure strategies** across **10,000 full matches** (1,000 matches per pair with swapped P1/P2 seats, all operating under identical public-only Storm Fog observations):

| Strategy (Row vs Col) | EARLY_RUSH | PATIENT_WAIT | SHARP_145 | FAKER_BAITER | REACTIVE_COUNTER | Overall | Worst Matchup |
|---|---:|---:|---:|---:|---:|---:|---:|
| **EARLY_RUSH** | — | 42.5% | **56.5%** | 36.9% | **52.2%** | 47.0% | 36.9% |
| **PATIENT_WAIT** | **57.5%** | — | 46.0% | **73.6%** | 43.1% | 55.0% | 43.1% |
| **SHARP_145** | 43.5% | **54.0%** | — | 44.4% | 48.2% | 47.5% | 43.5% |
| **FAKER_BAITER** | **63.1%** | 26.4% | **55.6%** | — | **59.5%** | 51.1% | 26.4% |
| **REACTIVE_COUNTER** | 47.8% | **56.9%** | **51.8%** | 40.5% | — | 49.3% | 40.5% |

**Result:** Non-transitive rock-paper-scissors balance — **no fixed strategy dominates all opponents** (overall win rates span `47.0%–55.0%`), and the Solo AI difficulty ladder scales cleanly (`Drizzle` 37.2% < `Gale` 53.1% < `Typhoon` 59.7%).

---

## Architecture

```text
src/
  core/       # 100% pure, deterministic TS (zero React, DOM, Date.now, or Math.random)
    config.ts     # All tunable combat, timing, and pacing constants
    rng.ts        # Mulberry32 seeded PRNG
    hpCurve.ts    # Seeded lightning curve generator (8-12s pacing, BIG telegraph, FAKE_CALM)
    match.ts      # Pure round & match state machine + PublicRoundView fog mask
    bot.ts        # Zero-cheat Storm Keeper AI (Drizzle/Gale/Typhoon, 220-450ms delay)
    simulation.ts # Deterministic headless tournament engine
  render/     # Single 1920x1080 Canvas 2D Sky Ukiyo-e engine (rAF loop, zero per-frame React state)
    texture.ts    # Offscreen cached Washi paper & woodblock baren grain (multiply overlay)
    whale.ts      # Layered Bezier Cloud Whale across 3 HP states (CALM / ALERT / FRENZIED)
    fisher.ts     # 5m-readable Kasa & Happi Sky-Fishers + harpoon tip glint
    nineGlyph.ts  # 3-piece vector Path2D calligraphy "9" scoreboard with 400ms ink bloom
    emblem.ts     # Crossed-harpoon Seigaiha Cloud-9 Shield emblem synthesis & stamp slam animation
    verlet.ts     # 12-node Verlet physics rope solver for whale-whisker fisherman drag
    effects.ts    # 3-layer parallax scroll clouds, spectators, ink splatter, lightning
    scene.ts      # rAF controller, 2.5s slow-motion instant replay buffer, screen flow
  audio/
    synth.ts      # 100% Web Audio API synth (bow slide, taiko, accelerating heartbeat, hyoshigi + whale song)
  input/
    input.ts      # Capture-phase keyboard (F/J, IME-safe) + multi-touch Pointer Events
  ui/
    App.tsx       # Thin shell mounting canvas & optional HUD/Debug Panel
    DebugPanel.tsx
scripts/
  simulateBalance.ts  # 10,000-match round-robin balance benchmark
tests/
  hpCurve.test.ts match.test.ts bot.test.ts endurance.test.ts
```

---

## Local Development & Verification

```bash
npm install
npm test            # 34 unit, fairness, rapid-tap, BAITED, MatchStats, Verlet & 25-match endurance tests
npm run sim:balance # Re-run the full 10,000-match strategy balance simulation
npm run build       # Strict TypeScript check (tsc -b) + Vite production bundle
npm run dev         # Local dev server (http://localhost:5176/)
```

### JetBrains Tooling
Developed and verified with **JetBrains WebStorm / Junie** (strict TypeScript inspections, Vitest test runner integration, deterministic refactoring across `src/core/`, and `.idea/` project configuration).

### Originality & IP Compliance
All visual artwork, shaders/textures, animations, audio synthesis, names, and mechanics are 100% original procedural code. No third-party game IP, copyrighted audio, or official logos are included.
