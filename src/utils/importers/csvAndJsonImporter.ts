import {
  HandAssignmentConfidence,
  HandAssignmentSource,
  HandPart,
  NoteEvent,
  Piece,
} from '../../types/music';
import { migrateMusicDocument, musicDocumentToPiece } from '../../musicModel';
import { getBeatsPerMeasure, midiToNoteName } from '../musicTheory';
import {
  clampTempo,
  finalizePiece,
  normalizeTimeSignature,
  parseKeySignatureLabel,
  parseNoteTokenToMidi,
  parseTimeSignatureString,
  roundBeat,
  validateTextSize,
} from './shared';

function parseCsvRows(text: string, delimiter: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === delimiter) {
      row.push(field.trim());
      field = '';
    } else if (ch === '\r') {
      continue;
    } else if (ch === '\n') {
      row.push(field.trim());
      if (row.some((cell) => cell.length > 0)) {
        rows.push(row);
      }
      row = [];
      field = '';
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || row.length > 0) {
    row.push(field.trim());
    if (row.some((cell) => cell.length > 0)) {
      rows.push(row);
    }
  }
  return rows;
}

function parseDurationCell(raw: string | undefined): number {
  if (!raw) return 1;
  const trimmed = raw.trim().toLowerCase();
  const named: Record<string, number> = {
    whole: 4,
    dottedhalf: 3,
    'dotted-half': 3,
    half: 2,
    dottedquarter: 1.5,
    'dotted-quarter': 1.5,
    quarter: 1,
    eighth: 0.5,
    '8th': 0.5,
    sixteenth: 0.25,
    '16th': 0.25,
    thirtysecond: 0.125,
  };
  if (named[trimmed] !== undefined) return named[trimmed];
  if (trimmed.includes('/')) {
    const [a, b] = trimmed.split('/').map((s) => parseFloat(s));
    if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0) {
      return roundBeat((a / b) * 4);
    }
  }
  const num = parseFloat(trimmed);
  return Number.isFinite(num) && num > 0 ? roundBeat(num) : 1;
}

function parseHandCell(
  raw: string | undefined,
  fallbackMidi: number
): { hand: HandPart; source: HandAssignmentSource; confidence: HandAssignmentConfidence } {
  const val = (raw ?? '').trim().toLowerCase();
  if (val === 'right' || val === 'rh' || val === 'r' || val === 'treble' || val === '1') {
    return { hand: 'right', source: 'explicit', confidence: 'high' };
  }
  if (val === 'left' || val === 'lh' || val === 'l' || val === 'bass' || val === '2') {
    return { hand: 'left', source: 'explicit', confidence: 'high' };
  }
  return {
    hand: fallbackMidi >= 60 ? 'right' : 'left',
    source: 'pitch-fallback',
    confidence: 'low',
  };
}

