import { isRecord } from '../storage/storageKeys';
import { normalizePieceRecord } from '../storage/normalizers/sessionAndPieceNormalizers';
import { pieceToMusicDocument } from './adapters';
import { pitchSpellingToMidi } from './pitchSpelling';
import {
  MUSIC_DOCUMENT_SCHEMA_VERSION,
  type DiatonicStep,
  type PitchSpelling,
  type UniversalMusicDocument,
} from './types';

export interface MusicDocumentValidationIssue {
  path: string;
  severity: 'error' | 'warning';
  message: string;
}

export interface MusicDocumentValidationResult {
  valid: boolean;
  issues: MusicDocumentValidationIssue[];
}

export interface MusicDocumentMigrationResult {
  ok: boolean;
  document?: UniversalMusicDocument;
  migratedFrom?: 'piece-v0' | 'umd-v1';
  warnings: MusicDocumentValidationIssue[];
  error?: string;
  /** Original raw snapshot preserved for rollback/recovery when migration fails. */
  originalSnapshot?: unknown;
}

const VALID_STEPS: ReadonlySet<string> = new Set<DiatonicStep>(['C', 'D', 'E', 'F', 'G', 'A', 'B']);
const VALID_ALTERS: ReadonlySet<number> = new Set([-2, -1, 0, 1, 2]);
const VALID_TIME_DENOMS: ReadonlySet<number> = new Set([1, 2, 4, 8, 16, 32]);

function isValidSpelling(value: unknown): value is PitchSpelling {
  if (!isRecord(value)) return false;
  return (
    typeof value.step === 'string' &&
    VALID_STEPS.has(value.step) &&
    typeof value.alter === 'number' &&
    VALID_ALTERS.has(value.alter) &&
    typeof value.octave === 'number' &&
    Number.isInteger(value.octave) &&
    value.octave >= -1 &&
    value.octave <= 9
  );
}

/**
 * Validates structural and semantic integrity of a candidate `UniversalMusicDocument` (v1).
 */
