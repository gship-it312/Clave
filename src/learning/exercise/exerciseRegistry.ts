import { buildPracticeSteps } from '../../engine/practiceEngine';
import { ExerciseType } from '../skillTypes';
import {
  computeExerciseFingerprint,
  computeExerciseId,
} from './exerciseIdentity';
import {
  ExerciseGenerationResult,
  ExerciseGeneratorConfig,
  ExerciseGeneratorDefinition,
  GeneratedExercise,
  PracticeEngineExerciseInput,
} from './exerciseTypes';
import { validateGeneratedExercise, validateGeneratorConfig } from './exerciseValidator';
import { deriveSeed, normalizeSeed } from './seededRandom';

export { computeExerciseFingerprint, computeExerciseId };

export const MAX_RECENT_FINGERPRINTS = 40;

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
