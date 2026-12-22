import type { DiatonicStep, PitchSpelling } from '../musicModel';
import { makeBbox, preprocessOmrImage } from './imagePreprocess';
import {
  OMR_KEY_SIGNATURES,
  type OmrAccidental,
  type OmrBoundingBox,
  type OmrClef,
  type OmrGrayImage,
  type OmrLayoutMode,
  type OmrPageInspection,
  type OmrRecognitionResult,
  type OmrRecognizedEvent,
  type OmrStaffSystem,
} from './types';

// Diatonic steps upward from bottom staff line (line 4 index) for treble (E4) & bass (G2)
const TREBLE_BOTTOM_LINE_MIDI = 64; // E4
const BASS_BOTTOM_LINE_MIDI = 43; // G2
const MAJOR_STEP_OFFSETS = [0, 2, 4, 5, 7, 9, 11];
const DIATONIC_STEPS: ReadonlyArray<DiatonicStep> = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const SHARP_ORDER: ReadonlyArray<DiatonicStep> = ['F', 'C', 'G', 'D', 'A', 'E', 'B'];
const FLAT_ORDER: ReadonlyArray<DiatonicStep> = ['B', 'E', 'A', 'D', 'G', 'C', 'F'];

export function clampKeyFifths(fifths: number | undefined): number {
  if (fifths === undefined || !Number.isFinite(fifths)) return 0;
  return Math.max(-7, Math.min(7, Math.round(fifths)));
}

export function getKeySignatureLabel(fifths: number): string {
  const clamped = clampKeyFifths(fifths);
  const found = OMR_KEY_SIGNATURES.find((k) => k.fifths === clamped);
  if (!found) return 'C Major';
  return found.label.split(' / ')[0];
}

export function getKeySignatureAlterForStep(step: DiatonicStep, keyFifths: number): -1 | 0 | 1 {
  const fifths = clampKeyFifths(keyFifths);
  if (fifths > 0 && SHARP_ORDER.slice(0, fifths).includes(step)) return 1;
  if (fifths < 0 && FLAT_ORDER.slice(0, Math.abs(fifths)).includes(step)) return -1;
  return 0;
}

export function diatonicStepToPitch(
  step: DiatonicStep,
  octave: number,
  keyFifths = 0,
  explicitAccidental?: OmrAccidental
): { midi: number; pitchSpelling: PitchSpelling; accidental: OmrAccidental } {
  const stepIdx = DIATONIC_STEPS.indexOf(step);
  const safeIdx = stepIdx >= 0 ? stepIdx : 0;
  let alter: -1 | 0 | 1 = getKeySignatureAlterForStep(step, keyFifths);
  if (explicitAccidental === 'natural') alter = 0;
  else if (explicitAccidental === 'sharp') alter = 1;
  else if (explicitAccidental === 'flat') alter = -1;

  const rawMidi = (octave + 1) * 12 + MAJOR_STEP_OFFSETS[safeIdx] + alter;
  const midi = Math.max(21, Math.min(108, rawMidi));
  const accidental: OmrAccidental =
    explicitAccidental !== undefined
      ? explicitAccidental
      : alter === 1
        ? 'sharp'
        : alter === -1
          ? 'flat'
          : 'none';

  return {
    midi,
    pitchSpelling: { step: DIATONIC_STEPS[safeIdx], alter, octave },
    accidental,
  };
}

function diatonicOffsetToPitch(
  baseMidi: number,
  diatonicStepsUp: number,
  keyFifths = 0
): { midi: number; pitchSpelling: PitchSpelling; accidental: OmrAccidental } {
  const basePc = baseMidi % 12;
  const baseOct = Math.floor(baseMidi / 12) - 1;
  const baseStepIdx = MAJOR_STEP_OFFSETS.findIndex((o) => o === basePc);
  const safeBaseIdx = baseStepIdx >= 0 ? baseStepIdx : 0;
  const totalStep = safeBaseIdx + diatonicStepsUp;
  const octaveShift = Math.floor(totalStep / 7);
  const stepInOct = ((totalStep % 7) + 7) % 7;
  const step = DIATONIC_STEPS[stepInOct];
  const octave = baseOct + octaveShift;
  return diatonicStepToPitch(step, octave, keyFifths);
}

