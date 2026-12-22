import {
  ALLOWED_SAMPLE_EXTENSIONS,
  ALLOWED_SAMPLE_MIME_TYPES,
  DEFAULT_ADSR,
  FORBIDDEN_ARCHIVE_EXTENSIONS,
  MAX_SAMPLE_DURATION_SEC,
  MAX_SAMPLE_FILE_BYTES,
  type AdsrEnvelope,
  type SampleZone,
} from './sampleInstrumentTypes';

type AllowedSampleExtension = (typeof ALLOWED_SAMPLE_EXTENSIONS)[number];

const NOTE_SEMITONES: Readonly<Record<string, number>> = {
  C: 0,
  D: 2,
  E: 4,
  F: 5,
  G: 7,
  A: 9,
  B: 11,
};

export interface SampleValidationResult {
  ok: boolean;
  errors: string[];
  extension?: AllowedSampleExtension;
  normalizedMimeType?: string;
}

export function extractFileExtension(fileName: string): string {
  const clean = fileName.trim();
  const lastDot = clean.lastIndexOf('.');
  if (lastDot < 0 || lastDot === clean.length - 1) return '';
  return clean.slice(lastDot + 1).toLowerCase();
}

export function isAllowedSampleExtension(ext: string): ext is AllowedSampleExtension {
  return (ALLOWED_SAMPLE_EXTENSIONS as readonly string[]).includes(ext.toLowerCase());
}

export function isForbiddenArchiveExtension(ext: string): boolean {
  return (FORBIDDEN_ARCHIVE_EXTENSIONS as readonly string[]).includes(ext.toLowerCase());
}

export function inferMimeTypeFromExtension(ext: AllowedSampleExtension): string {
  switch (ext) {
    case 'wav':
      return 'audio/wav';
    case 'mp3':
      return 'audio/mpeg';
    case 'ogg':
      return 'audio/ogg';
    case 'flac':
      return 'audio/flac';
    case 'm4a':
      return 'audio/mp4';
    case 'webm':
      return 'audio/webm';
  }
}

export function hasRecognizedAudioMagicBytes(bytes: Uint8Array): boolean {
  if (bytes.byteLength < 4) return false;
  const b0 = bytes[0];
  const b1 = bytes[1];
  const b2 = bytes[2];
  const b3 = bytes[3];

  // RIFF (WAV)
  if (b0 === 0x52 && b1 === 0x49 && b2 === 0x46 && b3 === 0x46) {
    return bytes.byteLength >= 12 && bytes[8] === 0x57 && bytes[9] === 0x41 && bytes[10] === 0x56 && bytes[11] === 0x45;
  }
  // ID3 tag (MP3)
  if (b0 === 0x49 && b1 === 0x44 && b2 === 0x33) return true;
  // MPEG audio frame sync (MP3)
  if (b0 === 0xff && (b1 & 0xe0) === 0xe0) return true;
  // OggS (OGG)
  if (b0 === 0x4f && b1 === 0x67 && b2 === 0x67 && b3 === 0x53) return true;
  // fLaC (FLAC)
  if (b0 === 0x66 && b1 === 0x4c && b2 === 0x61 && b3 === 0x43) return true;
  // WebM / Matroska EBML header
  if (b0 === 0x1a && b1 === 0x45 && b2 === 0xdf && b3 === 0xa3) return true;
  // MP4 / M4A ftyp box at offset 4
  if (bytes.byteLength >= 8 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
    return true;
  }
  return false;
}

