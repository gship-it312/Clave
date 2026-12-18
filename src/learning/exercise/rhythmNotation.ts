import { getBeatsPerMeasure } from '../../utils/musicTheory';
import type { RhythmSymbolKind } from './exerciseTypes';
import {
  StructuredRhythmEvent,
  durationToRhythmDivision,
} from './musicalContracts';

export interface RhythmSymbolMetadata {
  symbol: RhythmSymbolKind;
  label: string;
  shortLabel: string;
  beats: number;
  dotted: boolean;
  isRest: boolean;
  flags: 0 | 1 | 2;
  accessibleText: string;
}

export const RHYTHM_SYMBOL_METADATA: Readonly<Record<RhythmSymbolKind, RhythmSymbolMetadata>> = {
  whole: {
    symbol: 'whole',
    label: 'Whole Note',
    shortLabel: 'Whole (4)',
    beats: 4,
    dotted: false,
    isRest: false,
    flags: 0,
    accessibleText: 'Whole note (4 beats)',
  },
  'dotted-half': {
    symbol: 'dotted-half',
    label: 'Dotted Half Note',
    shortLabel: 'Dotted Half (3)',
    beats: 3,
    dotted: true,
    isRest: false,
    flags: 0,
    accessibleText: 'Dotted half note (3 beats)',
  },
  half: {
    symbol: 'half',
    label: 'Half Note',
    shortLabel: 'Half (2)',
    beats: 2,
    dotted: false,
    isRest: false,
    flags: 0,
    accessibleText: 'Half note (2 beats)',
  },
  'dotted-quarter': {
    symbol: 'dotted-quarter',
    label: 'Dotted Quarter Note',
    shortLabel: 'Dotted Quarter (1.5)',
    beats: 1.5,
    dotted: true,
    isRest: false,
    flags: 0,
    accessibleText: 'Dotted quarter note (1.5 beats)',
  },
  quarter: {
    symbol: 'quarter',
    label: 'Quarter Note',
    shortLabel: 'Quarter (1)',
    beats: 1,
    dotted: false,
    isRest: false,
    flags: 0,
    accessibleText: 'Quarter note (1 beat)',
  },
  'dotted-eighth': {
    symbol: 'dotted-eighth',
    label: 'Dotted Eighth Note',
    shortLabel: 'Dotted Eighth (0.75)',
    beats: 0.75,
    dotted: true,
    isRest: false,
    flags: 1,
    accessibleText: 'Dotted eighth note (0.75 beats)',
  },
  eighth: {
    symbol: 'eighth',
    label: 'Eighth Note',
    shortLabel: 'Eighth (0.5)',
    beats: 0.5,
    dotted: false,
    isRest: false,
    flags: 1,
    accessibleText: 'Eighth note (0.5 beats)',
  },
  sixteenth: {
    symbol: 'sixteenth',
    label: 'Sixteenth Note',
    shortLabel: 'Sixteenth (0.25)',
    beats: 0.25,
    dotted: false,
    isRest: false,
    flags: 2,
    accessibleText: 'Sixteenth note (0.25 beats)',
  },
  'whole-rest': {
    symbol: 'whole-rest',
    label: 'Whole Rest',
    shortLabel: 'Whole Rest (4)',
    beats: 4,
    dotted: false,
    isRest: true,
    flags: 0,
    accessibleText: 'Whole rest (4 beats silent)',
  },
  'half-rest': {
    symbol: 'half-rest',
    label: 'Half Rest',
    shortLabel: 'Half Rest (2)',
    beats: 2,
    dotted: false,
    isRest: true,
    flags: 0,
    accessibleText: 'Half rest (2 beats silent)',
  },
  'quarter-rest': {
    symbol: 'quarter-rest',
    label: 'Quarter Rest',
    shortLabel: 'Quarter Rest (1)',
    beats: 1,
    dotted: false,
    isRest: true,
    flags: 0,
    accessibleText: 'Quarter rest (1 beat silent)',
  },
  'eighth-rest': {
    symbol: 'eighth-rest',
    label: 'Eighth Rest',
    shortLabel: 'Eighth Rest (0.5)',
    beats: 0.5,
    dotted: false,
    isRest: true,
    flags: 1,
    accessibleText: 'Eighth rest (0.5 beats silent)',
  },
  'sixteenth-rest': {
    symbol: 'sixteenth-rest',
    label: 'Sixteenth Rest',
    shortLabel: 'Sixteenth Rest (0.25)',
    beats: 0.25,
    dotted: false,
    isRest: true,
    flags: 2,
    accessibleText: 'Sixteenth rest (0.25 beats silent)',
  },
};

