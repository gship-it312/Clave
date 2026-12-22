import { NoteEvent, Piece, PracticeHandFilter } from '../../../types/music';
import { getBeatsPerMeasure } from '../../../utils/musicTheory';
import { computeExerciseFingerprint, computeExerciseId } from '../exerciseIdentity';
import {
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  ExerciseValidationResult,
  GeneratedExercise,
  RhythmAnswerPayload,
  RhythmChoiceOption,
  RhythmIdentifyVariant,
  RhythmSymbolKind,
  difficultyNumberToLabel,
  handFilterToNoteHand,
} from '../exerciseTypes';
import {
  RHYTHM_SYMBOL_METADATA,
  buildStructuredRhythmEvents,
  durationToRhythmSymbol,
} from '../rhythmNotation';
import { createSeededRng } from '../seededRandom';

export const RHYTHM_GENERATOR_ID = 'rhythm-v1';
export const RHYTHM_GENERATOR_VERSION = 2;

export { durationToRhythmSymbol };

interface RhythmCellElement {
  duration: number;
  isRest: boolean;
}

type MeterKey = '4/4' | '3/4' | '2/4' | '6/8' | '3/8';

const RHYTHM_CELLS_BY_METER: Record<
  MeterKey,
  {
    foundational: RhythmCellElement[][];
    intermediate: RhythmCellElement[][];
    sixteenths: RhythmCellElement[][];
    syncopated: RhythmCellElement[][];
  }
