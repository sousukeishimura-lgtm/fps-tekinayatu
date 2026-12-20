import {
  DIRECTION_8_ORDER,
  type Direction8,
  type DirectionBiasEntry,
  type TelemetrySummary,
  type TimeBucketEntry,
} from '../types/telemetry';

export interface TelemetryFrameInput {
  elapsedSec: number;
  dt: number;
  isOnTarget: boolean;
  /** Screen-right positive yaw delta (deg) applied this frame */
  frameYawDeltaDeg: number;
  /** Screen-up positive pitch delta (deg) applied this frame */
  framePitchDeltaDeg: number;
  /** Current angular error from camera forward to active target center (deg) */
  targetAngularErrorDeg: number | null;
  /** Horizontal angular offset to active target center (screen-right positive, deg) */
  targetOffsetYawDeg: number | null;
  /** Vertical angular offset to active target center (screen-up positive, deg) */
  targetOffsetPitchDeg: number | null;
}

export interface TelemetryFinalizeOptions {
  durationSec: number;
  kills: number;
  shots: number;
  hits: number;
  accuracyPct: number;
  magSize: number;
}

const BUCKET_COUNT = 6;
const REACTION_MIN_MS = 80;
const REACTION_MAX_MS = 800;
const REACTION_CUMULATIVE_DEG = 0.25;
const AIM_RING_SIZE = 32;
const RECENT_AIM_WINDOW_SEC = 0.1; // 100ms lookback for 8-direction bias
const MAX_PENDING_REVERSALS = 8;

function finitePctOrNull(v: number | null): number | null {
  if (v === null || !Number.isFinite(v)) return null;
  return Math.max(0, Math.min(100, v));
}

function finiteOrNull(v: number | null): number | null {
  if (v === null || !Number.isFinite(v)) return null;
  return v;
}

function computeMean(values: number[]): number | null {
  let sum = 0;
  let count = 0;
  for (let i = 0; i < values.length; i++) {
    const v = values[i];
    if (Number.isFinite(v)) {
      sum += v;
      count += 1;
    }
  }
  return count > 0 ? sum / count : null;
}

function computeMedian(values: number[]): number | null {
  const finite: number[] = [];
  for (let i = 0; i < values.length; i++) {
    if (Number.isFinite(values[i])) finite.push(values[i]);
  }
  if (finite.length === 0) return null;
  finite.sort((a, b) => a - b);
  const mid = finite.length >> 1;
  return finite.length % 2 === 1 ? finite[mid] : (finite[mid - 1] + finite[mid]) * 0.5;
}

/**
 * Classifies a screen-space aim delta vector (dx = right+, dy = up+) into 8 compass directions.
 * Returns index 0..7 matching DIRECTION_8_ORDER, or -1 if negligible.
 */
export function classifyDirection8(dx: number, dy: number): number {
  if (!Number.isFinite(dx) || !Number.isFinite(dy)) return -1;
  const mag = Math.hypot(dx, dy);
  if (mag < 0.08) return -1;
  // Angle in [-PI, PI], 0 = East (+dx), PI/2 = North (+dy)
  let angle = Math.atan2(dy, dx);
  if (angle < 0) angle += Math.PI * 2;
  const sector = Math.round(angle / (Math.PI / 4)) & 7;
  return sector;
}

/**
 * Generates 1–2 concise, actionable coaching comments in Japanese from computed telemetry.
 */
