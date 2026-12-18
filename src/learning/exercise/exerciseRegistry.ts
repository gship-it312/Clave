import { buildPracticeSteps } from '../../engine/practiceEngine';
import { Piece } from '../../types/music';
import { ExerciseType } from '../skillTypes';
import {
  ExerciseGenerationResult,
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  GeneratedExercise,
  PracticeEngineExerciseInput,
} from './exerciseTypes';
import { validateGeneratedExercise, validateGeneratorConfig } from './exerciseValidator';
import { deriveSeed, hashStringToSeed, normalizeSeed } from './seededRandom';

export const MAX_RECENT_FINGERPRINTS = 40;

export function computeExerciseId(params: {
  generatorId: string;
  generatorVersion: number;
  exerciseType: ExerciseType;
  seed: number;
}): string {
  const cleanGen = params.generatorId.replace(/[^a-zA-Z0-9_-]/g, '-');
  const hash = hashStringToSeed(
    `${cleanGen}:v${params.generatorVersion}:${params.exerciseType}:${normalizeSeed(params.seed)}`
  ).toString(36);
  return `ex-${cleanGen}-v${params.generatorVersion}-${hash}`;
}

export function computeExerciseFingerprint(exercise: {
  exerciseType: ExerciseType;
  answerPayload: GeneratedExercise['answerPayload'];
  piece?: Piece;
}): string {
  const payload = exercise.answerPayload;
  if (payload.kind === 'note-recognition') {
    const variant = payload.variant ?? 'staff-to-name';
    const acc = payload.preferFlats ? 'b' : '#';
    return `nr:${variant}:${payload.clef}:${payload.promptMidi}:${acc}:${payload.acceptAnyOctave ? 'L' : 'O'}`;
  }
  if (payload.kind === 'keyboard-finding') {
    const variant = payload.variant ?? 'find';
    const scope = payload.requireAllOccurrences ? 'all' : payload.requireExactOctave ? 'oct' : 'any';
    return `kf:${variant}:${scope}:${payload.targetNoteName}:${payload.expectedMidis.join(',')}`;
  }
  if (payload.kind === 'sequence-performance') {
    const seq = payload.expectedNotes.map((n) => `${n.midi}@${n.startBeat}:${n.hand}`).join('|');
    return `seq:${seq}`;
  }
  if (payload.kind === 'rhythm') {
    const sig = payload.timeSignature.join('/');
    const variant = payload.mode === 'identify' ? `:${payload.identifyVariant ?? 'match-pattern'}` : '';
    const slot =
      payload.highlightedEventIndex !== undefined
        ? `:h${payload.highlightedEventIndex}`
        : payload.missingEventIndex !== undefined
          ? `:m${payload.missingEventIndex}`
          : '';
    const pat = payload.durationsBeats
      .map((d, i) => {
        const prefix = payload.isRestAt[i] ? 'R' : payload.tiedFromPrevious?.[i] ? 'T' : 'N';
        return `${prefix}${d}`;
      })
      .join('-');
    return `rhy:${sig}:${payload.mode}${variant}${slot}:${pat}`;
  }
  if (payload.kind === 'scale') {
    return `scale:${payload.mode}:${payload.keyId}:${payload.scaleMode}:${payload.hand}:${payload.direction}:o${payload.octaves}:t${payload.targetNoteIndex ?? 'all'}`;
  }
  if (payload.kind === 'interval') {
    return `int:${payload.mode}:${payload.presentation}:${payload.direction}:${payload.intervalId}:${payload.anchorNote.noteName}:${payload.targetNote.noteName}`;
  }
  if (payload.kind === 'chord') {
    return `chord:${payload.mode}:${payload.clef}:${payload.chordSymbol}:inv${payload.inversion}:${payload.notes.map((n) => n.noteName).join('-')}`;
  }
  if (payload.kind === 'grand-staff') {
    const seq = payload.notes.map((n) => `${n.clef[0]}:${n.noteName}@${n.startBeat}`).join('|');
    return `gs:${payload.mode}:${payload.isPreparatorySingleStaff ? 'prep' : 'both'}:t${payload.targetNoteIndex ?? 'all'}:${seq}`;
  }
  if (payload.kind === 'sight-reading') {
    const sig = payload.timeSignature.join('/');
    const seq = payload.notes.map((n) => `${n.noteName}@${n.startBeat}:${n.durationBeats}`).join('|');
    return `sr:${payload.clef}:${payload.keyId}:${sig}:d${payload.stage}:${seq}`;
  }
  if (payload.kind === 'two-hand') {
    const sig = payload.timeSignature.join('/');
    const rhSeq = payload.rightHandNotes
      .map((n) => `${n.noteName}@${n.startBeat}:${n.durationBeats}`)
      .join('|');
    const lhSeq = payload.leftHandNotes
      .map((n) => `${n.noteName}@${n.startBeat}:${n.durationBeats}`)
      .join('|');
    return `th:${payload.pattern}:${payload.keyId}:${sig}:rh[${rhSeq}]:lh[${lhSeq}]`;
  }
  if (payload.kind === 'melody-imitation') {
    const seq = payload.notes.map((n) => `${n.noteName}:${n.durationBeats}`).join('|');
    return `mm:${payload.mode}:s${payload.stage}:${payload.keyId}:${seq}`;
  }
  if (payload.kind === 'pedaling') {
    const prog = payload.sustainWindows.map((w) => `${w.chordSymbol}@${w.attackBeat}`).join('|');
    return `ped:s${payload.stage}:${payload.tempoBpm}:${prog}`;
  }
  if (payload.kind === 'chord-progression') {
    const prog = payload.steps.map((s) => `${s.romanNumeral}:${s.chordSymbol}`).join('-');
    return `cp:${payload.mode}:${payload.keyId}:${prog}`;
  }
  if (payload.kind === 'arpeggio-pattern') {
    const seq = payload.sequenceItems.slice(0, 8).map((n) => `${n.noteName}@${n.startBeat}`).join('|');
    return `arp:${payload.patternType}:${payload.keyId}:${payload.hand}:${seq}`;
  }
  if (payload.kind === 'seventh-chord-harmony') {
    const seq = payload.chords.map((c) => `${c.chordSymbol}:inv${c.inversion}`).join('-');
    return `sev:${payload.mode}:${payload.keyId}:${seq}`;
  }
  if (payload.kind === 'blues-groove') {
    const rh = payload.rightHandNotes.map((n) => `${n.midi}@${n.startBeat}`).join('|');
    return `blu:${payload.mode}:${payload.bluesKeyId}:${rh}`;
  }
  if (payload.kind === 'polyphonic-counterpoint') {
    const u = payload.voices[0].notes.map((n) => `${n.midi}@${n.startBeat}`).join('|');
    const l = payload.voices[1].notes.map((n) => `${n.midi}@${n.startBeat}`).join('|');
    return `ctr:${payload.motionType}:${payload.keyId}:u[${u}]:l[${l}]`;
  }
  if (payload.kind === 'creative-task') {
    const form = payload.requiredForm ?? 'free';
    const prog = payload.harmonicContext.map((b) => b.chordSymbol).join('-');
    return `cre:${payload.creativeStage}:${payload.tonalContext.keyId}:${form}:${prog}`;
  }
  const fallback = exercise.piece?.notes.map((n) => `${n.midi}@${n.startBeat}`).join('|') ?? '';
  return `${exercise.exerciseType}:${fallback}`;
}

