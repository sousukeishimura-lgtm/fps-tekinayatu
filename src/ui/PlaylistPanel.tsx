import { useMemo, useState } from 'react';
import { Check, Copy, Play, Plus, Share2, Trash2, Upload, X } from 'lucide-react';
import type {
  CharacterProfile,
  CustomProfileStore,
  DodgeProfile,
  HitboxPreset,
  PlaylistProfile,
  ScenarioCategory,
  ScenarioProfile,
  SharedBundle,
} from '../types/profiles';
import {
  CATEGORY_LABELS,
  PRESET_PLAYLISTS,
  PRESET_SCENARIOS,
  PRESET_WEAPONS,
  flattenPlaylistQueue,
  getAllCharacters,
  getAllDodges,
  getAllPlaylists,
  getAllScenarios,
  getAllWeapons,
} from '../data/presets';
import { decodeShareCode, encodeShareCode } from '../data/shareCode';

type PanelTab = 'playlists' | 'editor' | 'share';

interface PlaylistPanelProps {
  customStore: CustomProfileStore;
  autoAdvance: boolean;
  onToggleAutoAdvance: (next: boolean) => void;
  onUpdateCustomStore: (next: CustomProfileStore) => void;
  onStartPlaylist: (playlist: PlaylistProfile) => void;
  onLaunchScenario: (scenarioId: string) => void;
  onClose: () => void;
}

const HITBOX_OPTIONS: Array<{ id: HitboxPreset; label: string; scale: number }> = [
  { id: 'humanoid_small', label: '小体格・レイス相当 (1.00)', scale: 1.0 },
  { id: 'humanoid_medium', label: '中体格・バンガ相当 (1.15)', scale: 1.15 },
  { id: 'humanoid_large', label: '大体格・ジブ相当 (1.42)', scale: 1.42 },
  { id: 'capsule', label: 'カプセル', scale: 1.0 },
  { id: 'sphere', label: '球体ターゲット', scale: 1.0 },
];

