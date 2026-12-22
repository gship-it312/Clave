import React, { useEffect, useMemo, useState } from 'react';
import { Music2, Volume2 } from 'lucide-react';
import type { NoteInputSource } from '../../learning/activeNoteInput';
import type { LessonSection } from '../../learning/curriculumTypes';
import type { Piece } from '../../types/music';
import { getBeatsPerMeasure } from '../../utils/musicTheory';
import { GrandStaffView } from '../GrandStaffView';
import { PianoKeyboard } from '../PianoKeyboard';
import { RhythmNotationView } from '../RhythmNotationView';
import { EMPTY_SET } from './lessonSectionConstants';

export type VisualAudioSectionType = Extract<LessonSection, { kind: 'visual-audio-demo' }>;

export const VisualAudioDemoSection: React.FC<{
  lessonId: string;
  section: VisualAudioSectionType;
  activeMidiNotes?: Set<number>;
  playingAudioId: string | null;
  onPlayAudio: (audioId: string, notes: number[], asChord?: boolean) => void;
  onTriggerNoteOn: (midi: number, velocity?: number, source?: NoteInputSource) => void;
  onTriggerNoteOff: (midi: number) => void;
  showInstructionalKeyHighlights?: boolean;
}> = ({
  lessonId,
  section,
  activeMidiNotes,
  playingAudioId,
  onPlayAudio,
  onTriggerNoteOn,
  onTriggerNoteOff,
  showInstructionalKeyHighlights = true,
}) => {
  const visual = section.visual;
  const [localVisualHighlightOverride, setLocalVisualHighlightOverride] = useState<boolean | null>(
    null
  );
  useEffect(() => {
    setLocalVisualHighlightOverride(null);
  }, [section.id, showInstructionalKeyHighlights]);
  const defaultVisualHighlights =
    visual?.highlightMode === 'challenge-suppressed' ? false : showInstructionalKeyHighlights;
  const effectiveVisualHighlights = localVisualHighlightOverride ?? defaultVisualHighlights;
  const staffPiece: Piece | null = useMemo(() => {
    if (!visual || (visual.kind !== 'staff' && visual.kind !== 'staff-and-keyboard')) return null;
    const notes = visual.notes ?? [];
    const maxEnd = notes.reduce((max, n) => Math.max(max, n.startBeat + n.durationBeats), 4);
    const ts: [number, number] = visual.timeSignature ?? [4, 4];
    const beatsPerBar = getBeatsPerMeasure(ts);
    const totalBeats = Math.max(beatsPerBar, Math.ceil(maxEnd / beatsPerBar) * beatsPerBar);
    return {
      id: `${lessonId}-${section.id}-preview`,
      title: section.title,
      composer: 'Clave Demo',
      category: 'etude',
      difficulty: 'Foundational',
      keySignature: 'C Major',
      sharpsOrFlats: visual.sharpsOrFlats ?? 0,
      timeSignature: ts,
      defaultTempo: 72,
      totalBeats,
      notes,
      description: section.description,
    };
  }, [lessonId, section.id, section.title, section.description, visual]);

  const highlightSet = useMemo(
    () => new Set(visual?.highlightMidis ?? []),
    [visual?.highlightMidis]
  );

  return (
    <section className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <div className="flex items-center gap-2 text-xs font-mono text-slate-400 dark:text-slate-500">
            <Music2 className="w-3.5 h-3.5" aria-hidden="true" />
            VISUAL &amp; AUDIO DEMONSTRATION
          </div>
          <h2 className="mt-1 text-base font-display font-semibold text-slate-900 dark:text-slate-100">
            {section.title}
          </h2>
        </div>
        {section.audioNotes && section.audioNotes.length > 0 && (
          <button
            type="button"
            onClick={() =>
              onPlayAudio(`${section.id}-main`, section.audioNotes!, section.audioAsChord)
            }
            className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 min-h-[40px] ${
              playingAudioId === `${section.id}-main`
                ? 'bg-blue-600 text-white'
                : 'border border-[#E4E7EC] dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
            {playingAudioId === `${section.id}-main`
              ? 'Playing...'
              : section.audioLabel ?? 'Hear Demonstration'}
          </button>
        )}
      </div>

      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">
        {section.description}
      </p>

      {staffPiece && (
        <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] p-3 overflow-x-auto">
          <GrandStaffView
            piece={staffPiece}
            currentBeat={0}
            handFilter={
              visual?.clef === 'treble' ? 'right' : visual?.clef === 'bass' ? 'left' : 'both'
            }
            judgments={{}}
            activeMidiNotes={activeMidiNotes}
            showNoteNames
            showFingerings
            loopRange={null}
          />
        </div>
      )}

      {visual?.kind === 'rhythm' && visual.rhythmEvents && visual.timeSignature && (
        <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] p-3 overflow-x-auto">
          <RhythmNotationView
            timeSignature={visual.timeSignature}
            beatsPerMeasure={getBeatsPerMeasure(visual.timeSignature)}
            events={visual.rhythmEvents}
            showLabels
            showBeatCounts
            compact
          />
        </div>
      )}

      {(visual?.kind === 'keyboard' || visual?.kind === 'staff-and-keyboard') && (
        <div className="space-y-2">
          {highlightSet.size > 0 && (
            <div className="flex justify-end">
              <button
                type="button"
                aria-pressed={effectiveVisualHighlights}
                onClick={() => setLocalVisualHighlightOverride(!effectiveVisualHighlights)}
                className={`rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors ${
                  effectiveVisualHighlights
                    ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300'
                    : 'border-[#E4E7EC] dark:border-[#222938] text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                Key Hints {effectiveVisualHighlights ? 'On' : 'Off'}
              </button>
            </div>
          )}
          <div className="rounded-xl border border-[#E4E7EC] dark:border-[#222938] bg-slate-50/70 dark:bg-[#0B0E14] p-3 overflow-x-auto">
            <PianoKeyboard
              startMidi={visual.startMidi ?? 48}
              endMidi={visual.endMidi ?? 72}
              targetMidiNotes={highlightSet}
              showTargetHighlights={effectiveVisualHighlights}
              activeMidiNotes={activeMidiNotes}
              wrongMidiNotes={EMPTY_SET}
              showKeyLabels
              showQwertyHints={false}
              onNoteOn={onTriggerNoteOn}
              onNoteOff={onTriggerNoteOff}
            />
          </div>
        </div>
      )}

      {visual?.caption && (
        <p className="text-xs text-slate-500 dark:text-slate-400">{visual.caption}</p>
      )}

      {section.comparison && (
        <div className="pt-3 border-t border-[#E4E7EC] dark:border-[#222938] space-y-2.5">
          {section.comparison.prompt && (
            <p className="text-xs font-medium text-slate-700 dark:text-slate-300">
              A / B Ear Comparison: {section.comparison.prompt}
            </p>
          )}
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() =>
                onPlayAudio(
                  `${section.id}-cmpA`,
                  section.comparison!.notesA,
                  section.comparison!.asChordA
                )
              }
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium min-h-[40px] transition-colors ${
                playingAudioId === `${section.id}-cmpA`
                  ? 'bg-blue-600 text-white'
                  : 'border border-[#E4E7EC] dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              Play A: {section.comparison.labelA}
            </button>
            <button
              type="button"
              onClick={() =>
                onPlayAudio(
                  `${section.id}-cmpB`,
                  section.comparison!.notesB,
                  section.comparison!.asChordB
                )
              }
              className={`inline-flex items-center gap-1.5 rounded-lg px-3.5 py-2 text-xs font-medium min-h-[40px] transition-colors ${
                playingAudioId === `${section.id}-cmpB`
                  ? 'bg-blue-600 text-white'
                  : 'border border-[#E4E7EC] dark:border-[#222938] text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Volume2 className="w-3.5 h-3.5" aria-hidden="true" />
              Play B: {section.comparison.labelB}
            </button>
          </div>
        </div>
      )}
    </section>
  );
};
