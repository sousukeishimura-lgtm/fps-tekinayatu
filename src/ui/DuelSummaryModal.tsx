import { RotateCcw, Settings, Shield, Trophy } from 'lucide-react';
import {
  ARMOR_TIER_COLORS,
  ARMOR_TIER_LABELS,
  DUEL_DIFFICULTY_LABELS,
  type DuelMatchSummary,
} from '../types/duel';

interface DuelSummaryModalProps {
  summary: DuelMatchSummary;
  onRematch: () => void;
  onReturnTitle: () => void;
  onOpenSettings: () => void;
}

export function DuelSummaryModal({
  summary,
  onRematch,
  onReturnTitle,
  onOpenSettings,
}: DuelSummaryModalProps) {
  const armorColor = ARMOR_TIER_COLORS[summary.armorTier];
  const headline = summary.won ? 'VICTORY' : 'DEFEAT';
  const headlineColor = summary.won ? 'text-emerald-400' : 'text-[#ff3b5c]';

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="1v1 対戦リザルト"
    >
      <div className="surface-luxe w-full max-w-xl rounded-lg p-6">
        {/* Header & Final Round Score */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-[#e2d5be]/14 pb-4">
          <div>
            <div className="flex items-center gap-2">
              <Trophy className={`h-5 w-5 ${headlineColor}`} />
              <h2 className={`font-display text-4xl font-bold tracking-widest ${headlineColor}`}>
                {headline}
              </h2>
            </div>
            <p className="mt-1 font-mono text-xs text-slate-400">
              {summary.mapName ?? '1v1 カバーアリーナ'} · {DUEL_DIFFICULTY_LABELS[summary.difficulty]} ·{' '}
              <span style={{ color: armorColor }}>{ARMOR_TIER_LABELS[summary.armorTier]}</span>
            </p>
          </div>

          <div className="flex items-center gap-3 rounded border border-white/10 bg-white/[0.03] px-4 py-2">
            <div className="flex flex-col items-center">
              <span className="text-[10px] font-bold tracking-wider text-emerald-400">YOU</span>
              <span className="font-display text-4xl font-bold leading-none tabular text-white">
                {summary.playerRounds}
              </span>
            </div>
            <span className="font-display text-2xl font-bold text-slate-500">-</span>
            <div className="flex flex-col items-center">
              <span className="text-[10px] font-bold tracking-wider text-[#ff3b5c]">BOT</span>
              <span className="font-display text-4xl font-bold leading-none tabular text-white">
                {summary.botRounds}
              </span>
            </div>
          </div>
        </div>

        {/* Core Combat Metrics Grid */}
        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-3">
          <div className="rounded border border-white/10 bg-white/[0.03] p-3">
            <div className="text-[11px] text-slate-400">総与ダメージ</div>
            <div className="mt-0.5 font-display text-2xl font-bold tabular text-white">
              {Math.round(summary.totalDamageDealt)}
            </div>
            <div className="font-mono text-[10px] tabular text-slate-400">
              被ダメ {Math.round(summary.totalDamageTaken)}
            </div>
          </div>

          <div className="rounded border border-white/10 bg-white/[0.03] p-3">
            <div className="text-[11px] text-slate-400">命中率 / HS率</div>
            <div className="mt-0.5 font-display text-2xl font-bold tabular text-white">
              {summary.accuracyPct.toFixed(1)}%
            </div>
            <div className="font-mono text-[10px] tabular text-amber-300">
              HS {summary.headshotRatePct.toFixed(1)}% ({summary.hits}/{summary.shots})
            </div>
          </div>

          <div className="rounded border border-white/10 bg-white/[0.03] p-3">
            <div className="flex items-center gap-1 text-[11px] text-slate-400">
              <Shield className="h-3 w-3" style={{ color: armorColor }} />
              <span>アーマー割れ</span>
            </div>
            <div className="mt-0.5 font-display text-2xl font-bold tabular text-white">
              {summary.shieldCracks}
            </div>
            <div className="font-mono text-[10px] tabular text-slate-400">
              全 {summary.totalRounds} ラウンド
            </div>
          </div>

          <div className="rounded border border-white/10 bg-white/[0.03] p-3">
            <div className="text-[11px] text-slate-400">バッテリー使用</div>
            <div className="mt-0.5 font-display text-2xl font-bold tabular text-sky-300">
              {summary.batteriesUsed}
            </div>
            <div className="font-mono text-[10px] tabular text-slate-400">
              注射器 {summary.syringesUsed} 回
            </div>
          </div>

          <div className="rounded border border-white/10 bg-white/[0.03] p-3">
            <div className="text-[11px] text-slate-400">平均ラウンド時間</div>
            <div className="mt-0.5 font-display text-2xl font-bold tabular text-white">
              {summary.avgRoundSec.toFixed(1)}s
            </div>
            <div className="font-mono text-[10px] tabular text-slate-400">
              平均 {Math.round(summary.avgFps)} FPS
            </div>
          </div>

          <div className="rounded border border-white/10 bg-white/[0.03] p-3">
            <div className="text-[11px] text-slate-400">装備構成</div>
            <div className="mt-0.5 truncate font-mono text-sm font-bold text-white">
              {summary.primaryWeaponName}
            </div>
            <div className="truncate font-mono text-xs text-slate-300">
              + {summary.secondaryWeaponName}
            </div>
          </div>
        </div>

        {/* Input & Sensitivity Snapshot */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded border border-white/8 bg-[#0b0e14] px-3 py-2 font-mono text-[11px] tabular text-slate-400">
          {summary.inputDevice === 'pad' ? (
            <span>PAD · {summary.padSummary ?? 'ALC'}</span>
          ) : (
            <span>
              MOUSE · {Math.round(summary.eDpi)} eDPI · {summary.cmPer360.toFixed(1)} cm/360°
            </span>
          )}
          <span>VFOV {summary.vfovDeg.toFixed(1)}°</span>
        </div>

        {/* Actions */}
        <div className="mt-5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={onRematch}
            className="btn-primary-luxe flex flex-1 items-center justify-center gap-2 rounded px-5 py-2.5 text-sm font-bold text-white"
          >
            <RotateCcw className="h-4 w-4" />
            再戦（Backspace）
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center justify-center gap-1.5 rounded border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
          >
            <Settings className="h-4 w-4" />
            設定
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="rounded border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            ロビーへ戻る
          </button>
        </div>
      </div>
    </div>
  );
}