export function parseCsvBeatSheet(
  csvText: string,
  fallbackTitle = 'Community Spreadsheet'
): Piece {
  validateTextSize(csvText);
  const lines = csvText.replace(/^\uFEFF/, '').split(/\r?\n/);
  let title = fallbackTitle;
  let composer = 'Community Sheet';
  let keySignature = 'C Major';
  let sharpsOrFlats = 0;
  let timeSignature: [number, number] = [4, 4];
  let defaultTempo = 84;

  const dataLines: string[] = [];
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    if (trimmed.startsWith('#')) {
      const metaMatch = /^#\s*([a-zA-Z_ -]+)\s*[:=]\s*(.+)$/.exec(trimmed);
      if (metaMatch) {
        const key = metaMatch[1].trim().toLowerCase();
        const val = metaMatch[2].trim();
        if (key === 'title' || key === 'name') title = val;
        else if (key === 'composer' || key === 'author' || key === 'arranger') composer = val;
        else if (key === 'key') {
          const parsedKey = parseKeySignatureLabel(val);
          keySignature = parsedKey.keySignature;
          sharpsOrFlats = parsedKey.sharpsOrFlats;
        } else if (key === 'time' || key === 'timesignature' || key === 'meter') {
          timeSignature = parseTimeSignatureString(val);
        } else if (key === 'tempo' || key === 'bpm') {
          defaultTempo = clampTempo(parseFloat(val));
        }
      }
      continue;
    }
    dataLines.push(line);
  }

  if (dataLines.length === 0) {
    throw new Error('Spreadsheet is empty. Add rows like: measure,beat,hand,note,duration,finger');
  }

  const firstLine = dataLines[0];
  const delimiter = firstLine.includes('\t') ? '\t' : ',';
  const rows = parseCsvRows(dataLines.join('\n'), delimiter);
  if (rows.length === 0) {
    throw new Error('No spreadsheet rows detected.');
  }

  const headerLower = rows[0].map((c) => c.toLowerCase().replace(/[^a-z0-9]/g, ''));
  const hasHeader = headerLower.some((h) =>
    ['measure', 'bar', 'beat', 'startbeat', 'note', 'pitch', 'hand', 'duration', 'finger'].includes(h)
  );

  let colMeasure = -1;
  let colBeat = -1;
  let colStartBeat = -1;
  let colHand = -1;
  let colNote = -1;
  let colDuration = -1;
  let colFinger = -1;
  let colVelocity = -1;

  const startRow = hasHeader ? 1 : 0;
  if (hasHeader) {
    headerLower.forEach((h, i) => {
      if (h === 'measure' || h === 'bar') colMeasure = i;
      else if (h === 'startbeat' || h === 'absbeat' || h === 'time') colStartBeat = i;
      else if (h === 'beat' || h === 'beatposition') colBeat = i;
      else if (h === 'hand' || h === 'part' || h === 'staff') colHand = i;
      else if (h === 'note' || h === 'notes' || h === 'pitch' || h === 'midi') colNote = i;
      else if (h === 'duration' || h === 'beats' || h === 'length' || h === 'dur') colDuration = i;
      else if (h === 'finger' || h === 'fingering') colFinger = i;
      else if (h === 'velocity' || h === 'vel') colVelocity = i;
    });
  } else {
    if (rows[0].length >= 5) {
      colMeasure = 0;
      colBeat = 1;
      colHand = 2;
      colNote = 3;
      colDuration = 4;
      colFinger = rows[0].length >= 6 ? 5 : -1;
    } else if (rows[0].length >= 3) {
      colStartBeat = 0;
      colNote = 1;
      colDuration = 2;
      colHand = rows[0].length >= 4 ? 3 : -1;
    }
  }

  if (colNote === -1) {
    throw new Error(
      'Could not find a "note" or "pitch" column. Expected headers: measure,beat,hand,note,duration,finger'
    );
  }

  const beatsPerMeasure = getBeatsPerMeasure(timeSignature);
  const notes: NoteEvent[] = [];

  for (let r = startRow; r < rows.length; r++) {
    const row = rows[r];
    const noteCell = row[colNote];
    if (!noteCell || noteCell.toLowerCase() === 'rest' || noteCell === '-') continue;

    let startBeat = 0;
    if (colStartBeat >= 0 && row[colStartBeat] !== undefined) {
      const parsed = parseFloat(row[colStartBeat]);
      startBeat = Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
    } else if (colMeasure >= 0) {
      const mVal = parseFloat(row[colMeasure] ?? '1');
      const bVal = colBeat >= 0 ? parseFloat(row[colBeat] ?? '1') : 1;
      const measureIdx = Number.isFinite(mVal) ? Math.max(0, mVal - 1) : 0;
      const beatInMeasure = Number.isFinite(bVal) ? Math.max(0, bVal - 1) : 0;
      startBeat = measureIdx * beatsPerMeasure + beatInMeasure;
    } else if (colBeat >= 0) {
      const bVal = parseFloat(row[colBeat] ?? '0');
      startBeat = Number.isFinite(bVal) ? Math.max(0, bVal) : 0;
    }

    const dur = colDuration >= 0 ? parseDurationCell(row[colDuration]) : 1;
    const rawFinger = colFinger >= 0 ? parseInt(row[colFinger] ?? '', 10) : NaN;
    const finger = Number.isFinite(rawFinger) && rawFinger >= 1 && rawFinger <= 5 ? rawFinger : undefined;
    const rawVel = colVelocity >= 0 ? parseInt(row[colVelocity] ?? '', 10) : NaN;
    const velocity = Number.isFinite(rawVel) && rawVel >= 1 && rawVel <= 127 ? rawVel : undefined;

    const noteTokens = noteCell.split(/[+;\s]+/).map((t) => t.trim()).filter(Boolean);
    noteTokens.forEach((tok, idx) => {
      const midi = parseNoteTokenToMidi(tok);
      if (midi === null) return;
      const resolvedHand = parseHandCell(colHand >= 0 ? row[colHand] : undefined, midi);
      notes.push({
        id: `csv-${r}-${idx}`,
        midi,
        startBeat: roundBeat(startBeat),
        durationBeats: dur,
        hand: resolvedHand.hand,
        finger,
        velocity: velocity ?? (resolvedHand.hand === 'right' ? 88 : 78),
        handAssignmentSource: resolvedHand.source,
        handAssignmentConfidence: resolvedHand.confidence,
      });
    });
  }

  return finalizePiece({
    idPrefix: 'csv',
    title,
    composer,
    keySignature,
    sharpsOrFlats,
    timeSignature,
    defaultTempo,
    notes,
    description: 'Imported from community CSV beat spreadsheet.',
  });
}

