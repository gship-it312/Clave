import { Unzip, UnzipInflate } from 'fflate';

function hasControlCharacters(value: string): boolean {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code <= 0x1f || code === 0x7f) return true;
  }
  return false;
}

/**
 * Validates that a ZIP archive entry path cannot escape its target container,
 * inject control characters, or rely on drive letters / relative dot segments.
 */
export function isSafeArchiveEntryPath(entryPath: string): boolean {
  if (!entryPath || entryPath.trim().length === 0) return false;
  if (hasControlCharacters(entryPath)) return false;
  if (entryPath.startsWith('/') || entryPath.includes('\\') || entryPath.includes('..')) {
    return false;
  }
  if (entryPath.includes(':') || entryPath.startsWith('./')) return false;
  const segments = entryPath.split('/');
  if (segments.some((segment) => !segment || segment === '.' || segment === '..')) {
    return false;
  }
  return true;
}

export interface ReadZipEntriesOptions {
  maxFileCount: number;
  maxTotalBytes: number;
  /**
   * Returns the maximum allowed uncompressed byte size for this entry,
   * or `null` to skip the entry without decompressing it.
   * May throw a domain-specific Error to reject the archive immediately.
   */
  getEntryLimit?: (entryName: string, declaredSize?: number) => number | null;
  onFileCountLimitExceeded?: (maxFileCount: number) => Error;
  onDuplicateEntry?: (entryName: string) => Error;
  onEntryLimitExceeded?: (entryName: string, limitBytes: number) => Error;
  onTotalLimitExceeded?: (maxTotalBytes: number) => Error;
}

function concatChunks(chunks: Uint8Array[], totalLength: number): Uint8Array {
  if (chunks.length === 0) return new Uint8Array(0);
  if (chunks.length === 1) return chunks[0];
  const merged = new Uint8Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return merged;
}

const STREAM_SLICE_BYTES = 64 * 1024;

/**
 * Streams a ZIP archive through fflate's `Unzip` + `UnzipInflate` and enforces
 * entry count, duplicate name, per-entry byte, and total byte limits against
 * actual decompressed bytes as chunks arrive.
 */
export function readZipEntriesWithLimits(
  bytes: Uint8Array,
  options: ReadZipEntriesOptions
): Record<string, Uint8Array> {
  if (!(bytes instanceof Uint8Array) || bytes.byteLength === 0) {
    throw new Error('The ZIP archive is empty.');
  }

  const {
    maxFileCount,
    maxTotalBytes,
    getEntryLimit,
    onFileCountLimitExceeded,
    onDuplicateEntry,
    onEntryLimitExceeded,
    onTotalLimitExceeded,
  } = options;

  const entries: Record<string, Uint8Array> = Object.create(null) as Record<string, Uint8Array>;
  const seenNames = new Set<string>();
  let entryCount = 0;
  let totalDecompressedBytes = 0;
  let rejectedError: Error | null = null;

  const reject = (error: Error): void => {
    if (!rejectedError) {
      rejectedError = error;
    }
  };

  const unzip = new Unzip((file) => {
    if (rejectedError) return;

    entryCount += 1;
    if (entryCount > maxFileCount) {
      reject(
        onFileCountLimitExceeded
          ? onFileCountLimitExceeded(maxFileCount)
          : new Error(`Archive contains more than ${maxFileCount} files.`)
      );
      return;
    }

    if (seenNames.has(file.name)) {
      reject(
        onDuplicateEntry
          ? onDuplicateEntry(file.name)
          : new Error(`Archive contains duplicate entry "${file.name}".`)
      );
      return;
    }
    seenNames.add(file.name);

    let entryLimit: number | null = maxTotalBytes;
    if (getEntryLimit) {
      try {
        entryLimit = getEntryLimit(file.name, file.originalSize);
      } catch (err) {
        reject(err instanceof Error ? err : new Error(String(err)));
        return;
      }
    }

    if (entryLimit === null) {
      return;
    }

    if (
      typeof file.originalSize === 'number' &&
      Number.isFinite(file.originalSize) &&
      file.originalSize > entryLimit
    ) {
      reject(
        onEntryLimitExceeded
          ? onEntryLimitExceeded(file.name, entryLimit)
          : new Error(`Archive entry "${file.name}" exceeds ${entryLimit} byte limit.`)
      );
      return;
    }

    const chunks: Uint8Array[] = [];
    let entryBytes = 0;

    file.ondata = (err, data, final) => {
      if (rejectedError) {
        chunks.length = 0;
        return;
      }
      if (err) {
        chunks.length = 0;
        reject(err instanceof Error ? err : new Error(String(err)));
        return;
      }

      if (data && data.byteLength > 0) {
        entryBytes += data.byteLength;
        if (entryBytes > entryLimit) {
          chunks.length = 0;
          reject(
            onEntryLimitExceeded
              ? onEntryLimitExceeded(file.name, entryLimit)
              : new Error(`Archive entry "${file.name}" exceeds ${entryLimit} byte limit.`)
          );
          return;
        }

        totalDecompressedBytes += data.byteLength;
        if (totalDecompressedBytes > maxTotalBytes) {
          chunks.length = 0;
          reject(
            onTotalLimitExceeded
              ? onTotalLimitExceeded(maxTotalBytes)
              : new Error(`Archive uncompressed payload exceeds ${maxTotalBytes} byte limit.`)
          );
          return;
        }

        chunks.push(data);
      }

      if (final) {
        entries[file.name] = concatChunks(chunks, entryBytes);
        chunks.length = 0;
      }
    };

    try {
      file.start();
    } catch (err) {
      chunks.length = 0;
      reject(err instanceof Error ? err : new Error(String(err)));
    }
  });

  unzip.register(UnzipInflate);

  for (let offset = 0; offset < bytes.byteLength; offset += STREAM_SLICE_BYTES) {
    if (rejectedError) break;
    const end = Math.min(offset + STREAM_SLICE_BYTES, bytes.byteLength);
    const slice = bytes.subarray(offset, end);
    const isFinal = end >= bytes.byteLength;
    try {
      unzip.push(slice, isFinal);
    } catch (err) {
      reject(err instanceof Error ? err : new Error(String(err)));
      break;
    }
  }

  if (rejectedError) {
    throw rejectedError;
  }

  if (entryCount === 0) {
    throw new Error('The ZIP archive is invalid or contains no readable entries.');
  }

  return entries;
}
