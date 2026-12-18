import { afterEach, beforeEach, describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  downloadJsonFile,
  downloadProgressBackup,
  downloadTextBlob,
} from '../src/utils/downloadBackup.ts';
import {
  CURRENT_BACKUP_VERSION,
  exportProgressJson,
  saveSession,
} from '../src/storage/progressStore.ts';

class MockStorage implements Storage {
  private store = new Map<string, string>();
  get length(): number {
    return this.store.size;
  }
  clear(): void {
    this.store.clear();
  }
  getItem(key: string): string | null {
    return this.store.has(key) ? (this.store.get(key) ?? null) : null;
  }
  key(index: number): string | null {
    return Array.from(this.store.keys())[index] ?? null;
  }
  removeItem(key: string): void {
    this.store.delete(key);
  }
  setItem(key: string, value: string): void {
    this.store.set(key, String(value));
  }
}

interface FakeAnchor {
  tagName: string;
  href: string;
  download: string;
  rel: string;
  style: Record<string, string>;
  parentNode: FakeBody | null;
  click: () => void;
  remove: () => void;
}

class FakeBody {
  public children: FakeAnchor[] = [];
  appendChild(node: FakeAnchor): FakeAnchor {
    node.parentNode = this;
    this.children.push(node);
    return node;
  }
  removeChild(node: FakeAnchor): FakeAnchor {
    this.children = this.children.filter((c) => c !== node);
    node.parentNode = null;
    return node;
  }
}

