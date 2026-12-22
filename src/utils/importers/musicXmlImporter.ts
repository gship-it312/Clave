import {
  HandAssignmentConfidence,
  HandAssignmentSource,
  HandPart,
  NoteEvent,
  Piece,
} from '../../types/music';
import { getBeatsPerMeasure } from '../musicTheory';
import {
  FIFTHS_TO_MAJOR,
  FIFTHS_TO_MINOR,
  STEP_TO_SEMITONE,
  clampTempo,
  finalizePiece,
  normalizeTimeSignature,
  roundBeat,
  validateTextSize,
} from './shared';

export interface XmlNode {
  tagName: string;
  attrs: Record<string, string>;
  text: string;
  children: XmlNode[];
}

function decodeXmlEntities(text: string): string {
  return text
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, '&');
}

const MAX_XML_DEPTH = 64;
const MAX_XML_NODES = 100_000;

function hasInternalDtdSubset(xmlWithoutComments: string): boolean {
  const doctypeRe = /<!DOCTYPE\b/gi;
  let match: RegExpExecArray | null;
  while ((match = doctypeRe.exec(xmlWithoutComments)) !== null) {
    let inQuote: '"' | "'" | null = null;
    let closed = false;
    for (let i = match.index + match[0].length; i < xmlWithoutComments.length; i++) {
      const ch = xmlWithoutComments[i];
      if (inQuote) {
        if (ch === inQuote) inQuote = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        inQuote = ch;
        continue;
      }
      if (ch === '[') {
        return true;
      }
      if (ch === '>') {
        closed = true;
        break;
      }
    }
    if (!closed) {
      throw new Error('Invalid XML syntax. Please verify the MusicXML file.');
    }
  }
  return false;
}

function assertSafeXmlInput(xmlText: string): void {
  const withoutComments = xmlText.replace(/<!--[\s\S]*?-->/g, '');
  if (/<!ENTITY/i.test(withoutComments)) {
    throw new Error('Unsafe XML rejected: entity declarations are not allowed.');
  }
  if (hasInternalDtdSubset(withoutComments)) {
    throw new Error('Unsafe XML rejected: internal DTD subsets are not allowed.');
  }
}

function domElementToXmlNode(
  el: Element,
  depth = 1,
  state: { nodeCount: number } = { nodeCount: 0 }
): XmlNode {
  if (depth > MAX_XML_DEPTH) {
    throw new Error(`XML nesting exceeds maximum allowed depth of ${MAX_XML_DEPTH}.`);
  }
  state.nodeCount += 1;
  if (state.nodeCount > MAX_XML_NODES) {
    throw new Error(`XML document exceeds maximum allowed node count of ${MAX_XML_NODES}.`);
  }

  const attrs: Record<string, string> = {};
  for (let i = 0; i < el.attributes.length; i++) {
    const a = el.attributes[i];
    attrs[a.name] = a.value;
  }
  const children: XmlNode[] = [];
  let directText = '';
  for (let i = 0; i < el.childNodes.length; i++) {
    const child = el.childNodes[i];
    if (child.nodeType === 1) {
      children.push(domElementToXmlNode(child as Element, depth + 1, state));
    } else if (child.nodeType === 3 || child.nodeType === 4) {
      directText += child.textContent ?? '';
    }
  }
  return {
    tagName: el.tagName.toLowerCase(),
    attrs,
    text: (children.length === 0 ? (el.textContent ?? directText) : directText).trim(),
    children,
  };
}

