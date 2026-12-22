import {
  ensureMusicDocument,
  type MusicNoteEvent,
  type PitchSpelling,
  type UniversalMusicDocument,
} from '../../musicModel';
import type { Piece } from '../../types/music';

const DIVISIONS_PER_QUARTER = 480;

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function getDurationType(durationBeats: number): { type: string; dots: number } {
  const candidates: Array<{ beats: number; type: string; dots: number }> = [
    { beats: 4, type: 'whole', dots: 0 },
    { beats: 3, type: 'half', dots: 1 },
    { beats: 2, type: 'half', dots: 0 },
    { beats: 1.5, type: 'quarter', dots: 1 },
    { beats: 1, type: 'quarter', dots: 0 },
    { beats: 0.75, type: 'eighth', dots: 1 },
    { beats: 0.5, type: 'eighth', dots: 0 },
    { beats: 0.375, type: '16th', dots: 1 },
    { beats: 0.25, type: '16th', dots: 0 },
    { beats: 0.125, type: '32nd', dots: 0 },
  ];
  let best = candidates[4];
  let bestDiff = Infinity;
  for (const c of candidates) {
    const diff = Math.abs(c.beats - durationBeats);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = c;
    }
  }
  return { type: best.type, dots: best.dots };
}

function renderPitchXml(spelling: PitchSpelling): string {
  const alterLine = spelling.alter !== 0 ? `\n          <alter>${spelling.alter}</alter>` : '';
  return `<pitch>\n          <step>${spelling.step}</step>${alterLine}\n          <octave>${spelling.octave}</octave>\n        </pitch>`;
}

function renderStaffNotes(
  notes: readonly MusicNoteEvent[],
  measureStartBeat: number,
  measureDurationBeats: number,
  staffNumber: 1 | 2,
  voiceNumber: number
): string[] {
  const measureDivs = Math.max(1, Math.round(measureDurationBeats * DIVISIONS_PER_QUARTER));
  const lines: string[] = [];

  // Group simultaneous onsets into chords
  const byOnset = new Map<number, MusicNoteEvent[]>();
  for (const n of notes) {
    const relDiv = Math.max(
      0,
      Math.min(measureDivs - 1, Math.round((n.onsetBeat - measureStartBeat) * DIVISIONS_PER_QUARTER))
    );
    const list = byOnset.get(relDiv) ?? [];
    list.push(n);
    byOnset.set(relDiv, list);
  }

  const onsets = Array.from(byOnset.keys()).sort((a, b) => a - b);
  let cursorDiv = 0;

  for (const onsetDiv of onsets) {
    if (onsetDiv > cursorDiv) {
      const restDivs = onsetDiv - cursorDiv;
      const restDurBeats = restDivs / DIVISIONS_PER_QUARTER;
      const { type, dots } = getDurationType(restDurBeats);
      lines.push(
        `      <note>`,
        `        <rest/>`,
        `        <duration>${restDivs}</duration>`,
        `        <voice>${voiceNumber}</voice>`,
        `        <type>${type}</type>`,
        ...(dots > 0 ? [`        <dot/>`] : []),
        `        <staff>${staffNumber}</staff>`,
        `      </note>`
      );
    }

    const chord = (byOnset.get(onsetDiv) ?? []).sort((a, b) => a.soundingMidi - b.soundingMidi);
    const primaryDurationDivs = Math.max(
      1,
      Math.min(
        measureDivs - onsetDiv,
        Math.round(chord[0].durationBeats * DIVISIONS_PER_QUARTER)
      )
    );

    chord.forEach((note, idx) => {
      const noteDivs = Math.max(
        1,
        Math.min(measureDivs - onsetDiv, Math.round(note.durationBeats * DIVISIONS_PER_QUARTER))
      );
      const { type, dots } = getDurationType(noteDivs / DIVISIONS_PER_QUARTER);
      lines.push(`      <note>`);
      if (idx > 0) {
        lines.push(`        <chord/>`);
      }
      lines.push(`        ${renderPitchXml(note.spelling)}`);
      lines.push(`        <duration>${noteDivs}</duration>`);
      lines.push(`        <voice>${voiceNumber}</voice>`);
      lines.push(`        <type>${type}</type>`);
      if (dots > 0) {
        lines.push(`        <dot/>`);
      }
      lines.push(`        <staff>${staffNumber}</staff>`);
      if (note.finger !== undefined && note.finger >= 1 && note.finger <= 5) {
        lines.push(
          `        <notations>`,
          `          <technical>`,
          `            <fingering>${note.finger}</fingering>`,
          `          </technical>`,
          `        </notations>`
        );
      }
      lines.push(`      </note>`);
    });

    cursorDiv = Math.min(measureDivs, onsetDiv + primaryDurationDivs);
  }

  if (cursorDiv < measureDivs) {
    const restDivs = measureDivs - cursorDiv;
    const { type, dots } = getDurationType(restDivs / DIVISIONS_PER_QUARTER);
    lines.push(
      `      <note>`,
      `        <rest/>`,
      `        <duration>${restDivs}</duration>`,
      `        <voice>${voiceNumber}</voice>`,
      `        <type>${type}</type>`,
      ...(dots > 0 ? [`        <dot/>`] : []),
      `        <staff>${staffNumber}</staff>`,
      `      </note>`
    );
  }

  return lines;
}

