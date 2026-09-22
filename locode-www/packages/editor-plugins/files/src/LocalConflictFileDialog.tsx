import type { FileContent } from '@shenbi/editor-core';
import { useTranslation } from '@shenbi/i18n';
import { Download, Loader2, X } from 'lucide-react';
import React, { useEffect, useRef, useState } from 'react';
import { TooltipButton } from './FloatingTooltip';
import './WorkspaceReconciliationDialog.css';

export function LocalConflictFileDialog({
  conflictId,
  onRead,
  onClose,
}: {
  conflictId: string;
  onRead: (conflictId: string) => Promise<FileContent>;
  onClose: () => void;
}) {
  const { t } = useTranslation('pluginFiles');
  const [content, setContent] = useState<string>();
  const [error, setError] = useState<string>();
  const dialogRef = useRef<HTMLDivElement>(null);
  const onReadRef = useRef(onRead);
  onReadRef.current = onRead;
  useEffect(() => {
    let active = true;
    setContent(undefined);
    setError(undefined);
    dialogRef.current?.focus();
    void onReadRef
      .current(conflictId)
      .then((value) => {
        if (active) setContent(typeof value === 'string' ? value : JSON.stringify(value, null, 2));
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : String(cause));
      });
    return () => {
      active = false;
    };
  }, [conflictId]);
  return (
    <div className="files-reconciliation-backdrop">
      <div
        ref={dialogRef}
        tabIndex={-1}
        className="files-reconciliation-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={t('reconciliation.localCopyTitle')}
        onKeyDown={(event) => {
          if (event.key === 'Escape') {
            event.stopPropagation();
            onClose();
          }
        }}
      >
        <header className="files-reconciliation-header">
          <h2>{t('reconciliation.localCopyTitle')}</h2>
          <TooltipButton
            label={t('reconciliation.closeLocalCopy')}
            className="files-reconciliation-icon-button"
            onClick={onClose}
          >
            <X size={16} />
          </TooltipButton>
        </header>
        <div className="files-reconciliation-toolbar">
          <p>{t('reconciliation.localCopyHint')}</p>
        </div>
        {error ? (
          <div role="alert" className="files-reconciliation-alert">
            {error}
          </div>
        ) : content === undefined ? (
          <div role="status" className="files-reconciliation-empty">
            <Loader2 size={16} className="animate-spin" />
          </div>
        ) : (
          <textarea
            aria-label={t('reconciliation.localCopyTitle')}
            readOnly
            value={content}
            style={{
              minHeight: 160,
              height: '50vh',
              margin: '0 16px 16px',
              padding: 10,
              resize: 'vertical',
              color: 'var(--color-text-primary)',
              background: 'var(--color-bg-panel)',
              border: '1px solid var(--color-border-ide)',
              fontFamily: 'monospace',
            }}
          />
        )}
        <footer className="files-reconciliation-footer">
          <span />
          <button
            className="files-reconciliation-action"
            disabled={content === undefined}
            onClick={() => {
              if (content === undefined) return;
              const url = URL.createObjectURL(
                new Blob([content], { type: 'text/plain;charset=utf-8' }),
              );
              const link = document.createElement('a');
              link.href = url;
              link.download = 'local-conflict-copy.txt';
              link.click();
              setTimeout(() => URL.revokeObjectURL(url), 0);
            }}
          >
            <Download size={15} />
            {t('reconciliation.downloadLocalCopy')}
          </button>
        </footer>
      </div>
    </div>
  );
}
