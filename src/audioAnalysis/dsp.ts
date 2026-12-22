import { midiToNoteName } from '../utils/musicTheory';
import type {
  AudioPerformanceSummary,
  DtwAlignmentResult,
  DtwAlignmentStep,
  NoiseCalibrationProfile,
  OnsetDetectionResult,
  PitchEstimate,
  SignalQualityStatus,
  UnreliableRegion,
} from './types';

export const DEFAULT_MIN_FREQ_HZ = 65; // ~C2
export const DEFAULT_MAX_FREQ_HZ = 1400; // ~F6
export const DEFAULT_MIN_RELIABLE_CLARITY = 0.72;
export const DEFAULT_MIN_RELIABLE_SNR_DB = 10;

export const DEFAULT_NOISE_CALIBRATION: Readonly<NoiseCalibrationProfile> = {
  sampleRate: 44100,
  noiseFloorRms: 0.004,
  noiseFloorDb: -48,
  recommendedGateRms: 0.012,
  minReliableSnrDb: DEFAULT_MIN_RELIABLE_SNR_DB,
  calibratedAtIso: '1970-01-01T00:00:00.000Z',
};

export function computeRms(samples: Float32Array | readonly number[]): number {
  const n = samples.length;
  if (n === 0) return 0;
  let sumSq = 0;
  for (let i = 0; i < n; i++) {
    const v = samples[i];
    sumSq += v * v;
  }
  return Math.sqrt(sumSq / n);
}

export function rmsToDb(rms: number): number {
  const clamped = Math.max(1e-7, rms);
  return Math.round(20 * Math.log10(clamped) * 10) / 10;
}

export function frequencyToMidiFloat(freqHz: number): number {
  return 69 + 12 * Math.log2(freqHz / 440);
}

