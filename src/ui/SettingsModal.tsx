import { useEffect, useState } from 'react';
import { Maximize2, Minimize2, RotateCcw, X } from 'lucide-react';
import {
  DEFAULT_SETTINGS,
  type AppSettings,
  type CrosshairShape,
  type ScopeId,
} from '../types/settings';
import {
  APEX_SCOPES,
  clFovScaleToMenuFov,
  computeAdsSpec,
  computeHipFov,
  getPerOpticMultiplier,
  menuFovToClFovScale,
  resolveClFovScale,
} from '../math/apexFov';
import {
  apexToOw2Sens,
  apexToValorantSens,
  computeCmPer360,
  computeEdpi,
  ow2ToApexSens,
  valorantToApexSens,
} from '../math/apexSens';
import { PadSettingsTab } from './PadSettingsTab';
import { CustomAssetTab } from './CustomAssetTab';
import type { CustomSoundKind } from '../engine/AudioEngine';
import type { CustomAssetsBundle, StoredAssetItem } from '../types/telemetry';

import type {
  BallisticsOverride,
  CombatOverrideSettings,
  HitboxOverride,
  ToggleOverride,
} from '../types/profiles';

type SettingsTab = 'sens' | 'pad' | 'combat' | 'fov' | 'visual' | 'assets' | 'audio';

interface SettingsModalProps {
  settings: AppSettings;
  customAssets: CustomAssetsBundle;
  onChange: (next: AppSettings) => void;
  onSaveCrosshairImage: (item: StoredAssetItem | null) => Promise<boolean>;
  onSaveCustomSound: (
    kind: CustomSoundKind,
    item: StoredAssetItem | null,
  ) => Promise<{ ok: boolean; durationSec?: number; error?: string }>;
  onTestSound: (kind: CustomSoundKind) => void;
  onTestBeep?: () => void;
  onClose: () => void;
}

const TARGET_COLOR_PRESETS = [
  { label: 'クリムゾン', hex: '#ff2e55' },
  { label: 'シアン', hex: '#00e5ff' },
  { label: 'ネオンライム', hex: '#5eff5e' },
  { label: 'パープル', hex: '#b56bff' },
  { label: 'アンバー', hex: '#ff922b' },
];

const ARENA_PRESETS = [
  { label: 'マットダーク', wall: '#1a1d24', grid: '#2d3442' },
  { label: 'ディープチャコール', wall: '#14161b', grid: '#252a34' },
  { label: 'クールスレート', wall: '#232833', grid: '#374050' },
  { label: 'ニュートラルグレー', wall: '#32363e', grid: '#464c57' },
];

