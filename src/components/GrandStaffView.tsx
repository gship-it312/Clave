import React, { useMemo } from 'react';
import { useActiveMidiNotes } from '../midi/activeNotesStore';
import { NoteEvent, NoteJudgment, Piece, PracticeHandFilter } from '../types/music';
import { getBeatsPerMeasure, getStaffDiatonicInfo, midiToNoteName } from '../utils/musicTheory';

interface GrandStaffViewProps {
  piece: Piece;
  currentBeat: number;
  handFilter: PracticeHandFilter;
  judgments: Record<string, NoteJudgment>;
  activeMidiNotes?: Set<number>;
  showNoteNames: boolean;
  showFingerings: boolean;
  loopRange: [number, number] | null;
}

// Staff vertical layout constants (SVG units)
const SVG_HEIGHT = 236;
const TREBLE_TOP = 44; // F5 line
const LINE_GAP = 11; // distance between staff lines (half-step diatonic = 5.5)
const HALF_STEP = LINE_GAP / 2;
const BASS_TOP = 142; // A3 line
// C4 sits 1 ledger step below Treble bottom line (E4 = TREBLE_TOP + 4*LINE_GAP = 88 -> C4 = 99)
// And 1 ledger step above Bass top line (A3 = BASS_TOP = 142 -> C4 = 131)
const TREBLE_E4_Y = TREBLE_TOP + 4 * LINE_GAP; // diatonicFromC4 = +2
const BASS_A3_Y = BASS_TOP; // diatonicFromC4 = -2
export const STAFF_PX_PER_BEAT = 72;
export const STAFF_NOTE_X_OFFSET = 16;

export interface PreparedStaffNote {
  note: NoteEvent;
  x: number;
  y: number;
  ledgers: number[];
  diatonicFromC4: number;
  accidental: '#' | 'b' | '';
  stemUp: boolean;
  isHalfOrWhole: boolean;
  isWhole: boolean;
  noteLabel: string;
}

export function getNoteY(diatonicFromC4: number, hand: 'right' | 'left'): number {
  if (hand === 'right') {
    return TREBLE_E4_Y - (diatonicFromC4 - 2) * HALF_STEP;
  }
  return BASS_A3_Y - (diatonicFromC4 + 2) * HALF_STEP;
}

export function getLedgerYs(diatonicFromC4: number, hand: 'right' | 'left'): number[] {
  const ledgers: number[] = [];
  if (hand === 'right') {
    if (diatonicFromC4 <= 0) {
      for (let d = 0; d >= diatonicFromC4; d -= 2) {
        ledgers.push(getNoteY(d, 'right'));
      }
    } else if (diatonicFromC4 >= 12) {
      for (let d = 12; d <= diatonicFromC4; d += 2) {
        ledgers.push(getNoteY(d, 'right'));
      }
    }
  } else {
    if (diatonicFromC4 >= 0) {
      for (let d = 0; d <= diatonicFromC4; d += 2) {
        ledgers.push(getNoteY(d, 'left'));
      }
    } else if (diatonicFromC4 <= -12) {
      for (let d = -12; d >= diatonicFromC4; d -= 2) {
        ledgers.push(getNoteY(d, 'left'));
      }
    }
  }
  return ledgers;
}

export function computeStaffScrollWindow(params: {
  currentBeat: number;
  leftMargin: number;
  totalBeats: number;
  viewportBeats?: number;
}): {
  playheadX: number;
  scrollOffset: number;
  minVisibleBeat: number;
  maxVisibleBeat: number;
} {
  const { currentBeat, leftMargin, totalBeats, viewportBeats = 20 } = params;
  const playheadX = leftMargin + currentBeat * STAFF_PX_PER_BEAT + STAFF_NOTE_X_OFFSET;
  const scrollOffset = Math.max(0, playheadX - 240);
  const minVisibleBeat = Math.max(0, (scrollOffset - leftMargin) / STAFF_PX_PER_BEAT - 6);
  const maxVisibleBeat = Math.min(totalBeats + 2, minVisibleBeat + viewportBeats + 12);
  return { playheadX, scrollOffset, minVisibleBeat, maxVisibleBeat };
}

