import type { ActiveInputDevice, ScopeId } from './settings';
import type { BallisticsType, ScenarioCategory } from './profiles';
import type { TelemetrySummary } from './telemetry';

export type ScenarioId = string;

export interface PlaylistProgressSnapshot {
  playlistId: string;
  playlistName: string;
  currentIndex: number; // 0-based
  totalCount: number;
}

export interface SessionResult {
  recordId?: string;
  timestampIso?: string;
  scenarioId: string;
  scenarioName: string;
  category?: ScenarioCategory;
  durationSec: number;
  score: number;
  kills: number;
  shots: number;
  hits: number;
  headshots: number;
  totalDamage: number;
  accuracyPct: number;
  headshotRatePct: number;
  avgTtkSec: number | null;
  avgFps: number;
  // Config snapshot
  dpi?: number;
  hipSens?: number;
  eDpi: number;
  cmPer360: number;
  vfovDeg: number;
  hfov169Deg: number;
  clFovScale: number;
  activeScope: ScopeId;
  effectiveAdsSens: number;
  inputDevice: ActiveInputDevice;
  aaStrength?: number;
  alcPreset?: string;
  padSummary: string | null;
  // Phase 2 combat snapshots
  ballisticsType?: BallisticsType;
  recoilEnabled?: boolean;
  smoothingEnabled?: boolean;
  smoothingActivePct?: number | null;
  hitboxLabel?: string;
  playlistProgress?: PlaylistProgressSnapshot | null;
  // Phase 4 diagnostics
  isPersonalBest?: boolean;
  telemetry?: TelemetrySummary;
}

export type GameStateMode = 'title' | 'countdown' | 'playing' | 'paused' | 'result';
