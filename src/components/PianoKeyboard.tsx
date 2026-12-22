import React, { useCallback, useEffect, useMemo, useRef } from 'react';
import { useActiveMidiNotes } from '../midi/activeNotesStore';
import { isBlackKey, MIDI_TO_QWERTY_HINT, midiToNoteName } from '../utils/musicTheory';

interface PianoKeyboardProps {
  startMidi: number;
  endMidi: number;
  targetMidiNotes: Set<number>;
  activeMidiNotes?: Set<number>;
  wrongMidiNotes: Set<number>;
  showKeyLabels: boolean;
  showQwertyHints: boolean;
  showTargetHighlights?: boolean;
  dockedToRoll?: boolean;
  onNoteOn: (midi: number, velocity?: number, source?: 'mouse' | 'touch' | 'midi' | 'qwerty') => void;
  onNoteOff: (midi: number, source?: 'mouse' | 'touch' | 'midi' | 'qwerty') => void;
}

export const PianoKeyboard: React.FC<PianoKeyboardProps> = React.memo(({
  startMidi,
  endMidi,
  targetMidiNotes,
  activeMidiNotes: activeMidiNotesProp,
  wrongMidiNotes,
  showKeyLabels,
  showQwertyHints,
  showTargetHighlights = true,
  dockedToRoll = false,
  onNoteOn,
  onNoteOff,
}) => {
  const liveActiveNotes = useActiveMidiNotes();
  const activeMidiNotes = activeMidiNotesProp ?? liveActiveNotes;
  const pointerActiveMap = useRef<Map<number, { midi: number; source: 'mouse' | 'touch' }>>(new Map());
  const keyboardFocusedMidiRef = useRef<number | null>(null);
  const onNoteOffRef = useRef(onNoteOff);
  onNoteOffRef.current = onNoteOff;

  const releaseAllHeldPointers = useCallback(() => {
    if (pointerActiveMap.current.size > 0) {
      for (const entry of pointerActiveMap.current.values()) {
        onNoteOffRef.current(entry.midi, entry.source);
      }
      pointerActiveMap.current.clear();
    }
    if (keyboardFocusedMidiRef.current !== null) {
      onNoteOffRef.current(keyboardFocusedMidiRef.current, 'qwerty');
      keyboardFocusedMidiRef.current = null;
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.addEventListener('blur', releaseAllHeldPointers);
    return () => {
      window.removeEventListener('blur', releaseAllHeldPointers);
      releaseAllHeldPointers();
    };
  }, [releaseAllHeldPointers]);

  const { whiteKeys, blackKeys } = useMemo(() => {
    const whites: number[] = [];
    const blacks: Array<{ midi: number; leftIndex: number }> = [];
    for (let m = startMidi; m <= endMidi; m++) {
      if (!isBlackKey(m)) {
        whites.push(m);
      } else {
        blacks.push({ midi: m, leftIndex: whites.length });
      }
    }
    return { whiteKeys: whites, blackKeys: blacks };
  }, [startMidi, endMidi]);

  const handlePointerDown = (e: React.PointerEvent, midi: number) => {
    e.preventDefault();
    e.stopPropagation();
    try {
      (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic events without active pointer capture
    }
    const source = e.pointerType === 'mouse' ? 'mouse' : 'touch';
    pointerActiveMap.current.set(e.pointerId, { midi, source });
    onNoteOn(midi, 96, source);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    e.preventDefault();
    const entry = pointerActiveMap.current.get(e.pointerId);
    if (entry !== undefined) {
      pointerActiveMap.current.delete(e.pointerId);
      onNoteOff(entry.midi, entry.source);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent, midi: number) => {
    if (e.key === 'Enter' && !e.repeat) {
      e.preventDefault();
      keyboardFocusedMidiRef.current = midi;
      onNoteOn(midi, 96, 'qwerty');
    }
  };

  const handleKeyUp = (e: React.KeyboardEvent, midi: number) => {
    if (e.key === 'Enter' && keyboardFocusedMidiRef.current === midi) {
      e.preventDefault();
      keyboardFocusedMidiRef.current = null;
      onNoteOff(midi, 'qwerty');
    }
  };

  const handleKeyBlur = (midi: number) => {
    if (keyboardFocusedMidiRef.current === midi) {
      keyboardFocusedMidiRef.current = null;
      onNoteOff(midi, 'qwerty');
    }
  };

  const whiteWidthPct = 100 / Math.max(1, whiteKeys.length);
  const blackWidthPct = whiteWidthPct * 0.62;

  return (
    <div
      className={`relative w-full select-none touch-none border border-[#E4E7EC] dark:border-[#222938] bg-[#E5E7EB] dark:bg-[#0B0E14] px-1.5 sm:px-2 pb-1.5 sm:pb-2 ${
        dockedToRoll
          ? 'rounded-b-2xl rounded-t-none border-t-0 pt-0'
          : 'rounded-2xl pt-1.5 sm:pt-2'
      }`}
      data-musical-surface="true"
      role="group"
      aria-label="Interactive Piano Keyboard"
    >
      <div className="relative w-full h-36 sm:h-44 md:h-48">
        {/* White Keys */}
        <div className="flex w-full h-full gap-[1px]">
          {whiteKeys.map((midi) => {
            const isActive = activeMidiNotes.has(midi);
            const isTarget = targetMidiNotes.has(midi);
            const showTargetCue = showTargetHighlights && isTarget;
            const isWrong = wrongMidiNotes.has(midi);
            const noteName = midiToNoteName(midi);
            const isMiddleC = midi === 60;
            const qwerty = showQwertyHints ? MIDI_TO_QWERTY_HINT[midi] : undefined;

            let bgClass =
              'bg-white hover:bg-slate-50 dark:bg-[#F3F4F6] dark:hover:bg-white text-slate-500';
            if (isWrong) {
              bgClass = 'bg-rose-200 dark:bg-rose-300 text-rose-900 translate-y-[2px]';
            } else if (isActive && isTarget) {
              bgClass = 'bg-emerald-400 dark:bg-emerald-400 text-emerald-950 translate-y-[2px]';
            } else if (isActive) {
              bgClass = 'bg-blue-400 dark:bg-blue-400 text-blue-950 translate-y-[2px]';
            } else if (showTargetCue) {
              bgClass = 'bg-blue-100 dark:bg-blue-200 text-blue-900 ring-2 ring-inset ring-blue-600';
            }

            return (
              <button
                key={midi}
                type="button"
                aria-pressed={isActive}
                onPointerDown={(e) => handlePointerDown(e, midi)}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onLostPointerCapture={handlePointerUp}
                onKeyDown={(e) => handleKeyDown(e, midi)}
                onKeyUp={(e) => handleKeyUp(e, midi)}
                onBlur={() => handleKeyBlur(midi)}
                aria-label={`Piano key ${noteName}`}
                className={`relative flex-1 min-w-0 overflow-hidden h-full rounded-b-lg border border-slate-300/80 dark:border-slate-400/50 flex flex-col justify-end items-center px-[1px] pb-2 transition-colors duration-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${bgClass}`}
              >
                {qwerty && (
                  <span className="text-[10px] font-mono font-semibold opacity-70 mb-0.5 truncate max-w-full">
                    {qwerty}
                  </span>
                )}
                {(showKeyLabels || isMiddleC || showTargetCue) && (
                  <span
                    className={`text-[9px] sm:text-[10px] font-mono tabular-nums leading-none truncate max-w-full ${
                      isMiddleC ? 'font-bold text-blue-700' : 'font-medium'
                    }`}
                  >
                    {noteName}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Black Keys */}
        {blackKeys.map(({ midi, leftIndex }) => {
          const isActive = activeMidiNotes.has(midi);
          const isTarget = targetMidiNotes.has(midi);
          const showTargetCue = showTargetHighlights && isTarget;
          const isWrong = wrongMidiNotes.has(midi);
          const noteName = midiToNoteName(midi);
          const qwerty = showQwertyHints ? MIDI_TO_QWERTY_HINT[midi] : undefined;
          const leftPct = leftIndex * whiteWidthPct - blackWidthPct / 2;

          let bgClass =
            'bg-[#161B26] hover:bg-[#1F2737] text-slate-300 border-slate-950';
          if (isWrong) {
            bgClass = 'bg-rose-600 text-white border-rose-800 translate-y-[2px]';
          } else if (isActive && isTarget) {
            bgClass = 'bg-emerald-500 text-white border-emerald-700 translate-y-[2px]';
          } else if (isActive) {
            bgClass = 'bg-blue-500 text-white border-blue-700 translate-y-[2px]';
          } else if (showTargetCue) {
            bgClass = 'bg-blue-700 text-white border-blue-400 ring-2 ring-blue-400';
          }

          return (
            <button
              key={midi}
              type="button"
              aria-pressed={isActive}
              onPointerDown={(e) => handlePointerDown(e, midi)}
              onPointerUp={handlePointerUp}
              onPointerCancel={handlePointerUp}
              onLostPointerCapture={handlePointerUp}
              onKeyDown={(e) => handleKeyDown(e, midi)}
              onKeyUp={(e) => handleKeyUp(e, midi)}
              onBlur={() => handleKeyBlur(midi)}
              aria-label={`Piano key ${noteName}`}
              style={{ left: `${leftPct}%`, width: `${blackWidthPct}%` }}
              className={`absolute top-0 h-[61%] z-20 overflow-hidden rounded-b-md border shadow-sm flex flex-col justify-end items-center pb-1.5 transition-colors duration-75 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400 ${bgClass}`}
            >
              {qwerty && (
                <span className="text-[9px] font-mono opacity-85 mb-0.5 truncate max-w-full">{qwerty}</span>
              )}
              {(showKeyLabels || showTargetCue) && (
                <span className="text-[9px] font-mono leading-none truncate max-w-full">{noteName.replace(/\d/, '')}</span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
});