export function shouldPairAsGrandStaff(staves: readonly OmrStaffSystem[]): boolean {
  if (staves.length < 2 || staves.length % 2 !== 0) return false;
  const pairGaps: number[] = [];
  const interPairGaps: number[] = [];

  for (let i = 0; i < staves.length; i += 2) {
    const upper = staves[i];
    const lower = staves[i + 1];
    const avgSp = (upper.lineSpacing + lower.lineSpacing) / 2;
    const gap = lower.topY - upper.bottomY;
    if (gap < avgSp * 0.4 || gap > avgSp * 16) return false;
    pairGaps.push(gap);

    if (i + 2 < staves.length) {
      const nextUpper = staves[i + 2];
      interPairGaps.push(nextUpper.topY - lower.bottomY);
    }
  }

  if (pairGaps.length >= 2) {
    const avgPairGap = pairGaps.reduce((s, g) => s + g, 0) / pairGaps.length;
    const maxVar = Math.max(...pairGaps.map((g) => Math.abs(g - avgPairGap)));
    if (maxVar > Math.max(12, avgPairGap * 0.4)) return false;
    if (interPairGaps.length > 0) {
      const minInterGap = Math.min(...interPairGaps);
      if (minInterGap <= avgPairGap * 0.95) return false;
    }
  }

  return true;
}

export function assignStaffLayout(
  staves: readonly OmrStaffSystem[],
  layoutMode: OmrLayoutMode = 'auto',
  clefOverride?: OmrClef
): OmrStaffSystem[] {
  if (staves.length === 0) return [];

  if (layoutMode === 'single-treble') {
    return staves.map((s, idx) => ({ ...s, systemIndex: idx, clef: 'treble' }));
  }
  if (layoutMode === 'single-bass') {
    return staves.map((s, idx) => ({ ...s, systemIndex: idx, clef: 'bass' }));
  }
  if (layoutMode === 'grand-staff') {
    return staves.map((s, idx) => ({
      ...s,
      systemIndex: Math.floor(idx / 2),
      clef: idx % 2 === 0 ? 'treble' : 'bass',
    }));
  }

  // 'auto': honor explicit single-staff clef override for backward compatibility
  if (staves.length === 1 && clefOverride) {
    return [{ ...staves[0], systemIndex: 0, clef: clefOverride }];
  }

  if (shouldPairAsGrandStaff(staves) && !clefOverride) {
    return staves.map((s, idx) => ({
      ...s,
      systemIndex: Math.floor(idx / 2),
      clef: idx % 2 === 0 ? 'treble' : 'bass',
    }));
  }

  return staves.map((s, idx) => ({
    ...s,
    systemIndex: idx,
    clef: clefOverride ?? s.clef,
  }));
}

