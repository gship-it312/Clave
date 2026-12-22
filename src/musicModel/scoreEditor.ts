import { midiToPitchSpelling } from './pitchSpelling';
import type { MusicNoteEvent, MusicRestEvent, UniversalMusicDocument } from './types';

export interface ScoreLoopRange {
  startBeat: number;
  endBeat: number;
}

export interface ScoreComment {
  id: string;
  atBeat: number;
  text: string;
  createdAt: string;
}

export interface ScoreMarker {
  id: string;
  atBeat: number;
  label: string;
}

export interface ScoreEditorState {
  /** Read-only viewing is always the default; mutating commands are no-ops while true. */
  readOnly: boolean;
  document: UniversalMusicDocument;
  movementIndex: number;
  selectedEventIds: string[];
  clipboard: Array<MusicNoteEvent | MusicRestEvent>;
  undoStack: UniversalMusicDocument[];
  redoStack: UniversalMusicDocument[];
  loopRange: ScoreLoopRange | null;
  comments: ScoreComment[];
  markers: ScoreMarker[];
}

const MAX_UNDO_HISTORY = 50;

export function createScoreEditorState(
  document: UniversalMusicDocument,
  options?: { readOnly?: boolean; movementIndex?: number }
): ScoreEditorState {
  return {
    readOnly: options?.readOnly ?? true,
    document,
    movementIndex: Math.max(0, Math.min(document.movements.length - 1, options?.movementIndex ?? 0)),
    selectedEventIds: [],
    clipboard: [],
    undoStack: [],
    redoStack: [],
    loopRange: null,
    comments: [],
    markers: [],
  };
}

export function setEditorReadOnly(state: ScoreEditorState, readOnly: boolean): ScoreEditorState {
  return { ...state, readOnly };
}

export function selectScoreEvents(
  state: ScoreEditorState,
  eventIds: readonly string[]
): ScoreEditorState {
  const movement = state.document.movements[state.movementIndex];
  if (!movement) return state;
  const validIds = new Set(movement.events.map((e) => e.id));
  const unique = Array.from(new Set(eventIds.filter((id) => validIds.has(id))));
  return { ...state, selectedEventIds: unique };
}

export function copySelectedEvents(state: ScoreEditorState): ScoreEditorState {
  const movement = state.document.movements[state.movementIndex];
  if (!movement || state.selectedEventIds.length === 0) return state;
  const selected = new Set(state.selectedEventIds);
  const copied = movement.events.filter((e) => selected.has(e.id)).map((e) => ({ ...e }));
  return { ...state, clipboard: copied };
}

function commitDocumentChange(
  state: ScoreEditorState,
  nextDoc: UniversalMusicDocument,
  nextSelection?: string[]
): ScoreEditorState {
  return {
    ...state,
    document: nextDoc,
    undoStack: [...state.undoStack.slice(-(MAX_UNDO_HISTORY - 1)), state.document],
    redoStack: [],
    ...(nextSelection !== undefined ? { selectedEventIds: nextSelection } : {}),
  };
}

export function pasteEventsAtBeat(
  state: ScoreEditorState,
  targetBeat: number
): ScoreEditorState {
  if (state.readOnly || state.clipboard.length === 0) return state;
  const movement = state.document.movements[state.movementIndex];
  if (!movement) return state;

  const minOnset = Math.min(...state.clipboard.map((e) => e.onsetBeat));
  const baseBeat = Math.max(0, targetBeat);
  const stamp = Date.now().toString(36);
  const pasted = state.clipboard.map((ev, idx) => ({
    ...ev,
    id: `${ev.id}-paste-${stamp}-${idx}`,
    onsetBeat: Math.round((baseBeat + (ev.onsetBeat - minOnset)) * 1000) / 1000,
    provenance: {
      origin: 'manual' as const,
      sourceFormat: 'manual' as const,
    },
  }));

  const maxEnd = Math.max(
    movement.timeline.totalBeats,
    ...pasted.map((ev) => ev.onsetBeat + ev.durationBeats)
  );
  const nextEvents = [...movement.events, ...pasted].sort(
    (a, b) => a.onsetBeat - b.onsetBeat || a.id.localeCompare(b.id)
  );

  const nextDoc: UniversalMusicDocument = {
    ...state.document,
    movements: state.document.movements.map((mov, idx) =>
      idx !== state.movementIndex
        ? mov
        : {
            ...mov,
            timeline: { ...mov.timeline, totalBeats: maxEnd },
            events: nextEvents,
          }
    ),
  };

  return commitDocumentChange(
    state,
    nextDoc,
    pasted.map((ev) => ev.id)
  );
}

