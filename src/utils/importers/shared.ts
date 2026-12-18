import { NoteEvent, Piece } from '../../types/music';
import { getBeatsPerMeasure, noteNameToMidi } from '../musicTheory';

export type ImportFormat = 'auto' | 'csv' | 'abc' | 'musicxml' | 'midi' | 'json' | 'sequence';

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024; // 5 MB safety limit
export const MAX_IMPORT_TEXT_LENGTH = 2_000_000; // 2M chars safety limit
export const MAX_IMPORT_NOTES = 20_000;

export const FIFTHS_TO_MAJOR: Record<number, string> = {
  [-7]: 'Cb Major',
  [-6]: 'Gb Major',
  [-5]: 'Db Major',
  [-4]: 'Ab Major',
  [-3]: 'Eb Major',
  [-2]: 'Bb Major',
  [-1]: 'F Major',
  0: 'C Major',
  1: 'G Major',
  2: 'D Major',
  3: 'A Major',
  4: 'E Major',
  5: 'B Major',
  6: 'F# Major',
  7: 'C# Major',
};

export const FIFTHS_TO_MINOR: Record<number, string> = {
  [-7]: 'Ab Minor',
  [-6]: 'Eb Minor',
  [-5]: 'Bb Minor',
  [-4]: 'F Minor',
  [-3]: 'C Minor',
  [-2]: 'G Minor',
  [-1]: 'D Minor',
  0: 'A Minor',
  1: 'E Minor',
  2: 'B Minor',
  3: 'F# Minor',
  4: 'C# Minor',
  5: 'G# Minor',
  6: 'D# Minor',
  7: 'A# Minor',
};

const KEY_NAME_TO_FIFTHS: Record<string, number> = {
  C: 0, AM: 0, AMIN: 0, CMAJ: 0,
  G: 1, EM: 1, EMIN: 1, GMAJ: 1,
  D: 2, BM: 2, BMIN: 2, DMAJ: 2,
  A: 3, 'F#M': 3, 'F#MIN': 3, AMAJ: 3,
  E: 4, 'C#M': 4, 'C#MIN': 4, EMAJ: 4,
  B: 5, 'G#M': 5, 'G#MIN': 5, BMAJ: 5,
  'F#': 6, 'D#M': 6, 'D#MIN': 6, 'F#MAJ': 6,
  'C#': 7, 'A#M': 7, 'A#MIN': 7, 'C#MAJ': 7,
  F: -1, DM: -1, DMIN: -1, FMAJ: -1,
  BB: -2, GM: -2, GMIN: -2, BBMAJ: -2,
  EB: -3, CM: -3, CMIN: -3, EBMAJ: -3,
  AB: -4, FM: -4, FMIN: -4, ABMAJ: -4,
  DB: -5, BBM: -5, BBMIN: -5, DBMAJ: -5,
  GB: -6, EBM: -6, EBMIN: -6, GBMAJ: -6,
  CB: -7, ABM: -7, ABMIN: -7, CBMAJ: -7,
};

export const STEP_TO_SEMITONE: Record<string, number> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

export function roundBeat(value: number): number {
  return Math.round(value * 1000) / 1000;
}

export function clampTempo(bpm: number): number {
  if (!Number.isFinite(bpm) || bpm <= 0) return 84;
  return Math.max(36, Math.min(220, Math.round(bpm)));
}

export function normalizeTimeSignature(num: number, den: number): [number, number] {
  const safeNum = Number.isFinite(num) ? Math.max(1, Math.min(16, Math.round(num))) : 4;
  const validDens = [1, 2, 4, 8, 16, 32];
  const safeDen = validDens.includes(den) ? den : 4;
  return [safeNum, safeDen];
}

export function validateTextSize(text: string): void {
  if (typeof text !== 'string' || text.trim().length === 0) {
    throw new Error('Input score text is empty.');
  }
  if (text.length > MAX_IMPORT_TEXT_LENGTH) {
    throw new Error(`Score text exceeds the ${Math.round(MAX_IMPORT_TEXT_LENGTH / 1000)}k character limit.`);
  }
}

function inferDifficulty(notes: NoteEvent[], tempo: number): Piece['difficulty'] {
  if (notes.length === 0) return 'Foundational';
  const hands = new Set(notes.map((n) => n.hand));
  const chords = new Map<number, number>();
  for (const n of notes) {
    const key = Math.round(n.startBeat * 100);
    chords.set(key, (chords.get(key) ?? 0) + 1);
  }
  const maxPoly = Math.max(...chords.values(), 1);
  const minDur = Math.min(...notes.map((n) => n.durationBeats));
  if (hands.size > 1 && (maxPoly >= 3 || minDur <= 0.25 || tempo >= 112)) {
    return 'Advanced';
  }
  if (hands.size > 1 || maxPoly >= 2 || notes.length > 48) {
    return 'Intermediate';
  }
  return 'Foundational';
}

