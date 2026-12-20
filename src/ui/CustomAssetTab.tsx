import { useState, type ChangeEvent } from 'react';
import { Image as ImageIcon, RotateCcw, Trash2, Upload, Volume2 } from 'lucide-react';
import type { AppSettings } from '../types/settings';
import type { CustomAssetsBundle, StoredAssetItem } from '../types/telemetry';
import type { CustomSoundKind } from '../engine/AudioEngine';

interface CustomAssetTabProps {
  settings: AppSettings;
  customAssets: CustomAssetsBundle;
  onChangeSettings: (next: AppSettings) => void;
  onSaveCrosshairImage: (item: StoredAssetItem | null) => Promise<boolean>;
  onSaveCustomSound: (
    kind: CustomSoundKind,
    item: StoredAssetItem | null,
  ) => Promise<{ ok: boolean; durationSec?: number; error?: string }>;
  onTestSound: (kind: CustomSoundKind) => void;
}

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const MAX_AUDIO_BYTES = 5 * 1024 * 1024;

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('ファイルの読み込みに失敗しました'));
    reader.readAsDataURL(file);
  });
}

export function CustomAssetTab({
  settings,
  customAssets,
  onChangeSettings,
  onSaveCrosshairImage,
  onSaveCustomSound,
  onTestSound,
}: CustomAssetTabProps) {
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [previewHit, setPreviewHit] = useState<'normal' | 'hit' | 'head'>('normal');

  const ch = settings.crosshair;
  const audio = settings.audio;

  const handleImageUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setStatusMsg(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_IMAGE_BYTES) {
      setErrorMsg('画像は 2MB 以下の PNG / SVG / WebP を選択してください。');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const ok = await onSaveCrosshairImage({
        dataUrl,
        fileName: file.name,
        mimeType: file.type,
        updatedAt: Date.now(),
      });
      if (!ok) {
        setErrorMsg('画像の保存容量を超えました。より小さいファイルを使用してください。');
        return;
      }
      onChangeSettings({
        ...settings,
        crosshair: { ...ch, useCustomImage: true },
      });
      setStatusMsg(`クロスヘア画像「${file.name}」を保存・適用しました。`);
    } catch {
      setErrorMsg('画像の読み込みに失敗しました。');
    }
  };

  const handleResetCrosshair = async () => {
    setErrorMsg(null);
    await onSaveCrosshairImage(null);
    onChangeSettings({
      ...settings,
      crosshair: { ...ch, useCustomImage: false },
    });
    setStatusMsg('標準プリセットクロスヘアに戻しました。');
  };

  const handleAudioUpload = async (kind: CustomSoundKind, e: ChangeEvent<HTMLInputElement>) => {
    setErrorMsg(null);
    setStatusMsg(null);
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.size > MAX_AUDIO_BYTES) {
      setErrorMsg('音声は 5MB 以下の WAV / MP3 / OGG を選択してください。');
      return;
    }
    try {
      const dataUrl = await readFileAsDataUrl(file);
      const res = await onSaveCustomSound(kind, {
        dataUrl,
        fileName: file.name,
        mimeType: file.type,
        updatedAt: Date.now(),
      });
      if (!res.ok) {
        setErrorMsg(res.error ?? '音声ファイルのデコードに失敗しました。');
        return;
      }
      const nextAudio =
        kind === 'hit'
          ? { ...audio, useCustomHitSound: true, hitSoundEnabled: true }
          : { ...audio, useCustomHeadshotSound: true, headshotSoundEnabled: true };
      onChangeSettings({ ...settings, audio: nextAudio });
      const label = kind === 'hit' ? 'ヒット音' : 'ヘッドショット音';
      setStatusMsg(
        `カスタム${label}「${file.name}」をピーク正規化(0.85)して保存しました${
          res.durationSec ? `（${res.durationSec.toFixed(2)}s）` : ''
        }。`,
      );
    } catch {
      setErrorMsg('音声ファイルの読み込みに失敗しました。');
    }
  };

  const handleClearAudio = async (kind: CustomSoundKind) => {
    setErrorMsg(null);
    await onSaveCustomSound(kind, null);
    const nextAudio =
      kind === 'hit'
        ? { ...audio, useCustomHitSound: false }
        : { ...audio, useCustomHeadshotSound: false };
    onChangeSettings({ ...settings, audio: nextAudio });
    setStatusMsg(`${kind === 'hit' ? 'ヒット音' : 'HS音'}を標準シンセ音に戻しました。`);
  };

  return (
    <div className="space-y-5">
      <div className="rounded border border-white/10 bg-[#0b0e14] p-3 text-xs text-slate-300">
        アップロードした画像・音源はブラウザ内の IndexedDB（容量超過時は自動ガード付き localStorage）へ永続保存され、次回以降もそのまま利用できます。
      </div>

      {statusMsg && (
        <div className="rounded border border-[#00ff88]/30 bg-[#00ff88]/10 px-3 py-2 text-xs text-[#6bffb4]">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded border border-rose-500/40 bg-rose-500/10 px-3 py-2 text-xs text-rose-300">
          {errorMsg}
        </div>
      )}

      {/* Custom Crosshair Image Section */}
      <div className="space-y-3 rounded border border-white/10 bg-[#0b0e14] p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-[#ff758f]" />
            <span className="text-sm font-semibold text-white">カスタムクロスヘア画像</span>
            <span className="text-[11px] text-slate-400">PNG / SVG / WebP</span>
          </div>
          <div className="flex items-center gap-2">
            <label className="flex cursor-pointer items-center gap-1.5 rounded bg-[#ff3b5c] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#ff5270]">
              <Upload className="h-3.5 w-3.5" />
              画像を読込
              <input
                type="file"
                accept="image/png,image/svg+xml,image/webp"
                onChange={handleImageUpload}
                className="hidden"
              />
            </label>
            <button
              type="button"
              onClick={handleResetCrosshair}
              className="flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/10 hover:text-white"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              標準に戻す
            </button>
          </div>
        </div>

        {/* Live Preview Box */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-12">
          <div className="sm:col-span-4">
            <div className="relative flex h-32 items-center justify-center overflow-hidden rounded border border-white/10 bg-[#1a1d24]">
              <div className="absolute inset-x-0 top-1/2 h-px bg-white/10" />
              <div className="absolute inset-y-0 left-1/2 w-px bg-white/10" />
              {customAssets.crosshairImage && ch.useCustomImage ? (
                <div
                  className="relative flex items-center justify-center"
                  style={{
                    width: `${ch.customImageSize}px`,
                    height: `${ch.customImageSize}px`,
                    opacity: ch.customImageOpacity,
                    transform: `translate(${ch.customImageOffsetX}px, ${ch.customImageOffsetY}px) scale(${
                      previewHit === 'normal' ? 1 : ch.customImageHitScale
                    })`,
                    transition: 'transform 60ms linear',
                  }}
                >
                  <img
                    src={customAssets.crosshairImage.dataUrl}
                    alt="カスタムクロスヘアプレビュー"
                    className="h-full w-full object-contain"
                  />
                  {previewHit !== 'normal' && (
                    <div
                      className="pointer-events-none absolute inset-0 rounded-full"
                      style={{
                        opacity: 0.35,
                        backgroundColor:
                          previewHit === 'head' ? ch.headshotHitColor : ch.hitColor,
                      }}
                    />
                  )}
                </div>
              ) : (
                <span className="text-[11px] text-slate-500">
                  {customAssets.crosshairImage ? '無効中（標準クロスヘア使用）' : '画像未登録'}
                </span>
              )}
            </div>
            <div className="mt-2 flex gap-1">
              {(
                [
                  { id: 'normal', label: '通常' },
                  { id: 'hit', label: '命中' },
                  { id: 'head', label: 'HS' },
                ] as const
              ).map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => setPreviewHit(s.id)}
                  className={`flex-1 rounded py-1 text-[10px] font-semibold ${
                    previewHit === s.id
                      ? 'bg-[#ff3b5c] text-white'
                      : 'bg-white/5 text-slate-400 hover:text-white'
                  }`}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2.5 sm:col-span-8">
            <label className="flex cursor-pointer items-center justify-between text-xs text-slate-200">
              <span>カスタム画像クロスヘアを有効化</span>
              <input
                type="checkbox"
                disabled={!customAssets.crosshairImage}
                checked={ch.useCustomImage && Boolean(customAssets.crosshairImage)}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    crosshair: { ...ch, useCustomImage: e.target.checked },
                  })
                }
                className="h-4 w-4 accent-[#ff3b5c]"
              />
            </label>
            {customAssets.crosshairImage && (
              <div className="truncate font-mono text-[10px] text-slate-400">
                登録中: {customAssets.crosshairImage.fileName}
              </div>
            )}

            <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[11px]">
              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-300">サイズ</span>
                  <span className="font-mono tabular text-white">{ch.customImageSize}px</span>
                </div>
                <input
                  type="range"
                  min={12}
                  max={128}
                  step={1}
                  value={ch.customImageSize}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      crosshair: { ...ch, customImageSize: Number(e.target.value) },
                    })
                  }
                  className="w-full"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-300">不透明度</span>
                  <span className="font-mono tabular text-white">
                    {Math.round(ch.customImageOpacity * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.2}
                  max={1.0}
                  step={0.05}
                  value={ch.customImageOpacity}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      crosshair: { ...ch, customImageOpacity: Number(e.target.value) },
                    })
                  }
                  className="w-full"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-300">X オフセット</span>
                  <span className="font-mono tabular text-white">{ch.customImageOffsetX}px</span>
                </div>
                <input
                  type="range"
                  min={-20}
                  max={20}
                  step={1}
                  value={ch.customImageOffsetX}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      crosshair: { ...ch, customImageOffsetX: Number(e.target.value) },
                    })
                  }
                  className="w-full"
                />
              </div>

              <div className="space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-300">Y オフセット</span>
                  <span className="font-mono tabular text-white">{ch.customImageOffsetY}px</span>
                </div>
                <input
                  type="range"
                  min={-20}
                  max={20}
                  step={1}
                  value={ch.customImageOffsetY}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      crosshair: { ...ch, customImageOffsetY: Number(e.target.value) },
                    })
                  }
                  className="w-full"
                />
              </div>

              <div className="col-span-2 space-y-1">
                <div className="flex justify-between">
                  <span className="text-slate-300">命中時スケール演出</span>
                  <span className="font-mono tabular text-white">
                    {ch.customImageHitScale.toFixed(2)}x
                  </span>
                </div>
                <input
                  type="range"
                  min={1.0}
                  max={1.5}
                  step={0.05}
                  value={ch.customImageHitScale}
                  onChange={(e) =>
                    onChangeSettings({
                      ...settings,
                      crosshair: { ...ch, customImageHitScale: Number(e.target.value) },
                    })
                  }
                  className="w-full"
                />
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Custom Hit & Headshot Sounds Section */}
      <div className="space-y-3 rounded border border-white/10 bg-[#0b0e14] p-4">
        <div className="flex items-center gap-2">
          <Volume2 className="h-4 w-4 text-[#ff758f]" />
          <span className="text-sm font-semibold text-white">
            カスタムヒット音 / ヘッドショット音
          </span>
          <span className="text-[11px] text-slate-400">
            WAV / MP3 / OGG · 自動ピーク正規化 (0.85) &amp; 35ms音割れ防止
          </span>
        </div>

        {(
          [
            {
              kind: 'hit' as CustomSoundKind,
              label: '胴体ヒット音',
              item: customAssets.hitSound,
              enabled: audio.useCustomHitSound,
              toggle: (checked: boolean) =>
                onChangeSettings({ ...settings, audio: { ...audio, useCustomHitSound: checked } }),
            },
            {
              kind: 'headshot' as CustomSoundKind,
              label: 'ヘッドショット音',
              item: customAssets.headshotSound,
              enabled: audio.useCustomHeadshotSound,
              toggle: (checked: boolean) =>
                onChangeSettings({
                  ...settings,
                  audio: { ...audio, useCustomHeadshotSound: checked },
                }),
            },
          ] as const
        ).map((row) => (
          <div
            key={row.kind}
            className="flex flex-wrap items-center justify-between gap-2 rounded border border-white/10 bg-[#12161d] px-3 py-2.5"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <input
                  type="checkbox"
                  disabled={!row.item}
                  checked={row.enabled && Boolean(row.item)}
                  onChange={(e) => row.toggle(e.target.checked)}
                  className="h-4 w-4 accent-[#ff3b5c]"
                />
                <span className="text-xs font-semibold text-white">{row.label}</span>
              </div>
              <div className="mt-0.5 truncate pl-6 font-mono text-[10px] text-slate-400">
                {row.item ? row.item.fileName : '標準シンセ音を使用中'}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <label className="flex cursor-pointer items-center gap-1 rounded bg-white/10 px-2.5 py-1.5 text-[11px] font-semibold text-white hover:bg-[#ff3b5c]">
                <Upload className="h-3 w-3" />
                読込
                <input
                  type="file"
                  accept="audio/wav,audio/mpeg,audio/ogg,audio/mp3,audio/*"
                  onChange={(e) => handleAudioUpload(row.kind, e)}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={() => onTestSound(row.kind)}
                className="flex items-center gap-1 rounded border border-white/15 bg-white/5 px-2.5 py-1.5 text-[11px] text-slate-200 hover:bg-white/10"
              >
                <Volume2 className="h-3 w-3" />
                テスト再生
              </button>
              {row.item && (
                <button
                  type="button"
                  onClick={() => handleClearAudio(row.kind)}
                  aria-label={`${row.label}を削除`}
                  className="flex h-7 w-7 items-center justify-center rounded border border-white/10 text-slate-400 hover:border-rose-500/40 hover:text-rose-400"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
