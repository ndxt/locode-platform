import { erText, useErLocale } from '../i18n';
import React from 'react';
import { AlertCircle, Database, LoaderCircle, RotateCw } from 'lucide-react';
import '../styles/er-canvas-load-status.css';

interface ErCanvasLoadStatusProps {
  name: string;
  loading: boolean;
  error?: string | undefined;
  hasContent: boolean;
  empty: boolean;
  onRetry: () => void;
}

/** First-load feedback stays visible independently of the graph initialization. */
export function ErCanvasLoadStatus({
  name,
  loading,
  error,
  hasContent,
  empty,
  onRetry,
}: ErCanvasLoadStatusProps) {
  useErLocale();
  if (hasContent && !error) return null;
  if (!loading && !error && !empty) return null;
  return (
    <div className={`er-canvas-load-status${hasContent ? ' er-canvas-load-status--compact' : ''}`}>
      <div
        className="er-canvas-load-status__card"
        role={error && !loading ? 'alert' : 'status'}
        aria-live="polite"
        aria-busy={loading}
      >
        {loading ? (
          <LoaderCircle size={22} className="er-canvas-load-status__spinner" aria-hidden="true" />
        ) : error ? (
          <AlertCircle size={22} aria-hidden="true" />
        ) : (
          <Database size={22} aria-hidden="true" />
        )}
        <strong>
          {loading
            ? erText('ui.loadingDatabaseStructure2')
            : error
              ? erText('ui.failedToLoadDatabaseStructure')
              : erText('ui.thisDesignDocumentHasNoTableReferencesYet')}
        </strong>
        <span className="er-canvas-load-status__detail">{loading ? name : error || name}</span>
        {empty && !loading && !error ? (
          <span className="er-canvas-load-status__detail">
            {erText('ui.emptyDesignDocumentDoesNotDescribePhysicalTables')}
          </span>
        ) : null}
        {error && !loading ? (
          <button type="button" className="er-canvas-load-status__retry" onClick={onRetry}>
            <RotateCw size={14} aria-hidden="true" />
            {erText('ui.retry')}
          </button>
        ) : null}
      </div>
    </div>
  );
}
