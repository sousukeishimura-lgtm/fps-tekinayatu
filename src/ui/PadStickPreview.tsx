import { useEffect, useRef } from 'react';
import type { PadSettings } from '../types/settings';
import { processStickInput, resolveEffectivePadProfile, type StickOutput } from '../math/apexPad';

interface PadStickPreviewProps {
  padSettings: PadSettings;
}

const _stickOut: StickOutput = {
  x: 0,
  y: 0,
  rawMag: 0,
  scaledMag: 0,
  curvedMag: 0,
  atOuterEdge: false,
};

/**
 * Lightweight live Gamepad stick & button monitor rendered ONLY while the
 * Settings PAD tab is open (zero overhead during active training).
 */
export function PadStickPreview({ padSettings }: PadStickPreviewProps) {
  const statusRef = useRef<HTMLDivElement | null>(null);
  const rawDotRef = useRef<SVGCircleElement | null>(null);
  const outDotRef = useRef<SVGCircleElement | null>(null);
  const coordsRef = useRef<HTMLDivElement | null>(null);
  const shootBadgeRef = useRef<HTMLSpanElement | null>(null);
  const adsBadgeRef = useRef<HTMLSpanElement | null>(null);
  const retryBadgeRef = useRef<HTMLSpanElement | null>(null);
  const pauseBadgeRef = useRef<HTMLSpanElement | null>(null);

  const profileRef = useRef(resolveEffectivePadProfile(padSettings));
  const swapRef = useRef(padSettings.swapTriggersBumpers);
  profileRef.current = resolveEffectivePadProfile(padSettings);
  swapRef.current = padSettings.swapTriggersBumpers;

  useEffect(() => {
    let rafId = 0;
    let disposed = false;

    const update = () => {
      if (disposed) return;

      let gp: Gamepad | null = null;
      if (typeof navigator !== 'undefined' && typeof navigator.getGamepads === 'function') {
        try {
          const pads = navigator.getGamepads();
          for (let i = 0; i < pads.length; i++) {
            if (pads[i] && pads[i]!.connected) {
              gp = pads[i];
              break;
            }
          }
        } catch {
          gp = null;
        }
      }

      const p = profileRef.current;
      const rx = gp ? gp.axes[2] ?? 0 : 0;
      const ry = gp ? gp.axes[3] ?? 0 : 0;

      processStickInput(rx, ry, p.deadzone, p.outerThreshold, p.responseCurve, _stickOut);

      const radiusPx = 44;
      if (rawDotRef.current) {
        rawDotRef.current.setAttribute('cx', String(56 + rx * radiusPx));
        rawDotRef.current.setAttribute('cy', String(56 + ry * radiusPx));
      }
      if (outDotRef.current) {
        outDotRef.current.setAttribute('cx', String(56 + _stickOut.x * radiusPx));
        outDotRef.current.setAttribute('cy', String(56 + _stickOut.y * radiusPx));
      }

      if (statusRef.current) {
        if (gp) {
          const shortName = gp.id.length > 34 ? `${gp.id.slice(0, 34)}…` : gp.id;
          statusRef.current.textContent = `接続中: ${shortName}`;
          statusRef.current.style.color = '#4ade80';
        } else {
          statusRef.current.textContent = '未接続（PADのボタンを押すと認識されます）';
          statusRef.current.style.color = '#94a3b8';
        }
      }

      if (coordsRef.current) {
        coordsRef.current.textContent = `RAW (${rx.toFixed(2)}, ${ry.toFixed(2)}) · OUT ${_stickOut.curvedMag.toFixed(2)}`;
      }

      const shootIdx = swapRef.current ? 5 : 7;
      const adsIdx = swapRef.current ? 4 : 6;
      const setBtn = (el: HTMLSpanElement | null, active: boolean) => {
        if (!el) return;
        el.style.backgroundColor = active ? '#ff3b5c' : 'rgba(255,255,255,0.06)';
        el.style.color = active ? '#ffffff' : '#94a3b8';
      };

      const isPressed = (idx: number) => {
        if (!gp || !gp.buttons[idx]) return false;
        return gp.buttons[idx].pressed || gp.buttons[idx].value >= 0.35;
      };

      setBtn(shootBadgeRef.current, isPressed(shootIdx));
      setBtn(adsBadgeRef.current, isPressed(adsIdx));
      setBtn(retryBadgeRef.current, isPressed(2));
      setBtn(pauseBadgeRef.current, isPressed(9));

      rafId = requestAnimationFrame(update);
    };

    rafId = requestAnimationFrame(update);
    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
    };
  }, []);

  const profile = resolveEffectivePadProfile(padSettings);
  const radiusPx = 44;
  const dzR = Math.max(2, profile.deadzone * radiusPx);
  const outerR = Math.max(dzR + 4, (1 - profile.outerThreshold) * radiusPx);

  return (
    <div className="flex flex-col items-center gap-3 rounded border border-white/10 bg-[#0b0e14] p-3.5 sm:flex-row sm:items-center sm:gap-5">
      <svg width="112" height="112" viewBox="0 0 112 112" className="shrink-0">
        {/* Outer stick boundary */}
        <circle
          cx="56"
          cy="56"
          r={radiusPx}
          fill="#141821"
          stroke="rgba(255,255,255,0.16)"
          strokeWidth="1.5"
        />
        {/* Outer threshold ring */}
        <circle
          cx="56"
          cy="56"
          r={outerR}
          fill="none"
          stroke="rgba(251,191,36,0.45)"
          strokeWidth="1"
          strokeDasharray="3 3"
        />
        {/* Crosshair center axes */}
        <line x1="12" y1="56" x2="100" y2="56" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
        <line x1="56" y1="12" x2="56" y2="100" stroke="rgba(255,255,255,0.08)" strokeWidth="1" />
        {/* Inner radial deadzone */}
        <circle
          cx="56"
          cy="56"
          r={dzR}
          fill="rgba(255,59,92,0.12)"
          stroke="rgba(255,59,92,0.65)"
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        {/* Raw stick input dot */}
        <circle ref={rawDotRef} cx="56" cy="56" r="4" fill="#94a3b8" opacity="0.85" />
        {/* Curved output dot */}
        <circle ref={outDotRef} cx="56" cy="56" r="3.5" fill="#ff3b5c" />
      </svg>

      <div className="flex flex-1 flex-col gap-2 text-xs">
        <div>
          <div className="font-semibold text-white">右スティック リアルタイム確認</div>
          <div ref={statusRef} className="mt-0.5 text-[11px] text-slate-400">
            未接続（PADのボタンを押すと認識されます）
          </div>
        </div>

        <div ref={coordsRef} className="font-mono text-[11px] tabular text-slate-300">
          RAW (0.00, 0.00) · OUT 0.00
        </div>

        <div className="flex flex-wrap gap-1.5 font-mono text-[10px]">
          <span ref={shootBadgeRef} className="rounded px-2 py-0.5 text-slate-400">
            射撃 ({padSettings.swapTriggersBumpers ? 'R1' : 'R2'})
          </span>
          <span ref={adsBadgeRef} className="rounded px-2 py-0.5 text-slate-400">
            ADS ({padSettings.swapTriggersBumpers ? 'L1' : 'L2'})
          </span>
          <span ref={retryBadgeRef} className="rounded px-2 py-0.5 text-slate-400">
            リトライ (□/X)
          </span>
          <span ref={pauseBadgeRef} className="rounded px-2 py-0.5 text-slate-400">
            ポーズ (Options)
          </span>
        </div>

        <div className="text-[10px] text-slate-500">
          灰点: 生入力 / 赤点: 反応曲線後 · 赤円: デッドゾーン ({Math.round(profile.deadzone * 100)}%) · 黄円: 外周 ({Math.round(profile.outerThreshold * 100)}%)
        </div>
      </div>
    </div>
  );
}