describe('WP 21.3: Safe JSON backup download lifecycle', () => {
  const originalCreateObjectURL = URL.createObjectURL;
  const originalRevokeObjectURL = URL.revokeObjectURL;
  const originalDocument = (globalThis as { document?: unknown }).document;
  const originalSetTimeout = globalThis.setTimeout;
  const originalLocalStorage = (globalThis as { localStorage?: Storage }).localStorage;

  let fakeBody: FakeBody;
  let capturedBlobs: Blob[];
  let createdUrls: string[];
  let revokedUrls: string[];
  let scheduledTimers: Array<{ fn: () => void; delay: number }>;
  let shouldThrowOnClick = false;
  let revokeCalledDuringClick = false;
  let inDomDuringClick = false;
  let lastCreatedAnchor: FakeAnchor | null = null;

  beforeEach(() => {
    fakeBody = new FakeBody();
    capturedBlobs = [];
    createdUrls = [];
    revokedUrls = [];
    scheduledTimers = [];
    shouldThrowOnClick = false;
    revokeCalledDuringClick = false;
    inDomDuringClick = false;
    lastCreatedAnchor = null;

    const storage = new MockStorage();
    Object.defineProperty(globalThis, 'localStorage', {
      value: storage,
      configurable: true,
      writable: true,
    });

    URL.createObjectURL = ((blob: Blob) => {
      capturedBlobs.push(blob);
      const u = `blob:clave-test-${createdUrls.length + 1}`;
      createdUrls.push(u);
      return u;
    }) as typeof URL.createObjectURL;

    URL.revokeObjectURL = ((url: string) => {
      revokedUrls.push(url);
    }) as typeof URL.revokeObjectURL;

    Object.defineProperty(globalThis, 'document', {
      value: {
        body: fakeBody,
        createElement: (tag: string): FakeAnchor => {
          const anchor: FakeAnchor = {
            tagName: tag.toUpperCase(),
            href: '',
            download: '',
            rel: '',
            style: {},
            parentNode: null,
            click: () => {
              inDomDuringClick = fakeBody.children.includes(anchor);
              revokeCalledDuringClick = revokedUrls.length > 0;
              if (shouldThrowOnClick) {
                throw new Error('Synthetic browser click failure');
              }
            },
            remove: () => {
              fakeBody.removeChild(anchor);
            },
          };
          lastCreatedAnchor = anchor;
          return anchor;
        },
      },
      configurable: true,
      writable: true,
    });

    (globalThis as unknown as { setTimeout: typeof setTimeout }).setTimeout = ((
      fn: (...args: unknown[]) => void,
      delay = 0
    ) => {
      scheduledTimers.push({ fn: () => fn(), delay });
      return { unref: () => {} } as unknown as ReturnType<typeof setTimeout>;
    }) as typeof setTimeout;
  });

  afterEach(() => {
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    globalThis.setTimeout = originalSetTimeout;
    if (originalDocument !== undefined) {
      Object.defineProperty(globalThis, 'document', {
        value: originalDocument,
        configurable: true,
        writable: true,
      });
    } else {
      delete (globalThis as { document?: unknown }).document;
    }
    if (originalLocalStorage !== undefined) {
      Object.defineProperty(globalThis, 'localStorage', {
        value: originalLocalStorage,
        configurable: true,
        writable: true,
      });
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  });

  it('creates an application/json Blob, attaches anchor during click, cleans up DOM synchronously, and defers URL revocation', async () => {
    const payload = JSON.stringify({ hello: 'clave', count: 3 });
    downloadJsonFile('test-backup.json', payload);

    assert.equal(capturedBlobs.length, 1);
    assert.equal(capturedBlobs[0].type, 'application/json');
    assert.equal(await capturedBlobs[0].text(), payload);

    assert.equal(lastCreatedAnchor?.download, 'test-backup.json');
    assert.equal(lastCreatedAnchor?.href, 'blob:clave-test-1');
    assert.equal(inDomDuringClick, true);
    assert.equal(revokeCalledDuringClick, false);

    // Anchor synchronously cleaned up from DOM after click
    assert.equal(fakeBody.children.length, 0);
    assert.equal(lastCreatedAnchor?.parentNode, null);

    // Revocation must wait until timer fires, never synchronously
    assert.deepEqual(revokedUrls, []);
    assert.equal(scheduledTimers.length, 1);
    assert.ok(scheduledTimers[0].delay >= 500);

    scheduledTimers[0].fn();
    assert.deepEqual(revokedUrls, ['blob:clave-test-1']);
  });

  it('cleans up temporary DOM anchor and still schedules object URL revocation when click() throws', () => {
    shouldThrowOnClick = true;
    assert.throws(() => {
      downloadTextBlob('broken-click.csv', 'col1,col2\n1,2', 'text/csv;charset=utf-8');
    }, /Synthetic browser click failure/);

    assert.equal(fakeBody.children.length, 0);
    assert.equal(scheduledTimers.length, 1);
    assert.deepEqual(revokedUrls, []);
    scheduledTimers[0].fn();
    assert.deepEqual(revokedUrls, ['blob:clave-test-1']);
  });

  it('keeps downloadProgressBackup filename convention and backup JSON payload unchanged', async () => {
    saveSession({
      id: 'sess-dl-1',
      pieceId: 'scale-c-major-1',
      pieceTitle: 'C Major Scale (1 Octave)',
      category: 'scale',
      mode: 'wait',
      handFilter: 'right',
      tempoBpm: 80,
      accuracyPct: 96,
      perfectCount: 15,
      earlyCount: 0,
      lateCount: 0,
      missCount: 1,
      avgTimingOffsetMs: 0,
      maxStreak: 15,
      durationSec: 40,
      completedAt: '2026-12-01T12:00:00.000Z',
      weakNotes: {},
    });

    const expectedParsed = JSON.parse(exportProgressJson()) as Record<string, unknown>;
    downloadProgressBackup();

    assert.match(lastCreatedAnchor?.download ?? '', /^clave-progress-\d{4}-\d{2}-\d{2}\.json$/);
    const downloadedText = await capturedBlobs[0].text();
    const parsed = JSON.parse(downloadedText) as Record<string, unknown>;
    assert.equal(typeof parsed.exportedAt, 'string');
    const { exportedAt: _a, ...restDownloaded } = parsed;
    const { exportedAt: _b, ...restExpected } = expectedParsed;
    assert.deepEqual(restDownloaded, restExpected);
    assert.equal(parsed.version, CURRENT_BACKUP_VERSION);
    assert.equal((parsed.sessions as Array<{ id: string }>)[0]?.id, 'sess-dl-1');
  });
});
