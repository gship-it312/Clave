import React from 'react';
import {
  Download,
  FileSpreadsheet,
  Play,
  Star,
  Tag,
  Trash2,
} from 'lucide-react';
import { getTotalMeasures } from '../../engine/practiceEngine';
import type { LibraryMetadata } from '../../storage/libraryMetadataStore';
import type { Piece } from '../../types/music';
import { downloadBinaryBlob, exportTextFile } from '../../utils/downloadBackup';
import {
  toSafeFilename,
  type LibraryDuplicateInfo,
  type PieceBestStats,
} from '../../utils/repertoireLibraryHelpers';
import {
  exportPieceAsCsv,
  exportPieceAsJson,
  exportPieceAsMidi,
  exportPieceAsMusicXml,
  summarizeHandAssignment,
} from '../../utils/scoreImporters';

export interface RepertoirePieceCardProps {
  piece: Piece;
  isActive: boolean;
  isFavorite: boolean;
  pieceTags: string[];
  duplicateInfo?: LibraryDuplicateInfo;
  isOrganizing: boolean;
  tagDraft: string;
  activeTag: string | null;
  collections: LibraryMetadata['collections'];
  stats?: PieceBestStats;
  onToggleFavorite: () => void;
  onToggleOrganize: () => void;
  onDeleteCustomPiece: (pieceId: string) => void;
  onSelectTag: (tag: string | null) => void;
  onChangeTagDraft: (value: string) => void;
  onAddTag: () => void;
  onRemoveTag: (tag: string) => void;
  onToggleCollection: (collectionId: string) => void;
  onPlayNow: () => void;
  onAnalyze: () => void;
  onInspectScore: () => void;
  onReviewHands: () => void;
  onSetExportNotice: (notice: string | null) => void;
}

