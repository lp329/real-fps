import { useState } from 'react';
import { ArrowRight, Bomb, Gamepad2, Globe, Pause, Play, RotateCcw, Settings, Volume2, VolumeX, X } from 'lucide-react';
import {
  getMatchRank,
  getStrings,
  type ArmorTier,
  type FireMode,
  type GameMode,
  type GameSettings,
  type GraphicsQuality,
  type HudSnapshot,
  type LoadoutConfig,
  type OpticType,
  type WeaponSlot,
} from '../game';
import { Minimap } from './Minimap';

interface TacticalHudProps {
  hud: HudSnapshot;
  muted: boolean;
  pointerLocked: boolean;
  showTouchControls: boolean;
  selectedStage: number;
  gameMode: GameMode;
  loadout: LoadoutConfig;
  settings: GameSettings;
  fps: number;
  killFeed: { text: string; isHeadshot: boolean; id: number } | null;
  onSelectStage: (idx: number) => void;
  onSelectMode: (mode: GameMode) => void;
  onChangeLoadout: (loadout: LoadoutConfig) => void;
  onChangeSettings: (settings: GameSettings) => void;
  onSwitchWeapon: (slot: WeaponSlot) => void;
  onToggleFireMode: () => void;
  onThrowGrenade: () => void;
  onSwitchGrenadeKind: () => void;
  onStart: () => void;
  onResume: () => void;
  onPause: () => void;
  onRestart: () => void;
  onNextStage: () => void;
  onReturnToTitle: () => void;
  onToggleMute: () => void;
  onToggleTouchControls: () => void;
  onRequestLock: () => void;
}