function median(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function mad(values: readonly number[], med: number): number {
  if (values.length === 0) return 0;
  return median(values.map((v) => Math.abs(v - med)));
}

/**
 * Computes a local noise-floor calibration profile from silent microphone frames.
 */
export function calibrateNoiseFloor(
  silenceFrames: ReadonlyArray<Float32Array | readonly number[]>,
  sampleRate: number
): NoiseCalibrationProfile {
  const rmsValues = silenceFrames.map((f) => computeRms(f)).filter((v) => Number.isFinite(v) && v >= 0);
  const medRms = rmsValues.length > 0 ? median(rmsValues) : 0.004;
  const safeFloor = Math.max(0.0005, medRms);
  const spread = rmsValues.length > 1 ? mad(rmsValues, medRms) : safeFloor * 0.5;
  const gate = Math.max(0.008, safeFloor * 2.5 + spread * 3);

  return {
    sampleRate,
    noiseFloorRms: Math.round(safeFloor * 100000) / 100000,
    noiseFloorDb: rmsToDb(safeFloor),
    recommendedGateRms: Math.round(gate * 100000) / 100000,
    minReliableSnrDb: DEFAULT_MIN_RELIABLE_SNR_DB,
    calibratedAtIso: new Date().toISOString(),
  };
}

/**
 * Monophonic pitch estimation using the YIN cumulative mean normalized difference
 * algorithm with parabolic interpolation. Returns frequency/MIDI/cents ONLY when
 * signal quality (RMS, SNR, and harmonic clarity) supports a reliable reading.
 */
export function estimateMonophonicPitch(
  samples: Float32Array | readonly number[],
  sampleRate: number,
  options?: {
    calibration?: NoiseCalibrationProfile;
    minFreqHz?: number;
    maxFreqHz?: number;
    minClarity?: number;
    yinThreshold?: number;
  }
): PitchEstimate {
  const calibration = options?.calibration ?? DEFAULT_NOISE_CALIBRATION;
  const minFreq = options?.minFreqHz ?? DEFAULT_MIN_FREQ_HZ;
  const maxFreq = options?.maxFreqHz ?? DEFAULT_MAX_FREQ_HZ;
  const minClarity = options?.minClarity ?? DEFAULT_MIN_RELIABLE_CLARITY;
  const yinThreshold = options?.yinThreshold ?? 0.16;

  const rms = computeRms(samples);
  const snrDb = Math.round((rmsToDb(rms) - rmsToDb(calibration.noiseFloorRms)) * 10) / 10;

  if (samples.length < 128 || rms < 0.002) {
    return {
      frequencyHz: null,
      midiNote: null,
      noteName: null,
      centsDeviation: null,
      clarity: 0,
      rms,
      snrDb,
      quality: 'silence',
      reliable: false,
      reason: 'Input level below silence threshold.',
    };
  }

  if (rms < calibration.recommendedGateRms || snrDb < calibration.minReliableSnrDb) {
    return {
      frequencyHz: null,
      midiNote: null,
      noteName: null,
      centsDeviation: null,
      clarity: 0,
      rms,
      snrDb,
      quality: rms < calibration.recommendedGateRms ? 'weak' : 'noisy',
      reliable: false,
      reason:
        rms < calibration.recommendedGateRms
          ? 'Weak input signal; move closer to the microphone or raise input gain.'
          : 'Low signal-to-noise ratio; reduce background noise or recalibrate.',
    };
  }

  const minLag = Math.max(2, Math.floor(sampleRate / maxFreq));
  const maxLag = Math.min(Math.floor(samples.length / 2), Math.ceil(sampleRate / minFreq));
  if (maxLag <= minLag + 2) {
    return {
      frequencyHz: null,
      midiNote: null,
      noteName: null,
      centsDeviation: null,
      clarity: 0,
      rms,
      snrDb,
      quality: 'weak',
      reliable: false,
      reason: 'Buffer too short for reliable low-frequency estimation.',
    };
  }

  // Step 1: Difference function d(tau)
  const diff = new Float32Array(maxLag + 1);
  const halfLen = samples.length - maxLag;
  for (let tau = 1; tau <= maxLag; tau++) {
    let sum = 0;
    for (let i = 0; i < halfLen; i++) {
      const delta = samples[i] - samples[i + tau];
      sum += delta * delta;
    }
    diff[tau] = sum;
  }

  // Step 2: Cumulative mean normalized difference d'(tau)
  const cmnd = new Float32Array(maxLag + 1);
  cmnd[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau <= maxLag; tau++) {
    runningSum += diff[tau];
    cmnd[tau] = runningSum > 0 ? (diff[tau] * tau) / runningSum : 1;
  }

  // Step 3: Absolute threshold (first local minimum below threshold)
  let bestTau = -1;
  let minCmnd = 1;
  for (let tau = minLag; tau <= maxLag; tau++) {
    if (cmnd[tau] < minCmnd) minCmnd = cmnd[tau];
    if (cmnd[tau] < yinThreshold) {
      while (tau + 1 <= maxLag && cmnd[tau + 1] < cmnd[tau]) {
        tau += 1;
      }
      bestTau = tau;
      minCmnd = cmnd[tau];
      break;
    }
  }

  if (bestTau === -1) {
    // Fallback to global minimum to classify clarity honestly
    for (let tau = minLag; tau <= maxLag; tau++) {
      if (cmnd[tau] === minCmnd) {
        bestTau = tau;
        break;
      }
    }
  }

  const clarity = Math.round(Math.max(0, Math.min(1, 1 - minCmnd)) * 1000) / 1000;

  // Detect multiple competing non-harmonic valleys as suspected polyphony
  let competingValleys = 0;
  for (let tau = minLag + 2; tau < maxLag - 2; tau++) {
    if (
      cmnd[tau] < 0.45 &&
      cmnd[tau] < cmnd[tau - 1] &&
      cmnd[tau] <= cmnd[tau + 1] &&
      Math.abs(tau - bestTau) > Math.max(4, bestTau * 0.15)
    ) {
      // Ignore octave / sub-harmonic multiples of bestTau
      const ratio = tau > bestTau ? tau / bestTau : bestTau / tau;
      if (Math.abs(ratio - Math.round(ratio)) > 0.12) {
        competingValleys += 1;
      }
    }
  }

  let quality: SignalQualityStatus = 'good';
  let reason: string | null = null;
  if (competingValleys >= 3 && clarity < 0.88) {
    quality = 'polyphonic-suspect';
    reason = 'Multiple competing pitches detected; monophonic pitch estimation paused.';
  } else if (clarity < minClarity) {
    quality = 'noisy';
    reason = 'Harmonic clarity too low for reliable cents deviation.';
  }

  if (quality !== 'good' || bestTau <= 0) {
    return {
      frequencyHz: null,
      midiNote: null,
      noteName: null,
      centsDeviation: null,
      clarity,
      rms,
      snrDb,
      quality,
      reliable: false,
      reason,
    };
  }

  // Step 4: Parabolic interpolation for sub-sample frequency precision
  let refinedTau = bestTau;
  if (bestTau > minLag && bestTau < maxLag) {
    const s0 = cmnd[bestTau - 1];
    const s1 = cmnd[bestTau];
    const s2 = cmnd[bestTau + 1];
    const denom = 2 * (2 * s1 - s2 - s0);
    if (Math.abs(denom) > 1e-8) {
      refinedTau = bestTau + (s2 - s0) / denom;
    }
  }

  const frequencyHz = Math.round((sampleRate / refinedTau) * 100) / 100;
  const midiFloat = frequencyToMidiFloat(frequencyHz);
  const midiNote = Math.round(midiFloat);
  const centsDeviation = Math.round((midiFloat - midiNote) * 100 * 10) / 10;

  return {
    frequencyHz,
    midiNote,
    noteName: midiNote >= 0 && midiNote <= 127 ? midiToNoteName(midiNote) : null,
    centsDeviation,
    clarity,
    rms,
    snrDb,
    quality: 'good',
    reliable: true,
    reason: null,
  };
}

/**
 * Detects note onsets and estimates tempo/pulse stability for monophonic or
 * percussive rhythm signals using short-time energy flux.
 */
export function detectOnsetsAndTempo(
  samples: Float32Array | readonly number[],
  sampleRate: number,
  options?: {
    calibration?: NoiseCalibrationProfile;
    windowSize?: number;
    hopSize?: number;
    minOnsetGapMs?: number;
  }
): OnsetDetectionResult {
  const calibration = options?.calibration ?? DEFAULT_NOISE_CALIBRATION;
  const windowSize = options?.windowSize ?? 512;
  const hopSize = options?.hopSize ?? 256;
  const minOnsetGapMs = options?.minOnsetGapMs ?? 80;

  if (samples.length < windowSize) {
    return {
      onsetTimesMs: [],
      interOnsetIntervalsMs: [],
      estimatedBpm: null,
      pulseStability: 0,
      confidence: 0,
      unreliableRegions: [],
    };
  }

  const energies: number[] = [];
  const frameTimesMs: number[] = [];
  for (let start = 0; start + windowSize <= samples.length; start += hopSize) {
    let sumSq = 0;
    for (let i = start; i < start + windowSize; i++) {
      sumSq += samples[i] * samples[i];
    }
    energies.push(Math.sqrt(sumSq / windowSize));
    frameTimesMs.push((start / sampleRate) * 1000);
  }

  const flux = energies.map((e, i) => (i === 0 ? 0 : Math.max(0, e - energies[i - 1])));
  const unreliableRegions: UnreliableRegion[] = [];
  const onsetTimesMs: number[] = [];

  let activeWeakStart: number | null = null;
  for (let i = 1; i < flux.length; i++) {
    const tMs = frameTimesMs[i];
    if (energies[i] < calibration.recommendedGateRms * 0.6) {
      if (activeWeakStart === null) activeWeakStart = tMs;
    } else if (activeWeakStart !== null) {
      if (tMs - activeWeakStart >= 250) {
        unreliableRegions.push({
          startMs: Math.round(activeWeakStart),
          endMs: Math.round(tMs),
          reason: 'weak-input',
        });
      }
      activeWeakStart = null;
    }

    const lo = Math.max(0, i - 8);
    const hi = Math.min(flux.length, i + 9);
    const localMed = median(flux.slice(lo, hi));
    const localThreshold = Math.max(calibration.recommendedGateRms * 1.4, localMed * 2.4 + 0.015);
    const isPeak = flux[i] >= localThreshold && flux[i] >= flux[i - 1] && (i === flux.length - 1 || flux[i] >= flux[i + 1]);

    if (isPeak) {
      const prev = onsetTimesMs[onsetTimesMs.length - 1];
      if (prev === undefined || tMs - prev >= minOnsetGapMs) {
        onsetTimesMs.push(Math.round(tMs * 10) / 10);
      }
    }
  }

  const interOnsetIntervalsMs: number[] = [];
  for (let i = 1; i < onsetTimesMs.length; i++) {
    interOnsetIntervalsMs.push(Math.round((onsetTimesMs[i] - onsetTimesMs[i - 1]) * 10) / 10);
  }

  if (interOnsetIntervalsMs.length === 0) {
    return {
      onsetTimesMs,
      interOnsetIntervalsMs,
      estimatedBpm: null,
      pulseStability: 0,
      confidence: onsetTimesMs.length > 0 ? 0.25 : 0,
      unreliableRegions,
    };
  }

  const medIoi = median(interOnsetIntervalsMs);
  const spread = mad(interOnsetIntervalsMs, medIoi);
  const pulseStability = Math.round(Math.max(0, Math.min(1, 1 - spread / Math.max(60, medIoi))) * 100) / 100;

  let bpm = medIoi > 0 ? 60000 / medIoi : null;
  if (bpm !== null) {
    while (bpm < 45) bpm *= 2;
    while (bpm > 220) bpm /= 2;
    bpm = Math.round(bpm * 10) / 10;
  }

  const confidence = Math.round(Math.min(1, (interOnsetIntervalsMs.length / 6) * (0.4 + 0.6 * pulseStability)) * 100) / 100;

  return {
    onsetTimesMs,
    interOnsetIntervalsMs,
    estimatedBpm: bpm,
    pulseStability,
    confidence,
    unreliableRegions,
  };
}

/**
 * Aligns expected score onset times against detected actual onset times using
 * Dynamic Time Warping (DTW).
 */
export function alignScoreDtw(
  expectedTimesMs: readonly number[],
  actualTimesMs: readonly number[]
): DtwAlignmentResult {
  const n = expectedTimesMs.length;
  const m = actualTimesMs.length;
  if (n === 0 || m === 0) {
    return {
      cost: 0,
      normalizedDistanceMs: 0,
      path: [],
      matchedOffsetsMs: [],
      alignedFraction: 0,
      confidence: 0,
    };
  }

  const dp: number[][] = Array.from({ length: n + 1 }, () => Array(m + 1).fill(Infinity));
  dp[0][0] = 0;

  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const localCost = Math.abs(actualTimesMs[j - 1] - expectedTimesMs[i - 1]);
      dp[i][j] = localCost + Math.min(dp[i - 1][j - 1], dp[i - 1][j], dp[i][j - 1]);
    }
  }

  const path: DtwAlignmentStep[] = [];
  let i = n;
  let j = m;
  while (i > 0 && j > 0) {
    const offsetMs = Math.round((actualTimesMs[j - 1] - expectedTimesMs[i - 1]) * 10) / 10;
    path.push({ expectedIndex: i - 1, actualIndex: j - 1, offsetMs });
    const diag = dp[i - 1][j - 1];
    const up = dp[i - 1][j];
    const left = dp[i][j - 1];
    if (diag <= up && diag <= left) {
      i -= 1;
      j -= 1;
    } else if (up <= left) {
      i -= 1;
    } else {
      j -= 1;
    }
  }
  path.reverse();

  const totalCost = dp[n][m];
  const normalizedDistanceMs = Math.round((totalCost / path.length) * 10) / 10;
  const alignedFraction = Math.round((Math.min(n, m) / Math.max(n, m)) * 100) / 100;
  const confidence =
    Math.round(Math.max(0, Math.min(1, alignedFraction * (1 - normalizedDistanceMs / 450))) * 100) / 100;

  return {
    cost: Math.round(totalCost * 10) / 10,
    normalizedDistanceMs,
    path,
    matchedOffsetsMs: path.map((p) => p.offsetMs),
    alignedFraction,
    confidence,
  };
}