export function detectStaves(img: OmrGrayImage, threshold: number): OmrStaffSystem[] {
  const { width, height, data } = img;
  const rowCounts = new Int32Array(height);
  for (let y = 0; y < height; y++) {
    let count = 0;
    for (let x = 0; x < width; x++) {
      if (data[y * width + x] < threshold) count += 1;
    }
    rowCounts[y] = count;
  }

  // A staff line spans a substantial portion of the page width
  const minLineRun = Math.max(40, Math.round(width * 0.42));
  const candidateRows: number[] = [];
  for (let y = 0; y < height; y++) {
    if (rowCounts[y] >= minLineRun) {
      if (candidateRows.length > 0 && y - candidateRows[candidateRows.length - 1] <= 2) {
        // Collapse thick multi-pixel line into its center
        candidateRows[candidateRows.length - 1] = Math.round((candidateRows[candidateRows.length - 1] + y) / 2);
      } else {
        candidateRows.push(y);
      }
    }
  }

  const staves: OmrStaffSystem[] = [];
  let i = 0;
  while (i + 4 < candidateRows.length) {
    const group = candidateRows.slice(i, i + 5) as [number, number, number, number, number];
    const gaps = [
      group[1] - group[0],
      group[2] - group[1],
      group[3] - group[2],
      group[4] - group[3],
    ];
    const avgGap = (gaps[0] + gaps[1] + gaps[2] + gaps[3]) / 4;
    const maxDev = Math.max(...gaps.map((g) => Math.abs(g - avgGap)));

    if (avgGap >= 5 && avgGap <= 60 && maxDev <= Math.max(2, avgGap * 0.28)) {
      // Find horizontal extent from the middle staff line
      const midY = group[2];
      let leftX = width;
      let rightX = 0;
      for (let x = 0; x < width; x++) {
        if (data[midY * width + x] < threshold) {
          if (x < leftX) leftX = x;
          if (x > rightX) rightX = x;
        }
      }
      if (rightX <= leftX) {
        leftX = 0;
        rightX = width - 1;
      }

      // Detect vertical barlines spanning full staff height
      const topY = group[0];
      const bottomY = group[4];
      const staffHeight = bottomY - topY + 1;
      const barlineXs: number[] = [];
      for (let x = leftX + 2; x < rightX - 2; x++) {
        let dark = 0;
        for (let y = topY; y <= bottomY; y++) {
          if (data[y * width + x] < threshold) dark += 1;
        }
        if (dark >= staffHeight * 0.85) {
          if (barlineXs.length === 0 || x - barlineXs[barlineXs.length - 1] > Math.max(6, avgGap * 0.8)) {
            barlineXs.push(x);
          }
        }
      }

      const consistency = Math.max(0.4, Math.min(0.98, 1 - maxDev / Math.max(4, avgGap)));
      staves.push({
        id: `staff_${staves.length + 1}`,
        index: staves.length,
        systemIndex: staves.length,
        lineYs: group,
        lineSpacing: avgGap,
        topY,
        bottomY,
        leftX,
        rightX,
        clef: 'treble',
        barlineXs,
        confidence: consistency,
      });
      i += 5;
    } else {
      i += 1;
    }
  }

  return staves;
}

function removeStaffLinesForDetection(img: OmrGrayImage, staves: OmrStaffSystem[]): OmrGrayImage {
  const out = img.data.slice();
  const { width, height } = img;
  for (const staff of staves) {
    for (const lineY of staff.lineYs) {
      for (let x = staff.leftX; x <= staff.rightX; x++) {
        // Erase staff line pixel only if pixels sufficiently above & below are white (preserves noteheads/barlines)
        const above = lineY - 2 >= 0 ? img.data[(lineY - 2) * width + x] : 255;
        const below = lineY + 2 < height ? img.data[(lineY + 2) * width + x] : 255;
        if (above > 180 && below > 180) {
          for (let dy = -1; dy <= 1; dy++) {
            const yy = lineY + dy;
            if (yy >= 0 && yy < height) out[yy * width + x] = 255;
          }
        }
      }
    }
  }
  return { width, height, data: out };
}

interface BlobSummary {
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
  area: number;
  cx: number;
  cy: number;
}