> = {
  '4/4': {
    foundational: [
      [
        { duration: 1, isRest: false },
        { duration: 1, isRest: false },
        { duration: 1, isRest: false },
        { duration: 1, isRest: false },
      ],
      [
        { duration: 2, isRest: false },
        { duration: 2, isRest: false },
      ],
      [
        { duration: 2, isRest: false },
        { duration: 1, isRest: false },
        { duration: 1, isRest: false },
      ],
      [
        { duration: 1, isRest: false },
        { duration: 1, isRest: false },
        { duration: 2, isRest: false },
      ],
      [{ duration: 4, isRest: false }],
      [
        { duration: 1, isRest: false },
        { duration: 1, isRest: false },
        { duration: 1, isRest: false },
        { duration: 1, isRest: true },
      ],
      [
        { duration: 2, isRest: false },
        { duration: 1, isRest: false },
        { duration: 1, isRest: true },
      ],
      [
        { duration: 2, isRest: true },
        { duration: 1, isRest: false },
        { duration: 1, isRest: false },
      ],
    ],
    intermediate: [
      [
        { duration: 1, isRest: false },
        { duration: 1, isRest: true },
        { duration: 1, isRest: false },
        { duration: 1, isRest: false },
      ],
      [
        { duration: 3, isRest: false },
        { duration: 1, isRest: false },
      ],
      [
        { duration: 1, isRest: false },
        { duration: 3, isRest: false },
      ],
      [
        { duration: 2, isRest: false },
        { duration: 1, isRest: true },
        { duration: 1, isRest: false },
      ],
      [
        { duration: 1, isRest: false },
        { duration: 1, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 1, isRest: false },
      ],
      [
        { duration: 1.5, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 2, isRest: false },
      ],
      [
        { duration: 1.5, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 1, isRest: false },
        { duration: 1, isRest: false },
      ],
    ],
    sixteenths: [
      [
        { duration: 1, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 1, isRest: false },
        { duration: 1, isRest: false },
      ],
      [
        { duration: 0.5, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 2, isRest: false },
      ],
      [
        { duration: 0.75, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 1, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 1, isRest: false },
      ],
    ],
    syncopated: [
      [
        { duration: 0.5, isRest: false },
        { duration: 1, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 1, isRest: false },
        { duration: 1, isRest: false },
      ],
      [
        { duration: 1, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 1, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 1, isRest: false },
      ],
      [
        { duration: 1.5, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 1.5, isRest: false },
        { duration: 0.5, isRest: false },
      ],
      [
        { duration: 1, isRest: false },
        { duration: 0.5, isRest: true },
        { duration: 0.5, isRest: false },
        { duration: 1, isRest: false },
        { duration: 1, isRest: false },
      ],
    ],
  },
  '3/4': {
    foundational: [
      [
        { duration: 1, isRest: false },
        { duration: 1, isRest: false },
        { duration: 1, isRest: false },
      ],
      [
        { duration: 2, isRest: false },
        { duration: 1, isRest: false },
      ],
      [
        { duration: 1, isRest: false },
        { duration: 2, isRest: false },
      ],
      [{ duration: 3, isRest: false }],
    ],
    intermediate: [
      [
        { duration: 1, isRest: false },
        { duration: 1, isRest: true },
        { duration: 1, isRest: false },
      ],
      [
        { duration: 1, isRest: false },
        { duration: 1, isRest: false },
        { duration: 1, isRest: true },
      ],
      [
        { duration: 1.5, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 1, isRest: false },
      ],
      [
        { duration: 1, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 1, isRest: false },
      ],
    ],
    sixteenths: [
      [
        { duration: 1, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 1, isRest: false },
      ],
      [
        { duration: 0.75, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 1, isRest: false },
      ],
    ],
    syncopated: [
      [
        { duration: 0.5, isRest: false },
        { duration: 1, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 1, isRest: false },
      ],
      [
        { duration: 1, isRest: false },
        { duration: 1.5, isRest: false },
        { duration: 0.5, isRest: false },
      ],
    ],
  },
  '2/4': {
    foundational: [
      [
        { duration: 1, isRest: false },
        { duration: 1, isRest: false },
      ],
      [{ duration: 2, isRest: false }],
      [
        { duration: 1, isRest: false },
        { duration: 1, isRest: true },
      ],
    ],
    intermediate: [
      [
        { duration: 0.5, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 1, isRest: false },
      ],
      [
        { duration: 1, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 0.5, isRest: false },
      ],
      [
        { duration: 1.5, isRest: false },
        { duration: 0.5, isRest: false },
      ],
    ],
    sixteenths: [
      [
        { duration: 0.25, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 1, isRest: false },
      ],
      [
        { duration: 0.75, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 0.5, isRest: false },
      ],
    ],
    syncopated: [
      [
        { duration: 0.5, isRest: false },
        { duration: 1, isRest: false },
        { duration: 0.5, isRest: false },
      ],
      [
        { duration: 0.5, isRest: true },
        { duration: 0.5, isRest: false },
        { duration: 1, isRest: false },
      ],
    ],
  },
  '6/8': {
    foundational: [
      [
        { duration: 1.5, isRest: false },
        { duration: 1.5, isRest: false },
      ],
      [
        { duration: 0.5, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 1.5, isRest: false },
      ],
      [
        { duration: 1.5, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 0.5, isRest: false },
      ],
    ],
    intermediate: [
      [
        { duration: 1, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 1, isRest: false },
        { duration: 0.5, isRest: false },
      ],
      [
        { duration: 1, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 1.5, isRest: false },
      ],
      [
        { duration: 1.5, isRest: false },
        { duration: 1, isRest: false },
        { duration: 0.5, isRest: true },
      ],
    ],
    sixteenths: [
      [
        { duration: 0.5, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 1.5, isRest: false },
      ],
      [
        { duration: 0.75, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 1.5, isRest: false },
      ],
    ],
    syncopated: [
      [
        { duration: 0.5, isRest: false },
        { duration: 1, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 1, isRest: false },
      ],
    ],
  },
  '3/8': {
    foundational: [
      [
        { duration: 0.5, isRest: false },
        { duration: 0.5, isRest: false },
        { duration: 0.5, isRest: false },
      ],
      [
        { duration: 1, isRest: false },
        { duration: 0.5, isRest: false },
      ],
      [{ duration: 1.5, isRest: false }],
    ],
    intermediate: [
      [
        { duration: 0.5, isRest: false },
        { duration: 1, isRest: false },
      ],
      [
        { duration: 0.5, isRest: false },
        { duration: 0.5, isRest: true },
        { duration: 0.5, isRest: false },
      ],
    ],
    sixteenths: [
      [
        { duration: 0.5, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 0.5, isRest: false },
      ],
      [
        { duration: 0.75, isRest: false },
        { duration: 0.25, isRest: false },
        { duration: 0.5, isRest: false },
      ],
    ],
    syncopated: [
      [
        { duration: 0.5, isRest: true },
        { duration: 0.5, isRest: false },
        { duration: 0.5, isRest: false },
      ],
    ],
  },
};

function resolveMeterKey(ts: [number, number]): MeterKey | null {
  const key = `${ts[0]}/${ts[1]}`;
  if (key === '4/4' || key === '3/4' || key === '2/4' || key === '6/8' || key === '3/8') {
    return key;
  }
  return null;
}

