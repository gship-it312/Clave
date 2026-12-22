import {
  migrateMusicDocument,
  musicDocumentToPiece,
  pieceToMusicDocument,
  type ProvenanceOrigin,
  type UniversalMusicDocument,
} from '../../musicModel';
import type { Piece } from '../../types/music';
import { getBeatsPerMeasure } from '../musicTheory';
import { extractMusicXmlFromMxl } from '../mxlReader';
import { detectTextFormat, importScoreFromText } from './entryAndTemplates';
import { detectMidiDuplicateNotes, parseMidiFile, summarizeHandAssignment } from './midiAndHandAnalysis';
import { parseMusicXml } from './musicXmlImporter';
import { ImportFormat, MAX_IMPORT_FILE_BYTES } from './shared';

export interface ImportWarning {
  severity: 'info' | 'warning';
  code:
    | 'mid-piece-tempo'
    | 'mid-piece-meter'
    | 'mid-piece-key'
    | 'repeats-not-expanded'
    | 'tuplets-simplified'
    | 'expressions-not-played'
    | 'ties-or-slurs'
    | 'provisional-hands'
    | 'duplicate-notes'
    | 'sustain-ignored'
    | 'transposing-part'
    | 'mxl-compressed'
    | 'legacy-json-upgraded'
    | 'umd-json-imported'
    | 'midi-range-filtered'
    | 'non-piano-tracks';
  message: string;
  count?: number;
}

export interface ImportReport {
  format: Exclude<ImportFormat, 'auto'> | 'mxl';
  resolvedTitle: string;
  noteCount: number;
  measureCount: number;
  durationBeats: number;
  tempoBpm: number;
  keySignature: string;
  timeSignature: [number, number];
  midiRange: [number, number];
  handCounts: { right: number; left: number };
  provisionalHandCount: number;
  duplicateClusterCount: number;
  warnings: ImportWarning[];
  piece: Piece;
  document: UniversalMusicDocument;
}

function inspectMusicXmlWarnings(xmlText: string): ImportWarning[] {
  const warnings: ImportWarning[] = [];
  const timeMatches = xmlText.match(/<time[\s>]/gi)?.length ?? 0;
  if (timeMatches > 1) {
    warnings.push({
      severity: 'warning',
      code: 'mid-piece-meter',
      message: 'Multiple meter (<time>) tags detected; playback uses the opening time signature.',
      count: timeMatches,
    });
  }
  const keyMatches = xmlText.match(/<key[\s>]/gi)?.length ?? 0;
  if (keyMatches > 1) {
    warnings.push({
      severity: 'warning',
      code: 'mid-piece-key',
      message: 'Multiple key signatures detected; practice view displays the opening key signature.',
      count: keyMatches,
    });
  }
  const tempoMatches = xmlText.match(/<sound[^>]*tempo=/gi)?.length ?? 0;
  if (tempoMatches > 1) {
    warnings.push({
      severity: 'warning',
      code: 'mid-piece-tempo',
      message: 'Mid-piece tempo changes detected; playback uses the opening BPM.',
      count: tempoMatches,
    });
  }
  if (/<repeat\b|<ending\b/i.test(xmlText)) {
    warnings.push({
      severity: 'warning',
      code: 'repeats-not-expanded',
      message: 'Repeat barlines or volta endings detected; measures import in written order without repeat expansion.',
    });
  }
  if (/<time-modification\b/i.test(xmlText)) {
    warnings.push({
      severity: 'warning',
      code: 'tuplets-simplified',
      message: 'Tuplets detected; verify rhythmic alignment on imported measures.',
    });
  }
  if (/<dynamics\b|<wedge\b|<articulations\b|<lyric\b/i.test(xmlText)) {
    warnings.push({
      severity: 'info',
      code: 'expressions-not-played',
      message: 'Dynamics, articulations, or lyrics are not yet applied to Practice Mode evaluation.',
    });
  }
  if (/<tie\b|<slur\b/i.test(xmlText)) {
    warnings.push({
      severity: 'info',
      code: 'ties-or-slurs',
      message: 'Ties or slurs were detected in the score markup.',
    });
  }
  if (/<transpose\b/i.test(xmlText)) {
    warnings.push({
      severity: 'warning',
      code: 'transposing-part',
      message: 'Transposing instrument tag detected; verify sounding pitch against concert key.',
    });
  }
  return warnings;
}

