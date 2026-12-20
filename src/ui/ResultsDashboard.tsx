import { useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  Copy,
  Download,
  List,
  RotateCcw,
  Settings,
  Trash2,
  Trophy,
  X,
} from 'lucide-react';
import type { SessionResult } from '../types/scenario';
import {
  DIRECTION_8_ORDER,
  type Direction8,
  type SessionHistoryRecord,
  type TelemetrySummary,
  type TimeBucketEntry,
} from '../types/telemetry';
import {
  buildHistoryCsv,
  clearSessionHistory,
  copyCsvToClipboard,
  downloadCsvFile,
  getScenarioHistory,
  loadSessionHistory,
} from '../data/storage';

interface PlaylistSummaryItem {
  scenarioName: string;
  score: number;
  accuracyPct: number;
  kills: number;
}

interface ResultsDashboardProps {
  /** Current completed session result (null when opened purely as History/Analytics viewer) */
  result: SessionResult | null;
  /** Optional scenario ID to filter history viewer */
  initialScenarioId?: string;
  /** Optional summary when a full playlist finishes */
  playlistSummary?: {
    playlistName: string;
    items: PlaylistSummaryItem[];
  } | null;
  playlistAutoAdvance: boolean;
  onToggleAutoAdvance: (next: boolean) => void;
  onNextPlaylistItem?: () => void;
  onRetry?: () => void;
  onReturnTitle?: () => void;
  onOpenSettings?: () => void;
  onClose?: () => void;
}

// =========================================================================
// Lightweight Pure SVG Chart 1: History Score & Accuracy Line Graph (last 30)
// =========================================================================
function HistoryTrendSvg({ records }: { records: SessionHistoryRecord[] }) {
  const width = 440;
  const height = 148;
  const padL = 38;
  const padR = 40;
  const padT = 16;
  const padB = 24;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;

  if (records.length === 0) {
    return (
      <div className="flex h-[148px] items-center justify-center rounded border border-white/10 bg-[#0b0e14] text-xs text-slate-500">
        この種目の履歴がまだありません（セッション完了で自動記録）
      </div>
    );
  }

  const maxScore = Math.max(100, ...records.map((r) => r.score));
  const minScore = Math.min(0, ...records.map((r) => r.score));
  const scoreRange = Math.max(1, maxScore - minScore);

  const xOf = (idx: number) =>
    records.length === 1 ? padL + innerW * 0.5 : padL + (idx / (records.length - 1)) * innerW;
  const yScore = (s: number) => padT + innerH - ((s - minScore) / scoreRange) * innerH;
  const yAcc = (a: number) => padT + innerH - (Math.max(0, Math.min(100, a)) / 100) * innerH;

  const scorePoints = records.map((r, i) => `${xOf(i).toFixed(1)},${yScore(r.score).toFixed(1)}`).join(' ');
  const accPoints = records
    .map((r, i) => `${xOf(i).toFixed(1)},${yAcc(r.accuracyPct).toFixed(1)}`)
    .join(' ');

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-[148px] w-full rounded border border-white/10 bg-[#0b0e14]"
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="過去スコアと命中率の推移グラフ"
    >
      {/* Horizontal grid */}
      {[0, 0.25, 0.5, 0.75, 1].map((t) => {
        const y = padT + innerH * t;
        return (
          <line
            key={t}
            x1={padL}
            x2={width - padR}
            y1={y}
            y2={y}
            stroke="rgba(255,255,255,0.06)"
            strokeWidth={1}
          />
        );
      })}

      {/* Y-axis labels */}
      <text x={padL - 5} y={padT + 4} textAnchor="end" fontSize="9" fill="#94a3b8" className="font-mono">
        {Math.round(maxScore)}
      </text>
      <text x={padL - 5} y={padT + innerH + 3} textAnchor="end" fontSize="9" fill="#64748b" className="font-mono">
        {Math.round(minScore)}
      </text>
      <text x={width - padR + 5} y={padT + 4} textAnchor="start" fontSize="9" fill="#38bdf8" className="font-mono">
        100%
      </text>
      <text
        x={width - padR + 5}
        y={padT + innerH + 3}
        textAnchor="start"
        fontSize="9"
        fill="#38bdf8"
        fillOpacity={0.6}
        className="font-mono"
      >
        0%
      </text>

      {/* Accuracy dashed line */}
      {records.length > 1 && (
        <polyline
          fill="none"
          stroke="#38bdf8"
          strokeOpacity={0.75}
          strokeWidth={1.5}
          strokeDasharray="3 2"
          points={accPoints}
        />
      )}

      {/* Score line */}
      {records.length > 1 && (
        <polyline fill="none" stroke="#ff3b5c" strokeWidth={2} points={scorePoints} />
      )}

      {/* Data nodes */}
      {records.map((r, i) => {
        const cx = xOf(i);
        const cy = yScore(r.score);
        const isLast = i === records.length - 1;
        return (
          <circle
            key={r.id}
            cx={cx}
            cy={cy}
            r={isLast ? 4 : r.isPersonalBest ? 3.2 : 2.2}
            fill={r.isPersonalBest ? '#ffd43b' : '#ff3b5c'}
            stroke="#0b0e14"
            strokeWidth={1}
          >
            <title>
              {`${r.timestampIso.slice(0, 16).replace('T', ' ')} | スコア ${r.score} | 命中率 ${r.accuracyPct.toFixed(1)}%`}
            </title>
          </circle>
        );
      })}

      {/* Legend */}
      <text x={padL} y={height - 7} fontSize="9" fill="#ff758f" className="font-mono">
        ― スコア (直近{records.length}回)
      </text>
      <text x={padL + 132} y={height - 7} fontSize="9" fill="#38bdf8" className="font-mono">
        -- 命中率(%)
      </text>
      <text x={width - padR} y={height - 7} textAnchor="end" fontSize="9" fill="#ffd43b" className="font-mono">
        ● PB
      </text>
    </svg>
  );
}

