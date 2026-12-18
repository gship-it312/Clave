import { getBeatsPerMeasure } from '../utils/musicTheory';

export interface MusicalTimeline {
  anchorTimeMs: number;
  anchorBeat: number;
  tempoBpm: number;
  running: boolean;
}

export interface MetronomeTickInfo {
  tickIndex: number;
  isDownbeat: boolean;
  beatUnitQuarterBeats: number;
}

export interface MusicalPosition {
  measure: number;
  beatInMeasure: number;
  subdivisionIndex: number;
  beatsPerMeasure: number;
}

export function clampTempoBpm(tempoBpm: number): number {
  if (!Number.isFinite(tempoBpm) || tempoBpm <= 0) return 60;
  return Math.max(20, Math.min(300, tempoBpm));
}

export function getMsPerBeat(tempoBpm: number): number {
  return 60000 / clampTempoBpm(tempoBpm);
}

export function createTimeline(
  initialBeat = 0,
  tempoBpm = 80,
  running = false,
  nowMs = 0
): MusicalTimeline {
  return {
    anchorTimeMs: nowMs,
    anchorBeat: Number.isFinite(initialBeat) ? initialBeat : 0,
    tempoBpm: clampTempoBpm(tempoBpm),
    running,
  };
}

export function getBeatAt(timeline: MusicalTimeline, nowMs: number): number {
  if (!timeline.running) return timeline.anchorBeat;
  const elapsedMs = Math.max(0, nowMs - timeline.anchorTimeMs);
  return timeline.anchorBeat + (elapsedMs * timeline.tempoBpm) / 60000;
}

export function startOrResumeTimeline(
  timeline: MusicalTimeline,
  nowMs: number
): MusicalTimeline {
  if (timeline.running) return timeline;
  return {
    ...timeline,
    anchorTimeMs: nowMs,
    running: true,
  };
}

export function pauseTimeline(
  timeline: MusicalTimeline,
  nowMs: number
): MusicalTimeline {
  const currentBeat = getBeatAt(timeline, nowMs);
  return {
    ...timeline,
    anchorBeat: currentBeat,
    anchorTimeMs: nowMs,
    running: false,
  };
}

export function setTimelineTempo(
  timeline: MusicalTimeline,
  nextTempoBpm: number,
  nowMs: number
): MusicalTimeline {
  const currentBeat = getBeatAt(timeline, nowMs);
  return {
    ...timeline,
    anchorBeat: currentBeat,
    anchorTimeMs: nowMs,
    tempoBpm: clampTempoBpm(nextTempoBpm),
  };
}

export function seekTimeline(
  timeline: MusicalTimeline,
  beat: number,
  nowMs: number
): MusicalTimeline {
  return {
    ...timeline,
    anchorBeat: Number.isFinite(beat) ? beat : 0,
    anchorTimeMs: nowMs,
  };
}

export function getBeatRangeForLoop(
  timeSignature: [number, number],
  totalBeats: number,
  loopRange: [number, number] | null
): { beatsPerMeasure: number; minBeat: number; maxBeat: number } {
  const beatsPerMeasure = getBeatsPerMeasure(timeSignature);
  const minBeat = loopRange ? (loopRange[0] - 1) * beatsPerMeasure : 0;
  const maxBeat = loopRange ? loopRange[1] * beatsPerMeasure : totalBeats;
  return { beatsPerMeasure, minBeat, maxBeat };
}

export function getMusicalPosition(
  beat: number,
  timeSignature: [number, number],
  subdivisionsPerBeat = 4
): MusicalPosition {
  const beatsPerMeasure = getBeatsPerMeasure(timeSignature);
  const safeBeat = Math.max(0, beat);
  const measureIdx = Math.floor((safeBeat + 1e-9) / beatsPerMeasure);
  const beatInMeasure = Math.max(0, safeBeat - measureIdx * beatsPerMeasure);
  const subdivisionIndex = Math.floor((beatInMeasure + 1e-9) * subdivisionsPerBeat);

  return {
    measure: measureIdx + 1,
    beatInMeasure,
    subdivisionIndex,
    beatsPerMeasure,
  };
}

export function getMetronomeTick(
  beat: number,
  timeSignature: [number, number]
): MetronomeTickInfo {
  const [num, den] = timeSignature;
  const safeNum = Math.max(1, Math.round(num || 4));
  const safeDen = Math.max(1, Math.round(den || 4));
  const beatUnitQuarterBeats = 4 / safeDen;
  const tickIndex = Math.floor((beat + 1e-6) / beatUnitQuarterBeats);
  const isDownbeat = ((tickIndex % safeNum) + safeNum) % safeNum === 0;

  return {
    tickIndex,
    isDownbeat,
    beatUnitQuarterBeats,
  };
}