function findConnectedBlobsInBand(
  img: OmrGrayImage,
  threshold: number,
  x0: number,
  x1: number,
  y0: number,
  y1: number
): BlobSummary[] {
  const { width, height, data } = img;
  const clampedX0 = Math.max(0, Math.floor(x0));
  const clampedX1 = Math.min(width - 1, Math.ceil(x1));
  const clampedY0 = Math.max(0, Math.floor(y0));
  const clampedY1 = Math.min(height - 1, Math.ceil(y1));
  const bandW = clampedX1 - clampedX0 + 1;
  const bandH = clampedY1 - clampedY0 + 1;
  if (bandW <= 0 || bandH <= 0) return [];

  const visited = new Uint8Array(bandW * bandH);
  const blobs: BlobSummary[] = [];

  for (let y = clampedY0; y <= clampedY1; y++) {
    for (let x = clampedX0; x <= clampedX1; x++) {
      const localIdx = (y - clampedY0) * bandW + (x - clampedX0);
      if (visited[localIdx] || data[y * width + x] >= threshold) continue;

      const stackX = [x];
      const stackY = [y];
      visited[localIdx] = 1;
      let minX = x;
      let maxX = x;
      let minY = y;
      let maxY = y;
      let area = 0;
      let sumX = 0;
      let sumY = 0;

      while (stackX.length > 0) {
        const cx = stackX.pop()!;
        const cy = stackY.pop()!;
        area += 1;
        sumX += cx;
        sumY += cy;
        if (cx < minX) minX = cx;
        if (cx > maxX) maxX = cx;
        if (cy < minY) minY = cy;
        if (cy > maxY) maxY = cy;

        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = cx + dx;
            const ny = cy + dy;
            if (nx < clampedX0 || nx > clampedX1 || ny < clampedY0 || ny > clampedY1) continue;
            const nIdx = (ny - clampedY0) * bandW + (nx - clampedX0);
            if (!visited[nIdx] && data[ny * width + nx] < threshold) {
              visited[nIdx] = 1;
              stackX.push(nx);
              stackY.push(ny);
            }
          }
        }
      }

      blobs.push({
        minX,
        minY,
        maxX,
        maxY,
        area,
        cx: sumX / area,
        cy: sumY / area,
      });
    }
  }

  return blobs;
}

/**
 * Splits a tall vertically merged blob (e.g., touching stacked noteheads in a dyad/triad)
 * into individual candidate notehead centroids using horizontal projection density.
 */
