import { NoteEvent, Piece } from '../types/music';
import { getBeatsPerMeasure } from '../utils/musicTheory';
import { KEY_SIGNATURE_CATALOG } from '../learning/exercise/musicalContracts';
import { SightReadingStimulusCategory, UnrehearsedRepertoireMeta } from '../learning/exercise/exerciseTypes';
import { BUILTIN_REPERTOIRE } from './repertoire';

export type CuratedRepertoireKeyId = 'c-major' | 'g-major' | 'f-major' | 'd-major' | 'a-minor';

export interface CuratedUnrehearsedExcerpt {
  stimulusId: string;
  keyId: CuratedRepertoireKeyId;
  timeSignature: [number, number];
  tempoBpm: number;
  bars: number;
  notes: NoteEvent[];
  meta: UnrehearsedRepertoireMeta;
  sourcePieceId?: string;
}

const BUILTIN_REPERTOIRE_IDS = new Set(BUILTIN_REPERTOIRE.map((p) => p.id));

export function computeExcerptFingerprint(notes: readonly NoteEvent[], sourceId: string): string {
  const canonical = `${sourceId}::${notes
    .map((n) => `${n.midi}@${n.startBeat}:${n.durationBeats}:${n.hand}`)
    .join('|')}`;
  let hash = 2166136261;
  for (let i = 0; i < canonical.length; i++) {
    hash ^= canonical.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  return `ex-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function makeExcerpt(params: {
  sourceId: string;
  sourceTitle: string;
  composer: string;
  sourceEditionNote: string;
  rightsStatus: UnrehearsedRepertoireMeta['rightsStatus'];
  excerptRangeBars: [number, number];
  keyId: CuratedRepertoireKeyId;
  timeSignature: [number, number];
  tempoBpm: number;
  bars: number;
  notes: Omit<NoteEvent, 'id'>[];
}): CuratedUnrehearsedExcerpt {
  const fullNotes: NoteEvent[] = params.notes.map((n, idx) => ({
    id: `${params.sourceId}-n${idx + 1}`,
    ...n,
  }));
  const fingerprint = computeExcerptFingerprint(fullNotes, params.sourceId);
  return {
    stimulusId: params.sourceId,
    keyId: params.keyId,
    timeSignature: params.timeSignature,
    tempoBpm: params.tempoBpm,
    bars: params.bars,
    notes: fullNotes,
    meta: {
      sourceId: params.sourceId,
      sourceTitle: params.sourceTitle,
      composer: params.composer,
      sourceEditionNote: params.sourceEditionNote,
      rightsStatus: params.rightsStatus,
      excerptRangeBars: params.excerptRangeBars,
      excerptFingerprint: fingerprint,
      version: 1,
    },
  };
}

export const CURATED_UNREHEARSED_REPERTOIRE_POOL: ReadonlyArray<CuratedUnrehearsedExcerpt> = [
  makeExcerpt({
    sourceId: 'sr-pd-czerny-op599-no11',
    sourceTitle: 'Practical Method for Beginners, Op. 599, No. 11 (Opening)',
    composer: 'Carl Czerny (Public Domain)',
    sourceEditionNote:
      'Typeset directly into Clave note events from 19th-century public-domain beginner etude.',
    rightsStatus: 'verified-public-domain',
    excerptRangeBars: [1, 4],
    keyId: 'c-major',
    timeSignature: [4, 4],
    tempoBpm: 72,
    bars: 4,
    notes: [
      { midi: 48, startBeat: 0, durationBeats: 2, hand: 'left', finger: 5 },
      { midi: 55, startBeat: 2, durationBeats: 2, hand: 'left', finger: 1 },
      { midi: 64, startBeat: 0, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 65, startBeat: 1, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 67, startBeat: 2, durationBeats: 2, hand: 'right', finger: 3 },
      { midi: 53, startBeat: 4, durationBeats: 2, hand: 'left', finger: 3 },
      { midi: 55, startBeat: 6, durationBeats: 2, hand: 'left', finger: 1 },
      { midi: 69, startBeat: 4, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 67, startBeat: 5, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 65, startBeat: 6, durationBeats: 2, hand: 'right', finger: 2 },
      { midi: 50, startBeat: 8, durationBeats: 2, hand: 'left', finger: 4 },
      { midi: 55, startBeat: 10, durationBeats: 2, hand: 'left', finger: 1 },
      { midi: 65, startBeat: 8, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 64, startBeat: 9, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 62, startBeat: 10, durationBeats: 2, hand: 'right', finger: 2 },
      { midi: 48, startBeat: 12, durationBeats: 4, hand: 'left', finger: 5 },
      { midi: 60, startBeat: 12, durationBeats: 4, hand: 'right', finger: 1 },
    ],
  }),
  makeExcerpt({
    sourceId: 'sr-pd-petzold-minuet-g-opening',
    sourceTitle: 'Minuet in G Major, BWV Anh. 114 (Bars 1–4 Excerpt)',
    composer: 'Christian Petzold (Public Domain)',
    sourceEditionNote:
      'Typeset directly from public-domain Notebook for Anna Magdalena Bach into Clave note events.',
    rightsStatus: 'verified-public-domain',
    excerptRangeBars: [1, 4],
    keyId: 'g-major',
    timeSignature: [3, 4],
    tempoBpm: 78,
    bars: 4,
    notes: [
      { midi: 55, startBeat: 0, durationBeats: 3, hand: 'left', finger: 2 },
      { midi: 74, startBeat: 0, durationBeats: 1, hand: 'right', finger: 5 },
      { midi: 67, startBeat: 1, durationBeats: 0.5, hand: 'right', finger: 1 },
      { midi: 69, startBeat: 1.5, durationBeats: 0.5, hand: 'right', finger: 2 },
      { midi: 71, startBeat: 2, durationBeats: 0.5, hand: 'right', finger: 3 },
      { midi: 72, startBeat: 2.5, durationBeats: 0.5, hand: 'right', finger: 4 },
      { midi: 54, startBeat: 3, durationBeats: 3, hand: 'left', finger: 3 },
      { midi: 74, startBeat: 3, durationBeats: 1, hand: 'right', finger: 5 },
      { midi: 67, startBeat: 4, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 67, startBeat: 5, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 52, startBeat: 6, durationBeats: 3, hand: 'left', finger: 4 },
      { midi: 76, startBeat: 6, durationBeats: 1, hand: 'right', finger: 5 },
      { midi: 72, startBeat: 7, durationBeats: 0.5, hand: 'right', finger: 3 },
      { midi: 74, startBeat: 7.5, durationBeats: 0.5, hand: 'right', finger: 4 },
      { midi: 76, startBeat: 8, durationBeats: 0.5, hand: 'right', finger: 5 },
      { midi: 78, startBeat: 8.5, durationBeats: 0.5, hand: 'right', finger: 4 },
      { midi: 50, startBeat: 9, durationBeats: 3, hand: 'left', finger: 5 },
      { midi: 79, startBeat: 9, durationBeats: 1, hand: 'right', finger: 5 },
      { midi: 67, startBeat: 10, durationBeats: 2, hand: 'right', finger: 1 },
    ],
  }),
  makeExcerpt({
    sourceId: 'sr-pd-gurlitt-op117-no1',
    sourceTitle: 'First Lessons, Op. 117, No. 1 (Bars 1–4)',
    composer: 'Cornelius Gurlitt (Public Domain)',
    sourceEditionNote:
      'Verified public-domain 19th-century pedagogical collection, freshly engraved into Clave events.',
    rightsStatus: 'verified-public-domain',
    excerptRangeBars: [1, 4],
    keyId: 'c-major',
    timeSignature: [4, 4],
    tempoBpm: 70,
    bars: 4,
    notes: [
      { midi: 48, startBeat: 0, durationBeats: 4, hand: 'left', finger: 5 },
      { midi: 60, startBeat: 0, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 64, startBeat: 1, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 67, startBeat: 2, durationBeats: 2, hand: 'right', finger: 5 },
      { midi: 53, startBeat: 4, durationBeats: 4, hand: 'left', finger: 2 },
      { midi: 65, startBeat: 4, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 64, startBeat: 5, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 62, startBeat: 6, durationBeats: 2, hand: 'right', finger: 2 },
      { midi: 55, startBeat: 8, durationBeats: 4, hand: 'left', finger: 1 },
      { midi: 67, startBeat: 8, durationBeats: 1, hand: 'right', finger: 5 },
      { midi: 65, startBeat: 9, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 64, startBeat: 10, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 62, startBeat: 11, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 48, startBeat: 12, durationBeats: 4, hand: 'left', finger: 5 },
      { midi: 60, startBeat: 12, durationBeats: 4, hand: 'right', finger: 1 },
    ],
  }),
  makeExcerpt({
    sourceId: 'sr-pd-diabelli-op125-no3',
    sourceTitle: 'Melodious Exercises, Op. 125, No. 3 (Bars 1–4)',
    composer: 'Anton Diabelli (Public Domain)',
    sourceEditionNote:
      'Verified public-domain Classical beginner duet/solo excerpt transcribed directly to Clave notes.',
    rightsStatus: 'verified-public-domain',
    excerptRangeBars: [1, 4],
    keyId: 'f-major',
    timeSignature: [4, 4],
    tempoBpm: 72,
    bars: 4,
    notes: [
      { midi: 53, startBeat: 0, durationBeats: 2, hand: 'left', finger: 3 },
      { midi: 48, startBeat: 2, durationBeats: 2, hand: 'left', finger: 5 },
      { midi: 65, startBeat: 0, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 67, startBeat: 1, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 69, startBeat: 2, durationBeats: 2, hand: 'right', finger: 3 },
      { midi: 50, startBeat: 4, durationBeats: 2, hand: 'left', finger: 4 },
      { midi: 55, startBeat: 6, durationBeats: 2, hand: 'left', finger: 2 },
      { midi: 70, startBeat: 4, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 69, startBeat: 5, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 67, startBeat: 6, durationBeats: 2, hand: 'right', finger: 2 },
      { midi: 55, startBeat: 8, durationBeats: 2, hand: 'left', finger: 2 },
      { midi: 48, startBeat: 10, durationBeats: 2, hand: 'left', finger: 5 },
      { midi: 69, startBeat: 8, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 67, startBeat: 9, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 65, startBeat: 10, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 64, startBeat: 11, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 53, startBeat: 12, durationBeats: 4, hand: 'left', finger: 3 },
      { midi: 65, startBeat: 12, durationBeats: 4, hand: 'right', finger: 1 },
    ],
  }),
  makeExcerpt({
    sourceId: 'sr-pd-burgmuller-op100-no2-opening',
    sourceTitle: "Arabesque, Op. 100, No. 2 (Adapted Cadential Excerpt)",
    composer: 'Friedrich Burgmüller (Public Domain)',
    sourceEditionNote:
      'Public-domain Romantic study excerpt encoded cleanly in G Major for sight-reading transfer.',
    rightsStatus: 'verified-public-domain',
    excerptRangeBars: [1, 4],
    keyId: 'g-major',
    timeSignature: [4, 4],
    tempoBpm: 76,
    bars: 4,
    notes: [
      { midi: 55, startBeat: 0, durationBeats: 2, hand: 'left', finger: 2 },
      { midi: 50, startBeat: 2, durationBeats: 2, hand: 'left', finger: 5 },
      { midi: 67, startBeat: 0, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 69, startBeat: 1, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 71, startBeat: 2, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 74, startBeat: 3, durationBeats: 1, hand: 'right', finger: 5 },
      { midi: 54, startBeat: 4, durationBeats: 2, hand: 'left', finger: 3 },
      { midi: 50, startBeat: 6, durationBeats: 2, hand: 'left', finger: 5 },
      { midi: 72, startBeat: 4, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 71, startBeat: 5, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 69, startBeat: 6, durationBeats: 2, hand: 'right', finger: 2 },
      { midi: 52, startBeat: 8, durationBeats: 2, hand: 'left', finger: 4 },
      { midi: 50, startBeat: 10, durationBeats: 2, hand: 'left', finger: 5 },
      { midi: 69, startBeat: 8, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 71, startBeat: 9, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 72, startBeat: 10, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 69, startBeat: 11, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 55, startBeat: 12, durationBeats: 4, hand: 'left', finger: 2 },
      { midi: 67, startBeat: 12, durationBeats: 4, hand: 'right', finger: 1 },
    ],
  }),
  makeExcerpt({
    sourceId: 'sr-clave-study-f-pastoral',
    sourceTitle: 'Pastoral Etude in F Major (Sight-Reading Study)',
    composer: 'Clave Original Study',
    sourceEditionNote: 'Original Clave sight-reading transfer etude authored for unseen evaluation.',
    rightsStatus: 'clave-original-study',
    excerptRangeBars: [1, 4],
    keyId: 'f-major',
    timeSignature: [3, 4],
    tempoBpm: 72,
    bars: 4,
    notes: [
      { midi: 53, startBeat: 0, durationBeats: 3, hand: 'left', finger: 3 },
      { midi: 69, startBeat: 0, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 70, startBeat: 1, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 69, startBeat: 2, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 52, startBeat: 3, durationBeats: 3, hand: 'left', finger: 4 },
      { midi: 67, startBeat: 3, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 65, startBeat: 4, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 67, startBeat: 5, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 50, startBeat: 6, durationBeats: 3, hand: 'left', finger: 5 },
      { midi: 69, startBeat: 6, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 72, startBeat: 7, durationBeats: 1, hand: 'right', finger: 5 },
      { midi: 70, startBeat: 8, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 53, startBeat: 9, durationBeats: 3, hand: 'left', finger: 3 },
      { midi: 65, startBeat: 9, durationBeats: 3, hand: 'right', finger: 1 },
    ],
  }),
  // WP-20D Expanded Repertoire Pool (12 additional varied excerpts)
  makeExcerpt({
    sourceId: 'sr-pd-beyer-op101-no8',
    sourceTitle: 'Elementary Instruction Book, Op. 101, No. 8 (2/4 Excerpt)',
    composer: 'Ferdinand Beyer (Public Domain)',
    sourceEditionNote: 'Public-domain 19th-century 2/4 eighth-note sight-reading study in C Major.',
    rightsStatus: 'verified-public-domain',
    excerptRangeBars: [1, 4],
    keyId: 'c-major',
    timeSignature: [2, 4],
    tempoBpm: 72,
    bars: 4,
    notes: [
      { midi: 48, startBeat: 0, durationBeats: 2, hand: 'left', finger: 5 },
      { midi: 60, startBeat: 0, durationBeats: 0.5, hand: 'right', finger: 1 },
      { midi: 62, startBeat: 0.5, durationBeats: 0.5, hand: 'right', finger: 2 },
      { midi: 64, startBeat: 1, durationBeats: 0.5, hand: 'right', finger: 3 },
      { midi: 65, startBeat: 1.5, durationBeats: 0.5, hand: 'right', finger: 4 },
      { midi: 55, startBeat: 2, durationBeats: 2, hand: 'left', finger: 1 },
      { midi: 67, startBeat: 2, durationBeats: 1, hand: 'right', finger: 5 },
      { midi: 64, startBeat: 3, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 53, startBeat: 4, durationBeats: 2, hand: 'left', finger: 2 },
      { midi: 69, startBeat: 4, durationBeats: 0.5, hand: 'right', finger: 5 },
      { midi: 67, startBeat: 4.5, durationBeats: 0.5, hand: 'right', finger: 4 },
      { midi: 65, startBeat: 5, durationBeats: 0.5, hand: 'right', finger: 3 },
      { midi: 64, startBeat: 5.5, durationBeats: 0.5, hand: 'right', finger: 2 },
      { midi: 48, startBeat: 6, durationBeats: 2, hand: 'left', finger: 5 },
      { midi: 62, startBeat: 6, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 60, startBeat: 7, durationBeats: 1, hand: 'right', finger: 1 },
    ],
  }),
  makeExcerpt({
    sourceId: 'sr-pd-bach-musette-d-opening',
    sourceTitle: 'Musette in D Major, BWV Anh. 126 (Bars 1–4 Adapted)',
    composer: 'Anna Magdalena Bach Notebook (Public Domain)',
    sourceEditionNote: 'Public-domain Baroque 2/4 drone-bass study in D Major (F# and C#).',
    rightsStatus: 'verified-public-domain',
    excerptRangeBars: [1, 4],
    keyId: 'd-major',
    timeSignature: [2, 4],
    tempoBpm: 76,
    bars: 4,
    notes: [
      { midi: 50, startBeat: 0, durationBeats: 1, hand: 'left', finger: 5 },
      { midi: 57, startBeat: 1, durationBeats: 1, hand: 'left', finger: 1 },
      { midi: 66, startBeat: 0, durationBeats: 0.5, hand: 'right', finger: 2 },
      { midi: 67, startBeat: 0.5, durationBeats: 0.5, hand: 'right', finger: 3 },
      { midi: 69, startBeat: 1, durationBeats: 0.5, hand: 'right', finger: 4 },
      { midi: 66, startBeat: 1.5, durationBeats: 0.5, hand: 'right', finger: 2 },
      { midi: 50, startBeat: 2, durationBeats: 1, hand: 'left', finger: 5 },
      { midi: 57, startBeat: 3, durationBeats: 1, hand: 'left', finger: 1 },
      { midi: 67, startBeat: 2, durationBeats: 0.5, hand: 'right', finger: 3 },
      { midi: 69, startBeat: 2.5, durationBeats: 0.5, hand: 'right', finger: 4 },
      { midi: 71, startBeat: 3, durationBeats: 0.5, hand: 'right', finger: 5 },
      { midi: 67, startBeat: 3.5, durationBeats: 0.5, hand: 'right', finger: 3 },
      { midi: 50, startBeat: 4, durationBeats: 1, hand: 'left', finger: 5 },
      { midi: 57, startBeat: 5, durationBeats: 1, hand: 'left', finger: 1 },
      { midi: 69, startBeat: 4, durationBeats: 0.5, hand: 'right', finger: 2 },
      { midi: 71, startBeat: 4.5, durationBeats: 0.5, hand: 'right', finger: 3 },
      { midi: 73, startBeat: 5, durationBeats: 0.5, hand: 'right', finger: 4 },
      { midi: 74, startBeat: 5.5, durationBeats: 0.5, hand: 'right', finger: 5 },
      { midi: 50, startBeat: 6, durationBeats: 2, hand: 'left', finger: 5 },
      { midi: 69, startBeat: 6, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 62, startBeat: 7, durationBeats: 1, hand: 'right', finger: 1 },
    ],
  }),
  makeExcerpt({
    sourceId: 'sr-pd-kuhlau-study-a-minor',
    sourceTitle: 'Classical Etude in A Minor (Dotted Phrase Excerpt)',
    composer: 'Friedrich Kuhlau (Public Domain)',
    sourceEditionNote: 'Public-domain Classical minor-mode dotted-quarter reading study in A Minor.',
    rightsStatus: 'verified-public-domain',
    excerptRangeBars: [1, 4],
    keyId: 'a-minor',
    timeSignature: [4, 4],
    tempoBpm: 70,
    bars: 4,
    notes: [
      { midi: 45, startBeat: 0, durationBeats: 2, hand: 'left', finger: 5 },
      { midi: 52, startBeat: 2, durationBeats: 2, hand: 'left', finger: 1 },
      { midi: 69, startBeat: 0, durationBeats: 1, hand: 'right', finger: 5 },
      { midi: 67, startBeat: 1, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 65, startBeat: 2, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 64, startBeat: 3, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 50, startBeat: 4, durationBeats: 2, hand: 'left', finger: 2 },
      { midi: 48, startBeat: 6, durationBeats: 2, hand: 'left', finger: 3 },
      { midi: 65, startBeat: 4, durationBeats: 1.5, hand: 'right', finger: 3 },
      { midi: 64, startBeat: 5.5, durationBeats: 0.5, hand: 'right', finger: 2 },
      { midi: 62, startBeat: 6, durationBeats: 2, hand: 'right', finger: 1 },
      { midi: 47, startBeat: 8, durationBeats: 2, hand: 'left', finger: 4 },
      { midi: 52, startBeat: 10, durationBeats: 2, hand: 'left', finger: 1 },
      { midi: 64, startBeat: 8, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 67, startBeat: 9, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 65, startBeat: 10, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 64, startBeat: 11, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 45, startBeat: 12, durationBeats: 4, hand: 'left', finger: 5 },
      { midi: 60, startBeat: 12, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 62, startBeat: 13, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 69, startBeat: 14, durationBeats: 2, hand: 'right', finger: 5 },
    ],
  }),
  makeExcerpt({
    sourceId: 'sr-pd-turk-piece-no12-d',
    sourceTitle: 'Handstücke for Beginners, No. 12 (D Major Waltz)',
    composer: 'Daniel Gottlob Türk (Public Domain)',
    sourceEditionNote: 'Public-domain Classical 3/4 study in D Major with chordal bass anchors.',
    rightsStatus: 'verified-public-domain',
    excerptRangeBars: [1, 4],
    keyId: 'd-major',
    timeSignature: [3, 4],
    tempoBpm: 74,
    bars: 4,
    notes: [
      { midi: 50, startBeat: 0, durationBeats: 3, hand: 'left', finger: 5 },
      { midi: 62, startBeat: 0, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 66, startBeat: 1, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 69, startBeat: 2, durationBeats: 1, hand: 'right', finger: 5 },
      { midi: 55, startBeat: 3, durationBeats: 3, hand: 'left', finger: 2 },
      { midi: 71, startBeat: 3, durationBeats: 1, hand: 'right', finger: 5 },
      { midi: 69, startBeat: 4, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 67, startBeat: 5, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 57, startBeat: 6, durationBeats: 3, hand: 'left', finger: 1 },
      { midi: 66, startBeat: 6, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 64, startBeat: 7, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 61, startBeat: 8, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 50, startBeat: 9, durationBeats: 3, hand: 'left', finger: 5 },
      { midi: 62, startBeat: 9, durationBeats: 3, hand: 'right', finger: 2 },
    ],
  }),
  makeExcerpt({
    sourceId: 'sr-pd-kohler-op190-no14',
    sourceTitle: 'The Very First Lessons, Op. 190, No. 14',
    composer: 'Louis Köhler (Public Domain)',
    sourceEditionNote: 'Public-domain 19th-century 2/4 G Major leaping-third study.',
    rightsStatus: 'verified-public-domain',
    excerptRangeBars: [1, 4],
    keyId: 'g-major',
    timeSignature: [2, 4],
    tempoBpm: 74,
    bars: 4,
    notes: [
      { midi: 55, startBeat: 0, durationBeats: 1, hand: 'left', finger: 2 },
      { midi: 50, startBeat: 1, durationBeats: 1, hand: 'left', finger: 5 },
      { midi: 67, startBeat: 0, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 71, startBeat: 1, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 48, startBeat: 2, durationBeats: 1, hand: 'left', finger: 5 },
      { midi: 52, startBeat: 3, durationBeats: 1, hand: 'left', finger: 3 },
      { midi: 72, startBeat: 2, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 69, startBeat: 3, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 54, startBeat: 4, durationBeats: 1, hand: 'left', finger: 2 },
      { midi: 50, startBeat: 5, durationBeats: 1, hand: 'left', finger: 5 },
      { midi: 66, startBeat: 4, durationBeats: 0.5, hand: 'right', finger: 1 },
      { midi: 69, startBeat: 4.5, durationBeats: 0.5, hand: 'right', finger: 2 },
      { midi: 74, startBeat: 5, durationBeats: 1, hand: 'right', finger: 5 },
      { midi: 55, startBeat: 6, durationBeats: 2, hand: 'left', finger: 2 },
      { midi: 67, startBeat: 6, durationBeats: 2, hand: 'right', finger: 1 },
    ],
  }),
  makeExcerpt({
    sourceId: 'sr-pd-mozart-minuet-k1c-f',
    sourceTitle: 'Minuet in F Major, K. 1c (Bars 1–4 Adapted)',
    composer: 'Wolfgang Amadeus Mozart (Public Domain)',
    sourceEditionNote: 'Public-domain Classical 3/4 excerpt in F Major with independent left-hand cadence.',
    rightsStatus: 'verified-public-domain',
    excerptRangeBars: [1, 4],
    keyId: 'f-major',
    timeSignature: [3, 4],
    tempoBpm: 76,
    bars: 4,
    notes: [
      { midi: 53, startBeat: 0, durationBeats: 2, hand: 'left', finger: 3 },
      { midi: 57, startBeat: 2, durationBeats: 1, hand: 'left', finger: 1 },
      { midi: 65, startBeat: 0, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 69, startBeat: 1, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 72, startBeat: 2, durationBeats: 1, hand: 'right', finger: 5 },
      { midi: 58, startBeat: 3, durationBeats: 2, hand: 'left', finger: 2 },
      { midi: 55, startBeat: 5, durationBeats: 1, hand: 'left', finger: 4 },
      { midi: 70, startBeat: 3, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 69, startBeat: 4, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 67, startBeat: 5, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 48, startBeat: 6, durationBeats: 2, hand: 'left', finger: 5 },
      { midi: 52, startBeat: 8, durationBeats: 1, hand: 'left', finger: 2 },
      { midi: 69, startBeat: 6, durationBeats: 0.5, hand: 'right', finger: 3 },
      { midi: 70, startBeat: 6.5, durationBeats: 0.5, hand: 'right', finger: 4 },
      { midi: 72, startBeat: 7, durationBeats: 1, hand: 'right', finger: 5 },
      { midi: 67, startBeat: 8, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 53, startBeat: 9, durationBeats: 3, hand: 'left', finger: 3 },
      { midi: 65, startBeat: 9, durationBeats: 3, hand: 'right', finger: 1 },
    ],
  }),
  makeExcerpt({
    sourceId: 'sr-pd-schumann-op68-no1-c',
    sourceTitle: 'Album for the Young, Op. 68, No. 1 (Adapted Bass Study)',
    composer: 'Robert Schumann (Public Domain)',
    sourceEditionNote: 'Public-domain Romantic Alberti-style bass & melody coordination study in C Major.',
    rightsStatus: 'verified-public-domain',
    excerptRangeBars: [1, 4],
    keyId: 'c-major',
    timeSignature: [4, 4],
    tempoBpm: 72,
    bars: 4,
    notes: [
      { midi: 48, startBeat: 0, durationBeats: 1, hand: 'left', finger: 5 },
      { midi: 52, startBeat: 1, durationBeats: 1, hand: 'left', finger: 3 },
      { midi: 55, startBeat: 2, durationBeats: 1, hand: 'left', finger: 1 },
      { midi: 52, startBeat: 3, durationBeats: 1, hand: 'left', finger: 3 },
      { midi: 64, startBeat: 0, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 67, startBeat: 1, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 64, startBeat: 2, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 67, startBeat: 3, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 48, startBeat: 4, durationBeats: 1, hand: 'left', finger: 5 },
      { midi: 53, startBeat: 5, durationBeats: 1, hand: 'left', finger: 2 },
      { midi: 57, startBeat: 6, durationBeats: 1, hand: 'left', finger: 1 },
      { midi: 53, startBeat: 7, durationBeats: 1, hand: 'left', finger: 2 },
      { midi: 65, startBeat: 4, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 69, startBeat: 5, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 65, startBeat: 6, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 69, startBeat: 7, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 47, startBeat: 8, durationBeats: 1, hand: 'left', finger: 5 },
      { midi: 50, startBeat: 9, durationBeats: 1, hand: 'left', finger: 3 },
      { midi: 55, startBeat: 10, durationBeats: 1, hand: 'left', finger: 1 },
      { midi: 50, startBeat: 11, durationBeats: 1, hand: 'left', finger: 3 },
      { midi: 67, startBeat: 8, durationBeats: 1, hand: 'right', finger: 5 },
      { midi: 65, startBeat: 9, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 64, startBeat: 10, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 62, startBeat: 11, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 48, startBeat: 12, durationBeats: 4, hand: 'left', finger: 5 },
      { midi: 64, startBeat: 12, durationBeats: 2, hand: 'right', finger: 3 },
      { midi: 60, startBeat: 14, durationBeats: 2, hand: 'right', finger: 1 },
    ],
  }),
  makeExcerpt({
    sourceId: 'sr-pd-kunz-canon-op14-am',
    sourceTitle: '200 Short Two-Part Canons, Op. 14 (A Minor Duet)',
    composer: 'Konrad Max Kunz (Public Domain)',
    sourceEditionNote: 'Public-domain contrapuntal two-hand canon study in A Minor and 2/4 meter.',
    rightsStatus: 'verified-public-domain',
    excerptRangeBars: [1, 4],
    keyId: 'a-minor',
    timeSignature: [2, 4],
    tempoBpm: 72,
    bars: 4,
    notes: [
      { midi: 45, startBeat: 0, durationBeats: 1, hand: 'left', finger: 5 },
      { midi: 48, startBeat: 1, durationBeats: 1, hand: 'left', finger: 3 },
      { midi: 69, startBeat: 0, durationBeats: 1, hand: 'right', finger: 5 },
      { midi: 64, startBeat: 1, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 52, startBeat: 2, durationBeats: 1, hand: 'left', finger: 1 },
      { midi: 45, startBeat: 3, durationBeats: 1, hand: 'left', finger: 5 },
      { midi: 65, startBeat: 2, durationBeats: 0.5, hand: 'right', finger: 3 },
      { midi: 67, startBeat: 2.5, durationBeats: 0.5, hand: 'right', finger: 4 },
      { midi: 69, startBeat: 3, durationBeats: 1, hand: 'right', finger: 5 },
      { midi: 50, startBeat: 4, durationBeats: 1, hand: 'left', finger: 2 },
      { midi: 53, startBeat: 5, durationBeats: 1, hand: 'left', finger: 1 },
      { midi: 67, startBeat: 4, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 65, startBeat: 5, durationBeats: 0.5, hand: 'right', finger: 3 },
      { midi: 64, startBeat: 5.5, durationBeats: 0.5, hand: 'right', finger: 2 },
      { midi: 52, startBeat: 6, durationBeats: 1, hand: 'left', finger: 1 },
      { midi: 45, startBeat: 7, durationBeats: 1, hand: 'left', finger: 5 },
      { midi: 64, startBeat: 6, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 69, startBeat: 7, durationBeats: 1, hand: 'right', finger: 5 },
    ],
  }),
  makeExcerpt({
    sourceId: 'sr-pd-beethoven-ecossaise-g',
    sourceTitle: 'Ecossaise Dance Study in G Major (2/4 Excerpt)',
    composer: 'Ludwig van Beethoven (Public Domain)',
    sourceEditionNote: 'Public-domain Classical 2/4 lively dance excerpt in G Major.',
    rightsStatus: 'verified-public-domain',
    excerptRangeBars: [1, 4],
    keyId: 'g-major',
    timeSignature: [2, 4],
    tempoBpm: 78,
    bars: 4,
    notes: [
      { midi: 55, startBeat: 0, durationBeats: 1, hand: 'left', finger: 2 },
      { midi: 50, startBeat: 1, durationBeats: 1, hand: 'left', finger: 5 },
      { midi: 71, startBeat: 0, durationBeats: 0.5, hand: 'right', finger: 4 },
      { midi: 69, startBeat: 0.5, durationBeats: 0.5, hand: 'right', finger: 3 },
      { midi: 67, startBeat: 1, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 48, startBeat: 2, durationBeats: 1, hand: 'left', finger: 5 },
      { midi: 54, startBeat: 3, durationBeats: 1, hand: 'left', finger: 2 },
      { midi: 69, startBeat: 2, durationBeats: 0.5, hand: 'right', finger: 2 },
      { midi: 71, startBeat: 2.5, durationBeats: 0.5, hand: 'right', finger: 3 },
      { midi: 72, startBeat: 3, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 55, startBeat: 4, durationBeats: 1, hand: 'left', finger: 2 },
      { midi: 50, startBeat: 5, durationBeats: 1, hand: 'left', finger: 5 },
      { midi: 74, startBeat: 4, durationBeats: 0.5, hand: 'right', finger: 5 },
      { midi: 72, startBeat: 4.5, durationBeats: 0.5, hand: 'right', finger: 4 },
      { midi: 71, startBeat: 5, durationBeats: 0.5, hand: 'right', finger: 3 },
      { midi: 69, startBeat: 5.5, durationBeats: 0.5, hand: 'right', finger: 2 },
      { midi: 50, startBeat: 6, durationBeats: 1, hand: 'left', finger: 5 },
      { midi: 55, startBeat: 7, durationBeats: 1, hand: 'left', finger: 2 },
      { midi: 66, startBeat: 6, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 67, startBeat: 7, durationBeats: 1, hand: 'right', finger: 2 },
    ],
  }),
  makeExcerpt({
    sourceId: 'sr-clave-study-d-processional',
    sourceTitle: 'D Major Processional (Dotted Quarter & Cadence Study)',
    composer: 'Clave Original Study',
    sourceEditionNote: 'Original Clave transfer study in D Major featuring dotted-quarter rhythms.',
    rightsStatus: 'clave-original-study',
    excerptRangeBars: [1, 4],
    keyId: 'd-major',
    timeSignature: [4, 4],
    tempoBpm: 72,
    bars: 4,
    notes: [
      { midi: 50, startBeat: 0, durationBeats: 2, hand: 'left', finger: 5 },
      { midi: 57, startBeat: 2, durationBeats: 2, hand: 'left', finger: 1 },
      { midi: 62, startBeat: 0, durationBeats: 1.5, hand: 'right', finger: 1 },
      { midi: 64, startBeat: 1.5, durationBeats: 0.5, hand: 'right', finger: 2 },
      { midi: 66, startBeat: 2, durationBeats: 2, hand: 'right', finger: 3 },
      { midi: 55, startBeat: 4, durationBeats: 2, hand: 'left', finger: 2 },
      { midi: 50, startBeat: 6, durationBeats: 2, hand: 'left', finger: 5 },
      { midi: 67, startBeat: 4, durationBeats: 1.5, hand: 'right', finger: 4 },
      { midi: 66, startBeat: 5.5, durationBeats: 0.5, hand: 'right', finger: 3 },
      { midi: 64, startBeat: 6, durationBeats: 2, hand: 'right', finger: 2 },
      { midi: 57, startBeat: 8, durationBeats: 2, hand: 'left', finger: 1 },
      { midi: 52, startBeat: 10, durationBeats: 2, hand: 'left', finger: 4 },
      { midi: 69, startBeat: 8, durationBeats: 1, hand: 'right', finger: 5 },
      { midi: 67, startBeat: 9, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 66, startBeat: 10, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 61, startBeat: 11, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 50, startBeat: 12, durationBeats: 4, hand: 'left', finger: 5 },
      { midi: 62, startBeat: 12, durationBeats: 4, hand: 'right', finger: 2 },
    ],
  }),
  makeExcerpt({
    sourceId: 'sr-clave-study-am-lament',
    sourceTitle: 'Lyrical Etude in A Minor (3/4 Transfer Study)',
    composer: 'Clave Original Study',
    sourceEditionNote: 'Original Clave 3/4 minor-key expressive reading etude.',
    rightsStatus: 'clave-original-study',
    excerptRangeBars: [1, 4],
    keyId: 'a-minor',
    timeSignature: [3, 4],
    tempoBpm: 68,
    bars: 4,
    notes: [
      { midi: 45, startBeat: 0, durationBeats: 3, hand: 'left', finger: 5 },
      { midi: 64, startBeat: 0, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 69, startBeat: 1, durationBeats: 1, hand: 'right', finger: 5 },
      { midi: 67, startBeat: 2, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 50, startBeat: 3, durationBeats: 3, hand: 'left', finger: 2 },
      { midi: 65, startBeat: 3, durationBeats: 1.5, hand: 'right', finger: 3 },
      { midi: 64, startBeat: 4.5, durationBeats: 0.5, hand: 'right', finger: 2 },
      { midi: 62, startBeat: 5, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 48, startBeat: 6, durationBeats: 2, hand: 'left', finger: 3 },
      { midi: 52, startBeat: 8, durationBeats: 1, hand: 'left', finger: 1 },
      { midi: 64, startBeat: 6, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 60, startBeat: 7, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 62, startBeat: 8, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 45, startBeat: 9, durationBeats: 3, hand: 'left', finger: 5 },
      { midi: 69, startBeat: 9, durationBeats: 3, hand: 'right', finger: 5 },
    ],
  }),
  makeExcerpt({
    sourceId: 'sr-clave-study-f-hornpipe',
    sourceTitle: 'Contrapuntal Duet in F Major (Walking Bass Study)',
    composer: 'Clave Original Study',
    sourceEditionNote: 'Original Clave 4/4 F Major study balancing a walking left hand against sustained melody.',
    rightsStatus: 'clave-original-study',
    excerptRangeBars: [1, 4],
    keyId: 'f-major',
    timeSignature: [4, 4],
    tempoBpm: 74,
    bars: 4,
    notes: [
      { midi: 53, startBeat: 0, durationBeats: 1, hand: 'left', finger: 3 },
      { midi: 55, startBeat: 1, durationBeats: 1, hand: 'left', finger: 2 },
      { midi: 57, startBeat: 2, durationBeats: 1, hand: 'left', finger: 1 },
      { midi: 53, startBeat: 3, durationBeats: 1, hand: 'left', finger: 3 },
      { midi: 65, startBeat: 0, durationBeats: 2, hand: 'right', finger: 1 },
      { midi: 69, startBeat: 2, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 70, startBeat: 3, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 58, startBeat: 4, durationBeats: 2, hand: 'left', finger: 2 },
      { midi: 55, startBeat: 6, durationBeats: 2, hand: 'left', finger: 4 },
      { midi: 72, startBeat: 4, durationBeats: 1, hand: 'right', finger: 5 },
      { midi: 70, startBeat: 5, durationBeats: 1, hand: 'right', finger: 4 },
      { midi: 69, startBeat: 6, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 67, startBeat: 7, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 48, startBeat: 8, durationBeats: 1, hand: 'left', finger: 5 },
      { midi: 50, startBeat: 9, durationBeats: 1, hand: 'left', finger: 4 },
      { midi: 52, startBeat: 10, durationBeats: 1, hand: 'left', finger: 2 },
      { midi: 48, startBeat: 11, durationBeats: 1, hand: 'left', finger: 5 },
      { midi: 69, startBeat: 8, durationBeats: 1, hand: 'right', finger: 3 },
      { midi: 67, startBeat: 9, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 65, startBeat: 10, durationBeats: 1, hand: 'right', finger: 1 },
      { midi: 64, startBeat: 11, durationBeats: 1, hand: 'right', finger: 2 },
      { midi: 53, startBeat: 12, durationBeats: 4, hand: 'left', finger: 3 },
      { midi: 65, startBeat: 12, durationBeats: 4, hand: 'right', finger: 1 },
    ],
  }),
];

export function extractEligibleCustomRepertoireExcerpts(
  customPieces: readonly Piece[]
): CuratedUnrehearsedExcerpt[] {
  const out: CuratedUnrehearsedExcerpt[] = [];
  for (const piece of customPieces) {
    if (!piece || BUILTIN_REPERTOIRE_IDS.has(piece.id)) continue;
    if (!Array.isArray(piece.notes) || piece.notes.length < 4) continue;

    const ts: [number, number] =
      piece.timeSignature &&
      (piece.timeSignature[0] === 2 || piece.timeSignature[0] === 3 || piece.timeSignature[0] === 4) &&
      piece.timeSignature[1] === 4
        ? [piece.timeSignature[0], 4]
        : [4, 4];
    const beatsPerMeasure = getBeatsPerMeasure(ts);
    const bars = Math.max(2, Math.min(4, Math.ceil((piece.totalBeats || beatsPerMeasure * 2) / beatsPerMeasure)));
    const maxBeat = bars * beatsPerMeasure;
    const sliced = piece.notes
      .filter((n) => n.startBeat >= 0 && n.startBeat < maxBeat && n.midi >= 21 && n.midi <= 108)
      .map((n, idx) => ({
        ...n,
        id: `usr-${piece.id}-n${idx + 1}`,
        durationBeats: Math.min(n.durationBeats, maxBeat - n.startBeat),
      }))
      .filter((n) => n.durationBeats > 0);
    if (sliced.length < 4) continue;

    const keyId: CuratedRepertoireKeyId =
      piece.sharpsOrFlats === 2
        ? 'd-major'
        : piece.sharpsOrFlats === 1
          ? 'g-major'
          : piece.sharpsOrFlats === -1
            ? 'f-major'
            : 'c-major';
    const sourceId = `custom-repertoire-${piece.id}-bars-1-${bars}`;
    const fingerprint = computeExcerptFingerprint(sliced, sourceId);
    const keyMeta = KEY_SIGNATURE_CATALOG[keyId];

    out.push({
      stimulusId: sourceId,
      sourcePieceId: piece.id,
      keyId,
      timeSignature: ts,
      tempoBpm: Math.max(58, Math.min(92, piece.defaultTempo || 72)),
      bars,
      notes: sliced,
      meta: {
        sourceId,
        sourceTitle: `${piece.title} (Bars 1–${bars})`,
        composer: piece.composer || 'User-Supplied Score',
        sourceEditionNote: `User-imported personal practice score in ${keyMeta.label}.`,
        rightsStatus: 'user-supplied',
        excerptRangeBars: [1, bars],
        excerptFingerprint: fingerprint,
        version: 1,
      },
    });
  }
  return out;
}

export interface UnrehearsedSelectionResult {
  excerpt: CuratedUnrehearsedExcerpt | null;
  stimulusSourceCategory: SightReadingStimulusCategory;
  noveltyCheckPassed: boolean;
  exposureStatus: 'new' | 'seen' | 'rehearsed' | 'unknown';
  unfamiliarityStatus: 'verified-unfamiliar' | 'unfamiliarity-not-verified' | 'synthetic-fallback';
}

export function selectUnrehearsedSightReadingExcerpt(params: {
  seenStimulusIds?: readonly string[];
  exposureRecords?: ReadonlyArray<{
    stimulusId: string;
    excerptFingerprint?: string;
    status: 'new' | 'seen' | 'rehearsed' | 'unknown';
  }>;
  rehearsedPieceIds?: readonly string[];
  customPieces?: readonly Piece[];
  seed: number;
  forceGeneratedFallback?: boolean;
}): UnrehearsedSelectionResult {
  if (params.forceGeneratedFallback) {
    return {
      excerpt: null,
      stimulusSourceCategory: 'unfamiliar-generated',
      noveltyCheckPassed: false,
      exposureStatus: 'new',
      unfamiliarityStatus: 'synthetic-fallback',
    };
  }

  const seenSet = new Set(params.seenStimulusIds ?? []);
  const rehearsedPieces = new Set(params.rehearsedPieceIds ?? []);
  const exposureById = new Map<
    string,
    { stimulusId: string; excerptFingerprint?: string; status: 'new' | 'seen' | 'rehearsed' | 'unknown' }
  >();

  for (const rec of params.exposureRecords ?? []) {
    exposureById.set(rec.stimulusId, rec);
    if (rec.excerptFingerprint) {
      exposureById.set(rec.excerptFingerprint, rec);
    }
    if (rec.status === 'seen' || rec.status === 'rehearsed') {
      seenSet.add(rec.stimulusId);
      if (rec.excerptFingerprint) {
        seenSet.add(rec.excerptFingerprint);
      }
    }
  }

  const customPool = extractEligibleCustomRepertoireExcerpts(params.customPieces ?? []);
  const combinedPool = [...customPool, ...CURATED_UNREHEARSED_REPERTOIRE_POOL];

  const unseen = combinedPool.filter(
    (entry) =>
      !seenSet.has(entry.stimulusId) &&
      !seenSet.has(entry.meta.sourceId) &&
      !seenSet.has(entry.meta.excerptFingerprint) &&
      !(entry.sourcePieceId && (seenSet.has(entry.sourcePieceId) || rehearsedPieces.has(entry.sourcePieceId)))
  );

  if (unseen.length === 0) {
    return {
      excerpt: null,
      stimulusSourceCategory: 'unfamiliar-generated',
      noveltyCheckPassed: false,
      exposureStatus: 'new',
      unfamiliarityStatus: 'synthetic-fallback',
    };
  }

  const idx = Math.abs(Math.floor(params.seed)) % unseen.length;
  const chosen = unseen[idx];
  const isUserSupplied = chosen.meta.rightsStatus === 'user-supplied';
  const explicitExposure =
    exposureById.get(chosen.stimulusId) ??
    exposureById.get(chosen.meta.excerptFingerprint) ??
    (chosen.sourcePieceId ? exposureById.get(chosen.sourcePieceId) : undefined);

  if (isUserSupplied && explicitExposure?.status !== 'new') {
    return {
      excerpt: chosen,
      stimulusSourceCategory: 'unfamiliar-repertoire',
      noveltyCheckPassed: false,
      exposureStatus: explicitExposure?.status ?? 'unknown',
      unfamiliarityStatus: 'unfamiliarity-not-verified',
    };
  }

  return {
    excerpt: chosen,
    stimulusSourceCategory: 'unfamiliar-repertoire',
    noveltyCheckPassed: true,
    exposureStatus: 'new',
    unfamiliarityStatus: 'verified-unfamiliar',
  };
}