function symbolToShortLabel(symbol: RhythmSymbolKind): string {
  return RHYTHM_SYMBOL_METADATA[symbol]?.shortLabel ?? symbol;
}

function formatPatternLabel(
  cells: ReadonlyArray<RhythmCellElement>,
  beatsPerMeasure: number,
  tiedFromPrevious?: ReadonlyArray<boolean>
): string {
  const barChunks: string[] = [];
  let cursor = 0;
  let currentBar: string[] = [];

  for (let i = 0; i < cells.length; i++) {
    const c = cells[i];
    const sym = durationToRhythmSymbol(c.duration, c.isRest);
    const short = symbolToShortLabel(sym);
    const text = tiedFromPrevious?.[i] ? `~${short}` : short;
    currentBar.push(text);
    cursor = Math.round((cursor + c.duration) * 1000) / 1000;
    const remainder = Math.round((cursor % beatsPerMeasure) * 1000) / 1000;
    if (remainder === 0 || Math.abs(remainder - beatsPerMeasure) < 0.001) {
      barChunks.push(currentBar.join(' · '));
      currentBar = [];
    }
  }
  if (currentBar.length > 0) {
    barChunks.push(currentBar.join(' · '));
  }
  return barChunks.join(' | ');
}

function isDottedDuration(duration: number): boolean {
  return Math.abs(duration - 3) < 0.01 || Math.abs(duration - 1.5) < 0.01 || Math.abs(duration - 0.75) < 0.01;
}

function getAllowedCellsForConfig(
  meter: MeterKey,
  config: ExerciseGeneratorConfig
): RhythmCellElement[][] {
  const bank = RHYTHM_CELLS_BY_METER[meter];
  const targetsSyncopation = config.targetSkillIds.includes('rhythm-syncopation-dotted');
  const pool: RhythmCellElement[][] = [...bank.foundational];
  if (config.difficulty >= 3 || targetsSyncopation) {
    pool.push(...bank.intermediate);
  }
  if (
    config.constraints.allowSixteenths === true ||
    (config.difficulty >= 6 && config.constraints.allowSixteenths !== false)
  ) {
    pool.push(...bank.sixteenths);
  }
  if (config.difficulty >= 5 || targetsSyncopation) {
    pool.push(...bank.syncopated);
  }

  if (config.constraints.allowDotted === false) {
    const filtered = pool.filter((cell) => !cell.some((el) => isDottedDuration(el.duration)));
    if (filtered.length > 0) return filtered;
  }

  return pool;
}

function cellsToOnsetsAndDurations(cells: readonly RhythmCellElement[]): {
  onsetBeats: number[];
  durationsBeats: number[];
  isRestAt: boolean[];
} {
  const onsetBeats: number[] = [];
  const durationsBeats: number[] = [];
  const isRestAt: boolean[] = [];
  let cursor = 0;
  for (const c of cells) {
    onsetBeats.push(Math.round(cursor * 1000) / 1000);
    durationsBeats.push(c.duration);
    isRestAt.push(c.isRest);
    cursor = Math.round((cursor + c.duration) * 1000) / 1000;
  }
  return { onsetBeats, durationsBeats, isRestAt };
}

function formatBeatCountLabel(beats: number, meter: MeterKey): string {
  const beatStr = Number.isInteger(beats) ? String(beats) : String(Math.round(beats * 100) / 100);
  if (meter === '6/8' || meter === '3/8') {
    const eighths = Math.round(beats * 2);
    return `${beatStr} quarter ${beats === 1 ? 'beat' : 'beats'} (${eighths} eighth pulses)`;
  }
  return `${beatStr} ${beats === 1 ? 'beat' : 'beats'}`;
}

export function validateRhythmConfig(
  config: ExerciseGeneratorConfig
): ExerciseValidationResult {
  const errors: string[] = [];
  const meter = resolveMeterKey(config.constraints.timeSignature);
  if (!meter) {
    errors.push(
      `Unsupported rhythm timeSignature [${config.constraints.timeSignature.join('/')}]. Supported meters: 4/4, 3/4, 2/4, 6/8, 3/8.`
    );
  }
  return { valid: errors.length === 0, errors };
}

