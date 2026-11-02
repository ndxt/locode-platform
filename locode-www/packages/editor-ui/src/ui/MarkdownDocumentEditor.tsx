import { createDisplayError } from '@shenbi/i18n/core';
import { i18n, useCurrentLocale } from '@shenbi/i18n';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Columns2, Eye, FileText } from 'lucide-react';
import type { CanvasRendererDocumentContext } from '@shenbi/editor-plugin-api';
import { TooltipButton } from './FloatingTooltip';
import type {
  MarkdownViewMode,
  MarkdownViewPreferences,
} from '../persistence/markdown-view-preferences';

export interface MarkdownDocumentEditorProps {
  documentId?: string | undefined;
  viewPreferences?: MarkdownViewPreferences | undefined;
  fileName?: string | undefined;
  content?: object | string | undefined;
  document?: CanvasRendererDocumentContext | undefined;
  isDirty?: boolean | undefined;
  isGenerating?: boolean | undefined;
  readOnlyReason?: string | undefined;
}

const HISTORY_LIMIT = 200;
const GENERATING_PREVIEW_THROTTLE_MS = 1000;
const ACTIVE_VIEW_PREFERENCE_REFRESH_MS = 60 * 60 * 1000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function coerceMarkdownContent(content: MarkdownDocumentEditorProps['content']): string {
  if (typeof content === 'string') {
    return content;
  }
  if (isRecord(content) && typeof content.content === 'string') {
    return content.content;
  }
  return '';
}

function splitTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  return /^\s*\|?\s*:?-{3,}:?\s*(\|\s*:?-{3,}:?\s*)+\|?\s*$/.test(line);
}

function isTableStart(lines: string[], index: number): boolean {
  const nextLine = lines[index + 1];
  return Boolean(lines[index]?.includes('|') && nextLine && isTableSeparator(nextLine));
}

function isListStart(line: string): boolean {
  return /^\s*(?:[-*+]\s+|\d+\.\s+)/.test(line);
}

function isThematicBreak(line: string): boolean {
  return /^\s{0,3}([-*_])(?:\s*\1){2,}\s*$/.test(line);
}

function isBlockStart(lines: string[], index: number): boolean {
  const line = lines[index] ?? '';
  return (
    /^#{1,6}\s+/.test(line) ||
    /^```/.test(line.trim()) ||
    isThematicBreak(line) ||
    /^>\s?/.test(line) ||
    isListStart(line) ||
    isTableStart(lines, index)
  );
}

function isSafeLinkHref(value: string): boolean {
  return /^(https?:\/\/|mailto:|#|\/)/i.test(value);
}

function renderInline(text: string, keyPrefix: string): React.ReactNode[] {
  const parts = text.split(/(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g);
  return parts
    .filter((part) => part.length > 0)
    .map((part, index) => {
      const key = `${keyPrefix}-${index}`;
      const code = part.match(/^`([^`]+)`$/);
      if (code) {
        return <code key={key}>{code[1]}</code>;
      }
      const strong = part.match(/^\*\*([^*]+)\*\*$/);
      if (strong) {
        return <strong key={key}>{renderInline(strong[1] ?? '', `${key}-strong`)}</strong>;
      }
      const emphasis = part.match(/^\*([^*]+)\*$/);
      if (emphasis) {
        return <em key={key}>{renderInline(emphasis[1] ?? '', `${key}-em`)}</em>;
      }
      const link = part.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
      if (link) {
        const href = (link[2] ?? '').trim();
        if (isSafeLinkHref(href)) {
          return (
            <a key={key} href={href} target="_blank" rel="noreferrer">
              {renderInline(link[1] ?? '', `${key}-link`)}
            </a>
          );
        }
      }
      return <React.Fragment key={key}>{part}</React.Fragment>;
    });
}

