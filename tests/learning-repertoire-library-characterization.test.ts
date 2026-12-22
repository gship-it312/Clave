import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { RepertoireLibrary } from '../src/components/RepertoireLibrary.tsx';
import { BUILTIN_REPERTOIRE } from '../src/data/repertoire.ts';
import type { Piece } from '../src/types/music.ts';

describe('Task 5 Characterization: RepertoireLibrary baseline', () => {
  it('renders category tabs, search box, built-in pieces, and Import button', () => {
    const html = renderToStaticMarkup(
      React.createElement(RepertoireLibrary, {
        pieces: BUILTIN_REPERTOIRE,
        activePieceId: BUILTIN_REPERTOIRE[0].id,
        sessions: [],
        onSelectPiece: () => {},
        onAddCustomPiece: () => {},
        onDeleteCustomPiece: () => {},
      })
    );

    assert.match(html, /Repertoire &amp; Scales/);
    assert.match(html, /Import \/ Create Sheet/);
    assert.match(html, /All Studies/);
    assert.match(html, /Search repertoire/);
    assert.match(html, /Resume/);
    assert.match(html, /Play now/);
  });

  it('displays best session accuracy and session count on practiced pieces', () => {
    const first = BUILTIN_REPERTOIRE[0];
    const html = renderToStaticMarkup(
      React.createElement(RepertoireLibrary, {
        pieces: [first],
        activePieceId: first.id,
        sessions: [
          {
            id: 's1',
            pieceId: first.id,
            pieceTitle: first.title,
            category: first.category,
            mode: 'wait',
            handFilter: 'both',
            tempoBpm: first.defaultTempo,
            accuracyPct: 82,
            perfectCount: 8,
            earlyCount: 0,
            lateCount: 0,
            missCount: 2,
            avgTimingOffsetMs: 12,
            maxStreak: 5,
            durationSec: 60,
            completedAt: '2026-01-01T00:00:00.000Z',
            weakNotes: {},
          },
          {
            id: 's2',
            pieceId: first.id,
            pieceTitle: first.title,
            category: first.category,
            mode: 'wait',
            handFilter: 'both',
            tempoBpm: first.defaultTempo,
            accuracyPct: 95,
            perfectCount: 10,
            earlyCount: 0,
            lateCount: 0,
            missCount: 0,
            avgTimingOffsetMs: 5,
            maxStreak: 10,
            durationSec: 70,
            completedAt: '2026-01-02T00:00:00.000Z',
            weakNotes: {},
          },
        ],
        onSelectPiece: () => {},
        onAddCustomPiece: () => {},
        onDeleteCustomPiece: () => {},
      })
    );

    assert.match(html, /95%/);
    assert.match(html, /2 sessions/);
  });

  it('renders importer modal with MIDI hand-assignment review when initialReviewPiece is provided', () => {
    const midiReviewPiece: Piece = {
      id: 'custom-midi-review',
      title: 'Heuristic Split Etude',
      composer: 'MIDI Import',
      category: 'custom',
      difficulty: 'Intermediate',
      keySignature: 'C Major',
      sharpsOrFlats: 0,
      timeSignature: [4, 4],
      defaultTempo: 96,
      totalBeats: 4,
      description: 'Provisional split test piece.',
      notes: [
        {
          id: 'm1',
          midi: 60,
          hand: 'right',
          startBeat: 0,
          durationBeats: 1,
          sourceTrackIndex: 0,
          sourceTrackName: 'Track 1',
          handAssignmentSource: 'pitch-fallback',
        },
        {
          id: 'm2',
          midi: 48,
          hand: 'left',
          startBeat: 0,
          durationBeats: 1,
          sourceTrackIndex: 0,
          sourceTrackName: 'Track 1',
          handAssignmentSource: 'pitch-fallback',
        },
      ],
    };

    const html = renderToStaticMarkup(
      React.createElement(RepertoireLibrary, {
        pieces: [midiReviewPiece],
        activePieceId: midiReviewPiece.id,
        sessions: [],
        initialReviewPiece: midiReviewPiece,
        onSelectPiece: () => {},
        onAddCustomPiece: () => {},
        onDeleteCustomPiece: () => {},
      })
    );

    assert.match(html, /Import or Author Community Sheet/);
    assert.match(html, /Provisional MIDI hand split/);
    assert.match(html, /Confirm Suggested Split/);
    assert.match(html, /Reset Suggestions/);
    assert.match(html, /Individual note hand overrides/);
    assert.match(html, /Analyze difficulty &amp; skills/);
    assert.match(html, /Save &amp; Practice/);
  });
});

