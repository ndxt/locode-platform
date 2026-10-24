import { jsonPointerRange } from '../utils/json-pointer-location';
import { i18n, useCurrentLocale } from '@shenbi/i18n';
import React, { useEffect, useCallback, useState, useRef } from 'react';
import { createPortal } from 'react-dom';
import { X, Copy, Check, FileJson, BoxSelect, Save, AlertCircle } from 'lucide-react';
import type { SchemaNode, PageSchema } from '@shenbi/schema';

export interface SchemaJsonViewerProps {
  targetPath?: string | undefined;
  open: boolean;
  onClose: () => void;
  schema: PageSchema | undefined;
  selectedNode: SchemaNode | undefined;
  schemaName?: string | undefined;
  onSave?: (newJson: any) => void;
  editable?: boolean | undefined;
}

function findNodeById(body: unknown, targetId: string): SchemaNode | undefined {
  if (!body || typeof body !== 'object') return undefined;
  const node = body as SchemaNode;
  if (node.id === targetId) return node;
  if (Array.isArray(node.children)) {
    for (const child of node.children) {
      const found = findNodeById(child, targetId);
      if (found) return found;
    }
  } else if (node.children && typeof node.children === 'object' && !Array.isArray(node.children)) {
    const found = findNodeById(node.children, targetId);
    if (found) return found;
  }
  return undefined;
}

function isRootNode(node: SchemaNode | undefined, schema: PageSchema | undefined): boolean {
  if (!node || !schema) return true;
  const rootBody = Array.isArray(schema.body) ? undefined : schema.body;
  if (rootBody?.id && node.id === rootBody.id) return true;
  return node.id === 'root-container';
}

