import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Download,
  FileSpreadsheet,
  FileUp,
  Play,
  Plus,
  Search,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { Piece, PieceCategory, PracticeSessionRecord } from '../types/music';
import { getTotalMeasures } from '../engine/practiceEngine';
import { validatePiecePlayability } from '../learning/playabilityValidator';
import { matchesSearchFields, midiToNoteName } from '../utils/musicTheory';
import { exportTextFile } from '../utils/downloadBackup';
import {
  analyzeComposition,
  assessLearnerReadiness,
} from '../compositionIntelligence';
import { getOrAnalyzeComposition } from '../compositionIntelligence/storage/analysisStore';
import type { CompositionAnalysis, DuplicateReviewChoice } from '../compositionIntelligence/types';
import type { PersistedLearningState } from '../learning/skillTracker';
import {
  confirmProvisionalHandAssignments,
  detectMidiDuplicateNotes,
  detectTextFormat,
  exportPieceAsCsv,
  exportPieceAsJson,
  ImportFormat,
  importScoreFromFile,
  importScoreFromText,
  MidiDuplicateCluster,
  reassignNoteHand,
  reassignTrackHand,
  removeDuplicateMidiNotes,
  SAMPLE_ABC_TEMPLATE,
  SAMPLE_CSV_TEMPLATE,
  SAMPLE_SEQUENCE_TEMPLATE,
  summarizeHandAssignment,
} from '../utils/scoreImporters';
import { CompositionAnalysisPanel } from './CompositionAnalysisPanel';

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
}

const CATEGORIES: Array<{ id: 'all' | PieceCategory; label: string }> = [
  { id: 'all', label: 'All Studies' },
  { id: 'scale', label: 'Scales' },
  { id: 'etude', label: 'Etudes' },
  { id: 'composition', label: 'Compositions' },
  { id: 'custom', label: 'Community & Custom' },
];

const FORMAT_LABELS: Record<Exclude<ImportFormat, 'midi'>, string> = {
  auto: 'Auto-Detect',
  csv: 'CSV / TSV Beat Sheet',
  abc: 'ABC Notation',
  musicxml: 'MusicXML',
  json: 'Clave JSON',
  sequence: 'Note Sequence',
};

