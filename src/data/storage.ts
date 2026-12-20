import type {
  CustomAssetsBundle,
  SessionHistoryRecord,
  StoredAssetItem,
} from '../types/telemetry';

export const HISTORY_STORAGE_KEY = 'apex_aim_lab_history_v1';
export const MAX_HISTORY_RECORDS = 300;

const ASSETS_DB_NAME = 'apex_aim_lab_assets_db';
const ASSETS_STORE_NAME = 'assets';
const ASSETS_DB_VERSION = 1;
const ASSETS_LS_PREFIX = 'apex_aim_lab_asset_';
const MAX_LS_FALLBACK_BYTES = 1_500_000;

export const CSV_HEADERS = [
  'timestamp_iso',
  'scenario_id',
  'scenario_name',
  'category',
  'input_device',
  'dpi',
  'hip_sens',
  'edpi',
  'cm_per_360',
  'cl_fov_scale',
  'vfov_deg',
  'scope',
  'aa_strength',
  'alc_preset',
  'score',
  'kills',
  'shots',
  'hits',
  'accuracy_pct',
  'hs_rate_pct',
  'one_clip_rate_pct',
  'avg_ttk_sec',
  'avg_tot_ms',
  'median_tot_ms',
  'avg_reaction_ms',
  'path_efficiency_pct',
  'overshoot_rate_pct',
  'undershoot_rate_pct',
  'late_run_dropoff_pct',
  'bias_E',
  'bias_NE',
  'bias_N',
  'bias_NW',
  'bias_W',
  'bias_SW',
  'bias_S',
  'bias_SE',
] as const;

function escapeCsvCell(value: string | number | null | undefined): string {
  if (
    value === null ||
    value === undefined ||
    (typeof value === 'number' && !Number.isFinite(value))
  ) {
    return '';
  }
  const str = String(value);
  if (str.includes(',') || str.includes('"') || str.includes('\n') || str.includes('\r')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function fmt(val: number | null | undefined, digits = 2): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '';
  return val.toFixed(digits);
}

/**
 * Generates UTF-8 with BOM (\uFEFF) CSV matching the exact Phase 4 specification columns (37 cols).
 */
export function buildHistoryCsv(records: SessionHistoryRecord[]): string {
  const lines: string[] = [CSV_HEADERS.join(',')];

  for (const r of records) {
    const t = r.telemetry;
    const row: Array<string | number | null> = [
      r.timestampIso,
      r.scenarioId,
      r.scenarioName,
      r.category,
      r.inputDevice,
      Number.isFinite(r.dpi) ? r.dpi : null,
      fmt(r.hipSens, 4),
      Number.isFinite(r.edpi) ? Math.round(r.edpi) : null,
      fmt(r.cmPer360, 2),
      fmt(r.clFovScale, 4),
      fmt(r.vfovDeg, 2),
      r.scope,
      fmt(r.aaStrength, 2),
      r.alcPreset,
      Number.isFinite(r.score) ? Math.round(r.score) : 0,
      Number.isFinite(r.kills) ? r.kills : 0,
      Number.isFinite(r.shots) ? r.shots : 0,
      Number.isFinite(r.hits) ? r.hits : 0,
      fmt(r.accuracyPct, 2),
      fmt(r.hsRatePct, 2),
      fmt(t?.oneClipRatePct, 2),
      fmt(t?.avgTtkSec, 3),
      fmt(t?.avgTotMs, 1),
      fmt(t?.medianTotMs, 1),
      fmt(t?.avgReactionMs, 1),
      fmt(t?.pathEfficiencyPct, 2),
      fmt(t?.overshootRatePct, 2),
      fmt(t?.undershootRatePct, 2),
      fmt(t?.lateRunDropoffPct, 2),
      fmt(t?.directionBias?.E?.accuracyPct, 2),
      fmt(t?.directionBias?.NE?.accuracyPct, 2),
      fmt(t?.directionBias?.N?.accuracyPct, 2),
      fmt(t?.directionBias?.NW?.accuracyPct, 2),
      fmt(t?.directionBias?.W?.accuracyPct, 2),
      fmt(t?.directionBias?.SW?.accuracyPct, 2),
      fmt(t?.directionBias?.S?.accuracyPct, 2),
      fmt(t?.directionBias?.SE?.accuracyPct, 2),
    ];
    lines.push(row.map(escapeCsvCell).join(','));
  }

  return `\uFEFF${lines.join('\r\n')}`;
}

export function downloadCsvFile(csvContent: string, filename: string): void {
  try {
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch {
    // Ignore download errors in restricted environments
  }
}

export async function copyCsvToClipboard(csvContent: string): Promise<boolean> {
  try {
    // Strip BOM for clipboard paste clarity
    const plain = csvContent.startsWith('\uFEFF') ? csvContent.slice(1) : csvContent;
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(plain);
      return true;
    }
    return false;
  } catch {
    return false;
  }
}

function isValidHistoryRecord(v: unknown): v is SessionHistoryRecord {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return false;
  const r = v as Record<string, unknown>;
  if (typeof r.id !== 'string' || !r.id) return false;
  if (typeof r.scenarioId !== 'string' || !r.scenarioId) return false;
  if (typeof r.timestampIso !== 'string') return false;
  if (typeof r.score !== 'number' || !Number.isFinite(r.score)) return false;
  if (typeof r.telemetry !== 'object' || r.telemetry === null || Array.isArray(r.telemetry)) {
    return false;
  }
  const t = r.telemetry as Record<string, unknown>;
  if (typeof t.directionBias !== 'object' || t.directionBias === null) return false;
  return true;
}

export function loadSessionHistory(): SessionHistoryRecord[] {
  try {
    if (typeof localStorage === 'undefined') return [];
    const raw = localStorage.getItem(HISTORY_STORAGE_KEY);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isValidHistoryRecord);
  } catch {
    return [];
  }
}