export function buildDiagnosticHints(summary: {
  shots: number;
  avgReactionMs: number | null;
  lateRunDropoffPct: number;
  overshootRatePct: number | null;
  undershootRatePct: number | null;
  pathEfficiencyPct: number | null;
  totalOnTargetPct: number;
  oneClipRatePct: number | null;
  directionBias: Record<Direction8, DirectionBiasEntry>;
}): string[] {
  const hints: string[] = [];
  if (summary.shots < 8) {
    return ['十分なサンプル数が溜まると、切り返し反応や8方向バイアスの自動診断コメントが表示されます。'];
  }

  // 1. Reaction time check
  if (summary.avgReactionMs !== null && summary.avgReactionMs > 235) {
    hints.push(
      `切り返し反応時間が平均 ${Math.round(summary.avgReactionMs)}ms とやや遅め：画面端やクロスヘアではなく、敵の重心（胸元）を見続ける意識で初動を速めましょう。`,
    );
  }

  // 2. Late-run fatigue / dropoff check
  if (Number.isFinite(summary.lateRunDropoffPct) && summary.lateRunDropoffPct >= 7.0) {
    hints.push(
      `後半区間で命中率が ${summary.lateRunDropoffPct.toFixed(1)}% 低下：終盤の力みを抜き、腕や手首の脱力を意識して一定ペースを保ちましょう。`,
    );
  }

  // 3. Left vs Right directional bias check
  const e = summary.directionBias.E;
  const w = summary.directionBias.W;
  if (e.shots >= 5 && w.shots >= 5 && e.accuracyPct !== null && w.accuracyPct !== null) {
    const diff = e.accuracyPct - w.accuracyPct;
    if (Math.abs(diff) >= 9) {
      const weaker = diff > 0 ? '左方向' : '右方向';
      const stronger = diff > 0 ? '右方向' : '左方向';
      hints.push(
        `${stronger}より${weaker}の命中率が ${Math.abs(diff).toFixed(1)}% 低い傾向：${weaker}へ切り返す際のオーバーシュートまたは追従不足を意識して修正しましょう。`,
      );
    }
  }

  // 4. Overshoot vs Undershoot
  if (hints.length < 2 && summary.overshootRatePct !== null && summary.overshootRatePct >= 42) {
    hints.push(
      `オーバーシュート傾向が ${Math.round(summary.overshootRatePct)}% と高め：初動を少しだけ抑えるか、感度・ADS倍率を微調整して減速区間を作りましょう。`,
    );
  } else if (hints.length < 2 && summary.undershootRatePct !== null && summary.undershootRatePct >= 45) {
    hints.push(
      `アンダーシュート傾向が ${Math.round(summary.undershootRatePct)}% と高め：初動フリックをもう少し大胆に運び、1回の動作で敵へ乗せる練習が有効です。`,
    );
  }

  // 5. Path efficiency
  if (hints.length < 2 && summary.pathEfficiencyPct !== null && summary.pathEfficiencyPct < 68) {
    hints.push(
      `パス効率が ${Math.round(summary.pathEfficiencyPct)}%：ターゲット間の移動を直線的にし、余分な弧や手前の止め直しを減らしましょう。`,
    );
  }

  // 6. Positive reinforcement if everything is solid
  if (hints.length === 0) {
    if (summary.oneClipRatePct !== null && summary.oneClipRatePct >= 65) {
      hints.push(
        `安定感が高いセッションです（ワンマガ率 ${Math.round(summary.oneClipRatePct)}%）。次は体格を「小」や実戦リコイルONにして負荷を上げてみましょう。`,
      );
    } else {
      hints.push(
        `捕捉率 ${summary.totalOnTargetPct.toFixed(1)}% で大きな偏りはありません。弱点方向の精度維持と初弾命中を意識して自己ベスト更新を狙いましょう。`,
      );
    }
  }

  return hints.slice(0, 2);
}

/**
 * Minimal-memory, zero-GC-friendly telemetry tracker.
 * Accumulates scalar counters and compact numeric arrays during rAF;
 * computes summary statistics, medians, 8-direction bias, and hints once on finalize().
 */
export class TelemetryTracker {
  private durationSec = 60;

  // Time on Target
  private wasOnTarget = false;
  private currentTotSec = 0;
  private totalOnTargetSec = 0;
  private totalTrackedSec = 0;
  private totSegmentsMs: number[] = [];

