import React, { useEffect, useRef, useCallback, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, Copy, Check, FileJson, BoxSelect } from 'lucide-react';
import type { SchemaNode, PageSchema } from '@shenbi/schema';

export interface SchemaJsonViewerProps {
  open: boolean;
  onClose: () => void;
  schema: PageSchema | undefined;
  selectedNode: SchemaNode | undefined;
  schemaName?: string | undefined;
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

export function SchemaJsonViewer({ open, onClose, schema, selectedNode, schemaName }: SchemaJsonViewerProps) {
  const [copied, setCopied] = useState(false);
  const contentRef = useRef<HTMLPreElement>(null);

  const showFullSchema = !selectedNode || isRootNode(selectedNode, schema);
  const jsonData = showFullSchema ? schema : selectedNode;
  const jsonText = jsonData ? JSON.stringify(jsonData, null, 2) : '{}';
  const title = showFullSchema
    ? (schemaName || '页面 JSON')
    : `${selectedNode?.component ?? '节点'} (${selectedNode?.id ?? ''})`;

  const handleCopy = useCallback(async () => {
    try {
      await navigator.clipboard.writeText(jsonText);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // fallback
    }
  }, [jsonText]);

  useEffect(() => {
    if (!open) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [open, onClose]);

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
          width: '680px',
          maxWidth: '90vw',
          maxHeight: '80vh',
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
                节点
              </span>
            )}
          </div>
          <div className="flex items-center gap-1">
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
              {copied ? '已复制' : '复制'}
            </button>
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
        <div className="flex-1 overflow-auto min-h-0">
          <pre
            ref={contentRef}
            className="p-4 text-[12px] leading-[1.6] font-mono whitespace-pre select-all"
            style={{
              color: 'var(--color-text-primary)',
              background: 'var(--color-bg-canvas)',
              margin: 0,
              minHeight: '200px',
            }}
          >
            {jsonText}
          </pre>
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
            {showFullSchema ? '显示完整页面 JSON' : `选中组件: ${selectedNode?.component}`}
          </span>
          <span>{jsonText.split('\n').length} 行</span>
        </div>
      </div>
    </div>,
    document.body,
  );
}
