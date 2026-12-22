import { MAX_IMPORT_FILE_BYTES } from './importers/shared';
import { findDescendant, parseXmlRoot } from './importers/musicXmlImporter';
import { isSafeArchiveEntryPath, readZipEntriesWithLimits } from './zipSafety';

const MAX_MXL_ENTRY_BYTES = 20 * 1024 * 1024; // 20 MB uncompressed per-entry cap
const MAX_MXL_TOTAL_BYTES = 40 * 1024 * 1024; // 40 MB cumulative cap against multi-entry bombs
const MAX_MXL_FILE_COUNT = 256;
const MXL_ERROR_MESSAGE = 'This .mxl archive does not contain a MusicXML score.';
const CONTAINER_XML_PATH = 'META-INF/container.xml';

function isCandidateScorePath(entryName: string): boolean {
  return !entryName.toLowerCase().startsWith('meta-inf/') && /\.(musicxml|xml)$/i.test(entryName);
}

export function extractMusicXmlFromMxl(buffer: ArrayBuffer): string {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength === 0 || buffer.byteLength > MAX_IMPORT_FILE_BYTES) {
    throw new Error(MXL_ERROR_MESSAGE);
  }

  try {
    const bytes = new Uint8Array(buffer);
    const entries = readZipEntriesWithLimits(bytes, {
      maxFileCount: MAX_MXL_FILE_COUNT,
      maxTotalBytes: MAX_MXL_TOTAL_BYTES,
      getEntryLimit: (entryName) => {
        if (entryName === CONTAINER_XML_PATH) {
          return MAX_MXL_ENTRY_BYTES;
        }
        if (isCandidateScorePath(entryName)) {
          if (!isSafeArchiveEntryPath(entryName)) {
            throw new Error(MXL_ERROR_MESSAGE);
          }
          return MAX_MXL_ENTRY_BYTES;
        }
        return null;
      },
      onFileCountLimitExceeded: () => new Error(MXL_ERROR_MESSAGE),
      onDuplicateEntry: () => new Error(MXL_ERROR_MESSAGE),
      onEntryLimitExceeded: () => new Error(MXL_ERROR_MESSAGE),
      onTotalLimitExceeded: () => new Error(MXL_ERROR_MESSAGE),
    });

    let targetPath: string | null = null;
    const containerBytes = entries[CONTAINER_XML_PATH];

    if (containerBytes) {
      if (containerBytes.byteLength > MAX_MXL_ENTRY_BYTES) {
        throw new Error(MXL_ERROR_MESSAGE);
      }
      const containerText = new TextDecoder().decode(containerBytes);
      const containerRoot = parseXmlRoot(containerText);
      const rootfileNode = findDescendant(containerRoot, 'rootfile');
      const fullPath = rootfileNode?.attrs['full-path']?.trim() ?? '';
      if (!isSafeArchiveEntryPath(fullPath)) {
        throw new Error(MXL_ERROR_MESSAGE);
      }
      targetPath = fullPath;
    } else {
      const fallbackPath = Object.keys(entries).find((name) => isCandidateScorePath(name)) ?? null;
      if (fallbackPath !== null) {
        if (!isSafeArchiveEntryPath(fallbackPath)) {
          throw new Error(MXL_ERROR_MESSAGE);
        }
        targetPath = fallbackPath;
      }
    }

    if (!targetPath) {
      throw new Error(MXL_ERROR_MESSAGE);
    }

    const scoreBytes = entries[targetPath];
    if (!scoreBytes || scoreBytes.byteLength === 0 || scoreBytes.byteLength > MAX_MXL_ENTRY_BYTES) {
      throw new Error(MXL_ERROR_MESSAGE);
    }

    return new TextDecoder().decode(scoreBytes);
  } catch {
    throw new Error(MXL_ERROR_MESSAGE);
  }
}