  // Pending target direction reversals (fixed-size pool to avoid object churn)
  private readonly revTimeMs = new Float64Array(MAX_PENDING_REVERSALS);
  private readonly revDir = new Int8Array(MAX_PENDING_REVERSALS);
  private readonly revAccumDeg = new Float64Array(MAX_PENDING_REVERSALS);
  private readonly revActive = new Uint8Array(MAX_PENDING_REVERSALS);
  private revWriteCursor = 0;
  private reactionSamplesMs: number[] = [];

  // Recent 100ms aim vector ring buffer (for 8-direction shot bias)
  private readonly ringTimeSec = new Float64Array(AIM_RING_SIZE);
  private readonly ringDx = new Float32Array(AIM_RING_SIZE);
  private readonly ringDy = new Float32Array(AIM_RING_SIZE);
  private ringHead = 0;
  private ringCount = 0;

  // 8-direction shot / hit counters
  private readonly dirShots = new Uint32Array(8);
  private readonly dirHits = new Uint32Array(8);

  // 6-bucket intra-run counters
  private readonly bucketShots = new Uint32Array(BUCKET_COUNT);
  private readonly bucketHits = new Uint32Array(BUCKET_COUNT);
  private readonly bucketOnTargetSec = new Float64Array(BUCKET_COUNT);
  private readonly bucketTotalSec = new Float64Array(BUCKET_COUNT);

  // TTK & One-Clip
  private ttkSamplesSec: number[] = [];
  private shotsSinceLastKill = 0;
  private oneClipKills = 0;

  // Flick / target switch approach tracking
  private approachActive = false;
  private approachDirectAngleDeg = 0;
  private approachActualPathDeg = 0;
  private approachStartYawSign = 0;
  private approachSawOvershoot = false;
  private approachSawUndershoot = false;
  private approachFirstMoveCaptured = false;
  private approachTargetDirYawDeg = 0;
  private approachTargetDirPitchDeg = 0;
  private approachPrevErrDeg = 0;
  private approachStallCount = 0;
  private pathEfficiencySamples: number[] = [];
  private initialAngleErrorSamples: number[] = [];
  private approachCount = 0;
  private overshootCount = 0;
  private undershootCount = 0;

  public reset(durationSec: number): void {
    this.durationSec = Number.isFinite(durationSec) && durationSec > 0 ? durationSec : 60;

    this.wasOnTarget = false;
    this.currentTotSec = 0;
    this.totalOnTargetSec = 0;
    this.totalTrackedSec = 0;
    this.totSegmentsMs = [];

    this.revActive.fill(0);
    this.revWriteCursor = 0;
    this.reactionSamplesMs = [];

    this.ringHead = 0;
    this.ringCount = 0;

    this.dirShots.fill(0);
    this.dirHits.fill(0);

    this.bucketShots.fill(0);
    this.bucketHits.fill(0);
    this.bucketOnTargetSec.fill(0);
    this.bucketTotalSec.fill(0);

    this.ttkSamplesSec = [];
    this.shotsSinceLastKill = 0;
    this.oneClipKills = 0;

    this.approachActive = false;
    this.approachDirectAngleDeg = 0;
    this.approachActualPathDeg = 0;
    this.approachStartYawSign = 0;
    this.approachSawOvershoot = false;
    this.approachSawUndershoot = false;
    this.approachFirstMoveCaptured = false;
    this.approachPrevErrDeg = 0;
    this.approachStallCount = 0;
    this.pathEfficiencySamples = [];
    this.initialAngleErrorSamples = [];
    this.approachCount = 0;
    this.overshootCount = 0;
    this.undershootCount = 0;
  }

  private getBucketIndex(elapsedSec: number): number {
    if (!Number.isFinite(elapsedSec)) return 0;
    const ratio = elapsedSec / this.durationSec;
    const idx = Math.floor(ratio * BUCKET_COUNT);
    return idx < 0 ? 0 : idx >= BUCKET_COUNT ? BUCKET_COUNT - 1 : idx;
  }

