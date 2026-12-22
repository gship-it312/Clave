import type { TwoHandTexturePattern } from '../../exerciseTypes';
import { FingerNumber, buildPitchSpelling } from '../../musicalContracts';
import type { KeyHandPosition, PositionedKeyNote } from './keyHandPositions';

export interface DraftHandEvent {
  midi: number;
  finger: FingerNumber;
  startBeat: number;
  durationBeats: number;
  role: 'melody' | 'accompaniment' | 'unison';
}

export function buildRhMelodyBar(params: {
  rhScaleNotes: readonly PositionedKeyNote[];
  beatsPerMeasure: number;
  durations: readonly number[];
  startIdx: number;
  endIdx?: number;
  rngPick: <T>(items: readonly T[]) => T;
}): DraftHandEvent[] {
  const { rhScaleNotes, durations, startIdx, endIdx, rngPick } = params;
  const events: DraftHandEvent[] = [];
  let cursor = 0;
  let currentIdx = Math.max(0, Math.min(rhScaleNotes.length - 1, startIdx));

  for (let i = 0; i < durations.length; i++) {
    const dur = durations[i];
    if (i === 0) {
      const note = rhScaleNotes[currentIdx];
      events.push({
        midi: note.midi,
        finger: note.finger,
        startBeat: cursor,
        durationBeats: dur,
        role: 'melody',
      });
      cursor += dur;
      continue;
    }

    if (i === durations.length - 1 && endIdx !== undefined) {
      const diff = endIdx - currentIdx;
      const targetIdx =
        Math.abs(diff) <= 2 ? endIdx : currentIdx + Math.sign(diff) * 2;
      currentIdx = Math.max(0, Math.min(rhScaleNotes.length - 1, targetIdx));
    } else {
      const candidates = [currentIdx - 1, currentIdx + 1, currentIdx - 2, currentIdx + 2].filter(
        (idx) => idx >= 0 && idx < rhScaleNotes.length && idx !== currentIdx
      );
      const stepwise = candidates.filter((idx) => Math.abs(idx - currentIdx) === 1);
      currentIdx =
        stepwise.length > 0 && rngPick([true, true, false])
          ? rngPick(stepwise)
          : candidates.length > 0
            ? rngPick(candidates)
            : currentIdx;
    }

    const note = rhScaleNotes[currentIdx];
    events.push({
      midi: note.midi,
      finger: note.finger,
      startBeat: Math.round(cursor * 1000) / 1000,
      durationBeats: dur,
      role: 'melody',
    });
    cursor += dur;
  }

  return events;
}

