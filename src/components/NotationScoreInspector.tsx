import React, { useMemo, useState } from 'react';
import { Lock, Redo2, RotateCcw, Unlock, Undo2, X } from 'lucide-react';
import {
  INSTRUMENT_PROFILES,
  NOTE_LABEL_CONVENTION_OPTIONS,
  addScoreComment,
  addScoreMarker,
  computeMusicDocumentFingerprint,
  copySelectedEvents,
  createScoreEditorState,
  deleteSelectedEvents,
  formatPitchForConvention,
  getInstrumentProfile,
  getPlayableTabPositions,
  isMidiInInstrumentRange,
  musicDocumentToPiece,
  parseKeyTonic,
  pasteEventsAtBeat,
  pieceToMusicDocument,
  redoScoreEdit,
  removeScoreComment,
  removeScoreMarker,
  selectScoreEvents,
  setEditorLoopRange,
  setEditorReadOnly,
  soundingToWrittenMidi,
  transposeSelectedEvents,
  undoScoreEdit,
  type MusicNoteEvent,
  type NoteLabelConvention,
  type ScoreEditorState,
} from '../musicModel';
import type { Piece } from '../types/music';

interface NotationScoreInspectorProps {
  piece: Piece;
  onClose: () => void;
  onSaveCopy?: (piece: Piece) => void;
}

