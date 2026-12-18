import { Piece } from '../../types/music';
import { parseCustomNoteSequence } from '../../data/repertoire';
import { extractMusicXmlFromMxl } from '../mxlReader';
import { parseAbcNotation } from './abcImporter';
import { parseCsvBeatSheet, parseScoreJson } from './csvAndJsonImporter';
import { parseMidiFile } from './midiAndHandAnalysis';
import { parseMusicXml } from './musicXmlImporter';
import { ImportFormat, MAX_IMPORT_FILE_BYTES, validateTextSize } from './shared';

export function detectTextFormat(text: string): Exclude<ImportFormat, 'auto' | 'midi'> {
  const trimmed = text.replace(/^\uFEFF/, '').trim();
  if (!trimmed) return 'sequence';
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return 'json';
  if (/<\?xml|<score-partwise|<score-timewise/i.test(trimmed)) return 'musicxml';

  const lines = trimmed.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const abcHeaderCount = lines.filter((l) => /^[XTCMKLQV]:/i.test(l.trim())).length;
  if (abcHeaderCount >= 2 || (/^[XTCMKL]:/m.test(trimmed) && /\|/.test(trimmed))) {
    return 'abc';
  }

  const firstDataLine = lines.find((l) => !l.trim().startsWith('#')) ?? '';
  if (
    firstDataLine.includes('\t') ||
    (firstDataLine.split(',').length >= 3 &&
      /\b(measure|bar|beat|note|pitch|hand)\b/i.test(firstDataLine)) ||
    lines.filter((l) => !l.trim().startsWith('#') && l.split(',').length >= 4).length >= 1
  ) {
    return 'csv';
  }

  return 'sequence';
}

export function importScoreFromText(params: {
  title?: string;
  composer?: string;
  tempoBpm?: number;
  text: string;
  format?: ImportFormat;
}): Piece {
  const { text, title, composer, tempoBpm, format = 'auto' } = params;
  validateTextSize(text);
  const resolvedFormat = format === 'auto' ? detectTextFormat(text) : format;
  const fallbackTitle = title?.trim() || 'Community Study';

  let piece: Piece;
  if (resolvedFormat === 'csv') {
    piece = parseCsvBeatSheet(text, fallbackTitle);
  } else if (resolvedFormat === 'abc') {
    piece = parseAbcNotation(text, fallbackTitle);
  } else if (resolvedFormat === 'musicxml') {
    piece = parseMusicXml(text, fallbackTitle);
  } else if (resolvedFormat === 'json') {
    piece = parseScoreJson(text, fallbackTitle);
  } else {
    piece = parseCustomNoteSequence(fallbackTitle, text, tempoBpm || 84);
  }

  if (title && title.trim()) {
    piece.title = title.trim();
  }
  if (composer && composer.trim()) {
    piece.composer = composer.trim();
  }
  if (tempoBpm && Number.isFinite(tempoBpm) && tempoBpm >= 36 && tempoBpm <= 220) {
    piece.defaultTempo = Math.round(tempoBpm);
  }

  return piece;
}

export async function importScoreFromFile(file: File): Promise<Piece> {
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
    return parseMidiFile(buffer, baseTitle);
  }
  if (name.endsWith('.mxl')) {
    const buffer = await file.arrayBuffer();
    return parseMusicXml(extractMusicXmlFromMxl(buffer), baseTitle);
  }

  const text = await file.text();
  if (name.endsWith('.musicxml') || name.endsWith('.xml')) {
    return parseMusicXml(text, baseTitle);
  }
  if (name.endsWith('.abc')) {
    return parseAbcNotation(text, baseTitle);
  }
  if (name.endsWith('.csv') || name.endsWith('.tsv')) {
    return parseCsvBeatSheet(text, baseTitle);
  }
  if (name.endsWith('.json')) {
    return parseScoreJson(text, baseTitle);
  }

  return importScoreFromText({ title: baseTitle, text, format: 'auto' });
}

export const SAMPLE_CSV_TEMPLATE = `# title: Pachelbel Canon Cadence (Beat Sheet)
# composer: Community Arrangement
# key: C Major
# time: 4/4
# tempo: 76
measure,beat,hand,note,duration,finger
1,1,left,C3,2,5
1,1,right,E4+G4,2,1
1,3,left,G2,2,5
1,3,right,D4+G4,2,2
2,1,left,A2,2,5
2,1,right,C4+E4,2,1
2,3,left,E2,2,5
2,3,right,B3+E4,2,2
3,1,left,F2,2,5
3,1,right,A3+C4,2,1
3,3,left,C3,2,3
3,3,right,G3+C4,2,2
4,1,left,F2,2,5
4,1,right,A3+D4,2,1
4,3,left,G2,2,5
4,3,right,B3+D4+G4,2,5`;

export const SAMPLE_ABC_TEMPLATE = `X:1
T:Minuet in G (Opening)
C:Christian Petzold / J.S. Bach
M:3/4
L:1/8
Q:1/4=96
K:G
V:1 clef=treble
d2 G A B c | d2 G2 G2 | e2 c d e f | g2 G2 G2 |
V:2 clef=bass
[G,2B,2D2] A,2 B,2 | [G,4B,4] z2 | [C,4E,4G,4] z2 | [G,2B,2D2] z2 z2 |`;

export const SAMPLE_SEQUENCE_TEMPLATE =
  'C3:2+E4:2+G4:2, G2:2+B3:2+D4:2, A2:2+C4:2+E4:2, F2:2+A3:2+C4:2, C3:4+E4:4+G4:4+C5:4';
