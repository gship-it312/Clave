import React, { useEffect, useMemo, useRef } from 'react';
import { NoteEvent, NoteJudgment, Piece, PracticeHandFilter } from '../types/music';
import { getBeatsPerMeasure, getStaffDiatonicInfo, midiToNoteName } from '../utils/musicTheory';

interface BeatSheetViewProps {
  piece: Piece;
  currentBeat: number;
  handFilter: PracticeHandFilter;
  judgments: Record<string, NoteJudgment>;
  onSelectBeat?: (beat: number) => void;
}

interface BeatRow {
  beat: number;
  measure: number;
  beatInMeasure: number;
  rhNotes: NoteEvent[];
  lhNotes: NoteEvent[];
  durationBeats: number;
}

function getStaffPositionLabel(midi: number, hand: 'right' | 'left', preferFlats: boolean): string {
  const { diatonicFromC4 } = getStaffDiatonicInfo(midi, preferFlats);
  if (hand === 'right') {
    const trebleLines: Record<number, string> = { 2: 'Line 1', 4: 'Line 2', 6: 'Line 3', 8: 'Line 4', 10: 'Line 5' };
    const trebleSpaces: Record<number, string> = { 3: 'Space 1', 5: 'Space 2', 7: 'Space 3', 9: 'Space 4' };
    if (diatonicFromC4 === 0) return 'Middle C';
    return trebleLines[diatonicFromC4] || trebleSpaces[diatonicFromC4] || (diatonicFromC4 > 10 ? 'Above Staff' : 'Ledger');
  }
  const bassLines: Record<number, string> = { [-10]: 'Line 1', [-8]: 'Line 2', [-6]: 'Line 3', [-4]: 'Line 4', [-2]: 'Line 5' };
  const bassSpaces: Record<number, string> = { [-9]: 'Space 1', [-7]: 'Space 2', [-5]: 'Space 3', [-3]: 'Space 4' };
  if (diatonicFromC4 === 0) return 'Middle C';
  return bassLines[diatonicFromC4] || bassSpaces[diatonicFromC4] || (diatonicFromC4 < -10 ? 'Below Staff' : 'Ledger');
}

