import type { Piece } from '../../types/music';
import type { ExerciseType } from '../skillTypes';
import type { GeneratedExercise } from './exerciseTypes';
import { hashStringToSeed, normalizeSeed } from './seededRandom';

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
