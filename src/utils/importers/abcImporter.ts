import { HandPart, NoteEvent, Piece } from '../../types/music';
import { getBeatsPerMeasure } from '../musicTheory';
import {
  STEP_TO_SEMITONE,
  clampTempo,
  finalizePiece,
  parseKeySignatureLabel,
  parseTimeSignatureString,
  roundBeat,
  validateTextSize,
} from './shared';

const ABC_MAJOR_KEY_ACCIDENTALS: Record<number, Record<string, number>> = {
  0: {},
  1: { F: 1 },
  2: { F: 1, C: 1 },
  3: { F: 1, C: 1, G: 1 },
  4: { F: 1, C: 1, G: 1, D: 1 },
  5: { F: 1, C: 1, G: 1, D: 1, A: 1 },
  6: { F: 1, C: 1, G: 1, D: 1, A: 1, E: 1 },
  7: { F: 1, C: 1, G: 1, D: 1, A: 1, E: 1, B: 1 },
  [-1]: { B: -1 },
  [-2]: { B: -1, E: -1 },
  [-3]: { B: -1, E: -1, A: -1 },
  [-4]: { B: -1, E: -1, A: -1, D: -1 },
  [-5]: { B: -1, E: -1, A: -1, D: -1, G: -1 },
  [-6]: { B: -1, E: -1, A: -1, D: -1, G: -1, C: -1 },
  [-7]: { B: -1, E: -1, A: -1, D: -1, G: -1, C: -1, F: -1 },
};

function parseAbcFraction(expr: string): number {
  if (!expr) return 1;
  if (expr === '/') return 0.5;
  if (expr.startsWith('/')) {
    const den = parseFloat(expr.slice(1));
    return Number.isFinite(den) && den > 0 ? 1 / den : 0.5;
  }
  if (expr.endsWith('/')) {
    const num = parseFloat(expr.slice(0, -1));
    return Number.isFinite(num) && num > 0 ? num / 2 : 1;
  }
  if (expr.includes('/')) {
    const [a, b] = expr.split('/').map((s) => parseFloat(s));
    if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0) return a / b;
  }
  const n = parseFloat(expr);
  return Number.isFinite(n) && n > 0 ? n : 1;
}

