import { useEffect, useRef } from 'react';
import { Pause, RotateCcw, Settings } from 'lucide-react';
import type { ScenarioProfile } from '../types/profiles';
import type { GameStateMode } from '../types/scenario';
import type { AppSettings } from '../types/settings';
import type { HudRefs } from '../engine/GameEngine';

interface HudOverlayProps {
  mode: GameStateMode;
  scenario: ScenarioProfile;
  settings: AppSettings;
  customCrosshairImageUrl?: string | null;
  onBindRefs: (refs: HudRefs | null) => void;
  onPause: () => void;
  onRetry: () => void;
  onOpenSettings: () => void;
  onQuickToggleBallistics: () => void;
  onQuickToggleRecoil: () => void;
}

export function HudOverlay({
  mode,
  scenario,
  settings,
  customCrosshairImageUrl,
  onBindRefs,
  onPause,
  onRetry,
  onOpenSettings,
  onQuickToggleBallistics,
  onQuickToggleRecoil,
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

  const ch = settings.crosshair;
  const usingCustomImg = Boolean(ch.useCustomImage && customCrosshairImageUrl);
  const showCrosshair = mode === 'playing' || mode === 'countdown';
  const showStats = mode === 'playing' || mode === 'countdown' || mode === 'paused';

  useEffect(() => {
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
    });
    return () => onBindRefs(null);
  }, [
    onBindRefs,
    showStats,
    showCrosshair,
    usingCustomImg,
    settings.crosshair.shape,
    settings.visual.showFps,
    settings.visual.showFrameTime,
    settings.visual.showDevMetrics,
  ]);

  const textShadow = '0 1px 4px rgba(0, 0, 0, 0.85)';

  return (
    <div className="pointer-events-none fixed inset-0 z-10 overflow-hidden">
      {/* Top-Left: Lightweight Performance Readout (DOM-ref updated, hidden on title screen) */}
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

      {/* Bottom-Left: Engine Diagnostics Overlay (Dev Metrics, DOM-ref only, zero React re-renders) */}
      {showStats && settings.visual.showDevMetrics && (
        <div
          ref={devMetricsRootRef}
          data-testid="dev-metrics-overlay"
          className="absolute bottom-3 left-4 grid grid-cols-2 gap-x-4 gap-y-0.5 rounded border border-white/12 bg-[#0b0e14]/85 px-2.5 py-2 font-mono text-[10px] leading-tight tabular text-slate-300"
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

      {/* Top-Center: Active Session Metrics (Unboxed athletic HUD) */}
      {showStats && (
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

      {/* Top-Right: Compact utility & quick combat override toggles */}
      {showStats && (
        <div className="pointer-events-auto absolute top-3 right-4 flex items-center gap-1.5">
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
          <button
            type="button"
            tabIndex={-1}
            onClick={(e) => {
              e.currentTarget.blur();
              onRetry();
            }}
            aria-label="即リトライ (R)"
            title="即リトライ (R)"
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

      {/* Bottom-Center: Minimal INPUT / HIP/ADS & VFOV status */}
      {showStats && (
        <div
          className="absolute bottom-3 left-1/2 flex -translate-x-1/2 items-center gap-3 font-mono text-[11px] tabular text-slate-300"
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
            R リトライ / ESC ポーズ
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
