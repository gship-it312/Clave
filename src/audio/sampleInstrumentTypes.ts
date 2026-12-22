export const SAMPLE_LIBRARY_SCHEMA_VERSION = 1;

export const MAX_SAMPLE_FILE_BYTES = 10 * 1024 * 1024; // 10 MB per sample
export const MAX_SAMPLE_DURATION_SEC = 30;
export const MAX_SAMPLES_COUNT = 256;
export const MAX_INSTRUMENTS_COUNT = 64;
export const MAX_ZONES_PER_INSTRUMENT = 128;

export const MAX_CLAVEPACK_ARCHIVE_BYTES = 50 * 1024 * 1024; // 50 MB total archive
export const MAX_CLAVEPACK_FILE_COUNT = 128;
export const MAX_CLAVEPACK_ENTRY_BYTES = 10 * 1024 * 1024; // 10 MB uncompressed per entry
export const MAX_CLAVEPACK_UNCOMPRESSED_BYTES = 100 * 1024 * 1024; // 100 MB total uncompressed payload
export const MAX_CLAVEPACK_METADATA_BYTES = 2 * 1024 * 1024; // 2 MB per JSON metadata entry

export const ALLOWED_SAMPLE_EXTENSIONS = [
  'wav',
  'mp3',
  'ogg',
  'flac',
  'm4a',
  'webm',
] as const;

export const ALLOWED_SAMPLE_MIME_TYPES = [
  'audio/wav',
  'audio/wave',
  'audio/x-wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/ogg',
  'application/ogg',
  'audio/flac',
  'audio/x-flac',
  'audio/mp4',
  'audio/x-m4a',
  'audio/aac',
  'audio/webm',
] as const;

export const FORBIDDEN_ARCHIVE_EXTENSIONS = [
  'js',
  'mjs',
  'cjs',
  'ts',
  'tsx',
  'jsx',
  'html',
  'htm',
  'svg',
  'sh',
  'bat',
  'cmd',
  'ps1',
  'exe',
  'dll',
  'so',
  'dylib',
  'wasm',
  'py',
  'php',
  'rb',
] as const;

export type SampleCategory =
  | 'piano'
  | 'keys'
  | 'strings'
  | 'guitar'
  | 'winds'
  | 'percussion'
  | 'synth'
  | 'voice'
  | 'other';

export interface AdsrEnvelope {
  attackSec: number;
  decaySec: number;
  sustainLevel: number;
  releaseSec: number;
}

export interface SampleAssetRecord {
  id: string;
  name: string;
  fileName: string;
  extension: (typeof ALLOWED_SAMPLE_EXTENSIONS)[number];
  mimeType: string;
  sizeBytes: number;
  durationSec: number;
  sampleRate: number;
  channels: number;
  detectedRootMidi: number;
  category: SampleCategory;
  tags: string[];
  favorite: boolean;
  license: string;
  sourceAttribution: string;
  sha256: string;
  createdAt: string;
  updatedAt: string;
}

export interface SampleZone {
  id: string;
  sampleId: string;
  rootMidi: number;
  lowMidi: number;
  highMidi: number;
  lowVelocity: number;
  highVelocity: number;
  /** Velocity crossfade width (0-64 MIDI velocity units) inside zone boundaries. */
  velocityCrossfade: number;
  gainDb: number;
  /** Stereo pan (-1 left to +1 right). */
  pan: number;
  transposeSemitones: number;
  fineTuneCents: number;
  loopEnabled: boolean;
  loopStartSec: number;
  loopEndSec: number;
  adsr: AdsrEnvelope;
}

export interface CustomInstrument {
  id: string;
  name: string;
  description: string;
  category: SampleCategory;
  tags: string[];
  favorite: boolean;
  version: number;
  license: string;
  author: string;
  masterGainDb: number;
  zones: SampleZone[];
  createdAt: string;
  updatedAt: string;
}

export interface SampleLibraryState {
  schemaVersion: number;
  samples: SampleAssetRecord[];
  instruments: CustomInstrument[];
  activeInstrumentId: string | null;
}

export interface ClavePackFileEntry {
  path: string;
  sha256: string;
  sizeBytes: number;
  mimeType: string;
}

export interface ClavePackManifest {
  format: 'clavepack';
  version: 1;
  name: string;
  author: string;
  license: string;
  sourceAttribution: string;
  createdAt: string;
  files: ClavePackFileEntry[];
}

export interface ClavePackMapping {
  instrument: CustomInstrument;
  samples: SampleAssetRecord[];
}

export const DEFAULT_ADSR: Readonly<AdsrEnvelope> = {
  attackSec: 0.005,
  decaySec: 0.35,
  sustainLevel: 0.72,
  releaseSec: 0.25,
};

export const SAMPLE_CATEGORY_OPTIONS: ReadonlyArray<{
  id: SampleCategory;
  label: string;
}> = [
  { id: 'piano', label: 'Piano' },
  { id: 'keys', label: 'Keys' },
  { id: 'strings', label: 'Strings' },
  { id: 'guitar', label: 'Guitar' },
  { id: 'winds', label: 'Winds' },
  { id: 'percussion', label: 'Percussion' },
  { id: 'synth', label: 'Synth' },
  { id: 'voice', label: 'Voice' },
  { id: 'other', label: 'Other' },
];