export function SchemaJsonViewer({
  open,
  targetPath,
  onClose,
  schema,
  selectedNode,
  schemaName,
  onSave,
  editable = true,
}: SchemaJsonViewerProps) {
  useCurrentLocale();
  const sourceInput = useRef<HTMLTextAreaElement>(null);
  const [copied, setCopied] = useState(false);
  const [editValue, setEditValue] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const showFullSchema = !selectedNode || isRootNode(selectedNode, schema);
  const jsonData = showFullSchema ? schema : selectedNode;
  const originalJsonText = jsonData ? JSON.stringify(jsonData, null, 2) : '{}';
  const isDirty = editValue !== originalJsonText;
  const canSave = editable && Boolean(onSave);

  const title = showFullSchema
    ? schemaName || i18n.t('shellChrome.schemaViewer.pageJson', { ns: 'editorUi' })
    : `${selectedNode?.component ?? i18n.t('shellChrome.schemaViewer.node', { ns: 'editorUi' })} (${selectedNode?.id ?? ''})`;

  useEffect(() => {
    if (open) {
      setEditValue(originalJsonText);
      setErrorMsg('');
      setCopied(false);
    }
  }, [open, originalJsonText]);

  useEffect(() => {
    if (!open || targetPath === undefined || editValue !== originalJsonText) return;
    const frame = requestAnimationFrame(() => {
      const input = sourceInput.current;
      if (!input) return;
      const [start, end] = jsonPointerRange(input.value, targetPath);
      input.focus();
      input.setSelectionRange(start, end);
      input.scrollTop = Math.max(0, (input.value.slice(0, start).split('\n').length - 3) * 21);
    });
    return () => cancelAnimationFrame(frame);
  }, [open, targetPath, originalJsonText, editValue]);

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(editValue);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  }, [editValue]);

  const handleSave = useCallback(() => {
    try {
      const parsed = JSON.parse(editValue);
      setErrorMsg('');
      onSave?.(parsed);
    } catch (e: any) {
      setErrorMsg(e.message || i18n.t('shellChrome.schemaViewer.invalid', { ns: 'editorUi' }));
    }
  }, [editValue, onSave]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      // Allow escape only if not editing or not dirty? Probably just always close and maybe lose changes (it's a debug tool)
      if (e.key === 'Escape') onClose();
      // Cmd/Ctrl + S to save
      if (canSave && (e.metaKey || e.ctrlKey) && e.key === 's') {
        e.preventDefault();
        handleSave();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [canSave, open, onClose, handleSave]);

  useEffect(() => {
    setCopied(false);
  }, [selectedNode?.id, showFullSchema]);

  if (!open) return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[9999] flex items-center justify-center p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="absolute inset-0 bg-black/40 backdrop-blur-[2px]" />

      <div
        className="relative z-10 flex flex-col rounded-lg overflow-hidden"
        style={{
          width: '800px',
          height: '80vh',
          maxWidth: '90vw',
          minHeight: '400px',
          background: 'var(--color-bg-panel)',
          border: '1px solid var(--color-border-ide)',
          boxShadow: '0 16px 64px rgba(0,0,0,0.5)',
        }}
      >
        {/* Header */}
        <div
          className="flex items-center justify-between px-4 py-3 shrink-0"
          style={{ borderBottom: '1px solid var(--color-border-ide)' }}
        >
          <div className="flex items-center gap-2 min-w-0">
            {showFullSchema ? (
              <FileJson size={16} style={{ color: 'var(--color-primary)' }} />
            ) : (
              <BoxSelect size={16} style={{ color: '#f59e0b' }} />
            )}
            <span
              className="text-[13px] font-medium truncate"
              style={{ color: 'var(--color-text-primary)' }}
            >
              {title}
            </span>
            {!showFullSchema && (
              <span
                className="text-[11px] px-1.5 py-0.5 rounded"
                style={{
                  background: 'rgba(245,158,11,0.15)',
                  color: '#f59e0b',
                }}
              >
                {i18n.t('shellChrome.schemaViewer.node', { ns: 'editorUi' })}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2">
            {errorMsg && (
              <div className="flex items-center gap-1 text-red-500 text-[11px] px-2">
                <AlertCircle size={12} />
                <span className="max-w-[200px] truncate" title={errorMsg}>
                  {errorMsg}
                </span>
              </div>
            )}

            {canSave && (
              <button
                type="button"
                onClick={handleSave}
                disabled={!isDirty}
                className="flex items-center gap-1.5 px-3 py-1 rounded text-[12px] transition-colors font-medium"
                style={{
                  color: isDirty ? 'var(--color-text-inverse)' : 'var(--color-text-secondary)',
                  background: isDirty ? 'var(--color-primary)' : 'rgba(100,100,100,0.1)',
                  opacity: isDirty ? 1 : 0.6,
                  cursor: isDirty ? 'pointer' : 'not-allowed',
                }}
              >
                <Save size={13} />
                {i18n.t('shellChrome.schemaViewer.save', { ns: 'editorUi' })}
              </button>
            )}

            <button
              type="button"
              onClick={handleCopy}
              className="flex items-center gap-1.5 px-2.5 py-1 rounded text-[12px] transition-colors"
              style={{
                color: copied ? '#22c55e' : 'var(--color-text-secondary)',
                background: copied ? 'rgba(34,197,94,0.1)' : 'transparent',
                border: `1px solid ${copied ? 'rgba(34,197,94,0.3)' : 'var(--color-border-ide)'}`,
              }}
            >
              {copied ? <Check size={13} /> : <Copy size={13} />}
              {copied
                ? i18n.t('shellChrome.schemaViewer.copied', { ns: 'editorUi' })
                : i18n.t('shellChrome.schemaViewer.copy', { ns: 'editorUi' })}
            </button>
            <div className="w-[1px] h-4 bg-border-ide mx-1" />
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded transition-colors hover:bg-[var(--color-hover-bg)]"
              style={{ color: 'var(--color-text-secondary)' }}
            >
              <X size={16} />
            </button>
          </div>
        </div>

        {/* Body */}
        <div className="flex-1 min-h-0 flex flex-col relative">
          <textarea
            ref={sourceInput}
            value={editValue}
            onChange={(e) => {
              setEditValue(e.target.value);
              setErrorMsg('');
            }}
            spellCheck="false"
            readOnly={!editable}
            className="flex-1 w-full p-4 text-[13px] leading-[1.6] font-mono outline-none resize-none"
            style={{
              color: 'var(--color-text-primary)',
              background: 'var(--color-bg-canvas)',
              margin: 0,
              minHeight: '200px',
              border: 'none',
              tabSize: 2,
            }}
            onKeyDown={(e) => {
              if (e.key === 'Tab') {
                e.preventDefault();
                const target = e.target as HTMLTextAreaElement;
                const start = target.selectionStart;
                const end = target.selectionEnd;
                const value = target.value;
                setEditValue(value.substring(0, start) + '  ' + value.substring(end));
                setTimeout(() => {
                  target.selectionStart = target.selectionEnd = start + 2;
                }, 0);
              }
            }}
          />
        </div>

        {/* Footer */}
        <div
          className="flex items-center justify-between px-4 py-2 shrink-0 text-[11px]"
          style={{
            borderTop: '1px solid var(--color-border-ide)',
            color: 'var(--color-text-secondary)',
          }}
        >
          <span>
            {showFullSchema
              ? i18n.t('shellChrome.schemaViewer.fullPage', { ns: 'editorUi' })
              : i18n.t('shellChrome.schemaViewer.selectedComponent', {
                  ns: 'editorUi',
                  component: selectedNode?.component,
                })}
          </span>
          <span>
            {i18n.t('shellChrome.schemaViewer.lines', {
              ns: 'editorUi',
              count: editValue.split('\n').length,
            })}
          </span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
