import { unzipSync } from 'fflate';
import { MAX_IMPORT_FILE_BYTES } from './importers/shared';
import { findDescendant, parseXmlRoot } from './importers/musicXmlImporter';

const MAX_MXL_ENTRY_BYTES = 20 * 1024 * 1024; // 20 MB uncompressed cap
const MXL_ERROR_MESSAGE = 'This .mxl archive does not contain a MusicXML score.';
const CONTAINER_XML_PATH = 'META-INF/container.xml';

function isSafeZipEntryPath(entryPath: string): boolean {
  if (!entryPath || entryPath.trim().length === 0) return false;
  if (entryPath.startsWith('/') || entryPath.includes('\\') || entryPath.includes('..')) {
    return false;
  }
  return true;
}

export function extractMusicXmlFromMxl(buffer: ArrayBuffer): string {
  if (!(buffer instanceof ArrayBuffer) || buffer.byteLength === 0 || buffer.byteLength > MAX_IMPORT_FILE_BYTES) {
    throw new Error(MXL_ERROR_MESSAGE);
  }

  try {
    const bytes = new Uint8Array(buffer);
    let containerOversized = false;
    let firstFallbackPath: string | null = null;

    const containerEntries = unzipSync(bytes, {
      filter: (info) => {
        if (info.name === CONTAINER_XML_PATH) {
          if (info.originalSize > MAX_MXL_ENTRY_BYTES) {
            containerOversized = true;
            return false;
          }
          return true;
        }
        if (
          firstFallbackPath === null &&
          !info.name.toLowerCase().startsWith('meta-inf/') &&
          /\.(musicxml|xml)$/i.test(info.name)
        ) {
          firstFallbackPath = info.name;
        }
        return false;
      },
    });

    if (containerOversized) {
      throw new Error(MXL_ERROR_MESSAGE);
    }

    let targetPath: string | null = null;
    const containerBytes = containerEntries[CONTAINER_XML_PATH];

    if (containerBytes) {
      if (containerBytes.byteLength > MAX_MXL_ENTRY_BYTES) {
        throw new Error(MXL_ERROR_MESSAGE);
      }
      const containerText = new TextDecoder().decode(containerBytes);
      const containerRoot = parseXmlRoot(containerText);
      const rootfileNode = findDescendant(containerRoot, 'rootfile');
      const fullPath = rootfileNode?.attrs['full-path']?.trim() ?? '';
      if (!isSafeZipEntryPath(fullPath)) {
        throw new Error(MXL_ERROR_MESSAGE);
      }
      targetPath = fullPath;
    } else if (firstFallbackPath !== null) {
      if (!isSafeZipEntryPath(firstFallbackPath)) {
        throw new Error(MXL_ERROR_MESSAGE);
      }
      targetPath = firstFallbackPath;
    }

    if (!targetPath) {
      throw new Error(MXL_ERROR_MESSAGE);
    }

    let entryRejected = false;
    const targetEntries = unzipSync(bytes, {
      filter: (info) => {
        if (info.name !== targetPath) return false;
        if (!isSafeZipEntryPath(info.name) || info.originalSize > MAX_MXL_ENTRY_BYTES) {
          entryRejected = true;
          return false;
        }
        return true;
      },
    });

    if (entryRejected) {
      throw new Error(MXL_ERROR_MESSAGE);
    }

    const scoreBytes = targetEntries[targetPath];
    if (!scoreBytes || scoreBytes.byteLength === 0 || scoreBytes.byteLength > MAX_MXL_ENTRY_BYTES) {
      throw new Error(MXL_ERROR_MESSAGE);
    }

    return new TextDecoder().decode(scoreBytes);
  } catch {
    throw new Error(MXL_ERROR_MESSAGE);
  }
}
