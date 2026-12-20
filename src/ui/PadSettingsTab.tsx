import { useEffect, useMemo, useRef } from 'react';
import type {
  InputDeviceMode,
  PadButtonLayout,
  PadSettings,
} from '../types/settings';
import {
  ALC_PRESETS,
  applyResponseCurveStage2,
  computeAlcCurveExponent,
  normalizeStickStage1,
  type AlcParams,
  type AlcPresetId,
  type Stage1StickResult,
} from '../math/alcController';
import { AA_STRENGTH_PRESETS } from '../math/aimAssist';

interface PadSettingsTabProps {
  pad: PadSettings;
  onChange: (next: PadSettings) => void;
}

const _stage1Scratch: Stage1StickResult = {
  rawX: 0,
  rawY: 0,
  radius: 0,
  normalizedMag: 0,
  unitX: 0,
  unitY: 0,
  isAtOuter: false,
};

export function PadSettingsTab({ pad, onChange }: PadSettingsTabProps) {
  // Live monitor refs (updated directly via rAF ONLY while this tab is mounted)
  const statusRef = useRef<HTMLDivElement | null>(null);
  const rawDotRef = useRef<SVGCircleElement | null>(null);
  const outLineRef = useRef<SVGLineElement | null>(null);
  const outDotRef = useRef<SVGCircleElement | null>(null);
  const driftTextRef = useRef<HTMLDivElement | null>(null);
  const outerFlagRef = useRef<HTMLSpanElement | null>(null);
  const shootBadgeRef = useRef<HTMLSpanElement | null>(null);
  const adsBadgeRef = useRef<HTMLSpanElement | null>(null);
  const retryBadgeRef = useRef<HTMLSpanElement | null>(null);
  const pauseBadgeRef = useRef<HTMLSpanElement | null>(null);
  const jumpBadgeRef = useRef<HTMLSpanElement | null>(null);
  const crouchBadgeRef = useRef<HTMLSpanElement | null>(null);

  const alcRef = useRef<AlcParams>(pad.alcV3);
  const swapRef = useRef(pad.swapTriggersBumpers);
  const layoutRef = useRef<PadButtonLayout>(pad.buttonLayout);
  alcRef.current = pad.alcV3;
  swapRef.current = pad.swapTriggersBumpers;
  layoutRef.current = pad.buttonLayout;

  const updatePad = (patch: Partial<PadSettings>) => {
    onChange({ ...pad, ...patch });
  };

  const updateAlc = (patch: Partial<AlcParams>) => {
    onChange({
      ...pad,
      alcPresetId: 'custom_alc',
      sensMode: 'alc',
      alcV3: { ...pad.alcV3, ...patch },
    });
  };

  const applyPreset = (id: Exclude<AlcPresetId, 'custom_alc'>) => {
    const preset = ALC_PRESETS[id];
    onChange({
      ...pad,
      alcPresetId: id,
      sensMode: 'alc',
      alcV3: { ...preset.params },
    });
  };

  useEffect(() => {
    let rafId = 0;
    let disposed = false;

    const tick = () => {
      if (disposed) return;

      let gp: Gamepad | null = null;
      if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
        try {
          const pads = navigator.getGamepads();
          for (let i = 0; i < pads.length; i++) {
            const p = pads[i];
            if (p && p.connected) {
              gp = p;
              break;
            }
          }
        } catch {
          gp = null;
        }
      }

      const params = alcRef.current;
      const rx = gp ? (gp.axes[2] ?? 0) : 0;
      const ry = gp ? (gp.axes[3] ?? 0) : 0;

      const s1 = normalizeStickStage1(rx, ry, params.deadzone, params.outerThreshold, _stage1Scratch);
      const curved = applyResponseCurveStage2(s1.normalizedMag, params.responseCurve);
      const outX = s1.unitX * curved;
      const outY = s1.unitY * curved;

      const cx = 64;
      const cy = 64;
      const rad = 52;
      if (rawDotRef.current) {
        rawDotRef.current.setAttribute('cx', String(cx + Math.max(-1, Math.min(1, rx)) * rad));
        rawDotRef.current.setAttribute('cy', String(cy + Math.max(-1, Math.min(1, ry)) * rad));
      }
      if (outLineRef.current) {
        outLineRef.current.setAttribute('x2', String(cx + outX * rad));
        outLineRef.current.setAttribute('y2', String(cy + outY * rad));
      }
      if (outDotRef.current) {
        outDotRef.current.setAttribute('cx', String(cx + outX * rad));
        outDotRef.current.setAttribute('cy', String(cy + outY * rad));
      }

      if (statusRef.current) {
        if (gp) {
          const shortName = gp.id.length > 36 ? `${gp.id.slice(0, 36)}…` : gp.id;
          statusRef.current.textContent = `接続中: ${shortName}`;
          statusRef.current.style.color = '#4ade80';
        } else {
          statusRef.current.textContent = 'コントローラーの任意ボタンを押して接続';
          statusRef.current.style.color = '#fbbf24';
        }
      }

      if (driftTextRef.current) {
        driftTextRef.current.textContent = `rawX ${rx.toFixed(3)} · rawY ${ry.toFixed(3)} · r ${s1.radius.toFixed(3)} · out ${curved.toFixed(3)}`;
      }
      if (outerFlagRef.current) {
        outerFlagRef.current.textContent = s1.isAtOuter ? '外径到達' : '通常域';
        outerFlagRef.current.style.color = s1.isAtOuter ? '#fbbf24' : '#64748b';
      }

      const shootIdx = swapRef.current ? 5 : 7;
      const adsIdx = swapRef.current ? 4 : 6;
      const readVal = (idx: number) => (gp && gp.buttons[idx] ? gp.buttons[idx].value : 0);
      const isDown = (idx: number, thr = 0.5) =>
        Boolean(gp && gp.buttons[idx] && (gp.buttons[idx].pressed || gp.buttons[idx].value >= thr));

      const setBadge = (el: HTMLSpanElement | null, active: boolean, label?: string) => {
        if (!el) return;
        if (label !== undefined) el.textContent = label;
        el.style.backgroundColor = active ? '#ff3b5c' : 'rgba(255,255,255,0.06)';
        el.style.color = active ? '#ffffff' : '#94a3b8';
      };

      const sv = readVal(shootIdx);
      const av = readVal(adsIdx);
      setBadge(
        shootBadgeRef.current,
        sv > 0.1 || isDown(shootIdx, 0.1),
        `${swapRef.current ? 'R1' : 'R2'} 射撃 ${Math.round(sv * 100)}%`,
      );
      setBadge(
        adsBadgeRef.current,
        av > 0.1 || isDown(adsIdx, 0.1),
        `${swapRef.current ? 'L1' : 'L2'} ADS ${Math.round(av * 100)}%`,
      );
      setBadge(retryBadgeRef.current, isDown(3) || isDown(8));
      setBadge(pauseBadgeRef.current, isDown(9));
      const jumpActive =
        isDown(0) ||
        (layoutRef.current === 'bumper_jumper' && !swapRef.current && isDown(4));
      const crouchActive =
        isDown(1) || (layoutRef.current === 'button_puncher' && isDown(11));
      setBadge(jumpBadgeRef.current, jumpActive);
      setBadge(crouchBadgeRef.current, crouchActive);

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
    };
  }, []);

  // Build SVG response curve polyline points in real time
  const alc = pad.alcV3;
  const curveExp = computeAlcCurveExponent(alc.responseCurve);
  const curvePoints = useMemo(() => {
    const pts: string[] = [];
    const w = 128;
    const h = 104;
    const padX = 14;
    const padY = 12;
    const innerW = w - padX * 2;
    const innerH = h - padY * 2;
    for (let i = 0; i <= 32; i++) {
      const m = i / 32;
      const mp = applyResponseCurveStage2(m, alc.responseCurve);
      const x = padX + m * innerW;
      const y = h - padY - mp * innerH;
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    return pts.join(' ');
  }, [alc.responseCurve]);

  const stickRad = 52;
  const dzR = Math.max(0, alc.deadzone * stickRad);
  const outerR = Math.max(dzR + 2, (1 - alc.outerThreshold) * stickRad);

  return (
    <div className="space-y-5">
      {/* Live Visualizer Row: Right Stick Monitor + Response Curve Graph */}
      <div className="grid grid-cols-1 gap-3 rounded border border-white/10 bg-[#0b0e14] p-3.5 md:grid-cols-[140px_160px_1fr]">
        {/* Circular Right-Stick Monitor */}
        <div className="flex flex-col items-center">
          <svg width="128" height="128" viewBox="0 0 128 128" className="shrink-0">
            <circle
              cx="64"
              cy="64"
              r={stickRad}
              fill="#141821"
              stroke="rgba(255,255,255,0.18)"
              strokeWidth="1.5"
            />
            {/* Outer threshold ring */}
            <circle
              cx="64"
              cy="64"
              r={outerR}
              fill="none"
              stroke="rgba(251,191,36,0.55)"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            {/* Cross axes */}
            <line x1="12" y1="64" x2="116" y2="64" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
            <line x1="64" y1="12" x2="64" y2="116" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
            {/* Inner deadzone circle (0% renders no deadzone fill) */}
            {dzR > 0.5 && (
              <circle
                cx="64"
                cy="64"
                r={dzR}
                fill="rgba(255,59,92,0.14)"
                stroke="rgba(255,59,92,0.7)"
                strokeWidth="1"
                strokeDasharray="2 2"
              />
            )}
            {/* Normalized curved output vector line */}
            <line
              ref={outLineRef}
              x1="64"
              y1="64"
              x2="64"
              y2="64"
              stroke="#ff3b5c"
              strokeWidth="2"
              strokeLinecap="round"
            />
            {/* Raw stick input dot */}
            <circle ref={rawDotRef} cx="64" cy="64" r="4" fill="#94a3b8" opacity="0.9" />
            {/* Normalized curved output dot */}
            <circle ref={outDotRef} cx="64" cy="64" r="3.5" fill="#ff3b5c" />
          </svg>
          <div className="mt-1 text-[10px] text-slate-500">右スティック (DZ {Math.round(alc.deadzone * 100)}%)</div>
        </div>

        {/* Live Response Curve Graph */}
        <div className="flex flex-col items-center justify-center">
          <svg width="144" height="116" viewBox="0 0 128 104" className="rounded border border-white/8 bg-[#12161e]">
            {/* Grid */}
            <line x1="14" y1="92" x2="114" y2="92" stroke="rgba(255,255,255,0.2)" strokeWidth="1" />
            <line x1="14" y1="12" x2="14" y2="92" stroke="rgba(255,255,255,0.2)" strokeWidth="1" />
            {/* Linear reference dashed diagonal */}
            <line
              x1="14"
              y1="92"
              x2="114"
              y2="12"
              stroke="rgba(148,163,184,0.35)"
              strokeWidth="1"
              strokeDasharray="3 3"
            />
            {/* Actual ALC response curve */}
            <polyline
              fill="none"
              stroke="#ff3b5c"
              strokeWidth="2.2"
              points={curvePoints}
            />
            <text x="64" y="101" textAnchor="middle" fill="#64748b" fontSize="8">
              入力 (0 → 1)
            </text>
            <text x="16" y="10" fill="#94a3b8" fontSize="8">
              m^{curveExp.toFixed(2)}
            </text>
          </svg>
          <div className="mt-1 text-[10px] text-slate-500">
            反応曲線: {Math.round(alc.responseCurve)} ({alc.responseCurve === 0 ? 'リニア' : alc.responseCurve === 10 ? 'クラシック' : 'カスタム'})
          </div>
        </div>

        {/* Connection status, Drift Readout & Live Button Badges */}
        <div className="flex flex-col justify-center gap-2 text-xs">
          <div>
            <div className="flex items-center justify-between gap-2">
              <span className="font-semibold text-white">コントローラー接続状態</span>
              <span ref={outerFlagRef} className="font-mono text-[10px] text-slate-500">
                通常域
              </span>
            </div>
            <div ref={statusRef} className="mt-0.5 text-[11px] text-amber-400">
              コントローラーの任意ボタンを押して接続
            </div>
          </div>

          <div
            ref={driftTextRef}
            className="rounded border border-white/8 bg-[#12161e] px-2.5 py-1.5 font-mono text-[11px] tabular text-slate-200"
          >
            rawX 0.000 · rawY 0.000 · r 0.000 · out 0.000
          </div>

          <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
            <span ref={shootBadgeRef} className="rounded px-2 py-0.5 text-slate-400">
              {pad.swapTriggersBumpers ? 'R1' : 'R2'} 射撃 0%
            </span>
            <span ref={adsBadgeRef} className="rounded px-2 py-0.5 text-slate-400">
              {pad.swapTriggersBumpers ? 'L1' : 'L2'} ADS 0%
            </span>
            <span ref={jumpBadgeRef} className="rounded px-2 py-0.5 text-slate-400">
              跳躍 ({pad.buttonLayout === 'bumper_jumper' && !pad.swapTriggersBumpers ? '✕/L1' : '✕/A'})
            </span>
            <span ref={crouchBadgeRef} className="rounded px-2 py-0.5 text-slate-400">
              屈み ({pad.buttonLayout === 'button_puncher' ? '○/R3' : '○/B'})
            </span>
            <span ref={retryBadgeRef} className="rounded px-2 py-0.5 text-slate-400">
              リトライ (△/Y・View)
            </span>
            <span ref={pauseBadgeRef} className="rounded px-2 py-0.5 text-slate-400">
              ポーズ (Options)
            </span>
          </div>
        </div>
      </div>

      {/* Input Mode & Built-in ALC Presets */}
      <div className="grid grid-cols-1 gap-4 border-t border-white/10 pt-4 sm:grid-cols-2">
        <div className="space-y-2">
          <span className="text-xs font-semibold text-white">入力デバイス切替</span>
          <div className="flex gap-1.5">
            {(
              [
                { id: 'auto', label: '自動検出' },
                { id: 'mouse', label: 'マウス固定' },
                { id: 'pad', label: 'PAD 固定' },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => updatePad({ inputDeviceMode: m.id as InputDeviceMode })}
                className={`flex-1 whitespace-nowrap rounded py-1.5 text-xs font-semibold transition-colors ${
                  pad.inputDeviceMode === m.id
                    ? 'bg-[#ff3b5c] text-white'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                {m.label}
              </button>
            ))}
          </div>
        </div>

        <div className="space-y-2">
          <span className="text-xs font-semibold text-white">ALC 内蔵プリセット</span>
          <div className="flex flex-wrap gap-1.5">
            {(['3-3_balanced', '4-3_linear_small', '4-3_linear_none', '4-3_classic'] as const).map((id) => (
              <button
                key={id}
                type="button"
                onClick={() => applyPreset(id)}
                className={`whitespace-nowrap rounded px-2.5 py-1.5 text-[11px] font-semibold transition-colors ${
                  pad.alcPresetId === id
                    ? 'bg-white text-[#12161d]'
                    : 'border border-white/10 bg-white/5 text-slate-300 hover:border-[#ff3b5c] hover:text-white'
                }`}
              >
                {ALC_PRESETS[id].label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* 2-Layer Aim Assist Controls (0.0 .. 1.0) */}
      <div className="space-y-3 border-t border-white/10 pt-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span className="text-xs font-semibold text-white">
            エイムアシスト（減速 ＋ 0msローテーショナルAA）
          </span>
          <span className="font-mono text-sm font-semibold tabular text-[#ff758f]">
            {pad.aaStrength.toFixed(2)}
          </span>
        </div>

        <div className="flex flex-wrap gap-1.5">
          {AA_STRENGTH_PRESETS.map((p) => {
            const active = Math.abs(pad.aaStrength - p.value) < 0.005;
            return (
              <button
                key={p.value}
                type="button"
                onClick={() => updatePad({ aaStrength: p.value })}
                className={`flex-1 rounded px-2.5 py-1.5 text-center text-xs font-semibold transition-colors ${
                  active
                    ? 'bg-[#ff3b5c] text-white'
                    : 'bg-white/5 text-slate-300 hover:bg-white/10'
                }`}
              >
                <span className="font-mono">{p.label}</span>
                <span className="ml-1 text-[10px] opacity-80">{p.hint}</span>
              </button>
            );
          })}
        </div>

        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={pad.aaStrength}
          onChange={(e) => updatePad({ aaStrength: Number(e.target.value) })}
          className="w-full"
        />

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="block space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">バブル半径倍率</span>
              <span className="font-mono tabular text-white">{pad.aaBubbleScale.toFixed(2)}x</span>
            </div>
            <input
              type="range"
              min={1.0}
              max={2.5}
              step={0.05}
              value={pad.aaBubbleScale}
              onChange={(e) => updatePad({ aaBubbleScale: Number(e.target.value) })}
              className="w-full"
            />
          </label>
          <label className="block space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">有効距離上限</span>
              <span className="font-mono tabular text-white">{Math.round(pad.aaMaxDistance)} m</span>
            </div>
            <input
              type="range"
              min={15}
              max={80}
              step={1}
              value={pad.aaMaxDistance}
              onChange={(e) => updatePad({ aaMaxDistance: Number(e.target.value) })}
              className="w-full"
            />
          </label>
        </div>

        <div className="flex flex-wrap gap-2.5 text-[11px] text-slate-300">
          <label className="flex cursor-pointer items-center gap-2 rounded border border-white/10 bg-[#0b0e14] px-2.5 py-1.5">
            <input
              type="checkbox"
              checked={pad.aaAlwaysOnTest}
              onChange={(e) => updatePad({ aaAlwaysOnTest: e.target.checked })}
              className="h-3.5 w-3.5 accent-[#ff3b5c]"
            />
            常時発動テスト（完全静止時もローテーショナルAA）
          </label>
          <label className="flex cursor-pointer items-center gap-2 rounded border border-white/10 bg-[#0b0e14] px-2.5 py-1.5">
            <input
              type="checkbox"
              checked={pad.showAaIndicator}
              onChange={(e) => updatePad({ showAaIndicator: e.target.checked })}
              className="h-3.5 w-3.5 accent-[#ff3b5c]"
            />
            HUDに AA 作動インジケータ表示
          </label>
        </div>
      </div>

      {/* Button Layout & Options */}
      <div className="grid grid-cols-1 gap-3 border-t border-white/10 pt-4 sm:grid-cols-2">
        <label className="block space-y-1">
          <span className="text-xs font-semibold text-white">ボタン配置</span>
          <select
            value={pad.buttonLayout}
            onChange={(e) => updatePad({ buttonLayout: e.target.value as PadButtonLayout })}
            className="w-full rounded border border-white/15 bg-[#0b0e14] px-2.5 py-2 text-xs text-white"
          >
            <option value="default">標準（✕/A 跳躍 · ○/B 屈み）</option>
            <option value="bumper_jumper">バンパージャンパー（L1/LB 跳躍）</option>
            <option value="button_puncher">ボタンパンチャー（R3 屈み）</option>
          </select>
        </label>

        <label className="block space-y-1">
          <div className="flex justify-between text-xs">
            <span className="font-semibold text-white">左スティック デッドゾーン</span>
            <span className="font-mono tabular text-white">
              {Math.round(pad.leftStickDeadzone * 100)}%
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={0.3}
            step={0.01}
            value={pad.leftStickDeadzone}
            onChange={(e) => updatePad({ leftStickDeadzone: Number(e.target.value) })}
            className="w-full"
          />
        </label>
      </div>

      <div className="flex flex-wrap gap-2.5 text-xs text-slate-300">
        <label className="flex cursor-pointer items-center gap-2 rounded border border-white/10 bg-[#0b0e14] px-3 py-1.5">
          <input
            type="checkbox"
            checked={pad.swapTriggersBumpers}
            onChange={(e) => updatePad({ swapTriggersBumpers: e.target.checked })}
            className="h-4 w-4 accent-[#ff3b5c]"
          />
          R1/RB射撃 · L1/LB ADS に入れ替え
        </label>
        <label className="flex cursor-pointer items-center gap-2 rounded border border-white/10 bg-[#0b0e14] px-3 py-1.5">
          <input
            type="checkbox"
            checked={pad.invertY}
            onChange={(e) => updatePad({ invertY: e.target.checked })}
            className="h-4 w-4 accent-[#ff3b5c]"
          />
          上下反転
        </label>
        <label className="flex cursor-pointer items-center gap-2 rounded border border-white/10 bg-[#0b0e14] px-3 py-1.5">
          <input
            type="checkbox"
            checked={pad.usePerOpticAdsScale}
            onChange={(e) => updatePad({ usePerOpticAdsScale: e.target.checked })}
            className="h-4 w-4 accent-[#ff3b5c]"
          />
          スコープ倍率別 ADS スケーリング
        </label>
      </div>

      {/* ALC 3-Stage Detailed Sliders */}
      <div className="space-y-3 border-t border-white/10 pt-4">
        <div className="text-xs font-semibold text-white">
          ALC 詳細パラメータ（{pad.alcPresetId === 'custom_alc' ? 'カスタム ALC' : ALC_PRESETS[pad.alcPresetId].label}）
        </div>
        <div className="grid grid-cols-1 gap-x-5 gap-y-3 sm:grid-cols-3">
          <label className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">内径デッドゾーン</span>
              <span className="font-mono tabular text-white">{Math.round(alc.deadzone * 100)}%</span>
            </div>
            <input
              type="range"
              min={0}
              max={0.3}
              step={0.01}
              value={alc.deadzone}
              onChange={(e) => updateAlc({ deadzone: Number(e.target.value) })}
              className="w-full"
            />
          </label>

          <label className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">外径しきい値</span>
              <span className="font-mono tabular text-white">{Math.round(alc.outerThreshold * 100)}%</span>
            </div>
            <input
              type="range"
              min={0.01}
              max={0.1}
              step={0.01}
              value={alc.outerThreshold}
              onChange={(e) => updateAlc({ outerThreshold: Number(e.target.value) })}
              className="w-full"
            />
          </label>

          <label className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">反応曲線 (0〜30)</span>
              <span className="font-mono tabular text-white">{Math.round(alc.responseCurve)}</span>
            </div>
            <input
              type="range"
              min={0}
              max={30}
              step={1}
              value={alc.responseCurve}
              onChange={(e) => updateAlc({ responseCurve: Number(e.target.value) })}
              className="w-full"
            />
          </label>

          <label className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">腰撃ち 左右速度</span>
              <span className="font-mono tabular text-white">{alc.hipYawSpeed}°/s</span>
            </div>
            <input
              type="range"
              min={60}
              max={500}
              step={1}
              value={alc.hipYawSpeed}
              onChange={(e) => updateAlc({ hipYawSpeed: Number(e.target.value) })}
              className="w-full"
            />
          </label>

          <label className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">腰撃ち 上下速度</span>
              <span className="font-mono tabular text-white">{alc.hipPitchSpeed}°/s</span>
            </div>
            <input
              type="range"
              min={50}
              max={500}
              step={1}
              value={alc.hipPitchSpeed}
              onChange={(e) => updateAlc({ hipPitchSpeed: Number(e.target.value) })}
              className="w-full"
            />
          </label>

          <label className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">外径加速（左右）</span>
              <span className="font-mono tabular text-white">{alc.hipExtraYawSpeed}°/s</span>
            </div>
            <input
              type="range"
              min={0}
              max={250}
              step={5}
              value={alc.hipExtraYawSpeed}
              onChange={(e) => updateAlc({ hipExtraYawSpeed: Number(e.target.value) })}
              className="w-full"
            />
          </label>

          <label className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">外径加速（上下）</span>
              <span className="font-mono tabular text-white">{alc.hipExtraPitchSpeed}°/s</span>
            </div>
            <input
              type="range"
              min={0}
              max={250}
              step={5}
              value={alc.hipExtraPitchSpeed}
              onChange={(e) => updateAlc({ hipExtraPitchSpeed: Number(e.target.value) })}
              className="w-full"
            />
          </label>

          <label className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">加速付与時間</span>
              <span className="font-mono tabular text-white">{alc.hipRampUpTimeSec.toFixed(2)}s</span>
            </div>
            <input
              type="range"
              min={0}
              max={1.0}
              step={0.02}
              value={alc.hipRampUpTimeSec}
              onChange={(e) => updateAlc({ hipRampUpTimeSec: Number(e.target.value) })}
              className="w-full"
            />
          </label>

          <label className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">加速ディレイ</span>
              <span className="font-mono tabular text-white">{alc.hipRampUpDelaySec.toFixed(2)}s</span>
            </div>
            <input
              type="range"
              min={0}
              max={0.6}
              step={0.02}
              value={alc.hipRampUpDelaySec}
              onChange={(e) => updateAlc({ hipRampUpDelaySec: Number(e.target.value) })}
              className="w-full"
            />
          </label>

          <label className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">ADS 左右速度</span>
              <span className="font-mono tabular text-white">{alc.adsYawSpeed}°/s</span>
            </div>
            <input
              type="range"
              min={40}
              max={500}
              step={1}
              value={alc.adsYawSpeed}
              onChange={(e) => updateAlc({ adsYawSpeed: Number(e.target.value) })}
              className="w-full"
            />
          </label>

          <label className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">ADS 上下速度</span>
              <span className="font-mono tabular text-white">{alc.adsPitchSpeed}°/s</span>
            </div>
            <input
              type="range"
              min={30}
              max={500}
              step={1}
              value={alc.adsPitchSpeed}
              onChange={(e) => updateAlc({ adsPitchSpeed: Number(e.target.value) })}
              className="w-full"
            />
          </label>

          <label className="space-y-1">
            <div className="flex justify-between text-[11px]">
              <span className="text-slate-300">ADS 加速（左右）</span>
              <span className="font-mono tabular text-white">{alc.adsExtraYawSpeed}°/s</span>
            </div>
            <input
              type="range"
              min={0}
              max={250}
              step={5}
              value={alc.adsExtraYawSpeed}
              onChange={(e) => updateAlc({ adsExtraYawSpeed: Number(e.target.value) })}
              className="w-full"
            />
          </label>
        </div>
      </div>
    </div>
  );
}
