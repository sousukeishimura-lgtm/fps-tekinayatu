import { ArrowRight, List, RotateCcw, Settings } from 'lucide-react';
import type { SessionResult } from '../types/scenario';

interface ResultModalProps {
  result: SessionResult;
  playlistAutoAdvance: boolean;
  onToggleAutoAdvance: (next: boolean) => void;
  onNextPlaylistItem?: () => void;
  onRetry: () => void;
  onReturnTitle: () => void;
  onOpenSettings: () => void;
}

export function ResultModal({
  result,
  playlistAutoAdvance,
  onToggleAutoAdvance,
  onNextPlaylistItem,
  onRetry,
  onReturnTitle,
  onOpenSettings,
}: ResultModalProps) {
  const pl = result.playlistProgress ?? null;
  const hasNextInPlaylist = Boolean(pl && pl.currentIndex + 1 < pl.totalCount && onNextPlaylistItem);

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/72 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="リザルト"
    >
      <div className="w-full max-w-xl rounded-lg border border-white/12 bg-[#12161d] p-6 text-slate-100 shadow-2xl">
        {/* Playlist Banner */}
        {pl && (
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5 text-xs">
            <div className="font-semibold text-[#ff758f]">
              プレイリスト: {pl.playlistName} ({pl.currentIndex + 1} / {pl.totalCount})
            </div>
            <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-300">
              <input
                type="checkbox"
                checked={playlistAutoAdvance}
                onChange={(e) => onToggleAutoAdvance(e.target.checked)}
                className="h-3.5 w-3.5 accent-[#ff3b5c]"
              />
              次の種目へ自動進行
            </label>
          </div>
        )}

        {/* Header */}
        <div className="flex items-baseline justify-between border-b border-white/10 pb-3">
          <div>
            <div className="text-xs font-medium text-slate-400">
              {result.scenarioName} · {result.durationSec} 秒
            </div>
            <h2 className="font-display text-3xl font-bold tracking-wide text-white">
              セッション結果
            </h2>
          </div>
          <div className="text-right">
            <div className="text-[11px] text-slate-400">スコア</div>
            <div
              data-testid="result-score"
              className="font-display text-5xl font-bold leading-none tabular text-[#ff3b5c]"
            >
              {result.score}
            </div>
          </div>
        </div>

        {/* Core Performance Metrics */}
        <div className="grid grid-cols-2 gap-x-6 gap-y-4 py-5 sm:grid-cols-4">
          <div>
            <div className="text-[11px] text-slate-400">撃破数</div>
            <div className="font-mono text-2xl font-semibold tabular text-white">
              {result.kills}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">命中率</div>
            <div className="font-mono text-2xl font-semibold tabular text-white">
              {result.accuracyPct.toFixed(1)}%
            </div>
            <div className="font-mono text-[11px] tabular text-slate-500">
              {result.hits} / {result.shots}
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">ヘッドショット率</div>
            <div className="font-mono text-2xl font-semibold tabular text-white">
              {result.headshotRatePct.toFixed(1)}%
            </div>
            <div className="font-mono text-[11px] tabular text-slate-500">
              {result.headshots} HS
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-400">平均 TTK</div>
            <div className="font-mono text-2xl font-semibold tabular text-white">
              {result.avgTtkSec !== null ? `${result.avgTtkSec.toFixed(2)}s` : '—'}
            </div>
            <div className="font-mono text-[11px] tabular text-slate-500">
              平均 {result.avgFps} FPS
            </div>
          </div>
        </div>

        {/* Config & Combat Snapshot */}
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-white/10 pt-3 font-mono text-[11px] tabular text-slate-400">
          <span className="font-semibold text-slate-200">
            {result.inputDevice === 'pad' ? 'PAD' : 'MOUSE'}
          </span>
          <span aria-hidden="true">·</span>
          {result.inputDevice === 'pad' && result.padSummary ? (
            <>
              <span>{result.padSummary}</span>
              <span aria-hidden="true">·</span>
            </>
          ) : (
            <>
              <span>eDPI {Math.round(result.eDpi)}</span>
              <span aria-hidden="true">·</span>
              <span>{result.cmPer360.toFixed(2)} cm/360°</span>
              <span aria-hidden="true">·</span>
            </>
          )}
          <span>VFOV {result.vfovDeg.toFixed(1)}°</span>
          {result.ballisticsType && (
            <>
              <span aria-hidden="true">·</span>
              <span>{result.ballisticsType === 'projectile' ? '実体弾' : 'ヒットスキャン'}</span>
            </>
          )}
          {result.recoilEnabled && (
            <>
              <span aria-hidden="true">·</span>
              <span>
                リコイルON
                {result.smoothingActivePct !== null && result.smoothingActivePct !== undefined
                  ? ` (RS ${Math.round(result.smoothingActivePct)}%)`
                  : ''}
              </span>
            </>
          )}
          {result.hitboxLabel && (
            <>
              <span aria-hidden="true">·</span>
              <span>{result.hitboxLabel}</span>
            </>
          )}
        </div>

        {/* Actions */}
        <div className="mt-5 flex flex-wrap items-center gap-2.5">
          {hasNextInPlaylist && (
            <button
              type="button"
              data-start="true"
              onClick={onNextPlaylistItem}
              className="flex flex-1 items-center justify-center gap-2 rounded bg-[#ff3b5c] px-5 py-2.5 text-sm font-bold text-white transition-colors hover:bg-[#ff5270]"
            >
              次の種目へ (Space / Enter)
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
          <button
            type="button"
            data-start={!hasNextInPlaylist ? 'true' : undefined}
            onClick={onRetry}
            className={`flex items-center justify-center gap-2 rounded px-4 py-2.5 text-xs font-bold transition-colors ${
              hasNextInPlaylist
                ? 'border border-white/15 bg-white/5 text-slate-200 hover:bg-white/10'
                : 'flex-1 bg-[#ff3b5c] text-sm text-white hover:bg-[#ff5270]'
            }`}
          >
            <RotateCcw className="h-4 w-4" />
            リトライ (R)
          </button>
          <button
            type="button"
            onClick={onReturnTitle}
            className="flex items-center justify-center gap-1.5 rounded border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
          >
            <List className="h-4 w-4" />
            種目選択
          </button>
          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center justify-center gap-1.5 rounded border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
          >
            <Settings className="h-4 w-4" />
            設定
          </button>
        </div>
      </div>
    </div>
  );
}
