import { useCallback, useEffect, useRef, useState } from 'react';
import type { BotDifficulty } from '../core/bot';
import { createConfig, DEFAULT_CONFIG, type GameConfig } from '../core/config';
import { StealTheSkyScene, type SceneTelemetry } from '../render/scene';
import { DebugPanel } from './DebugPanel';

const DIFFICULTIES: readonly BotDifficulty[] = ['DRIZZLE', 'GALE', 'TYPHOON'];

export function App() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const sceneRef = useRef<StealTheSkyScene | null>(null);

  const [config, setConfig] = useState<GameConfig>(() => createConfig());
  const [botDifficulty, setBotDifficulty] = useState<BotDifficulty>('GALE');
  const [muted, setMuted] = useState(false);
  const [debugOpen, setDebugOpen] = useState(false);
  const [showDebugHp, setShowDebugHp] = useState(false);
  const [telemetry, setTelemetry] = useState<SceneTelemetry | null>(null);

  const debugOpenRef = useRef(debugOpen);
  debugOpenRef.current = debugOpen;

  const toggleFullscreen = useCallback(() => {
    try {
      if (!document.fullscreenElement) {
        void document.documentElement.requestFullscreen?.();
      } else {
        void document.exitFullscreen?.();
      }
    } catch {
      // Fullscreen may be blocked outside user gesture or in embedded iframe
    }
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const scene = new StealTheSkyScene(canvas, DEFAULT_CONFIG, {
      onToggleDebug: () => setDebugOpen((prev) => !prev),
      onToggleFullscreen: () => toggleFullscreen(),
      onMuteChange: (isMuted) => setMuted(isMuted),
      onTelemetry: (snap) => {
        // Only update React telemetry state when the Debug Panel is open
        if (debugOpenRef.current) {
          setTelemetry(snap);
        }
      },
    });

    sceneRef.current = scene;
    scene.start();

    return () => {
      scene.destroy();
      sceneRef.current = null;
    };
  }, [toggleFullscreen]);

  const handleChangeConfig = useCallback((patch: Partial<GameConfig>) => {
    setConfig((prev) => {
      const next = { ...prev, ...patch };
      sceneRef.current?.updateConfig(next);
      return next;
    });
  }, []);

  const handleResetDefaults = useCallback(() => {
    const fresh = createConfig();
    setConfig(fresh);
    sceneRef.current?.updateConfig(fresh);
  }, []);

  const handleToggleShowDebugHp = useCallback((show: boolean) => {
    setShowDebugHp(show);
    sceneRef.current?.setShowDebugHp(show);
  }, []);

  const handleSelectDifficulty = useCallback((diff: BotDifficulty) => {
    setBotDifficulty(diff);
    sceneRef.current?.setBotDifficulty(diff);
  }, []);

  const isShowcase =
    typeof window !== 'undefined' &&
    Boolean(new URLSearchParams(window.location.search).get('showcase'));

  return (
    <div className="stage-container">
      <canvas ref={canvasRef} className="game-canvas" />

      {!isShowcase && (
      <div
        className="top-right-controls"
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
      >
        {DIFFICULTIES.map((diff) => (
          <button
            key={diff}
            type="button"
            className={`hud-pill-btn${botDifficulty === diff ? ' active' : ''}`}
            onClick={() => handleSelectDifficulty(diff)}
            title={`Storm Keeper Solo AI difficulty: ${diff}`}
          >
            {diff}
          </button>
        ))}
        <button
          type="button"
          className={`hud-pill-btn${muted ? ' active' : ''}`}
          onClick={() => sceneRef.current?.toggleMute()}
        >
          {muted ? 'MUTED [M]' : 'SOUND [M]'}
        </button>
        <button
          type="button"
          className={`hud-pill-btn${debugOpen ? ' active' : ''}`}
          onClick={() => setDebugOpen((prev) => !prev)}
        >
          DEBUG [D]
        </button>
        <button
          type="button"
          className="hud-pill-btn"
          onClick={toggleFullscreen}
        >
          FULLSCREEN [ENTER]
        </button>
      </div>
      )}

      {debugOpen && (
        <DebugPanel
          config={config}
          telemetry={telemetry}
          showDebugHp={showDebugHp}
          onChangeConfig={handleChangeConfig}
          onResetDefaults={handleResetDefaults}
          onToggleShowDebugHp={handleToggleShowDebugHp}
          onRestartMatch={() => sceneRef.current?.restartCurrentRound()}
          onStartSolo={() => sceneRef.current?.startSoloImmediate(0)}
          onJumpAttract={() => sceneRef.current?.jumpToAttract()}
          onClose={() => setDebugOpen(false)}
        />
      )}
    </div>
  );
}
