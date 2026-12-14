import type { GameConfig } from '../core/config';
import type { SceneTelemetry } from '../render/scene';

interface DebugPanelProps {
  config: GameConfig;
  telemetry: SceneTelemetry | null;
  showDebugHp: boolean;
  onChangeConfig: (patch: Partial<GameConfig>) => void;
  onResetDefaults: () => void;
  onToggleShowDebugHp: (show: boolean) => void;
  onRestartMatch: () => void;
  onStartSolo: () => void;
  onJumpAttract: () => void;
  onClose: () => void;
}

interface SliderSpec {
  key: keyof GameConfig;
  label: string;
  min: number;
  max: number;
  step: number;
  unit: string;
}

const SLIDERS: readonly SliderSpec[] = [
  { key: 'harpoonDamage', label: 'Harpoon Damage', min: 50, max: 350, step: 10, unit: 'HP' },
  { key: 'fogThresholdHp', label: 'Fog Threshold', min: 0, max: 600, step: 25, unit: 'HP' },
  { key: 'raiseDurationMs', label: 'Raise Duration', min: 150, max: 700, step: 25, unit: 'ms' },
  { key: 'exhaustionDurationMs', label: 'Exhaustion Limit', min: 700, max: 2500, step: 50, unit: 'ms' },
  { key: 'fakeCooldownMs', label: 'Fake Cooldown', min: 100, max: 900, step: 50, unit: 'ms' },
  { key: 'exhaustionStunMs', label: 'Exhaustion Stun', min: 400, max: 1800, step: 100, unit: 'ms' },
  { key: 'whaleMaxHp', label: 'Whale Max HP', min: 500, max: 1600, step: 50, unit: 'HP' },
  { key: 'clashWindowMs', label: 'Clash Window', min: 0, max: 60, step: 5, unit: 'ms' },
  { key: 'winsToWinMatch', label: 'Wins To Win', min: 1, max: 5, step: 1, unit: 'pts' },
  { key: 'maxRounds', label: 'Max Rounds', min: 3, max: 9, step: 1, unit: 'rds' },
];

export function DebugPanel({
  config,
  telemetry,
  showDebugHp,
  onChangeConfig,
  onResetDefaults,
  onToggleShowDebugHp,
  onRestartMatch,
  onStartSolo,
  onJumpAttract,
  onClose,
}: DebugPanelProps) {
  return (
    <aside
      className="debug-panel"
      onPointerDown={(e) => e.stopPropagation()}
      onPointerUp={(e) => e.stopPropagation()}
    >
      <h2>
        <span>Tuning &amp; Debug [D]</span>
        <button
          type="button"
          className="hud-pill-btn"
          onClick={onClose}
          style={{ padding: '2px 7px' }}
        >
          X
        </button>
      </h2>

      {telemetry && (
        <div className="debug-telemetry">
          <div>Screen: {telemetry.screen}</div>
          <div>FPS: {telemetry.fps}</div>
          <div>Mode: {telemetry.mode}</div>
          <div>
            Score: {telemetry.scores[0]} - {telemetry.scores[1]}
          </div>
          <div>
            Round: {telemetry.roundNumber}
            {telemetry.isSuddenDeath ? ' (SD)' : ''}
          </div>
          <div>Fog: {telemetry.fogActive ? 'ON' : 'OFF'}</div>
          <div>Real HP: {telemetry.realWhaleHp ?? '-'}</div>
          <div>Sound: {telemetry.muted ? 'MUTED' : 'ON'}</div>
        </div>
      )}

      <label className="debug-checkbox">
        <input
          type="checkbox"
          checked={config.fogEnabled}
          onChange={(e) => onChangeConfig({ fogEnabled: e.target.checked })}
        />
        <span>Enable Fog of War (≤ {config.fogThresholdHp} HP)</span>
      </label>

      <label className="debug-checkbox">
        <input
          type="checkbox"
          checked={showDebugHp}
          onChange={(e) => onToggleShowDebugHp(e.target.checked)}
        />
        <span>Reveal Real HP Under Fog (Playtest)</span>
      </label>

      {SLIDERS.map((s) => {
        const val = config[s.key] as number;
        return (
          <div className="debug-row" key={s.key}>
            <label>
              <span>{s.label}</span>
              <span>
                {val} {s.unit}
              </span>
            </label>
            <input
              type="range"
              min={s.min}
              max={s.max}
              step={s.step}
              value={val}
              onChange={(e) =>
                onChangeConfig({ [s.key]: Number(e.target.value) } as Partial<GameConfig>)
              }
            />
          </div>
        );
      })}

      <div className="debug-actions">
        <button type="button" className="debug-action-btn" onClick={onStartSolo}>
          Play Solo vs AI
        </button>
        <button type="button" className="debug-action-btn" onClick={onRestartMatch}>
          Restart Match
        </button>
        <button
          type="button"
          className="debug-action-btn secondary"
          onClick={onJumpAttract}
        >
          To Attract
        </button>
        <button
          type="button"
          className="debug-action-btn danger"
          onClick={onResetDefaults}
        >
          Reset Defaults
        </button>
      </div>
    </aside>
  );
}