  public recordTargetReversal(elapsedSec: number, newDirSign: number): void {
    if (!Number.isFinite(elapsedSec) || !Number.isFinite(newDirSign) || newDirSign === 0) return;
    const slot = this.revWriteCursor;
    this.revWriteCursor = (this.revWriteCursor + 1) % MAX_PENDING_REVERSALS;
    this.revTimeMs[slot] = elapsedSec * 1000;
    this.revDir[slot] = newDirSign > 0 ? 1 : -1;
    this.revAccumDeg[slot] = 0;
    this.revActive[slot] = 1;
  }

  public recordFrame(input: TelemetryFrameInput): void {
    const { elapsedSec, dt, isOnTarget } = input;
    if (!Number.isFinite(elapsedSec) || !Number.isFinite(dt) || dt <= 0) return;

    const frameYawDeltaDeg = Number.isFinite(input.frameYawDeltaDeg) ? input.frameYawDeltaDeg : 0;
    const framePitchDeltaDeg = Number.isFinite(input.framePitchDeltaDeg) ? input.framePitchDeltaDeg : 0;
    const elapsedMs = elapsedSec * 1000;
    const bIdx = this.getBucketIndex(elapsedSec);

    // 1. Time on Target & 6-bucket capture accumulation
    this.totalTrackedSec += dt;
    this.bucketTotalSec[bIdx] += dt;
    if (isOnTarget) {
      this.totalOnTargetSec += dt;
      this.bucketOnTargetSec[bIdx] += dt;
      this.currentTotSec += dt;
      this.wasOnTarget = true;
    } else if (this.wasOnTarget) {
      const segMs = this.currentTotSec * 1000;
      if (segMs >= 12) {
        this.totSegmentsMs.push(segMs);
      }
      this.currentTotSec = 0;
      this.wasOnTarget = false;
    }

    // 2. Push aim delta into 100ms ring buffer
    this.ringTimeSec[this.ringHead] = elapsedSec;
    this.ringDx[this.ringHead] = frameYawDeltaDeg;
    this.ringDy[this.ringHead] = framePitchDeltaDeg;
    this.ringHead = (this.ringHead + 1) % AIM_RING_SIZE;
    if (this.ringCount < AIM_RING_SIZE) this.ringCount += 1;

    // 3. Evaluate pending target reversals for reaction time (80ms - 800ms)
    for (let i = 0; i < MAX_PENDING_REVERSALS; i++) {
      if (this.revActive[i] === 0) continue;
      const ageMs = elapsedMs - this.revTimeMs[i];
      if (ageMs > REACTION_MAX_MS) {
        this.revActive[i] = 0;
        continue;
      }
      const sameDir = frameYawDeltaDeg * this.revDir[i];
      if (sameDir > 0) {
        this.revAccumDeg[i] += sameDir;
        if (this.revAccumDeg[i] >= REACTION_CUMULATIVE_DEG) {
          if (ageMs >= REACTION_MIN_MS) {
            this.reactionSamplesMs.push(ageMs);
          }
          this.revActive[i] = 0;
        }
      }
    }

    // 4. Flick / target switch approach tracking
    if (this.approachActive) {
      const stepDeg = Math.hypot(frameYawDeltaDeg, framePitchDeltaDeg);
      this.approachActualPathDeg += stepDeg;

      if (!this.approachFirstMoveCaptured && stepDeg >= 0.35) {
        this.approachFirstMoveCaptured = true;
        const targetMag = Math.hypot(this.approachTargetDirYawDeg, this.approachTargetDirPitchDeg);
        if (targetMag > 0.1) {
          const dot =
            (frameYawDeltaDeg * this.approachTargetDirYawDeg +
              framePitchDeltaDeg * this.approachTargetDirPitchDeg) /
            (stepDeg * targetMag);
          const clampedDot = dot < -1 ? -1 : dot > 1 ? 1 : dot;
          const errAngle = (Math.acos(clampedDot) * 180) / Math.PI;
          if (Number.isFinite(errAngle)) {
            this.initialAngleErrorSamples.push(errAngle);
          }
        }
      }

      if (
        input.targetOffsetYawDeg !== null &&
        Number.isFinite(input.targetOffsetYawDeg) &&
        this.approachStartYawSign !== 0
      ) {
        const curSign =
          input.targetOffsetYawDeg > 0.2 ? 1 : input.targetOffsetYawDeg < -0.2 ? -1 : 0;
        if (curSign !== 0 && curSign === -this.approachStartYawSign) {
          this.approachSawOvershoot = true;
        }
      }

      if (input.targetAngularErrorDeg !== null && Number.isFinite(input.targetAngularErrorDeg)) {
        if (
          input.targetAngularErrorDeg > 1.8 &&
          input.targetAngularErrorDeg < this.approachPrevErrDeg &&
          stepDeg < 0.08
        ) {
          this.approachStallCount += 1;
          if (this.approachStallCount >= 3) {
            this.approachSawUndershoot = true;
          }
        }
        this.approachPrevErrDeg = input.targetAngularErrorDeg;
      }
    }
  }