function splitTallBlobVertically(
  img: OmrGrayImage,
  threshold: number,
  blob: BlobSummary,
  lineSpacing: number
): BlobSummary[] {
  const { width, data } = img;
  const bh = blob.maxY - blob.minY + 1;
  const sliceCount = Math.max(2, Math.min(6, Math.round(bh / Math.max(6, lineSpacing))));
  const minSliceArea = Math.max(8, lineSpacing * lineSpacing * 0.16);
  const minSliceWidth = lineSpacing * 0.45;

  // Build row dark-pixel counts to place cut boundaries near local minima
  const rowCounts: number[] = [];
  for (let y = blob.minY; y <= blob.maxY; y++) {
    let count = 0;
    for (let x = blob.minX; x <= blob.maxX; x++) {
      if (data[y * width + x] < threshold) count += 1;
    }
    rowCounts.push(count);
  }

  const cuts: number[] = [blob.minY];
  for (let k = 1; k < sliceCount; k++) {
    const ideal = Math.round((k * bh) / sliceCount);
    const searchRadius = Math.max(2, Math.round(lineSpacing * 0.25));
    let bestOffset = ideal;
    let bestVal = Infinity;
    for (
      let off = Math.max(1, ideal - searchRadius);
      off <= Math.min(bh - 2, ideal + searchRadius);
      off++
    ) {
      const val = rowCounts[off] ?? Infinity;
      if (val < bestVal) {
        bestVal = val;
        bestOffset = off;
      }
    }
    const cutY = blob.minY + bestOffset;
    if (cutY > cuts[cuts.length - 1] + 2) {
      cuts.push(cutY);
    }
  }
  cuts.push(blob.maxY + 1);

  const parts: BlobSummary[] = [];
  for (let s = 0; s < cuts.length - 1; s++) {
    const yStart = cuts[s];
    const yEnd = cuts[s + 1] - 1;
    let minX = blob.maxX;
    let maxX = blob.minX;
    let minY = yEnd;
    let maxY = yStart;
    let area = 0;
    let sumX = 0;
    let sumY = 0;

    for (let y = yStart; y <= yEnd; y++) {
      for (let x = blob.minX; x <= blob.maxX; x++) {
        if (data[y * width + x] < threshold) {
          area += 1;
          sumX += x;
          sumY += y;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }

    const pw = maxX - minX + 1;
    if (area >= minSliceArea && pw >= minSliceWidth && maxY >= minY) {
      parts.push({
        minX,
        minY,
        maxX,
        maxY,
        area,
        cx: sumX / area,
        cy: sumY / area,
      });
    }
  }

  return parts.length >= 2 ? parts : [blob];
}

export function recognizeStaffEvents(params: {
  image: OmrGrayImage;
  threshold: number;
  staves: OmrStaffSystem[];
  clefOverride?: OmrClef;
  layoutMode?: OmrLayoutMode;
  keySignatureFifths?: number;
  region?: Pick<OmrBoundingBox, 'x' | 'y' | 'width' | 'height'>;
}): OmrRecognizedEvent[] {
  const cleaned = removeStaffLinesForDetection(params.image, params.staves);
  const keyFifths = clampKeyFifths(params.keySignatureFifths);
  const laidOutStaves = assignStaffLayout(
    params.staves,
    params.layoutMode ?? 'auto',
    params.clefOverride
  );
  const events: OmrRecognizedEvent[] = [];

  // Track cumulative beat & measure offsets per systemIndex so paired Grand Staff staves align at beat 0
  const systemBeatCounts = new Map<number, number>();
  const systemMeasureCounts = new Map<number, number>();
  const perStaffRaw: Array<{ staff: OmrStaffSystem; events: OmrRecognizedEvent[]; totalBeats: number; maxMeasure: number }> = [];

  for (const staff of laidOutStaves) {
    const clef = staff.clef;
    const sysIdx = staff.systemIndex ?? staff.index;
    const baseMidi = clef === 'bass' ? BASS_BOTTOM_LINE_MIDI : TREBLE_BOTTOM_LINE_MIDI;
    const sp = staff.lineSpacing;
    const y0 = Math.max(0, staff.topY - Math.round(sp * 3));
    const y1 = Math.min(params.image.height - 1, staff.bottomY + Math.round(sp * 3));
    const x0 = params.region ? Math.max(staff.leftX, params.region.x) : staff.leftX;
    const x1 = params.region ? Math.min(staff.rightX, params.region.x + params.region.width) : staff.rightX;
    if (x1 <= x0) continue;
    if (params.region && (y1 < params.region.y || y0 > params.region.y + params.region.height)) {
      continue;
    }

    const blobs = findConnectedBlobsInBand(cleaned, params.threshold, x0, x1, y0, y1);
    const noteheads: BlobSummary[] = [];

    for (const b of blobs) {
      const bw = b.maxX - b.minX + 1;
      const bh = b.maxY - b.minY + 1;
      // Skip tiny dust specks, thin barlines, or very wide blobs
      if (bw < sp * 0.45 || bh < sp * 0.4) continue;
      if (bw > sp * 2.2) continue;
      if (staff.barlineXs.some((bx) => Math.abs(b.cx - bx) <= Math.max(2, sp * 0.25))) continue;

      if (bh >= sp * 1.6 && bh <= sp * 6.5) {
        noteheads.push(...splitTallBlobVertically(cleaned, params.threshold, b, sp));
      } else if (bh < sp * 1.6 && b.area >= Math.max(8, sp * sp * 0.2)) {
        noteheads.push(b);
      }
    }

    // Sort horizontally, then group vertical chord stacks sharing the same X tolerance (<= 0.9 * lineSpacing)
    noteheads.sort((a, b) => a.cx - b.cx);
    const chordTolerance = sp * 0.9;
    const chordColumns: Array<{ anchorCx: number; notes: BlobSummary[] }> = [];

    for (const nh of noteheads) {
      const prevCol = chordColumns[chordColumns.length - 1];
      if (prevCol && Math.abs(nh.cx - prevCol.anchorCx) <= chordTolerance) {
        prevCol.notes.push(nh);
        prevCol.anchorCx =
          prevCol.notes.reduce((sum, n) => sum + n.cx, 0) / prevCol.notes.length;
      } else {
        chordColumns.push({ anchorCx: nh.cx, notes: [nh] });
      }
    }

    const bottomLineY = staff.lineYs[4];
    const halfStep = sp / 2;
    const staffEvents: OmrRecognizedEvent[] = [];
    let maxMeasure = 1;

    chordColumns.forEach((col, colIdx) => {
      // Order bottom-to-top (lowest pitch first)
      col.notes.sort((a, b) => b.cy - a.cy);
      const colMeasure = staff.barlineXs.filter((bx) => bx < col.anchorCx).length + 1;
      if (colMeasure > maxMeasure) maxMeasure = colMeasure;

      col.notes.forEach((blob, noteIdx) => {
        const bw = blob.maxX - blob.minX + 1;
        const bh = blob.maxY - blob.minY + 1;
        const diatonicStepsUp = Math.round((bottomLineY - blob.cy) / halfStep);
        const pitched = diatonicOffsetToPitch(baseMidi, diatonicStepsUp, keyFifths);

        const aspect = bw / Math.max(1, bh);
        const aspectScore = Math.max(0.35, Math.min(1, 1 - Math.abs(aspect - 1.2) * 0.55));
        const snapErr = Math.abs((bottomLineY - blob.cy) / halfStep - diatonicStepsUp);
        const alignmentScore = Math.max(0.4, Math.min(1, 1 - snapErr));
        const confidence =
          Math.round(((aspectScore * 0.5 + alignmentScore * 0.5) * staff.confidence) * 100) / 100;

        const warnings: string[] = [];
        if (confidence < 0.7) {
          warnings.push('Lower confidence notehead — verify pitch and duration against the original scan.');
        }

        staffEvents.push({
          id: `omr_${staff.index}_${colIdx}_${noteIdx}_${Math.round(blob.cx)}`,
          kind: 'note',
          pageIndex: 0,
          staffId: staff.id,
          systemIndex: sysIdx,
          measure: colMeasure,
          voice: clef === 'bass' ? 2 : 1,
          clef,
          startBeat: colIdx,
          durationBeats: 1,
          midi: pitched.midi,
          pitchSpelling: pitched.pitchSpelling,
          accidental: pitched.accidental,
          confidence,
          bbox: makeBbox(blob.minX, blob.minY, bw, bh, params.image.width, params.image.height),
          source: 'recognized',
          warnings,
        });
      });
    });

    const totalBeats = chordColumns.length;
    systemBeatCounts.set(sysIdx, Math.max(systemBeatCounts.get(sysIdx) ?? 0, totalBeats));
    systemMeasureCounts.set(sysIdx, Math.max(systemMeasureCounts.get(sysIdx) ?? 1, maxMeasure));
    perStaffRaw.push({ staff: { ...staff, systemIndex: sysIdx, clef }, events: staffEvents, totalBeats, maxMeasure });
  }

  // Compute cumulative system start beat and measure offsets
  const orderedSystems = Array.from(systemBeatCounts.keys()).sort((a, b) => a - b);
  const systemBeatOffset = new Map<number, number>();
  const systemMeasureOffset = new Map<number, number>();
  let beatAcc = 0;
  let measureAcc = 0;
  for (const sys of orderedSystems) {
    systemBeatOffset.set(sys, beatAcc);
    systemMeasureOffset.set(sys, measureAcc);
    beatAcc += systemBeatCounts.get(sys) ?? 0;
    measureAcc += systemMeasureCounts.get(sys) ?? 1;
  }

  for (const entry of perStaffRaw) {
    const sysIdx = entry.staff.systemIndex ?? entry.staff.index;
    const bOff = systemBeatOffset.get(sysIdx) ?? 0;
    const mOff = systemMeasureOffset.get(sysIdx) ?? 0;
    for (const ev of entry.events) {
      events.push({
        ...ev,
        startBeat: ev.startBeat + bOff,
        measure: ev.measure + mOff,
      });
    }
  }

  events.sort((a, b) => {
    if (a.startBeat !== b.startBeat) return a.startBeat - b.startBeat;
    if (a.clef !== b.clef) return a.clef === 'treble' ? -1 : 1;
    return (a.midi ?? 0) - (b.midi ?? 0);
  });

  return events;
}

export function runOmrRecognition(
  rawImage: OmrGrayImage,
  inspection: OmrPageInspection,
  options?: {
    clefOverride?: OmrClef;
    layoutMode?: OmrLayoutMode;
    keySignatureFifths?: number;
  }
): OmrRecognitionResult {
  const layoutMode: OmrLayoutMode = options?.layoutMode ?? 'auto';
  const keySignatureFifths = clampKeyFifths(options?.keySignatureFifths);
  const { image, report } = preprocessOmrImage(rawImage);
  const detectedStaves = detectStaves(image, report.binaryThreshold);
  const staves = assignStaffLayout(detectedStaves, layoutMode, options?.clefOverride);
  const events = recognizeStaffEvents({
    image,
    threshold: report.binaryThreshold,
    staves,
    clefOverride: options?.clefOverride,
    layoutMode,
    keySignatureFifths,
  });

  const warnings: string[] = [...inspection.warnings];
  if (staves.length === 0) {
    warnings.push('No 5-line staves detected. Ensure the scan is clean, well-lit, and horizontally aligned.');
  } else if (events.length === 0) {
    warnings.push('Staff lines were found, but no noteheads matched the clean draft-scanner threshold.');
  }

  const overallConfidence =
    events.length > 0
      ? Math.round((events.reduce((sum, e) => sum + e.confidence, 0) / events.length) * 100) / 100
      : 0;

  return {
    engineId: 'clave-omr-draft-v2',
    engineVersion: '2.0.0',
    inspection: {
      ...inspection,
      widthPx: rawImage.width,
      heightPx: rawImage.height,
    },
    preprocessing: report,
    staves,
    events,
    overallConfidence,
    warnings,
    layoutMode,
    keySignatureFifths,
  };
}

function drawNotehead(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  cx: number,
  cy: number,
  sp: number
): void {
  const rx = sp * 0.56;
  const ry = sp * 0.44;
  for (let dy = -Math.ceil(ry); dy <= Math.ceil(ry); dy++) {
    for (let dx = -Math.ceil(rx); dx <= Math.ceil(rx); dx++) {
      if ((dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1) {
        const xi = Math.round(cx + dx);
        const yi = Math.round(cy + dy);
        if (xi >= 0 && xi < width && yi >= 0 && yi < height) {
          data[yi * width + xi] = 15;
        }
      }
    }
  }
}

function midiToStepsUpForClef(midi: number, clef: OmrClef): number {
  const baseMidi = clef === 'bass' ? BASS_BOTTOM_LINE_MIDI : TREBLE_BOTTOM_LINE_MIDI;
  const pc = ((midi % 12) + 12) % 12;
  const oct = Math.floor(midi / 12) - 1;
  const basePc = baseMidi % 12;
  const baseOct = Math.floor(baseMidi / 12) - 1;
  let stepIdx = MAJOR_STEP_OFFSETS.findIndex((o) => o === pc);
  if (stepIdx < 0) stepIdx = MAJOR_STEP_OFFSETS.findIndex((o) => o === pc - 1);
  if (stepIdx < 0) stepIdx = 0;
  const baseIdx = MAJOR_STEP_OFFSETS.findIndex((o) => o === basePc);
  return (oct - baseOct) * 7 + (stepIdx - Math.max(0, baseIdx));
}

function drawStaffOnBuffer(params: {
  data: Uint8ClampedArray;
  width: number;
  height: number;
  topLineY: number;
  lineSpacing: number;
  clef: OmrClef;
  columns: ReadonlyArray<ReadonlyArray<number>>;
  barlineAfterIndices?: number[];
}): void {
  const { data, width, height, topLineY, lineSpacing: sp, clef, columns, barlineAfterIndices } = params;
  const setDark = (x: number, y: number) => {
    const xi = Math.round(x);
    const yi = Math.round(y);
    if (xi >= 0 && xi < width && yi >= 0 && yi < height) {
      data[yi * width + xi] = 15;
    }
  };

  for (let l = 0; l < 5; l++) {
    const y = topLineY + l * sp;
    for (let x = 24; x < width - 24; x++) {
      setDark(x, y);
    }
  }

  const bottomLineY = topLineY + 4 * sp;
  const slotWidth = Math.floor((width - 120) / Math.max(1, columns.length));

  columns.forEach((colMidis, idx) => {
    const cx = 72 + idx * slotWidth;
    for (const midi of colMidis) {
      const stepsUp = midiToStepsUpForClef(midi, clef);
      const cy = bottomLineY - stepsUp * (sp / 2);
      drawNotehead(data, width, height, cx, cy, sp);
    }
    if (barlineAfterIndices?.includes(idx)) {
      const bx = cx + Math.round(slotWidth / 2);
      for (let y = topLineY; y <= bottomLineY; y++) {
        setDark(bx, y);
        setDark(bx + 1, y);
      }
    }
  });
}

/**
 * Generates a crisp synthetic single-staff grayscale image for deterministic OMR testing
 * and interactive preview verification.
 */
export function createSyntheticOmrStaffImage(params: {
  width?: number;
  height?: number;
  lineSpacing?: number;
  topLineY?: number;
  clef?: OmrClef;
  midis: number[];
  barlineAfterIndices?: number[];
}): OmrGrayImage {
  const width = params.width ?? 640;
  const height = params.height ?? 180;
  const sp = params.lineSpacing ?? 14;
  const topLineY = params.topLineY ?? 60;
  const data = new Uint8ClampedArray(width * height).fill(255);

  drawStaffOnBuffer({
    data,
    width,
    height,
    topLineY,
    lineSpacing: sp,
    clef: params.clef ?? 'treble',
    columns: params.midis.map((m) => [m]),
    barlineAfterIndices: params.barlineAfterIndices,
  });

  return { width, height, data };
}

/**
 * Generates a synthetic single-staff image with vertical chord stacks (dyads, triads, etc.)
 * for deterministic chord-grouping tests.
 */
export function createSyntheticOmrChordImage(params: {
  width?: number;
  height?: number;
  lineSpacing?: number;
  topLineY?: number;
  clef?: OmrClef;
  chords: ReadonlyArray<ReadonlyArray<number>>;
  barlineAfterIndices?: number[];
}): OmrGrayImage {
  const width = params.width ?? 640;
  const height = params.height ?? 200;
  const sp = params.lineSpacing ?? 14;
  const topLineY = params.topLineY ?? 70;
  const data = new Uint8ClampedArray(width * height).fill(255);

  drawStaffOnBuffer({
    data,
    width,
    height,
    topLineY,
    lineSpacing: sp,
    clef: params.clef ?? 'treble',
    columns: params.chords,
    barlineAfterIndices: params.barlineAfterIndices,
  });

  return { width, height, data };
}

/**
 * Generates a synthetic paired Grand Staff image (treble upper staff + bass lower staff)
 * for deterministic system-pairing and two-hand reconstruction tests.
 */
export function createSyntheticGrandStaffImage(params: {
  width?: number;
  height?: number;
  lineSpacing?: number;
  trebleColumns: ReadonlyArray<ReadonlyArray<number>>;
  bassColumns: ReadonlyArray<ReadonlyArray<number>>;
  barlineAfterIndices?: number[];
}): OmrGrayImage {
  const width = params.width ?? 640;
  const sp = params.lineSpacing ?? 12;
  const trebleTopY = 48;
  const bassTopY = trebleTopY + 4 * sp + Math.round(sp * 6);
  const height = params.height ?? bassTopY + 4 * sp + 60;
  const data = new Uint8ClampedArray(width * height).fill(255);

  drawStaffOnBuffer({
    data,
    width,
    height,
    topLineY: trebleTopY,
    lineSpacing: sp,
    clef: 'treble',
    columns: params.trebleColumns,
    barlineAfterIndices: params.barlineAfterIndices,
  });
  drawStaffOnBuffer({
    data,
    width,
    height,
    topLineY: bassTopY,
    lineSpacing: sp,
    clef: 'bass',
    columns: params.bassColumns,
    barlineAfterIndices: params.barlineAfterIndices,
  });

  return { width, height, data };
}