export function SettingsModal({
  settings,
  customAssets,
  onChange,
  onSaveCrosshairImage,
  onSaveCustomSound,
  onTestSound,
  onTestBeep,
  onClose,
}: SettingsModalProps) {
  const [tab, setTab] = useState<SettingsTab>('sens');
  const [valInput, setValInput] = useState<string>(() =>
    apexToValorantSens(settings.hipSens).toFixed(3),
  );
  const [ow2Input, setOw2Input] = useState<string>(() =>
    apexToOw2Sens(settings.hipSens).toFixed(2),
  );
  const [previewState, setPreviewState] = useState<'normal' | 'hit' | 'head'>('normal');
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState<boolean>(() =>
    typeof document !== 'undefined' ? Boolean(document.fullscreenElement) : false,
  );

  useEffect(() => {
    setValInput(apexToValorantSens(settings.hipSens).toFixed(3));
    setOw2Input(apexToOw2Sens(settings.hipSens).toFixed(2));
  }, [settings.hipSens]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) {
        await document.exitFullscreen();
      } else {
        await document.documentElement.requestFullscreen();
      }
    } catch {
      // Ignore fullscreen denial in restricted iframe contexts
    }
  };

  const clScale = resolveClFovScale(settings);
  const hipFov = computeHipFov(clScale);
  const eDpi = computeEdpi(settings.dpi, settings.hipSens);
  const cmPer360 = computeCmPer360(settings.dpi, settings.hipSens);

  const update = (patch: Partial<AppSettings>) => {
    onChange({ ...settings, ...patch });
  };

  const updateCombat = (patch: Partial<CombatOverrideSettings>) => {
    onChange({
      ...settings,
      combat: { ...settings.combat, ...patch },
    });
  };

  const applyValSens = () => {
    const parsed = parseFloat(valInput);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const converted = Number(valorantToApexSens(parsed).toFixed(4));
    update({ hipSens: Math.max(0.05, Math.min(20, converted)) });
  };

  const applyOw2Sens = () => {
    const parsed = parseFloat(ow2Input);
    if (!Number.isFinite(parsed) || parsed <= 0) return;
    const converted = Number(ow2ToApexSens(parsed).toFixed(4));
    update({ hipSens: Math.max(0.05, Math.min(20, converted)) });
  };

  const ch = settings.crosshair;
  const previewChColor =
    previewState === 'head'
      ? ch.headshotHitColor
      : previewState === 'hit'
        ? ch.hitColor
        : ch.color;
  const previewHmColor =
    previewState === 'head' ? ch.hitmarkerHeadshotColor : ch.hitmarkerColor;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/70 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="設定"
    >
      <div className="surface-luxe flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#e2d5be]/12 px-5 py-3.5">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-wide text-white">
              設定
            </h2>
            <p className="text-xs text-slate-400">
              変更は即時反映され、ブラウザ（localStorage）に自動保存されます
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void toggleFullscreen()}
              data-testid="fullscreen-toggle-btn"
              className="flex items-center gap-1.5 rounded border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-white/25 hover:text-white"
            >
              {isFullscreen ? (
                <Minimize2 className="h-3.5 w-3.5" />
              ) : (
                <Maximize2 className="h-3.5 w-3.5" />
              )}
              {isFullscreen ? '解除' : '全画面'}
            </button>
            <button
              type="button"
              onClick={() => setConfirmResetOpen(true)}
              data-testid="factory-reset-btn"
              className="flex items-center gap-1.5 rounded border border-white/10 px-3 py-1.5 text-xs font-medium text-slate-300 transition-colors hover:border-white/25 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              初期値に戻す
            </button>
            <button
              type="button"
              onClick={onClose}
              aria-label="設定を閉じる"
              className="flex h-8 w-8 items-center justify-center rounded border border-white/10 text-slate-300 transition-colors hover:border-white/25 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Tab Bar */}
        <div className="flex gap-1 overflow-x-auto border-b border-white/10 bg-[#0e1117] px-5 py-2">
          {(
            [
              { id: 'sens', label: '感度・換算' },
              { id: 'pad', label: 'PAD / ALC' },
              { id: 'combat', label: '実戦・弾道' },
              { id: 'fov', label: 'FOV・ADS' },
              { id: 'visual', label: 'クロスヘア・視覚' },
              { id: 'assets', label: 'カスタム素材' },
              { id: 'audio', label: '時間・音響・CSV' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`whitespace-nowrap rounded px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                tab === t.id
                  ? 'bg-[#ff3b5c] text-white'
                  : 'text-slate-400 hover:bg-white/5 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Scrollable Content */}
        <div className="modal-scroll flex-1 overflow-y-auto px-5 py-4">
          {tab === 'sens' && (
            <div className="space-y-5">
              {/* Live Summary Strip */}
              <div className="grid grid-cols-3 gap-4 border-b border-white/10 pb-4">
                <div>
                  <div className="text-[11px] text-slate-400">eDPI</div>
                  <div className="font-mono text-2xl font-semibold tabular text-white">
                    {Math.round(eDpi)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">振り向き (cm/360°)</div>
                  <div className="font-mono text-2xl font-semibold tabular text-white">
                    {cmPer360.toFixed(2)} cm
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">m_yaw / m_pitch</div>
                  <div className="font-mono text-2xl font-semibold tabular text-slate-200">
                    0.022
                  </div>
                </div>
              </div>

              {/* DPI & Hipfire Sensitivity */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-300">マウス DPI</span>
                  <input
                    type="number"
                    min={100}
                    max={25600}
                    step={50}
                    value={settings.dpi}
                    onChange={(e) =>
                      update({ dpi: Math.max(100, Math.min(25600, Number(e.target.value) || 800)) })
                    }
                    className="w-full rounded border border-white/15 bg-[#0b0e14] px-3 py-2 font-mono text-sm tabular text-white focus:border-[#ff3b5c] focus:outline-none"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-300">Apex 腰撃ち感度</span>
                  <input
                    type="number"
                    min={0.05}
                    max={20}
                    step={0.01}
                    value={settings.hipSens}
                    onChange={(e) => {
                      const val = parseFloat(e.target.value);
                      if (Number.isFinite(val)) {
                        update({ hipSens: Math.max(0.05, Math.min(20, val)) });
                      }
                    }}
                    className="w-full rounded border border-white/15 bg-[#0b0e14] px-3 py-2 font-mono text-sm tabular text-white focus:border-[#ff3b5c] focus:outline-none"
                  />
                </label>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-[11px] text-slate-400">
                  <span>腰撃ち感度クイックスライダー（{cmPer360.toFixed(1)} cm/360°）</span>
                  <span className="font-mono tabular text-slate-200">{settings.hipSens.toFixed(2)}</span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={4.0}
                  step={0.05}
                  value={Math.min(4.0, Math.max(0.2, settings.hipSens))}
                  onChange={(e) => update({ hipSens: Number(e.target.value) })}
                  className="w-full"
                />
                <p className="text-[11px] text-slate-500">
                  実機と同じ m_yaw=0.022。1600 DPI 等の高DPIマウスをお使いの場合は DPI を合わせるか、感度を 0.5〜0.8 程度へ下げてください。
                </p>
              </div>

              {/* ADS Multiplier Settings */}
              <div className="space-y-3 border-t border-white/10 pt-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-white">ADS 感度倍率</span>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-300">
                    <input
                      type="checkbox"
                      checked={settings.usePerOptic}
                      onChange={(e) => update({ usePerOptic: e.target.checked })}
                      className="h-4 w-4 accent-[#ff3b5c]"
                    />
                    倍率別に個別設定する
                  </label>
                </div>

                {!settings.usePerOptic ? (
                  <label className="block max-w-xs space-y-1.5">
                    <span className="text-xs text-slate-400">共通 ADS 倍率 (mouse_zoomed_sensitivity_scalar_0)</span>
                    <input
                      type="number"
                      min={0.2}
                      max={3.0}
                      step={0.05}
                      value={settings.adsMultiplier}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        if (Number.isFinite(v)) {
                          update({ adsMultiplier: Math.max(0.2, Math.min(3.0, v)) });
                        }
                      }}
                      className="w-full rounded border border-white/15 bg-[#0b0e14] px-3 py-1.5 font-mono text-sm tabular text-white focus:border-[#ff3b5c] focus:outline-none"
                    />
                  </label>
                ) : (
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {APEX_SCOPES.map((sc) => (
                      <label key={sc.id} className="block space-y-1">
                        <span className="text-[11px] text-slate-400">{sc.shortLabel}</span>
                        <input
                          type="number"
                          min={0.2}
                          max={3.0}
                          step={0.05}
                          value={settings.perOpticMultipliers[sc.id]}
                          onChange={(e) => {
                            const v = parseFloat(e.target.value);
                            if (Number.isFinite(v)) {
                              update({
                                perOpticMultipliers: {
                                  ...settings.perOpticMultipliers,
                                  [sc.id]: Math.max(0.2, Math.min(3.0, v)),
                                },
                              });
                            }
                          }}
                          className="w-full rounded border border-white/15 bg-[#0b0e14] px-2.5 py-1.5 font-mono text-xs tabular text-white focus:border-[#ff3b5c] focus:outline-none"
                        />
                      </label>
                    ))}
                  </div>
                )}
              </div>

              {/* Game Conversion Wizard */}
              <div className="space-y-3 border-t border-white/10 pt-4">
                <div>
                  <h3 className="text-sm font-semibold text-white">他ゲーム感度換算ウィザード</h3>
                  <p className="text-xs text-slate-400">
                    VALORANT（0.07 / 0.022 ≒ 3.1818倍）・Overwatch 2（0.0066 / 0.022 = 0.3倍）から同一cm/360°へ換算します
                  </p>
                </div>

                <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <label htmlFor="val-sens-input" className="text-xs text-slate-300">
                      VALORANT 感度
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="val-sens-input"
                        type="number"
                        step={0.001}
                        min={0.01}
                        value={valInput}
                        onChange={(e) => setValInput(e.target.value)}
                        className="flex-1 rounded border border-white/15 bg-[#0b0e14] px-3 py-1.5 font-mono text-sm tabular text-white focus:border-[#ff3b5c] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={applyValSens}
                        className="whitespace-nowrap rounded bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#ff3b5c]"
                      >
                        適用
                      </button>
                    </div>
                    <div className="font-mono text-[11px] tabular text-slate-400">
                      換算結果: {valorantToApexSens(parseFloat(valInput) || 0).toFixed(4)}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label htmlFor="ow2-sens-input" className="text-xs text-slate-300">
                      Overwatch 2 感度
                    </label>
                    <div className="flex gap-2">
                      <input
                        id="ow2-sens-input"
                        type="number"
                        step={0.01}
                        min={0.1}
                        value={ow2Input}
                        onChange={(e) => setOw2Input(e.target.value)}
                        className="flex-1 rounded border border-white/15 bg-[#0b0e14] px-3 py-1.5 font-mono text-sm tabular text-white focus:border-[#ff3b5c] focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={applyOw2Sens}
                        className="whitespace-nowrap rounded bg-white/10 px-3 py-1.5 text-xs font-semibold text-white transition-colors hover:bg-[#ff3b5c]"
                      >
                        適用
                      </button>
                    </div>
                    <div className="font-mono text-[11px] tabular text-slate-400">
                      換算結果: {ow2ToApexSens(parseFloat(ow2Input) || 0).toFixed(4)}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          )}

          {tab === 'pad' && (
            <PadSettingsTab
              pad={settings.pad}
              onChange={(nextPad) => update({ pad: nextPad })}
            />
          )}

          {tab === 'combat' && (
            <div className="space-y-5">
              <div className="rounded border border-white/10 bg-[#0b0e14] p-3.5 text-xs text-slate-300">
                種目固有プロファイルを上書きし、基礎練習（ヒットスキャン・無反動）と Apex 実戦（実体弾落下・リコイル・スムージング）を即座に切り替えられます。
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-white">弾道モード</span>
                  <div className="flex gap-1.5">
                    {(
                      [
                        { id: 'scenario', label: '種目設定' },
                        { id: 'hitscan', label: 'ヒットスキャン' },
                        { id: 'projectile', label: '実体弾' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateCombat({ ballistics: opt.id as BallisticsOverride })}
                        className={`flex-1 whitespace-nowrap rounded py-1.5 text-xs font-semibold transition-colors ${
                          settings.combat.ballistics === opt.id
                            ? 'bg-[#ff3b5c] text-white'
                            : 'bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-semibold text-white">リコイル</span>
                  <div className="flex gap-1.5">
                    {(
                      [
                        { id: 'scenario', label: '種目設定' },
                        { id: 'off', label: 'OFF' },
                        { id: 'on', label: 'ON' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => updateCombat({ recoil: opt.id as ToggleOverride })}
                        className={`flex-1 whitespace-nowrap rounded py-1.5 text-xs font-semibold transition-colors ${
                          settings.combat.recoil === opt.id
                            ? 'bg-[#ff3b5c] text-white'
                            : 'bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-semibold text-white">リコイルスムージング (RS)</span>
                  <div className="flex gap-1.5">
                    {(
                      [
                        { id: 'scenario', label: '種目設定' },
                        { id: 'off', label: 'OFF' },
                        { id: 'on', label: 'ON' },
                      ] as const
                    ).map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          updateCombat({ recoilSmoothing: opt.id as ToggleOverride })
                        }
                        className={`flex-1 whitespace-nowrap rounded py-1.5 text-xs font-semibold transition-colors ${
                          settings.combat.recoilSmoothing === opt.id
                            ? 'bg-[#ff3b5c] text-white'
                            : 'bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-semibold text-white">体格オーバーライド</span>
                  <select
                    value={settings.combat.hitboxOverride}
                    onChange={(e) =>
                      updateCombat({ hitboxOverride: e.target.value as HitboxOverride })
                    }
                    className="w-full rounded border border-white/15 bg-[#0b0e14] px-2.5 py-2 text-xs text-white focus:border-[#ff3b5c] focus:outline-none"
                  >
                    <option value="scenario">種目設定（デフォルト）</option>
                    <option value="humanoid_small">小体格・レイス相当 (1.00)</option>
                    <option value="humanoid_medium">中体格・バンガ相当 (1.15)</option>
                    <option value="humanoid_large">大体格・ジブ相当 (1.42)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-4 border-t border-white/10 pt-4">
                <div className="space-y-2">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-white">リコイル強度倍率</span>
                    <span className="font-mono font-semibold tabular text-white">
                      {settings.combat.recoilScale.toFixed(2)}x
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2.5}
                    step={0.05}
                    value={settings.combat.recoilScale}
                    onChange={(e) => updateCombat({ recoilScale: Number(e.target.value) })}
                    className="w-full"
                  />
                  <p className="text-[11px] text-slate-400">
                    縦・横リコイルの全体倍率を即時調整します（標準 1.00x）。
                  </p>
                </div>

                <div className="space-y-2">
                  <div className="flex justify-between text-xs">
                    <span className="font-semibold text-white">
                      リコイルスムージング発動しきい値（水平角速度）
                    </span>
                    <span className="font-mono font-semibold tabular text-white">
                      {settings.combat.smoothingThresholdDegPerSec.toFixed(1)}°/s
                    </span>
                  </div>
                  <input
                    type="range"
                    min={1.0}
                    max={15.0}
                    step={0.1}
                    value={settings.combat.smoothingThresholdDegPerSec}
                    onChange={(e) =>
                      updateCombat({ smoothingThresholdDegPerSec: Number(e.target.value) })
                    }
                    className="w-full"
                  />
                  <p className="text-[11px] text-slate-400">
                    Apex Legends 実機の目安は約 3.7°/sec。視点がこれ以上の水平速度で動いている間、縦リコイルを大幅に相殺します。
                  </p>
                </div>
              </div>

              <div className="flex flex-wrap gap-3 border-t border-white/10 pt-4 text-xs text-slate-300">
                <label className="flex cursor-pointer items-center gap-2 rounded border border-white/10 bg-[#0b0e14] px-3 py-2">
                  <input
                    type="checkbox"
                    checked={settings.combat.showTracers}
                    onChange={(e) => updateCombat({ showTracers: e.target.checked })}
                    className="h-4 w-4 accent-[#ff3b5c]"
                  />
                  実体弾トレーサー点表示
                </label>
                <label className="flex cursor-pointer items-center gap-2 rounded border border-white/10 bg-[#0b0e14] px-3 py-2">
                  <input
                    type="checkbox"
                    checked={settings.combat.showSmoothingIndicator}
                    onChange={(e) =>
                      updateCombat({ showSmoothingIndicator: e.target.checked })
                    }
                    className="h-4 w-4 accent-[#ff3b5c]"
                  />
                  HUDに RS 発動インジケータ表示
                </label>
              </div>
            </div>
          )}

          {tab === 'fov' && (
            <div className="space-y-5">
              {/* Computed FOV Strip */}
              <div className="grid grid-cols-3 gap-4 border-b border-white/10 pb-4">
                <div>
                  <div className="text-[11px] text-slate-400">cl_fovScale</div>
                  <div className="font-mono text-2xl font-semibold tabular text-white">
                    {hipFov.clFovScale.toFixed(4)}
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">Three.js VFOV</div>
                  <div className="font-mono text-2xl font-semibold tabular text-white">
                    {hipFov.vfovDeg.toFixed(2)}°
                  </div>
                </div>
                <div>
                  <div className="text-[11px] text-slate-400">16:9 実水平 FOV</div>
                  <div className="font-mono text-2xl font-semibold tabular text-white">
                    {hipFov.hfov169Deg.toFixed(2)}°
                  </div>
                </div>
              </div>

              {/* FOV Mode Switch */}
              <div className="space-y-3">
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => update({ fovMode: 'menu' })}
                    className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                      settings.fovMode === 'menu'
                        ? 'bg-white text-[#12161d]'
                        : 'bg-white/5 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    メニューFOV (70〜110)
                  </button>
                  <button
                    type="button"
                    onClick={() => update({ fovMode: 'scale' })}
                    className={`rounded px-3 py-1.5 text-xs font-semibold transition-colors ${
                      settings.fovMode === 'scale'
                        ? 'bg-white text-[#12161d]'
                        : 'bg-white/5 text-slate-300 hover:bg-white/10'
                    }`}
                  >
                    cl_fovScale 直接入力
                  </button>
                </div>

                {settings.fovMode === 'menu' ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs">
                      <span className="text-slate-300">ゲーム内メニュー FOV</span>
                      <span className="font-mono font-semibold tabular text-white">
                        {settings.menuFov} → scale {menuFovToClFovScale(settings.menuFov).toFixed(4)}
                      </span>
                    </div>
                    <input
                      type="range"
                      min={70}
                      max={110}
                      step={1}
                      value={settings.menuFov}
                      onChange={(e) => {
                        const menuFov = Number(e.target.value);
                        update({
                          menuFov,
                          clFovScale: Number(menuFovToClFovScale(menuFov).toFixed(5)),
                        });
                      }}
                      className="w-full"
                    />
                    <div className="flex justify-between font-mono text-[10px] text-slate-500">
                      <span>70</span>
                      <span>80</span>
                      <span>90</span>
                      <span>100</span>
                      <span>104</span>
                      <span>110</span>
                    </div>
                  </div>
                ) : (
                  <label className="block max-w-xs space-y-1.5">
                    <span className="text-xs text-slate-300">
                      cl_fovScale 直接数値入力（例: 1.55 / 1.2376）
                    </span>
                    <input
                      type="number"
                      min={0.7}
                      max={2.0}
                      step={0.0001}
                      value={settings.clFovScale}
                      onChange={(e) => {
                        const v = parseFloat(e.target.value);
                        if (Number.isFinite(v)) {
                          const clamped = Math.max(0.7, Math.min(2.0, v));
                          update({
                            clFovScale: clamped,
                            menuFov: Math.round(clFovScaleToMenuFov(clamped)),
                          });
                        }
                      }}
                      className="w-full rounded border border-white/15 bg-[#0b0e14] px-3 py-2 font-mono text-sm tabular text-white focus:border-[#ff3b5c] focus:outline-none"
                    />
                  </label>
                )}
              </div>

              {/* Active Scope & Behavior */}
              <div className="grid grid-cols-1 gap-4 border-t border-white/10 pt-4 sm:grid-cols-3">
                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-300">右クリック ADS スコープ</span>
                  <select
                    value={settings.activeScope}
                    onChange={(e) => update({ activeScope: e.target.value as ScopeId })}
                    className="w-full rounded border border-white/15 bg-[#0b0e14] px-2.5 py-2 text-xs text-white focus:border-[#ff3b5c] focus:outline-none"
                  >
                    {APEX_SCOPES.map((sc) => (
                      <option key={sc.id} value={sc.id}>
                        {sc.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-300">ADS 操作方式</span>
                  <select
                    value={settings.adsBehavior}
                    onChange={(e) => update({ adsBehavior: e.target.value as 'hold' | 'toggle' })}
                    className="w-full rounded border border-white/15 bg-[#0b0e14] px-2.5 py-2 text-xs text-white focus:border-[#ff3b5c] focus:outline-none"
                  >
                    <option value="hold">ホールド（長押し）</option>
                    <option value="toggle">トグル（切替）</option>
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs font-medium text-slate-300">ズーム遷移</span>
                  <select
                    value={settings.adsZoomTransition}
                    onChange={(e) =>
                      update({ adsZoomTransition: e.target.value as 'instant' | 'smooth' })
                    }
                    className="w-full rounded border border-white/15 bg-[#0b0e14] px-2.5 py-2 text-xs text-white focus:border-[#ff3b5c] focus:outline-none"
                  >
                    <option value="instant">瞬時切替（低遅延）</option>
                    <option value="smooth">スムーズ補間（約120ms）</option>
                  </select>
                </label>
              </div>

              {/* Exact MDV 0% ADS Scaling Table */}
              <div className="space-y-2 border-t border-white/10 pt-4">
                <h3 className="text-xs font-semibold text-slate-300">
                  MDV 0%（焦点距離スケーリング）倍率別 ADS 感度一覧
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left font-mono text-xs tabular">
                    <thead>
                      <tr className="border-b border-white/10 text-[11px] text-slate-400">
                        <th className="py-1.5 pr-3">スコープ</th>
                        <th className="py-1.5 pr-3">VFOV</th>
                        <th className="py-1.5 pr-3">16:9 HFOV</th>
                        <th className="py-1.5 pr-3">MDV 0%比</th>
                        <th className="py-1.5 pr-3">実効感度</th>
                        <th className="py-1.5">cm/360°</th>
                      </tr>
                    </thead>
                    <tbody>
                      {APEX_SCOPES.map((sc) => {
                        const mult = getPerOpticMultiplier(settings, sc.id);
                        const spec = computeAdsSpec(settings.hipSens, clScale, sc.id, mult);
                        const isActive = settings.activeScope === sc.id;
                        return (
                          <tr
                            key={sc.id}
                            onClick={() => update({ activeScope: sc.id })}
                            className={`cursor-pointer border-b border-white/5 transition-colors ${
                              isActive
                                ? 'bg-[#ff3b5c]/15 text-white'
                                : 'text-slate-300 hover:bg-white/5'
                            }`}
                          >
                            <td className="py-1.5 pr-3 font-sans font-medium">
                              {sc.shortLabel}
                            </td>
                            <td className="py-1.5 pr-3">{spec.adsVfovDeg.toFixed(2)}°</td>
                            <td className="py-1.5 pr-3">{spec.adsHfov169Deg.toFixed(2)}°</td>
                            <td className="py-1.5 pr-3">{spec.mdv0Ratio.toFixed(4)}</td>
                            <td className="py-1.5 pr-3 font-semibold text-white">
                              {spec.effectiveAdsSens.toFixed(4)}
                            </td>
                            <td className="py-1.5">
                              {computeCmPer360(settings.dpi, spec.effectiveAdsSens).toFixed(1)} cm
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'visual' && (
            <div className="space-y-5">
              {/* Live Crosshair Preview */}
              <div className="flex flex-col items-center gap-3 rounded border border-white/10 bg-[#1a1d24] py-6">
                <div className="relative h-12 w-12">
                  <div className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2">
                    {previewState !== 'normal' && (
                      <div className="absolute left-0 top-0">
                        {[
                          { rot: 45, tx: -7, ty: -7 },
                          { rot: -45, tx: 7, ty: -7 },
                          { rot: -45, tx: -7, ty: 7 },
                          { rot: 45, tx: 7, ty: 7 },
                        ].map((arm, idx) => (
                          <div
                            key={idx}
                            style={{
                              position: 'absolute',
                              width: '7px',
                              height: '2px',
                              left: `${arm.tx - 3.5}px`,
                              top: `${arm.ty - 1}px`,
                              transform: `rotate(${arm.rot}deg)`,
                              backgroundColor: previewHmColor,
                            }}
                          />
                        ))}
                      </div>
                    )}
                    {(ch.shape === 'cross' || ch.shape === 'cross_dot') && (
                      <>
                        <div style={{ position: 'absolute', width: ch.thickness, height: ch.size, left: -ch.thickness / 2, top: -(ch.gap + ch.size), backgroundColor: previewChColor }} />
                        <div style={{ position: 'absolute', width: ch.thickness, height: ch.size, left: -ch.thickness / 2, top: ch.gap, backgroundColor: previewChColor }} />
                        <div style={{ position: 'absolute', width: ch.size, height: ch.thickness, left: -(ch.gap + ch.size), top: -ch.thickness / 2, backgroundColor: previewChColor }} />
                        <div style={{ position: 'absolute', width: ch.size, height: ch.thickness, left: ch.gap, top: -ch.thickness / 2, backgroundColor: previewChColor }} />
                        {ch.shape === 'cross_dot' && (
                          <div style={{ position: 'absolute', width: Math.max(2, ch.thickness), height: Math.max(2, ch.thickness), left: -Math.max(2, ch.thickness) / 2, top: -Math.max(2, ch.thickness) / 2, borderRadius: 9999, backgroundColor: previewChColor }} />
                        )}
                      </>
                    )}
                    {ch.shape === 'dot' && (
                      <div style={{ position: 'absolute', width: Math.max(2, ch.size), height: Math.max(2, ch.size), left: -Math.max(2, ch.size) / 2, top: -Math.max(2, ch.size) / 2, borderRadius: 9999, backgroundColor: previewChColor }} />
                    )}
                    {ch.shape === 'circle' && (
                      <div style={{ position: 'absolute', width: ch.size * 2 + ch.gap * 2, height: ch.size * 2 + ch.gap * 2, left: -(ch.size + ch.gap), top: -(ch.size + ch.gap), borderRadius: 9999, border: `${ch.thickness}px solid ${previewChColor}` }} />
                    )}
                  </div>
                </div>
                <div className="flex gap-1.5">
                  {(
                    [
                      { id: 'normal', label: '通常' },
                      { id: 'hit', label: '胴体命中 (70ms)' },
                      { id: 'head', label: 'HS命中 (70ms)' },
                    ] as const
                  ).map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => setPreviewState(st.id)}
                      className={`rounded px-2.5 py-1 text-[11px] font-medium ${
                        previewState === st.id
                          ? 'bg-white/20 text-white'
                          : 'bg-white/5 text-slate-400 hover:text-white'
                      }`}
                    >
                      {st.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Crosshair Controls */}
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-300">形状</span>
                  <select
                    value={ch.shape}
                    onChange={(e) =>
                      update({ crosshair: { ...ch, shape: e.target.value as CrosshairShape } })
                    }
                    className="w-full rounded border border-white/15 bg-[#0b0e14] px-2 py-1.5 text-xs text-white"
                  >
                    <option value="cross">十字</option>
                    <option value="cross_dot">十字 + ドット</option>
                    <option value="dot">ドット</option>
                    <option value="circle">サークル</option>
                  </select>
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-300">サイズ ({ch.size}px)</span>
                  <input
                    type="range"
                    min={2}
                    max={18}
                    step={1}
                    value={ch.size}
                    onChange={(e) => update({ crosshair: { ...ch, size: Number(e.target.value) } })}
                    className="w-full"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-300">太さ ({ch.thickness}px)</span>
                  <input
                    type="range"
                    min={1}
                    max={5}
                    step={1}
                    value={ch.thickness}
                    onChange={(e) =>
                      update({ crosshair: { ...ch, thickness: Number(e.target.value) } })
                    }
                    className="w-full"
                  />
                </label>

                <label className="block space-y-1.5">
                  <span className="text-xs text-slate-300">中央ギャップ ({ch.gap}px)</span>
                  <input
                    type="range"
                    min={0}
                    max={12}
                    step={1}
                    value={ch.gap}
                    onChange={(e) => update({ crosshair: { ...ch, gap: Number(e.target.value) } })}
                    className="w-full"
                  />
                </label>
              </div>

              <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
                <label className="flex items-center justify-between rounded border border-white/10 bg-[#0b0e14] px-2.5 py-1.5 text-xs text-slate-300">
                  <span>通常色</span>
                  <input
                    type="color"
                    value={ch.color}
                    onChange={(e) => update({ crosshair: { ...ch, color: e.target.value } })}
                    className="h-5 w-7 cursor-pointer bg-transparent"
                  />
                </label>
                <label className="flex items-center justify-between rounded border border-white/10 bg-[#0b0e14] px-2.5 py-1.5 text-xs text-slate-300">
                  <span>命中色</span>
                  <input
                    type="color"
                    value={ch.hitColor}
                    onChange={(e) => update({ crosshair: { ...ch, hitColor: e.target.value } })}
                    className="h-5 w-7 cursor-pointer bg-transparent"
                  />
                </label>
                <label className="flex items-center justify-between rounded border border-white/10 bg-[#0b0e14] px-2.5 py-1.5 text-xs text-slate-300">
                  <span>HS色</span>
                  <input
                    type="color"
                    value={ch.headshotHitColor}
                    onChange={(e) =>
                      update({ crosshair: { ...ch, headshotHitColor: e.target.value } })
                    }
                    className="h-5 w-7 cursor-pointer bg-transparent"
                  />
                </label>
                <label className="flex items-center justify-between rounded border border-white/10 bg-[#0b0e14] px-2.5 py-1.5 text-xs text-slate-300">
                  <span>HM色</span>
                  <input
                    type="color"
                    value={ch.hitmarkerColor}
                    onChange={(e) =>
                      update({ crosshair: { ...ch, hitmarkerColor: e.target.value } })
                    }
                    className="h-5 w-7 cursor-pointer bg-transparent"
                  />
                </label>
              </div>

              {/* Target & Arena Colors */}
              <div className="space-y-3 border-t border-white/10 pt-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-white">ターゲットカラー</span>
                  <div className="flex flex-wrap gap-1.5">
                    {TARGET_COLOR_PRESETS.map((p) => (
                      <button
                        key={p.hex}
                        type="button"
                        onClick={() =>
                          update({ visual: { ...settings.visual, targetBodyColor: p.hex } })
                        }
                        className="flex items-center gap-1.5 rounded border border-white/10 bg-white/5 px-2 py-1 text-[11px] text-slate-200 hover:border-white/30"
                      >
                        <span
                          className="h-2.5 w-2.5 rounded-full"
                          style={{ backgroundColor: p.hex }}
                        />
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <label className="flex items-center justify-between rounded border border-white/10 bg-[#0b0e14] px-3 py-2 text-xs text-slate-300">
                    <span>ボディ色</span>
                    <input
                      type="color"
                      value={settings.visual.targetBodyColor}
                      onChange={(e) =>
                        update({ visual: { ...settings.visual, targetBodyColor: e.target.value } })
                      }
                      className="h-6 w-8 cursor-pointer bg-transparent"
                    />
                  </label>
                  <label className="flex items-center justify-between rounded border border-white/10 bg-[#0b0e14] px-3 py-2 text-xs text-slate-300">
                    <span>ヘッド色</span>
                    <input
                      type="color"
                      value={settings.visual.targetHeadColor}
                      onChange={(e) =>
                        update({ visual: { ...settings.visual, targetHeadColor: e.target.value } })
                      }
                      className="h-6 w-8 cursor-pointer bg-transparent"
                    />
                  </label>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                  <span className="text-xs font-semibold text-white">アリーナ壁・グリッド</span>
                  <div className="flex flex-wrap gap-1.5">
                    {ARENA_PRESETS.map((p) => (
                      <button
                        key={p.label}
                        type="button"
                        onClick={() =>
                          update({
                            visual: {
                              ...settings.visual,
                              arenaWallColor: p.wall,
                              arenaGridColor: p.grid,
                            },
                          })
                        }
                        className="rounded border border-white/10 bg-white/5 px-2.5 py-1 text-[11px] text-slate-200 hover:border-white/30"
                      >
                        {p.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Resolution scale & HUD toggles */}
              <div className="space-y-3 border-t border-white/10 pt-4">
                <div className="space-y-1.5">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300">内部解像度スケール</span>
                    <span className="font-mono font-semibold tabular text-white">
                      {Math.round(settings.visual.resolutionScale * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={1.0}
                    step={0.05}
                    value={settings.visual.resolutionScale}
                    onChange={(e) =>
                      update({
                        visual: {
                          ...settings.visual,
                          resolutionScale: Number(e.target.value),
                        },
                      })
                    }
                    className="w-full"
                  />
                </div>
                <div className="flex flex-wrap gap-5 pt-1 text-xs text-slate-300">
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={settings.visual.showFps}
                      onChange={(e) =>
                        update({ visual: { ...settings.visual, showFps: e.target.checked } })
                      }
                      className="h-4 w-4 accent-[#ff3b5c]"
                    />
                    FPS 表示
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={settings.visual.showFrameTime}
                      onChange={(e) =>
                        update({
                          visual: { ...settings.visual, showFrameTime: e.target.checked },
                        })
                      }
                      className="h-4 w-4 accent-[#ff3b5c]"
                    />
                    フレーム時間 (ms) 表示
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      checked={settings.visual.showTargetHpBar}
                      onChange={(e) =>
                        update({
                          visual: { ...settings.visual, showTargetHpBar: e.target.checked },
                        })
                      }
                      className="h-4 w-4 accent-[#ff3b5c]"
                    />
                    ターゲット HP バー表示
                  </label>
                  <label className="flex cursor-pointer items-center gap-2">
                    <input
                      type="checkbox"
                      data-testid="toggle-dev-metrics"
                      checked={settings.visual.showDevMetrics}
                      onChange={(e) =>
                        update({
                          visual: { ...settings.visual, showDevMetrics: e.target.checked },
                        })
                      }
                      className="h-4 w-4 accent-[#ff3b5c]"
                    />
                    エンジン診断オーバーレイ（Dev Metrics）表示
                  </label>
                </div>
              </div>
            </div>
          )}

          {tab === 'assets' && (
            <CustomAssetTab
              settings={settings}
              customAssets={customAssets}
              onChangeSettings={onChange}
              onSaveCrosshairImage={onSaveCrosshairImage}
              onSaveCustomSound={onSaveCustomSound}
              onTestSound={onTestSound}
            />
          )}

          {tab === 'audio' && (
            <div className="space-y-5">
              {/* Session Timer & Countdown */}
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <span className="text-xs font-semibold text-white">制限時間</span>
                  <div className="flex gap-2">
                    {([30, 60] as const).map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => update({ durationSec: sec })}
                        className={`flex-1 rounded py-2 font-mono text-xs font-semibold transition-colors ${
                          settings.durationSec === sec
                            ? 'bg-[#ff3b5c] text-white'
                            : 'bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {sec} 秒
                      </button>
                    ))}
                  </div>
                </div>

                <div className="space-y-2">
                  <span className="text-xs font-semibold text-white">開始カウントダウン</span>
                  <div className="flex gap-2">
                    {([0, 3] as const).map((sec) => (
                      <button
                        key={sec}
                        type="button"
                        onClick={() => update({ countdownSec: sec })}
                        className={`flex-1 rounded py-2 font-mono text-xs font-semibold transition-colors ${
                          settings.countdownSec === sec
                            ? 'bg-[#ff3b5c] text-white'
                            : 'bg-white/5 text-slate-300 hover:bg-white/10'
                        }`}
                      >
                        {sec === 0 ? '0 秒（即開始）' : '3 秒'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {/* Audio Engine Controls */}
              <div className="space-y-3 border-t border-white/10 pt-4">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-white">マスター音量</span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        if (onTestBeep) {
                          onTestBeep();
                        } else {
                          onTestSound('hit');
                        }
                      }}
                      className="rounded border border-white/15 bg-white/5 px-2 py-0.5 text-[11px] font-semibold text-slate-200 transition-colors hover:bg-white/10 hover:text-white"
                    >
                      テスト音
                    </button>
                    <span className="font-mono tabular text-slate-300">
                      {Math.round(settings.audio.masterVolume * 100)}%
                    </span>
                  </div>
                </div>
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={settings.audio.masterVolume}
                  onChange={(e) =>
                    update({
                      audio: { ...settings.audio, masterVolume: Number(e.target.value) },
                    })
                  }
                  className="w-full"
                />

                <div className="grid grid-cols-1 gap-2.5 pt-2 text-xs text-slate-300 sm:grid-cols-2">
                  <label className="flex cursor-pointer items-center gap-2.5 rounded border border-white/10 bg-[#0b0e14] px-3 py-2">
                    <input
                      type="checkbox"
                      checked={settings.audio.hitSoundEnabled}
                      onChange={(e) =>
                        update({
                          audio: { ...settings.audio, hitSoundEnabled: e.target.checked },
                        })
                      }
                      className="h-4 w-4 accent-[#ff3b5c]"
                    />
                    胴体ヒット音（900Hz 短音）
                  </label>
                  <label className="flex cursor-pointer items-center gap-2.5 rounded border border-white/10 bg-[#0b0e14] px-3 py-2">
                    <input
                      type="checkbox"
                      checked={settings.audio.headshotSoundEnabled}
                      onChange={(e) =>
                        update({
                          audio: { ...settings.audio, headshotSoundEnabled: e.target.checked },
                        })
                      }
                      className="h-4 w-4 accent-[#ff3b5c]"
                    />
                    ヘッドショット音（1450Hz 二連音）
                  </label>
                  <label className="flex cursor-pointer items-center gap-2.5 rounded border border-white/10 bg-[#0b0e14] px-3 py-2">
                    <input
                      type="checkbox"
                      checked={settings.audio.killSoundEnabled}
                      onChange={(e) =>
                        update({
                          audio: { ...settings.audio, killSoundEnabled: e.target.checked },
                        })
                      }
                      className="h-4 w-4 accent-[#ff3b5c]"
                    />
                    撃破確認音
                  </label>
                  <label className="flex cursor-pointer items-center gap-2.5 rounded border border-white/10 bg-[#0b0e14] px-3 py-2">
                    <input
                      type="checkbox"
                      checked={settings.audio.shootSoundEnabled}
                      onChange={(e) =>
                        update({
                          audio: { ...settings.audio, shootSoundEnabled: e.target.checked },
                        })
                      }
                      className="h-4 w-4 accent-[#ff3b5c]"
                    />
                    発砲音・敵銃声（武器別サウンド）
                  </label>
                </div>
              </div>

              {/* Input / Pointer Lock Spike Protection */}
              <div className="space-y-3 border-t border-white/10 pt-4">
                <div className="flex items-center justify-between">
                  <div>
                    <div className="text-xs font-semibold text-white">
                      Pointer Lock スパイク保護
                    </div>
                    <div className="text-[11px] text-slate-400">
                      Chrome系で稀に発生する異常跳ね値を自動破棄します
                    </div>
                  </div>
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                    <input
                      type="checkbox"
                      checked={settings.input.spikeProtectionEnabled}
                      onChange={(e) =>
                        update({
                          input: {
                            ...settings.input,
                            spikeProtectionEnabled: e.target.checked,
                          },
                        })
                      }
                      className="h-4 w-4 accent-[#ff3b5c]"
                    />
                    有効
                  </label>
                </div>

                {settings.input.spikeProtectionEnabled && (
                  <label className="block max-w-xs space-y-1">
                    <span className="text-[11px] text-slate-400">
                      1イベント破棄しきい値（px / カウント）
                    </span>
                    <input
                      type="number"
                      min={100}
                      max={2000}
                      step={50}
                      value={settings.input.spikeThreshold}
                      onChange={(e) =>
                        update({
                          input: {
                            ...settings.input,
                            spikeThreshold: Math.max(100, Math.min(2000, Number(e.target.value) || 400)),
                          },
                        })
                      }
                      className="w-full rounded border border-white/15 bg-[#0b0e14] px-3 py-1.5 font-mono text-sm tabular text-white"
                    />
                  </label>
                )}
              </div>

              {/* CSV Auto-Export Setting */}
              <div className="space-y-2 border-t border-white/10 pt-4">
                <label className="flex cursor-pointer items-center justify-between rounded border border-white/10 bg-[#0b0e14] px-3 py-2.5 text-xs text-slate-200">
                  <div>
                    <div className="font-semibold text-white">
                      セッション終了時にCSVを自動ダウンロード
                    </div>
                    <div className="text-[11px] text-slate-400">
                      UTF-8 BOM付きで37列（ToT・反応時間・8方向バイアス等）を出力します
                    </div>
                  </div>
                  <input
                    type="checkbox"
                    checked={settings.autoExportCsv}
                    onChange={(e) => update({ autoExportCsv: e.target.checked })}
                    className="h-4 w-4 accent-[#ff3b5c]"
                  />
                </label>
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-white/10 bg-[#0e1117] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded bg-[#ff3b5c] px-5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#ff5270]"
          >
            閉じる
          </button>
        </div>
      </div>

      {/* Custom In-Modal Factory Reset Confirmation (no window.confirm) */}
      {confirmResetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
          role="alertdialog"
          aria-modal="true"
          aria-label="設定を初期化"
          data-testid="confirm-reset-dialog"
        >
          <div className="w-full max-w-sm rounded-lg border border-white/15 bg-[#161b24] p-5 shadow-2xl">
            <h3 className="font-display text-xl font-bold text-white">
              設定を初期値に戻しますか？
            </h3>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">
              感度・FOV・クロスヘア・PAD/ALC・視覚・音響設定を初期状態へ戻します。練習履歴およびカスタム素材は削除されません。
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="rounded border border-white/15 bg-white/5 px-4 py-2 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
              >
                キャンセル
              </button>
              <button
                type="button"
                data-testid="confirm-reset-yes"
                onClick={() => {
                  onChange(structuredClone(DEFAULT_SETTINGS));
                  setConfirmResetOpen(false);
                }}
                className="rounded bg-[#ff3b5c] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#ff5270]"
              >
                初期値に戻す
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
