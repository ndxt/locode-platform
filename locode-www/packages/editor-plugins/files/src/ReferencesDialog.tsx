import { useTranslation } from '@shenbi/i18n';
import { Loader2, LocateFixed } from 'lucide-react';
import React, { useState } from 'react';
import type { FileReferenceReport } from './file-references';
import { getFileColor, getFileIcon } from './explorer-type-registry';
import './i18n';

export interface FileReferenceRequestTarget {
  fileId: string;
  name: string;
  fileType?: string | undefined;
}

export interface ReferencesDialogState {
  target: FileReferenceRequestTarget;
  mode?: 'incoming' | 'page' | 'api' | 'flow';
  status: 'loading' | 'ready' | 'error';
  report?: FileReferenceReport | undefined;
  errorMessage?: string | undefined;
}

/** 「引用来源」结果弹窗：按来源文件分组列出引用，点击行打开来源文件。 */
export function ReferencesDialog({
  state,
  onOpenSource,
  onClose,
}: {
  state: ReferencesDialogState;
  onOpenSource: (fileId: string) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation('pluginFiles');
  const { target, status, report, errorMessage } = state;
  const dependencyType = state.mode && state.mode !== 'incoming' ? state.mode : undefined;
  const title = `${t(dependencyType ? `references.${dependencyType}Title` : 'references.title')} · ${target.name}`;
  const emptyLabel = t(dependencyType ? `references.${dependencyType}Empty` : 'references.empty');
  const unresolvedCount = report?.unresolved.length ?? 0;

  return (
    <div
      role="presentation"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 110,
        background: 'rgba(15,23,42,0.28)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
      onMouseDown={(event) => {
        if (event.target === event.currentTarget) {
          onClose();
        }
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{
          width: 520,
          maxWidth: 'calc(100vw - 32px)',
          maxHeight: 'calc(100vh - 72px)',
          borderRadius: 6,
          border: '1px solid var(--color-border-ide)',
          background: 'var(--color-bg-panel)',
          boxShadow: '0 18px 48px rgba(15,23,42,0.28)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        <div
          style={{
            padding: '12px 14px 8px',
            borderBottom: '1px solid var(--color-border-ide)',
          }}
        >
          <div style={{ fontSize: 13, fontWeight: 600, color: 'var(--color-text-primary)' }}>
            {title}
          </div>
          <div style={{ marginTop: 4, fontSize: 12, color: 'var(--color-text-secondary)' }}>
            {status === 'ready' && report
              ? `${t('references.scannedHint', { count: report.scannedFileCount })} · ${
                  report.groups.length > 0
                    ? t('references.groupRefs', {
                        count: report.groups.reduce((total, group) => total + group.refs.length, 0),
                      })
                    : emptyLabel
                }`
              : t('references.loading')}
          </div>
        </div>
        <div style={{ padding: 8, overflow: 'auto' }}>
          {status === 'loading' && (
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: 8,
                padding: '24px 0',
                fontSize: 12,
                color: 'var(--color-text-secondary)',
              }}
            >
              <Loader2 size={14} className="animate-spin" />
              <span>{t('references.loading')}</span>
            </div>
          )}
          {status === 'error' && (
            <div
              style={{
                padding: '16px 8px',
                fontSize: 12,
                color: 'var(--color-danger)',
                textAlign: 'center',
              }}
            >
              {t('references.loadFailed', { message: errorMessage ?? '' })}
            </div>
          )}
          {status === 'ready' && report && report.groups.length === 0 && (
            <div
              style={{
                padding: '24px 0',
                fontSize: 12,
                color: 'var(--color-text-secondary)',
                textAlign: 'center',
              }}
            >
              {emptyLabel}
            </div>
          )}
          {status === 'ready' &&
            report &&
            report.groups.map((group) => (
              <div key={group.fileId} style={{ marginBottom: 8 }}>
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    padding: '4px 6px',
                    fontSize: 12,
                    fontWeight: 600,
                    color: 'var(--color-text-primary)',
                  }}
                >
                  {(() => {
                    const Icon = getFileIcon(group.fileType);
                    return (
                      <Icon
                        size={16}
                        style={{ flex: '0 0 auto', color: getFileColor(group.fileType) }}
                      />
                    );
                  })()}
                  <span
                    title={group.path}
                    style={{
                      minWidth: 0,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {group.name}
                  </span>
                  <span style={{ flex: '0 0 auto', color: 'var(--color-text-secondary)' }}>
                    {t('references.groupRefs', { count: group.refs.length })}
                  </span>
                </div>
                {group.refs.map((ref, index) => (
                  <ReferenceRowButton
                    key={`${ref.schemaPath}-${index}`}
                    kindLabel={t(`references.kind.${ref.kind}`)}
                    schemaPath={ref.schemaPath}
                    onClick={() => onOpenSource(group.fileId)}
                  />
                ))}
              </div>
            ))}
        </div>
        <div
          style={{
            padding: 10,
            borderTop: '1px solid var(--color-border-ide)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 8,
          }}
        >
          <span
            title={
              status === 'ready' && report
                ? report.unresolved
                    .map((entry) => `${entry.kind}${entry.rawValue ? `: ${entry.rawValue}` : ''}`)
                    .join('\n')
                : undefined
            }
            style={{
              minWidth: 0,
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              whiteSpace: 'nowrap',
              fontSize: 11,
              color: 'var(--color-text-secondary)',
            }}
          >
            {unresolvedCount > 0
              ? t('references.unresolvedTitle', { count: unresolvedCount })
              : t('references.unresolvedEmpty')}
          </span>
          <button
            type="button"
            onClick={onClose}
            style={{
              flex: '0 0 auto',
              height: 28,
              padding: '0 12px',
              borderRadius: 4,
              border: '1px solid var(--color-border-ide)',
              background: 'var(--color-bg-panel)',
              color: 'var(--color-text-primary)',
              fontSize: 12,
              cursor: 'pointer',
            }}
          >
            {t('references.close')}
          </button>
        </div>
      </div>
    </div>
  );
}

function ReferenceRowButton({
  kindLabel,
  schemaPath,
  onClick,
}: {
  kindLabel: string;
  schemaPath: string;
  onClick: () => void;
}) {
  const [hover, setHover] = useState(false);
  return (
    <button
      type="button"
      onClick={onClick}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      title={schemaPath}
      style={{
        display: 'flex',
        width: '100%',
        alignItems: 'center',
        gap: 8,
        minHeight: 26,
        padding: '3px 8px 3px 26px',
        border: 0,
        borderRadius: 4,
        background: hover ? 'var(--color-hover-bg)' : 'transparent',
        color: 'var(--color-text-primary)',
        fontSize: 12,
        textAlign: 'left',
        cursor: 'pointer',
      }}
    >
      <LocateFixed size={13} style={{ flex: '0 0 auto', color: 'var(--color-text-secondary)' }} />
      <span style={{ flex: '0 0 auto', color: 'var(--color-text-secondary)' }}>{kindLabel}</span>
      <span
        style={{
          minWidth: 0,
          overflow: 'hidden',
          textOverflow: 'ellipsis',
          whiteSpace: 'nowrap',
        }}
      >
        {schemaPath}
      </span>
    </button>
  );
}