  public recordShot(elapsedSec: number, isHit: boolean): void {
    if (!Number.isFinite(elapsedSec)) return;
    this.shotsSinceLastKill += 1;

    const bIdx = this.getBucketIndex(elapsedSec);
    this.bucketShots[bIdx] += 1;
    if (isHit) {
      this.bucketHits[bIdx] += 1;
    }

    // Sum recent 100ms aim vector for 8-direction bias
    let sumDx = 0;
    let sumDy = 0;
    const minTime = elapsedSec - RECENT_AIM_WINDOW_SEC;
    for (let i = 0; i < this.ringCount; i++) {
      const idx = (this.ringHead - 1 - i + AIM_RING_SIZE) % AIM_RING_SIZE;
      if (this.ringTimeSec[idx] < minTime) break;
      sumDx += this.ringDx[idx];
      sumDy += this.ringDy[idx];
    }
    const dirIdx = classifyDirection8(sumDx, sumDy);
    if (dirIdx >= 0) {
      this.dirShots[dirIdx] += 1;
      if (isHit) this.dirHits[dirIdx] += 1;
    }

    // Commit flick approach sample on first hit after switch
    if (isHit && this.approachActive) {
      if (this.approachDirectAngleDeg >= 1.5 && this.approachActualPathDeg >= 0.5) {
        const eff = Math.min(100, (this.approachDirectAngleDeg / this.approachActualPathDeg) * 100);
        if (Number.isFinite(eff)) this.pathEfficiencySamples.push(eff);
      }
      this.approachCount += 1;
      if (this.approachSawOvershoot) {
        this.overshootCount += 1;
      } else if (this.approachSawUndershoot) {
        this.undershootCount += 1;
      }
      this.approachActive = false;
    }
  }

  /**
   * Records a delayed projectile impact hit without double-counting shot totals.
   */
  public recordLateHit(elapsedSec: number): void {
    if (!Number.isFinite(elapsedSec)) return;
    const bIdx = this.getBucketIndex(elapsedSec);
    this.bucketHits[bIdx] += 1;

    let sumDx = 0;
    let sumDy = 0;
    const minTime = elapsedSec - RECENT_AIM_WINDOW_SEC;
    for (let i = 0; i < this.ringCount; i++) {
      const idx = (this.ringHead - 1 - i + AIM_RING_SIZE) % AIM_RING_SIZE;
      if (this.ringTimeSec[idx] < minTime) break;
      sumDx += this.ringDx[idx];
      sumDy += this.ringDy[idx];
    }
    const dirIdx = classifyDirection8(sumDx, sumDy);
    if (dirIdx >= 0) {
      this.dirHits[dirIdx] += 1;
    }

    if (this.approachActive) {
      if (this.approachDirectAngleDeg >= 1.5 && this.approachActualPathDeg >= 0.5) {
        const eff = Math.min(100, (this.approachDirectAngleDeg / this.approachActualPathDeg) * 100);
        if (Number.isFinite(eff)) this.pathEfficiencySamples.push(eff);
      }
      this.approachCount += 1;
      if (this.approachSawOvershoot) {
        this.overshootCount += 1;
      } else if (this.approachSawUndershoot) {
        this.undershootCount += 1;
      }
      this.approachActive = false;
    }
  }

