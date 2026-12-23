import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  Blocks,
  Camera,
  Crosshair,
  Flag,
  Keyboard,
  Layers,
  Maximize2,
  Minimize2,
  Play,
  RotateCcw,
  Settings,
  Shield,
  Swords,
  Trash2,
  Volume2,
  VolumeX,
} from 'lucide-react';
import {
  CATEGORY_LABELS,
  PRESET_SCENARIOS,
  flattenPlaylistQueue,
  getAllScenarios,
  resolveScenario,
} from './data/presets';
import {
  DUEL_MAPS,
  DUEL_WEAPONS,
  PRIMARY_DUEL_WEAPON_IDS,
  SECONDARY_DUEL_WEAPON_IDS,
  getDuelMap,
} from './data/duelArena';
import { loadAllCustomAssets, saveCustomAsset } from './data/storage';
import {
  ARMOR_TIER_COLORS,
  ARMOR_TIER_LABELS,
  DUEL_DIFFICULTY_DESC,
  DUEL_DIFFICULTY_LABELS,
  DUEL_FORMAT_LABELS,
  DUEL_MAP_IDS,
  DUEL_SCOPE_CHOICES,
  loadDuelConfig,
  saveDuelConfig,
  type AppPlayMode,
  type ArmorTier,
  type DuelConfig,
  type DuelDifficulty,
  type DuelMatchFormat,
  type DuelMatchSummary,
  type DuelWeaponId,
} from './types/duel';
import {
  loadCustomProfileStore,
  saveCustomProfileStore,
  type BallisticsOverride,
  type CustomProfileStore,
  type PlaylistProfile,
  type ToggleOverride,
} from './types/profiles';
import {
  LAST_SCENARIO_STORAGE_KEY,
  TRAINER_DISTANCE_PRESETS,
  loadSettings,
  saveSettings,
  type ActiveInputDevice,
  type AppSettings,
  type ScopeId,
  type TrainerDistancePreset,
} from './types/settings';
import type { GameStateMode, SessionResult } from './types/scenario';
import type { CustomAssetsBundle, StoredAssetItem } from './types/telemetry';
import {
  BUILD_SUBMODE_LABELS,
  formatKeyCodeLabel,
  loadBuildConfig,
  saveBuildConfig,
  type BuildCameraView,
  type BuildConfig,
  type BuildKeybinds,
  type BuildMatchSummary,
  type BuildSubMode,
} from './types/build';
import { GameEngine, type HudRefs } from './engine/GameEngine';
import type { CustomSoundKind } from './engine/AudioEngine';
import { computeCmPer360, computeEdpi } from './math/apexSens';
import { SCOPE_MAP, computeHipFov, resolveClFovScale } from './math/apexFov';
import { ALC_PRESETS } from './math/alcController';
import { HudOverlay } from './ui/HudOverlay';
import { SettingsModal } from './ui/SettingsModal';
import { ResultsDashboard } from './ui/ResultsDashboard';
import { PlaylistPanel } from './ui/PlaylistPanel';
import { DuelSummaryModal } from './ui/DuelSummaryModal';
import { BuildSummaryModal } from './ui/BuildSummaryModal';
import { BuildKeybindPanel } from './ui/BuildKeybindPanel';

interface PlaylistSummaryItem {
  scenarioName: string;
  score: number;
  accuracyPct: number;
  kills: number;
}

interface ActivePlaylistRun {
  playlist: PlaylistProfile;
  queue: string[];
  index: number;
  completedItems: PlaylistSummaryItem[];
}

const DUEL_DIFFICULTIES: DuelDifficulty[] = ['beginner', 'intermediate', 'master'];
const DUEL_ARMOR_TIERS: ArmorTier[] = ['blue', 'purple', 'red'];
const DUEL_FORMATS: DuelMatchFormat[] = ['bo5', 'bo9', 'endless'];
const TRAINER_SCOPE_CHOICES: readonly ScopeId[] = ['ar_iron', '1x', '2x', '3x', '4x', '6x'];
const SCOPE_SHORT_LABEL: Record<ScopeId, string> = {
  ar_iron: 'AR',
  '1x': '1x',
  '2x': '2x',
  '3x': '3x',
  '4x': '4x',
  '6x': '6x',
  '8x': '8x',
  '10x': '10x',
};
const LAST_PLAY_MODE_STORAGE_KEY = 'apex_aim_lab_play_mode_v1';

function loadInitialScenarioId(store: CustomProfileStore): string {
  try {
    const saved = localStorage.getItem(LAST_SCENARIO_STORAGE_KEY);
    return resolveScenario(saved, store).scenario.id;
  } catch {
    return PRESET_SCENARIOS[0].id;
  }
}

function resolveInitialPlayMode(): AppPlayMode {
  try {
    const params = new URLSearchParams(window.location.search);
    const paramMode = params.get('mode');
    if (paramMode === 'duel' || paramMode === 'trainer' || paramMode === 'build') {
      return paramMode;
    }
  } catch {
    // Ignore URL errors
  }
  try {
    const saved = localStorage.getItem(LAST_PLAY_MODE_STORAGE_KEY);
    if (saved === 'duel' || saved === 'trainer' || saved === 'build') return saved;
  } catch {
    // Ignore storage errors
  }
  return 'trainer';
}