export const NotationScoreInspector: React.FC<NotationScoreInspectorProps> = ({
  piece,
  onClose,
  onSaveCopy,
}) => {
  const [convention, setConvention] = useState<NoteLabelConvention>('letter');
  const [profileId, setProfileId] = useState<string>('piano-grand-88');
  const [editor, setEditor] = useState<ScoreEditorState>(() =>
    createScoreEditorState(pieceToMusicDocument(piece), { readOnly: true })
  );
  const [commentDraft, setCommentDraft] = useState('');
  const [markerDraft, setMarkerDraft] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  const profile = useMemo(() => getInstrumentProfile(profileId), [profileId]);
  const keyInfo = useMemo(() => parseKeyTonic(piece.keySignature), [piece.keySignature]);

  const movement = editor.document.movements[editor.movementIndex];
  const noteEvents = useMemo(
    () => (movement?.events ?? []).filter((e): e is MusicNoteEvent => e.kind === 'note'),
    [movement]
  );

  const inRangeCount = useMemo(
    () => noteEvents.filter((n) => isMidiInInstrumentRange(n.soundingMidi, profile)).length,
    [noteEvents, profile]
  );

  const semanticFingerprint = useMemo(
    () => computeMusicDocumentFingerprint(editor.document),
    [editor.document]
  );

  const selectedSet = useMemo(() => new Set(editor.selectedEventIds), [editor.selectedEventIds]);
  const displayedNotes = noteEvents.slice(0, 48);

  const handleToggleSelect = (id: string) => {
    const next = selectedSet.has(id)
      ? editor.selectedEventIds.filter((x) => x !== id)
      : [...editor.selectedEventIds, id];
    setEditor((prev) => selectScoreEvents(prev, next));
  };

  const handleSaveCopy = () => {
    if (!onSaveCopy) return;
    const basePiece = musicDocumentToPiece(editor.document);
    const copy: Piece = {
      ...basePiece,
      id: `custom-edited-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      title: `${piece.title} (Edited)`,
      category: 'custom',
      description: `Edited copy of ${piece.title}.`,
    };
    onSaveCopy(copy);
    setNotice('Saved edited copy to your Library.');
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Notation and score inspector for ${piece.title}`}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
    >
      <div className="w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-6 shadow-xl space-y-5">
        <div className="flex items-start justify-between gap-4">
          <div>
            <h2 className="text-lg font-display font-semibold text-slate-900 dark:text-slate-100">
              {piece.title} — Notation &amp; Score Inspector
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {piece.keySignature} · {piece.timeSignature[0]}/{piece.timeSignature[1]} · {piece.defaultTempo} BPM · Semantic ID{' '}
              <span className="font-mono">{semanticFingerprint}</span>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close notation inspector"
            className="p-2 rounded-lg text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 min-h-[40px] min-w-[40px] flex items-center justify-center"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Display convention & Instrument profile controls */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Display note convention (does not alter pitch or scoring)
            </span>
            <select
              aria-label="Note label convention"
              value={convention}
              onChange={(e) => setConvention(e.target.value as NoteLabelConvention)}
              className="w-full rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#0F131C] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            >
              {NOTE_LABEL_CONVENTION_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label} — {opt.description}
                </option>
              ))}
            </select>
          </label>

          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Instrument profile &amp; transposition check
            </span>
            <select
              aria-label="Instrument profile"
              value={profileId}
              onChange={(e) => setProfileId(e.target.value)}
              className="w-full rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#0F131C] px-3 py-2 text-xs text-slate-900 dark:text-slate-100"
            >
              {INSTRUMENT_PROFILES.map((p) => (
                <option key={p.profileId} value={p.profileId}>
                  {p.name}
                  {p.transpositionSemitones !== 0 ? ` (${p.transpositionSemitones > 0 ? '+' : ''}${p.transpositionSemitones} st)` : ''}
                </option>
              ))}
            </select>
          </label>
        </div>

        <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50 dark:bg-[#0F131C] px-4 py-3 text-xs text-slate-600 dark:text-slate-300 flex flex-wrap items-center justify-between gap-2">
          <span>
            Range fit: <strong className="text-slate-900 dark:text-slate-100 tabular-nums">{inRangeCount}/{noteEvents.length}</strong> notes
            {' · '}Input: {profile.inputMode}
            {' · '}Notation: {profile.notationModes.join(', ')}
          </span>
          {profile.transpositionSemitones !== 0 && (
            <span className="text-blue-700 dark:text-blue-300 font-medium">
              Written pitch shifted by {-profile.transpositionSemitones > 0 ? '+' : ''}
              {-profile.transpositionSemitones} semitones from sounding concert pitch
            </span>
          )}
        </div>

        {/* Read-only-by-default Editor Toolbar */}
        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-[#E4E7EC] dark:border-[#222938]">
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setEditor((prev) => setEditorReadOnly(prev, !prev.readOnly))}
              aria-pressed={!editor.readOnly}
              className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 font-medium min-h-[36px] ${
                editor.readOnly
                  ? 'border-[#E4E7EC] dark:border-[#222938] text-slate-700 dark:text-slate-200'
                  : 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
              }`}
            >
              {editor.readOnly ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
              {editor.readOnly ? 'Read-only (unlock to edit)' : 'Editing enabled'}
            </button>

            {!editor.readOnly && (
              <>
                <button
                  type="button"
                  disabled={editor.selectedEventIds.length === 0}
                  onClick={() => setEditor((prev) => transposeSelectedEvents(prev, -1))}
                  className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-2.5 py-1.5 disabled:opacity-40 min-h-[36px]"
                >
                  −1 st
                </button>
                <button
                  type="button"
                  disabled={editor.selectedEventIds.length === 0}
                  onClick={() => setEditor((prev) => transposeSelectedEvents(prev, 1))}
                  className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-2.5 py-1.5 disabled:opacity-40 min-h-[36px]"
                >
                  +1 st
                </button>
                <button
                  type="button"
                  disabled={editor.selectedEventIds.length === 0}
                  onClick={() => setEditor((prev) => copySelectedEvents(prev))}
                  className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-2.5 py-1.5 disabled:opacity-40 min-h-[36px]"
                >
                  Copy
                </button>
                <button
                  type="button"
                  disabled={editor.clipboard.length === 0}
                  onClick={() =>
                    setEditor((prev) =>
                      pasteEventsAtBeat(prev, prev.document.movements[prev.movementIndex].timeline.totalBeats)
                    )
                  }
                  className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-2.5 py-1.5 disabled:opacity-40 min-h-[36px]"
                >
                  Paste
                </button>
                <button
                  type="button"
                  disabled={editor.selectedEventIds.length === 0}
                  onClick={() => setEditor((prev) => deleteSelectedEvents(prev))}
                  className="rounded-lg border border-rose-200 dark:border-rose-900/60 text-rose-700 dark:text-rose-300 px-2.5 py-1.5 disabled:opacity-40 min-h-[36px]"
                >
                  Delete
                </button>
                <button
                  type="button"
                  disabled={editor.undoStack.length === 0}
                  onClick={() => setEditor((prev) => undoScoreEdit(prev))}
                  aria-label="Undo edit"
                  className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-2 disabled:opacity-40 min-h-[36px]"
                >
                  <Undo2 className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  disabled={editor.redoStack.length === 0}
                  onClick={() => setEditor((prev) => redoScoreEdit(prev))}
                  aria-label="Redo edit"
                  className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] p-2 disabled:opacity-40 min-h-[36px]"
                >
                  <Redo2 className="w-3.5 h-3.5" />
                </button>
              </>
            )}
          </div>

          <div className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() =>
                setEditor((prev) =>
                  prev.loopRange
                    ? setEditorLoopRange(prev, null)
                    : setEditorLoopRange(prev, { startBeat: 0, endBeat: Math.min(4, movement?.timeline.totalBeats ?? 4) })
                )
              }
              className="inline-flex items-center gap-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-2.5 py-1.5 min-h-[36px]"
            >
              <RotateCcw className="w-3 h-3" />
              {editor.loopRange ? `Loop ${editor.loopRange.startBeat}–${editor.loopRange.endBeat}` : 'Loop bar 1'}
            </button>
            {onSaveCopy && editor.undoStack.length > 0 && (
              <button
                type="button"
                onClick={handleSaveCopy}
                className="rounded-lg bg-blue-600 text-white px-3 py-1.5 font-medium hover:bg-blue-700 min-h-[36px]"
              >
                Save copy
              </button>
            )}
          </div>
        </div>

        {notice && (
          <p role="status" className="text-xs font-medium text-emerald-700 dark:text-emerald-300">
            {notice}
          </p>
        )}

        {/* Note table preview */}
        <div className="overflow-x-auto rounded-xl border border-[#E4E7EC] dark:border-[#222938]">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 dark:bg-[#0F131C] text-slate-500 dark:text-slate-400">
              <tr>
                <th className="px-3 py-2 font-medium">Sel</th>
                <th className="px-3 py-2 font-medium">Beat</th>
                <th className="px-3 py-2 font-medium">Display Label</th>
                <th className="px-3 py-2 font-medium">Sounding MIDI</th>
                {profile.transpositionSemitones !== 0 && (
                  <th className="px-3 py-2 font-medium">Written MIDI</th>
                )}
                <th className="px-3 py-2 font-medium">Range</th>
                {profile.supportsTab && <th className="px-3 py-2 font-medium">Tab (Str/Fret)</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E4E7EC] dark:divide-[#222938]">
              {displayedNotes.map((n) => {
                const label = formatPitchForConvention(n.spelling, convention, {
                  keyTonicPitchClass: keyInfo.pitchClass,
                  keyMode: keyInfo.mode,
                });
                const inRange = isMidiInInstrumentRange(n.soundingMidi, profile);
                const tab = profile.supportsTab ? getPlayableTabPositions(n.soundingMidi, profile)[0] : undefined;
                return (
                  <tr
                    key={n.id}
                    className={
                      selectedSet.has(n.id)
                        ? 'bg-blue-50/70 dark:bg-blue-950/30'
                        : 'hover:bg-slate-50/70 dark:hover:bg-[#19202D]'
                    }
                  >
                    <td className="px-3 py-1.5">
                      <input
                        type="checkbox"
                        checked={selectedSet.has(n.id)}
                        onChange={() => handleToggleSelect(n.id)}
                        aria-label={`Select note at beat ${n.onsetBeat}`}
                      />
                    </td>
                    <td className="px-3 py-1.5 tabular-nums">{n.onsetBeat}</td>
                    <td className="px-3 py-1.5 font-semibold text-slate-900 dark:text-slate-100">{label}</td>
                    <td className="px-3 py-1.5 tabular-nums font-mono">{n.soundingMidi}</td>
                    {profile.transpositionSemitones !== 0 && (
                      <td className="px-3 py-1.5 tabular-nums font-mono">
                        {soundingToWrittenMidi(n.soundingMidi, profile)}
                      </td>
                    )}
                    <td className="px-3 py-1.5">
                      {inRange ? (
                        <span className="text-emerald-700 dark:text-emerald-400">In range</span>
                      ) : (
                        <span className="text-amber-700 dark:text-amber-300">Out of range</span>
                      )}
                    </td>
                    {profile.supportsTab && (
                      <td className="px-3 py-1.5 font-mono">
                        {tab ? `S${tab.stringNumber} · F${tab.fret}` : '—'}
                      </td>
                    )}
                  </tr>
                );
              })}
            </tbody>
          </table>
          {noteEvents.length > displayedNotes.length && (
            <p className="px-3 py-2 text-[11px] text-slate-500 dark:text-slate-400 border-t border-[#E4E7EC] dark:border-[#222938]">
              Showing first {displayedNotes.length} of {noteEvents.length} notes.
            </p>
          )}
        </div>

        {/* Comments & markers */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={commentDraft}
                onChange={(e) => setCommentDraft(e.target.value)}
                placeholder="Add practice note (beat 0)"
                aria-label="Add score comment"
                className="flex-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#0F131C] px-2.5 py-1.5"
              />
              <button
                type="button"
                onClick={() => {
                  if (!commentDraft.trim()) return;
                  setEditor((prev) => addScoreComment(prev, 0, commentDraft));
                  setCommentDraft('');
                }}
                className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 font-medium"
              >
                Comment
              </button>
            </div>
            {editor.comments.map((c) => (
              <div key={c.id} className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                <span>Beat {c.atBeat}: {c.text}</span>
                <button
                  type="button"
                  onClick={() => setEditor((prev) => removeScoreComment(prev, c.id))}
                  className="text-slate-400 hover:text-rose-600"
                >
                  ×
                </button>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <div className="flex items-center gap-1.5">
              <input
                type="text"
                value={markerDraft}
                onChange={(e) => setMarkerDraft(e.target.value)}
                placeholder="Add marker (e.g. Chorus)"
                aria-label="Add score marker"
                className="flex-1 rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#0F131C] px-2.5 py-1.5"
              />
              <button
                type="button"
                onClick={() => {
                  if (!markerDraft.trim()) return;
                  setEditor((prev) => addScoreMarker(prev, 0, markerDraft));
                  setMarkerDraft('');
                }}
                className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] px-3 py-1.5 font-medium"
              >
                Marker
              </button>
            </div>
            {editor.markers.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-2 text-slate-600 dark:text-slate-300">
                <span>Beat {m.atBeat}: [{m.label}]</span>
                <button
                  type="button"
                  onClick={() => setEditor((prev) => removeScoreMarker(prev, m.id))}
                  className="text-slate-400 hover:text-rose-600"
                >
                  ×
                </button>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
