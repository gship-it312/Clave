import { StaffClef, buildStaffPositionInfo } from '../../musicalContracts';
import { createSeededRng, deriveSeed } from '../../seededRandom';

export function assignFingeringsAndCountShifts(params: {
  midis: readonly number[];
  clef: StaffClef;
  preferFlats: boolean;
  allowPositionShifts: boolean;
}): { fingers: Array<1 | 2 | 3 | 4 | 5>; shiftCount: number } {
  const { midis, clef, preferFlats, allowPositionShifts } = params;
  const diatonics = midis.map(
    (m) => buildStaffPositionInfo(m, clef, preferFlats).diatonicFromC4
  );
  const minDiatonic = Math.min(...diatonics);
  const maxDiatonic = Math.max(...diatonics);

  // Base 5-finger anchor covers [anchor .. anchor + 4]
  let anchor = minDiatonic;
  let shiftCount = 0;
  const fingers: Array<1 | 2 | 3 | 4 | 5> = [];

  for (let i = 0; i < diatonics.length; i++) {
    const d = diatonics[i];
    if (d < anchor || d > anchor + 4) {
      if (allowPositionShifts) {
        anchor = d < anchor ? d : d - 4;
        shiftCount += 1;
      }
    } else if (maxDiatonic - minDiatonic <= 4) {
      anchor = minDiatonic;
    }

    const offset = Math.max(0, Math.min(4, d - anchor));
    const finger = (clef === 'treble' ? offset + 1 : 5 - offset) as 1 | 2 | 3 | 4 | 5;
    fingers.push(finger);
  }

  return { fingers, shiftCount };
}

export function generateContourNotes(params: {
  pool: readonly number[];
  count: number;
  maxIntervalSemitones: number;
  allowPositionShifts: boolean;
  requiredPitchClass?: number;
  tonicPitchClass: number;
  seed: number;
}): number[] {
  const {
    pool,
    count,
    maxIntervalSemitones,
    allowPositionShifts,
    requiredPitchClass,
    tonicPitchClass,
    seed,
  } = params;
  const rng = createSeededRng(deriveSeed(seed, 'contour'));

  if (pool.length === 0) {
    return Array.from({ length: count }, () => 60);
  }

  // Pick tonic-anchored starting note if available inside pool
  const tonicIndices = pool
    .map((m, idx) => ({ m, idx }))
    .filter((entry) => ((entry.m % 12) + 12) % 12 === tonicPitchClass);
  const startIdx =
    tonicIndices.length > 0
      ? tonicIndices[0].idx
      : Math.floor(rng.next() * Math.min(3, pool.length));

  // Without position shifts, clamp note pool to a 5-note window around start
  const activePool =
    !allowPositionShifts && pool.length > 5
      ? pool.slice(Math.max(0, Math.min(pool.length - 5, startIdx)), Math.max(0, Math.min(pool.length - 5, startIdx)) + 5)
      : [...pool];

  const adjustedStartIdx = Math.max(0, activePool.indexOf(pool[startIdx]));
  const indices: number[] = [adjustedStartIdx];

  for (let step = 1; step < count; step++) {
    const prevIdx = indices[step - 1];
    const prevMidi = activePool[prevIdx];
    const isLastNote = step === count - 1;

    // On final note, prefer returning to tonic or stepwise resolution
    if (isLastNote) {
      const tonicEnd = activePool.findIndex(
        (m) =>
          ((m % 12) + 12) % 12 === tonicPitchClass &&
          Math.abs(m - prevMidi) <= maxIntervalSemitones
      );
      if (tonicEnd !== -1 && tonicEnd !== prevIdx) {
        indices.push(tonicEnd);
        continue;
      }
    }

    const maxDiatonicJump = maxIntervalSemitones <= 2 ? 1 : maxIntervalSemitones <= 4 ? 2 : 3;
    const candidates: number[] = [];
    for (let idx = 0; idx < activePool.length; idx++) {
      if (idx === prevIdx) continue;
      const semitoneDist = Math.abs(activePool[idx] - prevMidi);
      const diatonicDist = Math.abs(idx - prevIdx);
      if (semitoneDist <= maxIntervalSemitones && diatonicDist <= maxDiatonicJump) {
        candidates.push(idx);
      }
    }

    if (candidates.length === 0) {
      const fallback = prevIdx + 1 < activePool.length ? prevIdx + 1 : Math.max(0, prevIdx - 1);
      indices.push(fallback);
    } else {
      // Slightly prefer stepwise neighbors for singable sight-reading contour
      const stepwise = candidates.filter((idx) => Math.abs(idx - prevIdx) === 1);
      if (stepwise.length > 0 && (maxIntervalSemitones <= 2 || rng.next() < 0.7)) {
        indices.push(stepwise[Math.floor(rng.next() * stepwise.length)]);
      } else {
        indices.push(candidates[Math.floor(rng.next() * candidates.length)]);
      }
    }
  }

  const midis = indices.map((idx) => activePool[idx]);

  // If practicing a 1-accidental key signature (F# in G major or Bb in F major), ensure it appears
  if (
    requiredPitchClass !== undefined &&
    !midis.some((m) => ((m % 12) + 12) % 12 === requiredPitchClass)
  ) {
    const reqMidi = activePool.find((m) => ((m % 12) + 12) % 12 === requiredPitchClass);
    if (reqMidi !== undefined && midis.length >= 3) {
      // Find a slot whose neighbors stay within maxIntervalSemitones
      for (let i = 1; i < midis.length - 1; i++) {
        if (
          Math.abs(midis[i - 1] - reqMidi) <= maxIntervalSemitones &&
          Math.abs(midis[i + 1] - reqMidi) <= maxIntervalSemitones
        ) {
          midis[i] = reqMidi;
          break;
        }
      }
    }
  }

  return midis;
}