function persistPlayMode(next: AppPlayMode): void {
  try {
    localStorage.setItem(LAST_PLAY_MODE_STORAGE_KEY, next);
  } catch {
    // Ignore storage errors
  }
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const hudRefsRef = useRef<HudRefs | null>(null);

  const [playMode, setPlayMode] = useState<AppPlayMode>(() => resolveInitialPlayMode());
  const [duelConfig, setDuelConfig] = useState<DuelConfig>(() => loadDuelConfig());
  const [duelSummary, setDuelSummary] = useState<DuelMatchSummary | null>(null);
  const [buildConfig, setBuildConfig] = useState<BuildConfig>(() => loadBuildConfig());
  const [buildSummary, setBuildSummary] = useState<BuildMatchSummary | null>(null);

  const [customStore, setCustomStore] = useState<CustomProfileStore>(() =>
    loadCustomProfileStore(),
  );
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [scenarioId, setScenarioId] = useState<string>(() =>
    loadInitialScenarioId(loadCustomProfileStore()),
  );
  const [mode, setMode] = useState<GameStateMode>('title');
  const [activeDevice, setActiveDevice] = useState<ActiveInputDevice>(() =>
    loadSettings().pad.inputDeviceMode === 'pad' ? 'pad' : 'mouse',
  );
  const [padConnected, setPadConnected] = useState(false);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isPlaylistOpen, setIsPlaylistOpen] = useState(false);
  const [isHistoryOpen, setIsHistoryOpen] = useState(false);
  const [isKeybindModalOpen, setIsKeybindModalOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [result, setResult] = useState<SessionResult | null>(null);
  const [activePlaylistRun, setActivePlaylistRun] = useState<ActivePlaylistRun | null>(null);
  const [playlistSummary, setPlaylistSummary] = useState<{
    playlistName: string;
    items: PlaylistSummaryItem[];
  } | null>(null);
  const [customAssets, setCustomAssets] = useState<CustomAssetsBundle>({
    crosshairImage: null,
    hitSound: null,
    headshotSound: null,
  });

  const modeRef = useRef<GameStateMode>('title');
  const playModeRef = useRef<AppPlayMode>(playMode);
  const duelConfigRef = useRef<DuelConfig>(duelConfig);
  const buildConfigRef = useRef<BuildConfig>(buildConfig);
  const modalOpenRef = useRef(false);
  const customStoreRef = useRef<CustomProfileStore>(customStore);
  const settingsRef = useRef<AppSettings>(settings);
  const playlistRunRef = useRef<ActivePlaylistRun | null>(null);
  const lastNonZeroVolumeRef = useRef<number>(
    settings.audio.masterVolume > 0.01 ? settings.audio.masterVolume : 0.65,
  );

  modeRef.current = mode;
  playModeRef.current = playMode;
  duelConfigRef.current = duelConfig;
  buildConfigRef.current = buildConfig;
  modalOpenRef.current =
    isSettingsOpen || isPlaylistOpen || isHistoryOpen || isKeybindModalOpen;
  customStoreRef.current = customStore;
  settingsRef.current = settings;
  playlistRunRef.current = activePlaylistRun;
  if (settings.audio.masterVolume > 0.01) {
    lastNonZeroVolumeRef.current = settings.audio.masterVolume;
  }

  useEffect(() => {
    engineRef.current?.setModalOpen(
      isSettingsOpen || isPlaylistOpen || isHistoryOpen || isKeybindModalOpen,
    );
  }, [isSettingsOpen, isPlaylistOpen, isHistoryOpen, isKeybindModalOpen]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const allScenarios = useMemo(() => getAllScenarios(customStore), [customStore]);
  const activeResolved = useMemo(
    () => resolveScenario(scenarioId, customStore),
    [scenarioId, customStore],
  );

  const advancePlaylistIfPossible = useCallback((requestLock: boolean): boolean => {
    const run = playlistRunRef.current;
    const engine = engineRef.current;
    if (!run || !engine) return false;

    const nextIdx = run.index + 1;
    if (nextIdx >= run.queue.length) {
      setActivePlaylistRun(null);
      playlistRunRef.current = null;
      engine.setPlaylistProgress(null);
      return false;
    }

    const nextId = run.queue[nextIdx];
    const nextRun: ActivePlaylistRun = { ...run, index: nextIdx };
    playlistRunRef.current = nextRun;
    setActivePlaylistRun(nextRun);
    setPlaylistSummary(null);
    setScenarioId(nextId);

    const resolved = resolveScenario(nextId, customStoreRef.current);
    engine.loadAndStartScenario(
      resolved,
      {
        playlistId: run.playlist.id,
        playlistName: run.playlist.name,
        currentIndex: nextIdx,
        totalCount: run.queue.length,
      },
      requestLock,
    );
    return true;
  }, []);

  // Initialize Three.js WebGL GameEngine once and load persisted custom assets
  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const initialStore = loadCustomProfileStore();
    const initialSettings = loadSettings();
    const initialResolved = resolveScenario(loadInitialScenarioId(initialStore), initialStore);
    const initialPlayMode = resolveInitialPlayMode();
    const initialDuelCfg = loadDuelConfig();
    const initialBuildCfg = loadBuildConfig();

    const engine = new GameEngine(container, initialSettings, initialResolved, {
      onStateChange: (nextMode) => {
        setMode(nextMode);
      },
      onResult: (res) => {
        const run = playlistRunRef.current;
        if (run) {
          const updatedCompleted: PlaylistSummaryItem[] = [
            ...run.completedItems,
            {
              scenarioName: res.scenarioName,
              score: res.score,
              accuracyPct: res.accuracyPct,
              kills: res.kills,
            },
          ];
          const isLastItem = run.index + 1 >= run.queue.length;
          if (isLastItem) {
            setPlaylistSummary({
              playlistName: run.playlist.name,
              items: updatedCompleted,
            });
            setActivePlaylistRun(null);
            playlistRunRef.current = null;
            engine.setPlaylistProgress(null);
            setResult(res);
            return;
          }

          const updatedRun: ActivePlaylistRun = { ...run, completedItems: updatedCompleted };
          playlistRunRef.current = updatedRun;
          setActivePlaylistRun(updatedRun);

          if (settingsRef.current.playlistAutoAdvance) {
            setResult(res);
            window.setTimeout(() => {
              advancePlaylistIfPossible(engine.getActiveDevice() === 'mouse');
            }, 0);
            return;
          }
        } else {
          setPlaylistSummary(null);
        }
        setResult(res);
      },
      onDuelResult: (summary) => {
        setDuelSummary(summary);
      },
      onBuildResult: (summary) => {
        setBuildSummary(summary);
      },
      onBuildCameraViewChange: (view) => {
        setBuildConfig((prev) => {
          if (prev.cameraView === view) return prev;
          const next: BuildConfig = { ...prev, cameraView: view };
          saveBuildConfig(next);
          buildConfigRef.current = next;
          return next;
        });
      },
      onPointerLockChange: () => {
        // Mode transitions handled inside engine
      },
      onActiveDeviceChange: (device) => {
        setActiveDevice(device);
      },
      onPadConnectionChange: (connected) => {
        setPadConnected(connected);
      },
      onPadConfirm: () => {
        if (modalOpenRef.current) return;
        const m = modeRef.current;
        if (m === 'title') {
          engine.startOrRetry(false);
        } else if (m === 'result') {
          if (playModeRef.current === 'duel' || playModeRef.current === 'build') {
            engine.startOrRetry(false);
          } else if (!advancePlaylistIfPossible(false)) {
            engine.startOrRetry(false);
          }
        } else if (m === 'paused') {
          engine.resume();
        }
      },
    });

    engineRef.current = engine;
    if (initialPlayMode === 'duel') {
      engine.setPlayMode('duel', initialDuelCfg);
    } else if (initialPlayMode === 'build') {
      engine.setPlayMode('build', initialDuelCfg, initialBuildCfg);
    }
    if (hudRefsRef.current) {
      engine.setHudRefs(hudRefsRef.current);
    }

    // Load persisted custom crosshair image & hit sounds from IndexedDB
    let cancelled = false;
    void loadAllCustomAssets().then(async (bundle) => {
      if (cancelled) return;
      setCustomAssets(bundle);
      if (bundle.hitSound) {
        await engine.loadCustomSound('hit', bundle.hitSound.dataUrl);
      }
      if (bundle.headshotSound) {
        await engine.loadCustomSound('headshot', bundle.headshotSound.dataUrl);
      }
    });

    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      engine.startOrRetry(false);
    }

    return () => {
      cancelled = true;
      engine.dispose();
      engineRef.current = null;
    };
  }, [advancePlaylistIfPossible]);

  const handleBindHudRefs = useCallback((refs: HudRefs | null) => {
    hudRefsRef.current = refs;
    engineRef.current?.setHudRefs(refs);
  }, []);

  const handleSwitchPlayMode = useCallback((nextMode: AppPlayMode) => {
    setPlayMode(nextMode);
    playModeRef.current = nextMode;
    persistPlayMode(nextMode);
    setDuelSummary(null);
    setBuildSummary(null);
    setActivePlaylistRun(null);
    playlistRunRef.current = null;
    setPlaylistSummary(null);
    engineRef.current?.setPlaylistProgress(null);
    engineRef.current?.setPlayMode(nextMode, duelConfigRef.current, buildConfigRef.current);
  }, []);

  const handleUpdateBuildConfig = useCallback((patch: Partial<BuildConfig>) => {
    setBuildConfig((prev) => {
      const next: BuildConfig = {
        ...prev,
        ...patch,
        keybinds: patch.keybinds
          ? { ...prev.keybinds, ...patch.keybinds }
          : { ...prev.keybinds },
      };
      saveBuildConfig(next);
      buildConfigRef.current = next;
      engineRef.current?.updateBuildConfig(next);
      return next;
    });
  }, []);

  const handleUpdateBuildKeybinds = useCallback((nextKeybinds: BuildKeybinds) => {
    handleUpdateBuildConfig({ keybinds: nextKeybinds });
  }, [handleUpdateBuildConfig]);

  const handleToggleBuildCamera = useCallback(() => {
    engineRef.current?.toggleBuildCameraView();
  }, []);

  const handleClearFreebuild = useCallback(() => {
    engineRef.current?.clearFreebuildArena();
  }, []);

  const handleUpdateDuelConfig = useCallback((patch: Partial<DuelConfig>) => {
    setDuelConfig((prev) => {
      const next: DuelConfig = {
        ...prev,
        ...patch,
        weaponScopes: patch.weaponScopes
          ? { ...prev.weaponScopes, ...patch.weaponScopes }
          : { ...prev.weaponScopes },
      };
      saveDuelConfig(next);
      duelConfigRef.current = next;
      engineRef.current?.updateDuelConfig(next);
      return next;
    });
  }, []);

  const handleUpdateDuelWeaponScope = useCallback((weaponId: DuelWeaponId, scope: ScopeId) => {
    setDuelConfig((prev) => {
      const next: DuelConfig = {
        ...prev,
        weaponScopes: {
          ...prev.weaponScopes,
          [weaponId]: scope,
        },
      };
      saveDuelConfig(next);
      duelConfigRef.current = next;
      engineRef.current?.updateDuelConfig(next);
      return next;
    });
  }, []);

  const handleSettingsChange = useCallback((next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.applySettings(next);
  }, []);

  const handleUpdateTrainerWeaponScope = useCallback(
    (weaponId: string, scope: ScopeId) => {
      const cur = settingsRef.current;
      handleSettingsChange({
        ...cur,
        activeScope: scope,
        weaponScopes: {
          ...cur.weaponScopes,
          [weaponId]: scope,
        },
      });
    },
    [handleSettingsChange],
  );

  const handleUpdateTrainerDistance = useCallback(
    (preset: TrainerDistancePreset) => {
      const cur = settingsRef.current;
      handleSettingsChange({
        ...cur,
        trainerDistancePreset: preset,
      });
    },
    [handleSettingsChange],
  );

  const handleToggleAudioMute = useCallback(() => {
    const cur = settingsRef.current;
    const isMuted = cur.audio.masterVolume <= 0.005;
    const nextVolume = isMuted ? Math.max(0.2, lastNonZeroVolumeRef.current || 0.65) : 0;
    const nextSettings: AppSettings = {
      ...cur,
      audio: {
        ...cur.audio,
        masterVolume: nextVolume,
      },
    };
    handleSettingsChange(nextSettings);
    if (isMuted) {
      engineRef.current?.playTestBeep();
    }
  }, [handleSettingsChange]);

  const handleTestBeep = useCallback(() => {
    engineRef.current?.playTestBeep();
  }, []);

  const handleUpdateCustomStore = useCallback((next: CustomProfileStore) => {
    setCustomStore(next);
    saveCustomProfileStore(next);
  }, []);

  const handleSaveCrosshairImage = useCallback(async (item: StoredAssetItem | null) => {
    const ok = await saveCustomAsset('crosshairImage', item);
    if (ok) {
      setCustomAssets((prev) => ({ ...prev, crosshairImage: item }));
    }
    return ok;
  }, []);

  const handleSaveCustomSound = useCallback(
    async (kind: CustomSoundKind, item: StoredAssetItem | null) => {
      const engine = engineRef.current;
      if (!item) {
        engine?.clearCustomSound(kind);
        await saveCustomAsset(kind === 'hit' ? 'hitSound' : 'headshotSound', null);
        setCustomAssets((prev) => ({
          ...prev,
          [kind === 'hit' ? 'hitSound' : 'headshotSound']: null,
        }));
        return { ok: true };
      }

      if (engine) {
        const res = await engine.loadCustomSound(kind, item.dataUrl);
        if (!res.ok) return res;
        const ok = await saveCustomAsset(kind === 'hit' ? 'hitSound' : 'headshotSound', item);
        if (!ok) {
          return { ok: false, error: '保存容量を超えました。より短い音源ファイルを使用してください。' };
        }
        setCustomAssets((prev) => ({
          ...prev,
          [kind === 'hit' ? 'hitSound' : 'headshotSound']: item,
        }));
        return res;
      }
      return { ok: false, error: 'AudioEngine 未初期化' };
    },
    [],
  );

  const handleTestSound = useCallback((kind: CustomSoundKind) => {
    engineRef.current?.testCustomSound(kind);
  }, []);

  const handleSelectScenario = useCallback((id: string) => {
    setActivePlaylistRun(null);
    playlistRunRef.current = null;
    setPlaylistSummary(null);
    engineRef.current?.setPlaylistProgress(null);
    setScenarioId(id);
    try {
      localStorage.setItem(LAST_SCENARIO_STORAGE_KEY, id);
    } catch {
      // Ignore storage errors
    }
    engineRef.current?.loadScenario(resolveScenario(id, customStoreRef.current));
  }, []);

  const handleLaunchScenarioById = useCallback((id: string) => {
    setPlayMode('trainer');
    playModeRef.current = 'trainer';
    persistPlayMode('trainer');
    engineRef.current?.setPlayMode('trainer');
    setActivePlaylistRun(null);
    playlistRunRef.current = null;
    setPlaylistSummary(null);
    setScenarioId(id);
    try {
      localStorage.setItem(LAST_SCENARIO_STORAGE_KEY, id);
    } catch {
      // Ignore storage errors
    }
    const resolved = resolveScenario(id, customStoreRef.current);
    engineRef.current?.loadAndStartScenario(resolved, null, true);
  }, []);

  const handleStartPlaylist = useCallback((playlist: PlaylistProfile) => {
    const queue = flattenPlaylistQueue(playlist);
    if (queue.length === 0) return;
    setPlayMode('trainer');
    playModeRef.current = 'trainer';
    persistPlayMode('trainer');
    engineRef.current?.setPlayMode('trainer');
    const run: ActivePlaylistRun = { playlist, queue, index: 0, completedItems: [] };
    playlistRunRef.current = run;
    setActivePlaylistRun(run);
    setPlaylistSummary(null);
    setScenarioId(queue[0]);
    const resolved = resolveScenario(queue[0], customStoreRef.current);
    engineRef.current?.loadAndStartScenario(
      resolved,
      {
        playlistId: playlist.id,
        playlistName: playlist.name,
        currentIndex: 0,
        totalCount: queue.length,
      },
      true,
    );
  }, []);

  const handleStart = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setIsSettingsOpen(false);
    setIsPlaylistOpen(false);
    setIsHistoryOpen(false);
    setIsKeybindModalOpen(false);
    setPlaylistSummary(null);
    setDuelSummary(null);
    setBuildSummary(null);
    engineRef.current?.startOrRetry(true);
  }, []);

  const handleResume = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setIsSettingsOpen(false);
    setIsPlaylistOpen(false);
    setIsHistoryOpen(false);
    setIsKeybindModalOpen(false);
    engineRef.current?.resume();
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.pause();
  }, []);

  const handleReturnTitle = useCallback(() => {
    setIsSettingsOpen(false);
    setIsPlaylistOpen(false);
    setIsHistoryOpen(false);
    setIsKeybindModalOpen(false);
    setActivePlaylistRun(null);
    setPlaylistSummary(null);
    setDuelSummary(null);
    setBuildSummary(null);
    playlistRunRef.current = null;
    engineRef.current?.setPlaylistProgress(null);
    engineRef.current?.returnToTitle();
  }, []);

  const handleEndDuelEarly = useCallback(() => {
    setIsSettingsOpen(false);
    setIsPlaylistOpen(false);
    setIsHistoryOpen(false);
    setIsKeybindModalOpen(false);
    engineRef.current?.endDuelMatchEarly();
  }, []);

  const handleEndBuildEarly = useCallback(() => {
    setIsSettingsOpen(false);
    setIsPlaylistOpen(false);
    setIsHistoryOpen(false);
    setIsKeybindModalOpen(false);
    engineRef.current?.endBuildMatchEarly();
  }, []);

  const handleToggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) {
      document.exitFullscreen?.().catch(() => {
        // Ignore fullscreen exit failures
      });
    } else {
      document.documentElement.requestFullscreen?.().catch(() => {
        // Ignore fullscreen request failures inside restricted iframes
      });
    }
  }, []);

  const handleQuickToggleBallistics = useCallback(() => {
    const cur = settingsRef.current.combat.ballistics;
    const order: BallisticsOverride[] = ['scenario', 'hitscan', 'projectile'];
    const next = order[(order.indexOf(cur) + 1) % order.length];
    handleSettingsChange({
      ...settingsRef.current,
      combat: { ...settingsRef.current.combat, ballistics: next },
    });
  }, [handleSettingsChange]);

  const handleQuickToggleRecoil = useCallback(() => {
    const cur = settingsRef.current.combat.recoil;
    const order: ToggleOverride[] = ['scenario', 'on', 'off'];
    const next = order[(order.indexOf(cur) + 1) % order.length];
    handleSettingsChange({
      ...settingsRef.current,
      combat: { ...settingsRef.current.combat, recoil: next },
    });
  }, [handleSettingsChange]);

  const handleToggleAutoAdvance = useCallback(
    (next: boolean) => {
      handleSettingsChange({ ...settingsRef.current, playlistAutoAdvance: next });
    },
    [handleSettingsChange],
  );

  // Enter / Space starts from title or advances playlist on result
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isSettingsOpen || isPlaylistOpen || isHistoryOpen || isKeybindModalOpen) {
        if (e.code === 'Escape' && !isKeybindModalOpen) {
          e.preventDefault();
          setIsSettingsOpen(false);
          setIsPlaylistOpen(false);
          setIsHistoryOpen(false);
        }
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'SELECT' || tag === 'TEXTAREA') return;

      if (mode === 'title' && (e.code === 'Enter' || e.code === 'Space')) {
        e.preventDefault();
        handleStart();
      } else if (mode === 'paused' && e.code === 'Enter') {
        e.preventDefault();
        handleResume();
      } else if (mode === 'result') {
        if (
          (playModeRef.current === 'duel' || playModeRef.current === 'build') &&
          (e.code === 'Enter' || e.code === 'Space' || e.code === 'Backspace')
        ) {
          e.preventDefault();
          handleStart();
        } else if (
          (e.code === 'Enter' || e.code === 'Space') &&
          playlistRunRef.current &&
          playlistRunRef.current.index + 1 < playlistRunRef.current.queue.length
        ) {
          e.preventDefault();
          advancePlaylistIfPossible(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    mode,
    isSettingsOpen,
    isPlaylistOpen,
    isHistoryOpen,
    isKeybindModalOpen,
    handleStart,
    handleResume,
    advancePlaylistIfPossible,
  ]);

  const clScale = resolveClFovScale(settings);
  const hipFov = computeHipFov(clScale);
  const eDpi = computeEdpi(settings.dpi, settings.hipSens);
  const cmPer360 = computeCmPer360(settings.dpi, settings.hipSens);
  const isDuel = playMode === 'duel';
  const isBuild = playMode === 'build';
  const isTrainer = playMode === 'trainer';
  const anyModalOpen =
    isSettingsOpen || isPlaylistOpen || isHistoryOpen || isKeybindModalOpen;
  const isAudioMuted = settings.audio.masterVolume <= 0.005;
  const activeTrainerWeaponId = activeResolved.weapon.id;
  const activeTrainerScope: ScopeId =
    settings.weaponScopes[activeTrainerWeaponId] ?? settings.activeScope;
  const primaryDuelScope: ScopeId =
    duelConfig.weaponScopes[duelConfig.primaryWeaponId] ?? '2x';
  const secondaryDuelScope: ScopeId =
    duelConfig.weaponScopes[duelConfig.secondaryWeaponId] ?? '1x';

  return (
    <div className="relative h-screen w-screen overflow-hidden bg-[#14171d]">
      {/* Isolated Full-Viewport WebGL Mount Container */}
      <div
        ref={mountRef}
        className="absolute inset-0 h-full w-full"
        onMouseDown={() => {
          if (mode === 'playing' && !document.pointerLockElement) {
            engineRef.current?.resume();
          }
        }}
      />

      {/* Lightweight DOM-Ref HUD Overlay */}
      <HudOverlay
        mode={mode}
        playMode={playMode}
        duelConfig={duelConfig}
        buildConfig={buildConfig}
        scenario={activeResolved.scenario}
        settings={settings}
        customCrosshairImageUrl={customAssets.crosshairImage?.dataUrl ?? null}
        onBindRefs={handleBindHudRefs}
        onPause={handlePause}
        onRetry={handleStart}
        onOpenSettings={() => {
          engineRef.current?.pause();
          setIsSettingsOpen(true);
        }}
        onQuickToggleBallistics={handleQuickToggleBallistics}
        onQuickToggleRecoil={handleQuickToggleRecoil}
        onToggleAudioMute={handleToggleAudioMute}
        onToggleBuildCamera={handleToggleBuildCamera}
        onClearFreebuild={handleClearFreebuild}
      />

      {/* Title Screen Overlay (Live 3D arena immediately visible, center horizon unobstructed) */}
      {mode === 'title' && !anyModalOpen && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-between px-6 py-4">
          {/* Minimal Top Wordmark & Quick Spec Readout */}
          <div className="flex w-full max-w-5xl items-center justify-between">
            <h1 className="flex items-center gap-2.5 font-display text-2xl font-bold tracking-[0.14em] text-white">
              <span
                aria-hidden="true"
                className="inline-block h-4 w-[2px] bg-gradient-to-b from-[#ff3b5c] to-[#e2d5be]"
              />
              <span>APEX AIM LAB</span>
            </h1>
            <div className="flex items-center gap-3 font-mono text-xs tabular text-slate-300">
              {activeDevice === 'pad' ? (
                <span>
                  PAD ·{' '}
                  {settings.pad.alcPresetId === 'custom_alc'
                    ? `ALC 曲線${Math.round(settings.pad.alcV3.responseCurve)}`
                    : ALC_PRESETS[settings.pad.alcPresetId].label}{' '}
                  · AA {settings.pad.aaStrength.toFixed(2)}
                  {!padConnected ? ' (未接続)' : ''}
                </span>
              ) : (
                <>
                  <span>{Math.round(eDpi)} eDPI</span>
                  <span aria-hidden="true" className="text-slate-500">
                    ·
                  </span>
                  <span>{cmPer360.toFixed(1)} cm/360°</span>
                </>
              )}
              <span aria-hidden="true" className="text-slate-500">
                ·
              </span>
              <span>VFOV {hipFov.vfovDeg.toFixed(1)}°</span>
              <button
                type="button"
                onClick={handleToggleAudioMute}
                title={
                  isAudioMuted
                    ? '音声オン（テスト音再生）'
                    : `音声ミュート（現在 ${Math.round(settings.audio.masterVolume * 100)}%）`
                }
                aria-label={isAudioMuted ? '音声オン' : '音声ミュート'}
                className={`pointer-events-auto ml-1 flex h-7 w-7 items-center justify-center rounded border transition-colors ${
                  isAudioMuted
                    ? 'border-[#ff3b5c]/60 bg-[#ff3b5c]/15 text-[#ff6b81] hover:bg-[#ff3b5c]/25'
                    : 'border-white/15 bg-white/5 text-slate-300 hover:border-white/30 hover:bg-white/10 hover:text-white'
                }`}
              >
                {isAudioMuted ? (
                  <VolumeX className="h-3.5 w-3.5" />
                ) : (
                  <Volume2 className="h-3.5 w-3.5" />
                )}
              </button>
              <button
                type="button"
                onClick={handleToggleFullscreen}
                title={isFullscreen ? 'フルスクリーン解除' : 'フルスクリーン表示'}
                aria-label={isFullscreen ? 'フルスクリーン解除' : 'フルスクリーン表示'}
                className="pointer-events-auto flex h-7 w-7 items-center justify-center rounded border border-white/15 bg-white/5 text-slate-300 transition-colors hover:border-white/30 hover:bg-white/10 hover:text-white"
              >
                {isFullscreen ? (
                  <Minimize2 className="h-3.5 w-3.5" />
                ) : (
                  <Maximize2 className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>

          {/* Compact Lower Launch Dock (keeps center 3D target & cover arena completely visible) */}
          <div className="flex w-full max-w-4xl flex-col items-center gap-2">
            <div className="surface-luxe pointer-events-auto w-full rounded-lg p-4">
              {/* Top Mode Switcher: Aim Trainer vs 1v1 Bot Duel vs Build Mode */}
              <div
                className="mb-3 grid grid-cols-3 gap-1.5 border-b border-[#e2d5be]/12 pb-3"
                role="tablist"
                aria-label="プレイモード切替"
              >
                <button
                  type="button"
                  role="tab"
                  data-testid="mode-tab-trainer"
                  aria-selected={isTrainer}
                  onClick={() => handleSwitchPlayMode('trainer')}
                  className={`flex items-center justify-center gap-2 rounded border py-1.5 text-xs font-bold tracking-wide transition-colors ${
                    isTrainer
                      ? 'border-[#ff3b5c]/80 bg-[#ff3b5c]/16 text-white'
                      : 'border-white/8 bg-white/[0.02] text-slate-400 hover:border-[#e2d5be]/25 hover:text-white'
                  }`}
                >
                  <Crosshair className="h-3.5 w-3.5" />
                  エイム練習
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="mode-tab-duel"
                  aria-selected={isDuel}
                  onClick={() => handleSwitchPlayMode('duel')}
                  className={`flex items-center justify-center gap-2 rounded border py-1.5 text-xs font-bold tracking-wide transition-colors ${
                    isDuel
                      ? 'border-[#ff3b5c]/80 bg-[#ff3b5c]/16 text-white'
                      : 'border-white/8 bg-white/[0.02] text-slate-400 hover:border-[#e2d5be]/25 hover:text-white'
                  }`}
                >
                  <Swords className="h-3.5 w-3.5" />
                  1v1 ボット対戦
                </button>
                <button
                  type="button"
                  role="tab"
                  data-testid="mode-tab-build"
                  aria-selected={isBuild}
                  onClick={() => handleSwitchPlayMode('build')}
                  className={`flex items-center justify-center gap-2 rounded border py-1.5 text-xs font-bold tracking-wide transition-colors ${
                    isBuild
                      ? 'border-[#38bdf8]/80 bg-[#38bdf8]/16 text-white'
                      : 'border-white/8 bg-white/[0.02] text-slate-400 hover:border-[#e2d5be]/25 hover:text-white'
                  }`}
                >
                  <Blocks className="h-3.5 w-3.5" />
                  建築モード（Fortnite風）
                </button>
              </div>

              {isTrainer ? (
                <>
                  {/* All 5 Categories (Preset Scenarios + Custom) */}
                  <div
                    className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4"
                    role="tablist"
                    aria-label="種目選択"
                  >
                    {allScenarios.map((sc) => {
                      const active = sc.id === scenarioId;
                      return (
                        <button
                          key={sc.id}
                          type="button"
                          role="tab"
                          aria-selected={active}
                          onClick={() => handleSelectScenario(sc.id)}
                          className={`rounded border px-2.5 py-1.5 text-left transition-colors ${
                            active
                              ? 'border-[#ff3b5c] bg-[#ff3b5c]/16 text-white'
                              : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate text-xs font-bold leading-tight">
                              {sc.name}
                            </span>
                            <span className="shrink-0 text-[10px] font-medium text-slate-400">
                              {sc.isCustom ? '自作' : CATEGORY_LABELS[sc.category]}
                            </span>
                          </div>
                          <div className="mt-0.5 truncate font-mono text-[10px] text-slate-400">
                            {sc.tag}
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {/* Active Scenario Summary, Distance Range Override & Per-Weapon Scope Selector */}
                  <div className="mt-2.5 flex flex-col gap-1.5 border-t border-[#e2d5be]/12 pt-2">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="text-[11px] leading-snug text-slate-300">
                        {activeResolved.scenario.description}
                      </p>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="font-mono text-[10px] font-semibold text-slate-400">
                          距離
                        </span>
                        <div className="flex items-center gap-1" role="group" aria-label="練習距離レンジ">
                          {TRAINER_DISTANCE_PRESETS.map((dist) => {
                            const active = settings.trainerDistancePreset === dist.id;
                            return (
                              <button
                                key={dist.id}
                                type="button"
                                data-testid={`trainer-dist-${dist.id}`}
                                title={`距離レンジ: ${dist.rangeLabel}`}
                                onClick={() => handleUpdateTrainerDistance(dist.id)}
                                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold transition-colors ${
                                  active
                                    ? 'border-[#e2d5be]/70 bg-[#e2d5be]/15 text-white'
                                    : 'border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/25 hover:text-white'
                                }`}
                              >
                                {dist.shortLabel}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-[10px] text-slate-400">
                        レンジ:{' '}
                        {settings.trainerDistancePreset === 'scenario'
                          ? `${activeResolved.scenario.bot.spawnBounds.minDistance}–${activeResolved.scenario.bot.spawnBounds.maxDistance}m（種目標準）`
                          : TRAINER_DISTANCE_PRESETS.find((d) => d.id === settings.trainerDistancePreset)
                              ?.rangeLabel}
                      </span>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="font-mono text-[10px] font-semibold text-slate-400">
                          {activeResolved.weapon.name} スコープ
                        </span>
                        <div className="flex items-center gap-1">
                          {TRAINER_SCOPE_CHOICES.map((scId) => {
                            const active = activeTrainerScope === scId;
                            return (
                              <button
                                key={scId}
                                type="button"
                                title={SCOPE_MAP[scId].label}
                                onClick={() =>
                                  handleUpdateTrainerWeaponScope(activeTrainerWeaponId, scId)
                                }
                                className={`rounded border px-1.5 py-0.5 font-mono text-[10px] font-bold transition-colors ${
                                  active
                                    ? 'border-[#ff3b5c] bg-[#ff3b5c]/20 text-white'
                                    : 'border-white/10 bg-white/[0.03] text-slate-400 hover:border-white/25 hover:text-white'
                                }`}
                              >
                                {SCOPE_SHORT_LABEL[scId]}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Primary Actions */}
                  <div className="mt-2.5 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      data-start="true"
                      onClick={handleStart}
                      className="btn-primary-luxe flex flex-1 items-center justify-center gap-2 rounded px-5 py-2 text-sm font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    >
                      <Play className="h-4 w-4 fill-current" />
                      開始（{settings.durationSec}秒 / {settings.countdownSec}秒開始）
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsHistoryOpen(true)}
                      className="flex items-center justify-center gap-1.5 rounded border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
                    >
                      <BarChart3 className="h-4 w-4" />
                      履歴・分析
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsPlaylistOpen(true)}
                      className="flex items-center justify-center gap-1.5 rounded border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
                    >
                      <Layers className="h-4 w-4" />
                      プレイリスト
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsSettingsOpen(true)}
                      className="flex items-center justify-center gap-1.5 rounded border border-white/15 bg-white/5 px-3 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
                    >
                      <Settings className="h-4 w-4" />
                      設定
                    </button>
                  </div>
                </>
              ) : isDuel ? (
                <>
                  {/* 1v1 Bot Duel Map Selector (4 Distinct Layouts & Engagement Ranges) */}
                  <div className="mb-2.5">
                    <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-400">
                      <span>対戦マップ</span>
                      <span className="truncate text-[10px] font-normal text-slate-400">
                        {getDuelMap(duelConfig.mapId).description}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
                      {DUEL_MAP_IDS.map((mid) => {
                        const m = DUEL_MAPS[mid];
                        const active = duelConfig.mapId === mid;
                        return (
                          <button
                            key={mid}
                            type="button"
                            data-testid={`duel-map-${mid}`}
                            onClick={() => handleUpdateDuelConfig({ mapId: mid })}
                            className={`rounded border px-2.5 py-1.5 text-left transition-colors ${
                              active
                                ? 'border-[#e2d5be]/70 bg-[#e2d5be]/12 text-white'
                                : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white'
                            }`}
                          >
                            <div className="truncate text-xs font-bold leading-tight">
                              {m.shortName}
                            </div>
                            <div className="mt-0.5 font-mono text-[10px] text-slate-400">
                              {m.rangeTag}
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* 1v1 Bot Duel Tactical Loadout & Match Configuration */}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {/* Bot Difficulty */}
                    <div>
                      <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-400">
                        <span>ボット難易度</span>
                        <span className="truncate text-[10px] font-normal text-slate-400">
                          {DUEL_DIFFICULTY_DESC[duelConfig.difficulty]}
                        </span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {DUEL_DIFFICULTIES.map((diff) => {
                          const active = duelConfig.difficulty === diff;
                          return (
                            <button
                              key={diff}
                              type="button"
                              onClick={() => handleUpdateDuelConfig({ difficulty: diff })}
                              className={`rounded border px-2 py-1.5 text-xs font-bold transition-colors ${
                                active
                                  ? 'border-[#ff3b5c] bg-[#ff3b5c]/18 text-white'
                                  : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white'
                              }`}
                            >
                              {DUEL_DIFFICULTY_LABELS[diff]}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Evo Shield Tier */}
                    <div>
                      <div className="mb-1 flex items-center gap-1 text-[11px] font-semibold text-slate-400">
                        <Shield className="h-3 w-3" />
                        <span>進化シールド</span>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {DUEL_ARMOR_TIERS.map((tier) => {
                          const active = duelConfig.armorTier === tier;
                          const color = ARMOR_TIER_COLORS[tier];
                          return (
                            <button
                              key={tier}
                              type="button"
                              onClick={() => handleUpdateDuelConfig({ armorTier: tier })}
                              className={`flex items-center justify-center gap-1.5 rounded border px-2 py-1.5 text-xs font-bold transition-colors ${
                                active
                                  ? 'bg-white/[0.08] text-white'
                                  : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white'
                              }`}
                              style={active ? { borderColor: color } : undefined}
                            >
                              <span
                                className="h-2 w-2 rounded-full"
                                style={{ backgroundColor: color }}
                              />
                              <span className="truncate">{ARMOR_TIER_LABELS[tier].replace('アーマー ', '')}</span>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Primary & Secondary Weapons + Per-Weapon Scope Pickers */}
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-400">
                          <span>メイン武器 [1]</span>
                          <span className="font-mono text-[10px] text-slate-300">
                            {SCOPE_SHORT_LABEL[primaryDuelScope]}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1">
                          {PRIMARY_DUEL_WEAPON_IDS.map((wid) => {
                            const active = duelConfig.primaryWeaponId === wid;
                            const weapon = DUEL_WEAPONS[wid];
                            return (
                              <button
                                key={wid}
                                type="button"
                                title={`${weapon.profile.name} · ${weapon.profile.damage} DMG / ${weapon.profile.rpm} RPM / ${weapon.profile.magSize}発`}
                                onClick={() => handleUpdateDuelConfig({ primaryWeaponId: wid })}
                                className={`rounded border px-2 py-1.5 font-mono text-[11px] font-bold transition-colors ${
                                  active
                                    ? 'border-[#ff3b5c] bg-[#ff3b5c]/18 text-white'
                                    : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white'
                                }`}
                              >
                                {weapon.shortName}
                              </button>
                            );
                          })}
                        </div>
                        <div className="mt-1 grid grid-cols-5 gap-1">
                          {DUEL_SCOPE_CHOICES.map((scId) => {
                            const active = primaryDuelScope === scId;
                            return (
                              <button
                                key={scId}
                                type="button"
                                title={`メイン武器スコープ: ${SCOPE_MAP[scId].label}`}
                                onClick={() =>
                                  handleUpdateDuelWeaponScope(duelConfig.primaryWeaponId, scId)
                                }
                                className={`rounded border py-0.5 font-mono text-[10px] font-bold transition-colors ${
                                  active
                                    ? 'border-[#38bdf8] bg-[#38bdf8]/20 text-white'
                                    : 'border-white/10 bg-white/[0.02] text-slate-400 hover:border-white/25 hover:text-white'
                                }`}
                              >
                                {SCOPE_SHORT_LABEL[scId]}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                      <div>
                        <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-400">
                          <span>サブ武器 [2]</span>
                          <span className="font-mono text-[10px] text-slate-300">
                            {SCOPE_SHORT_LABEL[secondaryDuelScope]}
                          </span>
                        </div>
                        <div className="grid grid-cols-2 gap-1">
                          {SECONDARY_DUEL_WEAPON_IDS.map((wid) => {
                            const active = duelConfig.secondaryWeaponId === wid;
                            const weapon = DUEL_WEAPONS[wid];
                            return (
                              <button
                                key={wid}
                                type="button"
                                title={`${weapon.profile.name} · ${weapon.profile.damage} DMG / ${weapon.profile.rpm} RPM / ${weapon.profile.magSize}発`}
                                onClick={() => handleUpdateDuelConfig({ secondaryWeaponId: wid })}
                                className={`rounded border px-2 py-1.5 font-mono text-[11px] font-bold transition-colors ${
                                  active
                                    ? 'border-[#ff3b5c] bg-[#ff3b5c]/18 text-white'
                                    : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white'
                                }`}
                              >
                                {weapon.shortName}
                              </button>
                            );
                          })}
                        </div>
                        <div className="mt-1 grid grid-cols-5 gap-1">
                          {DUEL_SCOPE_CHOICES.map((scId) => {
                            const active = secondaryDuelScope === scId;
                            return (
                              <button
                                key={scId}
                                type="button"
                                title={`サブ武器スコープ: ${SCOPE_MAP[scId].label}`}
                                onClick={() =>
                                  handleUpdateDuelWeaponScope(duelConfig.secondaryWeaponId, scId)
                                }
                                className={`rounded border py-0.5 font-mono text-[10px] font-bold transition-colors ${
                                  active
                                    ? 'border-[#38bdf8] bg-[#38bdf8]/20 text-white'
                                    : 'border-white/10 bg-white/[0.02] text-slate-400 hover:border-white/25 hover:text-white'
                                }`}
                              >
                                {SCOPE_SHORT_LABEL[scId]}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    </div>

                    {/* Match Format & Auto-Sprint */}
                    <div>
                      <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-400">
                        <span>マッチ形式</span>
                        <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
                          <input
                            type="checkbox"
                            checked={duelConfig.autoSprint}
                            onChange={(e) =>
                              handleUpdateDuelConfig({ autoSprint: e.target.checked })
                            }
                            className="h-3.5 w-3.5 accent-[#ff3b5c]"
                          />
                          オートスプリント
                        </label>
                      </div>
                      <div className="grid grid-cols-3 gap-1.5">
                        {DUEL_FORMATS.map((fmt) => {
                          const active = duelConfig.format === fmt;
                          return (
                            <button
                              key={fmt}
                              type="button"
                              onClick={() => handleUpdateDuelConfig({ format: fmt })}
                              className={`rounded border px-2 py-1.5 text-[11px] font-bold transition-colors ${
                                active
                                  ? 'border-[#ff3b5c] bg-[#ff3b5c]/18 text-white'
                                  : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white'
                              }`}
                            >
                              {DUEL_FORMAT_LABELS[fmt]}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>

                  {/* Duel Primary Actions */}
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-2.5">
                    <button
                      type="button"
                      data-start="true"
                      data-testid="duel-start-btn"
                      onClick={handleStart}
                      className="btn-primary-luxe flex flex-1 items-center justify-center gap-2 rounded px-5 py-2 text-sm font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    >
                      <Swords className="h-4 w-4" />
                      1v1 ボット対戦を開始（{getDuelMap(duelConfig.mapId).shortName} ·{' '}
                      {DUEL_DIFFICULTY_LABELS[duelConfig.difficulty]} ·{' '}
                      {DUEL_FORMAT_LABELS[duelConfig.format]}）
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsSettingsOpen(true)}
                      className="flex items-center justify-center gap-1.5 rounded border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
                    >
                      <Settings className="h-4 w-4" />
                      設定
                    </button>
                  </div>
                </>
              ) : (
                <>
                  {/* Build Mode Sub-mode & Camera Perspective Controls */}
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    {/* Sub-Mode Selector: Box Fight 1v1 vs Freebuild Lab */}
                    <div>
                      <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-400">
                        <span>プレイ形式</span>
                        <span className="font-mono text-[10px] text-sky-300">
                          壁・床・階段・屋根 + タイル編集
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(['boxfight', 'freebuild'] as BuildSubMode[]).map((sub) => {
                          const active = buildConfig.subMode === sub;
                          return (
                            <button
                              key={sub}
                              type="button"
                              data-testid={`build-sub-${sub}`}
                              onClick={() => handleUpdateBuildConfig({ subMode: sub })}
                              className={`rounded border px-2.5 py-2 text-left transition-colors ${
                                active
                                  ? 'border-[#38bdf8] bg-[#38bdf8]/16 text-white'
                                  : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white'
                              }`}
                            >
                              <div className="text-xs font-bold leading-tight">
                                {BUILD_SUBMODE_LABELS[sub]}
                              </div>
                              <div className="mt-0.5 text-[10px] text-slate-400">
                                {sub === 'boxfight'
                                  ? '4×4 2階層 · 建築AI対戦'
                                  : '6階層オープン · 建築&編集練習'}
                              </div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Camera Perspective & Edit on Release */}
                    <div>
                      <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-400">
                        <span className="flex items-center gap-1">
                          <Camera className="h-3 w-3" />
                          カメラ視点（プレイ中 [{formatKeyCodeLabel(buildConfig.keybinds.toggleCamera)}] 切替）
                        </span>
                        <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
                          <input
                            type="checkbox"
                            checked={buildConfig.editOnRelease}
                            onChange={(e) =>
                              handleUpdateBuildConfig({ editOnRelease: e.target.checked })
                            }
                            className="h-3.5 w-3.5 accent-[#38bdf8]"
                          />
                          離して編集確定
                        </label>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            { id: 'tps', label: '三人称 (肩越しTPS)', sub: '右肩オフセット・壁衝突対応' },
                            { id: 'fps', label: '一人称 (FPS)', sub: 'ダイレクト視点' },
                          ] as { id: BuildCameraView; label: string; sub: string }[]
                        ).map((cam) => {
                          const active = buildConfig.cameraView === cam.id;
                          return (
                            <button
                              key={cam.id}
                              type="button"
                              data-testid={`build-cam-${cam.id}`}
                              onClick={() => handleUpdateBuildConfig({ cameraView: cam.id })}
                              className={`rounded border px-2.5 py-2 text-left transition-colors ${
                                active
                                  ? 'border-[#e2d5be]/70 bg-[#e2d5be]/12 text-white'
                                  : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white'
                              }`}
                            >
                              <div className="text-xs font-bold leading-tight">{cam.label}</div>
                              <div className="mt-0.5 text-[10px] text-slate-400">{cam.sub}</div>
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Sub-mode Specific Row */}
                    {buildConfig.subMode === 'boxfight' ? (
                      <>
                        <div>
                          <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-400">
                            <span>ボット難易度</span>
                            <span className="truncate text-[10px] font-normal text-slate-400">
                              {DUEL_DIFFICULTY_DESC[buildConfig.difficulty]}
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            {DUEL_DIFFICULTIES.map((diff) => {
                              const active = buildConfig.difficulty === diff;
                              return (
                                <button
                                  key={diff}
                                  type="button"
                                  onClick={() => handleUpdateBuildConfig({ difficulty: diff })}
                                  className={`rounded border px-2 py-1.5 text-xs font-bold transition-colors ${
                                    active
                                      ? 'border-[#ff3b5c] bg-[#ff3b5c]/18 text-white'
                                      : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white'
                                  }`}
                                >
                                  {DUEL_DIFFICULTY_LABELS[diff]}
                                </button>
                              );
                            })}
                          </div>
                        </div>

                        <div>
                          <div className="mb-1 flex items-center justify-between text-[11px] font-semibold text-slate-400">
                            <span>マッチ形式</span>
                            <span className="font-mono text-[10px] text-slate-400">
                              PUMP / AR / SMG · 100 SHD + 100 HP
                            </span>
                          </div>
                          <div className="grid grid-cols-3 gap-1.5">
                            {DUEL_FORMATS.map((fmt) => {
                              const active = buildConfig.format === fmt;
                              return (
                                <button
                                  key={fmt}
                                  type="button"
                                  onClick={() => handleUpdateBuildConfig({ format: fmt })}
                                  className={`rounded border px-2 py-1.5 text-[11px] font-bold transition-colors ${
                                    active
                                      ? 'border-[#ff3b5c] bg-[#ff3b5c]/18 text-white'
                                      : 'border-white/10 bg-white/[0.03] text-slate-300 hover:border-white/25 hover:text-white'
                                  }`}
                                >
                                  {DUEL_FORMAT_LABELS[fmt]}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-white/10 bg-white/[0.03] px-3 py-2 sm:col-span-2">
                        <div className="text-[11px] text-slate-300">
                          資材無限・6階層フリービルド練習。窓・アーチ・右三角ピーク・階段反転と右クリック1発リセットを自由に反復できます。
                        </div>
                        <label className="flex shrink-0 cursor-pointer items-center gap-2 text-xs font-semibold text-white">
                          <input
                            type="checkbox"
                            checked={buildConfig.freebuildTargets}
                            onChange={(e) =>
                              handleUpdateBuildConfig({ freebuildTargets: e.target.checked })
                            }
                            className="h-3.5 w-3.5 accent-[#38bdf8]"
                          />
                          練習用ターゲットを配置
                        </label>
                      </div>
                    )}
                  </div>

                  {/* Build Mode Primary Actions */}
                  <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-white/10 pt-2.5">
                    <button
                      type="button"
                      data-start="true"
                      data-testid="build-start-btn"
                      onClick={handleStart}
                      className="btn-primary-luxe flex flex-1 items-center justify-center gap-2 rounded px-5 py-2 text-sm font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
                    >
                      <Blocks className="h-4 w-4" />
                      {buildConfig.subMode === 'boxfight'
                        ? `ボックスファイト 1v1 を開始（${DUEL_DIFFICULTY_LABELS[buildConfig.difficulty]} · ${DUEL_FORMAT_LABELS[buildConfig.format]}）`
                        : 'フリービルド＆編集練習を開始'}
                    </button>
                    <button
                      type="button"
                      data-testid="build-keybinds-btn"
                      onClick={() => setIsKeybindModalOpen(true)}
                      className="flex items-center justify-center gap-1.5 rounded border border-[#38bdf8]/40 bg-[#38bdf8]/10 px-3.5 py-2 text-xs font-semibold text-sky-200 transition-colors hover:bg-[#38bdf8]/20 hover:text-white"
                    >
                      <Keyboard className="h-4 w-4" />
                      キー配置
                    </button>
                    <button
                      type="button"
                      onClick={() => setIsSettingsOpen(true)}
                      className="flex items-center justify-center gap-1.5 rounded border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
                    >
                      <Settings className="h-4 w-4" />
                      設定
                    </button>
                  </div>
                </>
              )}
            </div>

            {/* Quiet Bottom Control Hint */}
            <div className="text-center text-[11px] text-slate-400">
              {settings.pad.inputDeviceMode === 'pad' && !padConnected
                ? 'コントローラーの任意ボタンを押して接続してください（PADモードは Pointer Lock 不要）'
                : isBuild
                  ? `${formatKeyCodeLabel(buildConfig.keybinds.wall)} 壁 · ${formatKeyCodeLabel(buildConfig.keybinds.floor)} 床 · ${formatKeyCodeLabel(buildConfig.keybinds.ramp)} 階段 · ${formatKeyCodeLabel(buildConfig.keybinds.cone)} 屋根（左長押しターボ建築）· ${formatKeyCodeLabel(buildConfig.keybinds.edit)} 編集（右クリック即リセット）· ${formatKeyCodeLabel(buildConfig.keybinds.toggleCamera)} TPS/FPS切替 · 1/2/3 武器`
                  : isDuel
                    ? activeDevice === 'pad'
                      ? `${settings.pad.swapTriggersBumpers ? 'R1/RB' : 'R2/RT'} 射撃 · △/Y 武器切替 · □/X リロード · ↑ バッテリー · ↓ 注射器 · View リトライ`
                      : 'WASD+Ctrl スライディング · 1/2/Q/Wheel 武器切替 · R リロード · 4/G バッテリー · 5 注射器 · Backspace 即リトライ'
                    : activeDevice === 'pad'
                      ? `${settings.pad.swapTriggersBumpers ? 'R1/RB' : 'R2/RT'} 射撃・開始 · ${settings.pad.swapTriggersBumpers ? 'L1/LB' : 'L2/LT'} ADS · Lスティック 移動 · △/Y 即リトライ`
                      : `左クリック 射撃 · 右クリック ADS (${SCOPE_SHORT_LABEL[activeTrainerScope]}) · WASD/Space/Ctrl 移動 · R 即リトライ`}
            </div>
          </div>
        </div>
      )}

      {/* Pause Modal Overlay */}
      {mode === 'paused' && !anyModalOpen && (
        <div
          className="fixed inset-0 z-20 flex items-center justify-center bg-black/62 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ポーズ"
        >
          <div className="surface-luxe w-full max-w-sm rounded-lg p-6 text-center">
            <h2 className="font-display text-3xl font-bold tracking-[0.12em] text-white">
              ポーズ
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {isDuel
                ? `1v1 ボット対戦 (${DUEL_DIFFICULTY_LABELS[duelConfig.difficulty]}) · Backspace で即リトライ`
                : isBuild
                  ? `${BUILD_SUBMODE_LABELS[buildConfig.subMode]} · ${buildConfig.cameraView.toUpperCase()}`
                  : `${activeResolved.scenario.name} · R キーで即リトライ`}
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={handleResume}
                className="btn-primary-luxe flex items-center justify-center gap-2 rounded px-4 py-2.5 text-sm font-bold text-white"
              >
                <Play className="h-4 w-4 fill-current" />
                再開（マウスロック）
              </button>
              <button
                type="button"
                onClick={handleStart}
                className="flex items-center justify-center gap-2 rounded border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {isDuel
                  ? 'マッチ即リトライ (Backspace)'
                  : isBuild
                    ? buildConfig.subMode === 'boxfight'
                      ? 'ボックスファイト即リトライ'
                      : 'フリービルドをやり直す'
                    : '即リトライ (R)'}
              </button>
              {isBuild && buildConfig.subMode === 'freebuild' && (
                <button
                  type="button"
                  onClick={() => {
                    handleClearFreebuild();
                    handleResume();
                  }}
                  className="flex items-center justify-center gap-2 rounded border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  建築を全消去して再開
                </button>
              )}
              {isBuild && (
                <button
                  type="button"
                  onClick={() => setIsKeybindModalOpen(true)}
                  className="flex items-center justify-center gap-2 rounded border border-[#38bdf8]/40 bg-[#38bdf8]/10 px-4 py-2 text-xs font-semibold text-sky-200 transition-colors hover:bg-[#38bdf8]/20"
                >
                  <Keyboard className="h-3.5 w-3.5" />
                  建築キー配置を変更
                </button>
              )}
              {isDuel ? (
                <button
                  type="button"
                  onClick={handleEndDuelEarly}
                  className="flex items-center justify-center gap-2 rounded border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
                >
                  <Flag className="h-3.5 w-3.5" />
                  対戦を終了してリザルトを見る
                </button>
              ) : isBuild ? (
                <button
                  type="button"
                  onClick={handleEndBuildEarly}
                  className="flex items-center justify-center gap-2 rounded border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
                >
                  <Flag className="h-3.5 w-3.5" />
                  セッションを終了してリザルトを見る
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setIsHistoryOpen(true)}
                  className="flex items-center justify-center gap-2 rounded border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
                >
                  <BarChart3 className="h-3.5 w-3.5" />
                  履歴・診断分析
                </button>
              )}
              <button
                type="button"
                onClick={() => setIsSettingsOpen(true)}
                className="flex items-center justify-center gap-2 rounded border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
              >
                <Settings className="h-3.5 w-3.5" />
                設定
              </button>
              <button
                type="button"
                onClick={handleReturnTitle}
                className="rounded px-4 py-2 text-xs font-medium text-slate-400 transition-colors hover:bg-white/5 hover:text-white"
              >
                {isDuel || isBuild ? 'ロビーへ戻る' : '種目選択へ戻る'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Build Mode Summary Modal */}
      {mode === 'result' && isBuild && buildSummary && !anyModalOpen && (
        <BuildSummaryModal
          summary={buildSummary}
          onRematch={handleStart}
          onReturnTitle={handleReturnTitle}
          onOpenSettings={() => setIsSettingsOpen(true)}
        />
      )}

      {/* 1v1 Bot Duel Match Summary Modal */}
      {mode === 'result' && isDuel && duelSummary && !anyModalOpen && (
        <DuelSummaryModal
          summary={duelSummary}
          onRematch={handleStart}
          onReturnTitle={handleReturnTitle}
          onOpenSettings={() => setIsSettingsOpen(true)}
        />
      )}

      {/* Detailed Results Diagnostic Dashboard (Aim Trainer) */}
      {mode === 'result' && isTrainer && result && !anyModalOpen && (
        <ResultsDashboard
          result={result}
          playlistSummary={playlistSummary}
          playlistAutoAdvance={settings.playlistAutoAdvance}
          onToggleAutoAdvance={handleToggleAutoAdvance}
          onNextPlaylistItem={
            activePlaylistRun && activePlaylistRun.index + 1 < activePlaylistRun.queue.length
              ? () => advancePlaylistIfPossible(true)
              : undefined
          }
          onRetry={handleStart}
          onReturnTitle={handleReturnTitle}
          onOpenSettings={() => setIsSettingsOpen(true)}
        />
      )}

      {/* Standalone History & Analytics Viewer */}
      {isHistoryOpen && (
        <ResultsDashboard
          result={null}
          initialScenarioId={scenarioId}
          playlistAutoAdvance={settings.playlistAutoAdvance}
          onToggleAutoAdvance={handleToggleAutoAdvance}
          onClose={() => setIsHistoryOpen(false)}
        />
      )}

      {/* Build Keybinds Customization Modal */}
      {isKeybindModalOpen && (
        <BuildKeybindPanel
          keybinds={buildConfig.keybinds}
          onChange={handleUpdateBuildKeybinds}
          onClose={() => setIsKeybindModalOpen(false)}
        />
      )}

      {/* Settings Modal */}
      {isSettingsOpen && (
        <SettingsModal
          settings={settings}
          customAssets={customAssets}
          onChange={handleSettingsChange}
          onSaveCrosshairImage={handleSaveCrosshairImage}
          onSaveCustomSound={handleSaveCustomSound}
          onTestSound={handleTestSound}
          onTestBeep={handleTestBeep}
          onClose={() => setIsSettingsOpen(false)}
        />
      )}

      {/* Playlist / Custom / Share Code Panel */}
      {isPlaylistOpen && (
        <PlaylistPanel
          customStore={customStore}
          autoAdvance={settings.playlistAutoAdvance}
          onToggleAutoAdvance={handleToggleAutoAdvance}
          onUpdateCustomStore={handleUpdateCustomStore}
          onStartPlaylist={handleStartPlaylist}
          onLaunchScenario={handleLaunchScenarioById}
          onClose={() => setIsPlaylistOpen(false)}
        />
      )}
    </div>
  );
}
