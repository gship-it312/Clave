import React from 'react';
import { exportProgressBackup } from '../utils/downloadBackup';
import { recordLocalDiagnostic } from '../utils/localDiagnostics';

interface ErrorBoundaryProps {
  children: React.ReactNode;
  label?: string;
  resetKey?: string | number;
}

interface ErrorBoundaryState {
  error: Error | null;
  backupFeedback: string | null;
}

export class ErrorBoundary extends React.Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { error: null, backupFeedback: null };
  }

  static getDerivedStateFromError(error: Error): Partial<ErrorBoundaryState> {
    return { error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo): void {
    const location = this.props.label ? `ErrorBoundary:${this.props.label}` : 'ErrorBoundary';
    const stackLine = errorInfo?.componentStack?.split('\n').find((line) => line.trim())?.trim();
    recordLocalDiagnostic({
      kind: 'runtime',
      location,
      message: stackLine ? `${error.message} (${stackLine})` : error.message || 'React render error',
      error,
    });
  }

  componentDidUpdate(prevProps: ErrorBoundaryProps): void {
    if (prevProps.resetKey !== this.props.resetKey && this.state.error !== null) {
      this.setState({ error: null, backupFeedback: null });
    }
  }

  private handleRetry = (): void => {
    this.setState({ error: null, backupFeedback: null });
  };

  private handleReload = (): void => {
    window.location.reload();
  };

  private handleDownloadBackup = async (): Promise<void> => {
    const result = await exportProgressBackup();
    if (result.ok) {
      this.setState({
        backupFeedback:
          result.method === 'capacitor-share'
            ? `Prepared backup ${result.filename} via share sheet.`
            : `Downloaded ${result.filename}.`,
      });
    } else if (!result.cancelled) {
      this.setState({
        backupFeedback: result.error || 'Could not export backup on this device.',
      });
    }
  };

  render(): React.ReactNode {
    if (this.state.error) {
      const areaLabel = this.props.label || 'Clave';
      return (
        <div
          role="alert"
          className="mx-auto my-6 max-w-xl rounded-2xl border border-rose-200 dark:border-rose-900/70 bg-white dark:bg-[#131822] p-6 text-slate-900 dark:text-slate-100 shadow-xs"
        >
          <h2 className="text-lg font-display font-semibold">
            Something went wrong in {areaLabel}
          </h2>
          {this.state.error.message && (
            <p className="mt-2 text-xs text-slate-600 dark:text-slate-400 break-words">
              {this.state.error.message}
            </p>
          )}
          <div className="mt-5 flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={this.handleRetry}
              className="rounded-lg bg-slate-900 dark:bg-slate-100 px-3.5 py-2 text-xs font-medium text-white dark:text-slate-900 hover:opacity-90 transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              Try again
            </button>
            <button
              type="button"
              onClick={this.handleReload}
              className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#0B0E14] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              Reload app
            </button>
            <button
              type="button"
              onClick={() => {
                void this.handleDownloadBackup();
              }}
              className="rounded-lg border border-[#E4E7EC] dark:border-[#222938] bg-white dark:bg-[#0B0E14] px-3.5 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500"
            >
              Download backup
            </button>
          </div>
          {this.state.backupFeedback && (
            <p className="mt-3 text-xs text-slate-600 dark:text-slate-300">
              {this.state.backupFeedback}
            </p>
          )}
        </div>
      );
    }

    return this.props.children;
  }
}
