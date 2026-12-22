import {
  ALLOWED_OMR_EXTENSIONS,
  MAX_OMR_FILE_BYTES,
  type OmrOrientation,
  type OmrPageInspection,
  type OmrPdfKind,
  type OmrSourceFormat,
} from './types';

function extOf(fileName: string): string {
  const dot = fileName.lastIndexOf('.');
  return dot >= 0 ? fileName.slice(dot + 1).toLowerCase() : '';
}

function orientOf(width: number | null, height: number | null): OmrOrientation {
  if (!width || !height || width <= 0 || height <= 0) return 'unknown';
  if (Math.abs(width - height) / Math.max(width, height) < 0.05) return 'square';
  return height > width ? 'portrait' : 'landscape';
}

export function detectOmrSourceFormat(fileName: string, bytes: Uint8Array): OmrSourceFormat {
  if (bytes.byteLength >= 4) {
    // PDF: %PDF
    if (bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46) {
      return 'pdf';
    }
    // PNG: 89 50 4E 47
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) {
      return 'png';
    }
    // JPEG: FF D8 FF
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
      return 'jpeg';
    }
    // TIFF: II*\0 or MM\0*
    if (
      (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
      (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a)
    ) {
      return 'tiff';
    }
  }
  const ext = extOf(fileName);
  if (ext === 'png') return 'png';
  if (ext === 'jpg' || ext === 'jpeg') return 'jpeg';
  if (ext === 'tif' || ext === 'tiff') return 'tiff';
  if (ext === 'pdf') return 'pdf';
  return 'unknown';
}

function readPngDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.byteLength < 24) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16, false);
  const height = view.getUint32(20, false);
  if (width <= 0 || height <= 0 || width > 25000 || height > 25000) return null;
  return { width, height };
}

function readJpegDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  let offset = 2;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  while (offset + 9 < bytes.byteLength) {
    if (bytes[offset] !== 0xff) {
      offset += 1;
      continue;
    }
    const marker = bytes[offset + 1];
    if (marker === 0xd9 || marker === 0xda) break;
    const len = view.getUint16(offset + 2, false);
    if (len < 2 || offset + 2 + len > bytes.byteLength) break;
    // SOF0 / SOF1 / SOF2 markers
    if (marker === 0xc0 || marker === 0xc1 || marker === 0xc2) {
      const height = view.getUint16(offset + 5, false);
      const width = view.getUint16(offset + 7, false);
      if (width > 0 && height > 0) return { width, height };
    }
    offset += 2 + len;
  }
  return null;
}

function readTiffDimensions(bytes: Uint8Array): { width: number; height: number } | null {
  if (bytes.byteLength < 16) return null;
  const littleEndian = bytes[0] === 0x49 && bytes[1] === 0x49;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const ifdOffset = view.getUint32(4, littleEndian);
  if (ifdOffset + 2 > bytes.byteLength) return null;
  const entryCount = view.getUint16(ifdOffset, littleEndian);
  let width = 0;
  let height = 0;
  for (let i = 0; i < entryCount; i++) {
    const pos = ifdOffset + 2 + i * 12;
    if (pos + 12 > bytes.byteLength) break;
    const tag = view.getUint16(pos, littleEndian);
    const type = view.getUint16(pos + 2, littleEndian);
    const value = type === 3 ? view.getUint16(pos + 8, littleEndian) : view.getUint32(pos + 8, littleEndian);
    if (tag === 256) width = value;
    if (tag === 257) height = value;
  }
  if (width > 0 && height > 0) return { width, height };
  return null;
}