export function durationToRhythmSymbol(duration: number, isRest: boolean): RhythmSymbolKind {
  if (isRest) {
    if (duration >= 3.5) return 'whole-rest';
    if (duration >= 1.75) return 'half-rest';
    if (duration >= 0.75) return 'quarter-rest';
    if (duration >= 0.375) return 'eighth-rest';
    return 'sixteenth-rest';
  }
  if (duration >= 3.5) return 'whole';
  if (duration >= 2.75) return 'dotted-half';
  if (duration >= 1.75) return 'half';
  if (duration >= 1.25) return 'dotted-quarter';
  if (duration >= 0.875) return 'quarter';
  if (duration >= 0.625) return 'dotted-eighth';
  if (duration >= 0.375) return 'eighth';
  return 'sixteenth';
}

export function getBeamGroupSizeBeats(timeSignature: [number, number]): number {
  const [num, den] = timeSignature;
  // Compound meters (6/8, 3/8, 9/8, 12/8): beam in dotted-quarter beat groups (1.5 quarter-beats = 3 eighths)
  if (den === 8 && num % 3 === 0) {
    return 1.5;
  }
  // Simple meters (2/4, 3/4, 4/4): beam strictly inside single quarter-note beats (never across beat 2->3 in 4/4)
  return 1.0;
}

function isBeamableSymbol(symbol: RhythmSymbolKind): boolean {
  return symbol === 'eighth' || symbol === 'dotted-eighth' || symbol === 'sixteenth';
}

export function buildStructuredRhythmEvents(params: {
  timeSignature: [number, number];
  onsetBeats: readonly number[];
  durationsBeats: readonly number[];
  isRestAt: readonly boolean[];
  tiedFromPrevious?: readonly boolean[];
}): StructuredRhythmEvent[] {
  const { timeSignature, onsetBeats, durationsBeats, isRestAt, tiedFromPrevious } = params;
  const beatsPerMeasure = getBeatsPerMeasure(timeSignature);
  const beamGroupSize = getBeamGroupSizeBeats(timeSignature);

  const rawEvents: StructuredRhythmEvent[] = onsetBeats.map((onsetBeat, i) => {
    const durationBeats = durationsBeats[i];
    const isRest = Boolean(isRestAt[i]);
    const symbol = durationToRhythmSymbol(durationBeats, isRest);
    const meta = RHYTHM_SYMBOL_METADATA[symbol];
    const measureIndex = Math.max(0, Math.floor((onsetBeat + 1e-6) / beatsPerMeasure));
    const beatInMeasure =
      Math.round((onsetBeat - measureIndex * beatsPerMeasure) * 1000) / 1000;
    const isTiedFromPrev = Boolean(tiedFromPrevious?.[i]) && !isRest;
    const isTiedToNext =
      i + 1 < onsetBeats.length &&
      Boolean(tiedFromPrevious?.[i + 1]) &&
      !isRest &&
      !isRestAt[i + 1];

    return {
      onsetBeat,
      durationBeats,
      measureIndex,
      beatInMeasure,
      isRest,
      symbol,
      division: durationToRhythmDivision(durationBeats),
      dotted: meta.dotted,
      tiedFromPrevious: isTiedFromPrev,
      tiedToNext: isTiedToNext,
    };
  });

  // Assign contiguous beamGroupIds when 2+ consecutive beamable notes share measure & beat-group
  let i = 0;
  while (i < rawEvents.length) {
    const ev = rawEvents[i];
    if (ev.isRest || !isBeamableSymbol(ev.symbol)) {
      i++;
      continue;
    }

    const groupSlot = Math.floor((ev.beatInMeasure + 1e-6) / beamGroupSize);
    let j = i + 1;
    while (j < rawEvents.length) {
      const next = rawEvents[j];
      if (next.isRest || !isBeamableSymbol(next.symbol)) break;
      if (next.measureIndex !== ev.measureIndex) break;
      const nextSlot = Math.floor((next.beatInMeasure + 1e-6) / beamGroupSize);
      if (nextSlot !== groupSlot) break;
      j++;
    }

    if (j - i >= 2) {
      const groupId = `m${ev.measureIndex}-g${groupSlot}-i${i}`;
      for (let k = i; k < j; k++) {
        rawEvents[k] = { ...rawEvents[k], beamGroupId: groupId };
      }
    }
    i = j;
  }

  return rawEvents;
}

