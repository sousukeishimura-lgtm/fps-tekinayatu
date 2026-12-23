import { Blocks, Home, RotateCcw, Settings, Trophy } from 'lucide-react';
import { DUEL_DIFFICULTY_LABELS } from '../types/duel';
import type { BuildMatchSummary } from '../types/build';

interface BuildSummaryModalProps {
  summary: BuildMatchSummary;
  onRematch: () => void;
  onReturnTitle: () => void;
  onOpenSettings: () => void;
}

export function BuildSummaryModal({
  summary,
  onRematch,
  onReturnTitle,
  onOpenSettings,
}: BuildSummaryModalProps) {
  const isBoxFight = summary.subMode === 'boxfight';

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/72 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="建築モード リザルト"
      data-testid="build-summary-modal"
    >
      <div className="surface-luxe w-full max-w-2xl rounded-lg p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#e2d5be]/15 pb-4">
          <div className="flex items-center gap-3">
            <div
              className={`flex h-11 w-11 items-center justify-center rounded border ${
                !isBoxFight
                  ? 'border-[#38bdf8]/60 bg-[#38bdf8]/15 text-[#38bdf8]'
                  : summary.won
                    ? 'border-emerald-400/60 bg-emerald-400/15 text-emerald-300'
                    : 'border-[#ff3b5c]/60 bg-[#ff3b5c]/15 text-[#ff5270]'
              }`}
            >
              {isBoxFight ? <Trophy className="h-5 w-5" /> : <Blocks className="h-5 w-5" />}
            </div>
            <div>
              <h2 className="font-display text-3xl font-bold tracking-[0.12em] text-white">
                {!isBoxFight
                  ? 'FREEBUILD COMPLETE'
                  : summary.won
                    ? 'VICTORY ROYALE'
                    : 'BOX FIGHT DEFEAT'}
              </h2>
              <p className="font-mono text-[11px] text-slate-400">
                {isBoxFight
                  ? `ボックスファイト 1v1 · ${DUEL_DIFFICULTY_LABELS[summary.difficulty]} · ${summary.cameraView.toUpperCase()} · ${summary.avgFps} FPS`
                  : `フリービルド＆編集練習 · ${summary.cameraView.toUpperCase()} · ${summary.avgFps} FPS`}
              </p>
            </div>
          </div>

          {isBoxFight && (
            <div className="flex items-baseline gap-2 font-display text-4xl font-bold tabular">
              <span className="text-emerald-400">{summary.playerRounds}</span>
              <span className="text-xl text-slate-500">-</span>
              <span className="text-[#ff3b5c]">{summary.botRounds}</span>
            </div>
          )}
        </div>

        <div className="mt-4 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded border border-white/10 bg-white/[0.03] px-3 py-2.5">
            <div className="text-[10px] font-semibold tracking-wider text-slate-400">建築ピース</div>
            <div className="mt-0.5 font-display text-2xl font-bold tabular text-[#38bdf8]">
              {summary.piecesPlaced}
            </div>
          </div>
          <div className="rounded border border-white/10 bg-white/[0.03] px-3 py-2.5">
            <div className="text-[10px] font-semibold tracking-wider text-slate-400">編集完了</div>
            <div className="mt-0.5 font-display text-2xl font-bold tabular text-white">
              {summary.editsCompleted}
            </div>
          </div>
          <div className="rounded border border-white/10 bg-white/[0.03] px-3 py-2.5">
            <div className="text-[10px] font-semibold tracking-wider text-slate-400">平均編集速度</div>
            <div className="mt-0.5 font-display text-2xl font-bold tabular text-amber-300">
              {summary.editsCompleted > 0 ? `${Math.round(summary.avgEditMs)}ms` : '--'}
            </div>
          </div>
          <div className="rounded border border-white/10 bg-white/[0.03] px-3 py-2.5">
            <div className="text-[10px] font-semibold tracking-wider text-slate-400">建築破壊</div>
            <div className="mt-0.5 font-display text-2xl font-bold tabular text-slate-200">
              {summary.wallsBroken}
            </div>
          </div>
        </div>

        <div className="mt-2.5 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
          <div className="rounded border border-white/10 bg-white/[0.03] px-3 py-2">
            <div className="text-[10px] font-semibold text-slate-400">与ダメージ</div>
            <div className="font-mono text-base font-bold tabular text-white">
              {summary.totalDamageDealt}
            </div>
          </div>
          <div className="rounded border border-white/10 bg-white/[0.03] px-3 py-2">
            <div className="text-[10px] font-semibold text-slate-400">被ダメージ</div>
            <div className="font-mono text-base font-bold tabular text-slate-300">
              {summary.totalDamageTaken}
            </div>
          </div>
          <div className="rounded border border-white/10 bg-white/[0.03] px-3 py-2">
            <div className="text-[10px] font-semibold text-slate-400">命中率</div>
            <div className="font-mono text-base font-bold tabular text-emerald-300">
              {summary.accuracyPct.toFixed(1)}%
            </div>
          </div>
          <div className="rounded border border-white/10 bg-white/[0.03] px-3 py-2">
            <div className="text-[10px] font-semibold text-slate-400">HS率</div>
            <div className="font-mono text-base font-bold tabular text-amber-300">
              {summary.headshotRatePct.toFixed(1)}%
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-wrap items-center gap-2 border-t border-white/10 pt-4">
          <button
            type="button"
            onClick={onRematch}
            className="btn-primary-luxe flex flex-1 items-center justify-center gap-2 rounded px-4 py-2.5 text-sm font-bold text-white"
          >
            <RotateCcw className="h-4 w-4" />
            {isBoxFight ? 'もう1試合 (Enter)' : 'フリービルドを続ける'}
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center justify-center gap-1.5 rounded border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
          >
            <Settings className="h-4 w-4" />
            設定
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="flex items-center justify-center gap-1.5 rounded border border-white/15 bg-white/5 px-3.5 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
          >
            <Home className="h-4 w-4" />
            ロビーへ戻る
          </button>
        </div>
      </div>
    </div>
  );
}