export function finalizePiece(params: {
  idPrefix: string;
  title: string;
  composer: string;
  keySignature: string;
  sharpsOrFlats: number;
  timeSignature: [number, number];
  defaultTempo: number;
  tempoSource?: 'event' | 'default';
  notes: NoteEvent[];
  description: string;
}): Piece {
  const sanitized = params.notes
    .filter(
      (n) =>
        Number.isFinite(n.midi) &&
        n.midi >= 21 &&
        n.midi <= 108 &&
        Number.isFinite(n.startBeat) &&
        Number.isFinite(n.durationBeats) &&
        n.durationBeats > 0
    )
    .map((n) => ({
      ...n,
      midi: Math.round(n.midi),
      startBeat: roundBeat(n.startBeat),
      durationBeats: Math.max(0.0625, roundBeat(n.durationBeats)),
    }))
    .sort(
      (a, b) =>
        a.startBeat - b.startBeat ||
        a.midi - b.midi ||
        (a.hand === b.hand ? 0 : a.hand === 'right' ? -1 : 1)
    );

  if (sanitized.length === 0) {
    throw new Error('No playable piano notes (A0–C8) were found in this file.');
  }

  if (sanitized.length > MAX_IMPORT_NOTES) {
    throw new Error(
      `Score contains ${sanitized.length.toLocaleString()} notes, exceeding the ${MAX_IMPORT_NOTES.toLocaleString()}-note limit.`
    );
  }

  const minStart = sanitized[0].startBeat;
  if (minStart < 0) {
    for (const n of sanitized) {
      n.startBeat = roundBeat(n.startBeat - minStart);
    }
  }

  const timeSignature = normalizeTimeSignature(params.timeSignature[0], params.timeSignature[1]);
  const beatsPerMeasure = getBeatsPerMeasure(timeSignature);
  const maxEndBeat = Math.max(
    ...sanitized.map((n) => n.startBeat + Math.max(0.125, n.durationBeats))
  );
  const totalMeasures = Math.max(1, Math.ceil(maxEndBeat / beatsPerMeasure));
  const totalBeats = roundBeat(totalMeasures * beatsPerMeasure);
  const tempo = clampTempo(params.defaultTempo);

  return {
    id: `${params.idPrefix}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    title: params.title.trim() || 'Community Sheet',
    composer: params.composer.trim() || 'Community Contribution',
    category: 'custom',
    difficulty: inferDifficulty(sanitized, tempo),
    keySignature: params.keySignature || 'C Major',
    sharpsOrFlats: Math.max(-7, Math.min(7, Math.round(params.sharpsOrFlats || 0))),
    timeSignature,
    defaultTempo: tempo,
    ...(params.tempoSource ? { tempoSource: params.tempoSource } : {}),
    totalBeats,
    notes: sanitized,
    description: params.description,
  };
}

export function parseTimeSignatureString(raw: string): [number, number] {
  const trimmed = raw.trim().toUpperCase();
  if (trimmed === 'C') return [4, 4];
  if (trimmed === 'C|') return [2, 2];
  const match = /^(\d+)\s*\/\s*(\d+)$/.exec(trimmed);
  if (!match) return [4, 4];
  return normalizeTimeSignature(parseInt(match[1], 10), parseInt(match[2], 10));
}

export function parseKeySignatureLabel(raw: string): { keySignature: string; sharpsOrFlats: number } {
  const cleaned = raw.trim();
  if (!cleaned) return { keySignature: 'C Major', sharpsOrFlats: 0 };
  const norm = cleaned
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace('MAJOR', 'MAJ')
    .replace('MINOR', 'MIN');
  const fifths = KEY_NAME_TO_FIFTHS[norm];
  if (fifths !== undefined) {
    const isMinor = norm.endsWith('MIN') || (norm.endsWith('M') && !norm.endsWith('MAJ'));
    return {
      keySignature: isMinor ? FIFTHS_TO_MINOR[fifths] : FIFTHS_TO_MAJOR[fifths],
      sharpsOrFlats: fifths,
    };
  }
  return { keySignature: cleaned, sharpsOrFlats: 0 };
}

export function parseNoteTokenToMidi(token: string): number | null {
  const trimmed = token.trim();
  if (!trimmed) return null;
  if (/^\d{2,3}$/.test(trimmed)) {
    const num = parseInt(trimmed, 10);
    return num >= 21 && num <= 108 ? num : null;
  }
  const normalized = trimmed.replace(/♯/g, '#').replace(/♭/g, 'b');
  return noteNameToMidi(normalized);
}