  public recordKill(
    ttkSec: number | null,
    magSize: number,
    nextTargetErrYawDeg: number | null,
    nextTargetErrPitchDeg: number | null,
  ): void {
    if (ttkSec !== null && Number.isFinite(ttkSec) && ttkSec > 0) {
      this.ttkSamplesSec.push(ttkSec);
    }

    const oneClipThreshold = Number.isFinite(magSize) && magSize > 0 ? magSize : 28;
    if (this.shotsSinceLastKill > 0 && this.shotsSinceLastKill <= oneClipThreshold) {
      this.oneClipKills += 1;
    }
    this.shotsSinceLastKill = 0;

    if (
      nextTargetErrYawDeg !== null &&
      nextTargetErrPitchDeg !== null &&
      Number.isFinite(nextTargetErrYawDeg) &&
      Number.isFinite(nextTargetErrPitchDeg)
    ) {
      const distDeg = Math.hypot(nextTargetErrYawDeg, nextTargetErrPitchDeg);
      if (distDeg >= 1.5) {
        this.approachActive = true;
        this.approachDirectAngleDeg = distDeg;
        this.approachActualPathDeg = 0;
        this.approachTargetDirYawDeg = nextTargetErrYawDeg;
        this.approachTargetDirPitchDeg = nextTargetErrPitchDeg;
        this.approachStartYawSign =
          nextTargetErrYawDeg > 0.2 ? 1 : nextTargetErrYawDeg < -0.2 ? -1 : 0;
        this.approachSawOvershoot = false;
        this.approachSawUndershoot = false;
        this.approachFirstMoveCaptured = false;
        this.approachPrevErrDeg = distDeg;
        this.approachStallCount = 0;
      } else {
        this.approachActive = false;
      }
    }
  }