export function validateMusicDocument(raw: unknown): MusicDocumentValidationResult {
  const issues: MusicDocumentValidationIssue[] = [];

  if (!isRecord(raw)) {
    return {
      valid: false,
      issues: [{ path: '', severity: 'error', message: 'Document must be a JSON object.' }],
    };
  }

  if (raw.schemaVersion !== MUSIC_DOCUMENT_SCHEMA_VERSION) {
    issues.push({
      path: 'schemaVersion',
      severity: 'error',
      message: `Unsupported schemaVersion "${String(raw.schemaVersion)}"; expected ${MUSIC_DOCUMENT_SCHEMA_VERSION}.`,
    });
  }

  if (typeof raw.id !== 'string' || !raw.id.trim()) {
    issues.push({ path: 'id', severity: 'error', message: 'Document id must be a non-empty string.' });
  }

  if (!isRecord(raw.metadata) || typeof raw.metadata.title !== 'string' || !raw.metadata.title.trim()) {
    issues.push({ path: 'metadata.title', severity: 'error', message: 'metadata.title must be a non-empty string.' });
  }

  if (!isRecord(raw.provenance) || typeof raw.provenance.origin !== 'string') {
    issues.push({ path: 'provenance.origin', severity: 'error', message: 'provenance.origin is required.' });
  }

  if (!Array.isArray(raw.movements) || raw.movements.length === 0) {
    issues.push({ path: 'movements', severity: 'error', message: 'Document must contain at least one movement.' });
    return { valid: false, issues };
  }

  const seenMovementIds = new Set<string>();
  raw.movements.forEach((mov, mIdx) => {
    const mPath = `movements[${mIdx}]`;
    if (!isRecord(mov)) {
      issues.push({ path: mPath, severity: 'error', message: 'Movement must be an object.' });
      return;
    }
    if (typeof mov.id !== 'string' || !mov.id.trim()) {
      issues.push({ path: `${mPath}.id`, severity: 'error', message: 'Movement id must be a non-empty string.' });
    } else if (seenMovementIds.has(mov.id)) {
      issues.push({ path: `${mPath}.id`, severity: 'error', message: `Duplicate movement id "${mov.id}".` });
    } else {
      seenMovementIds.add(mov.id);
    }

    if (!isRecord(mov.timeline)) {
      issues.push({ path: `${mPath}.timeline`, severity: 'error', message: 'Movement timeline is required.' });
    } else {
      if (typeof mov.timeline.totalBeats !== 'number' || !Number.isFinite(mov.timeline.totalBeats) || mov.timeline.totalBeats < 0) {
        issues.push({ path: `${mPath}.timeline.totalBeats`, severity: 'error', message: 'totalBeats must be a non-negative finite number.' });
      }
      if (Array.isArray(mov.timeline.tempoEvents)) {
        mov.timeline.tempoEvents.forEach((te, tIdx) => {
          if (!isRecord(te) || typeof te.bpm !== 'number' || !Number.isFinite(te.bpm) || te.bpm <= 0) {
            issues.push({ path: `${mPath}.timeline.tempoEvents[${tIdx}].bpm`, severity: 'error', message: 'Tempo BPM must be a positive finite number.' });
          }
          if (!isRecord(te) || typeof te.atBeat !== 'number' || !Number.isFinite(te.atBeat) || te.atBeat < 0) {
            issues.push({ path: `${mPath}.timeline.tempoEvents[${tIdx}].atBeat`, severity: 'error', message: 'Tempo atBeat must be a non-negative finite number.' });
          }
        });
      }
      if (Array.isArray(mov.timeline.timeSignatureEvents)) {
        mov.timeline.timeSignatureEvents.forEach((ts, sIdx) => {
          if (
            !isRecord(ts) ||
            typeof ts.numerator !== 'number' ||
            !Number.isInteger(ts.numerator) ||
            ts.numerator < 1 ||
            typeof ts.denominator !== 'number' ||
            !VALID_TIME_DENOMS.has(ts.denominator)
          ) {
            issues.push({
              path: `${mPath}.timeline.timeSignatureEvents[${sIdx}]`,
              severity: 'error',
              message: 'Time signature must have integer numerator >= 1 and power-of-two denominator (1..32).',
            });
          }
        });
      }
    }

    const partIds = new Set<string>();
    const voiceIds = new Set<string>();
    const transpositionByPart = new Map<string, number>();

    if (!Array.isArray(mov.parts) || mov.parts.length === 0) {
      issues.push({ path: `${mPath}.parts`, severity: 'error', message: 'Movement must contain at least one part.' });
    } else {
      mov.parts.forEach((part, pIdx) => {
        const pPath = `${mPath}.parts[${pIdx}]`;
        if (!isRecord(part) || typeof part.id !== 'string' || !part.id.trim()) {
          issues.push({ path: `${pPath}.id`, severity: 'error', message: 'Part id must be a non-empty string.' });
          return;
        }
        if (partIds.has(part.id)) {
          issues.push({ path: `${pPath}.id`, severity: 'error', message: `Duplicate part id "${part.id}".` });
        }
        partIds.add(part.id);

        if (isRecord(part.instrument) && typeof part.instrument.transpositionSemitones === 'number') {
          transpositionByPart.set(part.id, part.instrument.transpositionSemitones);
        }

        if (Array.isArray(part.voices)) {
          part.voices.forEach((voice, vIdx) => {
            if (!isRecord(voice) || typeof voice.id !== 'string' || !voice.id.trim()) {
              issues.push({ path: `${pPath}.voices[${vIdx}].id`, severity: 'error', message: 'Voice id must be a non-empty string.' });
              return;
            }
            if (voiceIds.has(voice.id)) {
              issues.push({ path: `${pPath}.voices[${vIdx}].id`, severity: 'error', message: `Duplicate voice id "${voice.id}".` });
            }
            voiceIds.add(voice.id);
          });
        }
      });
    }

    const seenEventIds = new Set<string>();
    if (!Array.isArray(mov.events)) {
      issues.push({ path: `${mPath}.events`, severity: 'error', message: 'Movement events must be an array.' });
    } else {
      mov.events.forEach((ev, eIdx) => {
        const ePath = `${mPath}.events[${eIdx}]`;
        if (!isRecord(ev) || typeof ev.id !== 'string' || !ev.id.trim()) {
          issues.push({ path: `${ePath}.id`, severity: 'error', message: 'Event id must be a non-empty string.' });
          return;
        }
        if (seenEventIds.has(ev.id)) {
          issues.push({ path: `${ePath}.id`, severity: 'error', message: `Duplicate event id "${ev.id}".` });
        }
        seenEventIds.add(ev.id);

        if (typeof ev.partId !== 'string' || !partIds.has(ev.partId)) {
          issues.push({ path: `${ePath}.partId`, severity: 'error', message: `Unknown partId "${String(ev.partId)}".` });
        }
        if (typeof ev.voiceId !== 'string' || !voiceIds.has(ev.voiceId)) {
          issues.push({ path: `${ePath}.voiceId`, severity: 'error', message: `Unknown voiceId "${String(ev.voiceId)}".` });
        }
        if (typeof ev.onsetBeat !== 'number' || !Number.isFinite(ev.onsetBeat) || ev.onsetBeat < 0) {
          issues.push({ path: `${ePath}.onsetBeat`, severity: 'error', message: 'onsetBeat must be a non-negative finite number.' });
        }
        if (typeof ev.durationBeats !== 'number' || !Number.isFinite(ev.durationBeats) || ev.durationBeats <= 0) {
          issues.push({ path: `${ePath}.durationBeats`, severity: 'error', message: 'durationBeats must be a positive finite number.' });
        }

        if (ev.kind === 'note') {
          if (typeof ev.soundingMidi !== 'number' || !Number.isFinite(ev.soundingMidi) || ev.soundingMidi < 0 || ev.soundingMidi > 127) {
            issues.push({ path: `${ePath}.soundingMidi`, severity: 'error', message: 'soundingMidi must be within 0..127.' });
          }
          if (!isValidSpelling(ev.spelling)) {
            issues.push({ path: `${ePath}.spelling`, severity: 'error', message: 'Note spelling is invalid.' });
          } else if (typeof ev.soundingMidi === 'number' && Number.isFinite(ev.soundingMidi)) {
            const transposition =
              typeof ev.partId === 'string' ? (transpositionByPart.get(ev.partId) ?? 0) : 0;
            const derivedConcert = pitchSpellingToMidi(ev.spelling, 0);
            const derivedWritten = pitchSpellingToMidi(ev.spelling, transposition);
            if (
              Math.round(ev.soundingMidi) !== derivedConcert &&
              Math.round(ev.soundingMidi) !== derivedWritten
            ) {
              issues.push({
                path: `${ePath}.spelling`,
                severity: 'warning',
                message: `Spelling (${ev.spelling.step}${ev.spelling.alter}${ev.spelling.octave}) does not match soundingMidi ${ev.soundingMidi}.`,
              });
            }
          }
        } else if (ev.kind !== 'rest') {
          issues.push({ path: `${ePath}.kind`, severity: 'error', message: `Unsupported event kind "${String(ev.kind)}".` });
        }
      });
    }
  });

  return {
    valid: !issues.some((issue) => issue.severity === 'error'),
    issues,
  };
}