// =========================================================================
// Lightweight Pure SVG Chart 2: 6-Segment Intra-Run Fatigue / Drift Graph
// =========================================================================
function TimeBucketsSvg({
  buckets,
  dropoffPct,
}: {
  buckets: TimeBucketEntry[];
  dropoffPct: number;
}) {
  const width = 320;
  const height = 148;
  const padL = 30;
  const padR = 12;
  const padT = 18;
  const padB = 26;
  const innerW = width - padL - padR;
  const innerH = height - padT - padB;
  const slotW = innerW / Math.max(1, buckets.length);
  const barW = Math.max(14, slotW * 0.56);

  const linePoints = buckets
    .map((b, i) => {
      const cx = padL + i * slotW + slotW * 0.5;
      const cy = padT + innerH - (Math.max(0, Math.min(100, b.capturePct)) / 100) * innerH;
      return `${cx.toFixed(1)},${cy.toFixed(1)}`;
    })
    .join(' ');

  return (
    <svg
      viewBox={`0 0 ${width} ${height}`}
      className="h-[148px] w-full rounded border border-white/10 bg-[#0b0e14]"
      preserveAspectRatio="xMidYMid meet"
      role="img"
      aria-label="ラン内6区間の命中率と捕捉率の推移"
    >
      {[0, 50, 100].map((v) => {
        const y = padT + innerH - (v / 100) * innerH;
        return (
          <g key={v}>
            <line
              x1={padL}
              x2={width - padR}
              y1={y}
              y2={y}
              stroke="rgba(255,255,255,0.06)"
              strokeWidth={1}
            />
            <text x={padL - 4} y={y + 3} textAnchor="end" fontSize="9" fill="#64748b" className="font-mono">
              {v}
            </text>
          </g>
        );
      })}

      {/* Accuracy bars */}
      {buckets.map((b, i) => {
        const cx = padL + i * slotW + slotW * 0.5;
        const barH = (Math.max(0, Math.min(100, b.accuracyPct)) / 100) * innerH;
        const isLate = i >= 3;
        return (
          <g key={b.bucketIndex}>
            <rect
              x={cx - barW / 2}
              y={padT + innerH - barH}
              width={barW}
              height={barH}
              rx={2}
              fill={isLate && dropoffPct >= 7 ? '#ff5270' : '#ff3b5c'}
              fillOpacity={0.78}
            >
              <title>
                {`${b.label}: 命中率 ${b.accuracyPct.toFixed(1)}% (${b.hits}/${b.shots}) / 捕捉率 ${b.capturePct.toFixed(1)}%`}
              </title>
            </rect>
            <text
              x={cx}
              y={height - 10}
              textAnchor="middle"
              fontSize="8.5"
              fill="#94a3b8"
              className="font-mono"
            >
              {b.label}
            </text>
          </g>
        );
      })}

      {/* Capture % line overlay */}
      <polyline fill="none" stroke="#00ff88" strokeWidth={1.7} points={linePoints} />
      {buckets.map((b, i) => {
        const cx = padL + i * slotW + slotW * 0.5;
        const cy = padT + innerH - (Math.max(0, Math.min(100, b.capturePct)) / 100) * innerH;
        return <circle key={b.bucketIndex} cx={cx} cy={cy} r={2.5} fill="#00ff88" />;
      })}

      <text x={padL} y={11} fontSize="8.5" fill="#ff758f" className="font-mono">
        ■ 命中率%
      </text>
      <text x={padL + 58} y={11} fontSize="8.5" fill="#00ff88" className="font-mono">
        ― 捕捉率%
      </text>
      <text
        x={width - padR}
        y={11}
        textAnchor="end"
        fontSize="8.5"
        fill={dropoffPct >= 7 ? '#fbbf24' : '#94a3b8'}
        className="font-mono"
      >
        後半差分 {dropoffPct > 0 ? `-${dropoffPct.toFixed(1)}%` : `+${Math.abs(dropoffPct).toFixed(1)}%`}
      </text>
    </svg>
  );
}

