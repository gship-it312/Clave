import React from 'react';
import { AlertTriangle } from 'lucide-react';
import { Piece } from '../types/music';
import { midiToNoteName } from '../utils/musicTheory';
import { MidiDuplicateCluster, summarizeHandAssignment } from '../utils/scoreImporters';
import { formatHandAssignmentSources } from '../utils/repertoireLibraryHelpers';

export type HandAssignmentSummary = ReturnType<typeof summarizeHandAssignment>;

export interface RepertoireMidiReviewSectionProps {
  importedBinaryPiece: Piece;
  hasInitialBinarySnapshot: boolean;
  handAssignmentSummary: HandAssignmentSummary | null;
  midiDuplicateClusters: readonly MidiDuplicateCluster[];
  duplicateChoiceHandled: 'kept' | 'deduped' | null;
  onResetToText: () => void;
  onConfirmSuggestedSplit: () => void;
  onResetHandSuggestions: () => void;
  onReassignTrackHand: (trackIndex: number | undefined, targetHand: 'left' | 'right') => void;
  onReassignSingleNoteHand: (noteId: string, targetHand: 'left' | 'right') => void;
  onKeepAllMidiNotes: () => void;
  onRemoveMidiDuplicates: () => void;
}

export const RepertoireMidiReviewSection: React.FC<RepertoireMidiReviewSectionProps> = ({
  importedBinaryPiece,
  hasInitialBinarySnapshot,
  handAssignmentSummary,
  midiDuplicateClusters,
  duplicateChoiceHandled,
  onResetToText,
  onConfirmSuggestedSplit,
  onResetHandSuggestions,
  onReassignTrackHand,
  onReassignSingleNoteHand,
  onKeepAllMidiNotes,
  onRemoveMidiDuplicates,
}) => {
  return (
    <div className="space-y-3">
      <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0B0E14] p-4 flex items-center justify-between gap-3">
        <div className="text-xs text-slate-600 dark:text-slate-300">
          Binary MIDI track decoded locally in your browser. Adjust title, author, tempo, or hand assignments without altering MIDI pitches, timing, velocities, or tracks.
        </div>
        <button
          type="button"
          onClick={onResetToText}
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
                  onClick={onConfirmSuggestedSplit}
                  className="rounded-lg bg-blue-600 px-2.5 py-1.5 text-[11px] font-medium text-white hover:bg-blue-700 min-h-[32px]"
                >
                  Confirm Suggested Split
                </button>
              )}
              {hasInitialBinarySnapshot && (
                <button
                  type="button"
                  onClick={onResetHandSuggestions}
                  className="rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-[#131822] px-2.5 py-1.5 text-[11px] font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[32px]"
                >
                  Reset Suggestions
                </button>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            {handAssignmentSummary.tracks.map((trk) => {
              const sourceSummary = formatHandAssignmentSources(trk.sources);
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
                      onClick={() => onReassignTrackHand(trk.trackIndex, 'left')}
                      className="px-2 py-1 rounded border border-slate-300 dark:border-slate-700 text-[11px] font-medium hover:bg-slate-100 dark:hover:bg-slate-800"
                    >
                      All LH
                    </button>
                    <button
                      type="button"
                      onClick={() => onReassignTrackHand(trk.trackIndex, 'right')}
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
                        onClick={() => onReassignSingleNoteHand(note.id, 'left')}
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
                        onClick={() => onReassignSingleNoteHand(note.id, 'right')}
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

      {midiDuplicateClusters.length > 0 && duplicateChoiceHandled === null && (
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
              onClick={onKeepAllMidiNotes}
              className="rounded-lg border border-amber-400 dark:border-amber-700 bg-white dark:bg-[#131822] px-3 py-1.5 text-xs font-medium text-amber-950 dark:text-amber-100 hover:bg-amber-100/50 dark:hover:bg-amber-900/40 min-h-[36px]"
            >
              Keep All Notes
            </button>
            <button
              type="button"
              onClick={onRemoveMidiDuplicates}
              className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-amber-700 min-h-[36px]"
            >
              Remove Suspected Duplicates
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