export function validateSampleBinary(params: {
  fileName: string;
  mimeType?: string;
  bytes: Uint8Array;
  durationSec?: number;
  requireMagicBytes?: boolean;
}): SampleValidationResult {
  const errors: string[] = [];
  const ext = extractFileExtension(params.fileName);

  if (!ext || !isAllowedSampleExtension(ext)) {
    errors.push(
      `Unsupported sample format ".${ext || 'unknown'}". Allowed: ${ALLOWED_SAMPLE_EXTENSIONS.join(', ')}.`
    );
  }

  if (params.bytes.byteLength === 0) {
    errors.push('Sample file is empty.');
  } else if (params.bytes.byteLength > MAX_SAMPLE_FILE_BYTES) {
    errors.push(`Sample exceeds ${Math.round(MAX_SAMPLE_FILE_BYTES / (1024 * 1024))} MB limit.`);
  }

  const normalizedMime = params.mimeType?.trim().toLowerCase() ?? '';
  if (
    normalizedMime &&
    normalizedMime !== 'application/octet-stream' &&
    !(ALLOWED_SAMPLE_MIME_TYPES as readonly string[]).includes(normalizedMime)
  ) {
    errors.push(`Unsupported media type "${params.mimeType}".`);
  }

  if (params.requireMagicBytes !== false && params.bytes.byteLength > 0 && !hasRecognizedAudioMagicBytes(params.bytes)) {
    errors.push('File header does not match a supported audio format.');
  }

  if (
    params.durationSec !== undefined &&
    (!Number.isFinite(params.durationSec) || params.durationSec <= 0 || params.durationSec > MAX_SAMPLE_DURATION_SEC)
  ) {
    errors.push(`Sample duration must be between 0 and ${MAX_SAMPLE_DURATION_SEC} seconds.`);
  }

  if (errors.length > 0 || !isAllowedSampleExtension(ext)) {
    return { ok: false, errors };
  }

  return {
    ok: true,
    errors: [],
    extension: ext,
    normalizedMimeType:
      normalizedMime && (ALLOWED_SAMPLE_MIME_TYPES as readonly string[]).includes(normalizedMime)
        ? normalizedMime
        : inferMimeTypeFromExtension(ext),
  };
}

export function inferRootMidiFromFileName(fileName: string, fallbackMidi = 60): number {
  const stem = fileName.replace(/\.[^.]+$/, '');
  const match = stem.match(/(?:^|[^A-Za-z0-9])([A-Ga-g])([#bs]?)(-?\d)(?:$|[^A-Za-z0-9])/);
  if (match) {
    const letter = match[1].toUpperCase();
    const accRaw = match[2];
    const octave = parseInt(match[3], 10);
    if (Number.isInteger(octave) && octave >= -1 && octave <= 9) {
      let alter = 0;
      if (accRaw === '#' || accRaw === 's' || accRaw === 'S') alter = 1;
      else if (accRaw === 'b') alter = -1;
      const midi = (octave + 1) * 12 + NOTE_SEMITONES[letter] + alter;
      if (midi >= 0 && midi <= 127) return midi;
    }
  }
  return Math.max(0, Math.min(127, Math.round(fallbackMidi)));
}

function stripControlChars(input: string, replaceWith: string): string {
  let out = '';
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    out += code <= 0x1f || code === 0x7f ? replaceWith : input[i];
  }
  return out;
}

export function sanitizeDisplayName(input: string, fallback: string, maxLength = 80): string {
  const cleaned = stripControlChars(input, ' ').replace(/\s+/g, ' ').trim();
  if (!cleaned) return fallback;
  return cleaned.slice(0, maxLength);
}

export function sanitizeTags(tags: readonly string[]): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const raw of tags) {
    const cleaned = stripControlChars(raw, '').trim().toLowerCase().slice(0, 32);
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    out.push(cleaned);
    if (out.length >= 16) break;
  }
  return out;
}

export function clampAdsr(input?: Partial<AdsrEnvelope>): AdsrEnvelope {
  const attackSec = Number.isFinite(input?.attackSec) ? Math.max(0.001, Math.min(4, input!.attackSec!)) : DEFAULT_ADSR.attackSec;
  const decaySec = Number.isFinite(input?.decaySec) ? Math.max(0.01, Math.min(10, input!.decaySec!)) : DEFAULT_ADSR.decaySec;
  const sustainLevel = Number.isFinite(input?.sustainLevel) ? Math.max(0, Math.min(1, input!.sustainLevel!)) : DEFAULT_ADSR.sustainLevel;
  const releaseSec = Number.isFinite(input?.releaseSec) ? Math.max(0.01, Math.min(10, input!.releaseSec!)) : DEFAULT_ADSR.releaseSec;
  return { attackSec, decaySec, sustainLevel, releaseSec };
}

export function dbToLinearGain(db: number): number {
  if (!Number.isFinite(db)) return 1;
  const clamped = Math.max(-48, Math.min(12, db));
  return Math.pow(10, clamped / 20);
}

