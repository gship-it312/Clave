export type LocalDiagnosticKind =
  | 'storage'
  | 'audio'
  | 'midi'
  | 'chunk'
  | 'export'
  | 'import'
  | 'runtime';

export interface LocalDiagnosticEntry {
  id: number;
  timestampIso: string;
  kind: LocalDiagnosticKind;
  location: string;
  message: string;
}

const MAX_DIAGNOSTIC_ENTRIES = 100;
const MAX_MESSAGE_LENGTH = 280;

let nextDiagnosticId = 1;
let cachedSnapshot: readonly LocalDiagnosticEntry[] = Object.freeze([]);
const entries: LocalDiagnosticEntry[] = [];
const listeners = new Set<() => void>();

function publishSnapshot(): void {
  cachedSnapshot = Object.freeze(entries.slice());
  for (const listener of listeners) {
    listener();
  }
}

function sanitizeDiagnosticText(text: string): string {
  return text
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_MESSAGE_LENGTH);
}

function formatErrorDetail(error: unknown): string {
  if (error instanceof Error) {
    return error.name && error.name !== 'Error'
      ? `${error.name}: ${error.message}`
      : error.message;
  }
  if (typeof error === 'string') return error;
  return '';
}

function isDevEnvironment(): boolean {
  try {
    const meta = import.meta as { env?: { DEV?: boolean } };
    return Boolean(meta.env?.DEV);
  } catch {
    return false;
  }
}

export function recordLocalDiagnostic(input: {
  kind: LocalDiagnosticKind;
  location: string;
  message: string;
  error?: unknown;
}): LocalDiagnosticEntry {
  const errDetail = input.error !== undefined ? formatErrorDetail(input.error) : '';
  const combined = errDetail ? `${input.message} (${errDetail})` : input.message;
  const entry: LocalDiagnosticEntry = Object.freeze({
    id: nextDiagnosticId++,
    timestampIso: new Date().toISOString(),
    kind: input.kind,
    location: sanitizeDiagnosticText(input.location) || 'unknown',
    message: sanitizeDiagnosticText(combined) || 'Unexpected local event',
  });

  entries.push(entry);
  if (entries.length > MAX_DIAGNOSTIC_ENTRIES) {
    entries.splice(0, entries.length - MAX_DIAGNOSTIC_ENTRIES);
  }

  if (isDevEnvironment()) {
    console.warn(`[clave:${entry.kind}] ${entry.location}: ${entry.message}`);
  }

  publishSnapshot();

  return entry;
}

export function getLocalDiagnostics(): readonly LocalDiagnosticEntry[] {
  return cachedSnapshot;
}

export function clearLocalDiagnostics(): void {
  if (entries.length === 0) return;
  entries.length = 0;
  publishSnapshot();
}

export function subscribeLocalDiagnostics(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function exportLocalDiagnosticsJson(): string {
  return JSON.stringify(
    {
      exportedAtIso: new Date().toISOString(),
      entryCount: entries.length,
      entries,
    },
    null,
    2
  );
}