export function buildStageEvents(params: {
  pattern: TwoHandTexturePattern;
  keyPos: KeyHandPosition;
  beatsPerMeasure: number;
  bars: number;
  rngPick: <T>(items: readonly T[]) => T;
}): {
  rhDraft: DraftHandEvent[];
  lhDraft: DraftHandEvent[];
} {
  const { pattern, keyPos, beatsPerMeasure, bars, rngPick } = params;
  const rhDraft: DraftHandEvent[] = [];
  const lhDraft: DraftHandEvent[] = [];
  const isThreeFour = beatsPerMeasure === 3;
  const rhTonicIdx = keyPos.rhTonicScaleIndex;
  const lhTonicIdx = keyPos.lhTonicScaleIndex;
  const { tonic, third, fifth } = keyPos.lhTriad;

  if (pattern === 'alternating-hands') {
    for (let bar = 0; bar < bars; bar++) {
      const barOffset = bar * beatsPerMeasure;
      const durations = isThreeFour
        ? rngPick([
            [1, 1, 1],
            [2, 1],
          ])
        : rngPick([
            [1, 1, 2],
            [1, 1, 1, 1],
          ]);

      if (bars === 1) {
        const half = Math.floor(beatsPerMeasure / 2) || 1;
        const rest = beatsPerMeasure - half;
        const rhTonic = keyPos.rhScaleNotes[rhTonicIdx];
        rhDraft.push({
          midi: rhTonic.midi,
          finger: rhTonic.finger,
          startBeat: 0,
          durationBeats: half,
          role: 'melody',
        });
        lhDraft.push({
          midi: tonic.midi,
          finger: tonic.finger,
          startBeat: half,
          durationBeats: rest,
          role: 'accompaniment',
        });
        break;
      }

      if (bar % 2 === 0) {
        const barRh = buildRhMelodyBar({
          rhScaleNotes: keyPos.rhScaleNotes,
          beatsPerMeasure,
          durations,
          startIdx: rhTonicIdx,
          endIdx: Math.min(keyPos.rhScaleNotes.length - 1, rhTonicIdx + 2),
          rngPick,
        });
        for (const ev of barRh) {
          rhDraft.push({ ...ev, startBeat: barOffset + ev.startBeat });
        }
      } else {
        // Left-hand answering phrase in bass clef over validated diatonic position
        let cursor = 0;
        let idx = lhTonicIdx;
        for (let i = 0; i < durations.length; i++) {
          const dur = durations[i];
          if (i === durations.length - 1) {
            idx = lhTonicIdx;
          } else if (i > 0) {
            const stepOptions = [idx - 1, idx + 1].filter(
              (c) => c >= 0 && c < keyPos.lhScaleNotes.length
            );
            idx = stepOptions.length > 0 ? rngPick(stepOptions) : idx;
          }
          const note = keyPos.lhScaleNotes[idx];
          lhDraft.push({
            midi: note.midi,
            finger: note.finger,
            startBeat: barOffset + cursor,
            durationBeats: dur,
            role: 'accompaniment',
          });
          cursor += dur;
        }
      }
    }
    return { rhDraft, lhDraft };
  }

  if (pattern === 'simultaneous-anchors') {
    const contraryMode = rngPick([true, false]);
    const rhSteps =
      rhTonicIdx === 0
        ? [0, 1, 2]
        : [rhTonicIdx, Math.max(0, rhTonicIdx - 1), Math.max(0, rhTonicIdx - 2)];
    const lhParallelSteps =
      lhTonicIdx === 0
        ? [0, 1, 2]
        : [lhTonicIdx, Math.max(0, lhTonicIdx - 1), Math.max(0, lhTonicIdx - 2)];
    const lhContrarySteps =
      lhTonicIdx === 0
        ? [0, Math.min(keyPos.lhScaleNotes.length - 1, 4), Math.min(keyPos.lhScaleNotes.length - 1, 3)]
        : [lhTonicIdx, Math.min(keyPos.lhScaleNotes.length - 1, lhTonicIdx + 1), Math.max(0, lhTonicIdx - 1)];

    for (let bar = 0; bar < bars; bar++) {
      const barOffset = bar * beatsPerMeasure;
      const durations = isThreeFour
        ? rngPick([
            [1, 1, 1],
            [2, 1],
          ])
        : rngPick([
            [2, 2],
            [1, 1, 2],
          ]);

      let cursor = 0;
      for (let i = 0; i < durations.length; i++) {
        const dur = durations[i];
        const isLast = bar === bars - 1 && i === durations.length - 1;
        const stepSlot = isLast ? 0 : (i + bar) % 3;

        const rhIdx = isLast ? rhTonicIdx : rhSteps[stepSlot];
        const lhIdx = isLast
          ? lhTonicIdx
          : contraryMode
            ? lhContrarySteps[stepSlot]
            : lhParallelSteps[stepSlot];

        const rhNote = keyPos.rhScaleNotes[rhIdx];
        const lhNote = keyPos.lhScaleNotes[lhIdx];
        rhDraft.push({
          midi: rhNote.midi,
          finger: rhNote.finger,
          startBeat: barOffset + cursor,
          durationBeats: dur,
          role: 'unison',
        });
        lhDraft.push({
          midi: lhNote.midi,
          finger: lhNote.finger,
          startBeat: barOffset + cursor,
          durationBeats: dur,
          role: 'unison',
        });
        cursor += dur;
      }
    }
    return { rhDraft, lhDraft };
  }

  if (pattern === 'repeated-bass-accompaniment') {
    for (let bar = 0; bar < bars; bar++) {
      const barOffset = bar * beatsPerMeasure;
      const isFinalBar = bar === bars - 1;
      const rhDurations = isThreeFour
        ? isFinalBar
          ? [2, 1]
          : rngPick([
              [1, 1, 1],
              [2, 1],
            ])
        : isFinalBar
          ? [1, 1, 2]
          : rngPick([
              [1, 1, 2],
              [1, 1, 1, 1],
            ]);

      const barRh = buildRhMelodyBar({
        rhScaleNotes: keyPos.rhScaleNotes,
        beatsPerMeasure,
        durations: rhDurations,
        startIdx: bar === 0 ? rhTonicIdx : Math.min(keyPos.rhScaleNotes.length - 1, rhTonicIdx + 1),
        endIdx: isFinalBar ? rhTonicIdx : undefined,
        rngPick,
      });
      for (const ev of barRh) {
        rhDraft.push({ ...ev, startBeat: barOffset + ev.startBeat });
      }

      const bassNote = bar % 2 === 1 && !isFinalBar ? fifth : tonic;
      for (let beat = 0; beat < beatsPerMeasure; beat++) {
        lhDraft.push({
          midi: bassNote.midi,
          finger: bassNote.finger,
          startBeat: barOffset + beat,
          durationBeats: 1,
          role: 'accompaniment',
        });
      }
    }
    return { rhDraft, lhDraft };
  }

  if (pattern === 'sustained-bass-melody') {
    for (let bar = 0; bar < bars; bar++) {
      const barOffset = bar * beatsPerMeasure;
      const isFinalBar = bar === bars - 1;
      const rhDurations = isThreeFour
        ? isFinalBar
          ? [1, 2]
          : rngPick([
              [1, 1, 1],
              [2, 1],
            ])
        : isFinalBar
          ? [1, 1, 2]
          : rngPick([
              [1, 1, 1, 1],
              [1, 1, 2],
              [2, 1, 1],
            ]);

      const barRh = buildRhMelodyBar({
        rhScaleNotes: keyPos.rhScaleNotes,
        beatsPerMeasure,
        durations: rhDurations,
        startIdx: bar === 0 ? rhTonicIdx : Math.min(keyPos.rhScaleNotes.length - 1, rhTonicIdx + 2),
        endIdx: isFinalBar ? rhTonicIdx : undefined,
        rngPick,
      });
      for (const ev of barRh) {
        rhDraft.push({ ...ev, startBeat: barOffset + ev.startBeat });
      }

      if (isThreeFour) {
        const bassNote = bar % 2 === 1 && !isFinalBar ? fifth : tonic;
        lhDraft.push({
          midi: bassNote.midi,
          finger: bassNote.finger,
          startBeat: barOffset,
          durationBeats: 3,
          role: 'accompaniment',
        });
      } else if (rngPick([true, false])) {
        const bassNote = bar % 2 === 1 && !isFinalBar ? fifth : tonic;
        lhDraft.push({
          midi: bassNote.midi,
          finger: bassNote.finger,
          startBeat: barOffset,
          durationBeats: 4,
          role: 'accompaniment',
        });
      } else {
        const firstNote = tonic;
        const secondNote = isFinalBar ? tonic : fifth;
        lhDraft.push({
          midi: firstNote.midi,
          finger: firstNote.finger,
          startBeat: barOffset,
          durationBeats: 2,
          role: 'accompaniment',
        });
        lhDraft.push({
          midi: secondNote.midi,
          finger: secondNote.finger,
          startBeat: barOffset + 2,
          durationBeats: 2,
          role: 'accompaniment',
        });
      }
    }
    return { rhDraft, lhDraft };
  }

  if (pattern === 'patterned-bass-melody') {
    const useBrokenTriad = !isThreeFour && rngPick([true, false]);
    for (let bar = 0; bar < bars; bar++) {
      const barOffset = bar * beatsPerMeasure;
      const isFinalBar = bar === bars - 1;
      const rhDurations = isThreeFour
        ? isFinalBar
          ? [3]
          : rngPick([
              [2, 1],
              [1, 2],
            ])
        : isFinalBar
          ? [2, 2]
          : rngPick([
              [2, 2],
              [1, 1, 2],
            ]);

      const barRh = buildRhMelodyBar({
        rhScaleNotes: keyPos.rhScaleNotes,
        beatsPerMeasure,
        durations: rhDurations,
        startIdx: bar === 0 ? rhTonicIdx : Math.min(keyPos.rhScaleNotes.length - 1, rhTonicIdx + 2),
        endIdx: isFinalBar ? rhTonicIdx : undefined,
        rngPick,
      });
      for (const ev of barRh) {
        rhDraft.push({ ...ev, startBeat: barOffset + ev.startBeat });
      }

      if (isThreeFour) {
        const bassNotes = isFinalBar ? [tonic, fifth, tonic] : [tonic, fifth, fifth];
        for (let beat = 0; beat < 3; beat++) {
          const note = bassNotes[beat];
          lhDraft.push({
            midi: note.midi,
            finger: note.finger,
            startBeat: barOffset + beat,
            durationBeats: 1,
            role: 'accompaniment',
          });
        }
      } else if (useBrokenTriad && !isFinalBar) {
        // Broken-chord Alberti-style quarter pattern: tonic - fifth - third - fifth
        const triadPattern = [tonic, fifth, third, fifth];
        for (let beat = 0; beat < 4; beat++) {
          const note = triadPattern[beat];
          lhDraft.push({
            midi: note.midi,
            finger: note.finger,
            startBeat: barOffset + beat,
            durationBeats: 1,
            role: 'accompaniment',
          });
        }
      } else {
        const bassNotes = isFinalBar ? [tonic, fifth, tonic] : [tonic, fifth, tonic, fifth];
        if (isFinalBar) {
          const durs = [1, 1, 2];
          let cursor = 0;
          for (let i = 0; i < durs.length; i++) {
            const note = bassNotes[i];
            lhDraft.push({
              midi: note.midi,
              finger: note.finger,
              startBeat: barOffset + cursor,
              durationBeats: durs[i],
              role: 'accompaniment',
            });
            cursor += durs[i];
          }
        } else {
          for (let beat = 0; beat < 4; beat++) {
            const note = bassNotes[beat];
            lhDraft.push({
              midi: note.midi,
              finger: note.finger,
              startBeat: barOffset + beat,
              durationBeats: 1,
              role: 'accompaniment',
            });
          }
        }
      }
    }
    return { rhDraft, lhDraft };
  }

  // Stage 6: varied-two-hand (combines broken-bass triad pattern, rhythmic contrast, and sustained resolution)
  for (let bar = 0; bar < bars; bar++) {
    const barOffset = bar * beatsPerMeasure;
    const isFinalBar = bar === bars - 1;

    const rhDurations = isThreeFour
      ? isFinalBar
        ? [2, 1]
        : [1, 1, 1]
      : isFinalBar
        ? [1, 1, 2]
        : rngPick([
            [1, 1, 2],
            [2, 1, 1],
            [1, 1, 1, 1],
          ]);

    const barRh = buildRhMelodyBar({
      rhScaleNotes: keyPos.rhScaleNotes,
      beatsPerMeasure,
      durations: rhDurations,
      startIdx: bar === 0 ? rhTonicIdx : Math.min(keyPos.rhScaleNotes.length - 1, rhTonicIdx + 2),
      endIdx: isFinalBar ? rhTonicIdx : undefined,
      rngPick,
    });
    for (const ev of barRh) {
      rhDraft.push({ ...ev, startBeat: barOffset + ev.startBeat });
    }

    if (isThreeFour) {
      if (isFinalBar) {
        lhDraft.push({
          midi: tonic.midi,
          finger: tonic.finger,
          startBeat: barOffset,
          durationBeats: 3,
          role: 'accompaniment',
        });
      } else {
        const triadPattern = [tonic, third, fifth];
        for (let beat = 0; beat < 3; beat++) {
          const note = triadPattern[beat];
          lhDraft.push({
            midi: note.midi,
            finger: note.finger,
            startBeat: barOffset + beat,
            durationBeats: 1,
            role: 'accompaniment',
          });
        }
      }
    } else if (isFinalBar) {
      lhDraft.push({
        midi: fifth.midi,
        finger: fifth.finger,
        startBeat: barOffset,
        durationBeats: 2,
        role: 'accompaniment',
      });
      lhDraft.push({
        midi: tonic.midi,
        finger: tonic.finger,
        startBeat: barOffset + 2,
        durationBeats: 2,
        role: 'accompaniment',
      });
    } else {
      // Bar 0 / intermediate bars: broken triad ostinato (tonic - fifth - third - fifth)
      const triadPattern = [tonic, fifth, third, fifth];
      for (let beat = 0; beat < 4; beat++) {
        const note = triadPattern[beat];
        lhDraft.push({
          midi: note.midi,
          finger: note.finger,
          startBeat: barOffset + beat,
          durationBeats: 1,
          role: 'accompaniment',
        });
      }
    }
  }

  return { rhDraft, lhDraft };
}