export function validateStructuredRhythmEvents(
  events: readonly StructuredRhythmEvent[],
  timeSignature: [number, number],
  totalBeats: number
): string[] {
  const errors: string[] = [];
  if (events.length === 0) {
    errors.push('Structured rhythm events must not be empty.');
    return errors;
  }

  const beatsPerMeasure = getBeatsPerMeasure(timeSignature);
  const beamGroupSize = getBeamGroupSizeBeats(timeSignature);
  const measureTotals = new Map<number, number>();
  const beamGroups = new Map<string, StructuredRhythmEvent[]>();

  for (let i = 0; i < events.length; i++) {
    const ev = events[i];
    const meta = RHYTHM_SYMBOL_METADATA[ev.symbol];
    if (!meta) {
      errors.push(`events[${i}] has unknown symbol "${ev.symbol}".`);
      continue;
    }
    if (meta.isRest !== ev.isRest) {
      errors.push(`events[${i}] symbol "${ev.symbol}" contradicts isRest=${ev.isRest}.`);
    }
    if (meta.dotted !== ev.dotted) {
      errors.push(`events[${i}] dotted=${ev.dotted} contradicts symbol "${ev.symbol}".`);
    }
    if (Math.abs(meta.beats - ev.durationBeats) > 0.01) {
      errors.push(
        `events[${i}] durationBeats (${ev.durationBeats}) disagrees with symbol "${ev.symbol}" (${meta.beats} beats).`
      );
    }

    const expectedMeasure = Math.floor((ev.onsetBeat + 1e-6) / beatsPerMeasure);
    if (ev.measureIndex !== expectedMeasure) {
      errors.push(`events[${i}] measureIndex ${ev.measureIndex} disagrees with onset ${ev.onsetBeat}.`);
    }

    if (ev.tiedFromPrevious) {
      if (ev.isRest) {
        errors.push(`events[${i}] cannot tie onto a rest.`);
      } else if (i === 0 || events[i - 1].isRest || !events[i - 1].tiedToNext) {
        errors.push(`events[${i}] tiedFromPrevious has no compatible preceding tied note.`);
      }
    }
    if (ev.tiedToNext) {
      if (ev.isRest) {
        errors.push(`events[${i}] cannot tie from a rest.`);
      } else if (i + 1 >= events.length || events[i + 1].isRest || !events[i + 1].tiedFromPrevious) {
        errors.push(`events[${i}] tiedToNext has no compatible following tied note.`);
      }
    }

    if (ev.beamGroupId) {
      if (ev.isRest || !isBeamableSymbol(ev.symbol)) {
        errors.push(`events[${i}] non-beamable symbol "${ev.symbol}" cannot carry beamGroupId.`);
      }
      const list = beamGroups.get(ev.beamGroupId) ?? [];
      list.push(ev);
      beamGroups.set(ev.beamGroupId, list);
    }

    measureTotals.set(
      ev.measureIndex,
      Math.round(((measureTotals.get(ev.measureIndex) ?? 0) + ev.durationBeats) * 1000) / 1000
    );
  }

  const expectedMeasures = Math.max(1, Math.round(totalBeats / beatsPerMeasure));
  for (let m = 0; m < expectedMeasures; m++) {
    const sum = measureTotals.get(m) ?? 0;
    if (Math.abs(sum - beatsPerMeasure) > 0.01) {
      errors.push(`Measure ${m + 1} duration sum (${sum}) does not equal ${beatsPerMeasure} beats.`);
    }
  }

  for (const [gid, members] of beamGroups.entries()) {
    if (members.length < 2) {
      errors.push(`Beam group "${gid}" must contain at least 2 notes.`);
      continue;
    }
    const baseMeasure = members[0].measureIndex;
    const baseSlot = Math.floor((members[0].beatInMeasure + 1e-6) / beamGroupSize);
    for (const member of members) {
      const slot = Math.floor((member.beatInMeasure + 1e-6) / beamGroupSize);
      if (member.measureIndex !== baseMeasure || slot !== baseSlot) {
        errors.push(`Beam group "${gid}" crosses a measure or beat-grouping boundary.`);
        break;
      }
    }
  }

  return errors;
}

export function formatRhythmEventAccessibleLabel(
  event: StructuredRhythmEvent,
  beatsPerMeasure: number
): string {
  const meta = RHYTHM_SYMBOL_METADATA[event.symbol];
  const beatNumber = Math.floor(event.beatInMeasure + 1e-6) + 1;
  const tieSuffix = event.tiedFromPrevious
    ? ', tied from previous'
    : event.tiedToNext
      ? ', tied to next'
      : '';
  return `Measure ${event.measureIndex + 1}, beat ${Math.min(Math.ceil(beatsPerMeasure), beatNumber)}: ${meta.accessibleText}${tieSuffix}`;
}
