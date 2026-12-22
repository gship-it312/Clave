import React from 'react';
import { AlertTriangle, Download, FileUp, Upload, X } from 'lucide-react';
import type {
  CompositionAnalysis,
  LearnerReadinessReport,
} from '../../compositionIntelligence/types';
import { getTotalMeasures } from '../../engine/practiceEngine';
import type { PlayabilityValidationResult } from '../../learning/playabilityValidator';
import type { PersistedLearningState } from '../../learning/skillTracker';
import type { Piece } from '../../types/music';
import { exportTextFile } from '../../utils/downloadBackup';
import { IMPORT_FORMAT_LABELS } from '../../utils/repertoireLibraryHelpers';
import {
  SAMPLE_CSV_TEMPLATE,
  type ImportFormat,
  type ImportWarning,
  type MidiDuplicateCluster,
} from '../../utils/scoreImporters';
import { CompositionAnalysisPanel } from '../CompositionAnalysisPanel';
import {
  RepertoireMidiReviewSection,
  type HandAssignmentSummary,
} from '../RepertoireMidiReviewSection';

export interface RepertoireImportModalProps {
  saveLabel: string;
  analyzeLabel: string;
  isDragging: boolean;
  loadedFileName: string | null;
  fileInputRef: React.RefObject<HTMLInputElement | null>;
  customTitle: string;
  customComposer: string;
  customTempo: string;
  customText: string;
  formatChoice: Exclude<ImportFormat, 'midi'>;
  importedBinaryPiece: Piece | null;
  hasInitialBinarySnapshot: boolean;
  handAssignmentSummary: HandAssignmentSummary | null;
  midiDuplicateClusters: MidiDuplicateCluster[];
  duplicateChoiceHandled: 'kept' | 'deduped' | null;
  detectedFormat: ImportFormat;
  livePreview: {
    piece: Piece | null;
    error: string | null;
    warnings: ImportWarning[];
  };
  playabilityReport: PlayabilityValidationResult | null;
  activeImportWarnings: ImportWarning[];
  builderError: string | null;
  showImportAnalysis: boolean;
  importPreviewAnalysis: CompositionAnalysis | null;
  importPreviewReadiness: LearnerReadinessReport | null;
  learningState?: PersistedLearningState;
  onClose: () => void;
  onSubmit: (e: React.FormEvent) => void;
  onSetDragging: (dragging: boolean) => void;
  onFileLoad: (file: File) => void;
  onSetExportNotice: (notice: string | null) => void;
  onChangeCustomTitle: (value: string) => void;
  onChangeCustomComposer: (value: string) => void;
  onChangeCustomTempo: (value: string) => void;
  onChangeCustomText: (value: string) => void;
  onChangeFormatChoice: (value: Exclude<ImportFormat, 'midi'>) => void;
  onApplyTemplate: (kind: 'csv' | 'abc' | 'sequence') => void;
  onResetToText: () => void;
  onConfirmSuggestedSplit: () => void;
  onResetHandSuggestions: () => void;
  onReassignTrackHand: (trackIndex: number | undefined, targetHand: 'left' | 'right') => void;
  onReassignSingleNoteHand: (noteId: string, targetHand: 'left' | 'right') => void;
  onKeepAllMidiNotes: () => void;
  onRemoveMidiDuplicates: () => void;
  onToggleImportAnalysis: () => void;
}