/**
 * Combines frame-level pitch estimates and onset detection into separate
 * confidence scores for pitch, rhythm, phrasing, and overall stability.
 */
export function analyzeMonophonicPerformance(
  pitchFrames: readonly PitchEstimate[],
  onsets: OnsetDetectionResult
): AudioPerformanceSummary {
  const activeFrames = pitchFrames.filter((f) => f.quality !== 'silence');
  const reliableFrames = activeFrames.filter((f) => f.reliable);
  const reliablePitchRatio =
    activeFrames.length > 0 ? Math.round((reliableFrames.length / activeFrames.length) * 100) / 100 : 0;

  const avgClarity =
    reliableFrames.length > 0
      ? reliableFrames.reduce((s, f) => s + f.clarity, 0) / reliableFrames.length
      : 0;
  const dbValues = activeFrames.map((f) => rmsToDb(f.rms));
  const dynamicsRangeDb =
    dbValues.length >= 2
      ? Math.round((Math.max(...dbValues) - Math.min(...dbValues)) * 10) / 10
      : 0;

  const medIoi = median(onsets.interOnsetIntervalsMs);
  const durationSpreadMs =
    onsets.interOnsetIntervalsMs.length > 0
      ? Math.round(mad(onsets.interOnsetIntervalsMs, medIoi) * 10) / 10
      : 0;
  const evennessScore = onsets.pulseStability;

  const pitchConfidence = Math.round(Math.min(1, reliablePitchRatio * 0.6 + avgClarity * 0.4) * 100) / 100;
  const rhythmConfidence = onsets.confidence;
  const phrasingConfidence =
    activeFrames.length >= 4 && dynamicsRangeDb >= 3
      ? Math.round(Math.min(1, (dynamicsRangeDb / 24) * 0.5 + reliablePitchRatio * 0.5) * 100) / 100
      : Math.round(Math.min(0.4, reliablePitchRatio * 0.4) * 100) / 100;
  const overallStability =
    Math.round((pitchConfidence * 0.35 + rhythmConfidence * 0.4 + phrasingConfidence * 0.25) * 100) / 100;

  const polyCount = activeFrames.filter((f) => f.quality === 'polyphonic-suspect').length;
  const unreliableRegions: UnreliableRegion[] = [...onsets.unreliableRegions];
  if (polyCount >= 2) {
    unreliableRegions.push({
      startMs: 0,
      endMs: Math.round(activeFrames.length * 46),
      reason: 'polyphony',
    });
  }

  return {
    frameCount: pitchFrames.length,
    reliablePitchRatio,
    detectedOnsetCount: onsets.onsetTimesMs.length,
    estimatedBpm: onsets.estimatedBpm,
    pulseStability: onsets.pulseStability,
    dynamicsRangeDb,
    evennessScore,
    durationSpreadMs,
    confidence: {
      pitch: pitchConfidence,
      rhythm: rhythmConfidence,
      phrasing: phrasingConfidence,
      overallStability,
    },
    unreliableRegions,
    limitationsNote:
      'Designed for monophonic instruments, voice, and simple rhythm tapping. Polyphonic piano audio is flagged as unreliable rather than guessed.',
  };
}