describe('Task 5 Helpers: repertoireLibraryHelpers pure behavior', () => {
  it('sanitizes export filenames and falls back cleanly', async () => {
    const { toSafeFilename } = await import('../src/utils/repertoireLibraryHelpers.ts');
    assert.equal(toSafeFilename('Minuet in G (BWV 114)!'), 'minuet-in-g-bwv-114');
    assert.equal(toSafeFilename('!!!'), 'clave-sheet');
  });

  it('aggregates best accuracy and session counts per piece', async () => {
    const { computeBestStatsByPiece } = await import('../src/utils/repertoireLibraryHelpers.ts');
    const first = BUILTIN_REPERTOIRE[0];
    const stats = computeBestStatsByPiece([
      {
        id: 'a',
        pieceId: first.id,
        pieceTitle: first.title,
        category: first.category,
        mode: 'wait',
        handFilter: 'right',
        tempoBpm: 72,
        accuracyPct: 78,
        perfectCount: 7,
        earlyCount: 0,
        lateCount: 0,
        missCount: 2,
        avgTimingOffsetMs: 10,
        maxStreak: 4,
        durationSec: 40,
        completedAt: '2026-01-01T00:00:00.000Z',
        weakNotes: {},
      },
      {
        id: 'b',
        pieceId: first.id,
        pieceTitle: first.title,
        category: first.category,
        mode: 'flow',
        handFilter: 'both',
        tempoBpm: 80,
        accuracyPct: 93,
        perfectCount: 10,
        earlyCount: 0,
        lateCount: 0,
        missCount: 0,
        avgTimingOffsetMs: 4,
        maxStreak: 8,
        durationSec: 50,
        completedAt: '2026-01-02T00:00:00.000Z',
        weakNotes: {},
      },
    ]);
    assert.deepEqual(stats.get(first.id), { bestAccuracy: 93, count: 2 });
  });

  it('filters repertoire by category and case sensitivity', async () => {
    const { filterRepertoirePieces } = await import('../src/utils/repertoireLibraryHelpers.ts');
    const first = BUILTIN_REPERTOIRE[0];

    const byCat = filterRepertoirePieces(BUILTIN_REPERTOIRE, first.category, '', true);
    assert.ok(byCat.length > 0);
    assert.ok(byCat.every((p) => p.category === first.category));

    const lowerTitle = first.title.toLowerCase();
    const insensitive = filterRepertoirePieces(BUILTIN_REPERTOIRE, 'all', lowerTitle, false);
    assert.ok(insensitive.some((p) => p.id === first.id));
    if (lowerTitle !== first.title) {
      const sensitive = filterRepertoirePieces(BUILTIN_REPERTOIRE, 'all', lowerTitle, true);
      assert.ok(!sensitive.some((p) => p.id === first.id));
    }
  });

  it('patches imported binary piece metadata within tempo bounds and formats provenance labels', async () => {
    const {
      patchImportedBinaryPieceMetadata,
      resolveDuplicateReviewChoice,
      formatHandAssignmentSources,
    } = await import('../src/utils/repertoireLibraryHelpers.ts');

    const base = BUILTIN_REPERTOIRE[0];
    const patchedValid = patchImportedBinaryPieceMetadata(base, '  Custom Title  ', '  Arr.  ', '120');
    assert.equal(patchedValid.title, 'Custom Title');
    assert.equal(patchedValid.composer, 'Arr.');
    assert.equal(patchedValid.defaultTempo, 120);

    const patchedOutOfRange = patchImportedBinaryPieceMetadata(base, '   ', '', '999');
    assert.equal(patchedOutOfRange.title, base.title);
    assert.equal(patchedOutOfRange.composer, base.composer);
    assert.equal(patchedOutOfRange.defaultTempo, base.defaultTempo);

    assert.equal(resolveDuplicateReviewChoice(false, null), undefined);
    assert.equal(resolveDuplicateReviewChoice(true, null), 'unreviewed');
    assert.equal(resolveDuplicateReviewChoice(true, 'kept'), 'keep-all');
    assert.equal(resolveDuplicateReviewChoice(true, 'deduped'), 'deduped');

    assert.equal(
      formatHandAssignmentSources(['track-label', 'track-average', 'pitch-fallback', 'user-override']),
      'Track Label, Register Average, Provisional Pitch-60 Fallback, User Confirmed'
    );
  });
});