export function exportPieceAsCsv(piece: Piece): string {
  const beatsPerMeasure = getBeatsPerMeasure(piece.timeSignature);
  const preferFlats = piece.sharpsOrFlats < 0;
  const lines: string[] = [
    `# title: ${piece.title}`,
    `# composer: ${piece.composer}`,
    `# key: ${piece.keySignature}`,
    `# time: ${piece.timeSignature[0]}/${piece.timeSignature[1]}`,
    `# tempo: ${piece.defaultTempo}`,
    'measure,beat,hand,note,duration,finger',
  ];

  const sorted = [...piece.notes].sort(
    (a, b) => a.startBeat - b.startBeat || (a.hand === b.hand ? a.midi - b.midi : a.hand === 'right' ? -1 : 1)
  );

  for (const note of sorted) {
    const measure = Math.floor(note.startBeat / beatsPerMeasure) + 1;
    const beatInMeasure = roundBeat((note.startBeat % beatsPerMeasure) + 1);
    const name = midiToNoteName(note.midi, preferFlats);
    const dur = roundBeat(note.durationBeats);
    const finger = note.finger ?? '';
    lines.push(`${measure},${beatInMeasure},${note.hand},${name},${dur},${finger}`);
  }

  return lines.join('\n');
}

export function exportPieceAsJson(piece: Piece): string {
  return JSON.stringify(piece, null, 2);
}