export const rhythmGenerator: ExerciseGeneratorDefinition = {
  generatorId: RHYTHM_GENERATOR_ID,
  generatorVersion: RHYTHM_GENERATOR_VERSION,
  supportedTypes: ['rhythm-clap-or-tap', 'rhythm-performance'],
  defaultConstraints: {
    clef: 'treble',
    minMidi: 60,
    maxMidi: 60,
    allowAccidentals: false,
    allowLedgerLines: true,
    tempoBpm: 72,
    timeSignature: [4, 4],
    bars: 2,
    hand: 'right',
    hintAvailable: true,
    choiceCount: 4,
  },
  validateConfig: validateRhythmConfig,
  generate: (config, createdAt = Date.now()): GeneratedExercise => {
    const rng = createSeededRng(config.seed);
    const { timeSignature, bars, tempoBpm, hand, minMidi, maxMidi } = config.constraints;
    const meter = resolveMeterKey(timeSignature);
    if (!meter) {
      throw new Error(`Unsupported timeSignature ${timeSignature.join('/')}`);
    }

    const beatsPerMeasure = getBeatsPerMeasure(timeSignature);
    const totalBeats = Math.round(beatsPerMeasure * bars * 1000) / 1000;
    const cellPool = getAllowedCellsForConfig(meter, config);

    const barsElements: RhythmCellElement[][] = [];
    for (let b = 0; b < bars; b++) {
      let cell = rng.pick(cellPool);
      if (b === 0 && cell.every((el) => el.isRest)) {
        cell = cellPool[0];
      }
      barsElements.push(cell);
    }

    const flatCells: RhythmCellElement[] = [];
    const barEndIndices = new Set<number>();
    for (let b = 0; b < barsElements.length; b++) {
      for (const el of barsElements[b]) {
        flatCells.push(el);
      }
      barEndIndices.add(flatCells.length - 1);
    }

    const mode: 'tap' | 'identify' =
      config.exerciseType === 'rhythm-performance'
        ? 'tap'
        : config.constraints.rhythmIdentifyVariant
          ? 'identify'
          : rng.chance(0.65)
            ? 'tap'
            : 'identify';

    const identifyVariant: RhythmIdentifyVariant | undefined =
      mode === 'identify'
        ? config.constraints.rhythmIdentifyVariant ??
          rng.pick<RhythmIdentifyVariant>([
            'match-pattern',
            'identify-symbol',
            'count-beats',
            'complete-measure',
          ])
        : undefined;

    // Optional barline ties for difficulty >= 4 or syncopation drills across >= 2 bars
    const tiedFromPrevious: boolean[] = flatCells.map(() => false);
    const allowTies =
      bars >= 2 &&
      (config.difficulty >= 4 || config.targetSkillIds.includes('rhythm-syncopation-dotted'));

    if (allowTies) {
      for (const endIdx of barEndIndices) {
        const nextIdx = endIdx + 1;
        if (
          nextIdx < flatCells.length &&
          !flatCells[endIdx].isRest &&
          !flatCells[nextIdx].isRest &&
          rng.chance(0.45)
        ) {
          tiedFromPrevious[nextIdx] = true;
        }
      }
    }

    const onsetBeats: number[] = [];
    const durationsBeats: number[] = [];
    const isRestAt: boolean[] = [];
    const symbols: RhythmSymbolKind[] = [];

    let cursor = 0;
    for (let i = 0; i < flatCells.length; i++) {
      const cell = flatCells[i];
      onsetBeats.push(Math.round(cursor * 1000) / 1000);
      durationsBeats.push(cell.duration);
      isRestAt.push(cell.isRest);
      symbols.push(durationToRhythmSymbol(cell.duration, cell.isRest));
      cursor = Math.round((cursor + cell.duration) * 1000) / 1000;
    }

    const events = buildStructuredRhythmEvents({
      timeSignature,
      onsetBeats,
      durationsBeats,
      isRestAt,
      tiedFromPrevious,
    });

    // Build synchronized NoteEvents on an anchor pitch so audio preview, staff, and Practice Engine agree
    const anchorMidi = Math.max(
      minMidi,
      Math.min(maxMidi, hand === 'left' ? 48 : 60)
    );
    const noteHand = handFilterToNoteHand(hand, anchorMidi);
    const id = computeExerciseId({
      generatorId: RHYTHM_GENERATOR_ID,
      generatorVersion: RHYTHM_GENERATOR_VERSION,
      exerciseType: config.exerciseType,
      seed: config.seed,
    });

    const notes: NoteEvent[] = [];
    let noteSeq = 0;
    for (let i = 0; i < flatCells.length; i++) {
      if (isRestAt[i] || tiedFromPrevious[i]) continue;
      let soundingDuration = durationsBeats[i];
      let j = i + 1;
      while (j < flatCells.length && tiedFromPrevious[j] && !isRestAt[j]) {
        soundingDuration = Math.round((soundingDuration + durationsBeats[j]) * 1000) / 1000;
        j++;
      }
      notes.push({
        id: `${id}-r${noteSeq++}`,
        midi: anchorMidi,
        startBeat: onsetBeats[i],
        durationBeats: soundingDuration,
        hand: noteHand,
        velocity: 86,
      });
    }

    const notationText = formatPatternLabel(flatCells, beatsPerMeasure, tiedFromPrevious);
    let expectedChoiceId: string | undefined;
    let choices: RhythmChoiceOption[] | undefined;
    let highlightedEventIndex: number | undefined;
    let missingEventIndex: number | undefined;
    let title = `${meter} Rhythm Pulse Drill`;
    let instructions = `Listen to the ${beatsPerMeasure}-beat count-in, then tap or play the ${meter} rhythm steadily at ${tempoBpm} BPM.`;
    let hintText = config.constraints.hintAvailable
      ? `Count ${timeSignature[0]} steady pulses per bar (${meter}) and watch for rests or ties across barlines.`
      : undefined;

    if (mode === 'identify') {
      const targetChoiceCount = Math.min(4, Math.max(2, config.constraints.choiceCount ?? 4));

      if (identifyVariant === 'identify-symbol') {
        const untiedIndices = events
          .map((ev, idx) => ({ ev, idx }))
          .filter(({ ev }) => !ev.tiedFromPrevious && !ev.tiedToNext)
          .map(({ idx }) => idx);
        highlightedEventIndex =
          untiedIndices.length > 0 ? rng.pick(untiedIndices) : 0;
        const targetEvent = events[highlightedEventIndex];
        const targetSymbol = targetEvent.symbol;

        const candidatePool = Array.from(
          new Set<RhythmSymbolKind>([
            targetSymbol,
            ...symbols,
            'whole',
            'dotted-half',
            'half',
            'dotted-quarter',
            'quarter',
            'eighth',
            'quarter-rest',
            'half-rest',
            ...(config.difficulty >= 3 ? (['eighth-rest'] as RhythmSymbolKind[]) : []),
            ...(config.constraints.allowSixteenths || config.difficulty >= 6
              ? (['sixteenth', 'dotted-eighth', 'sixteenth-rest'] as RhythmSymbolKind[])
              : []),
          ])
        );
        const distractors = rng
          .shuffle(candidatePool.filter((sym) => sym !== targetSymbol))
          .slice(0, targetChoiceCount - 1);
        const optionSymbols = rng.shuffle([targetSymbol, ...distractors]);

        choices = optionSymbols.map((sym, idx) => {
          const meta = RHYTHM_SYMBOL_METADATA[sym];
          return {
            id: `rhy-choice-${idx}`,
            label: meta.label,
            detail: `${meta.beats} ${meta.beats === 1 ? 'beat' : 'beats'}${meta.isRest ? ' · silence' : ''}`,
            symbol: sym,
          };
        });
        expectedChoiceId = choices.find((c) => c.symbol === targetSymbol)?.id;

        title = `${meter} Rhythm Symbol Recognition`;
        instructions = `Examine the highlighted symbol in Measure ${targetEvent.measureIndex + 1} and select its rhythmic name.`;
        hintText = config.constraints.hintAvailable
          ? 'Check whether the notehead is hollow or filled, look for stems, flags/beams, augmentation dots, or rest shapes.'
          : undefined;
      } else if (identifyVariant === 'count-beats') {
        const askTotalBars = bars >= 2 && rng.chance(0.5);
        const targetBeats = askTotalBars ? totalBeats : beatsPerMeasure;
        const step = meter === '3/8' || meter === '6/8' ? 0.5 : 1;
        const distractorBeats = new Set<number>([targetBeats]);
        const offsets = [-2 * step, -step, step, 2 * step, 3 * step, 4 * step];
        for (const offset of rng.shuffle(offsets)) {
          if (distractorBeats.size >= targetChoiceCount) break;
          const candidate = Math.round((targetBeats + offset) * 100) / 100;
          if (candidate > 0 && Math.abs(candidate - targetBeats) > 0.01) {
            distractorBeats.add(candidate);
          }
        }
        let extra = 1;
        while (distractorBeats.size < targetChoiceCount) {
          const candidate = Math.round((targetBeats + extra * step) * 100) / 100;
          distractorBeats.add(candidate);
          extra++;
        }

        const optionValues = rng.shuffle(Array.from(distractorBeats));
        choices = optionValues.map((val, idx) => ({
          id: `rhy-choice-${idx}`,
          label: formatBeatCountLabel(val, meter),
          detail: askTotalBars
            ? `${bars} ${bars === 1 ? 'measure' : 'measures'} total`
            : `Per measure in ${meter}`,
        }));
        const expectedLabel = formatBeatCountLabel(targetBeats, meter);
        expectedChoiceId = choices.find((c) => c.label === expectedLabel)?.id;

        title = `${meter} Beat Counting`;
        instructions = askTotalBars
          ? `Count the beat values across all ${bars} measures in ${meter} time. How many quarter-note beats are in the full rhythm?`
          : `Count the notes and rests inside Measure 1 of this ${meter} rhythm. How many quarter-note beats fill one measure?`;
        hintText = config.constraints.hintAvailable
          ? `Add every note and rest value inside each bar (${meter} = ${formatBeatCountLabel(beatsPerMeasure, meter)} per bar).`
          : undefined;
      } else if (identifyVariant === 'complete-measure') {
        const untiedIndices = events
          .map((ev, idx) => ({ ev, idx }))
          .filter(({ ev }) => !ev.tiedFromPrevious && !ev.tiedToNext)
          .map(({ idx }) => idx);
        const multiEventIndices = untiedIndices.filter((idx) => {
          const m = events[idx].measureIndex;
          return events.filter((e) => e.measureIndex === m).length >= 2;
        });
        missingEventIndex =
          multiEventIndices.length > 0
            ? rng.pick(multiEventIndices)
            : untiedIndices.length > 0
              ? rng.pick(untiedIndices)
              : 0;

        const targetEvent = events[missingEventIndex];
        const targetSymbol = targetEvent.symbol;
        const targetBeats = targetEvent.durationBeats;

        // Every distractor MUST have a strictly different duration so completing the measure has 1 unique answer
        const sameKindPool: RhythmSymbolKind[] = targetEvent.isRest
          ? ['whole-rest', 'half-rest', 'quarter-rest', 'eighth-rest', 'sixteenth-rest']
          : [
              'whole',
              'dotted-half',
              'half',
              'dotted-quarter',
              'quarter',
              'dotted-eighth',
              'eighth',
              'sixteenth',
            ];
        const fallbackNotes: RhythmSymbolKind[] = [
          'whole',
          'dotted-half',
          'half',
          'dotted-quarter',
          'quarter',
          'eighth',
          'sixteenth',
        ];
        const usedDurations = new Set<number>([targetBeats]);
        const chosenSymbols: RhythmSymbolKind[] = [targetSymbol];

        for (const sym of rng.shuffle([...sameKindPool, ...fallbackNotes])) {
          if (chosenSymbols.length >= targetChoiceCount) break;
          const symMeta = RHYTHM_SYMBOL_METADATA[sym];
          if (usedDurations.has(symMeta.beats)) continue;
          if (symMeta.beats > beatsPerMeasure + 2) continue;
          usedDurations.add(symMeta.beats);
          chosenSymbols.push(sym);
        }

        // Guarantee 4 distinct durations even in tiny meters like 3/8 or 2/4
        for (const sym of ['whole', 'dotted-half', 'half', 'dotted-quarter', 'quarter', 'eighth', 'sixteenth'] as RhythmSymbolKind[]) {
          if (chosenSymbols.length >= targetChoiceCount) break;
          const symMeta = RHYTHM_SYMBOL_METADATA[sym];
          if (usedDurations.has(symMeta.beats)) continue;
          usedDurations.add(symMeta.beats);
          chosenSymbols.push(sym);
        }

        const shuffledSymbols = rng.shuffle(chosenSymbols);
        choices = shuffledSymbols.map((sym, idx) => {
          const meta = RHYTHM_SYMBOL_METADATA[sym];
          return {
            id: `rhy-choice-${idx}`,
            label: meta.label,
            detail: `${meta.beats} ${meta.beats === 1 ? 'beat' : 'beats'}${meta.isRest ? ' · rest' : ''}`,
            symbol: sym,
          };
        });
        expectedChoiceId = choices.find((c) => c.symbol === targetSymbol)?.id;

        title = `${meter} Complete the Measure`;
        instructions = `One rhythmic value is missing in Measure ${targetEvent.measureIndex + 1} (${meter} time). Choose the note or rest that completes the bar.`;
        hintText = config.constraints.hintAvailable
          ? `Measure ${targetEvent.measureIndex + 1} needs ${beatsPerMeasure} quarter-note beats in total. Subtract the visible events from ${beatsPerMeasure}.`
          : undefined;
      } else {
        // 'match-pattern' with rendered mini SVG previews per choice
        const candidates = new Map<string, RhythmCellElement[]>();
        candidates.set(notationText, flatCells);

        let guard = 0;
        while (candidates.size < Math.min(targetChoiceCount, Math.max(2, cellPool.length)) && guard < 40) {
          guard++;
          const altCells: RhythmCellElement[] = [];
          for (let b = 0; b < bars; b++) {
            altCells.push(...rng.pick(cellPool));
          }
          const altLabel = formatPatternLabel(altCells, beatsPerMeasure);
          if (!candidates.has(altLabel)) {
            candidates.set(altLabel, altCells);
          }
        }

        const choiceList = rng.shuffle(Array.from(candidates.entries())).map(
          ([label, cells], idx) => {
            const isTarget = label === notationText;
            const parsed = isTarget
              ? { onsetBeats, durationsBeats, isRestAt }
              : cellsToOnsetsAndDurations(cells);
            const optionEvents = isTarget
              ? events
              : buildStructuredRhythmEvents({
                  timeSignature,
                  onsetBeats: parsed.onsetBeats,
                  durationsBeats: parsed.durationsBeats,
                  isRestAt: parsed.isRestAt,
                });
            return {
              id: `rhy-choice-${idx}`,
              label,
              events: optionEvents,
            };
          }
        );
        expectedChoiceId = choiceList.find((c) => c.label === notationText)?.id;
        choices = choiceList;

        title = `${meter} Rhythm Pattern Matching`;
        instructions = `Listen to the rhythm in ${meter} time and choose the notation pattern that matches what you hear.`;
      }
    }

    const countInBeats = beatsPerMeasure;
    const answerPayload: RhythmAnswerPayload = {
      kind: 'rhythm',
      mode,
      ...(identifyVariant ? { identifyVariant } : {}),
      timeSignature: [...timeSignature] as [number, number],
      beatsPerMeasure,
      totalBeats,
      countInBeats,
      tempoBpm,
      metronomeEnabled: true,
      onsetBeats,
      durationsBeats,
      isRestAt,
      tiedFromPrevious,
      symbols,
      events,
      ...(highlightedEventIndex !== undefined ? { highlightedEventIndex } : {}),
      ...(missingEventIndex !== undefined ? { missingEventIndex } : {}),
      notationText,
      expectedChoiceId,
      choices,
    };

    const piece: Piece = {
      id,
      title,
      composer: 'Clave Generator',
      category: 'etude',
      difficulty: difficultyNumberToLabel(config.difficulty),
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [...timeSignature] as [number, number],
      defaultTempo: tempoBpm,
      defaultHand: hand as PracticeHandFilter,
      totalBeats,
      notes,
      description: `Deterministic ${bars}-bar ${meter} rhythm exercise (${notationText}).`,
    };

    const practiceMode = mode === 'tap' ? 'flow' : 'wait';
    const fingerprint = computeExerciseFingerprint({
      exerciseType: config.exerciseType,
      answerPayload,
      piece,
    });

    return {
      id,
      fingerprint,
      generatorId: RHYTHM_GENERATOR_ID,
      generatorVersion: RHYTHM_GENERATOR_VERSION,
      seed: config.seed,
      exerciseType: config.exerciseType,
      targetSkillIds: [...config.targetSkillIds],
      supportingSkillIds: [...(config.supportingSkillIds ?? [])],
      difficulty: config.difficulty,
      difficultyLabel: difficultyNumberToLabel(config.difficulty),
      title: piece.title,
      instructions,
      hintText,
      piece,
      expectedNotes: notes,
      answerPayload,
      evaluationProfile: mode === 'tap' ? 'rhythm-tap-v1' : 'rhythm-identify-v1',
      practiceMode,
      constraints: { ...config.constraints },
      createdAt,
    };
  },
};