export function parseAbcNotation(abcText: string, fallbackTitle = 'ABC Notation Sheet'): Piece {
  validateTextSize(abcText);
  const lines = abcText.split(/\r?\n/);
  let title = fallbackTitle;
  let composer = 'ABC Community';
  let timeSignature: [number, number] = [4, 4];
  let unitLength = 0.5;
  let explicitUnitSet = false;
  let defaultTempo = 92;
  let keySignature = 'C Major';
  let sharpsOrFlats = 0;

  interface VoiceState {
    cursorBeat: number;
    clef?: 'treble' | 'bass';
    handHint?: HandPart;
    barAccidentals: Record<string, number>;
    lastNotes: NoteEvent[];
    tiePending: boolean;
    tupletRemaining: number;
    tupletScale: number;
  }

  const voices = new Map<string, VoiceState>();
  let currentVoiceId = '1';
  const getVoice = (id: string): VoiceState => {
    let v = voices.get(id);
    if (!v) {
      v = {
        cursorBeat: 0,
        barAccidentals: {},
        lastNotes: [],
        tiePending: false,
        tupletRemaining: 0,
        tupletScale: 1,
      };
      voices.set(id, v);
    }
    return v;
  };

  const applyVoiceDirective = (vId: string, directive: string) => {
    const v = getVoice(vId);
    if (/clef\s*=\s*bass|\blh\b|\bleft\b/i.test(directive)) {
      v.clef = 'bass';
      v.handHint = 'left';
    } else if (/clef\s*=\s*treble|\brh\b|\bright\b/i.test(directive)) {
      v.clef = 'treble';
      v.handHint = 'right';
    }
  };

  const notes: NoteEvent[] = [];
  let noteCounter = 0;

  for (const rawLine of lines) {
    const withoutComments = rawLine.replace(/%.*$/, '').trim();
    if (!withoutComments) continue;

    const headerMatch = /^([A-Za-z]):\s*(.*)$/.exec(withoutComments);
    if (headerMatch) {
      const field = headerMatch[1].toUpperCase();
      const val = headerMatch[2].trim();

      if (field === 'T' && title === fallbackTitle) {
        title = val;
      } else if (field === 'C') {
        composer = val;
      } else if (field === 'M') {
        timeSignature = parseTimeSignatureString(val);
        if (!explicitUnitSet) {
          const ratio = timeSignature[0] / timeSignature[1];
          unitLength = ratio < 0.75 ? 0.25 : 0.5;
        }
      } else if (field === 'L') {
        explicitUnitSet = true;
        const [a, b] = val.split('/').map((s) => parseFloat(s));
        if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0) {
          unitLength = (a / b) * 4;
        }
      } else if (field === 'Q') {
        const qMatch = /(?:(\d+\/\d+)\s*=\s*)?(\d+)/.exec(val);
        if (qMatch) {
          const bpm = parseInt(qMatch[2], 10);
          if (qMatch[1]) {
            const [a, b] = qMatch[1].split('/').map((s) => parseFloat(s));
            const beatFactor = Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0 ? (a / b) * 4 : 1;
            defaultTempo = clampTempo(bpm * beatFactor);
          } else {
            defaultTempo = clampTempo(bpm);
          }
        }
      } else if (field === 'K') {
        const keyToken = val.split(/\s+/)[0] || 'C';
        const parsedKey = parseKeySignatureLabel(keyToken);
        keySignature = parsedKey.keySignature;
        sharpsOrFlats = parsedKey.sharpsOrFlats;
        if (/clef\s*=\s*bass/i.test(val)) getVoice(currentVoiceId).clef = 'bass';
        else if (/clef\s*=\s*treble/i.test(val)) getVoice(currentVoiceId).clef = 'treble';
      } else if (field === 'V') {
        const vId = val.split(/\s+/)[0] || '1';
        currentVoiceId = vId;
        applyVoiceDirective(vId, val);
      }
      continue;
    }

    const keyAccMap = ABC_MAJOR_KEY_ACCIDENTALS[sharpsOrFlats] ?? {};
    let idx = 0;
    const len = withoutComments.length;

    const consumeTupletScale = (voice: VoiceState): number => {
      if (voice.tupletRemaining > 0) {
        voice.tupletRemaining -= 1;
        const scale = voice.tupletScale;
        if (voice.tupletRemaining === 0) voice.tupletScale = 1;
        return scale;
      }
      return 1;
    };

    const parseSingleNotePitchAndDur = (
      voice: VoiceState
    ): { midi: number | null; durFactor: number } | null => {
      if (idx >= len) return null;
      let accOverride: number | null = null;
      if (withoutComments.startsWith('^^', idx)) {
        accOverride = 2;
        idx += 2;
      } else if (withoutComments[idx] === '^') {
        accOverride = 1;
        idx++;
      } else if (withoutComments.startsWith('__', idx)) {
        accOverride = -2;
        idx += 2;
      } else if (withoutComments[idx] === '_') {
        accOverride = -1;
        idx++;
      } else if (withoutComments[idx] === '=') {
        accOverride = 0;
        idx++;
      }

      if (idx >= len) return null;
      const ch = withoutComments[idx];
      if (!/[A-Ga-gzZxX]/.test(ch)) return null;
      idx++;

      if (ch === 'z' || ch === 'Z' || ch === 'x' || ch === 'X') {
        const durMatch = /^(\d*\/\d+|\d+\/?|\/)/.exec(withoutComments.slice(idx));
        if (durMatch) idx += durMatch[0].length;
        const factor = durMatch ? parseAbcFraction(durMatch[0]) : 1;
        return {
          midi: null,
          durFactor:
            ch === 'Z'
              ? (factor * getBeatsPerMeasure(timeSignature)) / unitLength
              : factor,
        };
      }

      const isLower = ch >= 'a' && ch <= 'g';
      const step = ch.toUpperCase();
      let octave = isLower ? 5 : 4;

      while (idx < len && (withoutComments[idx] === ',' || withoutComments[idx] === "'")) {
        if (withoutComments[idx] === ',') octave -= 1;
        else octave += 1;
        idx++;
      }

      const pitchKey = `${step}${octave}`;
      if (accOverride !== null) {
        voice.barAccidentals[pitchKey] = accOverride;
      }
      const alter =
        voice.barAccidentals[pitchKey] !== undefined
          ? voice.barAccidentals[pitchKey]
          : (keyAccMap[step] ?? 0);

      const midi = (octave + 1) * 12 + STEP_TO_SEMITONE[step] + alter;

      const durMatch = /^(\d*\/\d+|\d+\/?|\/)/.exec(withoutComments.slice(idx));
      if (durMatch) idx += durMatch[0].length;
      const durFactor = durMatch ? parseAbcFraction(durMatch[0]) : 1;
      return { midi, durFactor };
    };

    while (idx < len) {
      const voice = getVoice(currentVoiceId);
      const ch = withoutComments[idx];

      if (ch === '[' && /^[A-Za-z]:/.test(withoutComments.slice(idx + 1))) {
        const closeIdx = withoutComments.indexOf(']', idx);
        if (closeIdx > idx) {
          const inlineBody = withoutComments.slice(idx + 1, closeIdx);
          const f = inlineBody[0].toUpperCase();
          const v = inlineBody.slice(2).trim();
          if (f === 'M') {
            timeSignature = parseTimeSignatureString(v);
            if (!explicitUnitSet) {
              const ratio = timeSignature[0] / timeSignature[1];
              unitLength = ratio < 0.75 ? 0.25 : 0.5;
            }
          } else if (f === 'L') {
            explicitUnitSet = true;
            const [a, b] = v.split('/').map((s) => parseFloat(s));
            if (Number.isFinite(a) && Number.isFinite(b) && a > 0 && b > 0) {
              unitLength = (a / b) * 4;
            }
          } else if (f === 'K') {
            const pk = parseKeySignatureLabel(v.split(/\s+/)[0] || 'C');
            keySignature = pk.keySignature;
            sharpsOrFlats = pk.sharpsOrFlats;
          } else if (f === 'V') {
            const vId = v.split(/\s+/)[0] || '1';
            currentVoiceId = vId;
            applyVoiceDirective(vId, v);
          }
          idx = closeIdx + 1;
          continue;
        }
      }

      if (ch === '(' && /^\((\d+)/.test(withoutComments.slice(idx))) {
        const tMatch = /^\((\d+)/.exec(withoutComments.slice(idx));
        if (tMatch) {
          const count = parseInt(tMatch[1], 10);
          if (count >= 2 && count <= 9) {
            voice.tupletRemaining = count;
            voice.tupletScale = count === 2 ? 1.5 : count === 3 ? 2 / 3 : 2 / count;
          }
          idx += tMatch[0].length;
          continue;
        }
      }

      if (ch === '|' || ch === ':') {
        voice.barAccidentals = {};
        idx++;
        continue;
      }

      if (ch === '[') {
        idx++;
        const chordMidis: number[] = [];
        let chordDurFactor = 1;
        let firstDurTaken = false;

        while (idx < len && withoutComments[idx] !== ']') {
          if (/\s/.test(withoutComments[idx])) {
            idx++;
            continue;
          }
          const parsed = parseSingleNotePitchAndDur(voice);
          if (!parsed) {
            idx++;
            continue;
          }
          if (parsed.midi !== null) chordMidis.push(parsed.midi);
          if (!firstDurTaken && parsed.durFactor !== 1) {
            chordDurFactor = parsed.durFactor;
            firstDurTaken = true;
          }
        }
        if (withoutComments[idx] === ']') idx++;

        const trailingDur = /^(\d*\/\d+|\d+\/?|\/)/.exec(withoutComments.slice(idx));
        if (trailingDur) {
          idx += trailingDur[0].length;
          chordDurFactor = chordDurFactor * parseAbcFraction(trailingDur[0]);
        }

        const tScale = consumeTupletScale(voice);
        const durBeats = Math.max(0.125, roundBeat(chordDurFactor * unitLength * tScale));
        const created: NoteEvent[] = [];
        for (const midi of chordMidis) {
          const hasExplicitVoiceHand = Boolean(
            voice.handHint || voice.clef === 'bass' || voice.clef === 'treble'
          );
          const hand: HandPart =
            voice.handHint ??
            (voice.clef === 'bass' ? 'left' : voice.clef === 'treble' ? 'right' : midi >= 60 ? 'right' : 'left');
          if (voice.tiePending) {
            const tied = voice.lastNotes.find((n) => n.midi === midi && n.hand === hand);
            if (tied) {
              tied.durationBeats = roundBeat(tied.durationBeats + durBeats);
              created.push(tied);
              continue;
            }
          }
          const ev: NoteEvent = {
            id: `abc-${noteCounter++}`,
            midi,
            startBeat: roundBeat(voice.cursorBeat),
            durationBeats: durBeats,
            hand,
            velocity: hand === 'right' ? 88 : 78,
            handAssignmentSource: hasExplicitVoiceHand ? 'clef-voice' : 'pitch-fallback',
            handAssignmentConfidence: hasExplicitVoiceHand ? 'high' : 'low',
          };
          notes.push(ev);
          created.push(ev);
        }
        voice.lastNotes = created;
        voice.tiePending = false;
        voice.cursorBeat = roundBeat(voice.cursorBeat + durBeats);
        continue;
      }

      if (/[A-Ga-gzZxX^_=]/.test(ch)) {
        const beforeIdx = idx;
        const parsed = parseSingleNotePitchAndDur(voice);
        if (parsed) {
          const tScale = consumeTupletScale(voice);
          const durBeats = Math.max(0.125, roundBeat(parsed.durFactor * unitLength * tScale));
          if (parsed.midi !== null) {
            const hasExplicitVoiceHand = Boolean(
              voice.handHint || voice.clef === 'bass' || voice.clef === 'treble'
            );
            const hand: HandPart =
              voice.handHint ??
              (voice.clef === 'bass'
                ? 'left'
                : voice.clef === 'treble'
                  ? 'right'
                  : parsed.midi >= 60
                    ? 'right'
                    : 'left');
            if (voice.tiePending) {
              const tied = voice.lastNotes.find((n) => n.midi === parsed.midi && n.hand === hand);
              if (tied) {
                tied.durationBeats = roundBeat(tied.durationBeats + durBeats);
                voice.tiePending = false;
                voice.cursorBeat = roundBeat(voice.cursorBeat + durBeats);
                continue;
              }
            }
            const ev: NoteEvent = {
              id: `abc-${noteCounter++}`,
              midi: parsed.midi,
              startBeat: roundBeat(voice.cursorBeat),
              durationBeats: durBeats,
              hand,
              velocity: hand === 'right' ? 88 : 78,
              handAssignmentSource: hasExplicitVoiceHand ? 'clef-voice' : 'pitch-fallback',
              handAssignmentConfidence: hasExplicitVoiceHand ? 'high' : 'low',
            };
            notes.push(ev);
            voice.lastNotes = [ev];
          } else {
            voice.lastNotes = [];
          }
          voice.tiePending = false;
          voice.cursorBeat = roundBeat(voice.cursorBeat + durBeats);
          continue;
        }
        if (idx === beforeIdx) idx++;
        continue;
      }

      if (ch === '-') {
        voice.tiePending = true;
        idx++;
        continue;
      }

      idx++;
    }
  }

  return finalizePiece({
    idPrefix: 'abc',
    title,
    composer,
    keySignature,
    sharpsOrFlats,
    timeSignature,
    defaultTempo,
    notes,
    description: 'Imported from ABC notation.',
  });
}