  public finalize(opts: TelemetryFinalizeOptions): TelemetrySummary {
    // Flush ongoing Time on Target segment
    if (this.wasOnTarget && this.currentTotSec * 1000 >= 12) {
      this.totSegmentsMs.push(this.currentTotSec * 1000);
      this.wasOnTarget = false;
      this.currentTotSec = 0;
    }

    const safeDuration = Number.isFinite(opts.durationSec) && opts.durationSec > 0 ? opts.durationSec : 60;
    const oneClipThresholdShots = Number.isFinite(opts.magSize) && opts.magSize > 0 ? opts.magSize : 28;
    const oneClipRatePct =
      opts.kills > 0 ? finitePctOrNull((this.oneClipKills / opts.kills) * 100) : null;

    const avgTtkSec = finiteOrNull(computeMean(this.ttkSamplesSec));
    const medianTtkSec = finiteOrNull(computeMedian(this.ttkSamplesSec));

    const avgTotMs = finiteOrNull(computeMean(this.totSegmentsMs));
    const medianTotMs = finiteOrNull(computeMedian(this.totSegmentsMs));
    const totalOnTargetPct =
      this.totalTrackedSec > 0
        ? Math.max(0, Math.min(100, (this.totalOnTargetSec / this.totalTrackedSec) * 100))
        : 0;

    const avgReactionMs = finiteOrNull(computeMean(this.reactionSamplesMs));
    const medianReactionMs = finiteOrNull(computeMedian(this.reactionSamplesMs));

    const pathEfficiencyPct = finitePctOrNull(computeMean(this.pathEfficiencySamples));
    const avgInitialAngleErrorDeg = finiteOrNull(computeMean(this.initialAngleErrorSamples));
    const overshootRatePct =
      this.approachCount > 0 ? finitePctOrNull((this.overshootCount / this.approachCount) * 100) : null;
    const undershootRatePct =
      this.approachCount > 0 ? finitePctOrNull((this.undershootCount / this.approachCount) * 100) : null;

    const directionBias = {} as Record<Direction8, DirectionBiasEntry>;
    for (let i = 0; i < 8; i++) {
      const dir = DIRECTION_8_ORDER[i];
      const s = this.dirShots[i];
      const h = this.dirHits[i];
      directionBias[dir] = {
        shots: s,
        hits: h,
        accuracyPct: s > 0 ? finitePctOrNull((h / s) * 100) : null,
      };
    }

    const timeBuckets: TimeBucketEntry[] = [];
    const bucketDuration = safeDuration / BUCKET_COUNT;
    let earlyAccSum = 0;
    let earlyCount = 0;
    let lateAccSum = 0;
    let lateCount = 0;

    for (let i = 0; i < BUCKET_COUNT; i++) {
      const startSec = Math.round(i * bucketDuration);
      const endSec = Math.round((i + 1) * bucketDuration);
      const s = this.bucketShots[i];
      const h = this.bucketHits[i];
      const acc = s > 0 ? Math.max(0, Math.min(100, (h / s) * 100)) : 0;
      const cap =
        this.bucketTotalSec[i] > 0
          ? Math.max(0, Math.min(100, (this.bucketOnTargetSec[i] / this.bucketTotalSec[i]) * 100))
          : 0;
      timeBuckets.push({
        bucketIndex: i,
        label: `${startSec}-${endSec}s`,
        startSec,
        endSec,
        shots: s,
        hits: h,
        accuracyPct: acc,
        capturePct: cap,
      });
      if (s > 0) {
        if (i < 3) {
          earlyAccSum += acc;
          earlyCount += 1;
        } else {
          lateAccSum += acc;
          lateCount += 1;
        }
      }
    }

    const earlyAvg = earlyCount > 0 ? earlyAccSum / earlyCount : 0;
    const lateAvg = lateCount > 0 ? lateAccSum / lateCount : 0;
    const rawDropoff = earlyCount > 0 && lateCount > 0 ? earlyAvg - lateAvg : 0;
    const lateRunDropoffPct = Number.isFinite(rawDropoff) ? rawDropoff : 0;

    const diagnosticHints = buildDiagnosticHints({
      shots: opts.shots,
      avgReactionMs,
      lateRunDropoffPct,
      overshootRatePct,
      undershootRatePct,
      pathEfficiencyPct,
      totalOnTargetPct,
      oneClipRatePct,
      directionBias,
    });

    return {
      oneClipKills: this.oneClipKills,
      oneClipRatePct,
      oneClipThresholdShots,
      avgTtkSec,
      medianTtkSec,
      avgTotMs,
      medianTotMs,
      totalOnTargetPct: Number.isFinite(totalOnTargetPct) ? totalOnTargetPct : 0,
      totSegmentCount: this.totSegmentsMs.length,
      avgReactionMs,
      medianReactionMs,
      reactionSampleCount: this.reactionSamplesMs.length,
      pathEfficiencyPct,
      pathSampleCount: this.pathEfficiencySamples.length,
      avgInitialAngleErrorDeg,
      overshootRatePct,
      undershootRatePct,
      approachSampleCount: this.approachCount,
      directionBias,
      timeBuckets,
      lateRunDropoffPct,
      diagnosticHints,
    };
  }
}