/**
 * Exports a `Piece` or `UniversalMusicDocument` as a clean MusicXML 3.1
 * `score-partwise` document preserving semantic enharmonic pitch spelling,
 * key/time/tempo headers, grand-staff hand assignment, chords, and fingerings.
 */
export function exportPieceAsMusicXml(input: Piece | UniversalMusicDocument): string {
  const doc = ensureMusicDocument(input);
  const movement = doc.movements[0];
  if (!movement) {
    throw new Error('Cannot export MusicXML for a document with no movements.');
  }

  const initialKey = movement.timeline.keySignatureEvents[0] ?? {
    fifths: 0,
    mode: 'major' as const,
  };
  const initialTime = movement.timeline.timeSignatureEvents[0] ?? {
    numerator: 4,
    denominator: 4,
  };
  const initialTempo = movement.timeline.tempoEvents[0] ?? { bpm: 84 };

  const allNotes = movement.events.filter((e): e is MusicNoteEvent => e.kind === 'note');
  const hasLeftHand = allNotes.some((n) => n.hand === 'left');
  const staffCount = hasLeftHand ? 2 : 1;

  const lines: string[] = [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<!DOCTYPE score-partwise PUBLIC "-//Recordare//DTD MusicXML 3.1 Partwise//EN" "http://www.musicxml.org/dtds/partwise.dtd">`,
    `<score-partwise version="3.1">`,
    `  <work>`,
    `    <work-title>${escapeXml(doc.metadata.title)}</work-title>`,
    `  </work>`,
    `  <identification>`,
    `    <creator type="composer">${escapeXml(doc.metadata.composer)}</creator>`,
    `    <encoding>`,
    `      <software>Clave</software>`,
    `    </encoding>`,
    `  </identification>`,
    `  <part-list>`,
    `    <score-part id="P1">`,
    `      <part-name>Piano</part-name>`,
    `    </score-part>`,
    `  </part-list>`,
    `  <part id="P1">`,
  ];

  const keyModeXml = initialKey.mode === 'minor' ? 'minor' : 'major';

  for (const measure of movement.measures) {
    const mStart = measure.startBeat;
    const mEnd = mStart + measure.durationBeats;
    const measureDivs = Math.max(1, Math.round(measure.durationBeats * DIVISIONS_PER_QUARTER));

    lines.push(`    <measure number="${measure.number}">`);
    if (measure.index === 0) {
      lines.push(
        `      <attributes>`,
        `        <divisions>${DIVISIONS_PER_QUARTER}</divisions>`,
        `        <key>`,
        `          <fifths>${Math.max(-7, Math.min(7, Math.round(initialKey.fifths)))}</fifths>`,
        `          <mode>${keyModeXml}</mode>`,
        `        </key>`,
        `        <time>`,
        `          <beats>${initialTime.numerator}</beats>`,
        `          <beat-type>${initialTime.denominator}</beat-type>`,
        `        </time>`,
        ...(staffCount === 2 ? [`        <staves>2</staves>`] : []),
        `        <clef number="1">`,
        `          <sign>G</sign>`,
        `          <line>2</line>`,
        `        </clef>`,
        ...(staffCount === 2
          ? [
              `        <clef number="2">`,
              `          <sign>F</sign>`,
              `          <line>4</line>`,
              `        </clef>`,
            ]
          : []),
        `      </attributes>`,
        `      <direction placement="above">`,
        `        <direction-type>`,
        `          <metronome>`,
        `            <beat-unit>quarter</beat-unit>`,
        `            <per-minute>${Math.round(initialTempo.bpm)}</per-minute>`,
        `          </metronome>`,
        `        </direction-type>`,
        `        <sound tempo="${Math.round(initialTempo.bpm)}"/>`,
        `      </direction>`
      );
    }

    const inMeasure = allNotes.filter(
      (n) => n.onsetBeat >= mStart - 1e-6 && n.onsetBeat < mEnd - 1e-6
    );
    const rhNotes = inMeasure.filter((n) => n.hand !== 'left');
    lines.push(...renderStaffNotes(rhNotes, mStart, measure.durationBeats, 1, 1));

    if (staffCount === 2) {
      const lhNotes = inMeasure.filter((n) => n.hand === 'left');
      lines.push(`      <backup>`, `        <duration>${measureDivs}</duration>`, `      </backup>`);
      lines.push(...renderStaffNotes(lhNotes, mStart, measure.durationBeats, 2, 2));
    }

    lines.push(`    </measure>`);
  }

  lines.push(`  </part>`, `</score-partwise>`);
  return lines.join('\n');
}