function inspectAbcWarnings(abcText: string): ImportWarning[] {
  const warnings: ImportWarning[] = [];
  if (/\|:|:\||\[1|\[2/.test(abcText)) {
    warnings.push({
      severity: 'warning',
      code: 'repeats-not-expanded',
      message: 'ABC repeat markers or endings detected; notes import in written order.',
    });
  }
  if (/\([2-9]/.test(abcText)) {
    warnings.push({
      severity: 'info',
      code: 'tuplets-simplified',
      message: 'Tuplet notation detected in ABC source.',
    });
  }
  if (/\[[MKQ]:[^\]]+\]/.test(abcText)) {
    warnings.push({
      severity: 'warning',
      code: 'mid-piece-meter',
      message: 'Inline meter, key, or tempo directives detected; practice headers use opening values.',
    });
  }
  if (/[~HSTuv]|![a-z]+!/.test(abcText)) {
    warnings.push({
      severity: 'info',
      code: 'expressions-not-played',
      message: 'Ornaments or articulation decorations are ignored during practice evaluation.',
    });
  }
  return warnings;
}

function inspectMidiBinaryWarnings(buffer: ArrayBuffer): ImportWarning[] {
  const warnings: ImportWarning[] = [];
  const bytes = new Uint8Array(buffer);
  let tempoChanges = 0;
  let timeChanges = 0;
  let keyChanges = 0;
  let sustainEvents = 0;
  let percussionEvents = 0;
  let outOfRangeHints = 0;

  // Lightweight scan for common SMF meta/controller signatures inside track chunks
  for (let i = 14; i + 3 < bytes.length; i++) {
    if (bytes[i] === 0xff && bytes[i + 1] === 0x51 && bytes[i + 2] === 0x03) {
      tempoChanges++;
    } else if (bytes[i] === 0xff && bytes[i + 1] === 0x58 && bytes[i + 2] === 0x04) {
      timeChanges++;
    } else if (bytes[i] === 0xff && bytes[i + 1] === 0x59 && bytes[i + 2] === 0x02) {
      keyChanges++;
    } else if ((bytes[i] & 0xf0) === 0xb0 && bytes[i + 1] === 64) {
      sustainEvents++;
    } else if ((bytes[i] & 0xff) === 0x99 && bytes[i + 2] > 0) {
      percussionEvents++;
    } else if ((bytes[i] & 0xf0) === 0x90 && (bytes[i] & 0x0f) !== 9 && bytes[i + 2] > 0) {
      const pitch = bytes[i + 1];
      if (pitch < 21 || pitch > 108) {
        outOfRangeHints++;
      }
    }
  }

  if (tempoChanges > 1) {
    warnings.push({
      severity: 'warning',
      code: 'mid-piece-tempo',
      message: `${tempoChanges} tempo events detected in MIDI; Practice Mode uses the opening BPM.`,
      count: tempoChanges,
    });
  }
  if (timeChanges > 1) {
    warnings.push({
      severity: 'warning',
      code: 'mid-piece-meter',
      message: `${timeChanges} time-signature events detected; display uses the opening meter.`,
      count: timeChanges,
    });
  }
  if (keyChanges > 1) {
    warnings.push({
      severity: 'warning',
      code: 'mid-piece-key',
      message: `${keyChanges} key-signature events detected; display uses the opening key.`,
      count: keyChanges,
    });
  }
  if (sustainEvents > 0) {
    warnings.push({
      severity: 'info',
      code: 'sustain-ignored',
      message: 'Sustain pedal (CC64) messages detected; pedal cues are not imported into the score notes.',
      count: sustainEvents,
    });
  }
  if (percussionEvents > 0) {
    warnings.push({
      severity: 'info',
      code: 'non-piano-tracks',
      message: 'Channel 10 percussion events were skipped during piano import.',
      count: percussionEvents,
    });
  }
  if (outOfRangeHints > 0) {
    warnings.push({
      severity: 'warning',
      code: 'midi-range-filtered',
      message: 'Some MIDI note events fall outside the 88-key piano range (A0–C8) and are omitted.',
      count: outOfRangeHints,
    });
  }
  return warnings;
}

function finalizeImportReport(params: {
  format: ImportReport['format'];
  piece: Piece;
  document?: UniversalMusicDocument;
  extraWarnings?: ImportWarning[];
  origin?: ProvenanceOrigin;
}): ImportReport {
  const { piece, format } = params;
  const sourceFormat =
    format === 'mxl'
      ? 'mxl'
      : format === 'musicxml'
        ? 'musicxml'
        : format === 'midi'
          ? 'midi'
          : format === 'abc'
            ? 'abc'
            : format === 'csv'
              ? 'csv'
              : format === 'json'
                ? 'json'
                : 'sequence';

  const document =
    params.document ??
    pieceToMusicDocument(piece, {
      origin: params.origin ?? 'imported',
      sourceFormat,
    });

  const midis = piece.notes.map((n) => n.midi);
  const midiRange: [number, number] =
    midis.length > 0 ? [Math.min(...midis), Math.max(...midis)] : [60, 60];
  const rightCount = piece.notes.filter((n) => n.hand === 'right').length;
  const leftCount = piece.notes.length - rightCount;
  const handSummary = summarizeHandAssignment(piece);
  const duplicateClusters = format === 'midi' ? detectMidiDuplicateNotes(piece.notes) : [];
  const provisionalHandCount = piece.notes.filter(
    (n) => n.handAssignmentSource === 'pitch-fallback'
  ).length;

  const warnings: ImportWarning[] = [...(params.extraWarnings ?? [])];
  if (handSummary.hasProvisionalAssignments || provisionalHandCount > 0) {
    warnings.push({
      severity: 'warning',
      code: 'provisional-hands',
      message: `${provisionalHandCount || 'Some'} note(s) used Middle-C (pitch 60) fallback hand assignment; review before saving.`,
      ...(provisionalHandCount > 0 ? { count: provisionalHandCount } : {}),
    });
  }
  if (duplicateClusters.length > 0) {
    warnings.push({
      severity: 'warning',
      code: 'duplicate-notes',
      message: `${duplicateClusters.length} overlapping duplicate note cluster(s) detected.`,
      count: duplicateClusters.length,
    });
  }

  const beatsPerMeasure = Math.max(0.25, getBeatsPerMeasure(piece.timeSignature));
  const measureCount = Math.max(1, Math.ceil(piece.totalBeats / beatsPerMeasure - 1e-6));

  return {
    format,
    resolvedTitle: piece.title,
    noteCount: piece.notes.length,
    measureCount,
    durationBeats: piece.totalBeats,
    tempoBpm: piece.defaultTempo,
    keySignature: piece.keySignature,
    timeSignature: piece.timeSignature,
    midiRange,
    handCounts: { right: rightCount, left: leftCount },
    provisionalHandCount,
    duplicateClusterCount: duplicateClusters.length,
    warnings,
    piece,
    document,
  };
}

/**
 * Generates an import preview and loss/warning report for pasted or decoded text scores.
 */
export function previewScoreImportFromText(params: {
  title?: string;
  composer?: string;
  tempoBpm?: number;
  text: string;
  format?: ImportFormat;
}): ImportReport {
  const { text, format = 'auto' } = params;
  const resolvedFormat = format === 'auto' ? detectTextFormat(text) : format;
  const extraWarnings: ImportWarning[] = [];
  let umdDoc: UniversalMusicDocument | undefined;
  let piece: Piece;

  if (resolvedFormat === 'json') {
    let parsedRaw: unknown;
    try {
      parsedRaw = JSON.parse(text);
    } catch {
      parsedRaw = null;
    }
    if (
      parsedRaw &&
      typeof parsedRaw === 'object' &&
      !Array.isArray(parsedRaw) &&
      'schemaVersion' in parsedRaw &&
      'movements' in parsedRaw
    ) {
      const migrated = migrateMusicDocument(parsedRaw);
      if (migrated.ok && migrated.document) {
        umdDoc = migrated.document;
        piece = musicDocumentToPiece(migrated.document);
        if (params.title?.trim()) piece.title = params.title.trim();
        if (params.composer?.trim()) piece.composer = params.composer.trim();
        if (params.tempoBpm && Number.isFinite(params.tempoBpm) && params.tempoBpm >= 36 && params.tempoBpm <= 220) {
          piece.defaultTempo = Math.round(params.tempoBpm);
        }
        extraWarnings.push({
          severity: 'info',
          code: 'umd-json-imported',
          message: 'Imported canonical Universal Music Document v1.',
        });
        return finalizeImportReport({ format: 'json', piece, document: umdDoc, extraWarnings });
      }
    }
    piece = importScoreFromText({ ...params, format: 'json' });
    extraWarnings.push({
      severity: 'info',
      code: 'legacy-json-upgraded',
      message: 'Legacy score JSON converted to Universal Music Document v1.',
    });
  } else {
    piece = importScoreFromText({ ...params, format: resolvedFormat });
    if (resolvedFormat === 'musicxml') {
      extraWarnings.push(...inspectMusicXmlWarnings(text));
    } else if (resolvedFormat === 'abc') {
      extraWarnings.push(...inspectAbcWarnings(text));
    }
  }

  return finalizeImportReport({
    format: resolvedFormat,
    piece,
    document: umdDoc,
    extraWarnings,
  });
}

/**
 * Generates an import preview and loss/warning report for an uploaded file
 * (MIDI, MusicXML, MXL, ABC, CSV/TSV, JSON, or note sequence).
 */
export async function previewScoreImportFromFile(file: File): Promise<ImportReport> {
  if (file.size === 0) {
    throw new Error('Selected file is empty.');
  }
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    throw new Error('Selected file exceeds the 5 MB import limit.');
  }

  const name = file.name.toLowerCase();
  const baseTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Imported Score';

  if (name.endsWith('.mid') || name.endsWith('.midi')) {
    const buffer = await file.arrayBuffer();
    const piece = parseMidiFile(buffer, baseTitle);
    return finalizeImportReport({
      format: 'midi',
      piece,
      extraWarnings: inspectMidiBinaryWarnings(buffer),
    });
  }
  if (name.endsWith('.mxl')) {
    const buffer = await file.arrayBuffer();
    const xmlText = extractMusicXmlFromMxl(buffer);
    const piece = parseMusicXml(xmlText, baseTitle);
    return finalizeImportReport({
      format: 'mxl',
      piece,
      extraWarnings: [
        {
          severity: 'info',
          code: 'mxl-compressed',
          message: 'Extracted MusicXML score from compressed .mxl archive.',
        },
        ...inspectMusicXmlWarnings(xmlText),
      ],
    });
  }

  const text = await file.text();
  if (name.endsWith('.musicxml') || name.endsWith('.xml')) {
    return previewScoreImportFromText({ title: baseTitle, text, format: 'musicxml' });
  }
  if (name.endsWith('.abc')) {
    return previewScoreImportFromText({ title: baseTitle, text, format: 'abc' });
  }
  if (name.endsWith('.csv') || name.endsWith('.tsv')) {
    return previewScoreImportFromText({ title: baseTitle, text, format: 'csv' });
  }
  if (name.endsWith('.json')) {
    return previewScoreImportFromText({ title: baseTitle, text, format: 'json' });
  }

  return previewScoreImportFromText({ title: baseTitle, text, format: 'auto' });
}
