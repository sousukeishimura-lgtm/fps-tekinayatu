import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BarChart3, Layers, Play, RotateCcw, Settings } from 'lucide-react';
import {
  CATEGORY_LABELS,
  PRESET_SCENARIOS,
  flattenPlaylistQueue,
  getAllScenarios,
  resolveScenario,
} from './data/presets';
import { loadAllCustomAssets, saveCustomAsset } from './data/storage';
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
  loadSettings,
  saveSettings,
  type ActiveInputDevice,
  type AppSettings,
} from './types/settings';
import type { GameStateMode, SessionResult } from './types/scenario';
import type { CustomAssetsBundle, StoredAssetItem } from './types/telemetry';
import { GameEngine, type HudRefs } from './engine/GameEngine';
import type { CustomSoundKind } from './engine/AudioEngine';
import { computeCmPer360, computeEdpi } from './math/apexSens';
import { computeHipFov, resolveClFovScale } from './math/apexFov';
import { ALC_PRESETS } from './math/alcController';
import { HudOverlay } from './ui/HudOverlay';
import { SettingsModal } from './ui/SettingsModal';
import { ResultsDashboard } from './ui/ResultsDashboard';
import { PlaylistPanel } from './ui/PlaylistPanel';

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

function loadInitialScenarioId(store: CustomProfileStore): string {
  try {
    const saved = localStorage.getItem(LAST_SCENARIO_STORAGE_KEY);
    return resolveScenario(saved, store).scenario.id;
  } catch {
    return PRESET_SCENARIOS[0].id;
  }
}