export const BeatSheetView: React.FC<BeatSheetViewProps> = React.memo(({
  piece,
  currentBeat,
  handFilter,
  judgments,
  onSelectBeat,
}) => {
  const preferFlats = piece.sharpsOrFlats < 0;
  const beatsPerMeasure = getBeatsPerMeasure(piece.timeSignature);
  const activeRowRef = useRef<HTMLTableRowElement | null>(null);

  const rows = useMemo<BeatRow[]>(() => {
    const byBeat = new Map<number, NoteEvent[]>();
    for (const n of piece.notes) {
      const q = Math.round(n.startBeat * 1000) / 1000;
      const list = byBeat.get(q) || [];
      list.push(n);
      byBeat.set(q, list);
    }

    const sortedBeats = Array.from(byBeat.keys()).sort((a, b) => a - b);
    return sortedBeats.map((beat) => {
      const notes = byBeat.get(beat)!;
      const rhNotes = notes.filter((n) => n.hand === 'right').sort((a, b) => a.midi - b.midi);
      const lhNotes = notes.filter((n) => n.hand === 'left').sort((a, b) => a.midi - b.midi);
      const measure = Math.floor(beat / beatsPerMeasure) + 1;
      const beatInMeasure = Math.round(((beat % beatsPerMeasure) + 1) * 100) / 100;
      const minDur = Math.min(...notes.map((n) => n.durationBeats));
      return { beat, measure, beatInMeasure, rhNotes, lhNotes, durationBeats: minDur };
    });
  }, [piece.notes, beatsPerMeasure]);

  const activeBeatIndex = useMemo(() => {
    let bestIdx = 0;
    let bestDist = Infinity;
    rows.forEach((r, idx) => {
      const d = Math.abs(r.beat - currentBeat);
      if (d < bestDist) {
        bestDist = d;
        bestIdx = idx;
      }
    });
    return bestIdx;
  }, [rows, currentBeat]);

  useEffect(() => {
    const prefersReducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    activeRowRef.current?.scrollIntoView({
      block: 'nearest',
      behavior: prefersReducedMotion ? 'auto' : 'smooth',
    });
  }, [activeBeatIndex]);

  const formatNoteList = (notes: NoteEvent[], enabled: boolean) => {
    if (notes.length === 0) return '—';
    return notes
      .map((n) => {
        const name = midiToNoteName(n.midi, n.preferFlats ?? preferFlats);
        return n.finger && enabled ? `${name} (f${n.finger})` : name;
      })
      .join(' + ');
  };

  return (
    <div
      data-musical-surface="true"
      className="rounded-2xl border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#131822] overflow-hidden"
    >
      <div className="px-4 py-2.5 border-b border-[#E4E7EC] dark:border-[#222938] flex flex-wrap items-center justify-between gap-2 text-xs">
        <span className="font-medium text-slate-800 dark:text-slate-100">
          Beat Sheet · Measure-by-Measure Reading Grid
        </span>
        <span className="text-slate-500 dark:text-slate-400">
          Click any row to jump the playhead to that beat
        </span>
      </div>

      <div className="max-h-[300px] sm:max-h-[340px] overflow-y-auto">
        <table className="w-full text-left border-collapse">
          <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-[#0E131C] border-b border-[#E4E7EC] dark:border-[#222938] text-[11px] font-medium text-slate-500 dark:text-slate-400">
            <tr>
              <th className="py-2.5 px-3 sm:px-4 w-20">Bar · Beat</th>
              <th className="py-2.5 px-3 sm:px-4">Right Hand (Treble)</th>
              <th className="py-2.5 px-3 sm:px-4 hidden sm:table-cell">Staff Position</th>
              <th className="py-2.5 px-3 sm:px-4">Left Hand (Bass)</th>
              <th className="py-2.5 px-3 sm:px-4 text-right">Beats</th>
              <th className="py-2.5 px-3 sm:px-4 text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E4E7EC] dark:divide-[#222938] text-xs">
            {rows.map((row, idx) => {
              const isCurrent = idx === activeBeatIndex;
              const activeNotes = [...row.rhNotes, ...row.lhNotes].filter(
                (n) => handFilter === 'both' || n.hand === handFilter
              );
              const rowJudgments = activeNotes.map((n) => judgments[n.id] || 'pending');
              let statusText = 'Pending';
              let statusClass = 'text-slate-400 dark:text-slate-500';
              if (activeNotes.length === 0) {
                statusText = 'Rest';
              } else if (rowJudgments.every((j) => j === 'perfect')) {
                statusText = 'Hit';
                statusClass = 'text-emerald-600 dark:text-emerald-400 font-semibold';
              } else if (rowJudgments.some((j) => j === 'miss')) {
                statusText = 'Miss';
                statusClass = 'text-rose-600 dark:text-rose-400 font-semibold';
              } else if (rowJudgments.some((j) => j === 'early' || j === 'late')) {
                statusText = 'Timing';
                statusClass = 'text-amber-600 dark:text-amber-400 font-semibold';
              } else if (isCurrent) {
                statusText = 'Due';
                statusClass = 'text-blue-600 dark:text-blue-400 font-semibold';
              }

              const staffPos =
                row.rhNotes.length > 0
                  ? getStaffPositionLabel(row.rhNotes[0].midi, 'right', row.rhNotes[0].preferFlats ?? preferFlats)
                  : row.lhNotes.length > 0
                    ? getStaffPositionLabel(row.lhNotes[0].midi, 'left', row.lhNotes[0].preferFlats ?? preferFlats)
                    : '—';

              return (
                <tr
                  key={row.beat}
                  ref={isCurrent ? activeRowRef : null}
                  tabIndex={0}
                  aria-current={isCurrent ? 'step' : undefined}
                  aria-label={`Bar ${row.measure}, beat ${row.beatInMeasure}: Right hand ${formatNoteList(row.rhNotes, false)}, Left hand ${formatNoteList(row.lhNotes, false)}`}
                  onClick={() => onSelectBeat?.(row.beat)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      onSelectBeat?.(row.beat);
                    }
                  }}
                  className={`cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-500 ${
                    isCurrent
                      ? 'bg-blue-50/80 dark:bg-blue-950/35'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-800/30'
                  }`}
                >
                  <td className="py-2.5 px-3 sm:px-4 font-mono tabular-nums text-slate-700 dark:text-slate-300 whitespace-nowrap">
                    {row.measure}.{row.beatInMeasure}
                  </td>
                  <td
                    className={`py-2.5 px-3 sm:px-4 font-mono font-medium ${
                      handFilter === 'left'
                        ? 'text-slate-400 dark:text-slate-600'
                        : 'text-blue-700 dark:text-blue-300'
                    }`}
                  >
                    {formatNoteList(row.rhNotes, handFilter !== 'left')}
                  </td>
                  <td className="py-2.5 px-3 sm:px-4 text-slate-500 dark:text-slate-400 hidden sm:table-cell">
                    {staffPos}
                  </td>
                  <td
                    className={`py-2.5 px-3 sm:px-4 font-mono font-medium ${
                      handFilter === 'right'
                        ? 'text-slate-400 dark:text-slate-600'
                        : 'text-teal-700 dark:text-teal-300'
                    }`}
                  >
                    {formatNoteList(row.lhNotes, handFilter !== 'right')}
                  </td>
                  <td className="py-2.5 px-3 sm:px-4 text-right font-mono tabular-nums text-slate-600 dark:text-slate-400">
                    {row.durationBeats}
                  </td>
                  <td className={`py-2.5 px-3 sm:px-4 text-right font-mono ${statusClass}`}>
                    {statusText}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
});