export function recordRecentFingerprint(
  recent: readonly string[],
  fingerprint: string,
  limit = MAX_RECENT_FINGERPRINTS
): string[] {
  const filtered = recent.filter((f) => f !== fingerprint);
  filtered.push(fingerprint);
  if (filtered.length > limit) {
    return filtered.slice(filtered.length - limit);
  }
  return filtered;
}

export function exerciseToPracticeInput(
  exercise: GeneratedExercise
): PracticeEngineExerciseInput | null {
  if (!exercise.piece) return null;
  const handFilter = exercise.constraints.hand;
  const steps = buildPracticeSteps(exercise.piece, handFilter, null);
  return {
    piece: exercise.piece,
    practiceMode: exercise.practiceMode,
    handFilter,
    steps,
    targetSkillIds: exercise.targetSkillIds,
    supportingSkillIds: exercise.supportingSkillIds,
    exerciseId: exercise.id,
    evaluationProfile: exercise.evaluationProfile,
  };
}

export class ExerciseGeneratorRegistry {
  private byId = new Map<string, ExerciseGeneratorDefinition>();
  private byType = new Map<ExerciseType, ExerciseGeneratorDefinition[]>();

  public register(definition: ExerciseGeneratorDefinition): void {
    if (!definition.generatorId || !definition.generatorId.trim()) {
      throw new Error('Cannot register generator without a generatorId.');
    }
    this.byId.set(definition.generatorId, definition);
    for (const type of definition.supportedTypes) {
      const list = this.byType.get(type) ?? [];
      const filtered = list.filter((d) => d.generatorId !== definition.generatorId);
      filtered.push(definition);
      this.byType.set(type, filtered);
    }
  }