// =========================================================================
// Lightweight Pure SVG Chart 3: 8-Direction Accuracy Bias Compass Radar
// =========================================================================
const DIR_ANGLES_RAD: Record<Direction8, number> = {
  E: 0,
  NE: -Math.PI / 4,
  N: -Math.PI / 2,
  NW: (-3 * Math.PI) / 4,
  W: Math.PI,
  SW: (3 * Math.PI) / 4,
  S: Math.PI / 2,
  SE: Math.PI / 4,
};

function DirectionBiasSvg({ bias }: { bias: TelemetrySummary['directionBias'] }) {
  const size = 148;
  const cx = size / 2;
  const cy = size / 2;
  const maxR = 49;

  const polygonPoints = DIRECTION_8_ORDER.map((dir) => {
    const acc = bias[dir]?.accuracyPct ?? 0;
    const r = (Math.max(0, Math.min(100, acc)) / 100) * maxR;
    const ang = DIR_ANGLES_RAD[dir];
    return `${(cx + Math.cos(ang) * r).toFixed(1)},${(cy + Math.sin(ang) * r).toFixed(1)}`;
  }).join(' ');

  return (
    <svg
      viewBox={`0 0 ${size} ${size}`}
      className="mx-auto h-[148px] w-[148px] rounded border border-white/10 bg-[#0b0e14]"
      role="img"
      aria-label="8方向別命中バイアスコンパス図"
    >
      {/* Concentric rings (50%, 100%) */}
      <circle cx={cx} cy={cy} r={maxR * 0.5} fill="none" stroke="rgba(255,255,255,0.08)" strokeDasharray="2 2" />
      <circle cx={cx} cy={cy} r={maxR} fill="none" stroke="rgba(255,255,255,0.12)" />

      {/* Axes & Labels */}
      {DIRECTION_8_ORDER.map((dir) => {
        const ang = DIR_ANGLES_RAD[dir];
        const xEnd = cx + Math.cos(ang) * maxR;
        const yEnd = cy + Math.sin(ang) * maxR;
        const lx = cx + Math.cos(ang) * (maxR + 13);
        const ly = cy + Math.sin(ang) * (maxR + 13);
        const entry = bias[dir];
        return (
          <g key={dir}>
            <line x1={cx} y1={cy} x2={xEnd} y2={yEnd} stroke="rgba(255,255,255,0.08)" strokeWidth={1} />
            <text
              x={lx}
              y={ly + 3}
              textAnchor="middle"
              fontSize="9"
              fill={entry && entry.shots > 0 ? '#e2e8f0' : '#475569'}
              className="font-mono font-semibold"
            >
              {dir}
            </text>
          </g>
        );
      })}

      {/* Accuracy polygon */}
      <polygon
        points={polygonPoints}
        fill="#ff3b5c"
        fillOpacity={0.28}
        stroke="#ff3b5c"
        strokeWidth={1.6}
      />

      {/* Vertex dots */}
      {DIRECTION_8_ORDER.map((dir) => {
        const entry = bias[dir];
        const acc = entry?.accuracyPct;
        if (acc === null || acc === undefined || entry.shots === 0) return null;
        const r = (Math.max(0, Math.min(100, acc)) / 100) * maxR;
        const ang = DIR_ANGLES_RAD[dir];
        return (
          <circle
            key={dir}
            cx={cx + Math.cos(ang) * r}
            cy={cy + Math.sin(ang) * r}
            r={2.5}
            fill="#ff758f"
          >
            <title>{`${dir}: ${acc.toFixed(1)}% (${entry.hits}/${entry.shots})`}</title>
          </circle>
        );
      })}
    </svg>
  );
}

