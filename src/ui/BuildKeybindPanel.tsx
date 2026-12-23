import { useEffect, useState } from 'react';
import { Keyboard, RotateCcw, X } from 'lucide-react';
import {
  BUILD_KEYBIND_LABELS,
  DEFAULT_BUILD_KEYBINDS,
  formatKeyCodeLabel,
  type BuildKeybindAction,
  type BuildKeybinds,
} from '../types/build';

interface BuildKeybindPanelProps {
  keybinds: BuildKeybinds;
  onChange: (next: BuildKeybinds) => void;
  onClose: () => void;
}

const ACTION_ORDER: readonly BuildKeybindAction[] = [
  'wall',
  'floor',
  'ramp',
  'cone',
  'edit',
  'toggleCamera',
  'weapon1',
  'weapon2',
  'weapon3',
  'clearBuilds',
];

const RESERVED_CODES = new Set(['Escape', 'KeyW', 'KeyA', 'KeyS', 'KeyD', 'Space']);

export function BuildKeybindPanel({ keybinds, onChange, onClose }: BuildKeybindPanelProps) {
  const [capturing, setCapturing] = useState<BuildKeybindAction | null>(null);

  useEffect(() => {
    if (!capturing) return;
    const onKeyDown = (e: KeyboardEvent) => {
      e.preventDefault();
      e.stopPropagation();
      if (e.code === 'Escape') {
        setCapturing(null);
        return;
      }
      if (RESERVED_CODES.has(e.code)) return;

      const next: BuildKeybinds = { ...keybinds };
      const prevCode = next[capturing];
      // Swap if another build action already uses this key
      for (const action of ACTION_ORDER) {
        if (action !== capturing && next[action] === e.code) {
          next[action] = prevCode;
        }
      }
      next[capturing] = e.code;
      onChange(next);
      setCapturing(null);
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [capturing, keybinds, onChange]);

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-black/72 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="建築モード キー配置カスタマイズ"
    >
      <div className="surface-luxe w-full max-w-lg rounded-lg p-5">
        <div className="flex items-center justify-between border-b border-white/10 pb-3">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-[#38bdf8]" />
            <h2 className="font-display text-xl font-bold tracking-wider text-white">
              建築キー配置カスタマイズ
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="flex h-7 w-7 items-center justify-center rounded border border-white/10 bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <p className="mt-2.5 text-[11px] text-slate-400">
          変更したい項目をクリックして割り当てたいキーを押してください（移動 WASD / ジャンプ Space / しゃがみ Ctrl / リロード R / 編集リセット 右クリック は固定）。
        </p>

        <div className="mt-3 grid grid-cols-1 gap-1.5 sm:grid-cols-2">
          {ACTION_ORDER.map((action) => {
            const isListening = capturing === action;
            return (
              <div
                key={action}
                className="flex items-center justify-between rounded border border-white/10 bg-white/[0.03] px-3 py-2"
              >
                <span className="text-xs font-medium text-slate-200">
                  {BUILD_KEYBIND_LABELS[action]}
                </span>
                <button
                  type="button"
                  data-testid={`keybind-${action}`}
                  onClick={() => setCapturing(isListening ? null : action)}
                  className={`min-w-[68px] rounded border px-2.5 py-1 font-mono text-xs font-bold transition-colors ${
                    isListening
                      ? 'border-[#38bdf8] bg-[#38bdf8]/25 text-white'
                      : 'border-white/15 bg-[#0f131b] text-[#e2d5be] hover:border-[#38bdf8]/60 hover:text-white'
                  }`}
                >
                  {isListening ? 'キー入力...' : formatKeyCodeLabel(keybinds[action])}
                </button>
              </div>
            );
          })}
        </div>

        <div className="mt-4 flex items-center justify-between border-t border-white/10 pt-3">
          <button
            type="button"
            onClick={() => {
              setCapturing(null);
              onChange({ ...DEFAULT_BUILD_KEYBINDS });
            }}
            className="flex items-center gap-1.5 rounded border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-semibold text-slate-300 transition-colors hover:bg-white/10 hover:text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            初期配置に戻す (Z/X/C/V · F)
          </button>
          <button
            type="button"
            onClick={onClose}
            className="btn-primary-luxe rounded px-4 py-1.5 text-xs font-bold text-white"
          >
            完了
          </button>
        </div>
      </div>
    </div>
  );
}
