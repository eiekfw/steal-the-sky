import { SkyAudioSynth } from '../audio/synth';
import {
  buildBotObservation,
  createBotBrain,
  stepBot,
  type BotBrainState,
  type BotDifficulty,
} from '../core/bot';
import type { GameConfig } from '../core/config';
import {
  clearActiveHolds,
  createMatch,
  getPublicRoundView,
  getWhaleVisualTier,
  startNextRound,
  stepMatch,
  type FisherSlot,
  type MatchState,
  type PlayerId,
  type PlayerInputEvent,
  type RoundLogEvent,
  type WhaleVisualTier,
} from '../core/match';
import { InputManager } from '../input/input';
import {
  drawClashSparks,
  drawForegroundCloudsAndSpectators,
  drawKillInkSplatterAndStamp,
  drawScrollCloud,
  drawSkyAndParallaxClouds,
  drawWoodblockLightning,
  type SpectatorMood,
} from './effects';
import {
  drawEmblemForgeSpectacle,
  drawEmblemOptionsShowcase,
  drawOrigamiConfetti,
  drawUkiyoEmblem,
  EMBLEM_FORGE_DURATION_MS,
  EMBLEM_STAMP_IMPACT_MS,
} from './emblem';
import { drawUkiyoFisher } from './fisher';
import { drawCalligraphyNine, drawNineGlyphShowcase } from './nineGlyph';
import { createWashiTextureCanvas } from './texture';
import {
  createWhiskerDragRope,
  drawVerletWhiskerRope,
  getDraggedFisherPose,
  stepWhiskerDragRope,
  type WhiskerDragRope,
} from './verlet';
import {
  drawAlertVariantsShowcase,
  drawCloudWhale,
  drawWhaleThreeStateShowcase,
  UKIYO_PALETTE,
} from './whale';

export type ScreenId =
  | 'ATTRACT'
  | 'READY'
  | 'ROUND'
  | 'RESULT'
  | 'EMBLEM_FORGE'
  | 'MATCH_END';
export type PlayMode = '2P' | 'SOLO';

export interface SceneTelemetry {
  screen: ScreenId;
  mode: PlayMode;
  botDifficulty: BotDifficulty;
  muted: boolean;
  paused: boolean;
  fps: number;
  matchSeed: number;
  roundNumber: number;
  isSuddenDeath: boolean;
  realWhaleHp: number | null;
  visibleWhaleHp: number | null;
  fogActive: boolean;
  scores: readonly [number, number];
}

export interface SceneHooks {
  onToggleDebug: () => void;
  onToggleFullscreen: () => void;
  onMuteChange?: (muted: boolean) => void;
  onTelemetry?: (telemetry: SceneTelemetry) => void;
}

const LOGICAL_W = 1920;
const LOGICAL_H = 1080;

interface FloatingCallout {
  text: string;
  x: number;
  y: number;
  color: string;
  createdAtMs: number;
  durationMs: number;
  big?: boolean;
}

interface LightningFlash {
  createdAtMs: number;
  durationMs: number;
  isBig: boolean;
  damage: number;
  inFog: boolean;
  xOffset: number;
}

interface ReplayFrameSnapshot {
  readonly timeMs: number;
  readonly whaleHp: number;
  readonly whaleTier: WhaleVisualTier;
  readonly players: readonly [FisherSlot, FisherSlot];
  readonly dragPoses: readonly [
    { readonly x: number; readonly y: number; readonly angleRad: number } | null,
    { readonly x: number; readonly y: number; readonly angleRad: number } | null,
  ];
  readonly hitFlash: number;
}

const REPLAY_CAPTURE_WINDOW_MS = 850;

/**
 * Single-canvas rAF Sky Ukiyo-e game controller & renderer with procedural Web Audio.
 * Zero React state updates per frame; React only mounts the canvas and optional Debug/HUD controls.
 */
export class StealTheSkyScene {
  private readonly canvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly input: InputManager;
  private readonly audio: SkyAudioSynth;
  private readonly hooks: SceneHooks;

  private config: GameConfig;
  private showDebugHp = false;

  // Screen & flow state
  private screen: ScreenId = 'ATTRACT';
  private mode: PlayMode = '2P';
  private botDifficulty: BotDifficulty = 'GALE';
  private botPlayer: PlayerId | null = null;
  private botBrain: BotBrainState | null = null;
  private paused = false;
  private match: MatchState | null = null;
  private matchCounter = 1;

  // Ready screen join tracking
  private readyJoined: [boolean, boolean] = [false, false];
  private readyFirstJoinMs: number | null = null;
  private readyLockInMs: number | null = null;

  // Result, Emblem Forge & Match End timers
  private resultEnteredAtMs = 0;
  private emblemForgeEnteredAtMs = 0;
  private emblemStampSoundPlayed = false;
  private matchEndEnteredAtMs = 0;
  private matchEndAcceptRematchAtMs = 0;

  // Staff Shift+R 3s hold reset progress (resets to Attract without touching storage)
  private shiftRProgress = 0;

  // Clock management
  private rafId: number | null = null;
  private pausedAccumMs = 0;
  private pauseStartedRawMs: number | null = null;
  private lastGameNowMs = 0;
  private lastLogProcessedCount = 0;
  private prevBigTelegraphActive = false;

  // Pending player inputs queued between animation frames
  private pendingInputs: PlayerInputEvent[] = [];

  // Visual spectacle state
  private callouts: FloatingCallout[] = [];
  private lightningFlashes: LightningFlash[] = [];
  private hitstopUntilMs = 0;
  private shakeMagnitude = 0;
  private dragOffset: [number, number] = [0, 0];
  private dragRopes: [WhiskerDragRope | null, WhiskerDragRope | null] = [null, null];
  private replayBuffer: ReplayFrameSnapshot[] = [];
  private whaleHitFlashUntilMs = 0;
  private bothFakeUntilMs = 0;
  private baitedUntilMs = 0;
  private baitedColor: string = UKIYO_PALETTE.p1Vermilion;
  private clashFxStartMs = -9999;
  private killSplatterStartMs = -9999;
  private killWinnerColor: string = UKIYO_PALETTE.p1Vermilion;
  private killSeed = 1;

  // Session-only in-memory booth ticker (ZERO localStorage; resets on reload!)
  private sessionWhalesStolen = 0;
  private sessionClosestShortByHp: number | null = null;
  private sessionBaitedCount = 0;
  private sessionMatchesPlayed = 0;

  // Optional live Canvas + Web Audio MediaRecorder for authentic sound demo capture
  private avRecorder: MediaRecorder | null = null;
  private avChunks: Blob[] = [];

  // Per-player 3-piece calligraphy "9" ink-bloom timestamps (display-only, reads core match.scores)
  private prevScores: [number, number] = [0, 0];
  private pieceLitAtMs: [
    [number | null, number | null, number | null],
    [number | null, number | null, number | null],
  ] = [
    [null, null, null],
    [null, null, null],
  ];

  private washiTexture: HTMLCanvasElement | null = null;
  private readonly showcaseMode: string | null;

  // FPS & throttled telemetry reporting
  private fpsAccumFrames = 0;
  private fpsWindowStartMs = 0;
  private currentFps = 60;
  private lastTelemetrySentMs = 0;