function parseXmlAttributes(attrStr: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  const attrRegex = /([A-Za-z_][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
  let m: RegExpExecArray | null;
  while ((m = attrRegex.exec(attrStr)) !== null) {
    attrs[m[1]] = decodeXmlEntities(m[2] ?? m[3] ?? '');
  }
  return attrs;
}

function parseXmlFallback(xmlText: string): XmlNode {
  const stripped = xmlText
    .replace(/^\uFEFF/, '')
    .replace(/<\?[\s\S]*?\?>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<!DOCTYPE[\s\S]*?>/gi, '');

  const rootWrapper: XmlNode = { tagName: '__root__', attrs: {}, text: '', children: [] };
  const stack: XmlNode[] = [rootWrapper];
  let nodeCount = 0;
  const tokenRegex = /<!\[CDATA\[([\s\S]*?)\]\]>|<([^>]+)>|([^<]+)/g;
  let match: RegExpExecArray | null;

  while ((match = tokenRegex.exec(stripped)) !== null) {
    if (match[1] !== undefined) {
      stack[stack.length - 1].text += match[1];
    } else if (match[2] !== undefined) {
      const rawTag = match[2].trim();
      if (!rawTag) continue;
      if (rawTag.startsWith('/')) {
        const closingName = rawTag.slice(1).trim().toLowerCase();
        const top = stack[stack.length - 1];
        if (stack.length <= 1 || top.tagName !== closingName) {
          throw new Error('Invalid XML syntax. Please verify the MusicXML file.');
        }
        top.text = top.text.trim();
        stack.pop();
      } else {
        const selfClosing = rawTag.endsWith('/');
        const cleanTag = selfClosing ? rawTag.slice(0, -1).trim() : rawTag;
        const spaceIdx = cleanTag.search(/\s/);
        const tagName = (spaceIdx === -1 ? cleanTag : cleanTag.slice(0, spaceIdx)).toLowerCase();
        const attrStr = spaceIdx === -1 ? '' : cleanTag.slice(spaceIdx + 1);
        const depth = stack.length;
        if (depth > MAX_XML_DEPTH) {
          throw new Error(`XML nesting exceeds maximum allowed depth of ${MAX_XML_DEPTH}.`);
        }
        nodeCount += 1;
        if (nodeCount > MAX_XML_NODES) {
          throw new Error(`XML document exceeds maximum allowed node count of ${MAX_XML_NODES}.`);
        }
        const node: XmlNode = {
          tagName,
          attrs: parseXmlAttributes(attrStr),
          text: '',
          children: [],
        };
        stack[stack.length - 1].children.push(node);
        if (!selfClosing) {
          stack.push(node);
        }
      }
    } else if (match[3] !== undefined) {
      const parent = stack[stack.length - 1];
      if (parent.children.length === 0) {
        parent.text += decodeXmlEntities(match[3]);
      }
    }
  }

  if (stack.length !== 1 || rootWrapper.children.length === 0) {
    throw new Error('Invalid XML syntax. Please verify the MusicXML file.');
  }
  return rootWrapper.children[0];
}

export function parseXmlRoot(xmlText: string): XmlNode {
  assertSafeXmlInput(xmlText);
  if (typeof DOMParser !== 'undefined') {
    const parser = new DOMParser();
    const doc = parser.parseFromString(xmlText, 'text/xml');
    if (doc.querySelector('parsererror') || !doc.documentElement) {
      throw new Error('Invalid XML syntax. Please verify the MusicXML file.');
    }
    return domElementToXmlNode(doc.documentElement);
  }
  return parseXmlFallback(xmlText);
}

function findDirectChild(node: XmlNode, tag: string): XmlNode | undefined {
  return node.children.find((c) => c.tagName === tag);
}

function findDirectChildren(node: XmlNode, tag: string): XmlNode[] {
  return node.children.filter((c) => c.tagName === tag);
}

export function findDescendant(node: XmlNode, tag: string): XmlNode | undefined {
  for (const c of node.children) {
    if (c.tagName === tag) return c;
    const nested = findDescendant(c, tag);
    if (nested) return nested;
  }
  return undefined;
}

function findChildPath(node: XmlNode, ...path: string[]): XmlNode | undefined {
  let cur: XmlNode | undefined = node;
  for (const seg of path) {
    if (!cur) return undefined;
    cur = findDirectChild(cur, seg);
  }
  return cur;
}

export function parseMusicXml(xmlText: string, fallbackTitle = 'MusicXML Score'): Piece {
  validateTextSize(xmlText);
  const root = parseXmlRoot(xmlText);

  if (root.tagName === 'score-timewise') {
    throw new Error('Timewise MusicXML (<score-timewise>) is not supported yet; export as partwise MusicXML.');
  }
  if (root.tagName !== 'score-partwise') {
    throw new Error('Unsupported MusicXML root element. Clave supports standard <score-partwise> scores.');
  }

  const workTitle = findChildPath(root, 'work', 'work-title')?.text;
  const movementTitle = findDirectChild(root, 'movement-title')?.text;
  const title = workTitle || movementTitle || fallbackTitle;

  const identification = findDirectChild(root, 'identification');
  const creators = identification ? findDirectChildren(identification, 'creator') : [];
  const composerNode =
    creators.find((c) => c.attrs.type === 'composer') ?? creators[0];
  const composer = composerNode?.text || 'MusicXML Import';

  let initialTimeSignature: [number, number] = [4, 4];
  let sharpsOrFlats = 0;
  let keySignature = 'C Major';
  let defaultTempo = 84;
  let tempoExplicitlySet = false;

  const firstSound = findDescendant(root, 'sound');
  if (firstSound?.attrs.tempo) {
    defaultTempo = clampTempo(parseFloat(firstSound.attrs.tempo));
    tempoExplicitlySet = true;
  } else {
    const metronomePerMin = findDescendant(root, 'per-minute')?.text;
    if (metronomePerMin) {
      defaultTempo = clampTempo(parseFloat(metronomePerMin));
      tempoExplicitlySet = true;
    }
  }

  const parts = findDirectChildren(root, 'part');
  if (parts.length === 0) {
    throw new Error('No <part> elements found. Clave supports standard partwise MusicXML.');
  }

  const notes: NoteEvent[] = [];
  let noteCounter = 0;
  const canonicalMeasureStarts: number[] = [];

  parts.forEach((partEl, partIdx) => {
    let divisions = 1;
    let measureStartBeat = 0;
    const measures = findDirectChildren(partEl, 'measure');
    let partTimeSig: [number, number] = [...initialTimeSignature] as [number, number];

    measures.forEach((measureEl, measureIdx) => {
      if (partIdx > 0 && canonicalMeasureStarts[measureIdx] !== undefined) {
        measureStartBeat = canonicalMeasureStarts[measureIdx];
      } else if (partIdx === 0) {
        canonicalMeasureStarts[measureIdx] = measureStartBeat;
      }

      const mAttr = findDirectChild(measureEl, 'attributes');
      if (mAttr) {
        const divText = findDirectChild(mAttr, 'divisions')?.text;
        if (divText) {
          const parsedDiv = parseFloat(divText);
          if (Number.isFinite(parsedDiv) && parsedDiv > 0) divisions = parsedDiv;
        }
        const keyNode = findDirectChild(mAttr, 'key');
        const fifthsText = keyNode ? findDirectChild(keyNode, 'fifths')?.text : undefined;
        if (fifthsText !== undefined && fifthsText !== '') {
          const fifths = parseInt(fifthsText, 10);
          if (Number.isFinite(fifths) && fifths >= -7 && fifths <= 7) {
            if (partIdx === 0 || sharpsOrFlats === 0) {
              sharpsOrFlats = fifths;
              const mode = findDirectChild(keyNode!, 'mode')?.text.toLowerCase();
              keySignature =
                (mode === 'minor' ? FIFTHS_TO_MINOR[fifths] : FIFTHS_TO_MAJOR[fifths]) ?? keySignature;
            }
          }
        }
        const timeNode = findDirectChild(mAttr, 'time');
        const beatsText = timeNode ? findDirectChild(timeNode, 'beats')?.text : undefined;
        const beatTypeText = timeNode ? findDirectChild(timeNode, 'beat-type')?.text : undefined;
        if (beatsText && beatTypeText) {
          const num = parseInt(beatsText, 10);
          const den = parseInt(beatTypeText, 10);
          if (num > 0 && den > 0) {
            partTimeSig = normalizeTimeSignature(num, den);
            if (partIdx === 0 && measureIdx === 0) {
              initialTimeSignature = [...partTimeSig] as [number, number];
            }
          }
        }
      }

      if (!tempoExplicitlySet) {
        const dirNode = findDirectChild(measureEl, 'direction');
        const measureSound = dirNode ? findDirectChild(dirNode, 'sound')?.attrs.tempo : undefined;
        if (measureSound) {
          defaultTempo = clampTempo(parseFloat(measureSound));
          tempoExplicitlySet = true;
        }
      }

      let cursorTicks = 0;
      let lastNoteStartTicks = 0;
      let maxTicksInMeasure = 0;

      for (const el of measureEl.children) {
        const tag = el.tagName;
        if (tag === 'backup') {
          const dur = parseFloat(findDirectChild(el, 'duration')?.text ?? '0') || 0;
          cursorTicks = Math.max(0, cursorTicks - dur);
        } else if (tag === 'forward') {
          const dur = parseFloat(findDirectChild(el, 'duration')?.text ?? '0') || 0;
          cursorTicks += dur;
          maxTicksInMeasure = Math.max(maxTicksInMeasure, cursorTicks);
        } else if (tag === 'note') {
          if (findDirectChild(el, 'grace')) continue;

          const isChord = Boolean(findDirectChild(el, 'chord'));
          const restNode = findDirectChild(el, 'rest');
          const isRest = Boolean(restNode);
          const rawDur = parseFloat(findDirectChild(el, 'duration')?.text ?? '0');
          const durTicks = Number.isFinite(rawDur) && rawDur > 0
            ? rawDur
            : isRest && restNode?.attrs.measure === 'yes'
              ? getBeatsPerMeasure(partTimeSig) * divisions
              : 0;

          const noteStartTicks = isChord ? lastNoteStartTicks : cursorTicks;

          if (!isChord) {
            lastNoteStartTicks = cursorTicks;
            cursorTicks += durTicks;
            maxTicksInMeasure = Math.max(maxTicksInMeasure, cursorTicks);
          }

          if (isRest) continue;

          const pitchEl = findDirectChild(el, 'pitch');
          if (!pitchEl) continue;

          const step = findDirectChild(pitchEl, 'step')?.text.toUpperCase() ?? '';
          const octaveStr = findDirectChild(pitchEl, 'octave')?.text ?? '';
          const alterStr = findDirectChild(pitchEl, 'alter')?.text ?? '0';
          const semitone = STEP_TO_SEMITONE[step];
          const octave = parseInt(octaveStr, 10);
          const alter = Math.round(parseFloat(alterStr) || 0);
          if (semitone === undefined || !Number.isFinite(octave)) continue;

          const midi = (octave + 1) * 12 + semitone + alter;
          const staffText = findDirectChild(el, 'staff')?.text;
          const staffNum = staffText ? parseInt(staffText, 10) : NaN;

          let hand: HandPart;
          let handAssignmentSource: HandAssignmentSource;
          let handAssignmentConfidence: HandAssignmentConfidence;
          if (staffNum === 1) {
            hand = 'right';
            handAssignmentSource = 'clef-voice';
            handAssignmentConfidence = 'high';
          } else if (staffNum === 2) {
            hand = 'left';
            handAssignmentSource = 'clef-voice';
            handAssignmentConfidence = 'high';
          } else if (parts.length >= 2) {
            hand = partIdx === 0 ? 'right' : 'left';
            handAssignmentSource = 'clef-voice';
            handAssignmentConfidence = 'medium';
          } else {
            hand = midi >= 60 ? 'right' : 'left';
            handAssignmentSource = 'pitch-fallback';
            handAssignmentConfidence = 'low';
          }

          const fingerText = findChildPath(el, 'notations', 'technical', 'fingering')?.text;
          const parsedFinger = fingerText ? parseInt(fingerText, 10) : NaN;
          const finger =
            Number.isFinite(parsedFinger) && parsedFinger >= 1 && parsedFinger <= 5
              ? parsedFinger
              : undefined;

          const startBeat = roundBeat(measureStartBeat + noteStartTicks / divisions);
          const durationBeats = Math.max(0.125, roundBeat(durTicks / divisions));

          const directTies = findDirectChildren(el, 'tie');
          const notationsNode = findDirectChild(el, 'notations');
          const notationTieds = notationsNode ? findDirectChildren(notationsNode, 'tied') : [];
          const hasTieStop =
            directTies.some((t) => t.attrs.type === 'stop') ||
            notationTieds.some((t) => t.attrs.type === 'stop');

          if (hasTieStop) {
            const prev = [...notes]
              .reverse()
              .find(
                (n) =>
                  n.midi === midi &&
                  n.hand === hand &&
                  Math.abs(n.startBeat + n.durationBeats - startBeat) < 0.05
              );
            if (prev) {
              prev.durationBeats = roundBeat(prev.durationBeats + durationBeats);
              continue;
            }
          }

          notes.push({
            id: `mxml-${noteCounter++}`,
            midi,
            startBeat,
            durationBeats,
            hand,
            finger,
            velocity: hand === 'right' ? 88 : 76,
            handAssignmentSource,
            handAssignmentConfidence,
          });
        }
      }

      const nominalMeasureBeats = getBeatsPerMeasure(partTimeSig);
      const actualMeasureBeats =
        maxTicksInMeasure > 0 ? maxTicksInMeasure / divisions : nominalMeasureBeats;
      measureStartBeat += actualMeasureBeats;
    });
  });

  return finalizePiece({
    idPrefix: 'mxml',
    title,
    composer,
    keySignature,
    sharpsOrFlats,
    timeSignature: initialTimeSignature,
    defaultTempo,
    notes,
    description: `Imported from partwise MusicXML score (${parts.length} part${parts.length === 1 ? '' : 's'}).`,
  });
}