function formatTime(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const ds = Math.floor((sec % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${ds}`;
}

export function TacticalHud({
  hud,
  muted,
  pointerLocked,
  showTouchControls,
  selectedStage,
  gameMode,
  loadout,
  settings,
  fps,
  killFeed,
  onSelectStage,
  onSelectMode,
  onChangeLoadout,
  onChangeSettings,
  onSwitchWeapon,
  onToggleFireMode,
  onThrowGrenade,
  onSwitchGrenadeKind,
  onStart,
  onResume,
  onPause,
  onRestart,
  onNextStage,
  onReturnToTitle,
  onToggleMute,
  onToggleTouchControls,
  onRequestLock,
}: TacticalHudProps) {
  const [settingsOpen, setSettingsOpen] = useState(false);

  const s = getStrings(settings.language);
  const localizedStageName = s.stageNames[hud.stageIndex] ?? hud.stageName;
  const accuracy = hud.shotsFired > 0 ? Math.round((hud.shotsHit / hud.shotsFired) * 100) : 0;
  const isKnife = hud.weaponSlot === 'knife';
  const ammoPct = hud.magSize > 0 ? (hud.ammoInMag / hud.magSize) * 100 : 0;
  const hpPct = hud.maxHp > 0 ? (hud.hp / hud.maxHp) * 100 : 0;
  const armorPct = hud.maxArmor > 0 ? (hud.armor / hud.maxArmor) * 100 : 0;
  const lowAmmo = !isKnife && hud.ammoInMag <= 6 && !hud.reloading;
  const crosshairOpacity = Math.max(0, 1 - hud.adsProgress * 1.35);

  const hitMarkerColor =
    hud.hitMarkerType === 'kill' || hud.hitMarkerType === 'headshot' ? '#ef4444' : '#f8fafc';

  const setOptic = (optic: OpticType) => onChangeLoadout({ ...loadout, optic });
  const setFireMode = (fireMode: FireMode) => onChangeLoadout({ ...loadout, fireMode });
  const setSuppressor = (suppressor: boolean) => onChangeLoadout({ ...loadout, suppressor });
  const setArmorTier = (armorTier: ArmorTier) => onChangeLoadout({ ...loadout, armorTier });
  const toggleLanguage = () =>
    onChangeSettings({ ...settings, language: settings.language === 'ja' ? 'en' : 'ja' });

  const damageVignetteOpacity = Math.min(0.88, Math.max(hud.damageFlash, hud.lowHpPulse * 0.56));
  const rank = getMatchRank(hud);
  const rankColor =
    rank === 'S'
      ? 'text-[#fbbf24] border-[#fbbf24]'
      : rank === 'A'
        ? 'text-[#34d399] border-[#34d399]'
        : rank === 'B'
          ? 'text-[#38bdf8] border-[#38bdf8]'
          : 'text-[#cbd5e1] border-white/30';

  const activeFireModeLabel =
    hud.fireMode === 'AUTO' ? s.auto : hud.fireMode === 'BURST' ? s.burst : s.semi;
  const opticLabel =
    hud.optic === 'scope_2x' ? s.scope2x : hud.optic === 'holo' ? s.holo : s.redDot;

  const translateFeed = (text: string) => {
    if (text === 'HEADSHOT') return s.feedHeadshot;
    if (text === 'ELIMINATED') return s.feedEliminated;
    if (text === 'SQUAD ASSIST') return s.feedAssist;
    return text;
  };

  const translateLoot = (kind: string) => {
    if (kind === 'armor_plate') return s.lootArmor;
    if (kind === 'medkit') return s.lootMedkit;
    return s.lootAmmo;
  };

  const renderSettingsBody = () => (
    <div className="space-y-4">
      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs text-[#cbd5e1]">
          <span>{s.sensitivity}</span>
          <span className="font-mono-tech text-white tabular-nums">{settings.sensitivity.toFixed(1)}×</span>
        </div>
        <input
          type="range"
          min={0.4}
          max={2.2}
          step={0.1}
          value={settings.sensitivity}
          onChange={(e) => onChangeSettings({ ...settings, sensitivity: Number(e.target.value) })}
          className="h-1.5 w-full cursor-pointer accent-[#f59e0b]"
        />
      </div>

      <div>
        <div className="mb-1.5 flex items-center justify-between text-xs text-[#cbd5e1]">
          <span>{s.volume}</span>
          <span className="font-mono-tech text-white tabular-nums">{Math.round(settings.volume * 100)}%</span>
        </div>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={settings.volume}
          onChange={(e) => onChangeSettings({ ...settings, volume: Number(e.target.value) })}
          className="h-1.5 w-full cursor-pointer accent-[#f59e0b]"
        />
      </div>

      <div>
        <div className="mb-1.5 text-xs text-[#cbd5e1]">{s.quality}</div>
        <div className="grid grid-cols-3 gap-1.5">
          {(['low', 'medium', 'high'] as GraphicsQuality[]).map((q) => (
            <button
              key={q}
              type="button"
              onClick={() => onChangeSettings({ ...settings, quality: q })}
              className={`tac-press rounded-sm border px-2 py-1.5 text-xs font-medium cursor-pointer ${
                settings.quality === q
                  ? 'border-[#f59e0b] bg-[#f59e0b]/22 text-[#fbbf24]'
                  : 'border-white/14 bg-[rgba(7,10,14,0.55)] text-[#b9c3ce] hover:text-white'
              }`}
            >
              {q === 'low' ? s.qualityLow : q === 'medium' ? s.qualityMed : s.qualityHigh}
            </button>
          ))}
        </div>
      </div>

      <div className="flex items-center justify-between border-t border-white/12 pt-3">
        <span className="text-xs text-[#cbd5e1]">{s.showFps}</span>
        <button
          type="button"
          onClick={() => onChangeSettings({ ...settings, showFps: !settings.showFps })}
          className={`tac-press rounded-sm border px-3 py-1 text-xs font-semibold cursor-pointer ${
            settings.showFps
              ? 'border-[#34d399] bg-[#34d399]/20 text-[#34d399]'
              : 'border-white/14 bg-[rgba(7,10,14,0.55)] text-[#9aa5b1]'
          }`}
        >
          {settings.showFps ? s.on : s.off}
        </button>
      </div>
    </div>
  );

  return (
    <div className="pointer-events-none fixed inset-0 z-20 overflow-hidden text-[#eef2f5]">
      {/* Damage & low-HP heartbeat edge flash vignette */}
      {damageVignetteOpacity > 0.02 && (
        <div
          className="absolute inset-0 transition-opacity duration-75"
          style={{
            opacity: damageVignetteOpacity,
            background:
              hud.lowHpPulse > 0.1
                ? 'radial-gradient(ellipse at center, rgba(153,27,27,0) 40%, rgba(185,28,28,0.62) 100%)'
                : 'radial-gradient(ellipse at center, rgba(185,28,28,0) 46%, rgba(185,28,28,0.54) 100%)',
          }}
        />
      )}

      {/* Battle Royale Zone Gas edge vignette */}
      {hud.zoneGasIntensity > 0.02 && hud.phase === 'playing' && (
        <div
          className="absolute inset-0 transition-opacity duration-150"
          style={{
            opacity: Math.min(0.75, hud.zoneGasIntensity * 0.72),
            background:
              'radial-gradient(ellipse at center, rgba(16,185,129,0) 38%, rgba(5,150,105,0.48) 100%)',
          }}
        />
      )}

      {/* Ceramic Armor Shatter Flash Vignette */}
      {hud.armorBreakFlash > 0.04 && hud.phase === 'playing' && (
        <div
          className="absolute inset-0 transition-opacity duration-75"
          style={{
            opacity: Math.min(0.85, hud.armorBreakFlash * 0.9),
            background:
              'radial-gradient(ellipse at center, rgba(56,189,248,0) 44%, rgba(14,165,233,0.52) 100%)',
          }}
        />
      )}

      {/* Flashbang blinding white-out overlay */}
      {hud.flashBlindAlpha > 0.02 && hud.phase === 'playing' && (
        <div
          className="pointer-events-none absolute inset-0 bg-[#f8fafc]"
          style={{ opacity: hud.flashBlindAlpha }}
        />
      )}

      {/* DEPLOYING CINEMATIC LETTERBOX BAR FADE */}
      {hud.phase === 'deploying' && (
        <div className="absolute inset-0 flex flex-col justify-between transition-opacity duration-500">
          <div className="h-12 bg-black/85" />
          <div className="self-center font-display text-lg font-bold tracking-[0.22em] text-[#f59e0b]">
            {s.deploying} — {localizedStageName}
          </div>
          <div className="h-12 bg-black/85" />
        </div>
      )}

      {/* Optional FPS Counter */}
      {settings.showFps && hud.phase === 'playing' && (
        <div className="pointer-events-none absolute left-[max(12px,env(safe-area-inset-left))] top-[64px] rounded-sm border border-white/12 bg-[rgba(7,10,14,0.62)] px-2 py-0.5 font-mono-tech text-[10px] text-[#34d399] tabular-nums">
          {fps} FPS
        </div>
      )}

      {/* ACTIVE GAMEPLAY HUD */}
      {hud.phase === 'playing' && (
        <>
          {/* Top Tactical Telemetry Strip */}
          <div className="flex items-start justify-between gap-2 pl-[max(12px,env(safe-area-inset-left))] pr-[max(12px,env(safe-area-inset-right))] pt-[max(10px,env(safe-area-inset-top))]">
            {/* Mode-aware Score / Hostiles / BR Alive Cluster */}
            <div className="flex items-center gap-3 sm:gap-5 rounded-sm border border-white/12 bg-[rgba(7,10,14,0.58)] px-2.5 sm:px-4 py-1.5">
              {hud.mode === 'battle_royale' ? (
                <>
                  <div>
                    <div className="text-[10px] text-[#34d399] tracking-wider whitespace-nowrap">{s.alive}</div>
                    <div className="font-display text-xl sm:text-2xl font-bold leading-none tabular-nums">
                      <span className="text-white">{hud.aliveCount}</span>
                      <span className="text-[#788492] text-sm sm:text-base"> / {hud.totalCombatants}</span>
                    </div>
                  </div>
                  <div className="h-7 w-px bg-white/12" />
                  <div>
                    <div className="text-[10px] text-[#f59e0b] tracking-wider whitespace-nowrap">{s.kills}</div>
                    <div className="font-display text-xl sm:text-2xl font-bold leading-none text-[#fbbf24] tabular-nums">
                      {hud.kills}
                    </div>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <div className="text-[10px] text-[#9aa5b1] tracking-wide whitespace-nowrap">{s.score}</div>
                    <div className="font-display text-lg sm:text-2xl font-bold leading-none text-white tabular-nums">
                      {hud.score.toLocaleString()}
                    </div>
                  </div>
                  <div className="h-7 w-px bg-white/12" />
                  <div>
                    <div className="text-[10px] text-[#9aa5b1] tracking-wide whitespace-nowrap">{s.hostiles}</div>
                    <div className="font-display text-lg sm:text-2xl font-bold leading-none tabular-nums">
                      <span className="text-[#f59e0b]">{hud.enemiesRemaining}</span>
                      <span className="text-[#788492] text-sm sm:text-base"> / {hud.totalEnemies}</span>
                    </div>
                  </div>
                  <div className="hidden md:block h-7 w-px bg-white/12" />
                  <div className="hidden md:block">
                    <div className="text-[10px] text-[#7dd3fc] tracking-wide whitespace-nowrap">{s.squad}</div>
                    <div className="font-display text-2xl font-bold leading-none text-[#7dd3fc] tabular-nums">
                      {hud.alliesAlive} / {hud.totalAllies}
                    </div>
                  </div>
                </>
              )}
              {hud.combo >= 2 && (
                <>
                  <div className="h-7 w-px bg-white/12" />
                  <div className="min-w-[42px]">
                    <div className="text-[9px] text-[#f59e0b] tracking-wide whitespace-nowrap">{s.combo}</div>
                    <div className="font-display text-lg sm:text-xl font-bold leading-none text-[#f59e0b] tabular-nums">
                      x{hud.combo}
                    </div>
                    <div className="mt-0.5 h-[2px] w-full bg-white/15">
                      <div className="h-full bg-[#f59e0b]" style={{ width: `${Math.round(hud.comboTimerRatio * 100)}%` }} />
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Center Timer & Stage Name */}
            <div className="hidden sm:flex flex-col items-center rounded-sm border border-white/12 bg-[rgba(7,10,14,0.52)] px-4 py-1">
              <div className="text-[11px] text-[#a5b0bc] whitespace-nowrap">
                {localizedStageName} · {s.stageLabel} {hud.stageIndex + 1}/{hud.totalStages}
              </div>
              <div className="font-mono-tech text-base font-semibold leading-tight text-white tracking-wider">
                {formatTime(hud.elapsedSec)}
              </div>
            </div>

            {/* Touch Toggle, Audio & Pause Actions */}
            <div className="pointer-events-auto flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={onToggleTouchControls}
                title={s.touchToggle}
                aria-label={s.touchToggle}
                className={`tac-press flex h-9 w-9 items-center justify-center rounded-sm border cursor-pointer ${
                  showTouchControls
                    ? 'border-[#f59e0b]/70 bg-[rgba(245,158,11,0.2)] text-[#f59e0b]'
                    : 'border-white/12 bg-[rgba(7,10,14,0.54)] text-[#d8e0e8] hover:bg-[rgba(20,27,36,0.76)]'
                }`}
              >
                <Gamepad2 className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={muted ? s.unmute : s.mute}
                className="tac-press flex h-9 w-9 items-center justify-center rounded-sm border border-white/12 bg-[rgba(7,10,14,0.54)] text-[#d8e0e8] hover:bg-[rgba(20,27,36,0.76)] hover:text-white cursor-pointer"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
              <button
                type="button"
                onClick={onPause}
                aria-label={s.paused}
                className="tac-press flex h-9 w-9 items-center justify-center rounded-sm border border-white/12 bg-[rgba(7,10,14,0.54)] text-[#d8e0e8] hover:bg-[rgba(20,27,36,0.76)] hover:text-white cursor-pointer"
              >
                <Pause className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Upper-Right Minimap & Live Elimination Kill Feed (safe-area clamped) */}
          <div className="pointer-events-none absolute right-[max(12px,env(safe-area-inset-right))] top-[58px] sm:top-[64px] flex max-w-[calc(100vw-24px)] flex-col items-end gap-2">
            <div className="hidden sm:block">
              <Minimap hud={hud} strings={s} />
            </div>
            {hud.killFeed.length > 0 && (
              <div className="flex flex-col items-end gap-1 max-w-[210px]">
                {hud.killFeed.slice(0, 4).map((entry) => (
                  <div
                    key={entry.id}
                    className={`anim-killfeed-in rounded-sm border px-2 py-0.5 font-mono-tech text-[10px] tracking-wide whitespace-nowrap ${
                      entry.isPlayerKiller
                        ? 'border-[#f59e0b]/65 bg-[rgba(120,53,15,0.58)] text-[#fef3c7]'
                        : entry.victim === 'YOU'
                          ? 'border-[#ef4444]/75 bg-[rgba(127,29,29,0.62)] text-[#fecaca]'
                          : 'border-white/10 bg-[rgba(7,10,14,0.52)] text-[#cbd5e1]'
                    }`}
                  >
                    <span className="font-semibold">{entry.killer}</span>
                    <span className="mx-1.5 text-white/45">
                      {entry.isZone ? '[GAS]' : entry.isHeadshot ? '[HS]' : '▸'}
                    </span>
                    <span>{entry.victim}</span>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Center Dynamic Crosshair & Hit Marker */}
          <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
            <div
              className="relative"
              style={{ opacity: crosshairOpacity, transition: 'opacity 90ms linear' }}
            >
              <div className="absolute left-1/2 top-1/2 h-[2px] w-[2px] -translate-x-1/2 -translate-y-1/2 bg-white/90 shadow-[0_0_2px_rgba(0,0,0,0.9)]" />
              <div
                className="absolute left-1/2 h-[9px] w-[2px] -translate-x-1/2 bg-white/95 shadow-[0_0_2px_rgba(0,0,0,0.9)]"
                style={{ bottom: `${hud.spreadPx}px` }}
              />
              <div
                className="absolute left-1/2 h-[9px] w-[2px] -translate-x-1/2 bg-white/95 shadow-[0_0_2px_rgba(0,0,0,0.9)]"
                style={{ top: `${hud.spreadPx}px` }}
              />
              <div
                className="absolute top-1/2 h-[2px] w-[9px] -translate-y-1/2 bg-white/95 shadow-[0_0_2px_rgba(0,0,0,0.9)]"
                style={{ right: `${hud.spreadPx}px` }}
              />
              <div
                className="absolute top-1/2 h-[2px] w-[9px] -translate-y-1/2 bg-white/95 shadow-[0_0_2px_rgba(0,0,0,0.9)]"
                style={{ left: `${hud.spreadPx}px` }}
              />
            </div>

            {hud.hitMarkerActive && (
              <>
                {hud.hitMarkerType === 'kill' && (
                  <div className="anim-kill-ring pointer-events-none absolute left-1/2 top-1/2 h-9 w-9 rounded-full border-2 border-[#ef4444]/90" />
                )}
                <svg
                  key={`${hud.hitMarkerType}-${Math.floor(hud.hitMarkerAge * 30)}`}
                  width={hud.hitMarkerType === 'kill' ? '44' : '38'}
                  height={hud.hitMarkerType === 'kill' ? '44' : '38'}
                  viewBox="0 0 36 36"
                  className="anim-hitmarker-pop absolute left-1/2 top-1/2"
                >
                  <g
                    stroke={hitMarkerColor}
                    strokeWidth={hud.hitMarkerType === 'kill' ? '2.8' : hud.hitMarkerType === 'headshot' ? '2.5' : '2'}
                    strokeLinecap="square"
                  >
                    <line x1="6" y1="6" x2="13" y2="13" />
                    <line x1="30" y1="6" x2="23" y2="13" />
                    <line x1="6" y1="30" x2="13" y2="23" />
                    <line x1="30" y1="30" x2="23" y2="23" />
                    {hud.hitMarkerType === 'headshot' && (
                      <>
                        <line x1="4" y1="4" x2="9" y2="9" strokeWidth="1.4" strokeOpacity="0.85" />
                        <line x1="32" y1="4" x2="27" y2="9" strokeWidth="1.4" strokeOpacity="0.85" />
                        <line x1="4" y1="32" x2="9" y2="27" strokeWidth="1.4" strokeOpacity="0.85" />
                        <line x1="32" y1="32" x2="27" y2="27" strokeWidth="1.4" strokeOpacity="0.85" />
                      </>
                    )}
                  </g>
                </svg>
              </>
            )}

            {killFeed && (
              <div
                key={killFeed.id}
                className={`anim-kill-flash absolute left-1/2 top-12 whitespace-nowrap font-display text-sm font-bold tracking-[0.12em] ${
                  killFeed.isHeadshot
                    ? 'text-[#ef4444]'
                    : killFeed.text === 'SQUAD ASSIST'
                      ? 'text-[#7dd3fc]'
                      : 'text-[#f8fafc]'
                }`}
                style={{ textShadow: '0 2px 10px rgba(0,0,0,0.9)' }}
              >
                {translateFeed(killFeed.text)}
              </div>
            )}

            {/* Directional Damage (Red) & Gunfire (Amber) Arc Indicators */}
            {hud.directionalIndicators.map((ind) => {
              const deg = (ind.angleRad * 180) / Math.PI;
              const isDmg = ind.kind === 'damage';
              return (
                <div
                  key={ind.id}
                  className="pointer-events-none absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
                  style={{
                    width: isDmg ? 168 : 196,
                    height: isDmg ? 168 : 196,
                    transform: `translate(-50%, -50%) rotate(${deg}deg)`,
                    opacity: ind.alpha,
                  }}
                >
                  <svg width="100%" height="100%" viewBox="0 0 100 100">
                    <path
                      d={isDmg ? 'M 33 10 A 44 44 0 0 1 67 10' : 'M 40 8 A 46 46 0 0 1 60 8'}
                      fill="none"
                      stroke={isDmg ? '#ef4444' : '#f59e0b'}
                      strokeWidth={isDmg ? '3.4' : '1.8'}
                      strokeLinecap="round"
                    />
                  </svg>
                </div>
              );
            })}

            {hud.reloading && (
              <div className="absolute left-1/2 top-10 -translate-x-1/2 flex flex-col items-center">
                <div className="h-[3px] w-20 bg-white/20 overflow-hidden">
                  <div className="h-full bg-[#f59e0b]" style={{ width: `${Math.round(hud.reloadProgress * 100)}%` }} />
                </div>
                <span className="mt-1 text-[11px] font-medium tracking-wider text-[#f59e0b] whitespace-nowrap">
                  {s.reloading}
                </span>
              </div>
            )}

            {hud.nearbyLoot && (
              <div className="absolute left-1/2 top-20 -translate-x-1/2 whitespace-nowrap rounded-sm border border-white/18 bg-[rgba(7,10,14,0.8)] px-2.5 py-1 font-mono-tech text-[10px] tracking-wider text-[#eef2f5]">
                <span className="mr-1.5 rounded-sm bg-[#f59e0b] px-1 font-semibold text-[#0b0e12]">F</span>
                {translateLoot(hud.nearbyLoot.kind)}
              </div>
            )}
          </div>

          {/* Bottom-Left Vitality Panel (Blue Ceramic Armor + Health) */}
          <div className="absolute bottom-[max(12px,env(safe-area-inset-bottom))] left-[max(12px,env(safe-area-inset-left))] min-w-[138px] sm:min-w-[156px] rounded-sm border border-white/12 bg-[rgba(7,10,14,0.62)] px-2.5 sm:px-3 py-1.5">
            <div className="flex items-center justify-between gap-2 text-[9px] font-mono-tech">
              <span className="text-[#38bdf8] tracking-wider">{s.armorLabel}</span>
              <span className="text-[#bae6fd] tabular-nums">{hud.armor}</span>
            </div>
            <div className="mt-0.5 h-[4px] w-full bg-white/12 overflow-hidden">
              <div
                className="h-full bg-[#38bdf8] transition-all duration-100"
                style={{ width: `${Math.max(0, Math.min(100, armorPct))}%` }}
              />
            </div>

            <div className="mt-1.5 flex items-baseline justify-between gap-3">
              <span className="text-[10px] text-[#9aa5b1] tracking-wider">{s.hp}</span>
              <span
                className={`font-mono-tech text-[10px] whitespace-nowrap ${
                  hud.sliding ? 'text-[#38bdf8] font-semibold' : 'text-[#9aa5b1]'
                }`}
              >
                {!hud.grounded ? s.air : hud.sliding ? s.slide : hud.crouching ? s.crouch : hud.sprinting ? s.sprint : s.ready}
              </span>
            </div>
            <div className="flex items-baseline gap-1.5">
              <span
                className={`font-display text-2xl font-bold leading-none tabular-nums ${
                  hud.hp <= 35 ? 'text-[#ef4444]' : 'text-white'
                }`}
              >
                {hud.hp}
              </span>
              <span className="font-mono-tech text-[11px] text-[#788492]">/ {hud.maxHp}</span>
            </div>
            <div className="mt-1 h-[3px] w-full bg-white/12">
              <div
                className={`h-full transition-all duration-100 ${hud.hp <= 35 ? 'bg-[#ef4444]' : 'bg-[#e2e8f0]'}`}
                style={{ width: `${Math.max(0, Math.min(100, hpPct))}%` }}
              />
            </div>
          </div>

          {/* Bottom-Center PC Key Hint (compact, desktop only) */}
          <div className="hidden xl:flex items-center gap-2.5 absolute bottom-3 left-1/2 -translate-x-1/2 rounded-sm border border-white/10 bg-[rgba(7,10,14,0.52)] px-3.5 py-1 text-[10px] text-[#aeb8c2] whitespace-nowrap">
            <span><strong className="text-[#eef2f5] font-medium">WASD</strong> {s.hintMove}</span>
            <span className="text-white/25">·</span>
            <span><strong className="text-[#eef2f5] font-medium">Q/E</strong> {s.hintLean}</span>
            <span className="text-white/25">·</span>
            <span><strong className="text-[#eef2f5] font-medium">B</strong> {s.hintMode}</span>
            <span className="text-white/25">·</span>
            <span><strong className="text-[#eef2f5] font-medium">G/4</strong> {s.hintGrenade}</span>
            <span className="text-white/25">·</span>
            <span><strong className="text-[#eef2f5] font-medium">1-3/Tab</strong> {s.hintWeapon}</span>
            <span className="text-white/25">·</span>
            <span><strong className="text-[#eef2f5] font-medium">F</strong> {s.hintPickup}</span>
            <span className="text-white/25">·</span>
            <span><strong className="text-[#eef2f5] font-medium">R</strong> {s.hintReload}</span>
            {!pointerLocked && (
              <>
                <span className="text-white/25">·</span>
                <button
                  type="button"
                  onClick={onRequestLock}
                  className="pointer-events-auto text-[#f59e0b] hover:underline cursor-pointer"
                >
                  {s.lockMouse}
                </button>
              </>
            )}
          </div>

          {/* Bottom-Right Weapon Slots, Tactical Grenade Badge & Ammo Panel (strictly safe-area bounded!) */}
          <div className="absolute bottom-[max(12px,env(safe-area-inset-bottom))] right-[max(12px,env(safe-area-inset-right))] flex max-w-[calc(100vw-24px)] flex-col items-end gap-1">
            {/* Compact Grenade Counter / Toggle + Fire Mode Switch */}
            <div className="pointer-events-auto flex items-center gap-1">
              <button
                type="button"
                onClick={onSwitchGrenadeKind}
                className="tac-press flex items-center gap-1 rounded-sm border border-white/14 bg-[rgba(7,10,14,0.6)] px-1.5 py-0.5 font-mono-tech text-[9px] text-[#cbd5e1] hover:text-white whitespace-nowrap cursor-pointer"
              >
                <Bomb className="h-3 w-3 text-[#fbbf24]" />
                <span>{hud.grenadeKind === 'frag' ? `${s.frag} ×${hud.fragCount}` : `${s.flash} ×${hud.flashCount}`}</span>
                <span className="text-white/40">4</span>
              </button>
              <button
                type="button"
                onClick={onThrowGrenade}
                className="tac-press rounded-sm border border-[#f59e0b]/45 bg-[rgba(245,158,11,0.18)] px-1.5 py-0.5 font-mono-tech text-[9px] font-semibold text-[#fde68a] hover:bg-[rgba(245,158,11,0.3)] cursor-pointer"
              >
                G
              </button>
            </div>

            {/* Weapon Slot Buttons */}
            <div className="pointer-events-auto flex items-center gap-1">
              {(
                [
                  { slot: 'rifle', key: '1', label: 'M4A1' },
                  { slot: 'pistol', key: '2', label: 'USP-S' },
                  { slot: 'knife', key: '3', label: 'M9' },
                ] as const
              ).map((w) => {
                const active = hud.weaponSlot === w.slot;
                return (
                  <button
                    key={w.slot}
                    type="button"
                    onClick={() => onSwitchWeapon(w.slot)}
                    className={`tac-press flex items-center gap-1 rounded-sm border px-1.5 sm:px-2 py-0.5 font-mono-tech text-[9px] tracking-wider whitespace-nowrap cursor-pointer ${
                      active
                        ? 'border-[#f59e0b] bg-[rgba(245,158,11,0.22)] text-[#fde68a]'
                        : 'border-white/12 bg-[rgba(7,10,14,0.56)] text-[#9aa5b1] hover:text-white'
                    }`}
                  >
                    <span className="text-white/50">{w.key}</span>
                    <span>{w.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="min-w-[146px] sm:min-w-[172px] rounded-sm border border-white/12 bg-[rgba(7,10,14,0.62)] px-2.5 sm:px-3 py-1.5 text-right">
              <div className="flex items-center justify-between gap-2">
                {isKnife ? (
                  <span className="text-[10px] font-mono-tech text-[#f59e0b] whitespace-nowrap">{s.melee}</span>
                ) : (
                  <button
                    type="button"
                    onClick={onToggleFireMode}
                    className="pointer-events-auto tac-press rounded-sm border border-[#f59e0b]/45 bg-[rgba(245,158,11,0.14)] px-1.5 py-0.2 font-mono-tech text-[9px] font-semibold text-[#fbbf24] hover:bg-[rgba(245,158,11,0.28)] whitespace-nowrap cursor-pointer"
                  >
                    {activeFireModeLabel} · B
                  </button>
                )}
                <span className="font-display text-xs font-semibold tracking-wider text-[#d8e0e8] whitespace-nowrap">
                  {hud.weaponName}
                </span>
              </div>
              <div className="mt-0.5 flex items-baseline justify-end gap-1.5">
                {isKnife ? (
                  <span className="font-display text-2xl font-bold leading-none tracking-wider text-[#cbd5e1]">
                    {s.ready}
                  </span>
                ) : (
                  <>
                    <span
                      className={`font-display text-3xl font-bold leading-none tabular-nums ${
                        lowAmmo ? 'text-[#ef4444]' : 'text-white'
                      }`}
                    >
                      {String(hud.ammoInMag).padStart(2, '0')}
                    </span>
                    <span className="font-mono-tech text-xs text-[#8d98a5]">/ {hud.reserveAmmo}</span>
                  </>
                )}
              </div>
              <div className="mt-1 h-[3px] w-full bg-white/12 overflow-hidden">
                <div
                  className={`h-full transition-all duration-75 ${
                    isKnife ? 'bg-[#94a3b8]' : lowAmmo ? 'bg-[#ef4444]' : 'bg-[#f59e0b]'
                  }`}
                  style={{
                    width: `${isKnife ? 100 : hud.reloading ? Math.round(hud.reloadProgress * 100) : ammoPct}%`,
                  }}
                />
              </div>
              <div className="mt-1 flex items-center justify-between gap-2 text-[9px] sm:text-[10px] text-[#9aa5b1] whitespace-nowrap">
                <span>
                  {isKnife
                    ? s.cqcBlade
                    : hud.weaponSlot === 'pistol'
                      ? s.suppressed
                      : `${opticLabel}${hud.suppressor ? ` · ${s.suppressed}` : ''}`}
                </span>
                <span className={hud.reloading || lowAmmo ? 'text-[#f59e0b]' : 'text-[#9aa5b1]'}>
                  {isKnife ? '2.6M' : hud.reloading ? s.reloading : lowAmmo ? s.pressR : hud.caliber}
                </span>
              </div>
            </div>
          </div>
        </>
      )}

      {/* CINEMATIC CoD-STYLE TITLE SCREEN */}
      {hud.phase === 'title' && (
        <div
          className="pointer-events-auto flex h-full w-full flex-col justify-between overflow-y-auto p-5 sm:p-9 md:p-12"
          style={{
            background:
              'linear-gradient(95deg, rgba(5,8,12,0.84) 0%, rgba(5,8,12,0.44) 48%, rgba(5,8,12,0.08) 100%)',
          }}
        >
          {/* Top bar: Task Force + JP/EN toggle + Settings + Mute */}
          <div className="flex items-center justify-between gap-2">
            <div className="font-mono-tech text-xs tracking-[0.2em] text-[#cbd5e1]">{s.taskForce}</div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={toggleLanguage}
                className="tac-press flex h-9 items-center gap-1.5 rounded-sm border border-white/16 bg-[rgba(11,15,20,0.74)] px-2.5 font-mono-tech text-xs font-semibold text-[#eef2f5] hover:bg-[rgba(26,33,42,0.92)] cursor-pointer"
              >
                <Globe className="h-3.5 w-3.5 text-[#f59e0b]" />
                <span>{settings.language === 'ja' ? 'JP' : 'EN'}</span>
              </button>
              <button
                type="button"
                onClick={() => setSettingsOpen(true)}
                aria-label={s.settings}
                className="tac-press flex h-9 w-9 items-center justify-center rounded-sm border border-white/16 bg-[rgba(11,15,20,0.74)] text-[#eef2f5] hover:bg-[rgba(26,33,42,0.92)] cursor-pointer"
              >
                <Settings className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={onToggleMute}
                aria-label={muted ? s.unmute : s.mute}
                className="tac-press flex h-9 w-9 items-center justify-center rounded-sm border border-white/16 bg-[rgba(11,15,20,0.74)] text-[#eef2f5] hover:bg-[rgba(26,33,42,0.92)] cursor-pointer"
              >
                {muted ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Left-anchored title + mode + stage + full 3D loadout customization + DEPLOY */}
          <div className="my-4 max-w-xl">
            <div className="mb-3 h-[2px] w-16 bg-[#f59e0b]" />
            <h1
              className="font-display text-5xl sm:text-7xl font-bold leading-[0.88] tracking-[0.04em] text-white"
              style={{ textShadow: '0 6px 28px rgba(0,0,0,0.65)' }}
            >
              KILN RANGE
            </h1>
            <p className="mt-2.5 max-w-md text-xs sm:text-sm leading-relaxed text-[#cfd7df]">{s.tagline}</p>

            {/* Game Mode Selector */}
            <div className="mt-4">
              <div className="mb-1.5 text-[10px] font-medium tracking-[0.14em] text-[#9aa5b1]">{s.mode}</div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => onSelectMode('squad_assault')}
                  className={`tac-press rounded-sm border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    gameMode === 'squad_assault'
                      ? 'border-white bg-white text-[#0b0e12]'
                      : 'border-white/15 bg-[rgba(7,10,14,0.6)] text-[#d8e0e8] hover:bg-[rgba(22,29,38,0.84)]'
                  }`}
                >
                  {s.modeSquad}
                </button>
                <button
                  type="button"
                  onClick={() => onSelectMode('battle_royale')}
                  className={`tac-press rounded-sm border px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                    gameMode === 'battle_royale'
                      ? 'border-[#34d399] bg-[#34d399] text-[#052e16]'
                      : 'border-white/15 bg-[rgba(7,10,14,0.6)] text-[#d8e0e8] hover:bg-[rgba(22,29,38,0.84)]'
                  }`}
                >
                  {s.modeBr}
                </button>
              </div>
            </div>

            {/* Stage Selector */}
            <div className="mt-3.5">
              <div className="mb-1.5 text-[10px] font-medium tracking-[0.14em] text-[#9aa5b1]">{s.area}</div>
              <div className="flex flex-wrap items-center gap-2">
                {[0, 1, 2].map((idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => onSelectStage(idx)}
                    className={`tac-press rounded-sm border px-3 py-1.5 text-xs font-semibold whitespace-nowrap cursor-pointer ${
                      selectedStage === idx
                        ? idx === 2
                          ? 'border-[#38bdf8] bg-[#38bdf8] text-[#082f49]'
                          : 'border-white bg-white text-[#0b0e12]'
                        : 'border-white/15 bg-[rgba(7,10,14,0.6)] text-[#d8e0e8] hover:bg-[rgba(22,29,38,0.84)]'
                    }`}
                  >
                    {s.stageNames[idx]}
                  </button>
                ))}
              </div>
            </div>

            {/* Expanded 3D Loadout Selector (Optic / Fire Mode / Suppressor / Armor) */}
            <div className="mt-4 grid max-w-lg grid-cols-1 gap-3 border-y border-white/12 py-3 sm:grid-cols-2">
              <div>
                <div className="mb-1 text-[10px] tracking-[0.14em] text-[#9aa5b1]">{s.optic}</div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['red_dot', s.redDot],
                      ['holo', s.holo],
                      ['scope_2x', s.scope2x],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setOptic(val)}
                      className={`tac-press rounded-sm border px-2.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                        loadout.optic === val
                          ? 'border-[#f59e0b] bg-[#f59e0b]/22 text-[#fbbf24]'
                          : 'border-white/12 bg-[rgba(7,10,14,0.56)] text-[#b9c3ce] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1 text-[10px] tracking-[0.14em] text-[#9aa5b1]">{s.fireMode}</div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['AUTO', s.auto],
                      ['BURST', s.burst],
                      ['SEMI', s.semi],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setFireMode(val)}
                      className={`tac-press rounded-sm border px-2.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                        loadout.fireMode === val
                          ? 'border-[#f59e0b] bg-[#f59e0b]/22 text-[#fbbf24]'
                          : 'border-white/12 bg-[rgba(7,10,14,0.56)] text-[#b9c3ce] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1 text-[10px] tracking-[0.14em] text-[#9aa5b1]">{s.suppressor}</div>
                <div className="flex items-center gap-1.5">
                  {[true, false].map((flag) => (
                    <button
                      key={String(flag)}
                      type="button"
                      onClick={() => setSuppressor(flag)}
                      className={`tac-press rounded-sm border px-3 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                        loadout.suppressor === flag
                          ? 'border-[#f59e0b] bg-[#f59e0b]/22 text-[#fbbf24]'
                          : 'border-white/12 bg-[rgba(7,10,14,0.56)] text-[#b9c3ce] hover:text-white'
                      }`}
                    >
                      {flag ? s.on : s.off}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="mb-1 text-[10px] tracking-[0.14em] text-[#9aa5b1]">{s.armor}</div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      ['light', s.armorLight],
                      ['tactical', s.armorTactical],
                      ['heavy', s.armorHeavy],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => setArmorTier(val)}
                      className={`tac-press rounded-sm border px-2.5 py-1 text-xs font-medium whitespace-nowrap cursor-pointer ${
                        loadout.armorTier === val
                          ? 'border-[#38bdf8] bg-[#38bdf8]/22 text-[#7dd3fc]'
                          : 'border-white/12 bg-[rgba(7,10,14,0.56)] text-[#b9c3ce] hover:text-white'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Glossy Metallic DEPLOY Button */}
            <div className="mt-5">
              <button
                type="button"
                onClick={onStart}
                className="tac-press group relative inline-flex items-center gap-3 overflow-hidden rounded-sm border border-[#fde68a]/80 px-10 py-3.5 font-display text-2xl font-bold tracking-[0.16em] text-[#0b0e12] shadow-[0_10px_32px_rgba(245,158,11,0.34)] hover:scale-[1.02] hover:shadow-[0_12px_40px_rgba(245,158,11,0.48)] active:scale-[0.96] cursor-pointer"
                style={{
                  background: 'linear-gradient(180deg, #fbbf24 0%, #f59e0b 52%, #d97706 100%)',
                }}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-0 h-1/2 bg-gradient-to-b from-white/45 to-transparent"
                />
                <Play className="relative h-5 w-5 fill-current" />
                <span className="relative">{s.deploy}</span>
              </button>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[#c2ccd6]">
            <span>M4A1 MOD-K · 5.56 NATO</span>
            <span className="text-white/30">·</span>
            <span>{s.footerHint}</span>
          </div>
        </div>
      )}

      {/* PAUSE OVERLAY */}
      {hud.phase === 'paused' && (
        <div className="pointer-events-auto flex h-full w-full items-center justify-center bg-[rgba(8,11,16,0.78)] p-6">
          <div className="w-full max-w-sm rounded-sm border border-white/15 bg-[rgba(14,19,26,0.96)] p-6">
            <div className="flex items-start justify-between">
              <div>
                <h2 className="font-display text-4xl font-bold text-white">{s.paused}</h2>
                <p className="mt-1 text-xs text-[#9aa5b1]">
                  {localizedStageName} · {s.hostilesRemaining}: {hud.enemiesRemaining}
                </p>
              </div>
              <button
                type="button"
                onClick={toggleLanguage}
                className="tac-press flex h-8 items-center gap-1 rounded-sm border border-white/15 bg-[rgba(255,255,255,0.05)] px-2 font-mono-tech text-xs font-semibold text-white cursor-pointer"
              >
                <Globe className="h-3.5 w-3.5 text-[#f59e0b]" />
                {settings.language === 'ja' ? 'JP' : 'EN'}
              </button>
            </div>

            <div className="mt-5 border-y border-white/12 py-4">{renderSettingsBody()}</div>

            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={onResume}
                className="flex w-full items-center justify-center gap-2 rounded-sm bg-[#f59e0b] px-5 py-2.5 text-sm font-semibold text-[#0b0e12] hover:bg-[#fbbf24] transition-colors cursor-pointer"
              >
                <Play className="h-4 w-4 fill-current" />
                {s.resume}
              </button>
              <button
                type="button"
                onClick={onRestart}
                className="flex w-full items-center justify-center gap-2 rounded-sm border border-white/15 bg-[rgba(255,255,255,0.04)] px-5 py-2.5 text-sm font-medium text-white hover:bg-[rgba(255,255,255,0.1)] transition-colors cursor-pointer"
              >
                <RotateCcw className="h-4 w-4" />
                {s.restart}
              </button>
              <button
                type="button"
                onClick={onReturnToTitle}
                className="flex w-full items-center justify-center gap-2 rounded-sm border border-white/12 px-5 py-2 text-xs font-medium text-[#b9c3ce] hover:bg-[rgba(255,255,255,0.06)] hover:text-white transition-colors cursor-pointer"
              >
                {s.returnTitle}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SETTINGS MODAL (from Title Screen) */}
      {settingsOpen && hud.phase === 'title' && (
        <div className="pointer-events-auto fixed inset-0 z-30 flex items-center justify-center bg-[rgba(5,8,12,0.78)] p-6">
          <div className="w-full max-w-sm rounded-sm border border-white/18 bg-[rgba(14,19,26,0.97)] p-6">
            <div className="mb-4 flex items-center justify-between">
              <h2 className="font-display text-2xl font-bold tracking-wider text-white">{s.settings}</h2>
              <button
                type="button"
                onClick={() => setSettingsOpen(false)}
                aria-label={s.close}
                className="flex h-8 w-8 items-center justify-center rounded-sm border border-white/14 text-[#cbd5e1] hover:text-white cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            {renderSettingsBody()}
            <button
              type="button"
              onClick={() => setSettingsOpen(false)}
              className="mt-6 w-full rounded-sm bg-[#f59e0b] py-2.5 text-sm font-semibold text-[#0b0e12] hover:bg-[#fbbf24] cursor-pointer"
            >
              {s.close}
            </button>
          </div>
        </div>
      )}

      {/* STAGE CLEAR / GAME OVER OVERLAY WITH RANK (S / A / B / C) */}
      {(hud.phase === 'stage_clear' || hud.phase === 'game_over') && (
        <div className="pointer-events-auto flex h-full w-full items-center justify-center bg-[rgba(8,11,16,0.78)] p-6">
          <div className="w-full max-w-md rounded-sm border border-white/15 bg-[rgba(14,19,26,0.96)] p-7">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="text-xs font-medium tracking-wider text-[#f59e0b]">
                  {localizedStageName}
                  {hud.mode === 'battle_royale' ? ` · #${hud.placement} / ${hud.totalCombatants}` : ''}
                </div>
                <h2 className="mt-1 font-display text-4xl sm:text-5xl font-bold leading-none text-white">
                  {hud.mode === 'battle_royale'
                    ? hud.phase === 'stage_clear'
                      ? s.victoryRoyale
                      : s.eliminated
                    : hud.phase === 'stage_clear'
                      ? s.sectorSecured
                      : s.downInAction}
                </h2>
              </div>

              <div className={`flex h-16 w-16 shrink-0 flex-col items-center justify-center rounded-sm border-2 bg-[rgba(7,10,14,0.72)] ${rankColor}`}>
                <span className="text-[8px] font-mono-tech tracking-widest opacity-80">{s.rank}</span>
                <span className="font-display text-4xl font-bold leading-none">{rank}</span>
              </div>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-4 border-y border-white/12 py-5">
              <div>
                <div className="text-xs text-[#9aa5b1]">{hud.mode === 'battle_royale' ? s.placement : s.score}</div>
                <div className="font-display text-3xl font-bold text-white tabular-nums">
                  {hud.mode === 'battle_royale' ? `#${hud.placement}` : hud.score.toLocaleString()}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#9aa5b1]">{s.kills} / {s.time}</div>
                <div className="font-mono-tech text-xl font-semibold text-white tabular-nums">
                  {hud.kills} · {formatTime(hud.elapsedSec)}
                </div>
              </div>
              <div>
                <div className="text-xs text-[#9aa5b1]">{s.accuracy}</div>
                <div className="font-display text-3xl font-bold text-white tabular-nums">{accuracy}%</div>
              </div>
              <div>
                <div className="text-xs text-[#9aa5b1]">{s.headshots}</div>
                <div className="font-display text-3xl font-bold text-[#f59e0b] tabular-nums">{hud.headshots}</div>
              </div>
            </div>

            <div className="mt-6 flex items-center gap-3">
              {hud.phase === 'stage_clear' && hud.stageIndex + 1 < hud.totalStages && (
                <button
                  type="button"
                  onClick={onNextStage}
                  className="flex flex-1 items-center justify-center gap-2 rounded-sm bg-[#f59e0b] px-5 py-3 text-sm font-semibold text-[#0b0e12] hover:bg-[#fbbf24] transition-colors cursor-pointer"
                >
                  {s.nextStage}
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
              <button
                type="button"
                onClick={onRestart}
                className={`flex flex-1 items-center justify-center gap-2 rounded-sm px-5 py-3 text-sm font-semibold transition-colors cursor-pointer ${
                  hud.phase === 'stage_clear' && hud.stageIndex + 1 < hud.totalStages
                    ? 'border border-white/15 bg-[rgba(255,255,255,0.06)] text-white hover:bg-[rgba(255,255,255,0.12)]'
                    : 'bg-[#f59e0b] text-[#0b0e12] hover:bg-[#fbbf24]'
                }`}
              >
                <RotateCcw className="h-4 w-4" />
                {s.retry}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