/**
 * Safely opens either a v1 `UniversalMusicDocument` or a legacy `Piece` payload.
 * Never mutates the input and preserves `originalSnapshot` for rollback if validation
 * or migration fails.
 */
export function migrateMusicDocument(raw: unknown): MusicDocumentMigrationResult {
  if (!isRecord(raw)) {
    return {
      ok: false,
      warnings: [],
      error: 'Input is not a valid music document object.',
      originalSnapshot: raw,
    };
  }

  if ('schemaVersion' in raw && raw.schemaVersion !== undefined) {
    if (raw.schemaVersion !== MUSIC_DOCUMENT_SCHEMA_VERSION) {
      return {
        ok: false,
        warnings: [],
        error: `Unsupported music document schemaVersion "${String(raw.schemaVersion)}".`,
        originalSnapshot: raw,
      };
    }

    const validation = validateMusicDocument(raw);
    if (!validation.valid) {
      const firstError = validation.issues.find((i) => i.severity === 'error');
      return {
        ok: false,
        warnings: validation.issues.filter((i) => i.severity === 'warning'),
        error: firstError ? `${firstError.path || 'document'}: ${firstError.message}` : 'Invalid UniversalMusicDocument.',
        originalSnapshot: raw,
      };
    }

    return {
      ok: true,
      document: raw as unknown as UniversalMusicDocument,
      migratedFrom: 'umd-v1',
      warnings: validation.issues.filter((i) => i.severity === 'warning'),
    };
  }

  // Fallback: attempt legacy Piece normalization and lossless upgrade
  const normalizedPiece = normalizePieceRecord(raw);
  if (!normalizedPiece) {
    return {
      ok: false,
      warnings: [],
      error: 'Input is neither a valid UniversalMusicDocument v1 nor a valid legacy Piece.',
      originalSnapshot: raw,
    };
  }

  const upgraded = pieceToMusicDocument(normalizedPiece, {
    origin: 'legacy',
    sourceFormat: 'piece-v0',
  });
  const validation = validateMusicDocument(upgraded);
  if (!validation.valid) {
    return {
      ok: false,
      warnings: validation.issues.filter((i) => i.severity === 'warning'),
      error: 'Migrated document failed structural validation.',
      originalSnapshot: raw,
    };
  }

  return {
    ok: true,
    document: upgraded,
    migratedFrom: 'piece-v0',
    warnings: validation.issues.filter((i) => i.severity === 'warning'),
  };
}