export function assertGeneratedEventsMatchKeyInvariants(params: {
  keyPos: KeyHandPosition;
  rhDraft: readonly DraftHandEvent[];
  lhDraft: readonly DraftHandEvent[];
  minMidi: number;
  maxMidi: number;
}): void {
  const { keyPos, rhDraft, lhDraft, minMidi, maxMidi } = params;

  for (const ev of rhDraft) {
    if (ev.midi < minMidi || ev.midi > maxMidi || ev.midi < 60) {
      throw new Error(`Generated RH note MIDI ${ev.midi} violates range [max(${minMidi}, 60), ${maxMidi}].`);
    }
    const spelling = buildPitchSpelling(ev.midi, keyPos.preferFlats);
    const noteClass = `${spelling.letter}${spelling.accidentalSymbol}`;
    if (
      !keyPos.allowedPitchClasses.has(spelling.pitchClass) ||
      !keyPos.allowedNoteClassNames.has(noteClass)
    ) {
      throw new Error(`Generated RH note ${spelling.formattedName} is outside key ${keyPos.keyLabel}.`);
    }
  }

  for (const ev of lhDraft) {
    if (ev.midi < minMidi || ev.midi > maxMidi || ev.midi >= 60) {
      throw new Error(`Generated LH note MIDI ${ev.midi} violates range [${minMidi}, min(${maxMidi}, 59)].`);
    }
    const spelling = buildPitchSpelling(ev.midi, keyPos.preferFlats);
    const noteClass = `${spelling.letter}${spelling.accidentalSymbol}`;
    if (
      !keyPos.allowedPitchClasses.has(spelling.pitchClass) ||
      !keyPos.allowedNoteClassNames.has(noteClass)
    ) {
      throw new Error(`Generated LH note ${spelling.formattedName} is outside key ${keyPos.keyLabel}.`);
    }
  }
}