export function parseScoreJson(jsonText: string, fallbackTitle = 'JSON Score'): Piece {
  validateTextSize(jsonText);
  let raw: unknown;
  try {
    raw = JSON.parse(jsonText);
  } catch {
    throw new Error('Invalid JSON file.');
  }

  // Seamlessly accept canonical Universal Music Document v1 JSON payloads
  if (
    raw &&
    typeof raw === 'object' &&
    !Array.isArray(raw) &&
    'schemaVersion' in raw &&
    'movements' in raw
  ) {
    const migrated = migrateMusicDocument(raw);
    if (!migrated.ok || !migrated.document) {
      throw new Error(migrated.error || 'Invalid Universal Music Document JSON.');
    }
    return musicDocumentToPiece(migrated.document);
  }

  type RawJsonNote = Partial<NoteEvent> & { note?: string };
  let candidate: Partial<Piece> | undefined;
  let rawNotes: RawJsonNote[] | undefined;

  if (Array.isArray(raw)) {
    rawNotes = raw as RawJsonNote[];
  } else if (raw && typeof raw === 'object') {
    candidate =
      'piece' in raw && (raw as { piece?: unknown }).piece && typeof (raw as { piece?: unknown }).piece === 'object'
        ? (raw as { piece: Partial<Piece> }).piece
        : (raw as Partial<Piece>);
    if (Array.isArray(candidate.notes)) {
      rawNotes = candidate.notes as RawJsonNote[];
    }
  }

  if (!rawNotes) {
    throw new Error('JSON score must contain a "notes" array.');
  }

  const normalizedNotes: NoteEvent[] = [];
  rawNotes.forEach((n, idx) => {
    if (!n || typeof n !== 'object') return;
    const midi =
      typeof n.midi === 'number' && Number.isFinite(n.midi)
        ? Math.round(n.midi)
        : typeof n.note === 'string'
          ? parseNoteTokenToMidi(n.note) ?? -1
          : -1;
    if (midi < 21 || midi > 108) return;

    const startBeat = n.startBeat === undefined ? 0 : Number(n.startBeat);
    const durationBeats = n.durationBeats === undefined ? 1 : Number(n.durationBeats);
    if (!Number.isFinite(startBeat) || startBeat < 0) return;
    if (!Number.isFinite(durationBeats) || durationBeats <= 0) return;

    const hasExplicitJsonHand = n.hand === 'left' || n.hand === 'right';
    const hand: HandPart = hasExplicitJsonHand
      ? (n.hand as HandPart)
      : midi >= 60
        ? 'right'
        : 'left';
    const finger =
      typeof n.finger === 'number' && Number.isFinite(n.finger) && n.finger >= 1 && n.finger <= 5
        ? Math.round(n.finger)
        : undefined;
    const velocity =
      typeof n.velocity === 'number' && Number.isFinite(n.velocity) && n.velocity >= 1 && n.velocity <= 127
        ? Math.round(n.velocity)
        : hand === 'right'
          ? 88
          : 78;

    normalizedNotes.push({
      id: typeof n.id === 'string' && n.id.trim() ? n.id : `json-${idx}`,
      midi,
      startBeat: roundBeat(startBeat),
      durationBeats: Math.max(0.0625, roundBeat(durationBeats)),
      hand,
      finger,
      velocity,
      ...(typeof n.sourceTrackIndex === 'number' && Number.isInteger(n.sourceTrackIndex) && n.sourceTrackIndex >= 0
        ? { sourceTrackIndex: n.sourceTrackIndex }
        : {}),
      ...(typeof n.sourceTrackName === 'string' && n.sourceTrackName.trim()
        ? { sourceTrackName: n.sourceTrackName.trim() }
        : {}),
      handAssignmentSource:
        (n.handAssignmentSource as HandAssignmentSource | undefined) ??
        (hasExplicitJsonHand ? 'explicit' : 'pitch-fallback'),
      handAssignmentConfidence:
        (n.handAssignmentConfidence as HandAssignmentConfidence | undefined) ??
        (hasExplicitJsonHand ? 'high' : 'low'),
    });
  });

  const timeSig: [number, number] =
    candidate && Array.isArray(candidate.timeSignature) && candidate.timeSignature.length === 2
      ? normalizeTimeSignature(Number(candidate.timeSignature[0]), Number(candidate.timeSignature[1]))
      : [4, 4];

  return finalizePiece({
    idPrefix: 'json',
    title: typeof candidate?.title === 'string' && candidate.title.trim() ? candidate.title : fallbackTitle,
    composer:
      typeof candidate?.composer === 'string' && candidate.composer.trim()
        ? candidate.composer
        : 'Community Sheet',
    keySignature:
      typeof candidate?.keySignature === 'string' && candidate.keySignature.trim()
        ? candidate.keySignature
        : 'C Major',
    sharpsOrFlats: Number(candidate?.sharpsOrFlats ?? 0),
    timeSignature: timeSig,
    defaultTempo: Number(candidate?.defaultTempo ?? 84),
    notes: normalizedNotes,
    description:
      typeof candidate?.description === 'string' && candidate.description.trim()
        ? candidate.description
        : 'Imported from Clave JSON score.',
  });
}