export function saveSessionRecord(record: SessionHistoryRecord): {
  record: SessionHistoryRecord;
  history: SessionHistoryRecord[];
  isPersonalBest: boolean;
} {
  const existing = loadSessionHistory();
  let prevBest = -Infinity;
  for (const r of existing) {
    if (r.scenarioId === record.scenarioId && r.score > prevBest) {
      prevBest = r.score;
    }
  }
  const isPersonalBest =
    existing.length === 0 || prevBest === -Infinity || record.score > prevBest;
  const enriched: SessionHistoryRecord = { ...record, isPersonalBest };
  const next = [...existing, enriched].slice(-MAX_HISTORY_RECORDS);
  try {
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
    }
  } catch {
    // Trim aggressively on quota error
    try {
      const trimmed = next.slice(-60);
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(trimmed));
      return { record: enriched, history: trimmed, isPersonalBest };
    } catch {
      // Ignore unrecoverable storage error
    }
  }
  return { record: enriched, history: next, isPersonalBest };
}

export function clearSessionHistory(): void {
  try {
    if (typeof localStorage === 'undefined') return;
    localStorage.removeItem(HISTORY_STORAGE_KEY);
  } catch {
    // Ignore storage error
  }
}

export function getScenarioHistory(
  history: SessionHistoryRecord[],
  scenarioId: string,
  limit = 30,
): SessionHistoryRecord[] {
  return history.filter((r) => r.scenarioId === scenarioId).slice(-limit);
}

// =========================================================================
// IndexedDB Persistence for Custom Crosshair Image & Custom Audio Files
// (with size-checked localStorage fallback)
// =========================================================================

export type CustomAssetKey = 'crosshairImage' | 'hitSound' | 'headshotSound';

function openAssetsDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB unavailable'));
      return;
    }
    const req = indexedDB.open(ASSETS_DB_NAME, ASSETS_DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(ASSETS_STORE_NAME)) {
        db.createObjectStore(ASSETS_STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error ?? new Error('IndexedDB open error'));
  });
}

export async function saveCustomAsset(
  key: CustomAssetKey,
  item: StoredAssetItem | null,
): Promise<boolean> {
  try {
    const db = await openAssetsDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(ASSETS_STORE_NAME, 'readwrite');
      const store = tx.objectStore(ASSETS_STORE_NAME);
      if (item === null) {
        store.delete(key);
      } else {
        store.put(item, key);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('IndexedDB write error'));
    });
    db.close();
    return true;
  } catch {
    // Fallback to size-guarded localStorage
    try {
      if (typeof localStorage === 'undefined') return false;
      if (item === null) {
        localStorage.removeItem(`${ASSETS_LS_PREFIX}${key}`);
        return true;
      }
      const serialized = JSON.stringify(item);
      if (serialized.length > MAX_LS_FALLBACK_BYTES) {
        return false;
      }
      localStorage.setItem(`${ASSETS_LS_PREFIX}${key}`, serialized);
      return true;
    } catch {
      return false;
    }
  }
}

export async function loadCustomAsset(key: CustomAssetKey): Promise<StoredAssetItem | null> {
  try {
    const db = await openAssetsDb();
    const result = await new Promise<StoredAssetItem | null>((resolve, reject) => {
      const tx = db.transaction(ASSETS_STORE_NAME, 'readonly');
      const store = tx.objectStore(ASSETS_STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve((req.result as StoredAssetItem | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('IndexedDB read error'));
    });
    db.close();
    if (result) return result;
  } catch {
    // Fall through to localStorage fallback
  }

  try {
    if (typeof localStorage === 'undefined') return null;
    const raw = localStorage.getItem(`${ASSETS_LS_PREFIX}${key}`);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (
      typeof parsed !== 'object' ||
      parsed === null ||
      typeof (parsed as StoredAssetItem).dataUrl !== 'string'
    ) {
      return null;
    }
    return parsed as StoredAssetItem;
  } catch {
    return null;
  }
}

export async function loadAllCustomAssets(): Promise<CustomAssetsBundle> {
  const [crosshairImage, hitSound, headshotSound] = await Promise.all([
    loadCustomAsset('crosshairImage'),
    loadCustomAsset('hitSound'),
    loadCustomAsset('headshotSound'),
  ]);
  return { crosshairImage, hitSound, headshotSound };
}
