import type { PitchSpelling } from '../musicModel';

export type OmrSourceFormat = 'png' | 'jpeg' | 'tiff' | 'pdf' | 'unknown';
export type OmrPdfKind = 'vector-text' | 'scanned-image' | 'mixed' | 'not-pdf';
export type OmrOrientation = 'portrait' | 'landscape' | 'square' | 'unknown';
export type OmrClef = 'treble' | 'bass';
export type OmrLayoutMode = 'auto' | 'single-treble' | 'single-bass' | 'grand-staff';
export type OmrAccidental = 'natural' | 'sharp' | 'flat' | 'none';
export type OmrEventKind = 'note' | 'rest';

export interface OmrKeySignatureOption {
  fifths: number;
  label: string;
  shortLabel: string;
}

export const OMR_KEY_SIGNATURES: ReadonlyArray<OmrKeySignatureOption> = [
  { fifths: -7, label: 'Cb Major / Ab Minor (7♭)', shortLabel: 'Cb' },
  { fifths: -6, label: 'Gb Major / Eb Minor (6♭)', shortLabel: 'Gb' },
  { fifths: -5, label: 'Db Major / Bb Minor (5♭)', shortLabel: 'Db' },
  { fifths: -4, label: 'Ab Major / F Minor (4♭)', shortLabel: 'Ab' },
  { fifths: -3, label: 'Eb Major / C Minor (3♭)', shortLabel: 'Eb' },
  { fifths: -2, label: 'Bb Major / G Minor (2♭)', shortLabel: 'Bb' },
  { fifths: -1, label: 'F Major / D Minor (1♭)', shortLabel: 'F' },
  { fifths: 0, label: 'C Major / A Minor (0)', shortLabel: 'C' },
  { fifths: 1, label: 'G Major / E Minor (1♯)', shortLabel: 'G' },
  { fifths: 2, label: 'D Major / B Minor (2♯)', shortLabel: 'D' },
  { fifths: 3, label: 'A Major / F# Minor (3♯)', shortLabel: 'A' },
  { fifths: 4, label: 'E Major / C# Minor (4♯)', shortLabel: 'E' },
  { fifths: 5, label: 'B Major / G# Minor (5♯)', shortLabel: 'B' },
  { fifths: 6, label: 'F# Major / D# Minor (6♯)', shortLabel: 'F#' },
  { fifths: 7, label: 'C# Major / A# Minor (7♯)', shortLabel: 'C#' },
];

export const MAX_OMR_FILE_BYTES = 25 * 1024 * 1024; // 25 MB safety limit
export const ALLOWED_OMR_EXTENSIONS = ['pdf', 'png', 'jpg', 'jpeg', 'tif', 'tiff'] as const;

export interface OmrBoundingBox {
  /** Pixel coordinates on the preprocessed page image. */
  x: number;
  y: number;
  width: number;
  height: number;
  /** Normalized 0..1 coordinates relative to image dimensions for responsive overlays. */
  normX: number;
  normY: number;
  normWidth: number;
  normHeight: number;
}

export interface OmrGrayImage {
  width: number;
  height: number;
  /** Row-major luminance values (0 = black, 255 = white). */
  data: Uint8ClampedArray;
}

export interface OmrPageInspection {
  format: OmrSourceFormat;
  fileName: string;
  sizeBytes: number;
  pageCount: number;
  widthPx: number | null;
  heightPx: number | null;
  orientation: OmrOrientation;
  pdfKind: OmrPdfKind;
  estimatedDpi: number | null;
  contrastScore: number | null;
  canDecodeInBrowser: boolean;
  warnings: string[];
  limitations: string[];
}

export interface OmrPreprocessingReport {
  originalWidth: number;
  originalHeight: number;
  skewAngleDeg: number;
  contrastStretchApplied: boolean;
  denoisedPixels: number;
  pageBounds: OmrBoundingBox;
  binaryThreshold: number;
}

export interface OmrStaffSystem {
  id: string;
  index: number;
  systemIndex?: number;
  lineYs: [number, number, number, number, number];
  lineSpacing: number;
  topY: number;
  bottomY: number;
  leftX: number;
  rightX: number;
  clef: OmrClef;
  barlineXs: number[];
  confidence: number;
}

export interface OmrRecognizedEvent {
  id: string;
  kind: OmrEventKind;
  pageIndex: number;
  staffId: string;
  systemIndex: number;
  measure: number;
  voice: 1 | 2;
  clef: OmrClef;
  startBeat: number;
  durationBeats: number;
  /** Null for rests. */
  midi: number | null;
  pitchSpelling: PitchSpelling | null;
  accidental: OmrAccidental;
  confidence: number;
  bbox: OmrBoundingBox;
  source: 'recognized' | 'manual';
  warnings: string[];
}

export interface OmrRecognitionResult {
  engineId: string;
  engineVersion: string;
  inspection: OmrPageInspection;
  preprocessing: OmrPreprocessingReport;
  staves: OmrStaffSystem[];
  events: OmrRecognizedEvent[];
  overallConfidence: number;
  warnings: string[];
  layoutMode?: OmrLayoutMode;
  keySignatureFifths?: number;
}

export interface OmrEngineBenchmarkEntry {
  id: string;
  name: string;
  license: string;
  runtime: string;
  status: 'active-local' | 'candidate-future';
  strengths: string;
  limitations: string;
}

export const OMR_ENGINE_BENCHMARKS: ReadonlyArray<OmrEngineBenchmarkEntry> = [
  {
    id: 'clave-omr-draft-v2',
    name: 'Clave Built-in Local Draft Scanner',
    license: 'In-repo (local-first)',
    runtime: 'Browser / Node (pure TypeScript, zero network)',
    status: 'active-local',
    strengths: 'Instant local preprocessing, staff/barline/notehead detection, basic chord stacking, Grand Staff pairing, key-signature mapping, and zero cloud dependency.',
    limitations: 'Draft scanner for clean, high-contrast images (melodies, simple chords, basic Grand Staff). Use MusicXML / MXL / MIDI for complex engraved polyphonic piano scores.',
  },
  {
    id: 'pdfjs-raster',
    name: 'PDF.js (optional future PDF rasterizer)',
    license: 'Apache-2.0',
    runtime: 'Browser Worker (local)',
    status: 'candidate-future',
    strengths: 'Standard browser rendering of vector/scanned PDF pages to canvas for OMR input.',
    limitations: 'Large bundle footprint (~400 KB+); currently Clave inspects PDFs natively and prompts for PNG/JPEG page scans when needed.',
  },
  {
    id: 'oemer',
    name: 'oemer (optional desktop/WASM candidate)',
    license: 'MIT',
    runtime: 'Python / ONNX Runtime',
    status: 'candidate-future',
    strengths: 'Strong end-to-end neural detection of polyphonic staves, stems, beams, and accidentals.',
    limitations: 'Heavy model weights (tens of MB), unsuitable for default offline PWA precache.',
  },
  {
    id: 'audiveris',
    name: 'Audiveris (external desktop reference)',
    license: 'AGPL-3.0',
    runtime: 'JVM Desktop',
    status: 'candidate-future',
    strengths: 'Mature multi-page MusicXML export for engraved orchestral/piano scores.',
    limitations: 'Desktop-only and AGPL-3.0 copyleft; incompatible with direct client bundling.',
  },
];