export default function App() {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<GameEngine | null>(null);
  const hudRefsRef = useRef<HudRefs | null>(null);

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
  const modalOpenRef = useRef(false);
  const customStoreRef = useRef<CustomProfileStore>(customStore);
  const settingsRef = useRef<AppSettings>(settings);
  const playlistRunRef = useRef<ActivePlaylistRun | null>(null);

  modeRef.current = mode;
  modalOpenRef.current = isSettingsOpen || isPlaylistOpen || isHistoryOpen;
  customStoreRef.current = customStore;
  settingsRef.current = settings;
  playlistRunRef.current = activePlaylistRun;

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
          if (!advancePlaylistIfPossible(false)) {
            engine.startOrRetry(false);
          }
        } else if (m === 'paused') {
          engine.resume();
        }
      },
    });

    engineRef.current = engine;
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

  const handleSettingsChange = useCallback((next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
    engineRef.current?.applySettings(next);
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
    setPlaylistSummary(null);
    engineRef.current?.startOrRetry(true);
  }, []);

  const handleResume = useCallback(() => {
    if (document.activeElement instanceof HTMLElement) {
      document.activeElement.blur();
    }
    setIsSettingsOpen(false);
    setIsPlaylistOpen(false);
    setIsHistoryOpen(false);
    engineRef.current?.resume();
  }, []);

  const handlePause = useCallback(() => {
    engineRef.current?.pause();
  }, []);

  const handleReturnTitle = useCallback(() => {
    setIsSettingsOpen(false);
    setIsPlaylistOpen(false);
    setIsHistoryOpen(false);
    setActivePlaylistRun(null);
    setPlaylistSummary(null);
    playlistRunRef.current = null;
    engineRef.current?.setPlaylistProgress(null);
    engineRef.current?.returnToTitle();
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
      if (isSettingsOpen || isPlaylistOpen || isHistoryOpen) {
        if (e.code === 'Escape') {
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
      } else if (mode === 'result' && (e.code === 'Enter' || e.code === 'Space')) {
        if (playlistRunRef.current && playlistRunRef.current.index + 1 < playlistRunRef.current.queue.length) {
          e.preventDefault();
          advancePlaylistIfPossible(true);
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [mode, isSettingsOpen, isPlaylistOpen, isHistoryOpen, handleStart, advancePlaylistIfPossible]);

  const clScale = resolveClFovScale(settings);
  const hipFov = computeHipFov(clScale);
  const eDpi = computeEdpi(settings.dpi, settings.hipSens);
  const cmPer360 = computeCmPer360(settings.dpi, settings.hipSens);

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
      />

      {/* Title Screen Overlay (Live 3D arena immediately visible, center horizon unobstructed) */}
      {mode === 'title' && !isSettingsOpen && !isPlaylistOpen && !isHistoryOpen && (
        <div className="pointer-events-none fixed inset-0 z-20 flex flex-col items-center justify-between px-6 py-4">
          {/* Minimal Top Wordmark & Quick Spec Readout */}
          <div className="flex w-full max-w-5xl items-center justify-between">
            <h1 className="font-display text-2xl font-bold tracking-wider text-white">
              APEX AIM LAB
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
            </div>
          </div>

          {/* Compact Lower Launch Dock (keeps center 3D target completely visible) */}
          <div className="flex w-full max-w-3xl flex-col items-center gap-2">
            <div className="pointer-events-auto w-full rounded-lg border border-white/12 bg-[#101319]/92 p-3.5 shadow-2xl">
              {/* All 5 Categories (6 Preset Scenarios + Custom) */}
              <div
                className="grid grid-cols-2 gap-1.5 sm:grid-cols-3"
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
                        <span className="truncate text-xs font-bold leading-tight">{sc.name}</span>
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

              {/* Active Scenario Summary */}
              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-2">
                <p className="text-[11px] leading-snug text-slate-300">
                  {activeResolved.scenario.description}
                </p>
              </div>

              {/* Primary Actions */}
              <div className="mt-2.5 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-start="true"
                  onClick={handleStart}
                  className="flex flex-1 items-center justify-center gap-2 rounded bg-[#ff3b5c] px-5 py-2 text-sm font-bold text-white transition-colors hover:bg-[#ff5270] focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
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
            </div>

            {/* Quiet Bottom Control Hint */}
            <div className="text-[11px] text-slate-400">
              {settings.pad.inputDeviceMode === 'pad' && !padConnected
                ? 'コントローラーの任意ボタンを押して接続してください（PADモードは Pointer Lock 不要）'
                : activeDevice === 'pad'
                  ? `${settings.pad.swapTriggersBumpers ? 'R1/RB' : 'R2/RT'} 射撃・開始 · ${settings.pad.swapTriggersBumpers ? 'L1/LB' : 'L2/LT'} ADS · Lスティック 移動 · △/Y 即リトライ`
                  : `左クリック 射撃 · 右クリック ADS (${settings.activeScope.toUpperCase()}) · WASD/Space/Ctrl 移動 · R 即リトライ`}
            </div>
          </div>
        </div>
      )}

      {/* Pause Modal Overlay */}
      {mode === 'paused' && !isSettingsOpen && !isPlaylistOpen && !isHistoryOpen && (
        <div
          className="fixed inset-0 z-20 flex items-center justify-center bg-black/62 p-4"
          role="dialog"
          aria-modal="true"
          aria-label="ポーズ"
        >
          <div className="w-full max-w-sm rounded-lg border border-white/12 bg-[#12161d] p-5 text-center shadow-2xl">
            <h2 className="font-display text-3xl font-bold tracking-wide text-white">
              ポーズ
            </h2>
            <p className="mt-1 text-xs text-slate-400">
              {activeResolved.scenario.name} · R キーで即リトライ
            </p>
            <div className="mt-5 flex flex-col gap-2">
              <button
                type="button"
                onClick={handleResume}
                className="flex items-center justify-center gap-2 rounded bg-[#ff3b5c] px-4 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#ff5270]"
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
                即リトライ (R)
              </button>
              <button
                type="button"
                onClick={() => setIsHistoryOpen(true)}
                className="flex items-center justify-center gap-2 rounded border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
              >
                <BarChart3 className="h-3.5 w-3.5" />
                履歴・診断分析
              </button>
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
                種目選択へ戻る
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Detailed Results Diagnostic Dashboard */}
      {mode === 'result' && result && !isSettingsOpen && !isPlaylistOpen && !isHistoryOpen && (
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

      {/* Settings Modal */}
      {isSettingsOpen && (
        <SettingsModal
          settings={settings}
          customAssets={customAssets}
          onChange={handleSettingsChange}
          onSaveCrosshairImage={handleSaveCrosshairImage}
          onSaveCustomSound={handleSaveCustomSound}
          onTestSound={handleTestSound}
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
