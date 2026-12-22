import { Capacitor } from '@capacitor/core';
import { Directory, Encoding, Filesystem } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { exportProgressJson } from '../storage/progressStore';
import { recordLocalDiagnostic } from './localDiagnostics';

const OBJECT_URL_REVOKE_DELAY_MS = 1000;

export interface BackupExportResult {
  ok: boolean;
  method: 'web-download' | 'capacitor-share';
  filename: string;
  cancelled?: boolean;
  error?: string;
}

export interface BackupExportDeps {
  isNativePlatform?: () => boolean;
  writeCacheFile?: (path: string, data: string) => Promise<{ uri: string }>;
  shareFile?: (options: {
    title: string;
    files: string[];
    dialogTitle?: string;
  }) => Promise<void>;
  exportProgress?: () => string;
}

export function sanitizeExportFilename(filename: string): string {
  const leaf = filename.split(/[\\/]/).pop() ?? '';
  const cleaned = leaf
    .replace(/\.{2,}/g, '.')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || `clave-export-${Date.now()}.json`;
}

export function downloadTextBlob(
  filename: string,
  content: string,
  mimeType = 'application/json'
): void {
  const safeFilename = sanitizeExportFilename(filename);

  if (Capacitor.isNativePlatform()) {
    void exportTextFile(safeFilename, content, mimeType);
    return;
  }

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeFilename;
  a.rel = 'noopener';
  if (a.style) {
    a.style.display = 'none';
  }

  let appended = false;
  try {
    if (document.body && typeof document.body.appendChild === 'function') {
      document.body.appendChild(a);
      appended = true;
    }
    a.click();
  } finally {
    if (appended) {
      try {
        if (a.parentNode && typeof a.parentNode.removeChild === 'function') {
          a.parentNode.removeChild(a);
        } else if (typeof a.remove === 'function') {
          a.remove();
        }
      } catch {
        // Ignore DOM cleanup errors in constrained environments
      }
    }

    const scheduleRevoke = () => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore revocation errors if already revoked
      }
    };

    if (typeof setTimeout === 'function') {
      const timer = setTimeout(scheduleRevoke, OBJECT_URL_REVOKE_DELAY_MS);
      if (
        typeof timer === 'object' &&
        timer !== null &&
        'unref' in timer &&
        typeof (timer as { unref?: () => void }).unref === 'function'
      ) {
        (timer as { unref: () => void }).unref();
      }
    } else {
      scheduleRevoke();
    }
  }
}

export function downloadJsonFile(filename: string, jsonText: string): void {
  downloadTextBlob(filename, jsonText, 'application/json');
}

export function downloadBinaryBlob(
  filename: string,
  bytes: Uint8Array,
  mimeType = 'application/octet-stream'
): void {
  const safeFilename = sanitizeExportFilename(filename);

  if (Capacitor.isNativePlatform()) {
    let binary = '';
    for (let i = 0; i < bytes.length; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    const base64 = typeof btoa === 'function' ? btoa(binary) : '';
    const cachePath = `backups/${safeFilename}`;
    void Filesystem.writeFile({
      path: cachePath,
      data: base64,
      directory: Directory.Cache,
      recursive: true,
    })
      .then(({ uri }) =>
        Share.share({
          title: safeFilename,
          files: [uri],
          dialogTitle: 'Save or share Clave file',
        })
      )
      .catch((err) => {
        recordLocalDiagnostic({
          kind: 'export',
          location: 'downloadBinaryBlob.native',
          message: `Failed to export binary ${safeFilename}`,
          error: err,
        });
      });
    return;
  }

  const copy = new Uint8Array(bytes.byteLength);
  copy.set(bytes);
  const blob = new Blob([copy], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeFilename;
  a.rel = 'noopener';
  if (a.style) {
    a.style.display = 'none';
  }
  let appended = false;
  try {
    if (document.body && typeof document.body.appendChild === 'function') {
      document.body.appendChild(a);
      appended = true;
    }
    a.click();
  } finally {
    if (appended) {
      try {
        if (a.parentNode && typeof a.parentNode.removeChild === 'function') {
          a.parentNode.removeChild(a);
        } else if (typeof a.remove === 'function') {
          a.remove();
        }
      } catch {
        // Ignore DOM cleanup errors
      }
    }
    setTimeout(() => {
      try {
        URL.revokeObjectURL(url);
      } catch {
        // Ignore revocation errors
      }
    }, OBJECT_URL_REVOKE_DELAY_MS);
  }
}

export function downloadProgressBackup(): void {
  const json = exportProgressJson();
  const filename = `clave-progress-${new Date().toISOString().slice(0, 10)}.json`;
  downloadJsonFile(filename, json);
}

export async function exportTextFile(
  filename: string,
  content: string,
  mimeType = 'application/json',
  deps: BackupExportDeps = {}
): Promise<BackupExportResult> {
  const safeFilename = sanitizeExportFilename(filename);
  const isNative = deps.isNativePlatform ?? (() => Capacitor.isNativePlatform());

  if (isNative()) {
    const cachePath = `backups/${safeFilename}`;
    try {
      const writeCacheFile =
        deps.writeCacheFile ??
        (async (relPath: string, data: string) =>
          Filesystem.writeFile({
            path: relPath,
            data,
            directory: Directory.Cache,
            encoding: Encoding.UTF8,
            recursive: true,
          }));

      const shareFile =
        deps.shareFile ??
        (async (options: { title: string; files: string[]; dialogTitle?: string }) => {
          await Share.share(options);
        });

      const { uri } = await writeCacheFile(cachePath, content);
      await shareFile({
        title: safeFilename,
        files: [uri],
        dialogTitle: 'Save or share Clave file',
      });
      return {
        ok: true,
        method: 'capacitor-share',
        filename: safeFilename,
      };
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      if (/cancel/i.test(msg)) {
        return {
          ok: false,
          cancelled: true,
          method: 'capacitor-share',
          filename: safeFilename,
        };
      }
      recordLocalDiagnostic({
        kind: 'export',
        location: 'exportTextFile.native',
        message: `Failed to export ${safeFilename} on native device`,
        error: err,
      });
      return {
        ok: false,
        method: 'capacitor-share',
        filename: safeFilename,
        error: msg || 'Unable to export file on this device.',
      };
    }
  }

  try {
    downloadTextBlob(safeFilename, content, mimeType);
    return {
      ok: true,
      method: 'web-download',
      filename: safeFilename,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    recordLocalDiagnostic({
      kind: 'export',
      location: 'exportTextFile.web',
      message: `Failed to download ${safeFilename}`,
      error: err,
    });
    return {
      ok: false,
      method: 'web-download',
      filename: safeFilename,
      error: msg || 'Unable to trigger file download.',
    };
  }
}

export async function exportJsonFile(
  filename: string,
  jsonText: string,
  deps: BackupExportDeps = {}
): Promise<BackupExportResult> {
  return exportTextFile(filename, jsonText, 'application/json', deps);
}

export async function exportProgressBackup(
  deps: BackupExportDeps = {}
): Promise<BackupExportResult> {
  const json = (deps.exportProgress ?? exportProgressJson)();
  const filename = `clave-progress-${new Date().toISOString().slice(0, 10)}.json`;
  return exportJsonFile(filename, json, deps);
}