export const RepertoireImportModal: React.FC<RepertoireImportModalProps> = ({
  saveLabel,
  analyzeLabel,
  isDragging,
  loadedFileName,
  fileInputRef,
  customTitle,
  customComposer,
  customTempo,
  customText,
  formatChoice,
  importedBinaryPiece,
  hasInitialBinarySnapshot,
  handAssignmentSummary,
  midiDuplicateClusters,
  duplicateChoiceHandled,
  detectedFormat,
  livePreview,
  playabilityReport,
  activeImportWarnings,
  builderError,
  showImportAnalysis,
  importPreviewAnalysis,
  importPreviewReadiness,
  learningState,
  onClose,
  onSubmit,
  onSetDragging,
  onFileLoad,
  onSetExportNotice,
  onChangeCustomTitle,
  onChangeCustomComposer,
  onChangeCustomTempo,
  onChangeCustomText,
  onChangeFormatChoice,
  onApplyTemplate,
  onResetToText,
  onConfirmSuggestedSplit,
  onResetHandSuggestions,
  onReassignTrackHand,
  onReassignSingleNoteHand,
  onKeepAllMidiNotes,
  onRemoveMidiDuplicates,
  onToggleImportAnalysis,
}) => {
  return (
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
            onClick={onClose}
            aria-label="Close importer"
            className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[40px] min-w-[40px] flex items-center justify-center shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="mt-4 space-y-4">
          {/* Drag & Drop File Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              onSetDragging(true);
            }}
            onDragLeave={() => onSetDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              onSetDragging(false);
              const file = e.dataTransfer.files?.[0];
              if (file) onFileLoad(file);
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
                if (file) onFileLoad(file);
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
                    onSetExportNotice(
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
                onChange={(e) => onChangeCustomTitle(e.target.value)}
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
                onChange={(e) => onChangeCustomComposer(e.target.value)}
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
                onChange={(e) => onChangeCustomTempo(e.target.value)}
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
                      onChangeFormatChoice(e.target.value as Exclude<ImportFormat, 'midi'>)
                    }
                    aria-label="Sheet text format"
                    className="text-xs rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] text-slate-700 dark:text-slate-200 px-2 py-1 min-h-[32px]"
                  >
                    {Object.entries(IMPORT_FORMAT_LABELS).map(([id, label]) => (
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
                    onClick={() => onApplyTemplate('csv')}
                    className="px-2 py-1 rounded text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 font-medium"
                  >
                    CSV Sheet
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyTemplate('abc')}
                    className="px-2 py-1 rounded text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 font-medium"
                  >
                    ABC
                  </button>
                  <button
                    type="button"
                    onClick={() => onApplyTemplate('sequence')}
                    className="px-2 py-1 rounded text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-950/30 font-medium"
                  >
                    Sequence
                  </button>
                </div>
              </div>

              <textarea
                rows={8}
                value={customText}
                onChange={(e) => onChangeCustomText(e.target.value)}
                spellCheck={false}
                className="w-full px-3.5 py-2.5 text-xs sm:text-sm font-mono rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-blue-500 leading-relaxed"
              />
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                Spreadsheets use <code className="font-mono">measure,beat,hand,note,duration,finger</code> (join chords with <code className="font-mono">+</code>). Edit in Excel, Google Sheets, or MuseScore and drop here.
              </p>
            </div>
          ) : (
            <RepertoireMidiReviewSection
              importedBinaryPiece={importedBinaryPiece}
              hasInitialBinarySnapshot={hasInitialBinarySnapshot}
              handAssignmentSummary={handAssignmentSummary}
              midiDuplicateClusters={midiDuplicateClusters}
              duplicateChoiceHandled={duplicateChoiceHandled}
              onResetToText={onResetToText}
              onConfirmSuggestedSplit={onConfirmSuggestedSplit}
              onResetHandSuggestions={onResetHandSuggestions}
              onReassignTrackHand={onReassignTrackHand}
              onReassignSingleNoteHand={onReassignSingleNoteHand}
              onKeepAllMidiNotes={onKeepAllMidiNotes}
              onRemoveMidiDuplicates={onRemoveMidiDuplicates}
            />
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

          {livePreview.piece && !builderError && activeImportWarnings.length > 0 && (
            <div
              role="status"
              className="rounded-lg border border-amber-200 dark:border-amber-900/60 bg-amber-50/70 dark:bg-amber-950/20 px-3 py-2.5 space-y-1"
            >
              <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-800 dark:text-amber-300">
                Import notes &amp; warnings ({activeImportWarnings.length})
              </p>
              <ul className="space-y-0.5 text-xs text-amber-900 dark:text-amber-200 list-disc pl-4">
                {activeImportWarnings.map((w, idx) => (
                  <li key={`${w.code}-${idx}`}>{w.message}</li>
                ))}
              </ul>
            </div>
          )}

          {livePreview.piece && !builderError && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  aria-expanded={showImportAnalysis}
                  onClick={onToggleImportAnalysis}
                  className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline min-h-[36px]"
                >
                  {showImportAnalysis
                    ? 'Hide difficulty & skill estimate'
                    : analyzeLabel}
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
                  onClose={onToggleImportAnalysis}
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
              onClick={onClose}
              className="px-4 py-2 text-sm font-medium text-slate-600 dark:text-slate-300 hover:text-slate-900 dark:hover:text-white min-h-[44px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!livePreview.piece}
              className="px-5 py-2 text-sm font-medium rounded-lg bg-blue-600 text-white hover:bg-blue-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors min-h-[44px] whitespace-nowrap shrink-0"
            >
              {saveLabel}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
