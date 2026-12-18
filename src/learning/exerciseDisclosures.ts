import type { DimensionAvailability } from './skillTypes';
import { GeneratedExercise } from './exercise/exerciseTypes';
import { getSkillDefinition } from './skillCatalog';

export type ProvenanceDisplayLabel =
  | 'Lesson Exercise'
  | 'Synthetic Pattern'
  | 'Curated Repertoire'
  | 'User Import';

export function resolveProvenanceLabel(exercise: GeneratedExercise): ProvenanceDisplayLabel {
  const payload = exercise.answerPayload;
  if (
    payload.kind === 'sight-reading' &&
    payload.repertoireSourceMeta?.rightsStatus === 'user-supplied'
  ) {
    return 'User Import';
  }
  if (
    exercise.stimulusSourceCategory === 'unfamiliar-repertoire' ||
    exercise.stimulusSourceCategory === 'practiced-repertoire' ||
    exercise.stimulusSource === 'repertoire'
  ) {
    return 'Curated Repertoire';
  }
  if (
    exercise.stimulusSourceCategory === 'unfamiliar-generated' ||
    (payload.kind === 'sight-reading' && payload.unfamiliarityStatus === 'synthetic-fallback')
  ) {
    return 'Synthetic Pattern';
  }
  return 'Lesson Exercise';
}

const DIMENSION_TEXT_MAP: Readonly<Record<string, string>> = {
  pitch: 'Pitch accuracy',
  'pitch-accuracy': 'Pitch accuracy',
  rhythm: 'Rhythm timing',
  'rhythm-accuracy': 'Rhythm timing',
  'rhythmic-accuracy': 'Rhythm timing',
  continuity: 'Pulse continuity',
  'slip-recovery': 'Error recovery',
  recovery: 'Error recovery',
  coordination: 'Two-hand coordination',
  'bimanual-coordination': 'Two-hand coordination',
  'tempo-stability': 'Tempo stability',
  dynamics: 'Dynamics (when velocity measurable)',
  pedal: 'Damper pedal (CC64)',
  'pedal-behavior': 'Damper pedal (CC64)',
  'repertoire-transfer': 'Unfamiliar repertoire transfer',
  'chord-quality': 'Chord quality',
  'bass-motion': 'Bass-line motion',
  'interval-discrimination': 'Interval hearing',
  'melodic-recall': 'Melodic recall',
};

export function resolveMeasuredTargetsSummary(exercise: GeneratedExercise): string[] {
  const targets = new Set<string>();
  const payload = exercise.answerPayload;

  if (payload.kind === 'creative-task') {
    targets.add('Creative constraints');
    targets.add('Tonal / pitch collection');
    if (payload.constraints.minRhythmicContrastRatio) targets.add('Rhythmic variety');
    if (payload.constraints.requiredFormSections?.length) targets.add('Form structure (A–B–A)');
    return Array.from(targets);
  }

  if (payload.kind === 'pedaling') {
    targets.add('Damper pedal (CC64)');
    targets.add('Barline timing');
    return Array.from(targets);
  }

  if (exercise.assessedDimensions && exercise.assessedDimensions.length > 0) {
    for (const d of exercise.assessedDimensions) {
      targets.add(DIMENSION_TEXT_MAP[d] ?? d.replace(/-/g, ' '));
    }
  }

  if (targets.size === 0) {
    switch (payload.kind) {
      case 'note-recognition':
      case 'keyboard-finding':
      case 'interval':
      case 'chord':
        targets.add('Pitch identification');
        break;
      case 'rhythm':
        targets.add(payload.mode === 'tap' ? 'Rhythm onset timing' : 'Rhythm pattern reading');
        break;
      case 'scale':
      case 'sequence-performance':
        targets.add('Pitch accuracy');
        targets.add(exercise.practiceMode === 'flow' ? 'Rhythm timing' : 'Note continuity');
        break;
      case 'sight-reading':
        targets.add('Pitch accuracy');
        targets.add(exercise.practiceMode === 'flow' ? 'Rhythm timing' : 'Pulse continuity');
        if (payload.hand === 'both') targets.add('Two-hand coordination');
        break;
      case 'two-hand':
      case 'arpeggio-pattern':
      case 'blues-groove':
      case 'polyphonic-counterpoint':
      case 'grand-staff':
        targets.add('Pitch accuracy');
        targets.add('Two-hand coordination');
        if (exercise.practiceMode === 'flow') targets.add('Rhythm timing');
        break;
      case 'chord-progression':
      case 'seventh-chord-harmony':
        targets.add(payload.mode.startsWith('perform') ? 'Harmonic performance' : 'Harmonic recognition');
        break;
      case 'melody-imitation':
        targets.add('Aural pitch accuracy');
        if (payload.taskMode === 'melodic-dictation' || payload.taskMode === 'harmonic-dictation') {
          targets.add('Rhythm / harmonic transcription');
        }
        break;
    }
  }

  return Array.from(targets);
}

export function resolveEquivalentInputGuide(exercise: GeneratedExercise): string {
  const p = exercise.answerPayload;
  if (p.kind === 'pedaling') {
    return 'MIDI sustain pedal (CC64) · Spacebar · On-screen Sustain control';
  }
  if (p.kind === 'rhythm' && p.mode === 'tap') {
    return 'Spacebar · Tap button · MIDI controller note';
  }
  if (
    (p.kind === 'note-recognition' && (p.variant === 'staff-to-name' || p.variant === 'key-to-name')) ||
    (p.kind === 'rhythm' && p.mode === 'identify') ||
    (p.kind === 'interval' && p.mode !== 'build-on-keyboard') ||
    (p.kind === 'chord' && p.mode !== 'build-triad') ||
    (p.kind === 'scale' && (p.mode === 'select-fingering' || p.mode === 'identify-crossing')) ||
    (p.kind === 'chord-progression' && p.mode === 'identify-progression') ||
    (p.kind === 'seventh-chord-harmony' && p.mode === 'identify-seventh') ||
    (p.kind === 'melody-imitation' && p.mode === 'identify-notation') ||
    (p.kind === 'grand-staff' &&
      p.mode !== 'cross-staff-sequence' &&
      p.mode !== 'two-hand-reading')
  ) {
    return 'Click / touch option buttons · Keyboard Tab & Enter';
  }
  return 'MIDI keyboard · Computer QWERTY keys · On-screen piano (click / touch)';
}

export function formatAvailabilityLabel(availability?: DimensionAvailability): string {
  if (availability === 'directly-measurable') return 'Measured';
  if (availability === 'estimated') return 'Estimated';
  if (availability === 'unavailable') return 'Unavailable';
  return 'Measured';
}

export function resolveTargetSkillTitle(
  exercise: GeneratedExercise,
  explicitSkillTitle?: string
): string | undefined {
  if (explicitSkillTitle && explicitSkillTitle.trim()) return explicitSkillTitle.trim();
  const primaryId = exercise.targetSkillIds[0];
  if (!primaryId) return undefined;
  return getSkillDefinition(primaryId)?.title ?? primaryId;
}
