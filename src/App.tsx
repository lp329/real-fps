import { useCallback, useEffect, useRef, useState } from 'react';
import { TacticalHud } from './components/TacticalHud';
import { TouchControls } from './components/TouchControls';
import { FpsSceneController } from './engine/FpsScene';
import {
  createInitialState,
  getHudSnapshot,
  getStrings,
  type GameMode,
  type GameSettings,
  type HudSnapshot,
  type LoadoutConfig,
  type WeaponSlot,
} from './game';

const DEFAULT_SETTINGS: GameSettings = {
  language: 'ja',
  sensitivity: 1.0,
  volume: 0.72,
  quality: 'high',
  showFps: false,
};

function loadSettings(): GameSettings {
  try {
    const raw = window.localStorage.getItem('kiln_settings');
    if (!raw) return DEFAULT_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<GameSettings>;
    return {
      language: parsed.language === 'en' ? 'en' : 'ja',
      sensitivity: typeof parsed.sensitivity === 'number' ? Math.max(0.4, Math.min(2.2, parsed.sensitivity)) : 1.0,
      volume: typeof parsed.volume === 'number' ? Math.max(0, Math.min(1, parsed.volume)) : 0.72,
      quality: parsed.quality === 'low' || parsed.quality === 'medium' || parsed.quality === 'high' ? parsed.quality : 'high',
      showFps: Boolean(parsed.showFps),
    };
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const controllerRef = useRef<FpsSceneController | null>(null);
  const feedTimeoutRef = useRef<number | null>(null);

  const [settings, setSettings] = useState<GameSettings>(() => loadSettings());
  const [hud, setHud] = useState<HudSnapshot>(() => getHudSnapshot(createInitialState(2, 0)));
  const [muted, setMuted] = useState(false);
  const [fps, setFps] = useState(60);
  const [pointerLocked, setPointerLocked] = useState(false);
  const [showTouchControls, setShowTouchControls] = useState(true);
  const [selectedStage, setSelectedStage] = useState(2);
  const [gameMode, setGameMode] = useState<GameMode>('squad_assault');
  const [loadout, setLoadout] = useState<LoadoutConfig>({
    optic: 'red_dot',
    fireMode: 'AUTO',
    suppressor: false,
    armorTier: 'tactical',
  });
  const [adsActive, setAdsActive] = useState(false);
  const [killFeed, setKillFeed] = useState<{ text: string; isHeadshot: boolean; id: number } | null>(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const controller = new FpsSceneController(container, {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
        setAdsActive(snapshot.adsProgress > 0.35);
      },
      onPointerLockChange: (locked) => setPointerLocked(locked),
      onFpsUpdate: (nextFps) => setFps(nextFps),
      onEventFeed: (label, isHeadshot) => {
        setKillFeed({ text: label, isHeadshot, id: Date.now() });
        if (feedTimeoutRef.current) window.clearTimeout(feedTimeoutRef.current);
        feedTimeoutRef.current = window.setTimeout(() => setKillFeed(null), 950);
      },
    });
    controller.setSettings(settings);
    controllerRef.current = controller;

    return () => {
      if (feedTimeoutRef.current) window.clearTimeout(feedTimeoutRef.current);
      controller.dispose();
      controllerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleChangeSettings = useCallback((next: GameSettings) => {
    setSettings(next);
    controllerRef.current?.setSettings(next);
    try {
      window.localStorage.setItem('kiln_settings', JSON.stringify(next));
    } catch {
      // Ignore storage quota issues
    }
  }, []);

  const handleToggleMute = useCallback(() => {
    setMuted((prev) => {
      const next = !prev;
      controllerRef.current?.setMuted(next);
      return next;
    });
  }, []);

  const handleSelectStage = useCallback((idx: number) => {
    setSelectedStage(idx);
    controllerRef.current?.previewStage(idx);
  }, []);

  const handleSelectMode = useCallback((mode: GameMode) => {
    setGameMode(mode);
    controllerRef.current?.setMode(mode);
  }, []);

  const handleChangeLoadout = useCallback((next: LoadoutConfig) => {
    setLoadout(next);
    controllerRef.current?.setLoadout(next);
  }, []);

  const handleStart = useCallback(() => {
    controllerRef.current?.startGame(selectedStage);
  }, [selectedStage]);

  const handleResume = useCallback(() => {
    controllerRef.current?.resumeGame();
  }, []);

  const handlePause = useCallback(() => {
    controllerRef.current?.pauseGame();
  }, []);

  const handleRestart = useCallback(() => {
    controllerRef.current?.restartStage();
  }, []);

  const handleNextStage = useCallback(() => {
    controllerRef.current?.nextStage();
  }, []);

  const handleReturnToTitle = useCallback(() => {
    controllerRef.current?.returnToTitle();
  }, []);

  const handleRequestLock = useCallback(() => {
    controllerRef.current?.requestLock();
  }, []);

  const handleStickMove = useCallback((x: number, y: number) => {
    controllerRef.current?.setVirtualStick(x, y);
  }, []);

  const handleSwitchWeapon = useCallback((slot: WeaponSlot) => {
    controllerRef.current?.selectWeapon(slot);
  }, []);

  const handleCycleWeapon = useCallback(() => {
    controllerRef.current?.cycleActiveWeapon(1);
  }, []);

  const handleToggleFireMode = useCallback(() => {
    controllerRef.current?.toggleFireMode();
  }, []);

  const handleThrowGrenade = useCallback(() => {
    controllerRef.current?.throwActiveGrenade();
  }, []);

  const handleSwitchGrenadeKind = useCallback(() => {
    controllerRef.current?.switchGrenadeKind();
  }, []);

  const handleLean = useCallback((dir: -1 | 0 | 1) => {
    controllerRef.current?.setLean(dir);
  }, []);

  const handleTouchAction = useCallback(
    (action: 'sprint' | 'crouch' | 'jump' | 'fire' | 'ads' | 'reload' | 'interact', active: boolean) => {
      controllerRef.current?.setTouchInput(action, active);
    },
    []
  );

  const strings = getStrings(settings.language);
  const activeGrenadeCount = hud.grenadeKind === 'frag' ? hud.fragCount : hud.flashCount;

  return (
    <main className="fixed inset-0 h-full w-full overflow-hidden bg-[#0b0e12]">
      {/* Isolated fullscreen WebGL canvas container */}
      <div ref={mountRef} className="fixed inset-0 z-0 h-full w-full cursor-crosshair" />

      {/* Mobile / Touch Virtual Joystick & Action Buttons */}
      <TouchControls
        visible={hud.phase === 'playing' && showTouchControls}
        strings={strings}
        sprinting={hud.sprinting}
        crouching={hud.crouching}
        sliding={hud.sliding}
        adsActive={adsActive}
        leanAmount={hud.leanAmount}
        grenadeKind={hud.grenadeKind}
        grenadeCount={activeGrenadeCount}
        nearbyLootLabel={hud.nearbyLoot?.label ?? null}
        onStickMove={handleStickMove}
        onCycleWeapon={handleCycleWeapon}
        onLean={handleLean}
        onThrowGrenade={handleThrowGrenade}
        onAction={handleTouchAction}
      />

      {/* Tactical HUD & Cinematic Title / Deploy / Pause / Results Overlay */}
      <TacticalHud
        hud={hud}
        muted={muted}
        pointerLocked={pointerLocked}
        showTouchControls={showTouchControls}
        selectedStage={selectedStage}
        gameMode={gameMode}
        loadout={loadout}
        settings={settings}
        fps={fps}
        killFeed={killFeed}
        onSelectStage={handleSelectStage}
        onSelectMode={handleSelectMode}
        onChangeLoadout={handleChangeLoadout}
        onChangeSettings={handleChangeSettings}
        onSwitchWeapon={handleSwitchWeapon}
        onToggleFireMode={handleToggleFireMode}
        onThrowGrenade={handleThrowGrenade}
        onSwitchGrenadeKind={handleSwitchGrenadeKind}
        onStart={handleStart}
        onResume={handleResume}
        onPause={handlePause}
        onRestart={handleRestart}
        onNextStage={handleNextStage}
        onReturnToTitle={handleReturnToTitle}
        onToggleMute={handleToggleMute}
        onToggleTouchControls={() => setShowTouchControls((prev) => !prev)}
        onRequestLock={handleRequestLock}
      />
    </main>
  );
}