export const GrandStaffView: React.FC<GrandStaffViewProps> = React.memo(({
  piece,
  currentBeat,
  handFilter,
  judgments,
  activeMidiNotes: activeMidiNotesProp,
  showNoteNames,
  showFingerings,
  loopRange,
}) => {
  const liveActiveNotes = useActiveMidiNotes();
  const activeMidiNotes = activeMidiNotesProp ?? liveActiveNotes;
  const preferFlats = piece.sharpsOrFlats < 0;
  const beatsPerMeasure = getBeatsPerMeasure(piece.timeSignature);
  const keySigCount = Math.min(7, Math.abs(piece.sharpsOrFlats));
  const keySigGlyph = piece.sharpsOrFlats >= 0 ? '♯' : '♭';
  const railWidth = keySigCount > 0 ? 82 + keySigCount * 9 : 82;

  const leftMargin = 88 + keySigCount * 9;
  const totalMeasures = Math.max(1, Math.ceil(piece.totalBeats / beatsPerMeasure));
  const contentWidth = Math.max(680, leftMargin + piece.totalBeats * STAFF_PX_PER_BEAT + 80);

  const { playheadX, scrollOffset, minVisibleBeat, maxVisibleBeat } = computeStaffScrollWindow({
    currentBeat,
    leftMargin,
    totalBeats: piece.totalBeats,
  });

  // Standard sharp/flat diatonic positions from C4
  const sharpTrebleSteps = [10, 7, 11, 8, 5, 9, 6]; // F5, C5, G5, D5, A4, E5, B4
  const sharpBassSteps = [-4, -7, -3, -6, -9, -5, -8]; // F3, C3, G3, D3, A2, E3, B2
  const flatTrebleSteps = [6, 9, 5, 8, 4, 7, 3]; // B4, E5, A4, D5, G4, C5, F4
  const flatBassSteps = [-8, -5, -9, -6, -10, -7, -11]; // B2, E3, A2, D3, G2, C3, F2

  const measureMarkers = useMemo(() => {
    const arr: Array<{ num: number; beat: number; x: number }> = [];
    for (let m = 0; m <= totalMeasures; m++) {
      arr.push({
        num: m + 1,
        beat: m * beatsPerMeasure,
        x: leftMargin + m * beatsPerMeasure * STAFF_PX_PER_BEAT,
      });
    }
    return arr;
  }, [totalMeasures, beatsPerMeasure, leftMargin]);

  // Precompute static geometric staff layout once per piece/key/margin change
  const preparedNotes = useMemo<PreparedStaffNote[]>(() => {
    const baseEntries = piece.notes.map((note) => {
      const baseX = leftMargin + note.startBeat * STAFF_PX_PER_BEAT + STAFF_NOTE_X_OFFSET;
      const notePreferFlats = note.preferFlats ?? preferFlats;
      const { diatonicFromC4, accidental } = getStaffDiatonicInfo(note.midi, notePreferFlats);
      return { note, baseX, diatonicFromC4, accidental, notePreferFlats };
    });

    // Displace upper noteheads of simultaneous diatonic seconds (+11px) for harmonic legibility
    const shiftedNoteIds = new Set<string>();
    const chordGroups = new Map<string, typeof baseEntries>();
    for (const entry of baseEntries) {
      const key = `${entry.note.hand}:${Math.round(entry.note.startBeat * 1000)}`;
      const list = chordGroups.get(key) ?? [];
      list.push(entry);
      chordGroups.set(key, list);
    }
    for (const group of chordGroups.values()) {
      if (group.length < 2) continue;
      group.sort((a, b) => a.diatonicFromC4 - b.diatonicFromC4);
      let prevShifted = false;
      for (let i = 1; i < group.length; i++) {
        if (group[i].diatonicFromC4 - group[i - 1].diatonicFromC4 <= 1 && !prevShifted) {
          shiftedNoteIds.add(group[i].note.id);
          prevShifted = true;
        } else {
          prevShifted = false;
        }
      }
    }

    return baseEntries.map(({ note, baseX, diatonicFromC4, accidental, notePreferFlats }) => {
      const x = shiftedNoteIds.has(note.id) ? baseX + 11 : baseX;
      const y = getNoteY(diatonicFromC4, note.hand);
      const ledgers = getLedgerYs(diatonicFromC4, note.hand);
      const stemUp = note.hand === 'right' ? diatonicFromC4 < 6 : diatonicFromC4 < -6;
      const isHalfOrWhole = note.durationBeats >= 2;
      const isWhole = note.durationBeats >= 4;
      const noteLabel = midiToNoteName(note.midi, notePreferFlats);
      return {
        note,
        x,
        y,
        ledgers,
        diatonicFromC4,
        accidental,
        stemUp,
        isHalfOrWhole,
        isWhole,
        noteLabel,
      };
    });
  }, [piece.notes, leftMargin, preferFlats]);

  const visibleMeasureMarkers = useMemo(
    () =>
      measureMarkers.filter(
        (m) => m.beat >= minVisibleBeat - beatsPerMeasure && m.beat <= maxVisibleBeat + beatsPerMeasure
      ),
    [measureMarkers, minVisibleBeat, maxVisibleBeat, beatsPerMeasure]
  );

  const visibleNotes = useMemo(
    () =>
      preparedNotes.filter(
        ({ note }) =>
          note.startBeat + note.durationBeats >= minVisibleBeat &&
          note.startBeat <= maxVisibleBeat
      ),
    [preparedNotes, minVisibleBeat, maxVisibleBeat]
  );

  return (
    <div
      data-musical-surface="true"
      className="relative w-full overflow-hidden rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822]"
      role="region"
      aria-label={`Grand staff notation for ${piece.title}`}
    >
      {/* Fixed Left Clef, Key Signature & Time Signature Rail */}
      <div
        className="pointer-events-none absolute inset-y-0 left-0 z-10 border-r border-[#E4E7EC]/80 dark:border-[#222938]/80 bg-white/95 dark:bg-[#131822]/95 backdrop-blur-sm"
        style={{ width: `${railWidth}px` }}
      >
        <svg width={railWidth} height={SVG_HEIGHT} className="block" aria-hidden="true">
          {/* Staff brace */}
          <path
            d={`M 14 ${TREBLE_TOP} C 6 ${TREBLE_TOP + 30}, 16 ${TREBLE_TOP + 62}, 8 ${TREBLE_TOP + 72} C 16 ${TREBLE_TOP + 82}, 6 ${BASS_TOP + 14}, 14 ${BASS_TOP + 4 * LINE_GAP}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            className="text-slate-400 dark:text-slate-500"
          />
          <line
            x1="20"
            y1={TREBLE_TOP}
            x2="20"
            y2={BASS_TOP + 4 * LINE_GAP}
            stroke="currentColor"
            strokeWidth="1.5"
            className="text-slate-300 dark:text-slate-700"
          />
          {/* Treble Clef glyph */}
          <text
            x="26"
            y={TREBLE_TOP + 39}
            fontSize="44"
            className="fill-slate-800 dark:fill-slate-200 select-none"
            style={{ fontFamily: 'serif' }}
          >
            𝄞
          </text>
          {/* Bass Clef glyph */}
          <text
            x="26"
            y={BASS_TOP + 34}
            fontSize="36"
            className="fill-slate-800 dark:fill-slate-200 select-none"
            style={{ fontFamily: 'serif' }}
          >
            𝄢
          </text>
          {/* Key Signature Accidentals */}
          {Array.from({ length: keySigCount }).map((_, idx) => {
            const kx = 54 + idx * 9;
            const tStep = piece.sharpsOrFlats > 0 ? sharpTrebleSteps[idx] : flatTrebleSteps[idx];
            const bStep = piece.sharpsOrFlats > 0 ? sharpBassSteps[idx] : flatBassSteps[idx];
            return (
              <g key={`ks-${idx}`} className="fill-slate-700 dark:fill-slate-300 select-none" fontSize="13">
                <text x={kx} y={getNoteY(tStep, 'right') + 4}>{keySigGlyph}</text>
                <text x={kx} y={getNoteY(bStep, 'left') + 4}>{keySigGlyph}</text>
              </g>
            );
          })}
          {/* Time Signature */}
          <g className="fill-slate-700 dark:fill-slate-300 font-display font-semibold text-sm">
            <text x={railWidth - 18} y={TREBLE_TOP + 18} textAnchor="middle">
              {piece.timeSignature[0]}
            </text>
            <text x={railWidth - 18} y={TREBLE_TOP + 38} textAnchor="middle">
              {piece.timeSignature[1]}
            </text>
            <text x={railWidth - 18} y={BASS_TOP + 18} textAnchor="middle">
              {piece.timeSignature[0]}
            </text>
            <text x={railWidth - 18} y={BASS_TOP + 38} textAnchor="middle">
              {piece.timeSignature[1]}
            </text>
          </g>
        </svg>
      </div>

      {/* Scrolling Staff Canvas (transform synced directly without CSS lag) */}
      <div className="w-full overflow-x-auto scrollbar-thin">
        <div
          style={{
            width: `${contentWidth}px`,
            transform: `translate3d(-${scrollOffset}px, 0, 0)`,
          }}
        >
          <svg width={contentWidth} height={SVG_HEIGHT} className="block" aria-hidden="true">
            {/* Optional Loop Range Highlight */}
            {loopRange && (
              <rect
                x={leftMargin + (loopRange[0] - 1) * beatsPerMeasure * STAFF_PX_PER_BEAT}
                y={12}
                width={(loopRange[1] - loopRange[0] + 1) * beatsPerMeasure * STAFF_PX_PER_BEAT}
                height={SVG_HEIGHT - 24}
                rx={6}
                className="fill-blue-500/[0.06] dark:fill-blue-400/[0.08]"
              />
            )}

            {/* Subtle Middle C Landmark Dashed Line */}
            <line
              x1={0}
              y1={(TREBLE_TOP + 4 * LINE_GAP + BASS_TOP) / 2}
              x2={contentWidth}
              y2={(TREBLE_TOP + 4 * LINE_GAP + BASS_TOP) / 2}
              stroke="currentColor"
              strokeWidth="1"
              strokeDasharray="4 6"
              className="text-slate-200/70 dark:text-slate-800/70"
            />

            {/* Treble 5 lines */}
            {[0, 1, 2, 3, 4].map((i) => (
              <line
                key={`t-${i}`}
                x1={0}
                y1={TREBLE_TOP + i * LINE_GAP}
                x2={contentWidth}
                y2={TREBLE_TOP + i * LINE_GAP}
                stroke="currentColor"
                strokeWidth="1"
                className="text-slate-200 dark:text-slate-700/80"
              />
            ))}

            {/* Bass 5 lines */}
            {[0, 1, 2, 3, 4].map((i) => (
              <line
                key={`b-${i}`}
                x1={0}
                y1={BASS_TOP + i * LINE_GAP}
                x2={contentWidth}
                y2={BASS_TOP + i * LINE_GAP}
                stroke="currentColor"
                strokeWidth="1"
                className="text-slate-200 dark:text-slate-700/80"
              />
            ))}

            {/* Window-culled Measure Barlines & Numbers */}
            {visibleMeasureMarkers.map((m) => (
              <g key={`m-${m.num}`}>
                <line
                  x1={m.x}
                  y1={TREBLE_TOP}
                  x2={m.x}
                  y2={BASS_TOP + 4 * LINE_GAP}
                  stroke="currentColor"
                  strokeWidth="1"
                  className="text-slate-300 dark:text-slate-700"
                />
                {m.num <= totalMeasures && (
                  <text
                    x={m.x + 5}
                    y={24}
                    fontSize="10"
                    className="fill-slate-400 dark:fill-slate-500 font-mono tabular-nums"
                  >
                    {m.num}
                  </text>
                )}
              </g>
            ))}

            {/* Active Playhead Line */}
            <line
              x1={playheadX}
              y1={16}
              x2={playheadX}
              y2={SVG_HEIGHT - 16}
              stroke="currentColor"
              strokeWidth="2"
              className="text-blue-600 dark:text-blue-400"
            />
            <polygon
              points={`${playheadX - 5},14 ${playheadX + 5},14 ${playheadX},21`}
              className="fill-blue-600 dark:fill-blue-400"
            />

            {/* Window-culled Notes */}
            {visibleNotes.map(({ note, x, y, ledgers, accidental, stemUp, isHalfOrWhole, isWhole, noteLabel }) => {
              const isHandActive = handFilter === 'both' || handFilter === note.hand;
              const isCurrent = Math.abs(note.startBeat - currentBeat) < 0.12;
              const isPressed = activeMidiNotes.has(note.midi);
              const judgment = judgments[note.id] || 'pending';

              let fillClass = 'fill-slate-800 dark:fill-slate-200';
              let strokeClass = 'stroke-slate-800 dark:stroke-slate-200';

              if (!isHandActive) {
                fillClass = 'fill-slate-300 dark:fill-slate-700';
                strokeClass = 'stroke-slate-300 dark:stroke-slate-700';
              } else if (judgment === 'perfect') {
                fillClass = 'fill-emerald-600 dark:fill-emerald-400';
                strokeClass = 'stroke-emerald-600 dark:stroke-emerald-400';
              } else if (judgment === 'early' || judgment === 'late') {
                fillClass = 'fill-amber-600 dark:fill-amber-400';
                strokeClass = 'stroke-amber-600 dark:stroke-amber-400';
              } else if (judgment === 'miss') {
                fillClass = 'fill-rose-600 dark:fill-rose-400';
                strokeClass = 'stroke-rose-600 dark:stroke-rose-400';
              } else if (isCurrent) {
                fillClass = 'fill-blue-600 dark:fill-blue-400';
                strokeClass = 'stroke-blue-600 dark:stroke-blue-400';
              }

              return (
                <g key={note.id} opacity={isHandActive ? 1 : 0.45}>
                  {/* Ledger lines */}
                  {ledgers.map((ly, idx) => (
                    <line
                      key={idx}
                      x1={x - 10}
                      y1={ly}
                      x2={x + 10}
                      y2={ly}
                      stroke="currentColor"
                      strokeWidth="1.2"
                      className="text-slate-400 dark:text-slate-600"
                    />
                  ))}

                  {/* Target halo when currently due */}
                  {isCurrent && isHandActive && (
                    <circle
                      cx={x}
                      cy={y}
                      r={10}
                      className={
                        isPressed
                          ? 'fill-emerald-500/20 stroke-emerald-500'
                          : 'fill-blue-500/15 stroke-blue-500/70'
                      }
                      strokeWidth="1.5"
                    />
                  )}

                  {/* Accidental */}
                  {accidental && (
                    <text
                      x={x - 14}
                      y={y + 4}
                      fontSize="13"
                      fontWeight="600"
                      className={`${fillClass} select-none`}
                    >
                      {accidental === '#' ? '♯' : '♭'}
                    </text>
                  )}

                  {/* Stem */}
                  {!isWhole && (
                    <line
                      x1={stemUp ? x + 5.2 : x - 5.2}
                      y1={y}
                      x2={stemUp ? x + 5.2 : x - 5.2}
                      y2={stemUp ? y - 28 : y + 28}
                      strokeWidth="1.5"
                      className={strokeClass}
                    />
                  )}

                  {/* Notehead */}
                  <ellipse
                    cx={x}
                    cy={y}
                    rx={6.2}
                    ry={4.6}
                    transform={`rotate(-18 ${x} ${y})`}
                    strokeWidth="1.8"
                    className={
                      isHalfOrWhole
                        ? `fill-white dark:fill-[#131822] ${strokeClass}`
                        : `${fillClass} stroke-transparent`
                    }
                  />

                  {/* Duration ribbon for sustained notes */}
                  {note.durationBeats > 0.75 && isHandActive && (
                    <line
                      x1={x + 9}
                      y1={y}
                      x2={x + Math.max(12, note.durationBeats * STAFF_PX_PER_BEAT - 14)}
                      y2={y}
                      strokeWidth="2"
                      strokeDasharray="3 3"
                      className="stroke-slate-300 dark:stroke-slate-700"
                    />
                  )}

                  {/* Optional Note Name */}
                  {showNoteNames && isHandActive && (
                    <text
                      x={x}
                      y={note.hand === 'right' ? y - 10 : y + 17}
                      textAnchor="middle"
                      fontSize="9.5"
                      className="fill-slate-600 dark:fill-slate-400 font-mono font-medium select-none"
                    >
                      {noteLabel}
                    </text>
                  )}

                  {/* Optional Finger Number */}
                  {showFingerings && note.finger && isHandActive && (
                    <text
                      x={x}
                      y={note.hand === 'right' ? y + 16 : y - 11}
                      textAnchor="middle"
                      fontSize="9.5"
                      className="fill-blue-700 dark:fill-blue-300 font-mono font-semibold select-none"
                    >
                      {note.finger}
                    </text>
                  )}
                </g>
              );
            })}
          </svg>
        </div>
      </div>
    </div>
  );
});
