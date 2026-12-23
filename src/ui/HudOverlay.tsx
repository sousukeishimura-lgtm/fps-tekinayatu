import { useEffect, useRef } from 'react';
import {
  Camera,
  Pause,
  RotateCcw,
  Settings,
  Shield,
  Syringe,
  Trash2,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import type { ScenarioProfile } from '../types/profiles';
import type { GameStateMode } from '../types/scenario';
import type { AppSettings } from '../types/settings';
import {
  ARMOR_TIER_COLORS,
  DUEL_DIFFICULTY_LABELS,
  type AppPlayMode,
  type DuelConfig,
} from '../types/duel';
import {
  BUILD_WEAPONS,
  formatKeyCodeLabel,
  type BuildConfig,
} from '../types/build';
import { DAMAGE_NUMBER_POOL_SIZE } from '../engine/DuelDirector';
import type { BuildHudRefs, DuelHudRefs, HudRefs } from '../engine/GameEngine';

interface HudOverlayProps {
  mode: GameStateMode;
  playMode: AppPlayMode;
  duelConfig: DuelConfig;
  buildConfig: BuildConfig;
  scenario: ScenarioProfile;
  settings: AppSettings;
  customCrosshairImageUrl?: string | null;
  onBindRefs: (refs: HudRefs | null) => void;
  onPause: () => void;
  onRetry: () => void;
  onOpenSettings: () => void;
  onToggleAudioMute: () => void;
  onQuickToggleBallistics: () => void;
  onQuickToggleRecoil: () => void;
  onToggleBuildCamera?: () => void;
  onClearFreebuild?: () => void;
}

const HEAL_RING_RADIUS = 24;
const HEAL_RING_CIRCUMFERENCE = 2 * Math.PI * HEAL_RING_RADIUS;
const DAMAGE_INDICES = Array.from({ length: DAMAGE_NUMBER_POOL_SIZE }, (_, i) => i);
const SHIELD_CELL_INDICES = [0, 1, 2, 3, 4];

export function HudOverlay({
  mode,
  playMode,
  duelConfig,
  buildConfig,
  scenario,
  settings,
  customCrosshairImageUrl,
  onBindRefs,
  onPause,
  onRetry,
  onOpenSettings,
  onToggleAudioMute,
  onQuickToggleBallistics,
  onQuickToggleRecoil,
  onToggleBuildCamera,
  onClearFreebuild,
}: HudOverlayProps) {
  const timerRef = useRef<HTMLDivElement | null>(null);
  const scoreRef = useRef<HTMLSpanElement | null>(null);
  const accuracyRef = useRef<HTMLSpanElement | null>(null);
  const killsRef = useRef<HTMLSpanElement | null>(null);
  const fpsRef = useRef<HTMLSpanElement | null>(null);
  const frameTimeRef = useRef<HTMLSpanElement | null>(null);
  const adsBadgeRef = useRef<HTMLSpanElement | null>(null);
  const scopeLabelRef = useRef<HTMLSpanElement | null>(null);
  const inputBadgeRef = useRef<HTMLSpanElement | null>(null);
  const controlHintRef = useRef<HTMLSpanElement | null>(null);
  const rsIndicatorRef = useRef<HTMLSpanElement | null>(null);
  const aaIndicatorRef = useRef<HTMLSpanElement | null>(null);
  const ammoRef = useRef<HTMLSpanElement | null>(null);
  const countdownRef = useRef<HTMLDivElement | null>(null);
  const crosshairRootRef = useRef<HTMLDivElement | null>(null);
  const hitmarkerRootRef = useRef<HTMLDivElement | null>(null);

  const chPart0Ref = useRef<HTMLDivElement | null>(null);
  const chPart1Ref = useRef<HTMLDivElement | null>(null);
  const chPart2Ref = useRef<HTMLDivElement | null>(null);
  const chPart3Ref = useRef<HTMLDivElement | null>(null);
  const chPart4Ref = useRef<HTMLDivElement | null>(null);
  const customCrosshairImgRef = useRef<HTMLDivElement | null>(null);
  const customCrosshairTintRef = useRef<HTMLDivElement | null>(null);

  const hmPart0Ref = useRef<HTMLDivElement | null>(null);
  const hmPart1Ref = useRef<HTMLDivElement | null>(null);
  const hmPart2Ref = useRef<HTMLDivElement | null>(null);
  const hmPart3Ref = useRef<HTMLDivElement | null>(null);

  const devMetricsRootRef = useRef<HTMLDivElement | null>(null);
  const devFpsRef = useRef<HTMLSpanElement | null>(null);
  const devFrameMsRef = useRef<HTMLSpanElement | null>(null);
  const devOnePctLowRef = useRef<HTMLSpanElement | null>(null);
  const devDrawCallsRef = useRef<HTMLSpanElement | null>(null);
  const devTrianglesRef = useRef<HTMLSpanElement | null>(null);
  const devGeometriesRef = useRef<HTMLSpanElement | null>(null);
  const devTexturesRef = useRef<HTMLSpanElement | null>(null);
  const devInputRef = useRef<HTMLSpanElement | null>(null);
  const devAaRef = useRef<HTMLSpanElement | null>(null);
  const devRsRef = useRef<HTMLSpanElement | null>(null);

  // Duel Mode DOM refs (zero-GC direct mutation from GameEngine rAF loop)
  const duelPlayerScoreRef = useRef<HTMLSpanElement | null>(null);
  const duelBotScoreRef = useRef<HTMLSpanElement | null>(null);
  const duelRoundLabelRef = useRef<HTMLSpanElement | null>(null);
  const duelRoundTimerRef = useRef<HTMLSpanElement | null>(null);
  const duelBotStatusRef = useRef<HTMLSpanElement | null>(null);
  const duelBotShieldFillRef = useRef<HTMLDivElement | null>(null);

  const shieldCellRefs = useRef<(HTMLDivElement | null)[]>([null, null, null, null, null]);
  const duelShieldValueRef = useRef<HTMLSpanElement | null>(null);
  const duelHpBarRef = useRef<HTMLDivElement | null>(null);
  const duelHpValueRef = useRef<HTMLSpanElement | null>(null);
  const duelBatteryCountRef = useRef<HTMLSpanElement | null>(null);
  const duelSyringeCountRef = useRef<HTMLSpanElement | null>(null);
  const duelPlayerCrackOverlayRef = useRef<HTMLDivElement | null>(null);

  const duelSlot0RootRef = useRef<HTMLDivElement | null>(null);
  const duelSlot0NameRef = useRef<HTMLSpanElement | null>(null);
  const duelSlot0ScopeRef = useRef<HTMLSpanElement | null>(null);
  const duelSlot0AmmoRef = useRef<HTMLSpanElement | null>(null);
  const duelSlot1RootRef = useRef<HTMLDivElement | null>(null);
  const duelSlot1NameRef = useRef<HTMLSpanElement | null>(null);
  const duelSlot1ScopeRef = useRef<HTMLSpanElement | null>(null);
  const duelSlot1AmmoRef = useRef<HTMLSpanElement | null>(null);
  const duelActiveAmmoBigRef = useRef<HTMLSpanElement | null>(null);
  const duelActiveAmmoMaxRef = useRef<HTMLSpanElement | null>(null);
  const duelReloadBarWrapRef = useRef<HTMLDivElement | null>(null);
  const duelReloadBarFillRef = useRef<HTMLDivElement | null>(null);
  const duelReloadLabelRef = useRef<HTMLSpanElement | null>(null);

  const duelHitArcRootRef = useRef<HTMLDivElement | null>(null);
  const duelHealRingWrapRef = useRef<HTMLDivElement | null>(null);
  const duelHealRingFillRef = useRef<SVGCircleElement | null>(null);
  const duelHealLabelRef = useRef<HTMLSpanElement | null>(null);
  const duelHealTimeRef = useRef<HTMLSpanElement | null>(null);
  const duelEnemyCrackBadgeRef = useRef<HTMLDivElement | null>(null);
  const duelSlideBarWrapRef = useRef<HTMLDivElement | null>(null);
  const duelSlideBarFillRef = useRef<HTMLDivElement | null>(null);
  const duelRoundBannerWrapRef = useRef<HTMLDivElement | null>(null);
  const duelRoundBannerTitleRef = useRef<HTMLDivElement | null>(null);
  const duelRoundBannerSubRef = useRef<HTMLDivElement | null>(null);
  const damageNodeRefs = useRef<(HTMLDivElement | null)[]>(
    Array.from({ length: DAMAGE_NUMBER_POOL_SIZE }, () => null),
  );

  // Build Mode DOM refs (zero-GC direct mutation from GameEngine rAF loop)
  const buildPlayerScoreRef = useRef<HTMLSpanElement | null>(null);
  const buildBotScoreRef = useRef<HTMLSpanElement | null>(null);
  const buildRoundLabelRef = useRef<HTMLSpanElement | null>(null);
  const buildRoundTimerRef = useRef<HTMLSpanElement | null>(null);
  const buildBotStatusRef = useRef<HTMLSpanElement | null>(null);
  const buildBotShieldFillRef = useRef<HTMLDivElement | null>(null);
  const buildFreePiecesRef = useRef<HTMLSpanElement | null>(null);
  const buildFreeEditsRef = useRef<HTMLSpanElement | null>(null);
  const buildFreeAvgEditRef = useRef<HTMLSpanElement | null>(null);
  const buildCameraBadgeRef = useRef<HTMLSpanElement | null>(null);
  const buildShieldBarRef = useRef<HTMLDivElement | null>(null);
  const buildShieldValueRef = useRef<HTMLSpanElement | null>(null);
  const buildHpBarRef = useRef<HTMLDivElement | null>(null);
  const buildHpValueRef = useRef<HTMLSpanElement | null>(null);
  const buildPlayerCrackOverlayRef = useRef<HTMLDivElement | null>(null);
  const buildHitArcRootRef = useRef<HTMLDivElement | null>(null);
  const buildEnemyCrackBadgeRef = useRef<HTMLDivElement | null>(null);
  const buildRoundBannerWrapRef = useRef<HTMLDivElement | null>(null);
  const buildRoundBannerTitleRef = useRef<HTMLDivElement | null>(null);
  const buildRoundBannerSubRef = useRef<HTMLDivElement | null>(null);
  const buildEditPromptWrapRef = useRef<HTMLDivElement | null>(null);
  const buildEditPromptTextRef = useRef<HTMLSpanElement | null>(null);
  const buildPieceHpWrapRef = useRef<HTMLDivElement | null>(null);
  const buildPieceHpFillRef = useRef<HTMLDivElement | null>(null);
  const buildPieceHpTextRef = useRef<HTMLSpanElement | null>(null);
  const buildReloadBarWrapRef = useRef<HTMLDivElement | null>(null);
  const buildReloadBarFillRef = useRef<HTMLDivElement | null>(null);
  const buildReloadLabelRef = useRef<HTMLSpanElement | null>(null);
  const buildActiveAmmoBigRef = useRef<HTMLSpanElement | null>(null);
  const buildActiveAmmoMaxRef = useRef<HTMLSpanElement | null>(null);
  const buildSlotRefs = useRef<(HTMLDivElement | null)[]>([null, null, null, null]);
  const buildWeaponSlotRefs = useRef<(HTMLDivElement | null)[]>([null, null, null]);
  const buildWeaponAmmoRefs = useRef<(HTMLSpanElement | null)[]>([null, null, null]);
  const buildDamageNodeRefs = useRef<(HTMLDivElement | null)[]>(
    Array.from({ length: DAMAGE_NUMBER_POOL_SIZE }, () => null),
  );

  const ch = settings.crosshair;
  const usingCustomImg = Boolean(ch.useCustomImage && customCrosshairImageUrl);
  const showCrosshair = mode === 'playing' || mode === 'countdown';
  const showStats = mode === 'playing' || mode === 'countdown' || mode === 'paused';
  const isDuel = playMode === 'duel';
  const isBuild = playMode === 'build';
  const isTrainer = playMode === 'trainer';
  const isBoxFight = buildConfig.subMode === 'boxfight';

  useEffect(() => {
    const duelRefs: DuelHudRefs | null =
      isDuel && showStats
        ? {
            playerScore: duelPlayerScoreRef.current,
            botScore: duelBotScoreRef.current,
            roundLabel: duelRoundLabelRef.current,
            roundTimer: duelRoundTimerRef.current,
            botStatus: duelBotStatusRef.current,
            botShieldFill: duelBotShieldFillRef.current,
            shieldCells: shieldCellRefs.current,
            shieldValue: duelShieldValueRef.current,
            hpBar: duelHpBarRef.current,
            hpValue: duelHpValueRef.current,
            batteryCount: duelBatteryCountRef.current,
            syringeCount: duelSyringeCountRef.current,
            playerCrackOverlay: duelPlayerCrackOverlayRef.current,
            slot0Root: duelSlot0RootRef.current,
            slot0Name: duelSlot0NameRef.current,
            slot0Scope: duelSlot0ScopeRef.current,
            slot0Ammo: duelSlot0AmmoRef.current,
            slot1Root: duelSlot1RootRef.current,
            slot1Name: duelSlot1NameRef.current,
            slot1Scope: duelSlot1ScopeRef.current,
            slot1Ammo: duelSlot1AmmoRef.current,
            activeAmmoBig: duelActiveAmmoBigRef.current,
            activeAmmoMax: duelActiveAmmoMaxRef.current,
            reloadBarWrap: duelReloadBarWrapRef.current,
            reloadBarFill: duelReloadBarFillRef.current,
            reloadLabel: duelReloadLabelRef.current,
            hitArcRoot: duelHitArcRootRef.current,
            healRingWrap: duelHealRingWrapRef.current,
            healRingFill: duelHealRingFillRef.current,
            healLabel: duelHealLabelRef.current,
            healTime: duelHealTimeRef.current,
            enemyCrackBadge: duelEnemyCrackBadgeRef.current,
            slideBarWrap: duelSlideBarWrapRef.current,
            slideBarFill: duelSlideBarFillRef.current,
            roundBannerWrap: duelRoundBannerWrapRef.current,
            roundBannerTitle: duelRoundBannerTitleRef.current,
            roundBannerSub: duelRoundBannerSubRef.current,
            damageNodes: damageNodeRefs.current,
          }
        : null;

    const buildRefs: BuildHudRefs | null =
      isBuild && showStats
        ? {
            playerScore: buildPlayerScoreRef.current,
            botScore: buildBotScoreRef.current,
            roundLabel: buildRoundLabelRef.current,
            roundTimer: buildRoundTimerRef.current,
            botStatus: buildBotStatusRef.current,
            botShieldFill: buildBotShieldFillRef.current,
            freebuildPieces: buildFreePiecesRef.current,
            freebuildEdits: buildFreeEditsRef.current,
            freebuildAvgEdit: buildFreeAvgEditRef.current,
            cameraBadge: buildCameraBadgeRef.current,
            shieldBar: buildShieldBarRef.current,
            shieldValue: buildShieldValueRef.current,
            hpBar: buildHpBarRef.current,
            hpValue: buildHpValueRef.current,
            playerCrackOverlay: buildPlayerCrackOverlayRef.current,
            hitArcRoot: buildHitArcRootRef.current,
            enemyCrackBadge: buildEnemyCrackBadgeRef.current,
            roundBannerWrap: buildRoundBannerWrapRef.current,
            roundBannerTitle: buildRoundBannerTitleRef.current,
            roundBannerSub: buildRoundBannerSubRef.current,
            editPromptWrap: buildEditPromptWrapRef.current,
            editPromptText: buildEditPromptTextRef.current,
            pieceHpWrap: buildPieceHpWrapRef.current,
            pieceHpFill: buildPieceHpFillRef.current,
            pieceHpText: buildPieceHpTextRef.current,
            reloadBarWrap: buildReloadBarWrapRef.current,
            reloadBarFill: buildReloadBarFillRef.current,
            reloadLabel: buildReloadLabelRef.current,
            activeAmmoBig: buildActiveAmmoBigRef.current,
            activeAmmoMax: buildActiveAmmoMaxRef.current,
            buildSlots: buildSlotRefs.current,
            weaponSlots: buildWeaponSlotRefs.current,
            weaponAmmoTexts: buildWeaponAmmoRefs.current,
            damageNodes: buildDamageNodeRefs.current,
          }
        : null;

    onBindRefs({
      timer: timerRef.current,
      score: scoreRef.current,
      accuracy: accuracyRef.current,
      kills: killsRef.current,
      fps: fpsRef.current,
      frameTime: frameTimeRef.current,
      adsBadge: adsBadgeRef.current,
      scopeLabel: scopeLabelRef.current,
      inputBadge: inputBadgeRef.current,
      controlHint: controlHintRef.current,
      rsIndicator: rsIndicatorRef.current,
      aaIndicator: aaIndicatorRef.current,
      ammo: ammoRef.current,
      countdown: countdownRef.current,
      crosshairRoot: crosshairRootRef.current,
      crosshairParts: [
        chPart0Ref.current,
        chPart1Ref.current,
        chPart2Ref.current,
        chPart3Ref.current,
        chPart4Ref.current,
      ],
      customCrosshairImg: customCrosshairImgRef.current,
      customCrosshairTint: customCrosshairTintRef.current,
      hitmarkerRoot: hitmarkerRootRef.current,
      hitmarkerParts: [
        hmPart0Ref.current,
        hmPart1Ref.current,
        hmPart2Ref.current,
        hmPart3Ref.current,
      ],
      devMetricsRoot: devMetricsRootRef.current,
      devFps: devFpsRef.current,
      devFrameMs: devFrameMsRef.current,
      devOnePctLow: devOnePctLowRef.current,
      devDrawCalls: devDrawCallsRef.current,
      devTriangles: devTrianglesRef.current,
      devGeometries: devGeometriesRef.current,
      devTextures: devTexturesRef.current,
      devInput: devInputRef.current,
      devAa: devAaRef.current,
      devRs: devRsRef.current,
      duel: duelRefs,
      build: buildRefs,
    });
    return () => onBindRefs(null);
  }, [
    onBindRefs,
    isDuel,
    isBuild,
    isBoxFight,
    showStats,
    showCrosshair,
    usingCustomImg,
    settings.crosshair.shape,
    settings.visual.showFps,
    settings.visual.showFrameTime,
    settings.visual.showDevMetrics,
  ]);

  const textShadow = '0 1px 4px rgba(0, 0, 0, 0.85)';
  const armorColor = ARMOR_TIER_COLORS[duelConfig.armorTier];

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* Player Shield Crack Screen-Edge Flash (zero blur, pure opacity mutation) */}
      {isDuel && showStats && (
        <div
          ref={duelPlayerCrackOverlayRef}
          className="pointer-events-none fixed inset-0"
          style={{
            opacity: 0,
            boxShadow: `inset 0 0 90px 16px ${armorColor}, inset 0 0 32px 6px rgba(255, 59, 92, 0.85)`,
          }}
        />
      )}
      {isBuild && showStats && (
        <div
          ref={buildPlayerCrackOverlayRef}
          className="pointer-events-none fixed inset-0"
          style={{
            opacity: 0,
            boxShadow:
              'inset 0 0 90px 16px #38bdf8, inset 0 0 32px 6px rgba(255, 59, 92, 0.85)',
          }}
        />
      )}

      {/* Top-Left: Lightweight Performance Readout */}
      {showStats && (settings.visual.showFps || settings.visual.showFrameTime) && (
        <div
          className="absolute top-3.5 left-4 flex items-center gap-3 font-mono text-xs tabular text-slate-300/90"
          style={{ textShadow }}
        >
          {settings.visual.showFps && (
            <span>
              <span ref={fpsRef} className="font-semibold text-white">
                0
              </span>{' '}
              FPS
            </span>
          )}
          {settings.visual.showFrameTime && (
            <span ref={frameTimeRef} className="text-slate-400">
              0.0 ms
            </span>
          )}
        </div>
      )}

      {/* Bottom-Left: Engine Diagnostics Overlay (shifted up in Duel/Build mode to clear Shield/HP bar) */}
      {showStats && settings.visual.showDevMetrics && (
        <div
          ref={devMetricsRootRef}
          data-testid="dev-metrics-overlay"
          className={`surface-hud absolute ${
            isDuel || isBuild ? 'bottom-36' : 'bottom-3'
          } left-4 grid grid-cols-2 gap-x-4 gap-y-0.5 rounded px-2.5 py-2 font-mono text-[10px] leading-tight tabular text-slate-300`}
        >
          <span className="text-slate-500">FPS</span>
          <span ref={devFpsRef} className="text-right font-semibold text-white">
            0
          </span>
          <span className="text-slate-500">Frame</span>
          <span ref={devFrameMsRef} className="text-right text-slate-200">
            0.0ms
          </span>
          <span className="text-slate-500">1% Low</span>
          <span ref={devOnePctLowRef} className="text-right text-amber-300">
            0.0ms
          </span>
          <span className="text-slate-500">Draw Calls</span>
          <span ref={devDrawCallsRef} className="text-right text-slate-200">
            0
          </span>
          <span className="text-slate-500">Triangles</span>
          <span ref={devTrianglesRef} className="text-right text-slate-200">
            0
          </span>
          <span className="text-slate-500">Geometries</span>
          <span ref={devGeometriesRef} data-testid="dev-geometries" className="text-right text-emerald-300">
            0
          </span>
          <span className="text-slate-500">Textures</span>
          <span ref={devTexturesRef} className="text-right text-slate-200">
            0
          </span>
          <span className="text-slate-500">Input</span>
          <span ref={devInputRef} className="text-right font-semibold text-white">
            MOUSE
          </span>
          <span className="text-slate-500">AA Active</span>
          <span ref={devAaRef} className="text-right text-sky-300">
            OFF
          </span>
          <span className="text-slate-500">Smoothing</span>
          <span ref={devRsRef} className="text-right text-emerald-300">
            OFF
          </span>
        </div>
      )}

      {/* Top-Center: Aim Trainer Metrics */}
      {showStats && isTrainer && (
        <div
          className="absolute top-3 left-1/2 flex -translate-x-1/2 flex-col items-center"
          style={{ textShadow }}
        >
          <div className="flex items-center gap-7">
            <div className="flex min-w-[60px] flex-col items-end">
              <span className="text-[10px] font-medium tracking-wider text-slate-400">
                スコア
              </span>
              <span
                ref={scoreRef}
                data-testid="hud-score"
                className="font-display text-2xl font-bold leading-none tabular text-white"
              >
                0
              </span>
            </div>

            <div
              ref={timerRef}
              data-testid="hud-timer"
              className="min-w-[84px] text-center font-display text-5xl font-bold leading-none tabular text-white"
            >
              {settings.durationSec.toFixed(1)}
            </div>

            <div className="flex items-center gap-5">
              <div className="flex min-w-[58px] flex-col items-start">
                <span className="text-[10px] font-medium tracking-wider text-slate-400">
                  命中率
                </span>
                <span
                  ref={accuracyRef}
                  data-testid="hud-accuracy"
                  className="font-display text-2xl font-bold leading-none tabular text-white"
                >
                  0.0%
                </span>
              </div>
              <div className="flex flex-col items-start">
                <span className="text-[10px] font-medium tracking-wider text-slate-400">
                  撃破
                </span>
                <span
                  ref={killsRef}
                  data-testid="hud-kills"
                  className="font-display text-2xl font-bold leading-none tabular text-white"
                >
                  0
                </span>
              </div>
            </div>
          </div>
          <div className="mt-1 text-[11px] font-medium tracking-wide text-slate-400/90">
            {scenario.name}
          </div>
        </div>
      )}

      {/* Top-Center: 1v1 Duel Round Scoreboard & Enemy Status */}
      {showStats && isDuel && (
        <div
          data-testid="duel-scoreboard"
          className="absolute top-3 left-1/2 flex -translate-x-1/2 flex-col items-center"
          style={{ textShadow }}
        >
          <div className="surface-hud flex items-center gap-4 rounded px-4 py-1.5">
            <div className="flex items-baseline gap-2">
              <span className="text-[10px] font-bold tracking-widest text-emerald-400">YOU</span>
              <span
                ref={duelPlayerScoreRef}
                data-testid="duel-player-score"
                className="font-display text-3xl font-bold leading-none tabular text-white"
              >
                0
              </span>
            </div>

            <div className="flex flex-col items-center border-x border-white/10 px-4">
              <span
                ref={duelRoundTimerRef}
                className="font-mono text-sm font-bold leading-none tabular text-white"
              >
                0:00
              </span>
              <span
                ref={duelRoundLabelRef}
                className="mt-0.5 whitespace-nowrap font-mono text-[10px] tracking-wide text-slate-400"
              >
                ROUND 1 · {DUEL_DIFFICULTY_LABELS[duelConfig.difficulty]}
              </span>
            </div>

            <div className="flex items-baseline gap-2">
              <span
                ref={duelBotScoreRef}
                data-testid="duel-bot-score"
                className="font-display text-3xl font-bold leading-none tabular text-white"
              >
                0
              </span>
              <span className="text-[10px] font-bold tracking-widest text-[#ff3b5c]">BOT</span>
            </div>
          </div>

          {/* Compact Enemy Shield Telemetry Strip */}
          <div className="mt-1.5 flex items-center gap-2">
            <span
              ref={duelBotStatusRef}
              className="font-mono text-[10px] font-semibold tracking-wider text-slate-300"
            >
              BOT SHD
            </span>
            <div className="h-1.5 w-24 overflow-hidden bg-white/15">
              <div
                ref={duelBotShieldFillRef}
                className="h-full"
                style={{ width: '100%', backgroundColor: armorColor }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Top-Center: Build Mode Scoreboard (Box Fight 1v1) or Freebuild Telemetry */}
      {showStats && isBuild && (
        <div
          data-testid="build-top-hud"
          className="absolute top-3 left-1/2 flex -translate-x-1/2 flex-col items-center"
          style={{ textShadow }}
        >
          {isBoxFight ? (
            <>
              <div className="surface-hud flex items-center gap-4 rounded px-4 py-1.5">
                <div className="flex items-baseline gap-2">
                  <span className="text-[10px] font-bold tracking-widest text-emerald-400">
                    YOU
                  </span>
                  <span
                    ref={buildPlayerScoreRef}
                    data-testid="build-player-score"
                    className="font-display text-3xl font-bold leading-none tabular text-white"
                  >
                    0
                  </span>
                </div>

                <div className="flex flex-col items-center border-x border-white/10 px-4">
                  <span
                    ref={buildRoundTimerRef}
                    className="font-mono text-sm font-bold leading-none tabular text-white"
                  >
                    0:00
                  </span>
                  <span
                    ref={buildRoundLabelRef}
                    className="mt-0.5 whitespace-nowrap font-mono text-[10px] tracking-wide text-slate-400"
                  >
                    BOX FIGHT R1 · {DUEL_DIFFICULTY_LABELS[buildConfig.difficulty]}
                  </span>
                </div>

                <div className="flex items-baseline gap-2">
                  <span
                    ref={buildBotScoreRef}
                    data-testid="build-bot-score"
                    className="font-display text-3xl font-bold leading-none tabular text-white"
                  >
                    0
                  </span>
                  <span className="text-[10px] font-bold tracking-widest text-[#ff3b5c]">
                    BOT
                  </span>
                </div>
              </div>

              <div className="mt-1.5 flex items-center gap-2">
                <span
                  ref={buildBotStatusRef}
                  className="font-mono text-[10px] font-semibold tracking-wider text-sky-300"
                >
                  BOT 100 SHD
                </span>
                <div className="h-1.5 w-24 overflow-hidden bg-white/15">
                  <div
                    ref={buildBotShieldFillRef}
                    className="h-full bg-[#38bdf8]"
                    style={{ width: '100%' }}
                  />
                </div>
              </div>
            </>
          ) : (
            <div className="surface-hud flex items-center gap-5 rounded px-5 py-1.5">
              <div className="flex flex-col items-center">
                <span className="text-[9px] font-semibold tracking-wider text-slate-400">
                  建築
                </span>
                <span
                  ref={buildFreePiecesRef}
                  data-testid="build-free-pieces"
                  className="font-display text-2xl font-bold leading-none tabular text-[#38bdf8]"
                >
                  0
                </span>
              </div>
              <div className="flex flex-col items-center border-x border-white/10 px-5">
                <span className="text-[9px] font-semibold tracking-wider text-slate-400">
                  編集完了
                </span>
                <span
                  ref={buildFreeEditsRef}
                  data-testid="build-free-edits"
                  className="font-display text-2xl font-bold leading-none tabular text-white"
                >
                  0
                </span>
              </div>
              <div className="flex flex-col items-center">
                <span className="text-[9px] font-semibold tracking-wider text-slate-400">
                  平均編集
                </span>
                <span
                  ref={buildFreeAvgEditRef}
                  className="font-display text-2xl font-bold leading-none tabular text-amber-300"
                >
                  --
                </span>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Top-Right: Compact utility & quick combat override toggles */}
      {showStats && (
        <div className="pointer-events-auto absolute top-3 right-4 flex items-center gap-1.5">
          {isTrainer && (
            <>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onQuickToggleBallistics();
                }}
                title="弾道切替 (種目/ヒットスキャン/実体弾)"
                className={`h-8 rounded border px-2 font-mono text-[10px] font-semibold transition-colors ${
                  settings.combat.ballistics === 'projectile'
                    ? 'border-[#ff3b5c] bg-[#ff3b5c]/20 text-white'
                    : 'border-white/10 bg-[#12161e]/85 text-slate-300 hover:text-white'
                }`}
              >
                {settings.combat.ballistics === 'projectile'
                  ? 'PROJ'
                  : settings.combat.ballistics === 'hitscan'
                    ? 'HS'
                    : 'AUTO'}
              </button>
              <button
                type="button"
                tabIndex={-1}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onQuickToggleRecoil();
                }}
                title="リコイル切替 (種目/ON/OFF)"
                className={`h-8 rounded border px-2 font-mono text-[10px] font-semibold transition-colors ${
                  settings.combat.recoil === 'on'
                    ? 'border-[#ff3b5c] bg-[#ff3b5c]/20 text-white'
                    : 'border-white/10 bg-[#12161e]/85 text-slate-300 hover:text-white'
                }`}
              >
                {settings.combat.recoil === 'on'
                  ? 'RC ON'
                  : settings.combat.recoil === 'off'
                    ? 'RC OFF'
                    : 'RC'}
              </button>
            </>
          )}
          {isBuild && onToggleBuildCamera && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onToggleBuildCamera();
              }}
              title={`カメラ視点切替 TPS/FPS (${formatKeyCodeLabel(buildConfig.keybinds.toggleCamera)})`}
              className="flex h-8 items-center gap-1 rounded border border-[#38bdf8]/40 bg-[#12161e]/85 px-2 font-mono text-[10px] font-semibold text-sky-300 transition-colors hover:border-[#38bdf8] hover:text-white"
            >
              <Camera className="h-3.5 w-3.5" />
              <span>{buildConfig.cameraView.toUpperCase()}</span>
            </button>
          )}
          {isBuild && !isBoxFight && onClearFreebuild && (
            <button
              type="button"
              tabIndex={-1}
              onClick={(e) => {
                e.currentTarget.blur();
                onClearFreebuild();
              }}
              title={`建築を全消去 (${formatKeyCodeLabel(buildConfig.keybinds.clearBuilds)})`}
              className="flex h-8 w-8 items-center justify-center rounded border border-white/10 bg-[#12161e]/85 text-slate-300 transition-colors hover:border-white/25 hover:text-white"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          )}
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onToggleAudioMute();
            }}
            aria-label={settings.audio.masterVolume > 0 ? 'サウンドをミュート' : 'サウンドをオン'}
            title={settings.audio.masterVolume > 0 ? 'サウンド ON (クリックでミュート)' : 'サウンド ミュート中 (クリックでON)'}
            className={`flex h-8 w-8 items-center justify-center rounded border transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ff3b5c] ${
              settings.audio.masterVolume > 0
                ? 'border-white/10 bg-[#12161e]/85 text-slate-300 hover:border-white/25 hover:text-white'
                : 'border-[#ff3b5c]/60 bg-[#ff3b5c]/15 text-[#ff5270]'
            }`}
          >
            {settings.audio.masterVolume > 0 ? (
              <Volume2 className="h-3.5 w-3.5" />
            ) : (
              <VolumeX className="h-3.5 w-3.5" />
            )}
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onRetry();
            }}
            aria-label={
              isDuel
                ? 'マッチリトライ (Backspace)'
                : isBuild
                  ? isBoxFight
                    ? 'ボックスファイトリトライ'
                    : 'アリーナリセット'
                  : '即リトライ (R)'
            }
            title={
              isDuel
                ? 'マッチリトライ (Backspace)'
                : isBuild
                  ? isBoxFight
                    ? 'ボックスファイトリトライ'
                    : 'アリーナリセット'
                  : '即リトライ (R)'
            }
            className="flex h-8 w-8 items-center justify-center rounded border border-white/10 bg-[#12161e]/85 text-slate-300 transition-colors hover:border-white/25 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ff3b5c]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onPause();
            }}
            aria-label="ポーズ (P / ESC)"
            title="ポーズ (P / ESC)"
            className="flex h-8 w-8 items-center justify-center rounded border border-white/10 bg-[#12161e]/85 text-slate-300 transition-colors hover:border-white/25 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ff3b5c]"
          >
            <Pause className="h-3.5 w-3.5" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onOpenSettings();
            }}
            aria-label="設定"
            title="設定"
            className="flex h-8 w-8 items-center justify-center rounded border border-white/10 bg-[#12161e]/85 text-slate-300 transition-colors hover:border-white/25 hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#ff3b5c]"
          >
            <Settings className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {/* Duel Mode Bottom-Left: Apex-style Segmented Evo Shield + HP + Consumables */}
      {showStats && isDuel && (
        <div
          data-testid="duel-vitals-hud"
          className="surface-hud absolute bottom-5 left-5 flex w-72 flex-col gap-1.5 rounded px-3.5 py-2.5"
        >
          {/* Evo Shield Row (up to 5 x 25-HP cells) */}
          <div className="flex items-center gap-2">
            <Shield className="h-3.5 w-3.5 shrink-0" style={{ color: armorColor }} />
            <div className="flex flex-1 gap-1">
              {SHIELD_CELL_INDICES.map((idx) => (
                <div
                  key={idx}
                  className="h-2.5 flex-1 -skew-x-12 overflow-hidden bg-white/14"
                >
                  <div
                    ref={(el) => {
                      shieldCellRefs.current[idx] = el;
                    }}
                    className="h-full"
                    style={{ width: '100%', backgroundColor: armorColor }}
                  />
                </div>
              ))}
            </div>
            <span
              ref={duelShieldValueRef}
              className="w-8 text-right font-mono text-xs font-bold tabular"
              style={{ color: armorColor }}
            >
              100
            </span>
          </div>

          {/* Flesh HP Row */}
          <div className="flex items-center gap-2">
            <span className="w-3.5 shrink-0 text-center font-mono text-[10px] font-bold text-slate-300">
              +
            </span>
            <div className="h-2.5 flex-1 -skew-x-12 overflow-hidden bg-white/14">
              <div
                ref={duelHpBarRef}
                className="h-full bg-slate-50"
                style={{ width: '100%' }}
              />
            </div>
            <span
              ref={duelHpValueRef}
              className="w-8 text-right font-mono text-xs font-bold tabular text-white"
            >
              100
            </span>
          </div>

          {/* Consumables Row: Shield Battery [4/G] & Syringe [5] */}
          <div className="mt-0.5 flex items-center justify-between border-t border-white/10 pt-1.5 font-mono text-[11px] tabular text-slate-300">
            <div className="flex items-center gap-1.5">
              <Zap className="h-3.5 w-3.5 text-sky-400" />
              <span className="text-slate-400">[4/G]</span>
              <span className="text-slate-200">バッテリー</span>
              <span ref={duelBatteryCountRef} className="font-bold text-sky-300">
                2
              </span>
            </div>
            <div className="flex items-center gap-1.5">
              <Syringe className="h-3.5 w-3.5 text-slate-200" />
              <span className="text-slate-400">[5]</span>
              <span className="text-slate-200">注射器</span>
              <span ref={duelSyringeCountRef} className="font-bold text-white">
                2
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Duel Mode Bottom-Right: Dual-Weapon Loadout & Magazine Telemetry */}
      {showStats && isDuel && (
        <div
          data-testid="duel-weapon-hud"
          className="surface-hud absolute right-5 bottom-5 flex w-64 flex-col gap-1.5 rounded px-3.5 py-2.5"
        >
          {/* Reload / Weapon Swap Progress Strip */}
          <div ref={duelReloadBarWrapRef} style={{ display: 'none' }} className="mb-0.5">
            <div className="flex items-center justify-between font-mono text-[10px] font-semibold text-amber-300">
              <span ref={duelReloadLabelRef}>リロード</span>
            </div>
            <div className="mt-0.5 h-1 w-full overflow-hidden bg-white/15">
              <div
                ref={duelReloadBarFillRef}
                className="h-full bg-amber-400"
                style={{ width: '0%' }}
              />
            </div>
          </div>

          {/* Active Big Ammo Readout */}
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-[10px] tracking-wider text-slate-400">
              [R] リロード · [Q] 切替
            </span>
            <div className="flex items-baseline gap-1 font-display tabular">
              <span
                ref={duelActiveAmmoBigRef}
                className="text-3xl font-bold leading-none text-white"
              >
                28
              </span>
              <span
                ref={duelActiveAmmoMaxRef}
                className="font-mono text-xs font-semibold text-slate-400"
              >
                / 28
              </span>
            </div>
          </div>

          {/* Slot 1 & Slot 2 Cards (with per-weapon scope tags) */}
          <div className="grid grid-cols-2 gap-1.5">
            <div
              ref={duelSlot0RootRef}
              className="flex flex-col gap-0.5 rounded border border-[#ff3b5c] bg-white/[0.04] px-2 py-1"
            >
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1">
                  <span className="font-mono text-[10px] text-slate-400">1</span>
                  <span ref={duelSlot0NameRef} className="font-mono text-[11px] font-bold text-white">
                    R-301
                  </span>
                </div>
                <span
                  ref={duelSlot0ScopeRef}
                  className="font-mono text-[9px] font-bold text-sky-300"
                >
                  2X
                </span>
              </div>
              <span ref={duelSlot0AmmoRef} className="font-mono text-[10px] tabular text-slate-300">
                28/28
              </span>
            </div>
            <div
              ref={duelSlot1RootRef}
              className="flex flex-col gap-0.5 rounded border border-white/12 bg-white/[0.03] px-2 py-1 opacity-55"
            >
              <div className="flex items-center justify-between gap-1">
                <div className="flex items-center gap-1">
                  <span className="font-mono text-[10px] text-slate-400">2</span>
                  <span ref={duelSlot1NameRef} className="font-mono text-[11px] font-bold text-white">
                    R-99
                  </span>
                </div>
                <span
                  ref={duelSlot1ScopeRef}
                  className="font-mono text-[9px] font-bold text-sky-300"
                >
                  1X
                </span>
              </div>
              <span ref={duelSlot1AmmoRef} className="font-mono text-[10px] tabular text-slate-300">
                24/24
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Duel Mode Center Radial Directional Hit Indicator Arc */}
      {showStats && isDuel && (
        <div
          ref={duelHitArcRootRef}
          className="fixed top-1/2 left-1/2 h-40 w-40"
          style={{
            opacity: 0,
            transform: 'translate(-50%, -50%) rotate(0deg)',
          }}
        >
          <svg viewBox="0 0 160 160" className="h-full w-full overflow-visible">
            <path
              d="M 46 18 A 70 70 0 0 1 114 18"
              fill="none"
              stroke="#ff3b5c"
              strokeWidth="6"
              strokeLinecap="butt"
            />
            <polygon points="80,4 73,16 87,16" fill="#ff3b5c" />
          </svg>
        </div>
      )}

      {/* Duel Mode Center-Lower Heal Channel Progress Ring */}
      {showStats && isDuel && (
        <div
          ref={duelHealRingWrapRef}
          style={{ display: 'none' }}
          className="surface-hud fixed top-[63%] left-1/2 -translate-x-1/2 -translate-y-1/2 flex-col items-center gap-1 rounded px-3.5 py-2"
        >
          <div className="relative flex h-14 w-14 items-center justify-center">
            <svg viewBox="0 0 60 60" className="h-14 w-14 -rotate-90">
              <circle
                cx="30"
                cy="30"
                r={HEAL_RING_RADIUS}
                fill="none"
                stroke="rgba(255,255,255,0.14)"
                strokeWidth="4"
              />
              <circle
                ref={duelHealRingFillRef}
                cx="30"
                cy="30"
                r={HEAL_RING_RADIUS}
                fill="none"
                stroke={armorColor}
                strokeWidth="4"
                strokeDasharray={HEAL_RING_CIRCUMFERENCE}
                strokeDashoffset={HEAL_RING_CIRCUMFERENCE}
              />
            </svg>
            <span
              ref={duelHealTimeRef}
              className="absolute font-mono text-xs font-bold tabular text-white"
            >
              5.0s
            </span>
          </div>
          <span
            ref={duelHealLabelRef}
            className="text-[11px] font-bold tracking-wide text-white"
          >
            シールドバッテリー
          </span>
          <span className="font-mono text-[9px] text-slate-400">
            射撃・ADS・武器切替でキャンセル
          </span>
        </div>
      )}

      {/* Duel Mode Enemy Armor Cracked Micro Callout */}
      {showStats && isDuel && (
        <div
          ref={duelEnemyCrackBadgeRef}
          className="fixed top-[42%] left-1/2 -translate-x-1/2 font-display text-sm font-bold tracking-[0.2em] text-amber-300"
          style={{ opacity: 0, textShadow: '0 1px 6px rgba(0,0,0,0.95)' }}
        >
          SHIELD CRACKED
        </div>
      )}

      {/* Duel Mode Slide Momentum Indicator Bar */}
      {showStats && isDuel && (
        <div
          ref={duelSlideBarWrapRef}
          style={{ display: 'none' }}
          className="fixed bottom-11 left-1/2 -translate-x-1/2 items-center gap-2 font-mono text-[10px] font-semibold tracking-wider text-sky-300"
        >
          <span>SLIDE</span>
          <div className="h-1.5 w-24 overflow-hidden bg-white/15">
            <div ref={duelSlideBarFillRef} className="h-full bg-sky-400" style={{ width: '0%' }} />
          </div>
        </div>
      )}

      {/* Duel Mode Round End Intermission Banner */}
      {showStats && isDuel && (
        <div
          ref={duelRoundBannerWrapRef}
          style={{ display: 'none' }}
          className="surface-luxe fixed top-[28%] left-1/2 -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-lg px-9 py-4"
        >
          <div
            ref={duelRoundBannerTitleRef}
            className="font-display text-5xl font-bold tracking-widest text-emerald-400"
          >
            ROUND WON
          </div>
          <div
            ref={duelRoundBannerSubRef}
            className="mt-1 font-mono text-xs tabular text-slate-300"
          >
            1 - 0 · 次のラウンド開始まで 1.5s
          </div>
        </div>
      )}

      {/* Duel Mode Pooled Floating / Stacked Damage Numbers (zero allocation) */}
      {showStats &&
        isDuel &&
        DAMAGE_INDICES.map((idx) => (
          <div
            key={idx}
            ref={(el) => {
              damageNodeRefs.current[idx] = el;
            }}
            className="pointer-events-none fixed top-0 left-0 font-display font-bold leading-none tabular"
            style={{
              display: 'none',
              textShadow: '0 2px 6px rgba(0, 0, 0, 0.95)',
              willChange: 'transform, opacity',
            }}
          />
        ))}

      {/* Build Mode Bottom-Left: 100 Shield + 100 HP + TPS/FPS Camera Badge */}
      {showStats && isBuild && (
        <div
          data-testid="build-vitals-hud"
          className="surface-hud absolute bottom-5 left-5 flex w-72 flex-col gap-1.5 rounded px-3.5 py-2.5"
        >
          <div className="flex items-center gap-2">
            <Shield className="h-3.5 w-3.5 shrink-0 text-[#38bdf8]" />
            <div className="h-2.5 flex-1 -skew-x-12 overflow-hidden bg-white/14">
              <div
                ref={buildShieldBarRef}
                className="h-full bg-[#38bdf8]"
                style={{ width: '100%' }}
              />
            </div>
            <span
              ref={buildShieldValueRef}
              className="w-8 text-right font-mono text-xs font-bold tabular text-[#38bdf8]"
            >
              100
            </span>
          </div>

          <div className="flex items-center gap-2">
            <span className="w-3.5 shrink-0 text-center font-mono text-[10px] font-bold text-emerald-300">
              +
            </span>
            <div className="h-2.5 flex-1 -skew-x-12 overflow-hidden bg-white/14">
              <div
                ref={buildHpBarRef}
                className="h-full bg-emerald-500"
                style={{ width: '100%' }}
              />
            </div>
            <span
              ref={buildHpValueRef}
              className="w-8 text-right font-mono text-xs font-bold tabular text-white"
            >
              100
            </span>
          </div>

          <div className="mt-0.5 flex items-center justify-between border-t border-white/10 pt-1.5 font-mono text-[10px] tabular text-slate-300">
            <span ref={buildCameraBadgeRef} className="font-bold text-sky-300">
              {buildConfig.cameraView.toUpperCase()} [{formatKeyCodeLabel(buildConfig.keybinds.toggleCamera)}]
            </span>
            <span className="text-slate-400">
              [{formatKeyCodeLabel(buildConfig.keybinds.edit)}] 編集 · 右クリック リセット
            </span>
          </div>
        </div>
      )}

      {/* Build Mode Bottom-Right: 4 Build Pieces + 3-Weapon Fortnite Loadout */}
      {showStats && isBuild && (
        <div
          data-testid="build-hotbar-hud"
          className="surface-hud absolute right-5 bottom-5 flex w-[320px] flex-col gap-1.5 rounded px-3.5 py-2.5"
        >
          {/* Reload Strip */}
          <div ref={buildReloadBarWrapRef} style={{ display: 'none' }} className="mb-0.5">
            <div className="flex items-center justify-between font-mono text-[10px] font-semibold text-amber-300">
              <span ref={buildReloadLabelRef}>リロード</span>
            </div>
            <div className="mt-0.5 h-1 w-full overflow-hidden bg-white/15">
              <div
                ref={buildReloadBarFillRef}
                className="h-full bg-amber-400"
                style={{ width: '0%' }}
              />
            </div>
          </div>

          {/* Active Ammo / Build Mode Indicator */}
          <div className="flex items-baseline justify-between">
            <span className="font-mono text-[10px] tracking-wider text-slate-400">
              左押しっぱなし ターボ建築 · [R] リロード
            </span>
            <div className="flex items-baseline gap-1 font-display tabular">
              <span
                ref={buildActiveAmmoBigRef}
                className="text-3xl font-bold leading-none text-white"
              >
                5
              </span>
              <span
                ref={buildActiveAmmoMaxRef}
                className="font-mono text-xs font-semibold text-slate-400"
              >
                / 5
              </span>
            </div>
          </div>

          {/* 4 Build Piece Slots (Wall / Floor / Ramp / Cone) */}
          <div className="grid grid-cols-4 gap-1">
            {(
              [
                { label: '壁', keyCode: buildConfig.keybinds.wall },
                { label: '床', keyCode: buildConfig.keybinds.floor },
                { label: '階段', keyCode: buildConfig.keybinds.ramp },
                { label: '屋根', keyCode: buildConfig.keybinds.cone },
              ] as const
            ).map((item, idx) => (
              <div
                key={item.label}
                ref={(el) => {
                  buildSlotRefs.current[idx] = el;
                }}
                className="flex flex-col items-center rounded border border-white/12 bg-white/[0.03] px-1.5 py-1 opacity-72"
              >
                <span className="font-mono text-[9px] font-bold text-[#38bdf8]">
                  {formatKeyCodeLabel(item.keyCode)}
                </span>
                <span className="text-[11px] font-bold leading-tight text-white">
                  {item.label}
                </span>
              </div>
            ))}
          </div>

          {/* 3 Weapon Slots (Pump / AR / SMG) */}
          <div className="grid grid-cols-3 gap-1">
            {(
              [
                { weapon: BUILD_WEAPONS.pump_shotgun, keyCode: buildConfig.keybinds.weapon1 },
                { weapon: BUILD_WEAPONS.fn_ar, keyCode: buildConfig.keybinds.weapon2 },
                { weapon: BUILD_WEAPONS.fn_smg, keyCode: buildConfig.keybinds.weapon3 },
              ] as const
            ).map((entry, idx) => (
              <div
                key={entry.weapon.id}
                ref={(el) => {
                  buildWeaponSlotRefs.current[idx] = el;
                }}
                className={`flex flex-col gap-0.5 rounded border px-2 py-1 ${
                  idx === 0
                    ? 'border-[#ff3b5c] bg-[#ff3b5c]/18'
                    : 'border-white/12 bg-white/[0.03] opacity-62'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="font-mono text-[9px] text-slate-400">
                    {formatKeyCodeLabel(entry.keyCode)}
                  </span>
                  <span className="font-mono text-[10px] font-bold text-white">
                    {entry.weapon.shortName}
                  </span>
                </div>
                <span
                  ref={(el) => {
                    buildWeaponAmmoRefs.current[idx] = el;
                  }}
                  className="font-mono text-[10px] tabular text-slate-300"
                >
                  {entry.weapon.magSize}/{entry.weapon.magSize}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Build Mode Contextual Edit Prompt & Aimed Piece HP Bar */}
      {showStats && isBuild && (
        <>
          <div
            ref={buildPieceHpWrapRef}
            style={{ display: 'none' }}
            className="surface-hud fixed top-[58%] left-1/2 -translate-x-1/2 items-center gap-2 rounded px-2.5 py-1"
          >
            <div className="h-1.5 w-20 overflow-hidden bg-white/15">
              <div
                ref={buildPieceHpFillRef}
                className="h-full bg-[#38bdf8]"
                style={{ width: '100%' }}
              />
            </div>
            <span
              ref={buildPieceHpTextRef}
              className="font-mono text-[10px] font-bold tabular text-white"
            >
              味方 150/150
            </span>
          </div>

          <div
            ref={buildEditPromptWrapRef}
            style={{ display: 'none' }}
            className="surface-hud fixed top-[63%] left-1/2 -translate-x-1/2 items-center gap-2 rounded border border-[#38bdf8]/40 px-3 py-1"
          >
            <span
              ref={buildEditPromptTextRef}
              className="whitespace-nowrap font-mono text-[11px] font-bold text-sky-200"
            >
              [{formatKeyCodeLabel(buildConfig.keybinds.edit)}] 建築を編集
            </span>
          </div>

          {/* Build Mode Center Radial Directional Hit Indicator Arc */}
          <div
            ref={buildHitArcRootRef}
            className="fixed top-1/2 left-1/2 h-40 w-40"
            style={{
              opacity: 0,
              transform: 'translate(-50%, -50%) rotate(0deg)',
            }}
          >
            <svg viewBox="0 0 160 160" className="h-full w-full overflow-visible">
              <path
                d="M 46 18 A 70 70 0 0 1 114 18"
                fill="none"
                stroke="#ff3b5c"
                strokeWidth="6"
                strokeLinecap="butt"
              />
              <polygon points="80,4 73,16 87,16" fill="#ff3b5c" />
            </svg>
          </div>

          {/* Build Mode Enemy Shield Cracked Micro Callout */}
          <div
            ref={buildEnemyCrackBadgeRef}
            className="fixed top-[42%] left-1/2 -translate-x-1/2 font-display text-sm font-bold tracking-[0.2em] text-sky-300"
            style={{ opacity: 0, textShadow: '0 1px 6px rgba(0,0,0,0.95)' }}
          >
            SHIELD CRACKED
          </div>

          {/* Build Mode Box Fight Round Banner */}
          <div
            ref={buildRoundBannerWrapRef}
            style={{ display: 'none' }}
            className="surface-luxe fixed top-[28%] left-1/2 -translate-x-1/2 -translate-y-1/2 flex-col items-center rounded-lg px-9 py-4"
          >
            <div
              ref={buildRoundBannerTitleRef}
              className="font-display text-5xl font-bold tracking-widest text-emerald-400"
            >
              ROUND WON
            </div>
            <div
              ref={buildRoundBannerSubRef}
              className="mt-1 font-mono text-xs tabular text-slate-300"
            >
              1 - 0 · 次のラウンド開始まで 1.6s
            </div>
          </div>

          {/* Build Mode Pooled Floating Damage Numbers */}
          {DAMAGE_INDICES.map((idx) => (
            <div
              key={`build-dmg-${idx}`}
              ref={(el) => {
                buildDamageNodeRefs.current[idx] = el;
              }}
              className="pointer-events-none fixed top-0 left-0 font-display font-bold leading-none tabular"
              style={{
                display: 'none',
                textShadow: '0 2px 6px rgba(0, 0, 0, 0.95)',
                willChange: 'transform, opacity',
              }}
            />
          ))}
        </>
      )}

      {/* Bottom-Center: Minimal INPUT / HIP/ADS & VFOV status */}
      {showStats && (
        <div
          className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-3 whitespace-nowrap font-mono text-[11px] tabular text-slate-300"
          style={{ textShadow }}
        >
          <span ref={inputBadgeRef} className="font-semibold tracking-wider text-slate-200">
            MOUSE
          </span>
          <span aria-hidden="true" className="text-slate-500">
            ·
          </span>
          <span ref={adsBadgeRef} className="font-semibold tracking-wider text-white">
            HIP
          </span>
          <span aria-hidden="true" className="text-slate-500">
            ·
          </span>
          <span ref={scopeLabelRef} className="text-slate-400">
            VFOV 0.0°
          </span>
          <span
            ref={rsIndicatorRef}
            className="hidden font-semibold tracking-wider text-slate-400"
          >
            RS
          </span>
          <span
            ref={aaIndicatorRef}
            className="hidden font-semibold tracking-wider text-slate-400"
          >
            AA
          </span>
          <span
            ref={ammoRef}
            className="hidden font-semibold tracking-wider text-amber-300"
          >
            0/0
          </span>
          <span aria-hidden="true" className="text-slate-500">
            ·
          </span>
          <span ref={controlHintRef} className="text-slate-400">
            {isDuel
              ? 'R リロード / Backspace リトライ / ESC ポーズ'
              : isBuild
                ? `${formatKeyCodeLabel(buildConfig.keybinds.wall)}/${formatKeyCodeLabel(buildConfig.keybinds.floor)}/${formatKeyCodeLabel(buildConfig.keybinds.ramp)}/${formatKeyCodeLabel(buildConfig.keybinds.cone)} 建築 · ${formatKeyCodeLabel(buildConfig.keybinds.edit)} 編集 · ${formatKeyCodeLabel(buildConfig.keybinds.toggleCamera)} 視点`
                : 'R リトライ / ESC ポーズ'}
          </span>
        </div>
      )}

      {/* Center Countdown (0s setting keeps this hidden) */}
      <div
        ref={countdownRef}
        className="absolute inset-0 hidden items-center justify-center font-display text-8xl font-bold tabular text-white"
        style={{ textShadow: '0 2px 18px rgba(0,0,0,0.9)' }}
      >
        3
      </div>

      {/* Exact Center Crosshair & Hitmarker (DOM-ref color mutated on hit for 70ms) */}
      {showCrosshair && (
        <div
          ref={crosshairRootRef}
          className="fixed left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2"
          style={{ width: 0, height: 0 }}
        >
          {/* Hitmarker (diagonal X, slightly smaller than crosshair) */}
          <div
            ref={hitmarkerRootRef}
            className="absolute left-0 top-0"
            style={{ opacity: 0, transition: 'opacity 40ms linear' }}
          >
            {[
              { ref: hmPart0Ref, rot: 45, tx: -7, ty: -7 },
              { ref: hmPart1Ref, rot: -45, tx: 7, ty: -7 },
              { ref: hmPart2Ref, rot: -45, tx: -7, ty: 7 },
              { ref: hmPart3Ref, rot: 45, tx: 7, ty: 7 },
            ].map((arm, idx) => (
              <div
                key={idx}
                ref={arm.ref}
                style={{
                  position: 'absolute',
                  width: '7px',
                  height: '2px',
                  left: `${arm.tx - 3.5}px`,
                  top: `${arm.ty - 1}px`,
                  transform: `rotate(${arm.rot}deg)`,
                  backgroundColor: ch.hitmarkerColor,
                  boxShadow: '0 0 2px rgba(0,0,0,0.9)',
                }}
              />
            ))}
          </div>

          {/* Custom Crosshair Image (Phase 4) or Built-in Vector Shapes */}
          {usingCustomImg && customCrosshairImageUrl ? (
            <div
              ref={customCrosshairImgRef}
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: `${ch.customImageSize}px`,
                height: `${ch.customImageSize}px`,
                opacity: ch.customImageOpacity,
                transform: `translate(-50%, -50%) translate(${ch.customImageOffsetX}px, ${ch.customImageOffsetY}px) scale(1)`,
                transition: 'transform 45ms linear',
                pointerEvents: 'none',
              }}
            >
              <img
                src={customCrosshairImageUrl}
                alt=""
                draggable={false}
                style={{ width: '100%', height: '100%', objectFit: 'contain' }}
              />
              <div
                ref={customCrosshairTintRef}
                style={{
                  position: 'absolute',
                  inset: 0,
                  borderRadius: '9999px',
                  opacity: 0,
                  backgroundColor: ch.hitColor,
                  transition: 'opacity 40ms linear',
                }}
              />
            </div>
          ) : (
            <>
              {(ch.shape === 'cross' || ch.shape === 'cross_dot') && (
                <>
                  {/* Top */}
                  <div
                    ref={chPart0Ref}
                    style={{
                      position: 'absolute',
                      width: `${ch.thickness}px`,
                      height: `${ch.size}px`,
                      left: `${-ch.thickness / 2}px`,
                      top: `${-(ch.gap + ch.size)}px`,
                      backgroundColor: ch.color,
                      boxShadow: '0 0 1px rgba(0,0,0,0.95)',
                    }}
                  />
                  {/* Bottom */}
                  <div
                    ref={chPart1Ref}
                    style={{
                      position: 'absolute',
                      width: `${ch.thickness}px`,
                      height: `${ch.size}px`,
                      left: `${-ch.thickness / 2}px`,
                      top: `${ch.gap}px`,
                      backgroundColor: ch.color,
                      boxShadow: '0 0 1px rgba(0,0,0,0.95)',
                    }}
                  />
                  {/* Left */}
                  <div
                    ref={chPart2Ref}
                    style={{
                      position: 'absolute',
                      width: `${ch.size}px`,
                      height: `${ch.thickness}px`,
                      left: `${-(ch.gap + ch.size)}px`,
                      top: `${-ch.thickness / 2}px`,
                      backgroundColor: ch.color,
                      boxShadow: '0 0 1px rgba(0,0,0,0.95)',
                    }}
                  />
                  {/* Right */}
                  <div
                    ref={chPart3Ref}
                    style={{
                      position: 'absolute',
                      width: `${ch.size}px`,
                      height: `${ch.thickness}px`,
                      left: `${ch.gap}px`,
                      top: `${-ch.thickness / 2}px`,
                      backgroundColor: ch.color,
                      boxShadow: '0 0 1px rgba(0,0,0,0.95)',
                    }}
                  />
                  {ch.shape === 'cross_dot' && (
                    <div
                      ref={chPart4Ref}
                      style={{
                        position: 'absolute',
                        width: `${Math.max(2, ch.thickness)}px`,
                        height: `${Math.max(2, ch.thickness)}px`,
                        left: `${-Math.max(2, ch.thickness) / 2}px`,
                        top: `${-Math.max(2, ch.thickness) / 2}px`,
                        borderRadius: '9999px',
                        backgroundColor: ch.color,
                        boxShadow: '0 0 1px rgba(0,0,0,0.95)',
                      }}
                    />
                  )}
                </>
              )}

              {ch.shape === 'dot' && (
                <div
                  ref={chPart0Ref}
                  style={{
                    position: 'absolute',
                    width: `${Math.max(2, ch.size)}px`,
                    height: `${Math.max(2, ch.size)}px`,
                    left: `${-Math.max(2, ch.size) / 2}px`,
                    top: `${-Math.max(2, ch.size) / 2}px`,
                    borderRadius: '9999px',
                    backgroundColor: ch.color,
                    boxShadow: '0 0 2px rgba(0,0,0,0.95)',
                  }}
                />
              )}

              {ch.shape === 'circle' && (
                <div
                  ref={chPart0Ref}
                  data-stroke-only="true"
                  style={{
                    position: 'absolute',
                    width: `${ch.size * 2 + ch.gap * 2}px`,
                    height: `${ch.size * 2 + ch.gap * 2}px`,
                    left: `${-(ch.size + ch.gap)}px`,
                    top: `${-(ch.size + ch.gap)}px`,
                    borderRadius: '9999px',
                    border: `${ch.thickness}px solid ${ch.color}`,
                    boxShadow: '0 0 1px rgba(0,0,0,0.85)',
                  }}
                />
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