function inspectPdfStructure(bytes: Uint8Array): { pageCount: number; pdfKind: OmrPdfKind } {
  // Decode only up to first 2 MB for fast structural heuristic inspection
  const slice = bytes.subarray(0, Math.min(bytes.byteLength, 2 * 1024 * 1024));
  const text = new TextDecoder('latin1').decode(slice);
  const pageMatches = text.match(/\/Type\s*\/Page\b(?!s)/g);
  const pageCount = Math.max(1, pageMatches ? pageMatches.length : 1);
  const hasImageXObj = /\/Subtype\s*\/Image\b/.test(text);
  const hasFontsOrText = /\/Type\s*\/Font\b|\/Font\b|\bBT\b[\s\S]{0,400}\bTf\b/.test(text);

  let pdfKind: OmrPdfKind = 'scanned-image';
  if (hasImageXObj && hasFontsOrText) pdfKind = 'mixed';
  else if (hasFontsOrText && !hasImageXObj) pdfKind = 'vector-text';
  else if (hasImageXObj) pdfKind = 'scanned-image';

  return { pageCount, pdfKind };
}

export function inspectOmrInput(fileName: string, buffer: ArrayBuffer | Uint8Array): OmrPageInspection {
  const bytes = buffer instanceof Uint8Array ? buffer : new Uint8Array(buffer);
  const format = detectOmrSourceFormat(fileName, bytes);
  const warnings: string[] = [];
  const limitations: string[] = [
    'Built-in local OMR targets clean, high-contrast monophonic scans and simple single-staff piano notation.',
  ];

  if (bytes.byteLength === 0) {
    warnings.push('File is empty.');
  } else if (bytes.byteLength > MAX_OMR_FILE_BYTES) {
    warnings.push(`File exceeds ${Math.round(MAX_OMR_FILE_BYTES / (1024 * 1024))} MB safety limit.`);
  }

  if (format === 'unknown') {
    warnings.push(`Unsupported format. Accepted extensions: ${ALLOWED_OMR_EXTENSIONS.join(', ')}.`);
  }

  let widthPx: number | null = null;
  let heightPx: number | null = null;
  let pageCount = 1;
  let pdfKind: OmrPdfKind = 'not-pdf';
  let canDecodeInBrowser = false;

  if (format === 'png') {
    const dims = readPngDimensions(bytes);
    widthPx = dims?.width ?? null;
    heightPx = dims?.height ?? null;
    canDecodeInBrowser = true;
  } else if (format === 'jpeg') {
    const dims = readJpegDimensions(bytes);
    widthPx = dims?.width ?? null;
    heightPx = dims?.height ?? null;
    canDecodeInBrowser = true;
  } else if (format === 'tiff') {
    const dims = readTiffDimensions(bytes);
    widthPx = dims?.width ?? null;
    heightPx = dims?.height ?? null;
    canDecodeInBrowser = false;
    warnings.push('Most browsers cannot decode raw TIFF pixels directly without a codec; convert page scans to PNG or JPEG for recognition.');
  } else if (format === 'pdf') {
    const pdf = inspectPdfStructure(bytes);
    pageCount = pdf.pageCount;
    pdfKind = pdf.pdfKind;
    canDecodeInBrowser = false;
    if (pdfKind === 'vector-text') {
      warnings.push('Detected a vector/text PDF. Prefer exporting MusicXML from the notation source whenever possible, or rasterize pages to PNG/JPEG at ~300 DPI.');
    } else if (pdfKind === 'mixed') {
      warnings.push('Detected a mixed vector + scanned-image PDF. Export individual pages as PNG/JPEG for local recognition.');
    } else {
      warnings.push('Detected a scanned-image PDF. Export individual pages as PNG/JPEG (~300 DPI) for local browser recognition.');
    }
  }

  const estimatedDpi =
    widthPx && heightPx ? Math.round(Math.max(widthPx, heightPx) / 11) : null;
  if (widthPx !== null && heightPx !== null && Math.max(widthPx, heightPx) < 900) {
    warnings.push('Low resolution scan detected — aim for at least 150–300 DPI for reliable staff and notehead recognition.');
  }

  return {
    format,
    fileName,
    sizeBytes: bytes.byteLength,
    pageCount,
    widthPx,
    heightPx,
    orientation: orientOf(widthPx, heightPx),
    pdfKind,
    estimatedDpi,
    contrastScore: null,
    canDecodeInBrowser,
    warnings,
    limitations,
  };
}