function toSafeFilename(title: string): string {
  return (
    title
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/(^-|-$)/g, '') || 'clave-sheet'
  );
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
}) => {
  const [filter, setFilter] = useState<'all' | PieceCategory>('all');
  const [query, setQuery] = useState('');
  const [caseSensitive, setCaseSensitive] = useState(true);
  const [showBuilder, setShowBuilder] = useState(Boolean(initialReviewPiece));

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
  const [showImportAnalysis, setShowImportAnalysis] = useState(false);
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

  const bestByPiece = useMemo(() => {
    const map = new Map<string, { bestAccuracy: number; count: number }>();
    for (const s of sessions) {
      const prev = map.get(s.pieceId);
      if (!prev) {
        map.set(s.pieceId, { bestAccuracy: s.accuracyPct, count: 1 });
      } else {
        map.set(s.pieceId, {
          bestAccuracy: Math.max(prev.bestAccuracy, s.accuracyPct),
          count: prev.count + 1,
        });
      }
    }
    return map;
  }, [sessions]);

  const filteredPieces = useMemo(() => {
    return pieces.filter((p) => {
      if (filter !== 'all' && p.category !== filter) return false;
      return matchesSearchFields([p.title, p.composer, p.keySignature], query, caseSensitive);
    });
  }, [pieces, filter, query, caseSensitive]);

  const detectedFormat = useMemo(() => {
    if (importedBinaryPiece) return 'midi' as const;
    return formatChoice === 'auto' ? detectTextFormat(customText) : formatChoice;
  }, [importedBinaryPiece, formatChoice, customText]);

  const livePreview = useMemo<{ piece: Piece | null; error: string | null }>(() => {
    if (importedBinaryPiece) {
      const tempoVal = parseInt(customTempo, 10);
      const patched: Piece = {
        ...importedBinaryPiece,
        title: customTitle.trim() || importedBinaryPiece.title,
        composer: customComposer.trim() || importedBinaryPiece.composer,
        defaultTempo:
          Number.isFinite(tempoVal) && tempoVal >= 36 && tempoVal <= 220
            ? tempoVal
            : importedBinaryPiece.defaultTempo,
      };
      return { piece: patched, error: null };
    }

    if (!customText.trim()) {
      return { piece: null, error: null };
    }

    try {
      const tempoVal = parseInt(customTempo, 10);
      const parsed = importScoreFromText({
        title: customTitle,
        composer: customComposer,
        tempoBpm: Number.isFinite(tempoVal) ? tempoVal : undefined,
        text: customText,
        format: formatChoice,
      });
      return { piece: parsed, error: null };
    } catch (err) {
      return {
        piece: null,
        error: err instanceof Error ? err.message : 'Unable to parse sheet content.',
      };
    }
  }, [importedBinaryPiece, customText, customTitle, customComposer, customTempo, formatChoice]);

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
    const duplicateReviewChoice: DuplicateReviewChoice | undefined = importedBinaryPiece
      ? duplicateChoiceHandled === 'kept'
        ? 'keep-all'
        : duplicateChoiceHandled === 'deduped'
          ? 'deduped'
          : 'unreviewed'
      : undefined;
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
    setMidiDuplicateClusters([]);
    setDuplicateChoiceHandled(null);
    try {
      const lower = file.name.toLowerCase();
      const parsed = await importScoreFromFile(file);
      setLoadedFileName(file.name);
      setCustomTitle(parsed.title);
      setCustomComposer(parsed.composer);
      setCustomTempo(String(parsed.defaultTempo));

      if (lower.endsWith('.mid') || lower.endsWith('.midi')) {
        // Keep all notes non-destructively by default; let learner inspect any suspected duplicates and provisional hand splits
        setImportedBinaryPiece(parsed);
        setInitialImportedBinaryPiece(parsed);
        const dupClusters = detectMidiDuplicateNotes(parsed.notes);
        setMidiDuplicateClusters(dupClusters);
      } else {
        const text = await file.text();
        setImportedBinaryPiece(null);
        setInitialImportedBinaryPiece(null);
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
        <div>
          <h1 className="text-2xl sm:text-3xl font-display font-semibold tracking-tight text-slate-900 dark:text-slate-100">
            Repertoire & Scales
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Practice built-in studies or import open MIDI, MusicXML, ABC, and CSV beat spreadsheets.
          </p>
        </div>
        <button
          type="button"
          onClick={handleOpenBuilder}
          className="inline-flex items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 min-h-[44px]"
        >
          <Plus className="w-4 h-4" aria-hidden="true" />
          Import / Create Sheet
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div
          className="flex items-center gap-1 p-1 rounded-xl bg-slate-100 dark:bg-[#131822] border border-[#E4E7EC] dark:border-[#222938] overflow-x-auto"
          role="tablist"
          aria-label="Filter repertoire by category"
        >
          {CATEGORIES.map((cat) => {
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
            const stats = bestByPiece.get(piece.id);
            const measures = getTotalMeasures(piece);
            return (
              <div
                key={piece.id}
                className={`flex flex-col justify-between rounded-2xl border p-5 transition-colors ${
                  isActive
                    ? 'border-blue-600 dark:border-blue-500 bg-blue-50/40 dark:bg-blue-950/20'
                    : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] hover:border-slate-300 dark:hover:border-slate-700'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                      {piece.title}
                    </h2>
                    {piece.category === 'custom' && (
                      <button
                        type="button"
                        onClick={() => onDeleteCustomPiece(piece.id)}
                        aria-label={`Delete ${piece.title}`}
                        className="p-2 -mr-2 -mt-1 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg min-h-[40px] min-w-[40px] flex items-center justify-center"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    )}
                  </div>

                  {/* Unboxed Metadata (Zero-Pill Rule) */}
                  <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                    <span>{piece.composer}</span>
                    <span aria-hidden="true">·</span>
                    <span>{piece.keySignature}</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{piece.defaultTempo} BPM</span>
                    <span aria-hidden="true">·</span>
                    <span className="tabular-nums">{measures} bars</span>
                  </div>

                  <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
                    {piece.description}
                  </p>
                </div>

                <div className="mt-5 pt-4 border-t border-[#E4E7EC] dark:border-[#222938] flex items-center justify-between gap-2">
                  <div className="text-xs text-slate-500 dark:text-slate-400 tabular-nums truncate">
                    {stats ? (
                      <span>
                        Best <strong className="text-slate-900 dark:text-slate-100">{stats.bestAccuracy}%</strong>
                        <span aria-hidden="true"> · </span>
                        {stats.count} {stats.count === 1 ? 'session' : 'sessions'}
                      </span>
                    ) : (
                      <span>{piece.difficulty}</span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => onSelectPiece(piece)}
                      className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
                        isActive
                          ? 'bg-blue-600 text-white hover:bg-blue-700'
                          : 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 hover:opacity-90'
                      }`}
                    >
                      <Play className="w-3.5 h-3.5" aria-hidden="true" />
                      {isActive ? 'Resume' : 'Play now'}
                    </button>

                    <button
                      type="button"
                      onClick={() => handleAnalyzeLibraryPiece(piece)}
                      aria-label={`Analyze difficulty and skills for ${piece.title}`}
                      className="inline-flex items-center rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
                    >
                      Analyze
                    </button>

                    <button
                      type="button"
                      onClick={async () => {
                        const result = await exportTextFile(
                          `${toSafeFilename(piece.title)}.csv`,
                          exportPieceAsCsv(piece),
                          'text/csv;charset=utf-8'
                        );
                        setExportNotice(
                          !result.ok && !result.cancelled
                            ? result.error || 'Failed to export CSV file.'
                            : null
                        );
                      }}
                      title="Export editable CSV spreadsheet"
                      aria-label={`Export ${piece.title} as CSV`}
                      className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
                    >
                      <FileSpreadsheet className="w-3.5 h-3.5" aria-hidden="true" />
                      CSV
                    </button>

                    {piece.category === 'custom' && (
                      <>
                        {summarizeHandAssignment(piece).hasProvisionalAssignments && (
                          <button
                            type="button"
                            onClick={() => handleOpenHandReview(piece)}
                            title="Review provisional MIDI hand split"
                            className="inline-flex items-center rounded-lg px-2.5 py-2 text-xs font-medium text-amber-700 dark:text-amber-300 hover:bg-amber-50 dark:hover:bg-amber-950/30 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
                          >
                            Review Hands
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={async () => {
                            const result = await exportTextFile(
                              `${toSafeFilename(piece.title)}.json`,
                              exportPieceAsJson(piece),
                              'application/json'
                            );
                            setExportNotice(
                              !result.ok && !result.cancelled
                                ? result.error || 'Failed to export JSON file.'
                                : null
                            );
                          }}
                          title="Export Clave JSON"
                          aria-label={`Export ${piece.title} as JSON`}
                          className="inline-flex items-center justify-center rounded-lg px-2 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors min-h-[40px] min-w-[36px]"
                        >
                          <Download className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Community Import / Spreadsheet Builder Modal */}
      {showBuilder && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4">
          <div className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
                  Import or Author Community Sheet
                </h2>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  100% offline parser for open MIDI, MusicXML (.musicxml/.xml/.mxl), ABC notation, CSV/TSV beat spreadsheets, and JSON.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowBuilder(false)}
                aria-label="Close importer"
                className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCustom} className="mt-4 space-y-4">
              {/* Drag & Drop File Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setIsDragging(true);
                }}
                onDragLeave={() => setIsDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setIsDragging(false);
                  const file = e.dataTransfer.files?.[0];
                  if (file) void handleFileLoad(file);
                }}
                className={`rounded-xl border border-dashed p-4 transition-colors ${
                  isDragging
                    ? 'border-blue-500 bg-blue-50/50 dark:bg-blue-950/30'
                    : 'border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-[#0B0E14]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".mid,.midi,.musicxml,.xml,.mxl,.abc,.csv,.tsv,.json,.txt"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleFileLoad(file);
                    e.target.value = '';
                  }}
                  className="hidden"
                />
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-10 h-10 rounded-lg bg-blue-600/10 text-blue-600 dark:text-blue-400 flex items-center justify-center shrink-0">
                      <FileUp className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-slate-800 dark:text-slate-100 truncate">
                        {loadedFileName ? `Loaded: ${loadedFileName}` : 'Drop a score file or browse device'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Supports .mid, .midi, .musicxml, .xml, .mxl, .abc, .csv, .tsv, .json
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium bg-white dark:bg-[#1E2534] border border-[#E4E7EC] dark:border-[#222938] text-slate-800 dark:text-slate-100 hover:bg-slate-100 dark:hover:bg-slate-800 whitespace-nowrap shrink-0 min-h-[40px]"
                    >
                      <Upload className="w-3.5 h-3.5" aria-hidden="true" />
                      Choose File
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        const result = await exportTextFile(
                          'clave-beat-sheet-template.csv',
                          SAMPLE_CSV_TEMPLATE,
                          'text/csv;charset=utf-8'
                        );
                        setExportNotice(
                          !result.ok && !result.cancelled
                            ? result.error || 'Failed to download CSV template.'
                            : null
                        );
                      }}
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 whitespace-nowrap shrink-0 min-h-[40px]"
                    >
                      <Download className="w-3.5 h-3.5" aria-hidden="true" />
                      CSV Template
                    </button>
                  </div>
                </div>
              </div>

              {/* Metadata Overrides */}
              <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Title (optional override)
                  </label>
                  <input
                    type="text"
                    value={customTitle}
                    onChange={(e) => setCustomTitle(e.target.value)}
                    placeholder={livePreview.piece?.title || 'e.g., Community Etude in C'}
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[42px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Arranger / Author
                  </label>
                  <input
                    type="text"
                    value={customComposer}
                    onChange={(e) => setCustomComposer(e.target.value)}
                    placeholder={livePreview.piece?.composer || 'Community'}
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[42px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5">
                    Tempo (BPM)
                  </label>
                  <input
                    type="number"
                    min={36}
                    max={220}
                    value={customTempo}
                    onChange={(e) => setCustomTempo(e.target.value)}
                    placeholder={String(livePreview.piece?.defaultTempo || 84)}
                    className="w-full px-3.5 py-2 text-sm font-mono tabular-nums rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 min-h-[42px]"
                  />
                </div>
              </div>

              {/* Text Editor / Format Selector (hidden only when editing a binary MIDI import unless user clears it) */}
              {!importedBinaryPiece ? (
                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <div className="flex items-center gap-2">
                      <label className="text-xs font-medium text-slate-700 dark:text-slate-300">
                        Paste or Edit Sheet Source
                      </label>
                      <select
                        value={formatChoice}
                        onChange={(e) =>
                          setFormatChoice(e.target.value as Exclude<ImportFormat, 'midi'>)
                        }
                        aria-label="Sheet text format"
                        className="text-xs rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] text-slate-700 dark:text-slate-200 px-2 py-1 min-h-[32px]"
                      >
                        {Object.entries(FORMAT_LABELS).map(([id, label]) => (
                          <option key={id} value={id}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="flex items-center gap-1.5 text-xs">
                      <span className="text-slate-400">Load example:</span>
                      <button
                        type="button"
                        onClick={() => applyTemplate('csv')}
                        className="px-2 py-1 rounded text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 font-medium"
                      >
                        CSV Sheet
                      </button>
                      <button
                        type="button"
                        onClick={() => applyTemplate('abc')}
                        className="px-2 py-1 rounded text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 font-medium"
                      >
                        ABC
                      </button>
                      <button
                        type="button"
                        onClick={() => applyTemplate('sequence')}
                        className="px-2 py-1 rounded text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 font-medium"
                      >
                        Sequence
                      </button>
                    </div>
                  </div>

                  <textarea
                    rows={8}
                    value={customText}
                    onChange={(e) => setCustomText(e.target.value)}
                    spellCheck={false}
                    className="w-full px-3.5 py-2.5 text-xs sm:text-sm font-mono rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed"
                  />
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    Spreadsheets use <code className="font-mono">measure,beat,hand,note,duration,finger</code> (join chords with <code className="font-mono">+</code>). Edit in Excel, Google Sheets, or MuseScore and drop here.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] p-4 flex items-center justify-between gap-3">
                    <div className="text-xs text-slate-600 dark:text-slate-300">
                      Binary MIDI track decoded locally in your browser. Adjust title, author, tempo, or hand assignments without altering MIDI pitches, timing, velocities, or tracks.
                    </div>
                    <button
                      type="button"
                      onClick={resetBuilder}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline whitespace-nowrap shrink-0"
                    >
                      Switch to text
                    </button>
                  </div>

                  {handAssignmentSummary && (
                    <div
                      className={`rounded-xl border p-3.5 space-y-2.5 text-xs ${
                        handAssignmentSummary.hasProvisionalAssignments
                          ? 'border-amber-300 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/25 text-amber-950 dark:text-amber-100'
                          : 'border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] text-slate-800 dark:text-slate-200'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <p className="font-semibold">
                            {handAssignmentSummary.hasProvisionalAssignments
                              ? `Provisional MIDI hand split (${handAssignmentSummary.pitchFallbackCount} pitch-60 heuristic notes)`
                              : 'MIDI Hand-Assignment Provenance'}
                          </p>
                          <p className="text-[11px] opacity-85 mt-0.5">
                            {handAssignmentSummary.hasProvisionalAssignments
                              ? 'Middle-C fallback is a heuristic suggestion only — crossing lines or wide single-hand passages are preserved. Review or confirm before treating the split as authoritative.'
                              : 'Track labels, register inference, and your confirmed overrides preserve original track identity and note data.'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {handAssignmentSummary.hasProvisionalAssignments && (
                            <button
                              type="button"
                              onClick={handleConfirmSuggestedSplit}
                              className="rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-blue-700 min-h-[32px]"
                            >
                              Confirm Suggested Split
                            </button>
                          )}
                          {initialImportedBinaryPiece && (
                            <button
                              type="button"
                              onClick={handleResetHandSuggestions}
                              className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131822] px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[32px]"
                            >
                              Reset Suggestions
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="space-y-1.5">
                        {handAssignmentSummary.tracks.map((trk) => {
                          const sourceSummary = trk.sources
                            .map((s) =>
                              s === 'track-label'
                                ? 'Track Label'
                                : s === 'track-average'
                                  ? 'Register Average'
                                  : s === 'pitch-fallback'
                                    ? 'Provisional Pitch-60 Fallback'
                                    : s === 'user-override'
                                      ? 'User Confirmed'
                                      : s
                            )
                            .join(', ');
                          return (
                            <div
                              key={trk.trackKey}
                              className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-[#131822]/80 px-2.5 py-2"
                            >
                              <div className="min-w-0 text-[11px]">
                                <span className="font-semibold">{trk.trackName}</span>
                                {' · '}
                                <span className="tabular-nums">{trk.noteCount} notes</span>
                                {' · '}
                                <span className="font-mono">
                                  {midiToNoteName(trk.minMidi)}–{midiToNoteName(trk.maxMidi)}
                                </span>
                                {' · '}
                                <span>
                                  RH {trk.rightCount} / LH {trk.leftCount}
                                </span>
                                {' · '}
                                <span className="opacity-80">{sourceSummary || 'Unspecified'}</span>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                <button
                                  type="button"
                                  onClick={() => handleReassignTrackHand(trk.trackIndex, 'left')}
                                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  All LH
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleReassignTrackHand(trk.trackIndex, 'right')}
                                  className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                                >
                                  All RH
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>

                      {handAssignmentSummary.hasProvisionalAssignments && (
                        <div className="space-y-1">
                          <p className="text-[11px] font-medium opacity-90">
                            Individual note overrides ({importedBinaryPiece.notes.length}{' '}
                            {importedBinaryPiece.notes.length === 1 ? 'note' : 'notes'}):
                          </p>
                          <div
                            tabIndex={0}
                            role="region"
                            aria-label="Individual note hand overrides"
                            className="max-h-48 overflow-y-auto rounded-lg border border-amber-200/80 dark:border-amber-800/60 bg-white/80 dark:bg-[#131822]/80 divide-y divide-slate-100 dark:divide-slate-800/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
                          >
                            {importedBinaryPiece.notes.map((note, noteIndex) => (
                              <div
                                key={note.id}
                                data-note-id={note.id}
                                className="flex items-center justify-between gap-2 px-2.5 py-1.5 text-[11px]"
                              >
                                <span className="font-mono tabular-nums truncate">
                                  #{noteIndex + 1} · {midiToNoteName(note.midi)} (MIDI {note.midi}) · beat {note.startBeat.toFixed(2)}
                                  {note.sourceTrackName ? ` · ${note.sourceTrackName}` : ''}
                                </span>
                                <div className="flex items-center gap-1 shrink-0">
                                  <button
                                    type="button"
                                    aria-label={`Assign note ${noteIndex + 1} (${midiToNoteName(note.midi)}) to left hand`}
                                    aria-pressed={note.hand === 'left'}
                                    onClick={() => handleReassignSingleNoteHand(note.id, 'left')}
                                    className={`px-2 py-0.5 rounded font-medium ${
                                      note.hand === 'left'
                                        ? 'bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900'
                                        : 'border border-slate-300 dark:border-slate-700 opacity-75 hover:opacity-100'
                                    }`}
                                  >
                                    LH
                                  </button>
                                  <button
                                    type="button"
                                    aria-label={`Assign note ${noteIndex + 1} (${midiToNoteName(note.midi)}) to right hand`}
                                    aria-pressed={note.hand === 'right'}
                                    onClick={() => handleReassignSingleNoteHand(note.id, 'right')}
                                    className={`px-2 py-0.5 rounded font-medium ${
                                      note.hand === 'right'
                                        ? 'bg-blue-600 text-white'
                                        : 'border border-slate-300 dark:border-slate-700 opacity-75 hover:opacity-100'
                                    }`}
                                  >
                                    RH
                                  </button>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {importedBinaryPiece && midiDuplicateClusters.length > 0 && duplicateChoiceHandled === null && (
                <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50/70 dark:bg-amber-950/30 p-3.5 space-y-2.5 text-xs text-amber-950 dark:text-amber-200">
                  <div className="flex items-start gap-2">
                    <AlertTriangle className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
                    <div className="space-y-1.5 flex-1 min-w-0">
                      <p className="font-semibold">
                        Detected {midiDuplicateClusters.length} suspected near-simultaneous MIDI duplicate group{midiDuplicateClusters.length === 1 ? '' : 's'}
                      </p>
                      <p className="text-amber-900/90 dark:text-amber-200/90">
                        All notes are kept by default. Repeated pitches across tracks may be intentional unison doubles or layered MIDI export artifacts.
                      </p>
                      <ul className="space-y-1 text-[11px] font-mono bg-white/70 dark:bg-[#131822]/70 rounded-lg border border-amber-200 dark:border-amber-800/70 p-2 max-h-32 overflow-y-auto">
                        {midiDuplicateClusters.slice(0, 6).map((cluster, idx) => (
                          <li key={`${cluster.midi}-${idx}`} className="leading-relaxed">
                            <span className="font-semibold">{cluster.noteName}</span>
                            {' · '}
                            <span>{cluster.trackLabels.join(' / ')}</span>
                            {' · '}
                            <span>beats {cluster.startBeats.map((b) => b.toFixed(2)).join(', ')}</span>
                            {' · '}
                            <span>dur {cluster.durationsBeats.map((d) => d.toFixed(2)).join(', ')}</span>
                            {' — '}
                            <span className="font-sans">{cluster.reason}</span>
                          </li>
                        ))}
                        {midiDuplicateClusters.length > 6 && (
                          <li className="font-sans text-amber-800 dark:text-amber-300">
                            +{midiDuplicateClusters.length - 6} additional duplicate group(s)
                          </li>
                        )}
                      </ul>
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={handleKeepAllMidiNotes}
                      className="rounded-lg border border-amber-400 dark:border-amber-700 bg-white dark:bg-[#131822] px-3 py-1.5 text-xs font-medium text-amber-950 dark:text-amber-100 hover:bg-amber-100/50 dark:hover:bg-amber-900/40 min-h-[36px]"
                    >
                      Keep All Notes
                    </button>
                    <button
                      type="button"
                      onClick={handleRemoveMidiDuplicates}
                      className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700 min-h-[36px]"
                    >
                      Remove Suspected Duplicates
                    </button>
                  </div>
                </div>
              )}

              {/* Live Parsed Summary */}
              {livePreview.piece && !builderError && (
                <div className="rounded-xl border border-emerald-200 dark:border-emerald-900/50 bg-emerald-50/50 dark:bg-emerald-950/20 px-4 py-3 text-xs text-emerald-900 dark:text-emerald-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
                    <span className="font-semibold">Ready to play</span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono uppercase">{detectedFormat}</span>
                    <span aria-hidden="true">·</span>
                    <span>{livePreview.piece.notes.length} notes</span>
                    <span aria-hidden="true">·</span>
                    <span>{getTotalMeasures(livePreview.piece)} bars</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {livePreview.piece.timeSignature[0]}/{livePreview.piece.timeSignature[1]}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>{livePreview.piece.keySignature}</span>
                  </div>
                  <span className="tabular-nums font-medium">
                    {livePreview.piece.defaultTempo} BPM
                  </span>
                </div>
              )}

              {/* Playability & Ambiguity Diagnostic Banner */}
              {playabilityReport && !builderError && (playabilityReport.issues.length > 0 || playabilityReport.needsHumanReview) && (
                <div
                  className={`rounded-xl border px-3.5 py-2.5 text-xs space-y-1 ${
                    !playabilityReport.playable
                      ? 'border-rose-300 dark:border-rose-800 bg-rose-50/70 dark:bg-rose-950/25 text-rose-900 dark:text-rose-200'
                      : 'border-amber-200 dark:border-amber-800/70 bg-amber-50/60 dark:bg-amber-950/20 text-amber-900 dark:text-amber-200'
                  }`}
                >
                  <div className="font-semibold flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                    <span>
                      {!playabilityReport.playable
                        ? 'Playability heuristic warning — large hand span detected'
                        : 'Playability heuristic — review leaps or hand assignment'}
                    </span>
                  </div>
                  <p className="opacity-90">
                    {playabilityReport.issues[0]?.message}
                    {playabilityReport.issues.length > 1
                      ? ` (+${playabilityReport.issues.length - 1} more note checks)`
                      : ''}
                  </p>
                  <p className="text-[11px] opacity-80">
                    Heuristic span/leap estimate from MIDI data only; does not assess posture, hand tension, or ergonomics.
                  </p>
                </div>
              )}

              {livePreview.piece && !builderError && (
                <div className="space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      aria-expanded={showImportAnalysis}
                      onClick={() => setShowImportAnalysis((v) => !v)}
                      className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline min-h-[36px]"
                    >
                      {showImportAnalysis
                        ? 'Hide difficulty & skill estimate'
                        : 'Analyze difficulty & skills'}
                    </button>
                    <span className="text-[11px] text-slate-500 dark:text-slate-400">
                      Optional preview — save to play
                    </span>
                  </div>

                  {showImportAnalysis && importPreviewAnalysis && (
                    <CompositionAnalysisPanel
                      piece={livePreview.piece}
                      analysis={importPreviewAnalysis}
                      learnerReadiness={importPreviewReadiness}
                      learningState={learningState}
                      fromCache={false}
                      showPlayNow={false}
                      canSavePlan={false}
                      onClose={() => setShowImportAnalysis(false)}
                    />
                  )}
                </div>
              )}

              {(builderError || livePreview.error) && (
                <p className="text-xs font-medium text-rose-600 dark:text-rose-400">
                  {builderError || livePreview.error}
                </p>
              )}

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setShowBuilder(false)}
                  className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white min-h-[44px]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!livePreview.piece}
                  className="px-5 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors min-h-[44px] whitespace-nowrap shrink-0"
                >
                  Save & Practice
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Optional Dismissible Composition Analysis Dialog */}
      {inspectedAnalysisState && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={`Difficulty and skill analysis for ${inspectedAnalysisState.piece.title}`}
          onClick={(e) => {
            if (e.target === e.currentTarget) {
              setInspectedAnalysisState(null);
            }
          }}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
        >
          <div className="w-full max-w-3xl max-h-[90vh] overflow-y-auto">
            <CompositionAnalysisPanel
              piece={inspectedAnalysisState.piece}
              analysis={inspectedAnalysisState.analysis}
              learnerReadiness={inspectedLearnerReadiness}
              learningState={learningState}
              fromCache={inspectedAnalysisState.fromCache}
              showPlayNow={true}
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
          </div>
        </div>
      )}
    </div>
  );
};
