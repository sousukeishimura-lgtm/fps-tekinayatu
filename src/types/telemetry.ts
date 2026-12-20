import type { ActiveInputDevice, ScopeId } from './settings';
import type { BallisticsType, ScenarioCategory } from './profiles';

export type Direction8 = 'E' | 'NE' | 'N' | 'NW' | 'W' | 'SW' | 'S' | 'SE';

export const DIRECTION_8_ORDER: readonly Direction8[] = [
  'E',
  'NE',
  'N',
  'NW',
  'W',
  'SW',
  'S',
  'SE',
] as const;

export interface DirectionBiasEntry {
  shots: number;
  hits: number;
  accuracyPct: number | null;
}

export interface TimeBucketEntry {
  bucketIndex: number;
  label: string;
  startSec: number;
  endSec: number;
  shots: number;
  hits: number;
  accuracyPct: number;
  capturePct: number;
}

export interface TelemetrySummary {
  // One-clip metric
  oneClipKills: number;
  oneClipRatePct: number | null;
  oneClipThresholdShots: number;

  // TTK distribution
  avgTtkSec: number | null;
  medianTtkSec: number | null;

  // Time on Target (continuous on-target segments in ms)
  avgTotMs: number | null;
  medianTotMs: number | null;
  totalOnTargetPct: number;
  totSegmentCount: number;

  // Reversal reaction time (80ms - 800ms valid range)
  avgReactionMs: number | null;
  medianReactionMs: number | null;
  reactionSampleCount: number;

  // Flick & control diagnostics
  pathEfficiencyPct: number | null;
  pathSampleCount: number;
  avgInitialAngleErrorDeg: number | null;
  overshootRatePct: number | null;
  undershootRatePct: number | null;
  approachSampleCount: number;

  // 8-direction bias
  directionBias: Record<Direction8, DirectionBiasEntry>;

  // 6-segment intra-run fatigue / drift analysis
  timeBuckets: TimeBucketEntry[];
  lateRunDropoffPct: number; // early 3 avg acc - late 3 avg acc (+ = dropoff)

  // Rule-based diagnostic coaching tips (1-2 lines)
  diagnosticHints: string[];
}

export interface SessionHistoryRecord {
  id: string;
  timestampIso: string;
  scenarioId: string;
  scenarioName: string;
  category: ScenarioCategory;
  durationSec: number;
  inputDevice: ActiveInputDevice;
  dpi: number;
  hipSens: number;
  edpi: number;
  cmPer360: number;
  clFovScale: number;
  vfovDeg: number;
  scope: ScopeId;
  aaStrength: number;
  alcPreset: string;
  score: number;
  kills: number;
  shots: number;
  hits: number;
  headshots: number;
  totalDamage: number;
  accuracyPct: number;
  hsRatePct: number;
  avgFps: number;
  ballisticsType?: BallisticsType;
  recoilEnabled?: boolean;
  smoothingActivePct?: number | null;
  hitboxLabel?: string;
  isPersonalBest?: boolean;
  telemetry: TelemetrySummary;
}

export interface StoredAssetItem {
  dataUrl: string;
  fileName: string;
  mimeType: string;
  updatedAt: number;
}

export interface CustomAssetsBundle {
  crosshairImage: StoredAssetItem | null;
  hitSound: StoredAssetItem | null;
  headshotSound: StoredAssetItem | null;
}
