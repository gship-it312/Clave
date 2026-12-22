import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { ActiveLocaleCode } from '../i18n';
import {
  Plus,
  ScanLine,
  Search,
} from 'lucide-react';
import { Piece, PieceCategory, PracticeSessionRecord } from '../types/music';
import { validatePiecePlayability } from '../learning/playabilityValidator';
import {
  REPERTOIRE_CATEGORIES,
  collectAllLibraryTags,
  computeBestStatsByPiece,
  detectLibraryDuplicates,
  filterAndSortLibraryPieces,
  patchImportedBinaryPieceMetadata,
  resolveDuplicateReviewChoice,
  type LibrarySortMode,
} from '../utils/repertoireLibraryHelpers';
import {
  addPieceTag,
  createLibraryCollection,
  deleteLibraryCollection,
  loadLibraryMetadata,
  recordRecentPiece,
  removePieceTag,
  saveLibraryMetadata,
  toggleFavoritePiece,
  togglePieceInCollection,
  type LibraryMetadata,
} from '../storage/libraryMetadataStore';
import {
  analyzeComposition,
  assessLearnerReadiness,
} from '../compositionIntelligence';
import { getOrAnalyzeComposition } from '../compositionIntelligence/storage/analysisStore';
import type { CompositionAnalysis } from '../compositionIntelligence/types';
import type { PersistedLearningState } from '../learning/skillTracker';
import {
  confirmProvisionalHandAssignments,
  detectMidiDuplicateNotes,
  detectTextFormat,
  ImportFormat,
  ImportWarning,
  MidiDuplicateCluster,
  previewScoreImportFromFile,
  previewScoreImportFromText,
  reassignNoteHand,
  reassignTrackHand,
  removeDuplicateMidiNotes,
  SAMPLE_ABC_TEMPLATE,
  SAMPLE_CSV_TEMPLATE,
  SAMPLE_SEQUENCE_TEMPLATE,
  summarizeHandAssignment,
} from '../utils/scoreImporters';
import { NotationScoreInspector } from './NotationScoreInspector';
import { OmrImportModal } from './OmrImportModal';
import { RepertoireOrganizationBar } from './RepertoireOrganizationBar';
import { RepertoireAnalysisDialog } from './repertoireLibrary/RepertoireAnalysisDialog';
import { RepertoireImportModal } from './repertoireLibrary/RepertoireImportModal';
import { RepertoirePieceCard } from './repertoireLibrary/RepertoirePieceCard';

interface RepertoireLibraryProps {
  pieces: Piece[];
  activePieceId: string;
  sessions: PracticeSessionRecord[];
  learningState?: PersistedLearningState;
  completedLessonIds?: string[];
  onSelectPiece: (piece: Piece) => void;
  onAddCustomPiece: (piece: Piece) => void;
  onDeleteCustomPiece: (pieceId: string) => void;
  onPracticePassage?: (piece: Piece, startMeasure: number, endMeasure: number) => void;
  onPracticeSkill?: (skillId: string) => void;
  onOpenLesson?: (lessonId: string) => void;
  onOpenReview?: () => void;
  initialReviewPiece?: Piece;
  locale?: ActiveLocaleCode;
}