export function deleteSelectedEvents(state: ScoreEditorState): ScoreEditorState {
  if (state.readOnly || state.selectedEventIds.length === 0) return state;
  const movement = state.document.movements[state.movementIndex];
  if (!movement) return state;
  const toRemove = new Set(state.selectedEventIds);
  const nextEvents = movement.events.filter((e) => !toRemove.has(e.id));
  if (nextEvents.length === movement.events.length) return state;

  const nextDoc: UniversalMusicDocument = {
    ...state.document,
    movements: state.document.movements.map((mov, idx) =>
      idx !== state.movementIndex ? mov : { ...mov, events: nextEvents }
    ),
  };
  return commitDocumentChange(state, nextDoc, []);
}

export function transposeSelectedEvents(
  state: ScoreEditorState,
  semitones: number
): ScoreEditorState {
  if (state.readOnly || semitones === 0 || state.selectedEventIds.length === 0) return state;
  const movement = state.document.movements[state.movementIndex];
  if (!movement) return state;
  const selected = new Set(state.selectedEventIds);
  const keyFifths = movement.timeline.keySignatureEvents[0]?.fifths ?? 0;
  let changed = false;

  const nextEvents = movement.events.map((ev) => {
    if (ev.kind !== 'note' || !selected.has(ev.id)) return ev;
    const nextMidi = Math.max(0, Math.min(127, Math.round(ev.soundingMidi + semitones)));
    if (nextMidi === ev.soundingMidi) return ev;
    changed = true;
    return {
      ...ev,
      soundingMidi: nextMidi,
      spelling: midiToPitchSpelling(nextMidi, {
        keyFifths,
        preferFlats: ev.preferFlats,
      }),
    };
  });

  if (!changed) return state;
  const nextDoc: UniversalMusicDocument = {
    ...state.document,
    movements: state.document.movements.map((mov, idx) =>
      idx !== state.movementIndex ? mov : { ...mov, events: nextEvents }
    ),
  };
  return commitDocumentChange(state, nextDoc);
}

export function undoScoreEdit(state: ScoreEditorState): ScoreEditorState {
  if (state.undoStack.length === 0) return state;
  const previous = state.undoStack[state.undoStack.length - 1];
  return {
    ...state,
    document: previous,
    undoStack: state.undoStack.slice(0, -1),
    redoStack: [...state.redoStack, state.document],
  };
}

export function redoScoreEdit(state: ScoreEditorState): ScoreEditorState {
  if (state.redoStack.length === 0) return state;
  const next = state.redoStack[state.redoStack.length - 1];
  return {
    ...state,
    document: next,
    undoStack: [...state.undoStack, state.document],
    redoStack: state.redoStack.slice(0, -1),
  };
}

export function setEditorLoopRange(
  state: ScoreEditorState,
  range: ScoreLoopRange | null
): ScoreEditorState {
  if (!range) return { ...state, loopRange: null };
  if (!Number.isFinite(range.startBeat) || !Number.isFinite(range.endBeat) || range.endBeat <= range.startBeat) {
    return state;
  }
  return {
    ...state,
    loopRange: {
      startBeat: Math.max(0, range.startBeat),
      endBeat: range.endBeat,
    },
  };
}

export function addScoreComment(
  state: ScoreEditorState,
  atBeat: number,
  text: string
): ScoreEditorState {
  const clean = text.trim();
  if (!clean) return state;
  const comment: ScoreComment = {
    id: `cmt-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    atBeat: Math.max(0, atBeat),
    text: clean.slice(0, 280),
    createdAt: new Date().toISOString(),
  };
  return {
    ...state,
    comments: [...state.comments, comment].sort((a, b) => a.atBeat - b.atBeat),
  };
}

export function removeScoreComment(state: ScoreEditorState, commentId: string): ScoreEditorState {
  return {
    ...state,
    comments: state.comments.filter((c) => c.id !== commentId),
  };
}

export function addScoreMarker(
  state: ScoreEditorState,
  atBeat: number,
  label: string
): ScoreEditorState {
  const clean = label.trim();
  if (!clean) return state;
  const marker: ScoreMarker = {
    id: `mrk-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    atBeat: Math.max(0, atBeat),
    label: clean.slice(0, 64),
  };
  return {
    ...state,
    markers: [...state.markers, marker].sort((a, b) => a.atBeat - b.atBeat),
  };
}

export function removeScoreMarker(state: ScoreEditorState, markerId: string): ScoreEditorState {
  return {
    ...state,
    markers: state.markers.filter((m) => m.id !== markerId),
  };
}