export const RepertoirePieceCard: React.FC<RepertoirePieceCardProps> = ({
  piece,
  isActive,
  isFavorite,
  pieceTags,
  duplicateInfo,
  isOrganizing,
  tagDraft,
  activeTag,
  collections,
  stats,
  onToggleFavorite,
  onToggleOrganize,
  onDeleteCustomPiece,
  onSelectTag,
  onChangeTagDraft,
  onAddTag,
  onRemoveTag,
  onToggleCollection,
  onPlayNow,
  onAnalyze,
  onInspectScore,
  onReviewHands,
  onSetExportNotice,
}) => {
  const measures = getTotalMeasures(piece);

  return (
    <div
      className={`flex flex-col justify-between rounded-2xl border p-5 transition-colors ${
        isActive
          ? 'border-blue-600 dark:border-blue-500 bg-blue-50/40 dark:bg-blue-950/20'
          : 'border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] hover:border-slate-300 dark:hover:border-slate-700'
      }`}
    >
      <div>
        <div className="flex items-start justify-between gap-2">
          <h2 className="text-base font-display font-semibold text-slate-900 dark:text-slate-100 leading-snug">
            {piece.title}
          </h2>
          <div className="flex items-center shrink-0 -mr-2 -mt-1">
            <button
              type="button"
              onClick={onToggleFavorite}
              aria-label={isFavorite ? `Remove ${piece.title} from favorites` : `Favorite ${piece.title}`}
              aria-pressed={isFavorite}
              className="p-2 text-slate-400 hover:text-amber-500 rounded-lg min-h-[40px] min-w-[36px] flex items-center justify-center"
            >
              <Star className={`w-4 h-4 ${isFavorite ? 'fill-amber-500 text-amber-500' : ''}`} />
            </button>
            <button
              type="button"
              onClick={onToggleOrganize}
              aria-label={`Manage tags and collections for ${piece.title}`}
              aria-expanded={isOrganizing}
              className="p-2 text-slate-400 hover:text-blue-600 dark:hover:text-blue-400 rounded-lg min-h-[40px] min-w-[36px] flex items-center justify-center"
            >
              <Tag className="w-3.5 h-3.5" />
            </button>
            {piece.category === 'custom' && (
              <button
                type="button"
                onClick={() => onDeleteCustomPiece(piece.id)}
                aria-label={`Delete ${piece.title}`}
                className="p-2 text-slate-400 hover:text-rose-600 dark:hover:text-rose-400 rounded-lg min-h-[40px] min-w-[36px] flex items-center justify-center"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )}
          </div>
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

        {(pieceTags.length > 0 || duplicateInfo) && (
          <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
            {pieceTags.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => onSelectTag(activeTag === t ? null : t)}
                className="text-blue-600 dark:text-blue-400 hover:underline"
              >
                #{t}
              </button>
            ))}
            {duplicateInfo && (
              <span
                className="text-amber-700 dark:text-amber-300 font-medium"
                title={`Matches content of: ${duplicateInfo.otherTitles.join(', ')}`}
              >
                Duplicate notes ({duplicateInfo.otherPieceIds.length})
              </span>
            )}
          </div>
        )}

        {isOrganizing && (
          <div className="mt-3 rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0F131C] p-3 space-y-2.5 text-xs">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={tagDraft}
                onChange={(e) => onChangeTagDraft(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    onAddTag();
                  }
                }}
                placeholder="Add tag (e.g. warmup)"
                aria-label={`Add tag for ${piece.title}`}
                maxLength={28}
                className="flex-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] px-2.5 py-1.5 text-xs text-slate-900 dark:text-slate-100"
              />
              <button
                type="button"
                onClick={onAddTag}
                className="rounded-lg bg-blue-600 text-white px-2.5 py-1.5 font-medium hover:bg-blue-700"
              >
                Add
              </button>
            </div>
            {pieceTags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {pieceTags.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => onRemoveTag(t)}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-600 dark:text-slate-300 hover:text-rose-600"
                    title={`Remove #${t}`}
                  >
                    #{t} ×
                  </button>
                ))}
              </div>
            )}
            {collections.length > 0 && (
              <div className="space-y-1 pt-1 border-t border-[#E4E7EC] dark:border-[#222938]">
                <p className="text-[11px] text-slate-500 dark:text-slate-400">Collections</p>
                {collections.map((c) => {
                  const checked = c.pieceIds.includes(piece.id);
                  return (
                    <label key={c.id} className="flex items-center gap-2 text-slate-700 dark:text-slate-200">
                      <input
                        type="checkbox"
                        checked={checked}
                        onChange={() => onToggleCollection(c.id)}
                      />
                      <span>{c.name}</span>
                    </label>
                  );
                })}
              </div>
            )}
          </div>
        )}

        <p className="mt-3 text-sm text-slate-600 dark:text-slate-300 leading-relaxed line-clamp-2">
          {piece.description}
        </p>
      </div>

      <div className="mt-5 pt-4 border-t border-[#E4E7EC] dark:border-[#222938] flex flex-wrap items-center justify-between gap-2 min-w-0">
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

        <div className="flex flex-wrap items-center gap-1.5 min-w-0">
          <button
            type="button"
            onClick={onPlayNow}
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
            onClick={onAnalyze}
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
              onSetExportNotice(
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

          <button
            type="button"
            onClick={async () => {
              const result = await exportTextFile(
                `${toSafeFilename(piece.title)}.musicxml`,
                exportPieceAsMusicXml(piece),
                'application/vnd.recordare.musicxml+xml;charset=utf-8'
              );
              onSetExportNotice(
                !result.ok && !result.cancelled
                  ? result.error || 'Failed to export MusicXML file.'
                  : null
              );
            }}
            title="Export MusicXML score"
            aria-label={`Export ${piece.title} as MusicXML`}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            XML
          </button>

          <button
            type="button"
            onClick={() => {
              try {
                downloadBinaryBlob(
                  `${toSafeFilename(piece.title)}.mid`,
                  exportPieceAsMidi(piece),
                  'audio/midi'
                );
                onSetExportNotice(null);
              } catch (err) {
                onSetExportNotice(
                  err instanceof Error ? err.message : 'Failed to export MIDI file.'
                );
              }
            }}
            title="Export Standard MIDI file"
            aria-label={`Export ${piece.title} as MIDI`}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            MIDI
          </button>

          <button
            type="button"
            onClick={onInspectScore}
            title="Inspect notation conventions, instrument profiles, and score"
            aria-label={`Inspect notation for ${piece.title}`}
            className="inline-flex items-center gap-1 rounded-lg px-2.5 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 min-h-[40px]"
          >
            Score
          </button>

          {piece.category === 'custom' && (
            <>
              {summarizeHandAssignment(piece).hasProvisionalAssignments && (
                <button
                  type="button"
                  onClick={onReviewHands}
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
                  onSetExportNotice(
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
};