export function computeZonePlaybackRate(
  targetMidi: number,
  zone: Pick<SampleZone, 'rootMidi' | 'transposeSemitones' | 'fineTuneCents'>
): number {
  const semitoneOffset = targetMidi - zone.rootMidi + zone.transposeSemitones + zone.fineTuneCents / 100;
  return Math.max(0.125, Math.min(8, Math.pow(2, semitoneOffset / 12)));
}

export interface MatchedSampleZone {
  zone: SampleZone;
  crossfadeGain: number;
  playbackRate: number;
}

/**
 * Finds all matching velocity/key zones for a MIDI note-on event and computes
 * smooth velocity crossfade gain multipliers (0..1) inside each zone edge.
 */
export function matchZonesForNote(
  zones: readonly SampleZone[],
  midi: number,
  velocity: number
): MatchedSampleZone[] {
  const clampedMidi = Math.max(0, Math.min(127, Math.round(midi)));
  const clampedVel = Math.max(1, Math.min(127, Math.round(velocity)));
  const matches: MatchedSampleZone[] = [];

  for (const zone of zones) {
    if (clampedMidi < zone.lowMidi || clampedMidi > zone.highMidi) continue;
    if (clampedVel < zone.lowVelocity || clampedVel > zone.highVelocity) continue;

    let crossfadeGain = 1;
    const xfade = Math.max(0, Math.min(64, Math.round(zone.velocityCrossfade)));
    if (xfade > 0) {
      if (zone.lowVelocity > 1 && clampedVel < zone.lowVelocity + xfade) {
        const t = (clampedVel - zone.lowVelocity + 1) / (xfade + 1);
        crossfadeGain = Math.min(crossfadeGain, Math.sin((t * Math.PI) / 2));
      }
      if (zone.highVelocity < 127 && clampedVel > zone.highVelocity - xfade) {
        const t = (zone.highVelocity - clampedVel + 1) / (xfade + 1);
        crossfadeGain = Math.min(crossfadeGain, Math.sin((t * Math.PI) / 2));
      }
    }

    matches.push({
      zone,
      crossfadeGain: Math.max(0.05, Math.min(1, crossfadeGain)),
      playbackRate: computeZonePlaybackRate(clampedMidi, zone),
    });
  }

  return matches;
}

export async function computeSha256Hex(bytes: Uint8Array): Promise<string> {
  const subtle = globalThis.crypto?.subtle;
  if (subtle && typeof subtle.digest === 'function') {
    const copy = new Uint8Array(bytes.byteLength);
    copy.set(bytes);
    const digest = await subtle.digest('SHA-256', copy.buffer);
    return Array.from(new Uint8Array(digest))
      .map((b) => b.toString(16).padStart(2, '0'))
      .join('');
  }
  throw new Error('Web Crypto SHA-256 is unavailable in this environment.');
}

export function createMinimalWavBytes(options?: {
  durationSec?: number;
  sampleRate?: number;
  frequencyHz?: number;
}): Uint8Array {
  const sampleRate = options?.sampleRate ?? 22050;
  const durationSec = options?.durationSec ?? 0.25;
  const frequencyHz = options?.frequencyHz ?? 261.63;
  const numSamples = Math.max(1, Math.round(sampleRate * durationSec));
  const dataBytes = numSamples * 2;
  const buffer = new ArrayBuffer(44 + dataBytes);
  const view = new DataView(buffer);

  const writeStr = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i++) {
      view.setUint8(offset + i, value.charCodeAt(i));
    }
  };

  writeStr(0, 'RIFF');
  view.setUint32(4, 36 + dataBytes, true);
  writeStr(8, 'WAVE');
  writeStr(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeStr(36, 'data');
  view.setUint32(40, dataBytes, true);

  for (let i = 0; i < numSamples; i++) {
    const t = i / sampleRate;
    const env = Math.exp(-t * 8);
    const sample = Math.sin(2 * Math.PI * frequencyHz * t) * env * 0.5;
    view.setInt16(44 + i * 2, Math.max(-32768, Math.min(32767, Math.round(sample * 32767))), true);
  }

  return new Uint8Array(buffer);
}