function renderMarkdownBlocks(markdown: string): React.ReactNode[] {
  const lines = markdown.replace(/\r\n?/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let index = 0;

  while (index < lines.length) {
    const line = lines[index] ?? '';
    const trimmed = line.trim();
    const key = `md-block-${index}`;

    if (!trimmed) {
      index += 1;
      continue;
    }

    if (isThematicBreak(line)) {
      blocks.push(<hr key={key} />);
      index += 1;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !(lines[index] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[index] ?? '');
        index += 1;
      }
      if (index < lines.length) {
        index += 1;
      }
      blocks.push(
        <pre key={key}>
          <code>{codeLines.join('\n')}</code>
        </pre>,
      );
      continue;
    }

    const heading = line.match(/^(#{1,6})\s+(.+)$/);
    if (heading) {
      const level = Math.min(heading[1]?.length ?? 1, 6);
      const tagName = `h${level}` as keyof React.JSX.IntrinsicElements;
      blocks.push(
        React.createElement(tagName, { key }, renderInline(heading[2] ?? '', `${key}-h`)),
      );
      index += 1;
      continue;
    }

    if (isTableStart(lines, index)) {
      const headers = splitTableRow(lines[index] ?? '');
      index += 2;
      const rows: string[][] = [];
      while (index < lines.length && (lines[index] ?? '').includes('|')) {
        rows.push(splitTableRow(lines[index] ?? ''));
        index += 1;
      }
      blocks.push(
        <table key={key}>
          <thead>
            <tr>
              {headers.map((header, headerIndex) => (
                <th key={`${key}-th-${headerIndex}`}>
                  {renderInline(header, `${key}-th-${headerIndex}`)}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, rowIndex) => (
              <tr key={`${key}-tr-${rowIndex}`}>
                {headers.map((_, cellIndex) => (
                  <td key={`${key}-td-${rowIndex}-${cellIndex}`}>
                    {renderInline(row[cellIndex] ?? '', `${key}-td-${rowIndex}-${cellIndex}`)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>,
      );
      continue;
    }

    if (/^>\s?/.test(line)) {
      const quoteLines: string[] = [];
      while (index < lines.length && /^>\s?/.test(lines[index] ?? '')) {
        quoteLines.push((lines[index] ?? '').replace(/^>\s?/, ''));
        index += 1;
      }
      blocks.push(<blockquote key={key}>{renderMarkdownBlocks(quoteLines.join('\n'))}</blockquote>);
      continue;
    }

    if (isListStart(line)) {
      const ordered = /^\s*\d+\.\s+/.test(line);
      const items: string[] = [];
      while (index < lines.length && isListStart(lines[index] ?? '')) {
        items.push((lines[index] ?? '').replace(/^\s*(?:[-*+]\s+|\d+\.\s+)/, ''));
        index += 1;
      }
      const ListTag = ordered ? 'ol' : 'ul';
      blocks.push(
        <ListTag key={key}>
          {items.map((item, itemIndex) => (
            <li key={`${key}-li-${itemIndex}`}>{renderInline(item, `${key}-li-${itemIndex}`)}</li>
          ))}
        </ListTag>,
      );
      continue;
    }

    const paragraphLines = [line];
    index += 1;
    while (index < lines.length && (lines[index] ?? '').trim() && !isBlockStart(lines, index)) {
      paragraphLines.push(lines[index] ?? '');
      index += 1;
    }
    blocks.push(<p key={key}>{renderInline(paragraphLines.join(' '), `${key}-p`)}</p>);
  }

  return blocks;
}

export function MarkdownDocumentPreview({ content }: { content: string }) {
  useCurrentLocale();
  const preview = useMemo(() => renderMarkdownBlocks(content), [content]);
  return <div className="shenbi-markdown-editor__preview">{preview}</div>;
}

export function MarkdownDocumentEditor({
  documentId,
  viewPreferences,
  fileName,
  content,
  document,
  isDirty = false,
  isGenerating = false,
  readOnlyReason,
}: MarkdownDocumentEditorProps) {
  useCurrentLocale();
  const initialContent = useMemo(() => coerceMarkdownContent(content), [content]);
  const [source, setSource] = useState(initialContent);
  const [previewSource, setPreviewSource] = useState(initialContent);
  const [viewMode, setViewMode] = useState<MarkdownViewMode>('source');
  const viewModeChangeVersionRef = useRef(0);
  const sourceRef = useRef(source);
  const previewSourceRef = useRef(previewSource);
  const sourceElementRef = useRef<HTMLTextAreaElement | null>(null);
  const previewElementRef = useRef<HTMLDivElement | null>(null);
  const sourcePinnedToBottomRef = useRef(true);
  const previewPinnedToBottomRef = useRef(true);
  const previewUpdateTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastPreviewUpdateAtRef = useRef(0);
  const savedContentRef = useRef(initialContent);
  const receivedContentRef = useRef(initialContent);
  const dirtyRef = useRef(isDirty);
  const historyRef = useRef<string[]>([initialContent]);
  const historyIndexRef = useRef(0);
  const documentRef = useRef(document);

  useEffect(() => {
    setViewMode('source');
    if (!documentId || !viewPreferences) return;
    let cancelled = false;
    const changeVersion = viewModeChangeVersionRef.current;
    void viewPreferences
      .openDocument(documentId)
      .then((mode) => {
        if (!cancelled && viewModeChangeVersionRef.current === changeVersion) setViewMode(mode);
      })
      .catch(() => undefined);
    const timer = window.setInterval(() => {
      void viewPreferences.openDocument(documentId).catch(() => undefined);
    }, ACTIVE_VIEW_PREFERENCE_REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [documentId, viewPreferences]);

  const changeViewMode = useCallback(
    (mode: MarkdownViewMode) => {
      viewModeChangeVersionRef.current += 1;
      setViewMode(mode);
      if (documentId && viewPreferences) {
        void viewPreferences.setMode(documentId, mode).catch(() => undefined);
      }
    },
    [documentId, viewPreferences],
  );

  const reportUndoRedoState = useCallback(() => {
    document?.reportUndoRedoState({
      canUndo: historyIndexRef.current > 0,
      canRedo: historyIndexRef.current < historyRef.current.length - 1,
    });
  }, [document]);

  const syncDocumentContent = useCallback(
    (nextSource: string, dirty: boolean) => {
      document?.replaceDocument?.(nextSource);
      document?.markDirty(dirty);
      reportUndoRedoState();
    },
    [document, reportUndoRedoState],
  );

  const resetHistory = useCallback((nextSource: string) => {
    historyRef.current = [nextSource];
    historyIndexRef.current = 0;
  }, []);

  const pushHistory = useCallback((nextSource: string) => {
    const current = historyRef.current[historyIndexRef.current];
    if (current === nextSource) {
      return;
    }
    const nextHistory = historyRef.current.slice(0, historyIndexRef.current + 1);
    nextHistory.push(nextSource);
    if (nextHistory.length > HISTORY_LIMIT) {
      nextHistory.shift();
    }
    historyRef.current = nextHistory;
    historyIndexRef.current = nextHistory.length - 1;
  }, []);

  const applySource = useCallback(
    (nextSource: string, options?: { fromHistory?: boolean }) => {
      sourceRef.current = nextSource;
      setSource(nextSource);
      if (!options?.fromHistory) {
        pushHistory(nextSource);
      }
      const nextDirty = dirtyRef.current || nextSource !== savedContentRef.current;
      dirtyRef.current = nextDirty;
      syncDocumentContent(nextSource, nextDirty);
    },
    [pushHistory, syncDocumentContent],
  );

  useEffect(
    () =>
      document?.registerWorkingDocumentHandlers?.({
        get: () => sourceRef.current,
        replace: (content) => {
          if (readOnlyReason || isGenerating)
            throw createDisplayError(
              () => readOnlyReason || i18n.t('shellChrome.document.generating', { ns: 'editorUi' }),
            );
          if (typeof content !== 'string')
            throw createDisplayError(() =>
              i18n.t('shellChrome.document.markdownTextRequired', { ns: 'editorUi' }),
            );
          applySource(content);
        },
      }),
    [document, readOnlyReason, isGenerating, applySource],
  );

  const clearPreviewUpdateTimer = useCallback(() => {
    if (previewUpdateTimerRef.current !== null) {
      clearTimeout(previewUpdateTimerRef.current);
      previewUpdateTimerRef.current = null;
    }
  }, []);

  const syncPreviewSource = useCallback((nextSource: string) => {
    if (previewSourceRef.current === nextSource) {
      return;
    }
    previewSourceRef.current = nextSource;
    lastPreviewUpdateAtRef.current = Date.now();
    setPreviewSource(nextSource);
  }, []);

  useEffect(() => {
    const documentChanged = documentRef.current !== document;
    documentRef.current = document;
    const contentChanged = receivedContentRef.current !== initialContent;
    receivedContentRef.current = initialContent;
    const nextDirty = Boolean(isDirty);
    dirtyRef.current = nextDirty;
    if (!nextDirty) {
      savedContentRef.current = initialContent;
    }
    // A dirty-status notification is not a content replacement. The host may
    // deliver it before the working-text echo; do not replay the previous text.
    if ((contentChanged || documentChanged) && initialContent !== sourceRef.current) {
      sourceRef.current = initialContent;
      setSource(initialContent);
      syncPreviewSource(initialContent);
      resetHistory(initialContent);
      if (!nextDirty) {
        savedContentRef.current = initialContent;
      }
      syncDocumentContent(initialContent, nextDirty);
      return;
    }
    if (documentChanged) {
      syncDocumentContent(sourceRef.current, nextDirty);
    }
  }, [document, initialContent, isDirty, resetHistory, syncDocumentContent, syncPreviewSource]);

  useEffect(() => {
    if (!isGenerating) {
      clearPreviewUpdateTimer();
      syncPreviewSource(source);
      return undefined;
    }

    const elapsed = Date.now() - lastPreviewUpdateAtRef.current;
    if (elapsed >= GENERATING_PREVIEW_THROTTLE_MS) {
      clearPreviewUpdateTimer();
      syncPreviewSource(source);
      return undefined;
    }
    if (previewUpdateTimerRef.current === null) {
      previewUpdateTimerRef.current = setTimeout(() => {
        previewUpdateTimerRef.current = null;
        syncPreviewSource(sourceRef.current);
      }, GENERATING_PREVIEW_THROTTLE_MS - elapsed);
    }
    return undefined;
  }, [clearPreviewUpdateTimer, isGenerating, source, syncPreviewSource]);

  useEffect(() => clearPreviewUpdateTimer, [clearPreviewUpdateTimer]);

  useEffect(() => {
    if (!document) {
      return undefined;
    }
    const unsubscribeSave = document.onSaveRequest(() => {
      reportUndoRedoState();
    });
    const unsubscribeDidSave = document.onDidSave?.((content) => {
      savedContentRef.current = coerceMarkdownContent(content);
      dirtyRef.current = sourceRef.current !== savedContentRef.current;
    });
    const unsubscribeUndo = document.onUndoRequest(() => {
      if (readOnlyReason || isGenerating) return;
      if (historyIndexRef.current <= 0) {
        return;
      }
      historyIndexRef.current -= 1;
      const previous = historyRef.current[historyIndexRef.current] ?? '';
      sourceRef.current = previous;
      setSource(previous);
      const nextDirty = previous !== savedContentRef.current;
      dirtyRef.current = nextDirty;
      syncDocumentContent(previous, nextDirty);
    });
    const unsubscribeRedo = document.onRedoRequest(() => {
      if (readOnlyReason || isGenerating) return;
      if (historyIndexRef.current >= historyRef.current.length - 1) {
        return;
      }
      historyIndexRef.current += 1;
      const next = historyRef.current[historyIndexRef.current] ?? '';
      sourceRef.current = next;
      setSource(next);
      const nextDirty = next !== savedContentRef.current;
      dirtyRef.current = nextDirty;
      syncDocumentContent(next, nextDirty);
    });
    reportUndoRedoState();
    return () => {
      unsubscribeSave();
      unsubscribeDidSave?.();
      unsubscribeUndo();
      unsubscribeRedo();
    };
  }, [document, reportUndoRedoState, syncDocumentContent, readOnlyReason, isGenerating]);

  const preview = useMemo(() => renderMarkdownBlocks(previewSource), [previewSource]);
  const showSource = viewMode === 'source' || viewMode === 'split';
  const showPreview = viewMode === 'preview' || viewMode === 'split';
  const statusText = readOnlyReason ?? (isGenerating ? 'AI 正在写入' : undefined);

  const updateSourceScrollPin = useCallback(() => {
    const element = sourceElementRef.current;
    if (!element) {
      return;
    }
    sourcePinnedToBottomRef.current =
      element.scrollTop + element.clientHeight >= element.scrollHeight - 48;
  }, []);

  const updatePreviewScrollPin = useCallback(() => {
    const element = previewElementRef.current;
    if (!element) {
      return;
    }
    previewPinnedToBottomRef.current =
      element.scrollTop + element.clientHeight >= element.scrollHeight - 64;
  }, []);

  useEffect(() => {
    if (!isGenerating) {
      return;
    }
    const frame = requestAnimationFrame(() => {
      const sourceElement = sourceElementRef.current;
      if (sourceElement && sourcePinnedToBottomRef.current) {
        sourceElement.scrollTop = sourceElement.scrollHeight;
      }
      const previewElement = previewElementRef.current;
      if (previewElement && previewPinnedToBottomRef.current) {
        previewElement.scrollTop = previewElement.scrollHeight;
      }
    });
    return () => cancelAnimationFrame(frame);
  }, [isGenerating, source]);

  return (
    <div
      className={`shenbi-markdown-editor ${isGenerating ? 'is-generating' : ''}`}
      data-generating={isGenerating ? 'true' : 'false'}
    >
      <div className="shenbi-markdown-editor__bar">
        <div className="shenbi-markdown-editor__title">{fileName ?? 'Markdown'}</div>
        {statusText ? (
          <div className="shenbi-markdown-editor__status" aria-live="polite">
            <span className="shenbi-markdown-editor__status-dot" />
            <span>{statusText}</span>
          </div>
        ) : null}
        <div
          className="shenbi-markdown-editor__mode"
          role="group"
          aria-label={i18n.t('shellChrome.markdown.view', { ns: 'editorUi' })}
        >
          <TooltipButton
            label={i18n.t('shellChrome.markdown.source', { ns: 'editorUi' })}
            aria-pressed={viewMode === 'source'}
            className={viewMode === 'source' ? 'is-active' : ''}
            onClick={() => changeViewMode('source')}
          >
            <FileText size={15} />
          </TooltipButton>
          <TooltipButton
            label={i18n.t('shellChrome.markdown.split', { ns: 'editorUi' })}
            aria-pressed={viewMode === 'split'}
            className={viewMode === 'split' ? 'is-active' : ''}
            onClick={() => changeViewMode('split')}
          >
            <Columns2 size={15} />
          </TooltipButton>
          <TooltipButton
            label={i18n.t('shellChrome.markdown.preview', { ns: 'editorUi' })}
            aria-pressed={viewMode === 'preview'}
            className={viewMode === 'preview' ? 'is-active' : ''}
            onClick={() => changeViewMode('preview')}
          >
            <Eye size={15} />
          </TooltipButton>
        </div>
      </div>
      <div className={`shenbi-markdown-editor__body is-${viewMode}`}>
        {showSource ? (
          <textarea
            ref={sourceElementRef}
            className="shenbi-markdown-editor__source"
            spellCheck={false}
            readOnly={isGenerating || Boolean(readOnlyReason)}
            value={source}
            onScroll={updateSourceScrollPin}
            onChange={(event) => applySource(event.currentTarget.value)}
          />
        ) : null}
        {showPreview ? (
          <div
            ref={previewElementRef}
            className="shenbi-markdown-editor__preview"
            data-testid="markdown-preview"
            onScroll={updatePreviewScrollPin}
          >
            {preview}
          </div>
        ) : null}
      </div>
    </div>
  );
}