export function ResultsDashboard({
  result,
  initialScenarioId,
  playlistSummary,
  playlistAutoAdvance,
  onToggleAutoAdvance,
  onNextPlaylistItem,
  onRetry,
  onReturnTitle,
  onOpenSettings,
  onClose,
}: ResultsDashboardProps) {
  const [historyVersion, setHistoryVersion] = useState(0);
  const [selectedScenarioFilter, setSelectedScenarioFilter] = useState<string>(
    result?.scenarioId ?? initialScenarioId ?? '',
  );
  const [copied, setCopied] = useState(false);

  const allHistory = useMemo(() => loadSessionHistory(), [historyVersion, result?.recordId]);

  const scenarioOptions = useMemo(() => {
    const map = new Map<string, string>();
    if (result) map.set(result.scenarioId, result.scenarioName);
    for (const r of allHistory) {
      map.set(r.scenarioId, r.scenarioName);
    }
    return Array.from(map.entries());
  }, [allHistory, result]);

  const activeScenarioId =
    selectedScenarioFilter || result?.scenarioId || scenarioOptions[0]?.[0] || '';
  const scenarioHistory = useMemo(
    () => (activeScenarioId ? getScenarioHistory(allHistory, activeScenarioId, 30) : []),
    [allHistory, activeScenarioId],
  );

  // Use current session record or latest record of selected scenario in History mode
  const latestRecord = scenarioHistory[scenarioHistory.length - 1] ?? null;
  const telemetry: TelemetrySummary | null =
    result?.telemetry ?? latestRecord?.telemetry ?? null;

  const isHistoryOnly = result === null;
  const pl = result?.playlistProgress ?? null;
  const hasNextInPlaylist = Boolean(pl && pl.currentIndex + 1 < pl.totalCount && onNextPlaylistItem);

  const handleDownloadCurrentCsv = () => {
    const targetRecord =
      (result?.recordId ? allHistory.find((r) => r.id === result.recordId) : null) ?? latestRecord;
    if (!targetRecord) return;
    const csv = buildHistoryCsv([targetRecord]);
    const safeName = targetRecord.scenarioId.replace(/[^a-zA-Z0-9_-]/g, '_');
    const stamp = targetRecord.timestampIso.replace(/[:.]/g, '-').slice(0, 19);
    downloadCsvFile(csv, `apex_aim_${safeName}_${stamp}.csv`);
  };

  const handleCopyCsv = async () => {
    const targetRecord =
      (result?.recordId ? allHistory.find((r) => r.id === result.recordId) : null) ?? latestRecord;
    if (!targetRecord) return;
    const csv = buildHistoryCsv([targetRecord]);
    const ok = await copyCsvToClipboard(csv);
    if (ok) {
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    }
  };

  const handleDownloadAllCsv = () => {
    if (allHistory.length === 0) return;
    const csv = buildHistoryCsv(allHistory);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 10);
    downloadCsvFile(csv, `apex_aim_all_history_${stamp}.csv`);
  };

  const handleClearHistory = () => {
    clearSessionHistory();
    setHistoryVersion((v) => v + 1);
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center bg-black/76 p-3 sm:p-4"
      role="dialog"
      aria-modal="true"
      aria-label={isHistoryOnly ? '履歴・診断分析' : '詳細リザルト'}
    >
      <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-lg border border-white/12 bg-[#12161d] text-slate-100 shadow-2xl">
        {/* Scrollable Content */}
        <div className="modal-scroll flex-1 overflow-y-auto p-5">
          {/* Playlist Completion Summary Banner */}
          {playlistSummary && (
            <div className="mb-4 rounded border border-[#ff3b5c]/40 bg-[#ff3b5c]/10 p-3">
              <div className="flex items-center gap-2 text-xs font-bold text-[#ff758f]">
                <Trophy className="h-4 w-4" />
                プレイリスト完走：{playlistSummary.playlistName}（{playlistSummary.items.length} 種目）
              </div>
              <div className="mt-2 grid grid-cols-2 gap-2 text-[11px] sm:grid-cols-3">
                {playlistSummary.items.map((item, idx) => (
                  <div
                    key={idx}
                    className="rounded border border-white/10 bg-[#0b0e14]/80 px-2.5 py-1.5 font-mono"
                  >
                    <div className="truncate font-sans font-semibold text-white">
                      {idx + 1}. {item.scenarioName}
                    </div>
                    <div className="text-slate-300">
                      {item.score} pt · {item.accuracyPct.toFixed(1)}% · {item.kills}K
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Active Playlist Progress */}
          {pl && !playlistSummary && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2 text-xs">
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
          <div className="flex flex-wrap items-start justify-between gap-3 border-b border-white/10 pb-3">
            <div>
              <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
                <span>
                  {isHistoryOnly
                    ? `保存済み ${allHistory.length} セッション`
                    : `${result.scenarioName} · ${result.durationSec} 秒`}
                </span>
                {result?.isPersonalBest && (
                  <span className="rounded bg-[#ffd43b] px-1.5 py-0.5 font-mono text-[10px] font-bold text-[#12161d]">
                    PB 自己ベスト
                  </span>
                )}
              </div>
              <h2 className="font-display text-3xl font-bold tracking-wide text-white">
                {isHistoryOnly ? '履歴・診断分析' : '詳細診断リザルト'}
              </h2>
            </div>

            {!isHistoryOnly ? (
              <div className="text-right">
                <div className="text-[11px] text-slate-400">スコア</div>
                <div
                  data-testid="result-score"
                  className="font-display text-5xl font-bold leading-none tabular text-[#ff3b5c]"
                >
                  {result.score}
                </div>
              </div>
            ) : (
              <div className="flex items-center gap-2">
                {scenarioOptions.length > 0 && (
                  <select
                    value={activeScenarioId}
                    onChange={(e) => setSelectedScenarioFilter(e.target.value)}
                    className="rounded border border-white/15 bg-[#0b0e14] px-2.5 py-1.5 text-xs text-white"
                  >
                    {scenarioOptions.map(([id, name]) => (
                      <option key={id} value={id}>
                        {name}
                      </option>
                    ))}
                  </select>
                )}
                {onClose && (
                  <button
                    type="button"
                    onClick={onClose}
                    aria-label="履歴を閉じる"
                    className="flex h-8 w-8 items-center justify-center rounded border border-white/10 text-slate-300 hover:border-white/25 hover:text-white"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Core Metrics Strip */}
          {!isHistoryOnly && (
            <div className="grid grid-cols-2 gap-x-5 gap-y-3 py-4 sm:grid-cols-6">
              <div>
                <div className="text-[10px] text-slate-400">撃破 / ワンマガ率</div>
                <div className="font-mono text-xl font-semibold tabular text-white">
                  {result.kills}{' '}
                  <span className="text-xs font-normal text-amber-300">
                    {telemetry?.oneClipRatePct !== null && telemetry?.oneClipRatePct !== undefined
                      ? `${Math.round(telemetry.oneClipRatePct)}%`
                      : '—'}
                  </span>
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">命中率</div>
                <div className="font-mono text-xl font-semibold tabular text-white">
                  {result.accuracyPct.toFixed(1)}%
                </div>
                <div className="font-mono text-[10px] tabular text-slate-500">
                  {result.hits}/{result.shots}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">HS率</div>
                <div className="font-mono text-xl font-semibold tabular text-white">
                  {result.headshotRatePct.toFixed(1)}%
                </div>
                <div className="font-mono text-[10px] tabular text-slate-500">
                  {result.headshots} HS
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">ToT 平均 / 中央</div>
                <div className="font-mono text-lg font-semibold tabular text-white">
                  {telemetry?.avgTotMs ? `${Math.round(telemetry.avgTotMs)}ms` : '—'}
                </div>
                <div className="font-mono text-[10px] tabular text-slate-500">
                  中央 {telemetry?.medianTotMs ? `${Math.round(telemetry.medianTotMs)}ms` : '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">切り返し反応</div>
                <div className="font-mono text-lg font-semibold tabular text-white">
                  {telemetry?.avgReactionMs ? `${Math.round(telemetry.avgReactionMs)}ms` : '—'}
                </div>
                <div className="font-mono text-[10px] tabular text-slate-500">
                  n={telemetry?.reactionSampleCount ?? 0}
                </div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">TTK / パス効率</div>
                <div className="font-mono text-lg font-semibold tabular text-white">
                  {result.avgTtkSec !== null ? `${result.avgTtkSec.toFixed(2)}s` : '—'}
                </div>
                <div className="font-mono text-[10px] tabular text-slate-500">
                  効率{' '}
                  {telemetry?.pathEfficiencyPct !== null && telemetry?.pathEfficiencyPct !== undefined
                    ? `${Math.round(telemetry.pathEfficiencyPct)}%`
                    : '—'}
                </div>
              </div>
            </div>
          )}

          {/* Auto Diagnostic Coaching Hints */}
          {telemetry && telemetry.diagnosticHints.length > 0 && (
            <div className="mb-4 space-y-1 rounded border border-[#ff3b5c]/30 bg-[#0b0e14] px-3.5 py-2.5">
              <div className="text-[10px] font-bold tracking-wider text-[#ff758f]">
                自動診断コメント
              </div>
              {telemetry.diagnosticHints.map((hint, i) => (
                <p key={i} className="text-xs leading-relaxed text-slate-200">
                  {hint}
                </p>
              ))}
            </div>
          )}

          {/* Three Lightweight Pure SVG Graphs */}
          <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
            <div className="space-y-1 lg:col-span-5">
              <div className="text-[11px] font-semibold text-slate-300">
                過去推移（直近30回）
              </div>
              <HistoryTrendSvg records={scenarioHistory} />
            </div>

            <div className="space-y-1 lg:col-span-4">
              <div className="text-[11px] font-semibold text-slate-300">
                ラン内推移（6区間・失速検知）
              </div>
              {telemetry ? (
                <TimeBucketsSvg
                  buckets={telemetry.timeBuckets}
                  dropoffPct={telemetry.lateRunDropoffPct}
                />
              ) : (
                <div className="flex h-[148px] items-center justify-center rounded border border-white/10 bg-[#0b0e14] text-xs text-slate-500">
                  データなし
                </div>
              )}
            </div>

            <div className="space-y-1 lg:col-span-3">
              <div className="text-center text-[11px] font-semibold text-slate-300">
                8方向命中バイアス
              </div>
              {telemetry ? (
                <DirectionBiasSvg bias={telemetry.directionBias} />
              ) : (
                <div className="flex h-[148px] items-center justify-center rounded border border-white/10 bg-[#0b0e14] text-xs text-slate-500">
                  データなし
                </div>
              )}
            </div>
          </div>

          {/* Secondary Control Diagnostics Row */}
          {telemetry && (
            <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 rounded border border-white/10 bg-[#0b0e14] px-3 py-2 font-mono text-[11px] tabular text-slate-300">
              <span>捕捉率 {telemetry.totalOnTargetPct.toFixed(1)}%</span>
              <span className="text-slate-600">·</span>
              <span>
                オーバーシュート{' '}
                {telemetry.overshootRatePct !== null
                  ? `${Math.round(telemetry.overshootRatePct)}%`
                  : '—'}
              </span>
              <span className="text-slate-600">·</span>
              <span>
                アンダーシュート{' '}
                {telemetry.undershootRatePct !== null
                  ? `${Math.round(telemetry.undershootRatePct)}%`
                  : '—'}
              </span>
              <span className="text-slate-600">·</span>
              <span>
                初回角度誤差{' '}
                {telemetry.avgInitialAngleErrorDeg !== null
                  ? `${telemetry.avgInitialAngleErrorDeg.toFixed(1)}°`
                  : '—'}
              </span>
            </div>
          )}

          {/* CSV Export Action Bar */}
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={!latestRecord && !result}
                onClick={handleDownloadCurrentCsv}
                className="flex items-center gap-1.5 rounded border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-slate-200 transition-colors hover:bg-white/10 disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                今回のCSVをダウンロード
              </button>
              <button
                type="button"
                disabled={!latestRecord && !result}
                onClick={handleCopyCsv}
                className="flex items-center gap-1.5 rounded border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-slate-200 transition-colors hover:bg-white/10 disabled:opacity-40"
              >
                {copied ? <Check className="h-3.5 w-3.5 text-[#00ff88]" /> : <Copy className="h-3.5 w-3.5" />}
                {copied ? 'コピーしました' : 'CSVをクリップボードへコピー'}
              </button>
              <button
                type="button"
                disabled={allHistory.length === 0}
                onClick={handleDownloadAllCsv}
                className="flex items-center gap-1.5 rounded border border-white/15 bg-white/5 px-3 py-1.5 text-[11px] font-semibold text-slate-200 transition-colors hover:bg-white/10 disabled:opacity-40"
              >
                <Download className="h-3.5 w-3.5" />
                全履歴をまとめてCSV出力 ({allHistory.length})
              </button>
            </div>

            {isHistoryOnly && allHistory.length > 0 && (
              <button
                type="button"
                onClick={handleClearHistory}
                className="flex items-center gap-1 rounded px-2 py-1 text-[11px] text-slate-500 hover:bg-white/5 hover:text-rose-400"
              >
                <Trash2 className="h-3.5 w-3.5" />
                履歴削除
              </button>
            )}
          </div>

          {/* Config & Combat Snapshot */}
          {!isHistoryOnly && (
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[10px] tabular text-slate-500">
              <span className="font-semibold text-slate-300">
                {result.inputDevice === 'pad' ? 'PAD' : 'MOUSE'}
              </span>
              <span>·</span>
              {result.inputDevice === 'pad' && result.padSummary ? (
                <span>{result.padSummary}</span>
              ) : (
                <span>
                  eDPI {Math.round(result.eDpi)} · {result.cmPer360.toFixed(2)} cm/360°
                </span>
              )}
              <span>·</span>
              <span>VFOV {result.vfovDeg.toFixed(1)}°</span>
              {result.ballisticsType && (
                <>
                  <span>·</span>
                  <span>{result.ballisticsType === 'projectile' ? '実体弾' : 'ヒットスキャン'}</span>
                </>
              )}
              {result.recoilEnabled && (
                <>
                  <span>·</span>
                  <span>
                    リコイルON
                    {result.smoothingActivePct !== null && result.smoothingActivePct !== undefined
                      ? ` (RS ${Math.round(result.smoothingActivePct)}%)`
                      : ''}
                  </span>
                </>
              )}
              <span>·</span>
              <span>平均 {result.avgFps} FPS</span>
            </div>
          )}
        </div>

        {/* Fixed Footer Actions */}
        <div className="flex flex-wrap items-center gap-2 border-t border-white/10 bg-[#0e1117] px-5 py-3">
          {!isHistoryOnly ? (
            <>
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
              {onRetry && (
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
                  リトライ (R / △)
                </button>
              )}
              {onReturnTitle && (
                <button
                  type="button"
                  onClick={onReturnTitle}
                  className="flex items-center justify-center gap-1.5 rounded border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
                >
                  <List className="h-4 w-4" />
                  種目選択
                </button>
              )}
              {onOpenSettings && (
                <button
                  type="button"
                  onClick={onOpenSettings}
                  className="flex items-center justify-center gap-1.5 rounded border border-white/15 bg-white/5 px-4 py-2.5 text-xs font-semibold text-slate-200 transition-colors hover:bg-white/10"
                >
                  <Settings className="h-4 w-4" />
                  設定
                </button>
              )}
            </>
          ) : (
            <div className="flex w-full justify-end">
              <button
                type="button"
                onClick={onClose}
                className="rounded bg-[#ff3b5c] px-5 py-2 text-xs font-semibold text-white hover:bg-[#ff5270]"
              >
                閉じる
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