  constructor(
    canvas: HTMLCanvasElement,
    initialConfig: GameConfig,
    hooks: SceneHooks
  ) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      throw new Error('Could not acquire 2D rendering context');
    }
    this.ctx = ctx;
    this.config = { ...initialConfig };
    this.hooks = hooks;
    this.audio = new SkyAudioSynth();
    this.washiTexture = createWashiTextureCanvas(960, 540, 1831);
    this.showcaseMode =
      typeof window !== 'undefined'
        ? new URLSearchParams(window.location.search).get('showcase')
        : null;

    this.input = new InputManager(canvas, {
      onPlayerInput: (ev) => this.handlePlayerInput(ev),
      onToggleDebug: () => this.hooks.onToggleDebug(),
      onToggleFullscreen: () => this.hooks.onToggleFullscreen(),
      onToggleMute: () => {
        this.toggleMute();
      },
      onBlurPause: () => this.pauseFromBlur(),
      onShiftRResetProgress: (p) => {
        this.shiftRProgress = p;
      },
      onShiftRResetTriggered: () => {
        this.jumpToAttract();
      },
    });
  }

  public start(): void {
    this.input.attach();
    window.addEventListener('resize', this.handleResize);
    this.handleResize();

    const now = performance.now();
    this.lastGameNowMs = now;
    this.fpsWindowStartMs = now;
    this.rafId = window.requestAnimationFrame(this.frame);

    // Expose lightweight read/recording helper for live AV demo capture
    (window as unknown as Record<string, unknown>).__stsCapture = {
      getState: () => ({
        screen: this.screen,
        whaleHp: this.match?.currentRound.whaleHp ?? null,
        scores: this.match?.scores ?? [0, 0],
        roundNumber: this.match?.currentRound.roundNumber ?? 0,
        fogActive: this.match ? getPublicRoundView(this.match.currentRound, this.config).fogActive : false,
        p0HasStrike: this.match?.currentRound.players[0].hasStrike ?? false,
        p1HasStrike: this.match?.currentRound.players[1].hasStrike ?? false,
      }),
      startAvRecord: () => this.startAvRecording(),
      stopAvRecord: () => this.stopAvRecording(),
      triggerFakeWin: () => this.audio.unlock(),
    };
  }

  public startAvRecording(): boolean {
    if (typeof MediaRecorder === 'undefined') return false;
    this.audio.unlock();
    const videoStream = this.canvas.captureStream(30);
    const audioStream = this.audio.getAudioStream();
    const tracks: MediaStreamTrack[] = [...videoStream.getVideoTracks()];
    if (audioStream) {
      tracks.push(...audioStream.getAudioTracks());
    }
    const combined = new MediaStream(tracks);
    this.avChunks = [];
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
      ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
        ? 'video/webm;codecs=vp8,opus'
        : 'video/webm';
    this.avRecorder = new MediaRecorder(combined, {
      mimeType,
      videoBitsPerSecond: 6_000_000,
      audioBitsPerSecond: 192_000,
    });
    this.avRecorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) this.avChunks.push(ev.data);
    };
    this.avRecorder.start(250);
    return true;
  }

  public stopAvRecording(): Promise<string> {
    return new Promise((resolve) => {
      const rec = this.avRecorder;
      if (!rec || rec.state === 'inactive') {
        resolve('');
        return;
      }
      rec.onstop = () => {
        const blob = new Blob(this.avChunks, { type: rec.mimeType || 'video/webm' });
        const reader = new FileReader();
        reader.onloadend = () => {
          const dataUrl = typeof reader.result === 'string' ? reader.result : '';
          resolve(dataUrl.split(',')[1] ?? '');
        };
        reader.readAsDataURL(blob);
        this.avRecorder = null;
        this.avChunks = [];
      };
      rec.stop();
    });
  }

  public destroy(): void {
    if (this.rafId !== null) {
      window.cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.input.detach();
    this.audio.destroy();
    window.removeEventListener('resize', this.handleResize);
  }

  public updateConfig(nextConfig: GameConfig): void {
    this.config = { ...nextConfig };
  }

  public setShowDebugHp(show: boolean): void {
    this.showDebugHp = show;
  }

  public toggleMute(): boolean {
    this.audio.unlock();
    const muted = this.audio.toggleMute();
    this.hooks.onMuteChange?.(muted);
    return muted;
  }

  public setBotDifficulty(difficulty: BotDifficulty): void {
    this.botDifficulty = difficulty;
    if (this.mode === 'SOLO' && this.botPlayer !== null && this.match) {
      this.botBrain = createBotBrain({
        player: this.botPlayer,
        archetype: difficulty,
        seed: this.match.matchSeed,
        roundNumber: this.match.currentRound.roundNumber,
        config: this.config,
      });
    }
  }

  public startSoloImmediate(humanPlayer: PlayerId = 0): void {
    this.audio.unlock();
    this.paused = false;
    this.pauseStartedRawMs = null;
    const gameNow = this.getGameNow(performance.now());
    this.botPlayer = humanPlayer === 0 ? 1 : 0;
    this.startNewMatch('SOLO', gameNow);
  }

  public restartCurrentRound(): void {
    this.audio.unlock();
    this.paused = false;
    this.pauseStartedRawMs = null;
    const gameNow = this.getGameNow(performance.now());
    this.startNewMatch(this.mode, gameNow);
  }

  public jumpToAttract(): void {
    this.audio.stopRaiseTone(0);
    this.audio.stopRaiseTone(1);
    this.paused = false;
    this.pauseStartedRawMs = null;
    this.screen = 'ATTRACT';
    this.match = null;
    this.pendingInputs = [];
    this.callouts = [];
    this.lightningFlashes = [];
    this.dragOffset = [0, 0];
    this.dragRopes = [null, null];
    this.replayBuffer = [];
  }

  public resumeIfPaused(): void {
    if (!this.paused) return;
    const rawNow = performance.now();
    if (this.pauseStartedRawMs !== null) {
      this.pausedAccumMs += Math.max(0, rawNow - this.pauseStartedRawMs);
      this.pauseStartedRawMs = null;
    }
    this.paused = false;
  }

  private pauseFromBlur(): void {
    this.audio.stopRaiseTone(0);
    this.audio.stopRaiseTone(1);
    if (this.screen === 'ROUND' || this.screen === 'RESULT') {
      if (!this.paused) {
        this.paused = true;
        this.pauseStartedRawMs = performance.now();
      }
      if (this.match) {
        this.match = {
          ...this.match,
          currentRound: clearActiveHolds(this.match.currentRound),
        };
      }
      this.pendingInputs = [];
    }
  }

  private getGameNow(rawNowMs: number): number {
    if (this.paused && this.pauseStartedRawMs !== null) {
      return this.pauseStartedRawMs - this.pausedAccumMs;
    }
    return rawNowMs - this.pausedAccumMs;
  }

  private nextMatchSeed(gameNowMs: number): number {
    this.matchCounter += 1;
    return ((Math.floor(gameNowMs) * 2654435761) ^ (this.matchCounter * 1597334677)) >>> 0;
  }

  private startNewMatch(mode: PlayMode, gameNowMs: number): void {
    this.audio.stopRaiseTone(0);
    this.audio.stopRaiseTone(1);
    this.mode = mode;
    const seed = this.nextMatchSeed(gameNowMs);
    this.match = createMatch({
      matchSeed: seed,
      startTimeMs: gameNowMs,
      config: this.config,
    });
    if (mode === 'SOLO') {
      if (this.botPlayer === null) {
        this.botPlayer = this.readyJoined[1] && !this.readyJoined[0] ? 0 : 1;
      }
      this.botBrain = createBotBrain({
        player: this.botPlayer,
        archetype: this.botDifficulty,
        seed,
        roundNumber: 1,
        config: this.config,
      });
    } else {
      this.botPlayer = null;
      this.botBrain = null;
    }
    this.screen = 'ROUND';
    this.lastLogProcessedCount = 0;
    this.prevBigTelegraphActive = false;
    this.pendingInputs = [];
    this.callouts = [];
    this.lightningFlashes = [];
    this.dragOffset = [0, 0];
    this.dragRopes = [null, null];
    this.replayBuffer = [];
    this.shakeMagnitude = 0;
    this.hitstopUntilMs = 0;
    this.bothFakeUntilMs = 0;
    this.killSplatterStartMs = -9999;
    this.clashFxStartMs = -9999;
    this.prevScores = [0, 0];
    this.pieceLitAtMs = [
      [null, null, null],
      [null, null, null],
    ];
  }

  private handlePlayerInput(rawEv: PlayerInputEvent): void {
    // Lazy unlock Web Audio on very first user gesture!
    this.audio.unlock();

    if (this.paused) {
      if (rawEv.type === 'PRESS') {
        this.resumeIfPaused();
      }
      return;
    }

    const gameTimeMs = this.getGameNow(rawEv.timestampMs);

    if (this.screen === 'ATTRACT') {
      if (rawEv.type === 'PRESS') {
        this.screen = 'READY';
        this.readyJoined = [false, false];
        this.readyJoined[rawEv.player] = true;
        this.readyFirstJoinMs = gameTimeMs;
        this.readyLockInMs = null;
        this.audio.playTipGlint(rawEv.player);
      }
      return;
    }

    if (this.screen === 'READY') {
      if (rawEv.type === 'PRESS' && this.readyLockInMs === null) {
        if (!this.readyJoined[rawEv.player]) {
          this.readyJoined[rawEv.player] = true;
          this.audio.playTipGlint(rawEv.player);
          if (this.readyFirstJoinMs === null) {
            this.readyFirstJoinMs = gameTimeMs;
          }
        }
        if (this.readyJoined[0] && this.readyJoined[1]) {
          this.readyLockInMs = gameTimeMs;
        }
      }
      return;
    }

    if (this.screen === 'MATCH_END') {
      if (rawEv.type === 'PRESS' && gameTimeMs >= this.matchEndAcceptRematchAtMs) {
        this.screen = 'READY';
        this.readyJoined = [false, false];
        this.readyJoined[rawEv.player] = true;
        this.readyFirstJoinMs = gameTimeMs;
        this.readyLockInMs = null;
        this.audio.playTipGlint(rawEv.player);
      }
      return;
    }

    if (this.screen === 'ROUND' && this.match) {
      if (this.mode === 'SOLO' && this.botPlayer === rawEv.player) {
        return;
      }
      const clampedTs = Math.max(this.match.currentRound.currentTimeMs, gameTimeMs);
      // Ensure monotonically non-decreasing timestamp relative to any earlier queued event for the same player
      let prevSamePlayerTs = clampedTs;
      for (let i = this.pendingInputs.length - 1; i >= 0; i--) {
        if (this.pendingInputs[i].player === rawEv.player) {
          prevSamePlayerTs = Math.max(clampedTs, this.pendingInputs[i].timestampMs);
          break;
        }
      }
      this.pendingInputs.push({
        player: rawEv.player,
        type: rawEv.type,
        timestampMs: prevSamePlayerTs,
      });
    }
  }

  private readonly handleResize = (): void => {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.max(1, Math.floor(rect.width * dpr));
    const height = Math.max(1, Math.floor(rect.height * dpr));
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
  };

  private readonly frame = (rawNowMs: number): void => {
    this.rafId = window.requestAnimationFrame(this.frame);

    this.fpsAccumFrames += 1;
    if (rawNowMs - this.fpsWindowStartMs >= 500) {
      this.currentFps = Math.round(
        (this.fpsAccumFrames * 1000) / Math.max(1, rawNowMs - this.fpsWindowStartMs)
      );
      this.fpsAccumFrames = 0;
      this.fpsWindowStartMs = rawNowMs;
    }

    this.input.tickStaffReset(rawNowMs);

    const gameNowMs = this.getGameNow(rawNowMs);
    const dtMs = Math.min(100, Math.max(0, gameNowMs - this.lastGameNowMs));
    this.lastGameNowMs = gameNowMs;

    if (!this.paused) {
      this.updateSimulation(gameNowMs, dtMs);
    }

    this.render(gameNowMs);

    if (this.hooks.onTelemetry && rawNowMs - this.lastTelemetrySentMs >= 100) {
      this.lastTelemetrySentMs = rawNowMs;
      this.hooks.onTelemetry(this.buildTelemetry());
    }
  };

  private updateSimulation(gameNowMs: number, dtMs: number): void {
    this.shakeMagnitude = Math.max(0, this.shakeMagnitude - dtMs * 0.045);

    this.callouts = this.callouts.filter(
      (c) => gameNowMs - c.createdAtMs < c.durationMs
    );
    this.lightningFlashes = this.lightningFlashes.filter(
      (f) => gameNowMs - f.createdAtMs < f.durationMs
    );

    if (this.screen === 'READY') {
      if (this.readyLockInMs !== null) {
        if (gameNowMs - this.readyLockInMs >= 550) {
          this.startNewMatch('2P', gameNowMs);
        }
      } else if (this.readyFirstJoinMs !== null) {
        const waited = gameNowMs - this.readyFirstJoinMs;
        if (waited >= this.config.readySoloTimeoutMs) {
          this.botPlayer = this.readyJoined[1] && !this.readyJoined[0] ? 0 : 1;
          this.startNewMatch('SOLO', gameNowMs);
        }
      }
      return;
    }

    if (this.screen === 'ROUND' && this.match) {
      // 120ms impact hitstop freeze on decisive kill (Section 5)
      if (gameNowMs < this.hitstopUntilMs) return;

      const inputsToProcess: PlayerInputEvent[] = [...this.pendingInputs];
      this.pendingInputs = [];

      // Advance stepNowMs to cover ALL queued input timestamps so an Event.timeStamp slightly
      // ahead of rAF's vsync timestamp is NEVER silently dropped by stepRound's <= nowMs filter!
      let stepNowMs = Math.max(gameNowMs, this.match.currentRound.currentTimeMs);
      for (const ev of inputsToProcess) {
        if (ev.timestampMs > stepNowMs) {
          stepNowMs = ev.timestampMs;
        }
      }

      // Physical stuck-hold watchdog: if core thinks a human player is still holding
      // (RAISING/READY), but physical key/touch is released and no RELEASE is queued,
      // emit a clean safety RELEASE immediately. Makes stuck holds impossible!
      for (const pid of [0, 1] as const) {
        const isHuman = !(this.mode === 'SOLO' && this.botPlayer === pid);
        if (!isHuman) continue;
        const slot = this.match.currentRound.players[pid];
        if (
          (slot.state === 'RAISING' || slot.state === 'READY') &&
          !this.input.isPlayerHeld(pid) &&
          !inputsToProcess.some((ev) => ev.player === pid && ev.type === 'RELEASE')
        ) {
          inputsToProcess.push({
            player: pid,
            type: 'RELEASE',
            timestampMs: stepNowMs,
          });
        }
      }

      if (this.mode === 'SOLO' && this.botBrain !== null) {
        const obs = buildBotObservation(this.match.currentRound, stepNowMs, this.config);
        const botRes = stepBot(this.botBrain, obs, this.config);
        this.botBrain = botRes.brain;
        for (const ev of botRes.inputs) {
          inputsToProcess.push(ev);
        }
      }

      const nextMatch = stepMatch(
        this.match,
        inputsToProcess,
        stepNowMs,
        this.config
      );
      this.match = nextMatch;

      // Detect newly earned score point from core state to trigger 400ms calligraphy "9" ink-bloom
      for (const pid of [0, 1] as const) {
        if (nextMatch.scores[pid] > this.prevScores[pid]) {
          for (let pieceIdx = this.prevScores[pid]; pieceIdx < nextMatch.scores[pid]; pieceIdx++) {
            if (pieceIdx >= 0 && pieceIdx < 3) {
              this.pieceLitAtMs[pid][pieceIdx] = stepNowMs;
            }
          }
          this.prevScores[pid] = nextMatch.scores[pid];
        }
      }

      const round = nextMatch.currentRound;
      const pubView = getPublicRoundView(round, this.config);

      // Trigger BIG lightning telegraph chime once on leading edge
      if (pubView.bigLightningTelegraphActive && !this.prevBigTelegraphActive) {
        this.audio.playBigTelegraph();
      }
      this.prevBigTelegraphActive = pubView.bigLightningTelegraphActive;

      // Dynamic Fog Heartbeat (faster as whale HP drops closer to 0!)
      this.audio.tickFogHeartbeat(
        gameNowMs,
        pubView.fogActive && round.status === 'ACTIVE',
        round.whaleHp,
        this.config.fogThresholdHp
      );

      // Process newly emitted core events into audio & visual spectacle
      const log = round.log;
      for (let i = this.lastLogProcessedCount; i < log.length; i++) {
        this.consumeLogEvent(log[i], gameNowMs, pubView.fogActive);
      }
      this.lastLogProcessedCount = log.length;

      // Step Verlet whisker-drag ropes for any fisherman who missed early!
      const whiskerAnchorX = LOGICAL_W / 2 - 395;
      const whiskerAnchorY = 545;
      for (const pid of [0, 1] as const) {
        if (round.players[pid].wasDragged) {
          const rope = this.dragRopes[pid];
          if (rope) {
            stepWhiskerDragRope(
              rope,
              whiskerAnchorX,
              whiskerAnchorY,
              dtMs,
              Math.max(0, stepNowMs - rope.startedAtMs)
            );
          } else {
            const dir = pid === 0 ? 1 : -1;
            this.dragOffset[pid] += dir * dtMs * 1.15;
          }
        }
      }

      // Record frame snapshot into slow-motion replay ring buffer (~last 850ms)
      const hitFlashNow =
        stepNowMs < this.whaleHitFlashUntilMs
          ? Math.min(1, (this.whaleHitFlashUntilMs - stepNowMs) / 140)
          : 0;
      this.replayBuffer.push({
        timeMs: stepNowMs,
        whaleHp: round.whaleHp,
        whaleTier: pubView.whaleVisualTier,
        players: [round.players[0], round.players[1]],
        dragPoses: [
          this.dragRopes[0] ? getDraggedFisherPose(this.dragRopes[0]) : null,
          this.dragRopes[1] ? getDraggedFisherPose(this.dragRopes[1]) : null,
        ],
        hitFlash: hitFlashNow,
      });
      const cutoff = stepNowMs - REPLAY_CAPTURE_WINDOW_MS;
      while (this.replayBuffer.length > 2 && this.replayBuffer[0].timeMs < cutoff) {
        this.replayBuffer.shift();
      }

      if (round.status === 'ENDED') {
        this.audio.stopRaiseTone(0);
        this.audio.stopRaiseTone(1);
        if (nextMatch.status === 'FINISHED') {
          // Final deciding point! Launch 2.5s Emblem Forge Synthesis directly (starts with 120ms hitstop!)
          this.screen = 'EMBLEM_FORGE';
          this.emblemForgeEnteredAtMs = stepNowMs;
          this.emblemStampSoundPlayed = false;
        } else {
          this.screen = 'RESULT';
          this.resultEnteredAtMs = stepNowMs;
        }
      }
      return;
    }

    if (this.screen === 'EMBLEM_FORGE' && this.match) {
      const elapsed = gameNowMs - this.emblemForgeEnteredAtMs;
      if (!this.emblemStampSoundPlayed && elapsed >= EMBLEM_STAMP_IMPACT_MS) {
        this.emblemStampSoundPlayed = true;
        this.audio.playEmblemStamp();
        this.shakeMagnitude = 20;
      }
      if (elapsed >= EMBLEM_FORGE_DURATION_MS) {
        this.enterMatchEnd(gameNowMs);
      }
      return;
    }

    if (this.screen === 'RESULT' && this.match) {
      const whiskerAnchorX = LOGICAL_W / 2 - 395;
      const whiskerAnchorY = 545;
      for (const pid of [0, 1] as const) {
        if (this.match.currentRound.players[pid].wasDragged) {
          const rope = this.dragRopes[pid];
          if (rope) {
            stepWhiskerDragRope(
              rope,
              whiskerAnchorX,
              whiskerAnchorY,
              dtMs * 0.35,
              Math.max(0, gameNowMs - rope.startedAtMs)
            );
          }
        }
      }

      if (gameNowMs - this.resultEnteredAtMs >= this.config.resultDisplayMs) {
        if (this.match.status === 'FINISHED') {
          this.enterMatchEnd(gameNowMs);
        } else {
          this.match = startNextRound(this.match, gameNowMs, this.config);
          if (this.mode === 'SOLO' && this.botPlayer !== null) {
            this.botBrain = createBotBrain({
              player: this.botPlayer,
              archetype: this.botDifficulty,
              seed: this.match.matchSeed,
              roundNumber: this.match.currentRound.roundNumber,
              config: this.config,
            });
          }
          this.screen = 'ROUND';
          this.lastLogProcessedCount = 0;
          this.prevBigTelegraphActive = false;
          this.pendingInputs = [];
          this.callouts = [];
          this.lightningFlashes = [];
          this.dragOffset = [0, 0];
          this.dragRopes = [null, null];
          this.replayBuffer = [];
          this.bothFakeUntilMs = 0;
          this.killSplatterStartMs = -9999;
        }
      }
      return;
    }

    if (this.screen === 'MATCH_END') {
      if (gameNowMs - this.matchEndEnteredAtMs >= this.config.matchEndIdleTimeoutMs) {
        this.jumpToAttract();
      }
    }
  }

  private enterMatchEnd(gameNowMs: number): void {
    this.screen = 'MATCH_END';
    this.matchEndEnteredAtMs = gameNowMs;
    this.matchEndAcceptRematchAtMs = gameNowMs + 650;
    this.sessionMatchesPlayed += 1;
  }

  private consumeLogEvent(
    ev: RoundLogEvent,
    gameNowMs: number,
    fogActive: boolean
  ): void {
    const pX = (p: PlayerId) => (p === 0 ? 275 : LOGICAL_W - 275);
    const pColor = (p: PlayerId) =>
      p === 0 ? UKIYO_PALETTE.p1Vermilion : UKIYO_PALETTE.p2Gamboge;

    switch (ev.type) {
      case 'RAISE_START': {
        this.audio.startRaiseTone(ev.player, this.config.raiseDurationMs);
        break;
      }
      case 'LIGHTNING': {
        const isBig = ev.event.kind === 'BIG';
        this.audio.playLightningTaiko(isBig);
        this.lightningFlashes.push({
          createdAtMs: gameNowMs,
          durationMs: isBig ? 420 : 250,
          isBig,
          damage: ev.event.damage,
          inFog: fogActive,
          xOffset: ((ev.event.id * 173) % 440) - 220,
        });
        this.shakeMagnitude = Math.max(this.shakeMagnitude, isBig ? 18 : 7);
        this.whaleHitFlashUntilMs = gameNowMs + (isBig ? 170 : 95);
        break;
      }
      case 'TIP_GLINT': {
        this.audio.playTipGlint(ev.player);
        this.pushCallout(
          'ARMED!',
          pX(ev.player),
          535,
          pColor(ev.player),
          420
        );
        break;
      }
      case 'FAKE': {
        this.audio.playFake(ev.player);
        this.pushCallout(
          'FAKE!',
          pX(ev.player),
          515,
          pColor(ev.player),
          600
        );
        break;
      }
      case 'BOTH_FAKE': {
        this.audio.playBothFake();
        this.bothFakeUntilMs = gameNowMs + 1150;
        this.pushCallout(
          'BOTH FAKED!!',
          LOGICAL_W / 2,
          295,
          UKIYO_PALETTE.ink,
          1050,
          true
        );
        break;
      }
      case 'EXHAUSTED': {
        this.audio.playExhausted(ev.player);
        this.pushCallout(
          'EXHAUSTED!',
          pX(ev.player),
          510,
          UKIYO_PALETTE.frenzyCrimson,
          950
        );
        break;
      }
      case 'CLASH': {
        this.audio.playClash();
        this.clashFxStartMs = gameNowMs;
        this.shakeMagnitude = 16;
        this.pushCallout(
          'CLASH! BOTH KEEP STRIKE!',
          LOGICAL_W / 2,
          335,
          UKIYO_PALETTE.ink,
          1200,
          true
        );
        break;
      }
      case 'STRIKE_MISS': {
        this.audio.playStrikeMiss(ev.player);
        this.shakeMagnitude = 14;
        if (
          this.sessionClosestShortByHp === null ||
          ev.shortByHp < this.sessionClosestShortByHp
        ) {
          this.sessionClosestShortByHp = ev.shortByHp;
        }
        // Spawn Verlet whisker-rope dragging this unlucky fisher across the entire sky!
        this.dragRopes[ev.player] = createWhiskerDragRope({
          player: ev.player,
          anchorX: LOGICAL_W / 2 - 395,
          anchorY: 545,
          fisherX: ev.player === 0 ? 265 : LOGICAL_W - 265,
          fisherY: 740,
          startedAtMs: gameNowMs,
        });
        this.pushCallout(
          `SHORT BY ${ev.shortByHp} HP!`,
          pX(ev.player),
          455,
          UKIYO_PALETTE.frenzyCrimson,
          1400,
          true
        );
        break;
      }
      case 'BAITED': {
        this.audio.playBaitedSting();
        this.sessionBaitedCount += 1;
        this.baitedUntilMs = gameNowMs + 1350;
        this.baitedColor = pColor(ev.baiter);
        this.pushCallout(
          'BAITED!!',
          LOGICAL_W / 2,
          292,
          pColor(ev.baiter),
          1300,
          true
        );
        break;
      }
      case 'STRIKE_KILL': {
        this.audio.playKillSteal();
        this.sessionWhalesStolen += 1;
        this.hitstopUntilMs = gameNowMs + 120;
        this.shakeMagnitude = 24;
        this.killSplatterStartMs = gameNowMs;
        this.killWinnerColor = pColor(ev.player);
        this.killSeed = Math.floor(gameNowMs) ^ (ev.player * 9973);
        break;
      }
      default:
        break;
    }
  }

  private pushCallout(
    text: string,
    x: number,
    y: number,
    color: string,
    durationMs: number,
    big = false
  ): void {
    this.callouts.push({
      text,
      x,
      y,
      color,
      createdAtMs: this.lastGameNowMs,
      durationMs,
      big,
    });
  }

  private buildTelemetry(): SceneTelemetry {
    const round = this.match?.currentRound ?? null;
    const pubView = round ? getPublicRoundView(round, this.config) : null;
    return {
      screen: this.screen,
      mode: this.mode,
      botDifficulty: this.botDifficulty,
      muted: this.audio.isMuted(),
      paused: this.paused,
      fps: this.currentFps,
      matchSeed: this.match?.matchSeed ?? 0,
      roundNumber: round?.roundNumber ?? 0,
      isSuddenDeath: round?.isSuddenDeath ?? false,
      realWhaleHp: round ? round.whaleHp : null,
      visibleWhaleHp: pubView ? pubView.visibleHp : null,
      fogActive: pubView ? pubView.fogActive : false,
      scores: this.match?.scores ?? [0, 0],
    };
  }

  // =========================================================================
  // SKY UKIYO-E RENDERING (Logical 1920x1080 aspect-ratio scaled)
  // =========================================================================

  private render(gameNowMs: number): void {
    const ctx = this.ctx;
    const cw = this.canvas.width;
    const ch = this.canvas.height;

    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.fillRect(0, 0, cw, ch);

    const scale = Math.min(cw / LOGICAL_W, ch / LOGICAL_H);
    const offsetX = (cw - LOGICAL_W * scale) / 2;
    const offsetY = (ch - LOGICAL_H * scale) / 2;

    const shakeX =
      this.shakeMagnitude > 0.2
        ? Math.sin(gameNowMs * 0.09) * this.shakeMagnitude
        : 0;
    const shakeY =
      this.shakeMagnitude > 0.2
        ? Math.cos(gameNowMs * 0.11) * this.shakeMagnitude * 0.7
        : 0;

    ctx.setTransform(
      scale,
      0,
      0,
      scale,
      offsetX + shakeX * scale,
      offsetY + shakeY * scale
    );

    ctx.save();
    ctx.beginPath();
    ctx.rect(0, 0, LOGICAL_W, LOGICAL_H);
    ctx.clip();

    if (this.showcaseMode === 'whale') {
      drawWhaleThreeStateShowcase(ctx, gameNowMs, this.washiTexture);
      ctx.restore();
      return;
    }
    if (this.showcaseMode === 'alert-variants') {
      drawAlertVariantsShowcase(ctx, gameNowMs, this.washiTexture);
      ctx.restore();
      return;
    }
    if (this.showcaseMode === 'nine') {
      drawNineGlyphShowcase(ctx, gameNowMs, this.washiTexture);
      ctx.restore();
      return;
    }
    if (this.showcaseMode === 'emblems') {
      drawEmblemOptionsShowcase(ctx, gameNowMs, this.washiTexture);
      ctx.restore();
      return;
    }

    // Determine atmospheric intensity for Sky & Parallax Clouds
    const activeRound = this.match?.currentRound ?? null;
    const activeView =
      activeRound && (this.screen === 'ROUND' || this.screen === 'RESULT')
        ? getPublicRoundView(activeRound, this.config)
        : null;
    const isStormFog = Boolean(
      activeView && (activeView.fogActive || activeView.whaleVisualTier === 'FRENZIED')
    );
    const isAlert = Boolean(activeView && activeView.whaleVisualTier === 'ALERT');

    // 1. Stepped Sky + Far & Mid Parallax Japanese Scroll Clouds
    drawSkyAndParallaxClouds(ctx, gameNowMs, isStormFog, isAlert);

    switch (this.screen) {
      case 'ATTRACT':
        this.drawAttractScreen(ctx, gameNowMs);
        break;
      case 'READY':
        this.drawReadyScreen(ctx, gameNowMs);
        break;
      case 'ROUND':
      case 'RESULT':
        this.drawRoundAndResultScreen(ctx, gameNowMs);
        break;
      case 'EMBLEM_FORGE':
        this.drawRoundAndResultScreen(ctx, gameNowMs);
        this.drawEmblemForgeOverlay(ctx, gameNowMs);
        break;
      case 'MATCH_END':
        this.drawMatchEndScreen(ctx, gameNowMs);
        break;
    }

    // Traditional Woodblock Ink Print Frame around full 1920x1080 stage
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 14;
    ctx.strokeRect(7, 7, LOGICAL_W - 14, LOGICAL_H - 14);

    // Staff Shift+R reset progress bar (resets cleanly to Attract, no storage cleared)
    if (this.shiftRProgress > 0) {
      ctx.fillStyle = UKIYO_PALETTE.ink;
      ctx.fillRect(36, 24, 340, 38);
      ctx.fillStyle = UKIYO_PALETTE.p1Vermilion;
      ctx.fillRect(40, 28, 332 * this.shiftRProgress, 30);
      ctx.fillStyle = UKIYO_PALETTE.washi;
      ctx.font = 'bold 15px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('HOLD SHIFT+R TO RESET TO ATTRACT', 206, 49);
    }

    if (this.paused) {
      this.drawPauseOverlay(ctx);
    }

    // Offscreen pre-rendered Washi paper & woodblock baren grain via multiply (zero per-frame recompute)
    if (this.washiTexture) {
      ctx.save();
      ctx.globalCompositeOperation = 'multiply';
      ctx.drawImage(this.washiTexture, 0, 0, LOGICAL_W, LOGICAL_H);
      ctx.restore();
    }

    ctx.restore();
  }

  private drawAttractScreen(ctx: CanvasRenderingContext2D, nowMs: number): void {
    // Serene Cloud Whale gliding across the sky
    drawCloudWhale(ctx, {
      x: LOGICAL_W / 2,
      y: 530,
      scale: 0.96,
      tier: 'CALM',
      alertVariant: 'C',
      timeMs: nowMs,
    });

    // Foreground cloud sea & peaceful spectator gallery
    drawForegroundCloudsAndSpectators(ctx, nowMs, 'CALM', false);

    // Traditional Woodblock Title Cartouche
    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.fillRect(435, 58, 1050, 132);
    ctx.strokeStyle = UKIYO_PALETTE.washi;
    ctx.lineWidth = 5;
    ctx.strokeRect(447, 70, 1026, 108);

    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.font = '900 94px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('STEAL THE SKY', LOGICAL_W / 2, 154);

    // Spec exact attract control legend on Washi scroll ribbon
    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.fillRect(285, 212, LOGICAL_W - 570, 68);
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 5;
    ctx.strokeRect(285, 212, LOGICAL_W - 570, 68);
    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.font = 'bold 32px monospace';
    ctx.fillText(
      'HOLD to raise  ·  RELEASE to strike  ·  TAP to fake',
      LOGICAL_W / 2,
      257
    );

    // Pulsing Vermilion Hanko Start Banner
    const pulse = 0.88 + 0.12 * Math.sin(nowMs * 0.0048);
    ctx.save();
    ctx.globalAlpha = pulse;
    ctx.fillStyle = UKIYO_PALETTE.p1Vermilion;
    ctx.fillRect(520, 748, 880, 102);
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 7;
    ctx.strokeRect(520, 748, 880, 102);
    ctx.strokeStyle = UKIYO_PALETTE.washi;
    ctx.lineWidth = 3;
    ctx.strokeRect(530, 758, 860, 82);

    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.font = '900 38px Georgia, serif';
    ctx.fillText('PRESS [F] OR [J]  ·  OR TAP TO PLAY', LOGICAL_W / 2, 812);
    ctx.restore();

    // Left controls plaque
    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.fillRect(46, 944, 470, 96);
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 4.5;
    ctx.strokeRect(46, 944, 470, 96);

    ctx.font = 'bold 21px monospace';
    ctx.textAlign = 'left';
    ctx.fillStyle = UKIYO_PALETTE.p1Vermilion;
    ctx.fillText('■ P1: HOLD [F] OR LEFT HALF', 68, 982);
    ctx.fillStyle = '#B37A08';
    ctx.fillText('■ P2: HOLD [J] OR RIGHT HALF', 68, 1018);

    // Right Session-Only Booth Live Ticker Plaque (pure in-memory, zero localStorage!)
    ctx.save();
    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.fillRect(LOGICAL_W - 760, 944, 714, 96);
    ctx.strokeStyle = UKIYO_PALETTE.p2Gamboge;
    ctx.lineWidth = 4;
    ctx.strokeRect(LOGICAL_W - 760, 944, 714, 96);

    ctx.fillStyle = UKIYO_PALETTE.p2Gamboge;
    ctx.font = 'bold 17px monospace';
    ctx.textAlign = 'left';
    ctx.fillText(
      `★ BOOTH SESSION LIVE TICKER  ·  MATCHES: ${this.sessionMatchesPlayed}`,
      LOGICAL_W - 738,
      978
    );

    const heartbreakTxt =
      this.sessionClosestShortByHp !== null
        ? `SHORT BY ${this.sessionClosestShortByHp} HP`
        : 'NONE YET';
    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.font = 'bold 19px monospace';
    ctx.fillText(
      `WHALES STOLEN: ${this.sessionWhalesStolen}  |  BAITED: ${this.sessionBaitedCount}  |  CLOSEST: ${heartbreakTxt}`,
      LOGICAL_W - 738,
      1016
    );
    ctx.restore();
  }

  private drawReadyScreen(ctx: CanvasRenderingContext2D, nowMs: number): void {
    // Cloud Whale waiting calmly in upper center sky
    drawCloudWhale(ctx, {
      x: LOGICAL_W / 2,
      y: 445,
      scale: 0.72,
      tier: 'CALM',
      alertVariant: 'C',
      timeMs: nowMs,
    });

    // Left & Right Join Scrolls
    const drawJoinPlaque = (pid: PlayerId, x: number) => {
      const joined = this.readyJoined[pid];
      const color = pid === 0 ? UKIYO_PALETTE.p1Vermilion : UKIYO_PALETTE.p2Gamboge;
      const w = 520;
      const h = 235;
      const y = 695;

      ctx.fillStyle = joined ? color : UKIYO_PALETTE.washi;
      ctx.fillRect(x, y, w, h);
      ctx.strokeStyle = UKIYO_PALETTE.ink;
      ctx.lineWidth = 7;
      ctx.strokeRect(x, y, w, h);

      ctx.fillStyle = joined ? UKIYO_PALETTE.washi : UKIYO_PALETTE.ink;
      ctx.textAlign = 'center';
      ctx.font = '900 46px Georgia, serif';
      ctx.fillText(pid === 0 ? 'PLAYER 1' : 'PLAYER 2', x + w / 2, y + 66);

      ctx.font = 'bold 26px monospace';
      ctx.fillText(
        pid === 0 ? 'KEY [F]  /  TAP LEFT' : 'KEY [J]  /  TAP RIGHT',
        x + w / 2,
        y + 114
      );

      ctx.font = '900 44px Georgia, serif';
      ctx.fillText(joined ? 'READY ✓' : 'PRESS TO JOIN', x + w / 2, y + 186);
    };

    drawJoinPlaque(0, 88);
    drawJoinPlaque(1, LOGICAL_W - 608);

    // Top Countdown Banner
    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.fillRect(360, 62, LOGICAL_W - 720, 122);
    ctx.strokeStyle = UKIYO_PALETTE.washi;
    ctx.lineWidth = 4;
    ctx.strokeRect(370, 72, LOGICAL_W - 740, 102);

    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.textAlign = 'center';
    if (this.readyLockInMs !== null) {
      ctx.font = '900 48px Georgia, serif';
      ctx.fillText('BOTH READY — 2P SKY DUEL!', LOGICAL_W / 2, 138);
    } else if (this.readyFirstJoinMs !== null) {
      const remainMs = Math.max(
        0,
        this.config.readySoloTimeoutMs - (nowMs - this.readyFirstJoinMs)
      );
      ctx.font = 'bold 34px monospace';
      ctx.fillText(
        `WAITING FOR OPPONENT... ${(remainMs / 1000).toFixed(1)}s`,
        LOGICAL_W / 2,
        118
      );
      ctx.fillStyle = UKIYO_PALETTE.skyBottom;
      ctx.font = '21px monospace';
      ctx.fillText(
        `AUTO-STARTS SOLO VS STORM KEEPER (${this.botDifficulty}) IF ALONE`,
        LOGICAL_W / 2,
        158
      );
    }

    drawForegroundCloudsAndSpectators(ctx, nowMs, 'CALM', false);
  }

  private drawRoundAndResultScreen(
    ctx: CanvasRenderingContext2D,
    nowMs: number
  ): void {
    if (!this.match) return;
    const round = this.match.currentRound;
    const pubView = getPublicRoundView(round, this.config);

    // During RESULT (2.5s), play back the final ~800ms leading up to the decisive strike at 0.3x slow-motion!
    let replaySnap: ReplayFrameSnapshot | null = null;
    if (this.screen === 'RESULT' && this.replayBuffer.length >= 2) {
      const resultElapsed = Math.max(0, nowMs - this.resultEnteredAtMs);
      // Map first 2100ms of RESULT across the captured ~850ms ring buffer (~0.35x slow-mo)
      const replayFrac = Math.min(1, resultElapsed / Math.max(1, this.config.resultDisplayMs * 0.85));
      const snapIdx = Math.min(
        this.replayBuffer.length - 1,
        Math.floor(replayFrac * (this.replayBuffer.length - 1))
      );
      replaySnap = this.replayBuffer[snapIdx];
    }

    const renderNowMs = replaySnap ? replaySnap.timeMs : nowMs;
    const renderWhaleTier = replaySnap ? replaySnap.whaleTier : pubView.whaleVisualTier;
    const renderPlayers = replaySnap ? replaySnap.players : round.players;
    const renderHitFlash = replaySnap
      ? replaySnap.hitFlash
      : nowMs < this.whaleHitFlashUntilMs
        ? Math.min(1, (this.whaleHitFlashUntilMs - nowMs) / 140)
        : 0;

    // 1. Top Woodblock Scroll HUD (during Slow-Mo Replay, lift fog & show exact revealed HP!)
    const hudView = replaySnap
      ? {
          ...pubView,
          fogActive: false,
          visibleHp: replaySnap.whaleHp,
          whaleVisualTier: getWhaleVisualTier(replaySnap.whaleHp, this.config),
        }
      : pubView;
    this.drawTopHud(ctx, this.match, hudView, renderNowMs);

    // 2. BIG Lightning 400ms Telegraph Warning Banner
    if (pubView.bigLightningTelegraphActive && round.status === 'ACTIVE') {
      const pulse = 0.72 + 0.28 * Math.sin(nowMs * 0.05);
      ctx.save();
      ctx.globalAlpha = pulse;
      ctx.fillStyle = UKIYO_PALETTE.p1Vermilion;
      ctx.fillRect(LOGICAL_W / 2 - 360, 212, 720, 52);
      ctx.strokeStyle = UKIYO_PALETTE.ink;
      ctx.lineWidth = 5;
      ctx.strokeRect(LOGICAL_W / 2 - 360, 212, 720, 52);
      ctx.fillStyle = UKIYO_PALETTE.washi;
      ctx.font = '900 26px monospace';
      ctx.textAlign = 'center';
      ctx.fillText('⚡ GREAT THUNDERBOLT INCOMING! ⚡', LOGICAL_W / 2, 247);
      ctx.restore();
    }

    // 3. Center Sky Ukiyo-e Cloud Whale (Variant C locked in!)
    drawCloudWhale(ctx, {
      x: LOGICAL_W / 2,
      y: 525,
      scale: 0.96,
      tier: renderWhaleTier,
      alertVariant: 'C',
      timeMs: renderNowMs,
      hitFlash: renderHitFlash,
    });

    // 3.5 Verlet Whisker-Drag Ropes linking whale snout to any dragged fisherman!
    for (const pid of [0, 1] as const) {
      const rope = this.dragRopes[pid];
      if (rope && renderPlayers[pid].wasDragged) {
        drawVerletWhiskerRope(
          ctx,
          rope,
          UKIYO_PALETTE.ink,
          pid === 0 ? UKIYO_PALETTE.whaleBelly : UKIYO_PALETTE.p2Gamboge
        );
      }
    }

    // 4. Woodblock Lightning Bolts striking the Cloud Whale
    for (const bolt of this.lightningFlashes) {
      if (renderNowMs < bolt.createdAtMs) continue;
      const elapsedBolt = renderNowMs - bolt.createdAtMs;
      if (elapsedBolt >= bolt.durationMs) continue;
      const alpha = Math.max(0, Math.min(1, 1 - elapsedBolt / bolt.durationMs));
      drawWoodblockLightning(ctx, {
        x: LOGICAL_W / 2 + bolt.xOffset,
        isBig: bolt.isBig,
        alpha01: alpha,
        damage: bolt.damage,
        showDamage: !bolt.inFog || this.showDebugHp || Boolean(replaySnap),
      });
    }

    // 5. Left & Right Original Ukiyo-e Fishermen (with Verlet drag pose when whipped!)
    const sweat01 =
      nowMs < this.bothFakeUntilMs
        ? Math.min(1, (this.bothFakeUntilMs - nowMs) / 900)
        : 0;

    const dragPose0 = replaySnap
      ? replaySnap.dragPoses[0]
      : this.dragRopes[0]
        ? getDraggedFisherPose(this.dragRopes[0])
        : null;
    const dragPose1 = replaySnap
      ? replaySnap.dragPoses[1]
      : this.dragRopes[1]
        ? getDraggedFisherPose(this.dragRopes[1])
        : null;

    drawUkiyoFisher(ctx, {
      slot: renderPlayers[0],
      player: 0,
      x: 265,
      y: 740,
      nowMs: renderNowMs,
      config: this.config,
      isAi: this.mode === 'SOLO' && this.botPlayer === 0,
      aiLabel: this.botDifficulty,
      sweatFlash01: sweat01,
      dragOffsetX: this.dragOffset[0],
      dragPose: dragPose0,
    });

    drawUkiyoFisher(ctx, {
      slot: renderPlayers[1],
      player: 1,
      x: LOGICAL_W - 265,
      y: 740,
      nowMs: renderNowMs,
      config: this.config,
      isAi: this.mode === 'SOLO' && this.botPlayer === 1,
      aiLabel: this.botDifficulty,
      sweatFlash01: sweat01,
      dragOffsetX: this.dragOffset[1],
      dragPose: dragPose1,
    });

    // 6. Foreground Parallax Clouds & Reactive Spectator Paper-Dolls
    let spectatorMood: SpectatorMood = 'CALM';
    if (
      (round.status === 'ENDED' && round.outcome?.kind === 'KILL') ||
      nowMs < this.baitedUntilMs
    ) {
      spectatorMood = 'CHEER';
    } else if (nowMs < this.bothFakeUntilMs) {
      spectatorMood = 'GASP';
    } else if (pubView.fogActive) {
      spectatorMood = 'TENSE';
    }
    drawForegroundCloudsAndSpectators(
      ctx,
      renderNowMs,
      spectatorMood,
      hudView.fogActive || renderWhaleTier === 'FRENZIED'
    );

    // 6.5 Bold Tilted Woodblock Hanko Stamp when a Fake successfully baits an opponent's early strike!
    if (nowMs < this.baitedUntilMs) {
      const rem = (this.baitedUntilMs - nowMs) / 1350;
      const popScale = rem > 0.85 ? 1.35 - ((1 - rem) / 0.15) * 0.35 : 1.0;
      ctx.save();
      ctx.translate(LOGICAL_W / 2, 300);
      ctx.rotate(-0.08);
      ctx.scale(popScale, popScale);
      ctx.globalAlpha = Math.min(1, rem * 2.5);
      ctx.fillStyle = this.baitedColor;
      ctx.fillRect(-205, -52, 410, 104);
      ctx.strokeStyle = UKIYO_PALETTE.ink;
      ctx.lineWidth = 8;
      ctx.strokeRect(-205, -52, 410, 104);
      ctx.strokeStyle = UKIYO_PALETTE.washi;
      ctx.lineWidth = 3.5;
      ctx.strokeRect(-193, -40, 386, 80);
      ctx.fillStyle = UKIYO_PALETTE.washi;
      ctx.font = '900 58px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText('BAITED!!', 0, 20);
      ctx.restore();
    }

    // 7. Clash Woodblock Sparks
    if (nowMs - this.clashFxStartMs < 520) {
      drawClashSparks(ctx, (nowMs - this.clashFxStartMs) / 520);
    }

    // 8. Kill Spectacle: Sumi-Ink Splatter + Vertical Calligraphy `STOLEN!`
    const killElapsed = nowMs - this.killSplatterStartMs;
    if (killElapsed >= 0 && killElapsed < 1150) {
      drawKillInkSplatterAndStamp(
        ctx,
        killElapsed / 1150,
        this.killWinnerColor,
        this.killSeed
      );
    }

    // 9. Crisp Floating Woodblock Callouts (clamped inside stage edges)
    for (const c of this.callouts) {
      const progress = (nowMs - c.createdAtMs) / c.durationMs;
      const alpha = progress > 0.75 ? (1 - progress) / 0.25 : 1;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.font = c.big ? '900 48px Georgia, serif' : '900 30px monospace';
      ctx.textAlign = 'center';
      const yPos = c.y - progress * 44;

      const textWidth = ctx.measureText(c.text).width + 44;
      const clampedX = Math.max(
        textWidth / 2 + 28,
        Math.min(LOGICAL_W - textWidth / 2 - 28, c.x)
      );
      ctx.fillStyle = UKIYO_PALETTE.washi;
      ctx.strokeStyle = c.color;
      ctx.lineWidth = 5;
      ctx.fillRect(
        clampedX - textWidth / 2,
        yPos - (c.big ? 44 : 30),
        textWidth,
        c.big ? 60 : 44
      );
      ctx.strokeRect(
        clampedX - textWidth / 2,
        yPos - (c.big ? 44 : 30),
        textWidth,
        c.big ? 60 : 44
      );
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, clampedX, yPos);
      ctx.restore();
    }

    // Move Slow-Mo Replay badge cleanly below the taller 3-piece "9" HUD card (y=176)
    if (this.screen === 'RESULT' && round.outcome) {
      if (replaySnap) {
        ctx.save();
        ctx.fillStyle = UKIYO_PALETTE.ink;
        ctx.fillRect(42, 178, 415, 42);
        ctx.strokeStyle = UKIYO_PALETTE.p2Gamboge;
        ctx.lineWidth = 3;
        ctx.strokeRect(42, 178, 415, 42);
        ctx.fillStyle = UKIYO_PALETTE.p2Gamboge;
        ctx.font = 'bold 19px monospace';
        ctx.textAlign = 'left';
        ctx.fillText('▶ INSTANT REPLAY · 0.3× SLOW-MO', 60, 206);
        ctx.restore();
      }

      const resultDelay = round.outcome.kind === 'KILL' ? 620 : 180;
      if (nowMs - this.resultEnteredAtMs >= resultDelay) {
        this.drawResultOverlay(ctx, round.outcome, nowMs);
      }
    }
  }

  private drawTopHud(
    ctx: CanvasRenderingContext2D,
    match: MatchState,
    pubView: ReturnType<typeof getPublicRoundView>,
    nowMs: number
  ): void {
    const p1Label =
      this.mode === 'SOLO' && this.botPlayer === 0
        ? `STORM KEEPER (${this.botDifficulty})`
        : 'PLAYER 1 [F]';
    const p2Label =
      this.mode === 'SOLO' && this.botPlayer === 1
        ? `STORM KEEPER (${this.botDifficulty})`
        : 'PLAYER 2 [J]';

    // Left P1 Score Plaque + 3-Piece Calligraphy "9" (Vermilion #D94F30)
    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.fillRect(42, 34, 412, 134);
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 5;
    ctx.strokeRect(42, 34, 412, 134);
    ctx.fillStyle = UKIYO_PALETTE.p1Vermilion;
    ctx.fillRect(42, 34, 16, 134);

    // Subtle hanko seal frame behind P1's 3-piece "9"
    ctx.fillStyle = '#F7F0DF';
    ctx.fillRect(344, 44, 98, 114);
    ctx.strokeStyle = 'rgba(20, 33, 61, 0.28)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(344, 44, 98, 114);

    drawCalligraphyNine(ctx, {
      x: 393,
      y: 100,
      scale: 0.54,
      filledCount: match.scores[0],
      fillColor: UKIYO_PALETTE.p1Vermilion,
      nowMs,
      pieceLitAtMs: this.pieceLitAtMs[0],
    });

    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.font = '900 22px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(p1Label, 74, 86);
    ctx.fillStyle = UKIYO_PALETTE.p1Vermilion;
    ctx.font = 'bold 17px monospace';
    ctx.fillText(`COMPLETE THE 9  (${match.scores[0]}/3)`, 74, 128);

    // Right P2 Score Plaque + 3-Piece Calligraphy "9" (Gamboge #E9A820)
    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.fillRect(LOGICAL_W - 454, 34, 412, 134);
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 5;
    ctx.strokeRect(LOGICAL_W - 454, 34, 412, 134);
    ctx.fillStyle = UKIYO_PALETTE.p2Gamboge;
    ctx.fillRect(LOGICAL_W - 58, 34, 16, 134);

    ctx.fillStyle = '#F7F0DF';
    ctx.fillRect(LOGICAL_W - 442, 44, 98, 114);
    ctx.strokeStyle = 'rgba(20, 33, 61, 0.28)';
    ctx.lineWidth = 2.5;
    ctx.strokeRect(LOGICAL_W - 442, 44, 98, 114);

    drawCalligraphyNine(ctx, {
      x: LOGICAL_W - 393,
      y: 100,
      scale: 0.54,
      filledCount: match.scores[1],
      fillColor: UKIYO_PALETTE.p2Gamboge,
      nowMs,
      pieceLitAtMs: this.pieceLitAtMs[1],
    });

    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.font = '900 22px Georgia, serif';
    ctx.textAlign = 'right';
    ctx.fillText(p2Label, LOGICAL_W - 74, 86);
    ctx.fillStyle = '#B87A08';
    ctx.font = 'bold 17px monospace';
    ctx.fillText(`(${match.scores[1]}/3)  COMPLETE THE 9`, LOGICAL_W - 74, 128);

    // Center Round Header
    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.fillRect(585, 34, 750, 42);
    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.font = 'bold 22px monospace';
    ctx.textAlign = 'center';
    const roundTitle = pubView.isSuddenDeath
      ? `SUDDEN DEATH (ROUND ${pubView.roundNumber}) — FOG OFF`
      : `ROUND ${pubView.roundNumber} / ${this.config.maxRounds}  ·  FIRST TO ${this.config.winsToWinMatch}`;
    ctx.fillText(roundTitle, LOGICAL_W / 2, 62);

    // Center HP Scroll Bar
    const barW = 920;
    const barH = 56;
    const barX = (LOGICAL_W - barW) / 2;
    const barY = 92;

    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 6;
    ctx.fillRect(barX, barY, barW, barH);
    ctx.strokeRect(barX, barY, barW, barH);

    if (pubView.fogActive) {
      // Rolling Sumi-Ink Storm Clouds literally covering the HP bar & digits!
      ctx.fillStyle = UKIYO_PALETTE.ink;
      ctx.fillRect(barX + 3, barY + 3, barW - 6, barH - 6);

      const drift = Math.sin(nowMs * 0.004) * 14;
      drawScrollCloud(ctx, barX + 165 + drift, barY + 28, 280, 74, '#233452', UKIYO_PALETTE.ink, UKIYO_PALETTE.p2Gamboge, 4);
      drawScrollCloud(ctx, LOGICAL_W / 2 - drift, barY + 28, 340, 80, '#1B2B47', UKIYO_PALETTE.ink, UKIYO_PALETTE.p1Vermilion, 4);
      drawScrollCloud(ctx, barX + barW - 165 + drift, barY + 28, 280, 74, '#233452', UKIYO_PALETTE.ink, UKIYO_PALETTE.p2Gamboge, 4);

      ctx.fillStyle = UKIYO_PALETTE.washi;
      ctx.font = '900 26px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(
        '☁  STORM FOG — HP HIDDEN (≤ 300)  ☁',
        LOGICAL_W / 2,
        barY + 37
      );
    } else {
      const hp = pubView.visibleHp ?? 0;
      const ratio = Math.max(0, Math.min(1, hp / this.config.whaleMaxHp));
      ctx.fillStyle =
        hp <= this.config.harpoonDamage
          ? UKIYO_PALETTE.p1Vermilion
          : hp <= this.config.fogThresholdHp
            ? UKIYO_PALETTE.p2Gamboge
            : UKIYO_PALETTE.whaleIndigo;
      ctx.fillRect(barX + 3, barY + 3, (barW - 6) * ratio, barH - 6);

      // 150 HP Kill Line marker
      const killX =
        barX + (this.config.harpoonDamage / this.config.whaleMaxHp) * barW;
      ctx.strokeStyle = UKIYO_PALETTE.p1Vermilion;
      ctx.lineWidth = 4.5;
      ctx.beginPath();
      ctx.moveTo(killX, barY - 7);
      ctx.lineTo(killX, barY + barH + 7);
      ctx.stroke();

      // 300 HP Fog Line marker
      if (this.config.fogEnabled && !pubView.isSuddenDeath) {
        const fogX =
          barX + (this.config.fogThresholdHp / this.config.whaleMaxHp) * barW;
        ctx.strokeStyle = UKIYO_PALETTE.ink;
        ctx.lineWidth = 3.5;
        ctx.setLineDash([7, 4]);
        ctx.beginPath();
        ctx.moveTo(fogX, barY - 7);
        ctx.lineTo(fogX, barY + barH + 7);
        ctx.stroke();
        ctx.setLineDash([]);
      }

      ctx.font = '900 28px monospace';
      ctx.textAlign = 'center';
      ctx.lineJoin = 'round';
      ctx.lineWidth = 7;
      ctx.strokeStyle = UKIYO_PALETTE.ink;
      const hpText = `${hp} / ${this.config.whaleMaxHp} HP  (KILL ≤ ${this.config.harpoonDamage})`;
      ctx.strokeText(hpText, LOGICAL_W / 2, barY + 38);
      ctx.fillStyle = UKIYO_PALETTE.washi;
      ctx.fillText(hpText, LOGICAL_W / 2, barY + 38);
    }

    if (this.showDebugHp && pubView.fogActive) {
      ctx.fillStyle = UKIYO_PALETTE.washi;
      ctx.fillRect(LOGICAL_W / 2 - 150, barY + barH + 8, 300, 30);
      ctx.strokeStyle = UKIYO_PALETTE.p1Vermilion;
      ctx.lineWidth = 3;
      ctx.strokeRect(LOGICAL_W / 2 - 150, barY + barH + 8, 300, 30);
      ctx.fillStyle = UKIYO_PALETTE.p1Vermilion;
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'center';
      ctx.fillText(
        `[DEBUG REAL HP: ${match.currentRound.whaleHp}]`,
        LOGICAL_W / 2,
        barY + barH + 30
      );
    }
  }

  private drawResultOverlay(
    ctx: CanvasRenderingContext2D,
    outcome: NonNullable<MatchState['currentRound']['outcome']>,
    nowMs: number
  ): void {
    const elapsed = nowMs - this.resultEnteredAtMs;
    const progress = Math.min(1, elapsed / this.config.resultDisplayMs);

    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.fillRect(360, 295, LOGICAL_W - 720, 320);
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 10;
    ctx.strokeRect(360, 295, LOGICAL_W - 720, 320);
    ctx.lineWidth = 3;
    ctx.strokeRect(374, 309, LOGICAL_W - 748, 292);

    const accent =
      outcome.winner === 0
        ? UKIYO_PALETTE.p1Vermilion
        : outcome.winner === 1
          ? '#C2820A'
          : UKIYO_PALETTE.ink;

    ctx.fillStyle = accent;
    ctx.font = '900 78px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(outcome.headline, LOGICAL_W / 2, 412);

    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.font = 'bold 30px monospace';
    let detail = '';
    if (outcome.kind === 'KILL' && outcome.winner !== null) {
      const winnerName =
        this.mode === 'SOLO' && this.botPlayer === outcome.winner
          ? `STORM KEEPER (${this.botDifficulty})`
          : `PLAYER ${outcome.winner + 1}`;
      detail = `${winnerName} STRUCK AT EXACT ${outcome.whaleHpAtResolution} HP!`;
    } else if (outcome.kind === 'ESCAPED_BOTH_MISSED') {
      detail = `BOTH STRUCK TOO EARLY — ${outcome.whaleHpAtResolution} HP REMAINING`;
    } else {
      detail = 'STORM LIGHTNING FINISHED THE WHALE — 0 POINTS';
    }
    ctx.fillText(detail, LOGICAL_W / 2, 488);

    // Progress bar to next round
    ctx.fillStyle = '#E2D6BA';
    ctx.fillRect(480, 540, LOGICAL_W - 960, 22);
    ctx.fillStyle = accent;
    ctx.fillRect(480, 540, (LOGICAL_W - 960) * (1 - progress), 22);
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 3;
    ctx.strokeRect(480, 540, LOGICAL_W - 960, 22);
  }

  private drawEmblemForgeOverlay(
    ctx: CanvasRenderingContext2D,
    nowMs: number
  ): void {
    if (!this.match) return;
    const winner: PlayerId = this.match.winner ?? 0;
    const winnerLabel = 'SKY CHAMPION';

    const emblemPieces =
      this.match.scores[winner] >= this.config.winsToWinMatch
        ? 3
        : Math.max(1, this.match.scores[winner]);

    drawEmblemForgeSpectacle(ctx, {
      elapsedMs: Math.max(0, nowMs - this.emblemForgeEnteredAtMs),
      winner,
      winnerPieces: emblemPieces,
      winnerLabel,
      nowMs,
    });
  }

  private drawMatchEndScreen(ctx: CanvasRenderingContext2D, nowMs: number): void {
    if (!this.match) return;

    // Gentle celebratory confetti drift & cheering spectator gallery behind scroll
    drawOrigamiConfetti(ctx, nowMs - this.matchEndEnteredAtMs + 1400, 9901, 55);
    drawForegroundCloudsAndSpectators(ctx, nowMs, 'CHEER', false);

    const winner: PlayerId = this.match.winner ?? 0;
    const winnerColor =
      winner === 0 ? UKIYO_PALETTE.p1Vermilion : '#C2820A';
    const winnerCrestLabel = 'SKY CHAMPION';

    // Grand Washi Match End Scroll (clears bottom cheering spectators cleanly!)
    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.fillRect(190, 74, LOGICAL_W - 380, 728);
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 10;
    ctx.strokeRect(190, 74, LOGICAL_W - 380, 728);
    ctx.lineWidth = 3;
    ctx.strokeRect(206, 90, LOGICAL_W - 412, 696);

    // Top Victory Banner inside scroll
    const matchWinnerLabel =
      this.match.winner === null
        ? 'MATCH COMPLETE'
        : this.mode === 'SOLO' && this.botPlayer === winner
          ? `STORM KEEPER (${this.botDifficulty}) WINS!`
          : `PLAYER ${winner + 1} WINS!`;
    ctx.fillStyle = winnerColor;
    ctx.font =
      matchWinnerLabel.length > 20
        ? '900 54px Georgia, serif'
        : '900 68px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText(matchWinnerLabel, LOGICAL_W / 2, 176);

    // Left-Center: Stamped Vector Woodblock Emblem!
    const emblemPieces =
      this.match.scores[winner] >= this.config.winsToWinMatch
        ? 3
        : Math.max(1, this.match.scores[winner]);
    drawUkiyoEmblem(ctx, {
      x: 560,
      y: 446,
      scale: 1.06,
      winner,
      winnerPieces: emblemPieces,
      nowMs,
      label: winnerCrestLabel,
    });

    // Right Column: Match Summary & Core-Computed Stats
    const colX = 875;
    const colW = 760;

    // Score Bar
    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.fillRect(colX, 224, colW, 82);
    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.font = '900 44px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      `FINAL SCORE   ${this.match.scores[0]}  —  ${this.match.scores[1]}`,
      colX + colW / 2,
      280
    );

    // 3 Stat Rows (strictly from match.stats computed in core/match.ts)
    const stats = this.match.stats;
    const closestText =
      stats.closestShortByHp !== null
        ? `SHORT BY ${stats.closestShortByHp} HP`
        : 'CLEAN — NO MISSES';
    const totalSuccessFakes = stats.successfulFakes[0] + stats.successfulFakes[1];
    const fakesText = `${totalSuccessFakes}  (P1: ${stats.successfulFakes[0]} · P2: ${stats.successfulFakes[1]})`;
    const roundsText = `${stats.totalRounds} ${stats.totalRounds === 1 ? 'ROUND' : 'ROUNDS'}`;

    const statRows: Array<{ label: string; value: string; accent: string }> = [
      {
        label: 'CLOSEST STEAL MISS',
        value: closestText,
        accent: UKIYO_PALETTE.p1Vermilion,
      },
      {
        label: 'SUCCESSFUL FAKES',
        value: fakesText,
        accent: UKIYO_PALETTE.skyTop,
      },
      {
        label: 'TOTAL ROUNDS',
        value: roundsText,
        accent: UKIYO_PALETTE.ink,
      },
    ];

    for (let i = 0; i < statRows.length; i++) {
      const ry = 330 + i * 82;
      const row = statRows[i];
      ctx.fillStyle = '#F7F0DF';
      ctx.fillRect(colX, ry, colW, 66);
      ctx.strokeStyle = UKIYO_PALETTE.ink;
      ctx.lineWidth = 4;
      ctx.strokeRect(colX, ry, colW, 66);

      ctx.fillStyle = row.accent;
      ctx.fillRect(colX, ry, 14, 66);

      ctx.fillStyle = '#4B5563';
      ctx.font = 'bold 20px monospace';
      ctx.textAlign = 'left';
      ctx.fillText(row.label, colX + 30, ry + 41);

      ctx.fillStyle = row.accent;
      ctx.font = '900 26px monospace';
      ctx.textAlign = 'right';
      ctx.fillText(row.value, colX + colW - 26, ry + 42);
    }

    // Play Again CTA Button (clickable anywhere on screen or press F / J immediately!)
    ctx.fillStyle = UKIYO_PALETTE.p1Vermilion;
    ctx.fillRect(colX, 602, colW, 92);
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 6;
    ctx.strokeRect(colX, 602, colW, 92);
    ctx.strokeStyle = UKIYO_PALETTE.washi;
    ctx.lineWidth = 3;
    ctx.strokeRect(colX + 8, 610, colW - 16, 76);

    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.font = '900 34px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('PLAY AGAIN  ·  PRESS [F] OR [J]', colX + colW / 2, 660);

    // 15-Second Inactivity Countdown back to Attract
    const remainSec = Math.ceil(
      Math.max(
        0,
        this.config.matchEndIdleTimeoutMs - (nowMs - this.matchEndEnteredAtMs)
      ) / 1000
    );
    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.font = 'bold 21px monospace';
    ctx.textAlign = 'center';
    ctx.fillText(
      `RETURNING TO ATTRACT IN ${remainSec}s...`,
      colX + colW / 2,
      746
    );
  }

  private drawPauseOverlay(ctx: CanvasRenderingContext2D): void {
    ctx.fillStyle = 'rgba(20, 33, 61, 0.72)';
    ctx.fillRect(0, 0, LOGICAL_W, LOGICAL_H);

    ctx.fillStyle = UKIYO_PALETTE.washi;
    ctx.strokeStyle = UKIYO_PALETTE.ink;
    ctx.lineWidth = 8;
    ctx.fillRect(520, 390, 880, 260);
    ctx.strokeRect(520, 390, 880, 260);

    ctx.fillStyle = UKIYO_PALETTE.ink;
    ctx.font = '900 58px Georgia, serif';
    ctx.textAlign = 'center';
    ctx.fillText('PAUSED', LOGICAL_W / 2, 488);

    ctx.font = 'bold 24px monospace';
    ctx.fillText('ACTIVE HOLDS CLEARED SAFELY', LOGICAL_W / 2, 544);
    ctx.fillStyle = UKIYO_PALETTE.p1Vermilion;
    ctx.fillText('PRESS [F], [J], OR TAP SCREEN TO RESUME', LOGICAL_W / 2, 600);
  }
}