  public getById(generatorId: string): ExerciseGeneratorDefinition | undefined {
    return this.byId.get(generatorId);
  }

  public getForType(exerciseType: ExerciseType): ExerciseGeneratorDefinition[] {
    return [...(this.byType.get(exerciseType) ?? [])];
  }

  public listGenerators(): ExerciseGeneratorDefinition[] {
    return Array.from(this.byId.values());
  }

  public generate(
    config: ExerciseGeneratorConfig,
    createdAt = Date.now(),
    maxDuplicateRetries = 6
  ): ExerciseGenerationResult {
    const def = this.byId.get(config.generatorId);
    if (!def) {
      return { ok: false, errors: [`Generator "${config.generatorId}" is not registered.`] };
    }
    if (!def.supportedTypes.includes(config.exerciseType)) {
      return {
        ok: false,
        errors: [
          `Generator "${config.generatorId}" does not support exerciseType "${config.exerciseType}".`,
        ],
      };
    }

    const baseValidation = validateGeneratorConfig(config);
    if (!baseValidation.valid) {
      return { ok: false, errors: baseValidation.errors };
    }

    const customValidation = def.validateConfig(config);
    if (!customValidation.valid) {
      return { ok: false, errors: customValidation.errors };
    }

    const recentSet = new Set(config.constraints.recentFingerprints ?? []);
    let candidate: GeneratedExercise | null = null;
    let lastValidationErrors: string[] = [];

    for (let attempt = 0; attempt <= maxDuplicateRetries; attempt++) {
      const attemptSeed =
        attempt === 0
          ? normalizeSeed(config.seed)
          : deriveSeed(config.seed, `retry-${attempt}`);

      const generated = def.generate({ ...config, seed: attemptSeed }, createdAt);
      const normalized: GeneratedExercise = {
        ...generated,
        id: computeExerciseId({
          generatorId: def.generatorId,
          generatorVersion: def.generatorVersion,
          exerciseType: config.exerciseType,
          seed: attemptSeed,
        }),
        generatorVersion: def.generatorVersion,
        seed: attemptSeed,
        fingerprint:
          generated.fingerprint ||
          computeExerciseFingerprint({
            exerciseType: generated.exerciseType,
            answerPayload: generated.answerPayload,
            piece: generated.piece,
          }),
      };

      const resultValidation = validateGeneratedExercise(normalized);
      if (!resultValidation.valid) {
        lastValidationErrors = resultValidation.errors;
        continue;
      }

      candidate = normalized;
      if (!recentSet.has(normalized.fingerprint)) {
        return { ok: true, exercise: normalized };
      }
    }

    if (candidate) {
      // If all deterministic retries landed on recent fingerprints, return the validated fallback
      return { ok: true, exercise: candidate };
    }

    return {
      ok: false,
      errors:
        lastValidationErrors.length > 0
          ? lastValidationErrors
          : ['Generator failed to produce a valid exercise.'],
    };
  }
}

export const defaultExerciseRegistry = new ExerciseGeneratorRegistry();