export const RepertoireLibrary: React.FC<RepertoireLibraryProps> = ({
  pieces,
  activePieceId,
  sessions,
  learningState,
  completedLessonIds,
  onSelectPiece,
  onAddCustomPiece,
  onDeleteCustomPiece,
  onPracticePassage,
  onPracticeSkill,
  onOpenLesson,
  onOpenReview,
  initialReviewPiece,
  locale = 'en',
}) => {
  const [filter, setFilter] = useState<'all' | PieceCategory>('all');
  const [query, setQuery] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(true);
  const [onlyFavorites, setOnlyFavorites] = useState(false);
  const [activeCollectionId, setActiveCollectionId] = useState<string | null>(null);
  const [activeTag, setActiveTag] = useState<string | null>(null);
  const [sortBy, setSortBy] = useState<LibrarySortMode>('default');
  const [libraryMeta, setLibraryMeta] = useState<LibraryMetadata>(() => loadLibraryMetadata());
  const [organizingPieceId, setOrganizingPieceId] = useState<string | null>(null);
  const [tagDraft, setTagDraft] = useState('');
  const [showBuilder, setShowBuilder] = useState(Boolean(initialReviewPiece));
  const [showOmr, setShowOmr] = useState(false);

  const [customTitle, setCustomTitle] = useState(initialReviewPiece?.title ?? '');
  const [customComposer, setCustomComposer] = useState(initialReviewPiece?.composer ?? '');
  const [customTempo, setCustomTempo] = useState(
    initialReviewPiece ? String(initialReviewPiece.defaultTempo) : ''
  );
  const [customText, setCustomText] = useState(SAMPLE_CSV_TEMPLATE);
  const [formatChoice, setFormatChoice] = useState<Exclude<ImportFormat, 'midi'>>('auto');
  const [importedBinaryPiece, setImportedBinaryPiece] = useState<Piece | null>(
    initialReviewPiece ?? null
  );
  const [initialImportedBinaryPiece, setInitialImportedBinaryPiece] = useState<Piece | null>(
    initialReviewPiece ?? null
  );
  const [midiDuplicateClusters, setMidiDuplicateClusters] = useState<MidiDuplicateCluster[]>([]);
  const [duplicateChoiceHandled, setDuplicateChoiceHandled] = useState<'kept' | 'deduped' | null>(null);
  const [loadedFileName, setLoadedFileName] = useState<string | null>(
    initialReviewPiece ? `${initialReviewPiece.title} (Review)` : null
  );
  const [isDragging, setIsDragging] = useState(false);
  const [builderError, setBuilderError] = useState<string | null>(null);
  const [exportNotice, setExportNotice] = useState<string | null>(null);
  const [binaryImportWarnings, setBinaryImportWarnings] = useState<ImportWarning[]>([]);
  const [showImportAnalysis, setShowImportAnalysis] = useState(false);
  const [inspectedScorePiece, setInspectedScorePiece] = useState<Piece | null>(null);
  const [inspectedAnalysisState, setInspectedAnalysisState] = useState<{
    piece: Piece;
    analysis: CompositionAnalysis;
    fromCache: boolean;
  } | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!inspectedAnalysisState && !showBuilder) return;
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return;
      if (inspectedAnalysisState) {
        setInspectedAnalysisState(null);
      } else if (showBuilder) {
        setShowBuilder(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [inspectedAnalysisState, showBuilder]);

  const bestByPiece = useMemo(() => computeBestStatsByPiece(sessions), [sessions]);

  const updateLibraryMeta = (updater: (prev: LibraryMetadata) => LibraryMetadata) => {
    setLibraryMeta((prev) => {
      const next = updater(prev);
      saveLibraryMetadata(next);
      return next;
    });
  };

  const validPieceIds = useMemo(() => new Set(pieces.map((p) => p.id)), [pieces]);
  const allTags = useMemo(
    () => collectAllLibraryTags(libraryMeta, validPieceIds),
    [libraryMeta, validPieceIds]
  );
  const duplicatesByPieceId = useMemo(() => detectLibraryDuplicates(pieces), [pieces]);

  const filteredPieces = useMemo(
    () =>
      filterAndSortLibraryPieces(pieces, {
        category: filter,
        query,
        caseSensitive,
        onlyFavorites,
        collectionId: activeCollectionId,
        tag: activeTag,
        sortBy,
        metadata: libraryMeta,
      }),
    [pieces, filter, query, caseSensitive, onlyFavorites, activeCollectionId, activeTag, sortBy, libraryMeta]
  );

  const detectedFormat = useMemo(() => {
    if (importedBinaryPiece) return 'midi' as const;
    return formatChoice === 'auto' ? detectTextFormat(customText) : formatChoice;
  }, [importedBinaryPiece, formatChoice, customText]);

  const livePreview = useMemo<{
    piece: Piece | null;
    error: string | null;
    warnings: ImportWarning[];
  }>(() => {
    if (importedBinaryPiece) {
      return {
        piece: patchImportedBinaryPieceMetadata(
          importedBinaryPiece,
          customTitle,
          customComposer,
          customTempo
        ),
        error: null,
        warnings: [] as ImportWarning[],
      };
    }

    if (!customText.trim()) {
      return { piece: null, error: null, warnings: [] as ImportWarning[] };
    }

    try {
      const tempoVal = parseInt(customTempo, 10);
      const report = previewScoreImportFromText({
        title: customTitle,
        composer: customComposer,
        tempoBpm: Number.isFinite(tempoVal) ? tempoVal : undefined,
        text: customText,
        format: formatChoice,
      });
      return { piece: report.piece, error: null, warnings: report.warnings };
    } catch (err) {
      return {
        piece: null,
        error: err instanceof Error ? err.message : 'Unable to parse sheet content.',
        warnings: [] as ImportWarning[],
      };
    }
  }, [importedBinaryPiece, customText, customTitle, customComposer, customTempo, formatChoice]);

  const activeImportWarnings: ImportWarning[] = importedBinaryPiece
    ? binaryImportWarnings
    : (livePreview.warnings ?? []);

  const playabilityReport = useMemo(() => {
    if (!livePreview.piece) return null;
    return validatePiecePlayability(livePreview.piece);
  }, [livePreview.piece]);

  const handAssignmentSummary = useMemo(() => {
    if (!importedBinaryPiece) return null;
    return summarizeHandAssignment(importedBinaryPiece);
  }, [importedBinaryPiece]);

  const importPreviewAnalysis = useMemo(() => {
    if (!showImportAnalysis || !livePreview.piece || builderError) return null;
    const duplicateReviewChoice = resolveDuplicateReviewChoice(
      Boolean(importedBinaryPiece),
      duplicateChoiceHandled
    );
    return analyzeComposition(livePreview.piece, {
      sourceKind: detectedFormat,
      duplicateReviewChoice,
    });
  }, [
    showImportAnalysis,
    livePreview.piece,
    builderError,
    importedBinaryPiece,
    duplicateChoiceHandled,
    detectedFormat,
  ]);

  const importPreviewReadiness = useMemo(() => {
    if (!importPreviewAnalysis || !learningState) return null;
    return assessLearnerReadiness(importPreviewAnalysis, learningState, {
      completedLessonIds,
    });
  }, [importPreviewAnalysis, learningState, completedLessonIds]);

  const inspectedLearnerReadiness = useMemo(() => {
    if (!inspectedAnalysisState || !learningState) return null;
    return assessLearnerReadiness(inspectedAnalysisState.analysis, learningState, {
      completedLessonIds,
    });
  }, [inspectedAnalysisState, learningState, completedLessonIds]);

  const handleAnalyzeLibraryPiece = (piece: Piece) => {
    const result = getOrAnalyzeComposition(piece, {
      sourceKind: piece.category === 'custom' ? undefined : 'clave-score',
    });
    setInspectedAnalysisState({
      piece,
      analysis: result.analysis,
      fromCache: result.fromCache,
    });
  };

  const resetBuilder = () => {
    setCustomTitle('');
    setCustomComposer('');
    setCustomTempo('');
    setCustomText(SAMPLE_CSV_TEMPLATE);
    setFormatChoice('auto');
    setImportedBinaryPiece(null);
    setInitialImportedBinaryPiece(null);
    setMidiDuplicateClusters([]);
    setDuplicateChoiceHandled(null);
    setLoadedFileName(null);
    setBuilderError(null);
    setBinaryImportWarnings([]);
    setShowImportAnalysis(false);
  };

  const handleOpenBuilder = () => {
    setBuilderError(null);
    setShowBuilder(true);
  };

  const handleOpenHandReview = (piece: Piece) => {
    setBuilderError(null);
    setMidiDuplicateClusters([]);
    setDuplicateChoiceHandled(null);
    setLoadedFileName(`${piece.title} (Saved MIDI)`);
    setCustomTitle(piece.title);
    setCustomComposer(piece.composer);
    setCustomTempo(String(piece.defaultTempo));
    setImportedBinaryPiece(piece);
    setInitialImportedBinaryPiece(piece);
    setShowBuilder(true);
  };

  const handleFileLoad = async (file: File) => {
    setBuilderError(null);
    setBinaryImportWarnings([]);
    setMidiDuplicateClusters([]);
    setDuplicateChoiceHandled(null);
    try {
      const lower = file.name.toLowerCase();
      const report = await previewScoreImportFromFile(file);
      const parsed = report.piece;
      setLoadedFileName(file.name);
      setCustomTitle(parsed.title);
      setCustomComposer(parsed.composer);
      setCustomTempo(String(parsed.defaultTempo));

      if (lower.endsWith('.mid') || lower.endsWith('.midi')) {
        // Keep all notes non-destructively by default; let learner inspect any suspected duplicates and provisional hand splits
        setImportedBinaryPiece(parsed);
        setInitialImportedBinaryPiece(parsed);
        setBinaryImportWarnings(report.warnings);
        const dupClusters = detectMidiDuplicateNotes(parsed.notes);
        setMidiDuplicateClusters(dupClusters);
      } else {
        const text = await file.text();
        setImportedBinaryPiece(null);
        setInitialImportedBinaryPiece(null);
        setBinaryImportWarnings(report.warnings);
        setCustomText(text);
        setFormatChoice('auto');
      }
    } catch (err) {
      setBuilderError(err instanceof Error ? err.message : 'Could not import selected file.');
    }
  };

  const handleRemoveMidiDuplicates = () => {
    if (!importedBinaryPiece) return;
    const dedupedNotes = removeDuplicateMidiNotes(importedBinaryPiece.notes);
    setImportedBinaryPiece({
      ...importedBinaryPiece,
      notes: dedupedNotes,
    });
    setMidiDuplicateClusters([]);
    setDuplicateChoiceHandled('deduped');
  };

  const handleKeepAllMidiNotes = () => {
    setDuplicateChoiceHandled('kept');
  };

  const handleReassignTrackHand = (trackIndex: number | undefined, targetHand: 'left' | 'right') => {
    if (!importedBinaryPiece) return;
    setImportedBinaryPiece({
      ...importedBinaryPiece,
      notes: reassignTrackHand(importedBinaryPiece.notes, trackIndex, targetHand),
    });
  };

  const handleReassignSingleNoteHand = (noteId: string, targetHand: 'left' | 'right') => {
    if (!importedBinaryPiece) return;
    setImportedBinaryPiece({
      ...importedBinaryPiece,
      notes: reassignNoteHand(importedBinaryPiece.notes, noteId, targetHand),
    });
  };

  const handleConfirmSuggestedSplit = () => {
    if (!importedBinaryPiece) return;
    setImportedBinaryPiece({
      ...importedBinaryPiece,
      notes: confirmProvisionalHandAssignments(importedBinaryPiece.notes),
    });
  };

  const handleResetHandSuggestions = () => {
    if (!initialImportedBinaryPiece) return;
    setImportedBinaryPiece(initialImportedBinaryPiece);
  };

  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    setBuilderError(null);

    if (livePreview.error) {
      setBuilderError(livePreview.error);
      return;
    }
    if (!livePreview.piece) {
      setBuilderError('Drop a file or enter sheet data to create a study.');
      return;
    }

    onAddCustomPiece(livePreview.piece);
    setShowBuilder(false);
    resetBuilder();
    onSelectPiece(livePreview.piece);
  };

  const applyTemplate = (kind: 'csv' | 'abc' | 'sequence') => {
    setImportedBinaryPiece(null);
    setInitialImportedBinaryPiece(null);
    setLoadedFileName(null);
    setBuilderError(null);
    setCustomTitle('');
    setCustomComposer('');
    setCustomTempo('');
    if (kind === 'csv') {
      setFormatChoice('csv');
      setCustomText(SAMPLE_CSV_TEMPLATE);
    } else if (kind === 'abc') {
      setFormatChoice('abc');
      setCustomText(SAMPLE_ABC_TEMPLATE);
    } else {
      setFormatChoice('sequence');
      setCustomText(SAMPLE_SEQUENCE_TEMPLATE);
    }
  };

  return (
    <div className="space-y-6">
      {/* Header Row */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div className="min-w-0 flex-1">
          <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Repertoire & Scales
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Practice built-in studies or import open MIDI, MusicXML, ABC, and CSV beat spreadsheets.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 min-w-0">
          <button
            type="button"
            onClick={() => setShowOmr(true)}
            className="inline-flex items-center justify-center gap-2 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-4 py-2.5 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
          >
            <ScanLine className="w-4 h-4" aria-hidden="true" />
            Scan / OMR
          </button>
          <button
            type="button"
            onClick={handleOpenBuilder}
            className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
          >
            <Plus className="w-4 h-4" aria-hidden="true" />
            Import / Create Sheet
          </button>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div
          className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#131822] border border-[#E4E7EC] dark:border-[#222938] overflow-x-auto"
          role="tablist"
          aria-label="Filter repertoire by category"
        >
          {REPERTOIRE_CATEGORIES.map((cat) => {
            const active = filter === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setFilter(cat.id)}
                className={`px-3.5 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                  active
                    ? 'bg-white dark:bg-[#1E2534] text-slate-900 dark:text-slate-100 shadow-xs'
                    : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
                }`}
              >
                {cat.label}
              </button>
            );
          })}
        </div>

        <div className="flex items-center gap-2 w-full lg:w-80 shrink-0">
          <div className="relative flex-1">
            <Search
              className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
              aria-hidden="true"
            />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={
                caseSensitive ? 'Search composer, key (Case Sensitive)...' : 'Search composer, key, title...'
              }
              aria-label="Search repertoire"
              className="w-full pl-10 pr-3 py-2.5 text-sm rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[44px]"
            />
          </div>
          <button
            type="button"
            onClick={() => setCaseSensitive((v) => !v)}
            aria-pressed={caseSensitive}
            title={caseSensitive ? 'Case-sensitive search enabled' : 'Case-insensitive search enabled'}
            aria-label="Toggle case-sensitive repertoire search"
            className={`px-3 py-2 text-xs font-mono font-semibold rounded-xl border transition-colors whitespace-nowrap shrink-0 min-h-[44px] ${
              caseSensitive
                ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200'
            }`}
          >
            Aa
          </button>
        </div>
      </div>

      <RepertoireOrganizationBar
        favoritesCount={libraryMeta.favorites.filter((id) => validPieceIds.has(id)).length}
        onlyFavorites={onlyFavorites}
        onToggleOnlyFavorites={() => setOnlyFavorites((v) => !v)}
        collections={libraryMeta.collections}
        activeCollectionId={activeCollectionId}
        onSelectCollection={setActiveCollectionId}
        onCreateCollection={(name) =>
          updateLibraryMeta((prev) => createLibraryCollection(prev, name))
        }
        onDeleteCollection={(collectionId) => {
          updateLibraryMeta((prev) => deleteLibraryCollection(prev, collectionId));
          if (activeCollectionId === collectionId) {
            setActiveCollectionId(null);
          }
        }}
        allTags={allTags}
        activeTag={activeTag}
        onSelectTag={setActiveTag}
        sortBy={sortBy}
        onChangeSort={setSortBy}
      />

      {exportNotice && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-xl border border-rose-200 dark:border-rose-900/60 bg-rose-50 dark:bg-rose-950/30 px-4 py-2.5 text-xs font-medium text-rose-700 dark:text-rose-200"
        >
          {exportNotice}
        </div>
      )}

      {/* Piece List Grid */}
      {filteredPieces.length === 0 ? (
        <div className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-10 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-300">
            No studies match your filter{caseSensitive && query.trim() ? ' (case-sensitive).' : '.'}
          </p>
          <div className="mt-3 flex items-center justify-center gap-3">
            {caseSensitive && query.trim() && (
              <button
                type="button"
                onClick={() => setCaseSensitive(false)}
                className="text-xs font-medium text-slate-600 dark:text-slate-300 hover:underline min-h-[40px] px-3"
              >
                Ignore case
              </button>
            )}
            <button
              type="button"
              onClick={() => {
                setFilter('all');
                setQuery('');
                setOnlyFavorites(false);
                setActiveCollectionId(null);
                setActiveTag(null);
                setSortBy('default');
              }}
              className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline min-h-[40px] px-3"
            >
              Reset filters
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filteredPieces.map((piece) => {
            const isActive = piece.id === activePieceId;
            const isFavorite = libraryMeta.favorites.includes(piece.id);
            const pieceTags = libraryMeta.tagsByPieceId[piece.id] ?? [];
            const duplicateInfo = duplicatesByPieceId.get(piece.id);
            const isOrganizing = organizingPieceId === piece.id;
            const stats = bestByPiece.get(piece.id);
            return (
              <RepertoirePieceCard
                key={piece.id}
                piece={piece}
                isActive={isActive}
                isFavorite={isFavorite}
                pieceTags={pieceTags}
                duplicateInfo={duplicateInfo}
                isOrganizing={isOrganizing}
                tagDraft={tagDraft}
                activeTag={activeTag}
                collections={libraryMeta.collections}
                stats={stats}
                onToggleFavorite={() =>
                  updateLibraryMeta((prev) => toggleFavoritePiece(prev, piece.id))
                }
                onToggleOrganize={() => {
                  setOrganizingPieceId(isOrganizing ? null : piece.id);
                  setTagDraft('');
                }}
                onDeleteCustomPiece={onDeleteCustomPiece}
                onSelectTag={setActiveTag}
                onChangeTagDraft={setTagDraft}
                onAddTag={() => {
                  if (tagDraft.trim()) {
                    updateLibraryMeta((prev) => addPieceTag(prev, piece.id, tagDraft));
                    setTagDraft('');
                  }
                }}
                onRemoveTag={(tag) =>
                  updateLibraryMeta((prev) => removePieceTag(prev, piece.id, tag))
                }
                onToggleCollection={(collectionId) =>
                  updateLibraryMeta((prev) =>
                    togglePieceInCollection(prev, collectionId, piece.id)
                  )
                }
                onPlayNow={() => {
                  updateLibraryMeta((prev) => recordRecentPiece(prev, piece.id));
                  onSelectPiece(piece);
                }}
                onAnalyze={() => handleAnalyzeLibraryPiece(piece)}
                onInspectScore={() => setInspectedScorePiece(piece)}
                onReviewHands={() => handleOpenHandReview(piece)}
                onSetExportNotice={setExportNotice}
              />
            );
          })}
        </div>
      )}

      {/* Community Import / Spreadsheet Builder Modal */}
      {showBuilder && (
        <RepertoireImportModal
          saveLabel="Save & Practice"
          analyzeLabel="Analyze difficulty & skills"
          isDragging={isDragging}
          loadedFileName={loadedFileName}
          fileInputRef={fileInputRef}
          customTitle={customTitle}
          customComposer={customComposer}
          customTempo={customTempo}
          customText={customText}
          formatChoice={formatChoice}
          importedBinaryPiece={importedBinaryPiece}
          hasInitialBinarySnapshot={Boolean(initialImportedBinaryPiece)}
          handAssignmentSummary={handAssignmentSummary}
          midiDuplicateClusters={midiDuplicateClusters}
          duplicateChoiceHandled={duplicateChoiceHandled}
          detectedFormat={detectedFormat}
          livePreview={livePreview}
          playabilityReport={playabilityReport}
          activeImportWarnings={activeImportWarnings}
          builderError={builderError}
          showImportAnalysis={showImportAnalysis}
          importPreviewAnalysis={importPreviewAnalysis}
          importPreviewReadiness={importPreviewReadiness}
          learningState={learningState}
          onClose={() => setShowBuilder(false)}
          onSubmit={handleCreateCustom}
          onSetDragging={setIsDragging}
          onFileLoad={(file) => {
            void handleFileLoad(file);
          }}
          onSetExportNotice={setExportNotice}
          onChangeCustomTitle={setCustomTitle}
          onChangeCustomComposer={setCustomComposer}
          onChangeCustomTempo={setCustomTempo}
          onChangeCustomText={setCustomText}
          onChangeFormatChoice={setFormatChoice}
          onApplyTemplate={applyTemplate}
          onResetToText={resetBuilder}
          onConfirmSuggestedSplit={handleConfirmSuggestedSplit}
          onResetHandSuggestions={handleResetHandSuggestions}
          onReassignTrackHand={handleReassignTrackHand}
          onReassignSingleNoteHand={handleReassignSingleNoteHand}
          onKeepAllMidiNotes={handleKeepAllMidiNotes}
          onRemoveMidiDuplicates={handleRemoveMidiDuplicates}
          onToggleImportAnalysis={() => setShowImportAnalysis((v) => !v)}
        />
      )}

      {inspectedScorePiece && (
        <NotationScoreInspector
          piece={inspectedScorePiece}
          onClose={() => setInspectedScorePiece(null)}
          onSaveCopy={(copy) => {
            onAddCustomPiece(copy);
          }}
        />
      )}

      {showOmr && (
        <OmrImportModal
          locale={locale}
          onClose={() => setShowOmr(false)}
          onSavePiece={(piece) => {
            onAddCustomPiece(piece);
            onSelectPiece(piece);
          }}
        />
      )}

      {/* Optional Dismissible Composition Analysis Dialog */}
      {inspectedAnalysisState && (
        <RepertoireAnalysisDialog
          piece={inspectedAnalysisState.piece}
          analysis={inspectedAnalysisState.analysis}
          fromCache={inspectedAnalysisState.fromCache}
          learnerReadiness={inspectedLearnerReadiness}
          learningState={learningState}
          onClose={() => setInspectedAnalysisState(null)}
          onPlayNow={(piece) => {
            setInspectedAnalysisState(null);
            onSelectPiece(piece);
          }}
          onPracticePassage={
            onPracticePassage
              ? (piece, startMeasure, endMeasure) => {
                  setInspectedAnalysisState(null);
                  onPracticePassage(piece, startMeasure, endMeasure);
                }
              : undefined
          }
          onPracticeSkill={
            onPracticeSkill
              ? (skillId) => {
                  setInspectedAnalysisState(null);
                  onPracticeSkill(skillId);
                }
              : undefined
          }
          onOpenLesson={
            onOpenLesson
              ? (lessonId) => {
                  setInspectedAnalysisState(null);
                  onOpenLesson(lessonId);
                }
              : undefined
          }
          onOpenReview={
            onOpenReview
              ? () => {
                  setInspectedAnalysisState(null);
                  onOpenReview();
                }
              : undefined
          }
        />
      )}
    </div>
  );
};