export function PlaylistPanel({
  customStore,
  autoAdvance,
  onToggleAutoAdvance,
  onUpdateCustomStore,
  onStartPlaylist,
  onLaunchScenario,
  onClose,
}: PlaylistPanelProps) {
  const [tab, setTab] = useState<PanelTab>('playlists');

  // Editor state
  const [edName, setEdName] = useState('カスタム近距離レレレ');
  const [edCategory, setEdCategory] = useState<ScenarioCategory>('movement');
  const [edHitbox, setEdHitbox] = useState<HitboxPreset>('humanoid_small');
  const [edHp, setEdHp] = useState(200);
  const [edSpeedMin, setEdSpeedMin] = useState(4.2);
  const [edSpeedMax, setEdSpeedMax] = useState(6.2);
  const [edStrafeMin, setEdStrafeMin] = useState(0.3);
  const [edStrafeMax, setEdStrafeMax] = useState(0.9);
  const [edCrouchProb, setEdCrouchProb] = useState(0.3);
  const [edMirrorBias, setEdMirrorBias] = useState(-0.4);
  const [edWeaponId, setEdWeaponId] = useState(PRESET_WEAPONS[2].id);
  const [edBotCount, setEdBotCount] = useState(1);
  const [edMinDist, setEdMinDist] = useState(3.0);
  const [edMaxDist, setEdMaxDist] = useState(6.0);
  const [edDurationSec, setEdDurationSec] = useState(60);
  const [edAllowMove, setEdAllowMove] = useState(true);
  const [editorMessage, setEditorMessage] = useState<string | null>(null);

  // Share code state
  const allScenarios = useMemo(() => getAllScenarios(customStore), [customStore]);
  const allPlaylists = useMemo(() => getAllPlaylists(customStore), [customStore]);
  const [exportTargetKey, setExportTargetKey] = useState<string>(`pl:${PRESET_PLAYLISTS[0].id}`);
  const [copied, setCopied] = useState(false);
  const [importText, setImportText] = useState('');
  const [importFeedback, setImportFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const exportCode = useMemo(() => {
    const [kind, id] = exportTargetKey.split(':');
    if (kind === 'pl') {
      const playlist = allPlaylists.find((p) => p.id === id) ?? PRESET_PLAYLISTS[0];
      const neededScenarioIds = new Set(playlist.items.map((i) => i.scenarioId));
      const customScenarios = customStore.scenarios.filter((s) => neededScenarioIds.has(s.id));
      const bundle: SharedBundle = {
        kind: 'playlist',
        version: 1,
        playlist,
        ...(customScenarios.length > 0 ? { customScenarios } : {}),
        ...(customScenarios.length > 0
          ? {
              characters: customStore.characters.filter((c) =>
                customScenarios.some((s) => s.bot.characterId === c.id),
              ),
              weapons: customStore.weapons.filter((w) =>
                customScenarios.some((s) => s.weaponId === w.id),
              ),
              dodges: customStore.dodges.filter((d) =>
                customScenarios.some((s) => s.bot.dodgeId === d.id),
              ),
            }
          : {}),
      };
      return encodeShareCode(bundle);
    }

    const scenario = allScenarios.find((s) => s.id === id) ?? PRESET_SCENARIOS[0];
    const character = getAllCharacters(customStore).find((c) => c.id === scenario.bot.characterId);
    const weapon = getAllWeapons(customStore).find((w) => w.id === scenario.weaponId);
    const dodge = getAllDodges(customStore).find((d) => d.id === scenario.bot.dodgeId);
    const bundle: SharedBundle = {
      kind: 'scenario',
      version: 1,
      scenario,
      ...(scenario.isCustom || character?.id.startsWith('char_custom_') ? { character } : {}),
      ...(weapon?.id.startsWith('wpn_custom_') ? { weapon } : {}),
      ...(scenario.isCustom || dodge?.id.startsWith('dodge_custom_') ? { dodge } : {}),
    };
    return encodeShareCode(bundle);
  }, [exportTargetKey, allPlaylists, allScenarios, customStore]);

  const handleSaveCustomScenario = (launchNow: boolean) => {
    const cleanName = edName.trim() || 'カスタムシナリオ';
    const stamp = Date.now().toString(36);
    const hb = HITBOX_OPTIONS.find((o) => o.id === edHitbox) ?? HITBOX_OPTIONS[0];

    const charProfile: CharacterProfile = {
      id: `char_custom_${stamp}`,
      name: `${cleanName} ターゲット`,
      maxHp: Math.max(20, Math.min(1000, Math.round(edHp))),
      moveSpeed: Math.max(1, edSpeedMax),
      hitboxPreset: edHitbox,
      scale: hb.scale,
      partMultipliers: { head: 1.5, body: 1.0, legs: 0.8 },
      crouchHeightRatio: edHitbox === 'sphere' ? 1.0 : 0.62,
    };

    const dodgeProfile: DodgeProfile = {
      id: `dodge_custom_${stamp}`,
      name: `${cleanName} 移動`,
      minStrafeTime: Math.max(0.12, Math.min(edStrafeMin, edStrafeMax)),
      maxStrafeTime: Math.max(0.2, Math.max(edStrafeMin, edStrafeMax)),
      acceleration: 30,
      speedMin: Math.max(0.5, Math.min(edSpeedMin, edSpeedMax)),
      speedMax: Math.max(0.8, Math.max(edSpeedMin, edSpeedMax)),
      depthMovementRatio: 0.25,
      jumpProbability: edHitbox === 'sphere' ? 0.9 : 0.08,
      jumpVelocity: edHitbox === 'sphere' ? 6.2 : 5.2,
      gravity: 14.5,
      crouchStrafeProbability: Math.max(0, Math.min(1, edCrouchProb)),
      crouchDurationRange: [0.22, 0.52],
      mirrorBias: Math.max(-1, Math.min(1, edMirrorBias)),
      wallBounce: true,
    };

    const wpn = PRESET_WEAPONS.find((w) => w.id === edWeaponId) ?? PRESET_WEAPONS[0];
    const safeMinDist = Math.max(2, Math.min(edMinDist, edMaxDist));
    const safeMaxDist = Math.max(safeMinDist + 0.5, Math.max(edMinDist, edMaxDist));
    const scenarioProfile: ScenarioProfile = {
      id: `sc_custom_${stamp}`,
      name: cleanName,
      englishName: 'Custom',
      category: edCategory,
      description: `カスタム設定（${hb.label} · 距離 ${safeMinDist.toFixed(1)}〜${safeMaxDist.toFixed(1)}m · HP ${charProfile.maxHp} · ${edBotCount}体）`,
      tag: `${safeMinDist.toFixed(1)}〜${safeMaxDist.toFixed(1)}m · ${wpn.name.split(' ')[0]} · HP ${charProfile.maxHp}`,
      durationSec: Math.max(15, Math.min(300, Math.round(edDurationSec))),
      allowPlayerMove: edAllowMove,
      playerMoveSpeed: edAllowMove ? 5.6 : 0,
      weaponId: edWeaponId,
      bot: {
        characterId: charProfile.id,
        dodgeId: dodgeProfile.id,
        count: Math.max(1, Math.min(8, Math.round(edBotCount))),
        spawnBounds: {
          minDistance: safeMinDist,
          maxDistance: safeMaxDist,
          lateralBound: safeMaxDist <= 6.5 ? 3.8 : 7.5,
          minHeight: edHitbox === 'sphere' ? 0.25 : 0,
          maxHeight: edHitbox === 'sphere' ? 2.4 : 0,
        },
        respawnDelayMs: 0,
      },
      scoringRule: { killBonus: 60, headshotScoreMultiplier: 1.6, legScoreMultiplier: 0.8 },
      isCustom: true,
    };

    const nextStore: CustomProfileStore = {
      ...customStore,
      characters: [...customStore.characters, charProfile],
      dodges: [...customStore.dodges, dodgeProfile],
      scenarios: [...customStore.scenarios, scenarioProfile],
    };
    onUpdateCustomStore(nextStore);
    setExportTargetKey(`sc:${scenarioProfile.id}`);
    setEditorMessage(`「${cleanName}」を保存しました。`);

    if (launchNow) {
      onLaunchScenario(scenarioProfile.id);
      onClose();
    }
  };

  const handleDeleteCustomScenario = (id: string) => {
    const target = customStore.scenarios.find((s) => s.id === id);
    if (!target) return;
    const nextStore: CustomProfileStore = {
      ...customStore,
      scenarios: customStore.scenarios.filter((s) => s.id !== id),
      characters: customStore.characters.filter((c) => c.id !== target.bot.characterId),
      dodges: customStore.dodges.filter((d) => d.id !== target.bot.dodgeId),
    };
    onUpdateCustomStore(nextStore);
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(exportCode);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  };

  const handleImport = () => {
    const res = decodeShareCode(importText);
    if (!res.ok) {
      setImportFeedback({ ok: false, msg: res.error });
      return;
    }

    const b = res.bundle;
    const next: CustomProfileStore = {
      characters: [...customStore.characters],
      weapons: [...customStore.weapons],
      dodges: [...customStore.dodges],
      scenarios: [...customStore.scenarios],
      playlists: [...customStore.playlists],
    };

    const upsert = <T extends { id: string }>(arr: T[], item: T) => {
      const idx = arr.findIndex((x) => x.id === item.id);
      if (idx >= 0) arr[idx] = item;
      else arr.push(item);
    };

    if (b.kind === 'scenario') {
      const sc: ScenarioProfile = { ...b.scenario, isCustom: true };
      upsert(next.scenarios, sc);
      if (b.character) upsert(next.characters, b.character);
      if (b.weapon) upsert(next.weapons, b.weapon);
      if (b.dodge) upsert(next.dodges, b.dodge);
      onUpdateCustomStore(next);
      setImportFeedback({ ok: true, msg: `シナリオ「${sc.name}」を取り込みました。` });
    } else {
      const pl: PlaylistProfile = { ...b.playlist, isCustom: true };
      upsert(next.playlists, pl);
      for (const s of b.customScenarios ?? []) upsert(next.scenarios, { ...s, isCustom: true });
      for (const c of b.characters ?? []) upsert(next.characters, c);
      for (const w of b.weapons ?? []) upsert(next.weapons, w);
      for (const d of b.dodges ?? []) upsert(next.dodges, d);
      onUpdateCustomStore(next);
      setImportFeedback({ ok: true, msg: `プレイリスト「${pl.name}」を取り込みました。` });
    }
    setImportText('');
  };

  const scenarioNameById = (id: string) =>
    allScenarios.find((s) => s.id === id)?.name ?? id;

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/72 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="プレイリスト・カスタム"
    >
      <div className="surface-luxe flex max-h-[90vh] w-full max-w-3xl flex-col overflow-hidden rounded-lg text-slate-100">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[#e2d5be]/12 px-5 py-3.5">
          <div>
            <h2 className="font-display text-2xl font-bold tracking-wide text-white">
              プレイリスト・カスタム・共有
            </h2>
            <p className="text-xs text-slate-400">
              日課の連続実行、カスタム種目のJSON保存、APEXAIM1共有コードの送受信
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="flex h-8 w-8 items-center justify-center rounded border border-white/10 text-slate-300 transition-colors hover:border-white/25 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex gap-1 border-b border-white/10 bg-[#0e1117] px-5 py-2">
          {(
            [
              { id: 'playlists', label: 'プレイリスト' },
              { id: 'editor', label: 'カスタム作成' },
              { id: 'share', label: '共有コード' },
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`rounded px-3.5 py-1.5 text-xs font-semibold transition-colors ${
                tab === t.id
                  ? 'bg-[#ff3b5c] text-white'
                  : 'text-slate-400 hover:bg-white/5 hover:text-white'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="modal-scroll flex-1 overflow-y-auto px-5 py-4">
          {tab === 'playlists' && (
            <div className="space-y-4">
              <div className="flex items-center justify-between rounded border border-white/10 bg-[#0b0e14] px-3.5 py-2.5">
                <div>
                  <div className="text-xs font-semibold text-white">自動連続遷移</div>
                  <div className="text-[11px] text-slate-400">
                    ONにすると種目終了後にリザルト待ちを挟まず次のセットへ即移動します
                  </div>
                </div>
                <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                  <input
                    type="checkbox"
                    checked={autoAdvance}
                    onChange={(e) => onToggleAutoAdvance(e.target.checked)}
                    className="h-4 w-4 accent-[#ff3b5c]"
                  />
                  自動
                </label>
              </div>

              <div className="space-y-3">
                {allPlaylists.map((pl) => {
                  const queue = flattenPlaylistQueue(pl);
                  return (
                    <div
                      key={pl.id}
                      className="rounded border border-white/10 bg-[#0b0e14] p-4"
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div>
                          <div className="flex items-center gap-2">
                            <h3 className="text-sm font-bold text-white">{pl.name}</h3>
                            <span className="font-mono text-[11px] text-slate-400">
                              計 {queue.length} セット
                            </span>
                          </div>
                          <p className="mt-1 text-xs text-slate-400">{pl.description}</p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setExportTargetKey(`pl:${pl.id}`);
                              setTab('share');
                            }}
                            className="flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] font-medium text-slate-300 hover:text-white"
                          >
                            <Share2 className="h-3.5 w-3.5" />
                            共有
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onStartPlaylist(pl);
                              onClose();
                            }}
                            className="flex items-center gap-1.5 rounded bg-[#ff3b5c] px-3.5 py-1.5 text-xs font-bold text-white hover:bg-[#ff5270]"
                          >
                            <Play className="h-3.5 w-3.5 fill-current" />
                            連続開始
                          </button>
                        </div>
                      </div>

                      <div className="mt-3 flex flex-wrap gap-1.5 border-t border-white/8 pt-2.5">
                        {pl.items.map((item, idx) => (
                          <span
                            key={`${item.scenarioId}-${idx}`}
                            className="rounded bg-white/5 px-2 py-0.5 text-[11px] text-slate-300"
                          >
                            {scenarioNameById(item.scenarioId)} ×{item.repeatCount}
                          </span>
                        ))}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          {tab === 'editor' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">種目名</span>
                  <input
                    type="text"
                    value={edName}
                    onChange={(e) => setEdName(e.target.value)}
                    className="w-full rounded border border-white/15 bg-[#0b0e14] px-3 py-1.5 text-xs text-white focus:border-[#ff3b5c] focus:outline-none"
                  />
                </label>

                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">カテゴリ</span>
                  <select
                    value={edCategory}
                    onChange={(e) => setEdCategory(e.target.value as ScenarioCategory)}
                    className="w-full rounded border border-white/15 bg-[#0b0e14] px-2.5 py-1.5 text-xs text-white focus:border-[#ff3b5c] focus:outline-none"
                  >
                    {(Object.keys(CATEGORY_LABELS) as ScenarioCategory[]).map((cat) => (
                      <option key={cat} value={cat}>
                        {CATEGORY_LABELS[cat]}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">体格（ヒットボックス）</span>
                  <select
                    value={edHitbox}
                    onChange={(e) => setEdHitbox(e.target.value as HitboxPreset)}
                    className="w-full rounded border border-white/15 bg-[#0b0e14] px-2.5 py-1.5 text-xs text-white focus:border-[#ff3b5c] focus:outline-none"
                  >
                    {HITBOX_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                </label>

                <label className="block space-y-1">
                  <span className="text-xs text-slate-300">武器プロファイル</span>
                  <select
                    value={edWeaponId}
                    onChange={(e) => setEdWeaponId(e.target.value)}
                    className="w-full rounded border border-white/15 bg-[#0b0e14] px-2.5 py-1.5 text-xs text-white focus:border-[#ff3b5c] focus:outline-none"
                  >
                    {PRESET_WEAPONS.map((w) => (
                      <option key={w.id} value={w.id}>
                        {w.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>

              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">敵 HP</span>
                  <input
                    type="number"
                    min={20}
                    max={1000}
                    value={edHp}
                    onChange={(e) => setEdHp(Number(e.target.value) || 200)}
                    className="w-full rounded border border-white/15 bg-[#0b0e14] px-2.5 py-1.5 font-mono text-xs tabular text-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">同時出現数</span>
                  <input
                    type="number"
                    min={1}
                    max={8}
                    value={edBotCount}
                    onChange={(e) => setEdBotCount(Number(e.target.value) || 1)}
                    className="w-full rounded border border-white/15 bg-[#0b0e14] px-2.5 py-1.5 font-mono text-xs tabular text-white"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">制限時間 (秒)</span>
                  <input
                    type="number"
                    min={15}
                    max={300}
                    value={edDurationSec}
                    onChange={(e) => setEdDurationSec(Number(e.target.value) || 60)}
                    className="w-full rounded border border-white/15 bg-[#0b0e14] px-2.5 py-1.5 font-mono text-xs tabular text-white"
                  />
                </label>
                <div className="flex items-end pb-1">
                  <label className="flex cursor-pointer items-center gap-2 text-xs text-slate-200">
                    <input
                      type="checkbox"
                      checked={edAllowMove}
                      onChange={(e) => setEdAllowMove(e.target.checked)}
                      className="h-4 w-4 accent-[#ff3b5c]"
                    />
                    WASD 移動有効
                  </label>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 border-t border-white/10 pt-3 sm:grid-cols-3">
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">最小速度 ({edSpeedMin.toFixed(1)} m/s)</span>
                  <input
                    type="range"
                    min={1}
                    max={8}
                    step={0.1}
                    value={edSpeedMin}
                    onChange={(e) => setEdSpeedMin(Number(e.target.value))}
                    className="w-full"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">最大速度 ({edSpeedMax.toFixed(1)} m/s)</span>
                  <input
                    type="range"
                    min={1.5}
                    max={10}
                    step={0.1}
                    value={edSpeedMax}
                    onChange={(e) => setEdSpeedMax(Number(e.target.value))}
                    className="w-full"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">しゃがみ確率 ({Math.round(edCrouchProb * 100)}%)</span>
                  <input
                    type="range"
                    min={0}
                    max={0.8}
                    step={0.05}
                    value={edCrouchProb}
                    onChange={(e) => setEdCrouchProb(Number(e.target.value))}
                    className="w-full"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">切替最小秒 ({edStrafeMin.toFixed(2)}s)</span>
                  <input
                    type="range"
                    min={0.15}
                    max={2.0}
                    step={0.05}
                    value={edStrafeMin}
                    onChange={(e) => setEdStrafeMin(Number(e.target.value))}
                    className="w-full"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">切替最大秒 ({edStrafeMax.toFixed(2)}s)</span>
                  <input
                    type="range"
                    min={0.25}
                    max={3.5}
                    step={0.05}
                    value={edStrafeMax}
                    onChange={(e) => setEdStrafeMax(Number(e.target.value))}
                    className="w-full"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">
                    ミラー傾向 ({edMirrorBias > 0 ? `+${edMirrorBias.toFixed(1)}` : edMirrorBias.toFixed(1)})
                  </span>
                  <input
                    type="range"
                    min={-1}
                    max={1}
                    step={0.1}
                    value={edMirrorBias}
                    onChange={(e) => setEdMirrorBias(Number(e.target.value))}
                    className="w-full"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">最小距離 ({edMinDist.toFixed(1)}m)</span>
                  <input
                    type="range"
                    min={2}
                    max={25}
                    step={0.5}
                    value={edMinDist}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setEdMinDist(v);
                      if (v > edMaxDist - 0.5) setEdMaxDist(Math.min(35, v + 0.5));
                    }}
                    className="w-full"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-slate-400">最大距離 ({edMaxDist.toFixed(1)}m)</span>
                  <input
                    type="range"
                    min={2.5}
                    max={35}
                    step={0.5}
                    value={edMaxDist}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      setEdMaxDist(v);
                      if (v < edMinDist + 0.5) setEdMinDist(Math.max(2, v - 0.5));
                    }}
                    className="w-full"
                  />
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleSaveCustomScenario(false)}
                  className="flex items-center gap-1.5 rounded border border-white/15 bg-white/10 px-4 py-2 text-xs font-semibold text-white hover:bg-white/15"
                >
                  <Plus className="h-3.5 w-3.5" />
                  JSON保存
                </button>
                <button
                  type="button"
                  onClick={() => handleSaveCustomScenario(true)}
                  className="flex items-center gap-1.5 rounded bg-[#ff3b5c] px-4 py-2 text-xs font-bold text-white hover:bg-[#ff5270]"
                >
                  <Play className="h-3.5 w-3.5 fill-current" />
                  保存して即プレイ
                </button>
                {editorMessage && (
                  <span className="text-xs text-[#00ff88]">{editorMessage}</span>
                )}
              </div>

              {customStore.scenarios.length > 0 && (
                <div className="space-y-2 border-t border-white/10 pt-3">
                  <div className="text-xs font-semibold text-slate-300">保存済みカスタム種目</div>
                  {customStore.scenarios.map((sc) => (
                    <div
                      key={sc.id}
                      className="flex items-center justify-between gap-2 rounded border border-white/10 bg-[#0b0e14] px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate text-xs font-bold text-white">{sc.name}</div>
                        <div className="text-[11px] text-slate-400">{sc.tag}</div>
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => {
                            onLaunchScenario(sc.id);
                            onClose();
                          }}
                          className="rounded bg-white/10 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-[#ff3b5c]"
                        >
                          開始
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteCustomScenario(sc.id)}
                          aria-label={`${sc.name} を削除`}
                          className="rounded border border-white/10 p-1 text-slate-400 hover:border-rose-500/50 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}

          {tab === 'share' && (
            <div className="space-y-5">
              {/* Export */}
              <div className="space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label htmlFor="share-export-select" className="text-xs font-semibold text-white">
                    共有コードを発行（エクスポート）
                  </label>
                  <select
                    id="share-export-select"
                    value={exportTargetKey}
                    onChange={(e) => setExportTargetKey(e.target.value)}
                    className="rounded border border-white/15 bg-[#0b0e14] px-2.5 py-1 text-xs text-white"
                  >
                    <optgroup label="プレイリスト">
                      {allPlaylists.map((pl) => (
                        <option key={pl.id} value={`pl:${pl.id}`}>
                          {pl.name}
                        </option>
                      ))}
                    </optgroup>
                    <optgroup label="単体シナリオ">
                      {allScenarios.map((sc) => (
                        <option key={sc.id} value={`sc:${sc.id}`}>
                          {sc.name}
                        </option>
                      ))}
                    </optgroup>
                  </select>
                </div>

                <textarea
                  readOnly
                  value={exportCode}
                  rows={4}
                  onFocus={(e) => e.currentTarget.select()}
                  className="w-full rounded border border-white/15 bg-[#0b0e14] p-2.5 font-mono text-[11px] leading-relaxed text-slate-200 focus:border-[#ff3b5c] focus:outline-none"
                />
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleCopyCode}
                    className="flex items-center gap-1.5 rounded bg-white/10 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-[#ff3b5c]"
                  >
                    {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    {copied ? 'コピーしました' : 'コードをコピー'}
                  </button>
                  <span className="font-mono text-[11px] text-slate-500">
                    {exportCode.length} chars · Base64URL
                  </span>
                </div>
              </div>

              {/* Import */}
              <div className="space-y-2 border-t border-white/10 pt-4">
                <label htmlFor="share-import-input" className="text-xs font-semibold text-white">
                  共有コードを取り込む（インポート）
                </label>
                <textarea
                  id="share-import-input"
                  value={importText}
                  onChange={(e) => {
                    setImportText(e.target.value);
                    setImportFeedback(null);
                  }}
                  placeholder="APEXAIM1:... または JSON を貼り付け"
                  rows={4}
                  className="w-full rounded border border-white/15 bg-[#0b0e14] p-2.5 font-mono text-[11px] text-slate-200 focus:border-[#ff3b5c] focus:outline-none"
                />
                <div className="flex flex-wrap items-center gap-3">
                  <button
                    type="button"
                    onClick={handleImport}
                    className="flex items-center gap-1.5 rounded bg-[#ff3b5c] px-4 py-1.5 text-xs font-bold text-white hover:bg-[#ff5270]"
                  >
                    <Upload className="h-3.5 w-3.5" />
                    検証して取り込む
                  </button>
                  {importFeedback && (
                    <span
                      className={`text-xs ${
                        importFeedback.ok ? 'text-[#00ff88]' : 'text-rose-400'
                      }`}
                    >
                      {importFeedback.msg}
                    </span>
                  )}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
