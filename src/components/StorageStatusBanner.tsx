import React, { useEffect, useState, useSyncExternalStore } from 'react';
import { AlertTriangle } from 'lucide-react';
import { getStorageHealth, subscribeStorageHealth } from '../storage/progressStore';

interface StorageStatusBannerProps {
  onOpenMetrics: () => void;
}

export const StorageStatusBanner: React.FC<StorageStatusBannerProps> = ({ onOpenMetrics }) => {
  const health = useSyncExternalStore(
    subscribeStorageHealth,
    getStorageHealth,
    getStorageHealth
  );
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (health.state === 'ok') {
      setDismissed(false);
    }
  }, [health.state, health.lastError]);

  if (health.state === 'ok' || dismissed) {
    return null;
  }

  const hasWriteFailure = health.failedOperations?.some((op) => op.operation === 'write');
  const hasRemoveFailure = health.failedOperations?.some((op) => op.operation === 'remove');
  const hasQuarantineFailure = health.failedOperations?.some(
    (op) => op.operation === 'quarantine'
  );
  const bannerMessage =
    health.state === 'unavailable'
      ? 'Browser storage is unavailable in this window. Export a JSON backup from Metrics before closing to keep your progress.'
      : hasQuarantineFailure && hasWriteFailure
        ? 'Saving was blocked to protect existing unreadable data that could not be quarantined. Export a JSON backup from Metrics before retrying.'
        : hasQuarantineFailure
          ? 'Unreadable stored data could not be preserved in browser storage quarantine. Export a JSON backup from Metrics before making changes.'
          : hasRemoveFailure
            ? 'Requested storage reset or deletion could not be completed by browser storage. Existing data remains on this device.'
            : 'Your progress could not be saved on this device (browser storage is full or blocked). Export a backup from Metrics, then free up space.';

  return (
    <div
      role="alert"
      className="border-b border-amber-300 dark:border-amber-700 bg-amber-50 dark:bg-amber-950/90 text-amber-900 dark:text-amber-100"
    >
      <div className="mx-auto max-w-7xl px-4 sm:px-6 py-2.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
        <div className="flex items-start sm:items-center gap-2 font-medium">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
          <span>{bannerMessage}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onOpenMetrics}
            className="rounded-lg border border-amber-400 dark:border-amber-600 bg-white/80 dark:bg-amber-900/60 px-3 py-1.5 font-medium text-amber-950 dark:text-amber-50 hover:bg-white dark:hover:bg-amber-900 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            Open Metrics
          </button>
          <button
            type="button"
            onClick={() => setDismissed(true)}
            className="rounded-lg px-2.5 py-1.5 font-medium text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-900/50 transition-colors whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
          >
            Dismiss
          </button>
        </div>
      </div>
    </div>
  );
};
